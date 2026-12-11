import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getStripeClient } from "@/lib/stripe-client";
import { activateVendorAddOn, deactivateVendorAddOn } from "@/lib/addons";
import { calculateAddonProration } from "@/lib/addon-pricing";

export async function GET() {
  try {
    const session = await getCurrentSession();
    if (!session || session.role !== "VENDOR") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const vendor = await prisma.vendors.findUnique({ where: { userId: session.id } });
    if (!vendor) return NextResponse.json({ error: "Business not found." }, { status: 404 });

    const [catalog, subscriptions, currentSubscription, paymentHistory] = await Promise.all([
      prisma.addOn.findMany({ where: { featureAvailable: true }, orderBy: { name: "asc" } }),
      prisma.vendorAddOn.findMany({ where: { vendorId: vendor.id }, include: { addOn: true } }),
      prisma.vendorSubscription.findFirst({ where: { vendorId: vendor.id, status: { in: ["ACTIVE", "TRIAL_ACTIVE"] } }, orderBy: { createdAt: "desc" }, include: { plan: true } }),
      prisma.subscriptionPaymentHistory.findMany({
        where: { vendorId: vendor.id },
        orderBy: [{ chargedAt: "desc" }, { createdAt: "desc" }],
        take: 20,
        include: { vendorAddOn: { include: { addOn: { select: { name: true } } } } },
      }),
    ]);
    const byAddOnId = new Map(subscriptions.map((item) => [item.addOnId, item]));
    const cycleEnd = currentSubscription?.expiryDate || vendor.subscriptionExpiresAt;
    const durationDays = Math.max(1, Number(currentSubscription?.plan?.duration) || 30);
    const activeAddOnTotal = subscriptions
      .filter((item) => item.status === "ACTIVE" && !item.complimentary)
      .reduce((sum, item) => sum + Number(item.monthlyPrice), 0);
    return NextResponse.json({
      cycleEnd,
      baseRenewalAmount: Number(currentSubscription?.plan?.price || 0) + activeAddOnTotal,
      paymentHistory: paymentHistory.map((payment) => ({
        id: payment.id,
        type: payment.type,
        amount: payment.amount,
        currency: payment.currency,
        status: payment.status,
        chargedAt: payment.chargedAt,
        nextRetryAt: payment.nextRetryAt,
        failureMessage: payment.failureMessage,
        addOnName: payment.vendorAddOn?.addOn?.name || null,
      })),
      addOns: catalog.map((addOn) => ({
        ...addOn,
        monthlyPrice: Number(addOn.monthlyPrice),
        subscription: byAddOnId.get(addOn.id) || null,
        isActive: addOn.isFree || byAddOnId.get(addOn.id)?.status === "ACTIVE",
        proratedAmount: cycleEnd && cycleEnd > new Date()
          ? calculateAddonProration(Number(addOn.monthlyPrice), cycleEnd, durationDays).amount
          : 0,
      })),
    });
  } catch (error) {
    console.error("Failed to load business add-ons:", error);
    return NextResponse.json({ error: "Unable to load add-ons." }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const session = await getCurrentSession();
    if (!session || session.role !== "VENDOR") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { addOnId } = await request.json();
    if (!addOnId) return NextResponse.json({ error: "addOnId is required." }, { status: 400 });

    const vendor = await prisma.vendors.findUnique({
      where: { userId: session.id },
      include: {
        user: { select: { email: true } },
        plan: true,
        addOns: { where: { status: "ACTIVE" } },
        subscriptions: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!vendor) return NextResponse.json({ error: "Business not found." }, { status: 404 });
    const addOn = await prisma.addOn.findUnique({ where: { id: addOnId } });
    if (!addOn || !addOn.featureAvailable || !addOn.availableForPurchase) {
      return NextResponse.json({ error: "This add-on is unavailable." }, { status: 404 });
    }

    const existing = await prisma.vendorAddOn.findUnique({
      where: { vendorId_addOnId: { vendorId: vendor.id, addOnId } },
    });
    if (existing?.status === "ACTIVE") {
      return NextResponse.json({ error: "This add-on is already active." }, { status: 409 });
    }

    const latestSubscription = vendor.subscriptions[0];
    const cycleEnd = latestSubscription?.expiryDate || vendor.subscriptionExpiresAt;
    if (!cycleEnd || cycleEnd <= new Date()) {
      return NextResponse.json({ error: "An active subscription is required to activate add-ons." }, { status: 409 });
    }

    const durationDays = Math.max(1, Number(vendor.plan.duration) || 30);
    const price = addOn.isFree ? 0 : Number(addOn.monthlyPrice);
    const activeMonthlyAddOns = vendor.addOns.reduce(
      (sum, item) => sum + (item.complimentary ? 0 : Number(item.monthlyPrice)),
      0,
    );
    const { amount: charge, daysRemaining } = calculateAddonProration(price, cycleEnd, durationDays);
    const subscription = existing
      ? await prisma.vendorAddOn.update({
        where: { id: existing.id },
        data: { status: addOn.isFree ? "PENDING" : "PENDING", monthlyPrice: price, nextBillingDate: cycleEnd, complimentary: false },
      })
      : await prisma.vendorAddOn.create({
        data: { vendorId: vendor.id, addOnId, status: "PENDING", monthlyPrice: price, nextBillingDate: cycleEnd },
      });

    if (addOn.isFree || charge === 0) {
      const active = await activateVendorAddOn(subscription.id, { complimentary: addOn.isFree });
      return NextResponse.json({ success: true, subscription: active, charge: 0, nextRenewalAmount: Number(vendor.plan.price) + activeMonthlyAddOns + price, nextBillingDate: cycleEnd });
    }

    const paymentMethod = await prisma.vendorPaymentMethod.findFirst({
      where: { vendorId: vendor.id, isDefault: true },
    });
    if (!paymentMethod) {
      return NextResponse.json({ error: "Add a default payment method before activating this paid add-on.", needsPaymentMethod: true }, { status: 402 });
    }
    if (!vendor.stripeCustomerId) {
      return NextResponse.json({ error: "A Stripe customer is not set up for this business. Add a payment method and try again.", needsPaymentMethod: true }, { status: 402 });
    }

    const previousFailure = await prisma.subscriptionPaymentHistory.findFirst({
      where: { vendorAddOnId: subscription.id, status: "FAILED" },
      orderBy: { createdAt: "desc" },
      select: { retryCount: true },
    });
    const stripe = await getStripeClient();
    const intent = await stripe.paymentIntents.create({
      amount: Math.round(charge * 100),
      currency: "usd",
      customer: vendor.stripeCustomerId,
      payment_method: paymentMethod.stripePaymentMethodId,
      confirm: true,
      off_session: true,
      description: `${addOn.name} add-on prorated charge`,
      metadata: {
        purpose: "addon_activation",
        vendorId: vendor.id,
        vendorAddOnId: subscription.id,
        addOnId: addOn.id,
      },
    }, { idempotencyKey: `booksaa-addon-${subscription.id}-${cycleEnd.toISOString()}-${previousFailure ? previousFailure.retryCount + 1 : 0}` });

    if (intent.status !== "succeeded") {
      return NextResponse.json({ error: `Payment is ${intent.status}. The add-on will activate after payment succeeds.`, paymentStatus: intent.status }, { status: 402 });
    }
    await prisma.vendorAddOn.update({
      where: { id: subscription.id },
      data: { stripePaymentIntentId: intent.id },
    });
    const recordedPayment = await prisma.subscriptionPaymentHistory.findFirst({ where: { stripePaymentIntentId: intent.id } });
    if (recordedPayment) {
      await prisma.subscriptionPaymentHistory.update({
        where: { id: recordedPayment.id },
        data: { status: "SUCCEEDED", amount: charge, chargedAt: new Date(), nextRetryAt: null },
      });
    } else {
      await prisma.subscriptionPaymentHistory.create({
        data: {
          vendorId: vendor.id,
          subscriptionId: latestSubscription?.id,
          vendorAddOnId: subscription.id,
          type: "ADDON_PRORATION",
          amount: charge,
          currency: "USD",
          stripePaymentIntentId: intent.id,
          status: "SUCCEEDED",
          chargedAt: new Date(),
        },
      });
    }
    const activated = await activateVendorAddOn(subscription.id, { paymentIntentId: intent.id });
    return NextResponse.json({
      success: true,
      subscription: activated,
      charge,
      daysRemaining,
      nextBillingDate: cycleEnd,
      nextRenewalAmount: Number(vendor.plan.price) + activeMonthlyAddOns + price,
    });
  } catch (error) {
    console.error("Add-on activation failed:", error);
    if (error?.type?.startsWith?.("Stripe")) {
      return NextResponse.json({ error: error.message || "Payment failed. Retry with your saved payment method." }, { status: 402 });
    }
    return NextResponse.json({ error: error.message || "Unable to activate add-on." }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const session = await getCurrentSession();
    if (!session || session.role !== "VENDOR") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { addOnId } = await request.json();
    const vendor = await prisma.vendors.findUnique({ where: { userId: session.id } });
    const subscription = vendor && await prisma.vendorAddOn.findUnique({
      where: { vendorId_addOnId: { vendorId: vendor.id, addOnId } },
      include: { addOn: true },
    });
    if (!subscription || subscription.status !== "ACTIVE") {
      return NextResponse.json({ error: "Active add-on not found." }, { status: 404 });
    }
    const updated = await deactivateVendorAddOn(subscription);
    return NextResponse.json({ success: true, subscription: updated });
  } catch (error) {
    console.error("Add-on cancellation failed:", error);
    return NextResponse.json({ error: error.message || "Unable to cancel add-on." }, { status: 500 });
  }
}
