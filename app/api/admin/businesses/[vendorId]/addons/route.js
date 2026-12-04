import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getStripeClient } from "@/lib/stripe-client";
import { activateVendorAddOn, deactivateVendorAddOn } from "@/lib/addons";
import { calculateAddonProration } from "@/lib/addon-pricing";

export async function GET(_request, { params }) {
  const session = await getCurrentSession();
  if (session?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { vendorId } = await params;
    const [addOns, vendorAddOns] = await Promise.all([
      prisma.addOn.findMany({ orderBy: { name: "asc" } }),
      prisma.vendorAddOn.findMany({ where: { vendorId }, include: { addOn: true } }),
    ]);
    return NextResponse.json({
      addOns: addOns.map((addOn) => ({
        ...addOn,
        monthlyPrice: Number(addOn.monthlyPrice),
        subscription: vendorAddOns.find((item) => item.addOnId === addOn.id) || null,
      })),
    });
  } catch (error) {
    console.error("Failed to load business add-ons:", error);
    return NextResponse.json({ error: "Unable to load business add-ons." }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  const session = await getCurrentSession();
  if (session?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { vendorId } = await params;
    const { addOnId, action, complimentary = false } = await request.json();
    const [vendor, addOn] = await Promise.all([
      prisma.vendors.findUnique({ where: { id: vendorId }, include: { user: true, plan: true, subscriptions: { orderBy: { createdAt: "desc" }, take: 1 } } }),
      prisma.addOn.findUnique({ where: { id: addOnId } }),
    ]);
    if (!vendor || !addOn) return NextResponse.json({ error: "Business or add-on not found." }, { status: 404 });

    const existing = await prisma.vendorAddOn.findUnique({
      where: { vendorId_addOnId: { vendorId, addOnId } },
      include: { addOn: true },
    });
    if (action === "cancel") {
      if (!existing || existing.status !== "ACTIVE") return NextResponse.json({ error: "Active add-on not found." }, { status: 404 });
      await deactivateVendorAddOn(existing);
      return NextResponse.json({ success: true });
    }
    if (action !== "activate") return NextResponse.json({ error: "Action must be activate or cancel." }, { status: 400 });
    if (existing?.status === "ACTIVE") return NextResponse.json({ error: "Add-on is already active." }, { status: 409 });

    const subscription = vendor.subscriptions[0];
    const cycleEnd = subscription?.expiryDate || vendor.subscriptionExpiresAt;
    const isComplimentary = complimentary || addOn.isFree;
    let monthlyPrice = isComplimentary ? 0 : Number(addOn.monthlyPrice);
    let paymentIntent = null;
    const addOnSub = existing
      ? await prisma.vendorAddOn.update({
        where: { id: existing.id },
        data: {
          status: "PENDING",
          complimentary: isComplimentary,
          monthlyPrice,
          nextBillingDate: isComplimentary ? null : cycleEnd,
        },
      })
      : await prisma.vendorAddOn.create({
        data: {
          vendorId,
          addOnId,
          status: "PENDING",
          complimentary: isComplimentary,
          monthlyPrice,
          nextBillingDate: isComplimentary ? null : cycleEnd,
        },
      });
    if (!isComplimentary && monthlyPrice > 0) {
      const method = await prisma.vendorPaymentMethod.findFirst({ where: { vendorId, isDefault: true } });
      if (!method || !vendor.stripeCustomerId) {
        return NextResponse.json({ error: "This business must add a default payment method before paid activation." }, { status: 409 });
      }
      if (!cycleEnd || cycleEnd <= new Date()) {
        return NextResponse.json({ error: "An active billing cycle is required for a paid add-on." }, { status: 409 });
      }
      const duration = Math.max(1, Number(vendor.plan.duration) || 30);
      const { amount: proratedAmount } = calculateAddonProration(monthlyPrice, cycleEnd, duration);
      const amount = Math.round(proratedAmount * 100);
      if (amount > 0) {
        const stripe = await getStripeClient();
        if (existing?.status === "PENDING" && existing.stripePaymentIntentId) {
          paymentIntent = await stripe.paymentIntents.retrieve(existing.stripePaymentIntentId);
        } else {
          const previousFailure = await prisma.subscriptionPaymentHistory.findFirst({
            where: { vendorAddOnId: addOnSub.id, status: "FAILED" },
            orderBy: { createdAt: "desc" },
            select: { retryCount: true },
          });
          paymentIntent = await stripe.paymentIntents.create({
            amount,
            currency: "usd",
            customer: vendor.stripeCustomerId,
            payment_method: method.stripePaymentMethodId,
            confirm: true,
            off_session: true,
            description: `${addOn.name} add-on prorated charge`,
            metadata: { purpose: "addon_activation", vendorId, vendorAddOnId: addOnSub.id, addOnId, adminGranted: "true" },
          }, { idempotencyKey: `booksaa-admin-addon-${vendorId}-${addOnId}-${cycleEnd.toISOString()}-${previousFailure ? previousFailure.retryCount + 1 : 0}` });
        }
        if (paymentIntent.status !== "succeeded") {
          return NextResponse.json({ error: `Payment is ${paymentIntent.status}; add-on was not activated.` }, { status: 402 });
        }
        const recordedPayment = await prisma.subscriptionPaymentHistory.findFirst({ where: { stripePaymentIntentId: paymentIntent.id } });
        if (!recordedPayment) {
          await prisma.subscriptionPaymentHistory.create({
            data: {
              vendorId,
              subscriptionId: subscription?.id,
              vendorAddOnId: addOnSub.id,
              type: "ADDON_PRORATION",
              amount: paymentIntent.amount / 100,
              currency: "USD",
              stripePaymentIntentId: paymentIntent.id,
              status: "SUCCEEDED",
              chargedAt: new Date(),
            },
          });
        }
      }
    }

    if (paymentIntent?.id) {
      await prisma.vendorAddOn.update({ where: { id: addOnSub.id }, data: { stripePaymentIntentId: paymentIntent.id } });
    }
    const activated = await activateVendorAddOn(addOnSub.id, { complimentary: isComplimentary, paymentIntentId: paymentIntent?.id });
    return NextResponse.json({ success: true, subscription: activated });
  } catch (error) {
    console.error("Failed to update business add-on:", error);
    return NextResponse.json({ error: error.message || "Unable to update business add-on." }, { status: error.status || 500 });
  }
}
