import { prisma } from './prisma';
import { chargeCustomer, getStripeClient } from './stripe-client';
import { activateVendorAddOn } from './addons';
import { calculateAddonProration } from './addon-pricing';
import { sendAutoRenewalSuccess } from './emails/autoRenewalSuccess';
import { sendAutoRenewalFailed } from './emails/autoRenewalFailed';
import { sendSubscriptionWarning } from './emails/subscriptionExpiringWarning';
import { reactivateSuspendedVendorAddOns, suspendVendorAddOn } from './addons';

const RETRY_DAYS = 3;
const MAX_RETRIES = 3;

export async function processAutoRenewals() {
  try {
    // Find vendors whose subscription is expiring in 2 days and auto-renewal is enabled
    const twoDaysFromNow = new Date();
    twoDaysFromNow.setDate(twoDaysFromNow.getDate() + 2);

    const vendors = await prisma.vendors.findMany({
      where: {
        subscriptionExpiresAt: {
          lte: twoDaysFromNow,
          gte: new Date(),
        },
        autoRenewEnabled: true,
        stripeCustomerId: { not: null },
      },
      include: {
        user: true,
        plan: true,
        addOns: { where: { status: 'ACTIVE' } },
        paymentMethods: {
          where: { isDefault: true },
          take: 1,
        },
      },
    });

    console.log(`Processing ${vendors.length} vendors for auto-renewal`);

    for (const vendor of vendors) {
      if (vendor.paymentMethods.length === 0) {
        console.log(`Vendor ${vendor.id} has no default payment method`);
        continue;
      }

      try {
        const addOnTotal = vendor.addOns.reduce(
          (sum, addOn) => sum + (addOn.complimentary ? 0 : Number(addOn.monthlyPrice)),
          0,
        );
        const renewalAmount = Number(vendor.plan.price) + addOnTotal;
        const charge = await chargeCustomer(
          vendor.id,
          renewalAmount,
          'usd',
          `Auto-renewal for plan: ${vendor.plan.name}`,
          `booksaa-renewal-${vendor.id}-${vendor.subscriptionExpiresAt.toISOString()}`,
        );

        // Calculate new expiry date
        const expiryDate = new Date(vendor.subscriptionExpiresAt || new Date());
        expiryDate.setDate(expiryDate.getDate() + vendor.plan.duration);

        // Update vendor
        await prisma.vendors.update({
          where: { id: vendor.id },
          data: {
            subscriptionExpiresAt: expiryDate,
            lastPaymentAttemptAt: new Date(),
          },
        });
        await prisma.vendorSubscription.updateMany({
          where: { vendorId: vendor.id, status: { in: ['ACTIVE', 'TRIAL_ACTIVE'] } },
          data: { expiryDate },
        });
        await prisma.vendorAddOn.updateMany({
          where: { vendorId: vendor.id, status: 'ACTIVE', complimentary: false },
          data: { nextBillingDate: expiryDate },
        });
        await reactivateSuspendedVendorAddOns(vendor.id, expiryDate);

        // Create payment history
        await prisma.subscriptionPaymentHistory.create({
          data: {
            vendorId: vendor.id,
            type: 'RENEWAL',
            amount: renewalAmount,
            currency: 'USD',
            stripePaymentIntentId: charge.id,
            status: 'SUCCEEDED',
            chargedAt: new Date(),
          },
        });

        // Send success email
        await sendAutoRenewalSuccess({
          email: vendor.user.email,
          vendorName: vendor.name,
          planName: vendor.plan.name,
          amount: renewalAmount,
          expiryDate,
        });

        console.log(`Successfully renewed subscription for vendor ${vendor.id}`);
      } catch (error) {
        console.error(`Failed to charge vendor ${vendor.id}:`, error);

        const existingHistory = await prisma.subscriptionPaymentHistory.findFirst({
          where: {
            vendorId: vendor.id,
            status: 'FAILED',
            type: 'RENEWAL',
          },
          orderBy: { createdAt: 'desc' },
        });

        const retryCount = existingHistory?.retryCount || 0;

        if (retryCount < MAX_RETRIES) {
          const nextRetry = new Date();
          nextRetry.setDate(nextRetry.getDate() + RETRY_DAYS);

          await prisma.subscriptionPaymentHistory.create({
            data: {
              vendorId: vendor.id,
              type: 'RENEWAL',
              amount: Number(vendor.plan.price) + vendor.addOns.reduce(
                (sum, addOn) => sum + (addOn.complimentary ? 0 : Number(addOn.monthlyPrice)),
                0,
              ),
              currency: 'USD',
              status: 'FAILED',
              failureMessage: error.message,
              nextRetryAt: nextRetry,
              retryCount,
            },
          });

          // Send failed email
          await sendAutoRenewalFailed({
            email: vendor.user.email,
            vendorName: vendor.name,
            error: error.message,
            retryDate: nextRetry,
          });
        }
      }
    }

    return { processed: vendors.length };
  } catch (error) {
    console.error('Error in processAutoRenewals:', error);
    throw error;
  }
}

export async function sendSubscriptionWarnings() {
  try {
    // Find vendors whose subscription is expiring in 7 days, with auto-renewal enabled, but no default payment method
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

    const vendors = await prisma.vendors.findMany({
      where: {
        subscriptionExpiresAt: sevenDaysFromNow,
        autoRenewEnabled: true,
        paymentMethods: {
          none: {
            isDefault: true,
          },
        },
      },
      include: {
        user: true,
        plan: true,
      },
    });

    console.log(`Sending warning emails to ${vendors.length} vendors`);

    for (const vendor of vendors) {
      try {
        await sendSubscriptionWarning({
          email: vendor.user.email,
          vendorName: vendor.name,
          expiryDate: vendor.subscriptionExpiresAt,
        });
      } catch (error) {
        console.error(`Failed to send warning email to vendor ${vendor.id}:`, error);
      }
    }

    return { warned: vendors.length };
  } catch (error) {
    console.error('Error in sendSubscriptionWarnings:', error);
    throw error;
  }
}

export async function retryFailedPayments() {
  try {
    // Find failed payments that should be retried
    const retryablePayments = await prisma.subscriptionPaymentHistory.findMany({
      where: {
        status: 'FAILED',
        type: 'RENEWAL',
        nextRetryAt: {
          lte: new Date(),
        },
      },
      include: {
        vendor: {
          include: {
            user: true,
            plan: true,
            addOns: { where: { status: { in: ['ACTIVE', 'SUSPENDED'] } } },
            subscriptions: { where: { status: { in: ['ACTIVE', 'TRIAL_ACTIVE'] } }, take: 1, orderBy: { createdAt: 'desc' } },
            paymentMethods: {
              where: { isDefault: true },
              take: 1,
            },
          },
        },
      },
    });

    console.log(`Retrying ${retryablePayments.length} failed payments`);

    for (const payment of retryablePayments) {
      if (payment.vendor.paymentMethods.length === 0) {
        console.log(`Vendor ${payment.vendor.id} still has no default payment method`);
        continue;
      }

      try {
        const renewalAmount = Number(payment.vendor.plan.price) + payment.vendor.addOns.reduce(
          (sum, addOn) => sum + (addOn.complimentary ? 0 : Number(addOn.monthlyPrice)),
          0,
        );
        const charge = await chargeCustomer(
          payment.vendor.id,
          renewalAmount,
          'usd',
          `Retry auto-renewal for plan: ${payment.vendor.plan.name}`,
          `booksaa-renewal-retry-${payment.id}-${payment.retryCount}`,
        );

        // Update the original payment record
        await prisma.subscriptionPaymentHistory.update({
          where: { id: payment.id },
          data: {
            status: 'SUCCEEDED',
            stripePaymentIntentId: charge.id,
            chargedAt: new Date(),
          },
        });

        // Calculate new expiry date
        const expiryDate = new Date(payment.vendor.subscriptionExpiresAt || new Date());
        expiryDate.setDate(expiryDate.getDate() + payment.vendor.plan.duration);

        // Update vendor
        await prisma.vendors.update({
          where: { id: payment.vendor.id },
          data: {
            subscriptionExpiresAt: expiryDate,
            lastPaymentAttemptAt: new Date(),
          },
        });
        await prisma.vendorSubscription.updateMany({
          where: { vendorId: payment.vendor.id, status: { in: ['ACTIVE', 'TRIAL_ACTIVE'] } },
          data: { expiryDate },
        });
        await prisma.vendorAddOn.updateMany({
          where: { vendorId: payment.vendor.id, status: 'ACTIVE', complimentary: false },
          data: { nextBillingDate: expiryDate },
        });
        await reactivateSuspendedVendorAddOns(payment.vendor.id, expiryDate);

        // Send success email
        await sendAutoRenewalSuccess({
          email: payment.vendor.user.email,
          vendorName: payment.vendor.name,
          planName: payment.vendor.plan.name,
          amount: renewalAmount,
          expiryDate,
        });

        console.log(`Successfully retried payment for vendor ${payment.vendor.id}`);
      } catch (error) {
        console.error(`Failed to retry charge for vendor ${payment.vendor.id}:`, error);
        const retryCount = payment.retryCount + 1;
        const nextRetryAt = retryCount < MAX_RETRIES ? new Date(Date.now() + RETRY_DAYS * 86400000) : null;
        await prisma.subscriptionPaymentHistory.update({
          where: { id: payment.id },
          data: { retryCount, nextRetryAt, failureMessage: error.message || "Renewal payment retry failed." },
        });
      }

    }

    const addOnRetryResult = await retryFailedAddOnPayments();
    return { retried: retryablePayments.length, addOns: addOnRetryResult };
  } catch (error) {
    console.error('Error in retryFailedPayments:', error);
    throw error;
  }
}

async function retryFailedAddOnPayments() {
  const failedHistory = await prisma.subscriptionPaymentHistory.findMany({
    where: {
      status: "FAILED",
      type: "ADDON_PRORATION",
      vendorAddOnId: { not: null },
    },
    orderBy: { createdAt: "desc" },
    include: {
      vendorAddOn: { include: { addOn: true } },
      vendor: { include: { plan: true, paymentMethods: { where: { isDefault: true }, take: 1 } } },
    },
  });
  const latestPaymentByAddOn = new Map();
  for (const payment of failedHistory) {
    if (!latestPaymentByAddOn.has(payment.vendorAddOnId)) latestPaymentByAddOn.set(payment.vendorAddOnId, payment);
  }
  const failedPayments = [...latestPaymentByAddOn.values()].filter(
    (payment) => payment.nextRetryAt && payment.nextRetryAt <= new Date(),
  );
  let retried = 0;
  for (const payment of failedPayments) {
    const addOn = payment.vendorAddOn;
    const cycleEnd = addOn?.nextBillingDate || payment.vendor.subscriptionExpiresAt;
    const defaultMethod = payment.vendor.paymentMethods[0];
    if (!addOn || !defaultMethod || !payment.vendor.stripeCustomerId || !cycleEnd || cycleEnd <= new Date()) continue;

    const { amount: proratedAmount } = calculateAddonProration(
      Number(addOn.monthlyPrice),
      cycleEnd,
      Math.max(1, Number(payment.vendor.plan.duration) || 30),
    );
    const amount = Math.round(proratedAmount * 100);
    if (amount <= 0) continue;

    try {
      const stripe = await getStripeClient();
      const intent = await stripe.paymentIntents.create({
        amount,
        currency: "usd",
        customer: payment.vendor.stripeCustomerId,
        payment_method: defaultMethod.stripePaymentMethodId,
        confirm: true,
        off_session: true,
        description: `${addOn.addOn.name} add-on prorated charge retry`,
        metadata: {
          purpose: "addon_activation",
          vendorId: payment.vendorId,
          vendorAddOnId: addOn.id,
          addOnId: addOn.addOnId,
        },
      }, { idempotencyKey: `booksaa-addon-retry-${payment.id}-${payment.retryCount}` });
      if (intent.status !== "succeeded") throw new Error(`Payment is ${intent.status}.`);

      await prisma.subscriptionPaymentHistory.update({
        where: { id: payment.id },
        data: { status: "SUCCEEDED", amount: amount / 100, stripePaymentIntentId: intent.id, chargedAt: new Date(), nextRetryAt: null },
      });
      await prisma.vendorAddOn.update({
        where: { id: addOn.id },
        data: { status: "PENDING", stripePaymentIntentId: intent.id },
      });
      await activateVendorAddOn(addOn.id, { paymentIntentId: intent.id });
      retried += 1;
    } catch (error) {
      const retryCount = payment.retryCount + 1;
      const nextRetryAt = retryCount < MAX_RETRIES ? new Date(Date.now() + RETRY_DAYS * 86400000) : null;
      await prisma.subscriptionPaymentHistory.update({
        where: { id: payment.id },
        data: { retryCount, nextRetryAt, failureMessage: error.message || "Payment retry failed." },
      });
      console.error(`Add-on payment retry failed for business ${payment.vendorId}:`, error);
    }
  }
  return { retried, attempted: failedPayments.length };
}

export async function syncExpiredVendorAddOns() {
  const expiredVendors = await prisma.vendors.findMany({
    where: { subscriptionExpiresAt: { lte: new Date() } },
    select: { id: true },
  });
  if (!expiredVendors.length) return { suspended: 0 };

  const addOns = await prisma.vendorAddOn.findMany({
    where: { vendorId: { in: expiredVendors.map((vendor) => vendor.id) }, status: "ACTIVE" },
    include: { addOn: true },
  });
  let suspended = 0;
  for (const addOn of addOns) {
    try {
      await suspendVendorAddOn(addOn);
      suspended += 1;
    } catch (error) {
      console.error(`Failed to suspend expired add-on ${addOn.id}:`, error);
    }
  }
  return { suspended };
}
