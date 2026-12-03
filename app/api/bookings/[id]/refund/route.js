import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";
import { getCurrentVendorOrThrow } from "@/lib/customer-crm";
import { roundCurrencyAmount, toMinorCurrencyUnits } from "@/lib/booking-deposit";

function apiError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function bookingIdsFromRequest(id, values) {
  const ids = [...new Set(Array.isArray(values) && values.length ? values : [id])];
  if (!ids.includes(id)) ids.unshift(id);
  if (ids.length > 50 || ids.some((value) => typeof value !== "string" || !value)) {
    throw apiError("Choose a valid booking or booking group.");
  }
  return ids;
}

async function loadRefundContext(id, requestedIds, vendorId) {
  const bookings = await prisma.bookings.findMany({
    where: { id: { in: requestedIds }, service: { vendorId } },
    include: {
      service: { select: { vendorId: true } },
      payments: {
        where: { status: { in: ["PAID", "PARTIALLY_PAID", "REFUNDED"] } },
        orderBy: { createdAt: "asc" },
        include: { booking: { select: { stripePaymentIntentId: true } } },
      },
    },
  });
  if (bookings.length !== requestedIds.length) throw apiError("Booking not found.", 404);
  const first = bookings.find((booking) => booking.id === id);
  if (!first || bookings.some((booking) => booking.paymentGroupId !== first.paymentGroupId)) {
    throw apiError("Selected bookings must belong to the same payment group.");
  }
  return bookings;
}

async function getRefundPolicy(vendorId, scheduledAt, currencyCode, paidAmount, refundedAmount, refundableAmount, enabled) {
  const rules = await prisma.refundPolicyRule.findMany({
    where: { vendorId },
    orderBy: { minimumHoursBefore: "desc" },
  });
  const hoursBefore = Math.max(0, (new Date(scheduledAt).getTime() - Date.now()) / 3600000);
  const rule = rules.find((item) => Number(item.minimumHoursBefore) <= hoursBefore);
  const percentage = enabled && rule ? Number(rule.refundPercentage) : 0;
  const policyTarget = roundCurrencyAmount(paidAmount * percentage / 100, currencyCode);
  return {
    percentage,
    hoursBefore,
    suggestedAmount: roundCurrencyAmount(
      Math.min(refundableAmount, Math.max(0, policyTarget - refundedAmount)),
      currencyCode,
    ),
  };
}

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const session = await getCurrentSession();
    const vendor = await getCurrentVendorOrThrow(session);
    const { searchParams } = new URL(request.url);
    const requestedIds = bookingIdsFromRequest(id, searchParams.getAll("bookingIds"));
    const bookings = await loadRefundContext(id, requestedIds, vendor.id);
    const settings = await prisma.vendorSettings.findUnique({ where: { vendorId: vendor.id } });
    const currencyCode = settings?.currencyCode || "USD";
    const refundablePayments = bookings.flatMap((booking) => booking.payments.map((payment) => ({
      payment,
      refundable: Math.max(0, Number(payment.amount) - Number(payment.refundedAmount || 0)),
    }))).filter((item) => item.refundable > 0);
    const totalRefundable = roundCurrencyAmount(refundablePayments.reduce((sum, item) => sum + item.refundable, 0), currencyCode);
    const totalPaid = roundCurrencyAmount(
      bookings.flatMap((booking) => booking.payments).reduce((sum, payment) => sum + Number(payment.amount), 0),
      currencyCode,
    );
    const totalRefunded = roundCurrencyAmount(
      bookings.flatMap((booking) => booking.payments).reduce((sum, payment) => sum + Number(payment.refundedAmount || 0), 0),
      currencyCode,
    );
    const policy = await getRefundPolicy(
      vendor.id,
      bookings[0].scheduledAt,
      currencyCode,
      totalPaid,
      totalRefunded,
      totalRefundable,
      settings?.refundPolicyEnabled !== false,
    );
    return NextResponse.json({ success: true, currencyCode, totalPaid, totalRefunded, totalRefundable, ...policy });
  } catch (error) {
    console.error("GET booking refund preview failed:", error);
    return NextResponse.json({ error: error.message || "Unable to calculate the refund preview." }, { status: error.status || 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const session = await getCurrentSession();
    const vendor = await getCurrentVendorOrThrow(session);
    const body = await request.json();
    const requestedIds = bookingIdsFromRequest(id, body.bookingIds);
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!reason || reason.length > 500) throw apiError("Enter a cancellation or refund reason (up to 500 characters).");

    const bookings = await loadRefundContext(id, requestedIds, vendor.id);
    if (bookings.some((booking) => booking.status === "CANCELED" || booking.status === "COMPLETED")) {
      throw apiError("Completed or already-cancelled bookings cannot be cancelled or refunded here.");
    }

    const settings = await prisma.vendorSettings.findUnique({ where: { vendorId: vendor.id } });
    const paymentProvider = await prisma.vendors.findUnique({
      where: { id: vendor.id },
      select: { stripeSecretKey: true },
    });
    const currencyCode = settings?.currencyCode || "USD";
    const refundablePayments = bookings.flatMap((booking) => booking.payments.map((payment) => ({
      bookingId: booking.id,
      payment,
      refundable: Math.max(0, Number(payment.amount) - Number(payment.refundedAmount || 0)),
    }))).filter((item) => item.refundable > 0);
    const totalRefundable = roundCurrencyAmount(refundablePayments.reduce((sum, item) => sum + item.refundable, 0), currencyCode);
    const totalPaid = roundCurrencyAmount(
      bookings.flatMap((booking) => booking.payments).reduce((sum, payment) => sum + Number(payment.amount), 0),
      currencyCode,
    );
    const totalRefunded = roundCurrencyAmount(
      bookings.flatMap((booking) => booking.payments).reduce((sum, payment) => sum + Number(payment.refundedAmount || 0), 0),
      currencyCode,
    );
    const policy = await getRefundPolicy(
      vendor.id,
      bookings[0].scheduledAt,
      currencyCode,
      totalPaid,
      totalRefunded,
      totalRefundable,
      settings?.refundPolicyEnabled !== false,
    );
    const amount = body.amount === undefined ? policy.suggestedAmount : roundCurrencyAmount(body.amount, currencyCode);
    if (!Number.isFinite(amount) || amount < 0) {
      throw apiError("Refund amount must be a non-negative number.");
    }
    if (amount !== policy.suggestedAmount && !reason) {
      throw apiError("A reason is required when the refund differs from the policy suggestion.");
    }

    const refundRequestKey = createHash("sha256")
      .update([vendor.id, ...requestedIds.sort(), amount.toFixed(4), reason].join(":"))
      .digest("hex");
    const priorRefunds = await prisma.paymentRefund.findMany({
      where: { idempotencyKey: { startsWith: `${refundRequestKey}:` } },
    });
    if (priorRefunds.some((refund) => refund.status === "PENDING")) {
      throw apiError("This refund is already being processed.", 409);
    }

    const previouslyRefundedForRequest = roundCurrencyAmount(
      priorRefunds
        .filter((refund) => ["SUCCEEDED", "MANUALLY_RECORDED"].includes(refund.status))
        .reduce((sum, refund) => sum + Number(refund.amount), 0),
      currencyCode,
    );
    const refundAmountToProcess = roundCurrencyAmount(Math.max(0, amount - previouslyRefundedForRequest), currencyCode);
    if (refundAmountToProcess > totalRefundable) {
      throw apiError(`The remaining refund cannot exceed ${totalRefundable} ${currencyCode}.`);
    }
    let remaining = refundAmountToProcess;
    const allocations = [];
    for (const item of refundablePayments) {
      if (remaining <= 0) break;
      const allocated = roundCurrencyAmount(Math.min(item.refundable, remaining), currencyCode);
      if (allocated <= 0) continue;
      allocations.push({ ...item, amount: allocated });
      remaining = roundCurrencyAmount(remaining - allocated, currencyCode);
    }
    if (remaining > 0) throw apiError("The refund amount could not be allocated to the recorded payments.");

    const reserved = await prisma.$transaction(async (transaction) => {
      const records = [];
      for (const allocation of allocations) {
        const idempotencyKey = `${refundRequestKey}:${allocation.payment.id}`;
        const existing = await transaction.paymentRefund.findUnique({ where: { idempotencyKey } });
        if (existing && existing.status !== "FAILED") {
          records.push(existing);
          continue;
        }
        const record = existing
          ? await transaction.paymentRefund.update({
              where: { id: existing.id },
              data: { amount: allocation.amount, status: "PENDING", reason },
            })
          : await transaction.paymentRefund.create({
              data: {
                paymentId: allocation.payment.id,
                amount: allocation.amount,
                status: "PENDING",
                method: allocation.payment.method,
                reason,
                idempotencyKey,
              },
            });
        await transaction.payment.update({
          where: { id: allocation.payment.id },
          data: { refundedAmount: { increment: allocation.amount } },
        });
        records.push(record);
      }
      return records;
    }, { isolationLevel: "Serializable" });

    const refunds = [];
    for (let index = 0; index < allocations.length; index += 1) {
      const allocation = allocations[index];
      let refundRecord = reserved[index];
      if (["SUCCEEDED", "MANUALLY_RECORDED"].includes(refundRecord.status)) {
        refunds.push(refundRecord);
        continue;
      }

      try {
        let stripeRefundId = null;
        if (allocation.payment.method === "CARD" && allocation.payment.booking.stripePaymentIntentId) {
          if (!paymentProvider?.stripeSecretKey) throw apiError("Stripe is not configured for this business.", 503);
          const stripe = new Stripe(paymentProvider.stripeSecretKey, { apiVersion: "2023-10-16" });
          const stripeRefund = await stripe.refunds.create({
            payment_intent: allocation.payment.booking.stripePaymentIntentId,
            amount: toMinorCurrencyUnits(allocation.amount, currencyCode),
          }, { idempotencyKey: refundRecord.idempotencyKey });
          stripeRefundId = stripeRefund.id;
        } else if (allocation.payment.method === "CARD") {
          throw apiError("The original card payment reference is unavailable; record this refund manually after processing it with the payment provider.", 409);
        }
        refundRecord = await prisma.$transaction(async (transaction) => {
          const updated = await transaction.paymentRefund.update({
            where: { id: refundRecord.id },
            data: {
              status: stripeRefundId ? "SUCCEEDED" : "MANUALLY_RECORDED",
              stripeRefundId,
            },
          });
          const payment = await transaction.payment.findUnique({
            where: { id: allocation.payment.id },
            select: { amount: true, refundedAmount: true },
          });
          if (Number(payment.refundedAmount) >= Number(payment.amount)) {
            await transaction.payment.update({ where: { id: allocation.payment.id }, data: { status: "REFUNDED" } });
          }
          return updated;
        });
        refunds.push(refundRecord);
      } catch (error) {
        await prisma.$transaction(async (transaction) => {
          await transaction.payment.update({
            where: { id: allocation.payment.id },
            data: { refundedAmount: { decrement: allocation.amount } },
          });
          await transaction.paymentRefund.update({
            where: { id: refundRecord.id },
            data: { status: "FAILED" },
          });
        });
        throw error;
      }
    }

    await prisma.$transaction(async (transaction) => {
      for (const booking of bookings) {
        const payments = await transaction.payment.findMany({
          where: { bookingId: booking.id, status: { in: ["PAID", "PARTIALLY_PAID", "REFUNDED"] } },
          select: { amount: true, refundedAmount: true },
        });
        const newPaidAmount = roundCurrencyAmount(
          payments.reduce((sum, payment) => sum + Number(payment.amount) - Number(payment.refundedAmount || 0), 0),
          currencyCode,
        );
        const totalBookingRefunded = payments.reduce((sum, payment) => sum + Number(payment.refundedAmount || 0), 0);
        await transaction.bookings.update({
          where: { id: booking.id },
          data: {
            status: "CANCELED",
            canceledAt: new Date(),
            cancellationReason: reason,
            paidAmount: newPaidAmount,
            remainingBalance: 0,
            paymentStatus: totalBookingRefunded > 0 && newPaidAmount === 0
              ? "REFUNDED"
              : newPaidAmount > 0
                ? newPaidAmount >= Number(booking.paymentAmount) ? "PAID" : "PARTIALLY_PAID"
                : booking.paymentStatus,
          },
        });
      }
    });

    return NextResponse.json({
      success: true,
      alreadyProcessed: amount > 0 && refundAmountToProcess === 0,
      refunds: refunds.length ? refunds : priorRefunds,
      suggestedAmount: policy.suggestedAmount,
      refundPercentage: policy.percentage,
    });
  } catch (error) {
    console.error("POST booking refund failed:", error);
    return NextResponse.json({ error: error.message || "Unable to process this cancellation or refund." }, { status: error.status || 500 });
  }
}
