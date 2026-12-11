import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { getVerifiedEmail } from "@/lib/guest-booking-otp";
import { sendGuestBookingConfirmationEmail } from "@/lib/emails/guestBooking";
import { getGuestBookingSelection, getRequiredDeposit, getEffectivePaymentRequirement, hashVerificationToken } from "@/lib/public-booking";
import { DEFAULT_VENDOR_SETTINGS, getZonedDayBounds, isBookingWithinWindow } from "@/lib/business-settings";
import { assertProfessionalAvailable } from "@/lib/professional-availability";
import { roundCurrencyAmount, toMinorCurrencyUnits } from "@/lib/booking-deposit";
import { ESEWA_SANDBOX_STATUS_URL, verifyEsewaResponse } from "@/lib/esewa";
import { calculateBookingPricing, createBookingPricingSnapshots, getBookingPricingFields, getBookingPricingLine, loadVendorPricingRules } from "@/lib/booking-pricing";

function getMinutes(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatTime(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function apiError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function getEsewaResponsePayload(encodedResponse) {
  try {
    const response = JSON.parse(Buffer.from(encodedResponse.replaceAll(" ", "+"), "base64").toString("utf8"));
    if (!response || typeof response !== "object" || typeof response.transaction_uuid !== "string") {
      throw new Error("Missing transaction UUID.");
    }
    return response;
  } catch {
    throw apiError("Invalid eSewa payment response.", 400);
  }
}

function amountInMinorUnits(value) {
  const amount = Number(String(value).replaceAll(",", ""));
  if (!Number.isFinite(amount)) throw apiError("Invalid eSewa payment amount.", 400);
  return toMinorCurrencyUnits(amount, "NPR");
}

function getSavedPriceBreakdown(booking) {
  return {
    serviceAmount: Number(booking.pricingServiceAmount ?? booking.service?.price ?? 0),
    chargeSnapshots: booking.chargeSnapshots || [],
    taxSnapshots: booking.taxSnapshots || [],
    totalAmount: Number(booking.paymentAmount || 0),
  };
}

async function confirmEsewaPayment(slug, encodedResponse, requestedTransactionUuid) {
  const unverifiedResponse = encodedResponse ? getEsewaResponsePayload(encodedResponse) : null;
  const transactionUuid = unverifiedResponse?.transaction_uuid || requestedTransactionUuid;
  if (!transactionUuid || typeof transactionUuid !== "string") {
    throw apiError("Missing eSewa transaction UUID.", 400);
  }
  const booking = await prisma.bookings.findUnique({
    where: { esewaTransactionUuid: transactionUuid },
    include: { service: true, professional: true, location: true, chargeSnapshots: true, taxSnapshots: true },
  });
  if (!booking) {
    throw apiError("The eSewa payment booking was not found.", 404);
  }

  const vendor = await prisma.vendors.findFirst({
    where: { id: booking.service.vendorId, slug },
    select: {
      id: true,
      name: true,
      image: true,
      esewaProductCode: true,
      esewaSecretKey: true,
      settings: {
        select: {
          countryCode: true,
          currencyCode: true,
          manualBookingApproval: true,
          notifyBookingConfirmation: true,
        },
      },
    },
  });
  if (!vendor || !vendor.esewaProductCode || !vendor.esewaSecretKey) {
    throw apiError("eSewa sandbox is not configured for this business.", 503);
  }
  const settings = { ...DEFAULT_VENDOR_SETTINGS, ...vendor.settings };
  if (settings.countryCode !== "NP" || settings.currencyCode !== "NPR") {
    throw apiError("eSewa payments require a Nepal-based business using NPR.", 400);
  }

  const expectedAmount = amountInMinorUnits(booking.depositAmount);
  let response = null;
  if (encodedResponse) {
    try {
      response = verifyEsewaResponse(encodedResponse, vendor.esewaSecretKey);
    } catch (error) {
      throw apiError(error.message || "The eSewa payment response could not be verified.", 400);
    }
    if (
      response.status !== "COMPLETE"
      || response.transaction_uuid !== booking.esewaTransactionUuid
      || response.product_code !== vendor.esewaProductCode
      || amountInMinorUnits(response.total_amount) !== expectedAmount
    ) {
      throw apiError("The eSewa payment could not be verified.", 400);
    }
  }

  const statusUrl = new URL(ESEWA_SANDBOX_STATUS_URL);
  statusUrl.searchParams.set("product_code", vendor.esewaProductCode);
  statusUrl.searchParams.set("total_amount", Number(booking.depositAmount).toFixed(2));
  statusUrl.searchParams.set("transaction_uuid", transactionUuid);
  let statusResponse;
  try {
    statusResponse = await fetch(statusUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw apiError("Unable to reach eSewa to verify the payment status.", 502);
  }
  let transactionStatus;
  try {
    transactionStatus = await statusResponse.json();
  } catch {
    throw apiError("eSewa returned an invalid transaction status.", 502);
  }
  if (!statusResponse.ok || !transactionStatus || typeof transactionStatus !== "object" || Array.isArray(transactionStatus)) {
    throw apiError("Unable to verify the eSewa transaction status.", 502);
  }
  const statusAmount = Number(String(transactionStatus.total_amount ?? "").replaceAll(",", ""));
  if (!Number.isFinite(statusAmount)) {
    throw apiError("eSewa returned an invalid transaction amount.", 502);
  }
  if (
    transactionStatus.status !== "COMPLETE"
    || transactionStatus.product_code !== vendor.esewaProductCode
    || transactionStatus.transaction_uuid !== booking.esewaTransactionUuid
    || toMinorCurrencyUnits(statusAmount, "NPR") !== expectedAmount
  ) {
    throw apiError("eSewa has not confirmed this payment. If funds were deducted, contact the business before trying again.", 409);
  }

  const paidAmount = roundCurrencyAmount(Number(booking.depositAmount), "NPR");
  const { confirmedBooking, newlyPaid, bookingConflict } = await prisma.$transaction(async (transaction) => {
    const currentBooking = await transaction.bookings.findUnique({
      where: { id: booking.id },
      include: { service: true, professional: true, location: true, chargeSnapshots: true, taxSnapshots: true },
    });
    if (!currentBooking) throw apiError("The eSewa payment booking was not found.", 404);
    if (currentBooking.esewaReferenceId || currentBooking.paymentStatus === "PAID" || currentBooking.paymentStatus === "PARTIALLY_PAID") {
      return { confirmedBooking: currentBooking, newlyPaid: false, bookingConflict: false };
    }
    if (!["PENDING_PAYMENT", "PAYMENT_EXPIRED"].includes(currentBooking.status)) {
      throw apiError("This booking is no longer available. If your eSewa payment was deducted, contact the business immediately.", 409);
    }

    const dayBounds = getZonedDayBounds(
      new Intl.DateTimeFormat("en-CA", { timeZone: settings.timeZone }).format(currentBooking.scheduledAt),
      settings.timeZone,
    );
    if (!dayBounds) {
      throw apiError("Unable to verify the appointment time. If your eSewa payment was deducted, contact the business.", 409);
    }
    const overlappingBookings = await transaction.bookings.findMany({
      where: {
        id: { not: currentBooking.id },
        locationId: currentBooking.locationId,
        professionalId: currentBooking.professionalId,
        scheduledAt: { gte: dayBounds.start, lt: dayBounds.end },
        status: { notIn: ["CANCELED", "PAYMENT_EXPIRED"] },
      },
      select: { scheduledAt: true, scheduledEnd: true },
    });
    const duration = Number(currentBooking.service.duration);
    const scheduledEnd = currentBooking.scheduledEnd
      ? new Date(currentBooking.scheduledEnd)
      : new Date(currentBooking.scheduledAt.getTime() + duration * 60 * 1000);
    const hasConflict = overlappingBookings.some((otherBooking) => {
      const otherStart = new Date(otherBooking.scheduledAt);
      const otherEnd = otherBooking.scheduledEnd
        ? new Date(otherBooking.scheduledEnd)
        : new Date(otherStart.getTime() + duration * 60 * 1000);
      return currentBooking.scheduledAt < otherEnd && scheduledEnd > otherStart;
    });
    if (hasConflict) {
      await transaction.bookings.update({
        where: { id: currentBooking.id },
        data: { status: "PAYMENT_EXPIRED", paymentStatus: "FAILED" },
      });
      return { confirmedBooking: currentBooking, newlyPaid: false, bookingConflict: true };
    }

    const updatedBooking = await transaction.bookings.update({
      where: { id: currentBooking.id },
      data: {
        status: settings.manualBookingApproval ? "PENDING" : "CONFIRMED",
        paymentStatus: paidAmount >= currentBooking.paymentAmount ? "PAID" : "PARTIALLY_PAID",
        paidAmount,
        remainingBalance: Math.max(0, currentBooking.paymentAmount - paidAmount),
        paymentLinkExpiresAt: null,
        esewaReferenceId: transactionStatus.ref_id || response?.transaction_code || null,
      },
      include: { service: true, professional: true, location: true, chargeSnapshots: true, taxSnapshots: true },
    });
    await transaction.payment.create({
      data: {
        bookingId: currentBooking.id,
        amount: paidAmount,
        method: "ESEWA",
        type: paidAmount >= currentBooking.paymentAmount ? "BALANCE" : "DEPOSIT",
        status: "PAID",
      },
    });
      return { confirmedBooking: updatedBooking, newlyPaid: true, bookingConflict: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  if (bookingConflict) {
      throw apiError("The eSewa payment was received, but this appointment is no longer available. Contact the business immediately to arrange a refund or another time.", 409);
  }

  let emailSent = false;
  let emailError = null;
  if (newlyPaid && settings.notifyBookingConfirmation && !settings.manualBookingApproval) {
    try {
      await sendGuestBookingConfirmationEmail({
        email: confirmedBooking.customerEmail,
        name: confirmedBooking.customerName || "Customer",
        businessName: vendor.name,
        serviceName: confirmedBooking.service.name,
        professionalName: confirmedBooking.professional?.name,
        locationName: confirmedBooking.location?.name || "Business location",
        date: new Intl.DateTimeFormat("en-CA", { timeZone: settings.timeZone }).format(confirmedBooking.scheduledAt),
        time: confirmedBooking.startTime,
        paidAmount,
        remainingBalance: confirmedBooking.remainingBalance,
        currencyCode: settings.currencyCode,
        pricingBreakdown: getSavedPriceBreakdown(confirmedBooking),
        vendor,
      });
      emailSent = true;
    } catch (error) {
      emailError = "Your booking is confirmed, but we could not send the confirmation email.";
      console.error("eSewa booking confirmation email failed:", error);
    }
  }
  return { booking: confirmedBooking, emailSent, emailError };
}

export async function POST(request, { params }) {
  let paymentIntentToRefund = null;
  let stripeClient = null;

  try {
    const { slug } = await params;
    const body = await request.json();
    if (typeof body.esewaResponseData === "string" || typeof body.esewaTransactionUuid === "string") {
      const result = await confirmEsewaPayment(slug, body.esewaResponseData, body.esewaTransactionUuid);
      return NextResponse.json({ success: true, ...result });
    }
    const email = getVerifiedEmail(body.verifiedEmailToken);
    if (!email) {
      return NextResponse.json({ success: false, message: "Verify your email before confirming the booking." }, { status: 401 });
    }

    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : null;
    if (!fullName || fullName.length > 120) {
      return NextResponse.json({ success: false, message: "Enter your full name." }, { status: 400 });
    }

    const vendor = await prisma.vendors.findFirst({
      where: { slug },
      select: {
        id: true,
        userId: true,
        name: true,
        image: true,
        stripeSecretKey: true,
        settings: {
          select: {
            onlineBookingEnabled: true,
            manualBookingApproval: true,
            onlinePaymentsEnabled: true,
            depositsEnabled: true,
            cashPaymentsEnabled: true,
            payAtBusinessEnabled: true,
            notifyBookingConfirmation: true,
            currencyCode: true,
            timeZone: true,
            minAdvanceNoticeMinutes: true,
            maxAdvanceBookingDays: true,
          },
        },
      },
    });
    if (!vendor) {
      return NextResponse.json({ success: false, message: "Business not found." }, { status: 404 });
    }
    const settings = { ...DEFAULT_VENDOR_SETTINGS, ...vendor.settings };
    if (!settings.onlineBookingEnabled || (!settings.onlinePaymentsEnabled && !settings.cashPaymentsEnabled && !settings.payAtBusinessEnabled)) {
      return NextResponse.json({ success: false, message: "Online booking is currently unavailable for this business." }, { status: 403 });
    }
    const selection = getGuestBookingSelection(body, settings.timeZone);
    if (!isBookingWithinWindow(selection.scheduledAt, selection.date, settings, settings.timeZone)) {
      return NextResponse.json({ success: false, message: "The selected time is outside this business's booking window." }, { status: 409 });
    }

    const service = await prisma.service.findFirst({
      where: { id: selection.serviceId, vendorId: vendor.id, locationId: selection.locationId },
      include: { chargeOverrides: true, taxOverrides: true },
    });
    if (!service) {
      return NextResponse.json({ success: false, message: "The selected service is no longer available." }, { status: 404 });
    }

    let pricing;
    let pricingLine;
    let paymentAmount = 0;
    let paymentRequirement = "pay_later";
    let deposit = 0;
    if (!body.paymentIntentId) {
      const pricingRules = await loadVendorPricingRules(prisma, vendor.id);
      pricing = calculateBookingPricing({
        services: [service],
        ...pricingRules,
        currencyCode: settings.currencyCode,
        paymentChannel: "IN_PERSON",
      });
      pricingLine = getBookingPricingLine(pricing, service.id);
      paymentAmount = roundCurrencyAmount(pricingLine.totalAmount, settings.currencyCode);
      paymentRequirement = getEffectivePaymentRequirement({ ...service, price: paymentAmount }, settings);
      deposit = getRequiredDeposit({ ...service, price: paymentAmount }, settings);
      if (!Number.isFinite(paymentAmount) || paymentAmount < 0 || !Number.isFinite(deposit) || deposit < 0) {
        return NextResponse.json({ success: false, message: "The service payment requirement is invalid." }, { status: 400 });
      }
    }

    let stripePaymentIntentId = null;
    if (body.paymentIntentId) {
      if (!vendor.stripeSecretKey) {
        return NextResponse.json({ success: false, message: "Card payments are not configured for this business." }, { status: 503 });
      }
      stripeClient = new Stripe(vendor.stripeSecretKey, { apiVersion: "2023-10-16" });
      const paymentIntent = await stripeClient.paymentIntents.retrieve(body.paymentIntentId);
      const metadata = paymentIntent.metadata || {};
      const quote = await prisma.bookingPricingQuote.findFirst({
        where: { stripePaymentIntentId: paymentIntent.id, vendorId: vendor.id, serviceId: service.id },
      });
      if (!quote) {
        return NextResponse.json({ success: false, message: "The saved booking price could not be verified. Please restart checkout." }, { status: 409 });
      }
      const expectedCurrencyCode = quote.currencyCode;
      const expectedCurrency = expectedCurrencyCode.toLowerCase();
      const snapshotPaymentAmount = Number(quote.paymentAmount);
      const snapshotDeposit = Number(quote.depositAmount);
      const snapshotRequirement = quote.paymentRequirement;
      const validSnapshot = Number.isFinite(snapshotPaymentAmount)
        && snapshotPaymentAmount >= 0
        && Number.isFinite(snapshotDeposit)
        && snapshotDeposit > 0
        && snapshotDeposit <= snapshotPaymentAmount
        && ["deposit", "full"].includes(snapshotRequirement);
      const paymentMatches =
        validSnapshot &&
        paymentIntent.status === "succeeded" &&
        paymentIntent.currency === expectedCurrency &&
        paymentIntent.amount === toMinorCurrencyUnits(snapshotDeposit, expectedCurrencyCode) &&
        metadata.pricingFingerprint === quote.pricingFingerprint &&
        metadata.guestBooking === "true" &&
        metadata.vendorId === vendor.id &&
        metadata.serviceId === service.id &&
        metadata.locationId === selection.locationId &&
        metadata.professionalId === (selection.professionalId || "") &&
        metadata.date === selection.date &&
        metadata.startTime === selection.startTime &&
        metadata.verificationId === hashVerificationToken(body.verifiedEmailToken) &&
        quote.verificationId === hashVerificationToken(body.verifiedEmailToken) &&
        quote.customerEmail === email &&
        quote.locationId === selection.locationId &&
        quote.professionalId === (selection.professionalId || null) &&
        quote.startTime === selection.startTime &&
        quote.scheduledAt.getTime() === selection.scheduledAt.getTime();

      if (!paymentMatches) {
        return NextResponse.json({ success: false, message: "The deposit payment could not be verified." }, { status: 400 });
      }

      const existingPaymentBooking = await prisma.bookings.findFirst({
        where: { stripePaymentIntentId: paymentIntent.id },
        include: { service: true, professional: true, location: true, chargeSnapshots: true, taxSnapshots: true },
      });
      if (existingPaymentBooking) {
        let emailSent = false;
        let emailError = null;
        if (settings.notifyBookingConfirmation && !settings.manualBookingApproval) {
          try {
            await sendGuestBookingConfirmationEmail({
              email,
              name: existingPaymentBooking.customerName || fullName,
              businessName: vendor.name,
              serviceName: existingPaymentBooking.service.name,
              professionalName: existingPaymentBooking.professional?.name,
              locationName: existingPaymentBooking.location?.name || "Business location",
              date: selection.date,
              time: existingPaymentBooking.startTime,
              paidAmount: existingPaymentBooking.paidAmount,
              remainingBalance: existingPaymentBooking.remainingBalance,
              currencyCode: existingPaymentBooking.pricingCurrencyCode || settings.currencyCode,
              pricingBreakdown: getSavedPriceBreakdown(existingPaymentBooking),
              vendor,
            });
            emailSent = true;
          } catch (error) {
            emailError = "Your booking is confirmed, but we could not send the confirmation email.";
            console.error("Guest booking confirmation email retry failed:", error);
          }
        }
        return NextResponse.json({ success: true, booking: existingPaymentBooking, emailSent, emailError });
      }

      paymentAmount = roundCurrencyAmount(snapshotPaymentAmount, expectedCurrencyCode);
      deposit = roundCurrencyAmount(snapshotDeposit, expectedCurrencyCode);
      paymentRequirement = snapshotRequirement;
      pricingLine = quote.pricingSnapshot;
      pricing = { currencyCode: quote.currencyCode, paymentChannel: quote.pricingChannel };
      paymentIntentToRefund = paymentIntent.id;
      stripePaymentIntentId = paymentIntent.id;
    } else if (deposit > 0) {
      return NextResponse.json({ success: false, message: "Complete the required deposit payment to confirm this booking." }, { status: 400 });
    }

    const professional = selection.professionalId
      ? await prisma.professional.findFirst({
          where: {
            id: selection.professionalId,
            vendorId: vendor.id,
            locationId: selection.locationId,
          },
          select: { id: true, name: true },
        })
      : null;
    if (selection.professionalId && !professional) {
      throw apiError("The selected professional is no longer available.", 409);
    }

    const location = await prisma.location.findFirst({
      where: { id: selection.locationId, vendorId: vendor.id },
      select: {
        id: true,
        name: true,
        businessHours: {
          select: { day: true, isOpen: true, openTime: true, closeTime: true },
        },
      },
    });
    if (!location) {
      throw apiError("The selected location is no longer available.", 409);
    }
    const weekday = new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      timeZone: settings.timeZone,
    }).format(selection.scheduledAt);
    const hours = location?.businessHours.find((item) => item.day === weekday);
    const closeMinutes = hours?.closeTime ? getMinutes(hours.closeTime) : 0;
    const openMinutes = hours?.openTime ? getMinutes(hours.openTime) : Number.MAX_SAFE_INTEGER;
    const duration = Number(service.duration);
    if (!hours?.isOpen || !Number.isFinite(duration) || duration <= 0 || selection.startMinutes < openMinutes || selection.startMinutes + duration > closeMinutes) {
      throw apiError("The selected time is no longer available. Please choose another appointment time.", 409);
    }

    if (selection.scheduledAt <= new Date()) {
      throw apiError("The selected appointment time has passed.", 409);
    }

    const startTime = selection.startTime;
    const endTime = formatTime(selection.startMinutes + duration);
    const scheduledEnd = new Date(selection.scheduledAt.getTime() + duration * 60 * 1000);
    // Working hours and time off. Throwing here refunds a Stripe deposit (see the catch below).
    await assertProfessionalAvailable(professional, selection.scheduledAt, scheduledEnd, settings.timeZone);
    const dayBounds = getZonedDayBounds(selection.date, settings.timeZone);
    if (!dayBounds) {
      throw apiError("Unable to determine the selected business day.", 400);
    }

    const { booking, alreadyConfirmed } = await prisma.$transaction(async (transaction) => {
      await transaction.bookings.updateMany({
        where: {
          locationId: selection.locationId,
          status: "PENDING_PAYMENT",
          esewaTransactionUuid: { not: null },
          paymentLinkExpiresAt: { lte: new Date() },
        },
        data: { status: "PAYMENT_EXPIRED", paymentStatus: "FAILED" },
      });
      const previousBooking = await transaction.bookings.findFirst({
        where: {
          serviceId: service.id,
          locationId: selection.locationId,
          professionalId: selection.professionalId,
          scheduledAt: selection.scheduledAt,
          customerEmail: email,
          stripePaymentIntentId,
          status: { notIn: ["CANCELED", "PAYMENT_EXPIRED"] },
        },
        include: { service: true, chargeSnapshots: true, taxSnapshots: true },
      });
      if (previousBooking) return { booking: previousBooking, alreadyConfirmed: true };

      const overlappingBookings = await transaction.bookings.findMany({
        where: {
          locationId: selection.locationId,
          professionalId: selection.professionalId,
          scheduledAt: { gte: dayBounds.start, lt: dayBounds.end },
          status: { notIn: ["CANCELED", "PAYMENT_EXPIRED"] },
        },
        select: { scheduledAt: true, scheduledEnd: true },
      });

      const overlaps = overlappingBookings.some((existing) => {
        const existingStart = new Date(existing.scheduledAt);
        const existingEnd = existing.scheduledEnd ? new Date(existing.scheduledEnd) : new Date(existingStart.getTime() + duration * 60 * 1000);
        return selection.scheduledAt < existingEnd && scheduledEnd > existingStart;
      });
      if (overlaps) {
        throw apiError("That appointment time has just been booked. Please choose another time.", 409);
      }
      // Re-checked inside the transaction so time off added a moment ago still counts.
      await assertProfessionalAvailable(professional, selection.scheduledAt, scheduledEnd, settings.timeZone, transaction);

      let customer = await transaction.customer.findFirst({
        where: { vendorId: vendor.id, email },
      });
      if (customer) {
        customer = await transaction.customer.update({
          where: { id: customer.id },
          data: { fullName, phone: phone || customer.phone },
        });
      } else {
        const customerCount = await transaction.customer.count({ where: { vendorId: vendor.id } });
        customer = await transaction.customer.create({
          data: {
            vendorId: vendor.id,
            customerCode: `CUST-${String(customerCount + 1).padStart(5, "0")}`,
            fullName,
            email,
            phone,
          },
        });
      }

      const paidAmount = deposit > 0 ? roundCurrencyAmount(deposit, settings.currencyCode) : 0;
      const booking = await transaction.bookings.create({
        data: {
          date: selection.scheduledAt,
          scheduledAt: selection.scheduledAt,
          scheduledEnd,
          startTime,
          endTime,
          userId: vendor.userId,
          serviceId: service.id,
          locationId: location.id,
          professionalId: professional?.id || null,
          customerId: customer.id,
          customerName: fullName,
          customerEmail: email,
          customerPhone: phone,
          status: settings.manualBookingApproval ? "PENDING" : "CONFIRMED",
          paymentRequirement: paymentRequirement || "pay_later",
          paymentAmount,
          depositAmount: deposit,
          ...getBookingPricingFields(pricing, pricingLine),
          paymentStatus: paidAmount >= paymentAmount ? "PAID" : paidAmount > 0 ? "PARTIALLY_PAID" : "UNPAID",
          paidAmount,
          remainingBalance: Math.max(0, paymentAmount - paidAmount),
          stripePaymentIntentId,
          paymentGroupId: randomUUID(),
          payments: paidAmount > 0
            ? {
                create: {
                  amount: paidAmount,
                  method: "CARD",
                  type: paidAmount >= paymentAmount ? "BALANCE" : "DEPOSIT",
                  status: "PAID",
                },
              }
            : undefined,
        },
      });
      await createBookingPricingSnapshots(transaction, booking.id, pricingLine);
      if (stripePaymentIntentId) {
        await transaction.bookingPricingQuote.update({
          where: { stripePaymentIntentId },
          data: { bookingId: booking.id },
        });
      }
      const savedBooking = await transaction.bookings.findUnique({
        where: { id: booking.id },
        include: { service: true, chargeSnapshots: true, taxSnapshots: true },
      });
      return { booking: savedBooking, alreadyConfirmed: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    let emailSent = !settings.notifyBookingConfirmation;
    let emailError = null;
    try {
      if (!settings.notifyBookingConfirmation || settings.manualBookingApproval) {
        return NextResponse.json({ success: true, booking, emailSent: false, emailError: null }, { status: alreadyConfirmed ? 200 : 201 });
      }
      await sendGuestBookingConfirmationEmail({
        email,
        name: fullName,
        businessName: vendor.name,
        serviceName: service.name,
        professionalName: professional?.name,
        locationName: location.name || "Business location",
        date: selection.date,
        time: selection.time,
        paidAmount: deposit,
        remainingBalance: Math.max(0, paymentAmount - deposit),
        currencyCode: settings.currencyCode,
        pricingBreakdown: {
          serviceAmount: pricingLine.serviceAmount,
          chargeSnapshots: pricingLine.chargeSnapshots,
          taxSnapshots: pricingLine.taxSnapshots,
          totalAmount: paymentAmount,
        },
        vendor,
      });
    } catch (error) {
      emailSent = false;
      emailError = "Your booking is confirmed, but we could not send the confirmation email.";
      console.error("Guest booking confirmation email failed:", error);
    }

    return NextResponse.json({ success: true, booking, emailSent, emailError }, { status: alreadyConfirmed ? 200 : 201 });
  } catch (error) {
    console.error("Guest booking confirmation failed:", error);
    let message = error.code === "P2034"
      ? "That appointment time has just been booked. Please choose another time."
      : error.message || "Unable to confirm the booking.";
    if (paymentIntentToRefund && stripeClient) {
      try {
        await stripeClient.refunds.create({ payment_intent: paymentIntentToRefund });
        message = `${message} The deposit payment has been refunded.`;
      } catch (refundError) {
        console.error("Refund failed after guest booking slot conflict:", refundError);
        message = `${message} Your card was charged and the refund could not be started automatically; contact the business.`;
      }
    }
    const status = error.code === "P2034" ? 409 : error.status || 500;
    return NextResponse.json({ success: false, message }, { status });
  }
}
