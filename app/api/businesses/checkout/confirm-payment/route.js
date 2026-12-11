import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";
import { confirmPaymentIntent, getStripeClient, attachPaymentMethod, setDefaultPaymentMethod } from "@/lib/stripe-client";
import { createVendorSubscription } from "@/lib/subscriptions";
import { ACTIVE_SUBSCRIPTION_STATUSES, getSubscriptionState } from "@/lib/subscription-state";
import { sendSubscriptionUpgradeEmail } from "@/lib/emails/subscriptionUpgradeSuccess";
import { reactivateSuspendedVendorAddOns } from "@/lib/addons";

export async function POST(request) {
  try {
    const session = await getCurrentSession();

    if (!session || session.role !== "VENDOR") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { paymentIntentId, planId, paymentMethodId, saveCard } = await request.json();

    if (!paymentIntentId || !planId) {
      return NextResponse.json({ error: "paymentIntentId and planId are required" }, { status: 400 });
    }

    // Get vendor
    const vendor = await prisma.vendors.findFirst({
      where: { userId: session.id },
      include: { user: true, subscriptions: { take: 1 } },
    });

    if (!vendor) {
      return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
    }

    // Verify plan exists
    const plan = await prisma.plans.findUnique({
      where: { id: planId },
      select: {
        id: true,
        name: true,
        price: true,
        billing_cycle: true,
        professional: true,
        location: true,
        extraLocationPrice: true,
        extraProfessionalPrice: true,
        duration: true,
      },
    });

    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    // Confirm payment
    const paymentIntent = await confirmPaymentIntent(paymentIntentId);

    if (paymentIntent.status !== "succeeded") {
      return NextResponse.json({ error: `Payment failed with status: ${paymentIntent.status}` }, { status: 400 });
    }

    const metadata = paymentIntent.metadata || {};
    if (
      metadata.vendorId !== vendor.id ||
      metadata.planId !== plan.id ||
      metadata.expectedAmount !== String(paymentIntent.amount) ||
      paymentIntent.currency !== "usd" ||
      (vendor.stripeCustomerId && paymentIntent.customer !== vendor.stripeCustomerId)
    ) {
      return NextResponse.json({ error: "This payment does not match the selected business and plan." }, { status: 403 });
    }

    const paymentHistory = await prisma.subscriptionPaymentHistory.findFirst({
      where: { stripePaymentIntentId: paymentIntentId },
      select: { status: true },
    });
    if (paymentHistory?.status === "SUCCEEDED") {
      return NextResponse.json({
        success: true,
        message: "Subscription upgraded successfully",
        planName: plan.name,
      });
    }

    const confirmedLocationCount = Number(metadata.locationCount);
    const confirmedProfessionalCount = Number(metadata.professionalCount);
    if (
      !Number.isInteger(confirmedLocationCount) ||
      !Number.isInteger(confirmedProfessionalCount) ||
      confirmedLocationCount < Number(plan.location || 1) ||
      confirmedProfessionalCount < Number(plan.professional || 1)
    ) {
      return NextResponse.json({ error: "The paid subscription limits are invalid." }, { status: 400 });
    }

    const confirmedPaymentMethodId = paymentMethodId || paymentIntent.payment_method;

    // Attach payment method if provided and saveCard is true
    if (confirmedPaymentMethodId && saveCard) {
      try {
        const stripe = await getStripeClient();

        await attachPaymentMethod(confirmedPaymentMethodId, vendor.id);

        // Set as default if no default exists
        const existingMethods = await prisma.vendorPaymentMethod.findFirst({
          where: { vendorId: vendor.id },
        });

        if (!existingMethods) {
          await setDefaultPaymentMethod(confirmedPaymentMethodId, vendor.id);
        }
        // const stripe = getStripeAccount();
        const pm = await stripe.paymentMethods.retrieve(confirmedPaymentMethodId);
        
        // Save payment method to database
        await prisma.vendorPaymentMethod.create({
          data: {
            vendorId: vendor.id,
            stripePaymentMethodId: confirmedPaymentMethodId,
            isDefault: !existingMethods,
            brand: pm.card?.brand ?? null,
            last4Digits: pm.card?.last4 ?? null,      
            expiryMonth: pm.card?.exp_month ?? null, 
            expiryYear: pm.card?.exp_year ?? null,  
          },
        });
      } catch (error) {
        console.error("Error saving payment method:", error);
      }
    }

    // Calculate new expiry date
    const now = new Date();
    const subscriptionState = getSubscriptionState({
      subscriptionExpiresAt: vendor.subscriptionExpiresAt,
    });
    const startDate = subscriptionState.isExpired
      ? now
      : vendor.subscriptionExpiresAt
        ? new Date(vendor.subscriptionExpiresAt)
        : now;

    const expiryDate = new Date(startDate);
    expiryDate.setDate(expiryDate.getDate() + plan.duration);

    await prisma.$transaction(async (tx) => {
      const existingPayment = await tx.subscriptionPaymentHistory.findFirst({
        where: { stripePaymentIntentId: paymentIntentId, status: "SUCCEEDED" },
        select: { id: true },
      });
      if (existingPayment) return;

      await tx.vendors.update({
        where: { id: vendor.id },
        data: {
          planId,
          subscriptionExpiresAt: expiryDate,
          autoRenewEnabled: true,
          status: "ACTIVE",
        },
      });

      // Deactivate any existing active subscriptions first
      await tx.vendorSubscription.updateMany({
        where: {
          vendorId: vendor.id,
          status: { in: ACTIVE_SUBSCRIPTION_STATUSES },
        },
        data: { status: "INACTIVE" },
      });

      const subscription = await createVendorSubscription(tx, {
        vendorId: vendor.id,
        plan,
        planId: plan.id,
        status: "ACTIVE",
        locationCount: confirmedLocationCount,
        professionalCount: confirmedProfessionalCount,
        expiryDate,
      });

      await tx.subscriptionPaymentHistory.create({
        data: {
          vendorId: vendor.id,
          subscriptionId: subscription.id,
          type: "INITIAL",
          amount: paymentIntent.amount / 100,
          currency: paymentIntent.currency.toUpperCase(),
          stripePaymentIntentId: paymentIntentId,
          status: "SUCCEEDED",
          chargedAt: new Date(paymentIntent.created * 1000),
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await reactivateSuspendedVendorAddOns(vendor.id, expiryDate);

    // Send confirmation email
    try {
      await sendSubscriptionUpgradeEmail({
        email: vendor.user.email,
        vendorName: vendor.name,
        planName: plan.name,
        amount: paymentIntent.amount / 100,
        expiryDate,
      });
    } catch (error) {
      console.error("Error sending email:", error);
    }

    return NextResponse.json({
      success: true,
      message: "Subscription upgraded successfully",
      expiryDate,
      planName: plan.name,
    });
  } catch (error) {
    console.error("Confirm payment error:", error);
    return NextResponse.json({ error: error.message || "Failed to confirm payment" }, { status: 500 });
  }
}