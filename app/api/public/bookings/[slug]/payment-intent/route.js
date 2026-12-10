import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { getVerifiedEmail } from "@/lib/guest-booking-otp";
import { getEffectivePaymentRequirement, getGuestBookingSelection, getRequiredDeposit, hashVerificationToken } from "@/lib/public-booking";
import { DEFAULT_VENDOR_SETTINGS, getZonedDayBounds, isBookingWithinWindow } from "@/lib/business-settings";
import { checkProfessionalAvailability } from "@/lib/professional-availability";
import { roundCurrencyAmount, toMinorCurrencyUnits } from "@/lib/booking-deposit";
import { buildEsewaPaymentFields, ESEWA_SANDBOX_PAYMENT_URL } from "@/lib/esewa";
import { calculateBookingPricing, createBookingPricingSnapshots, getBookingPricingFields, getBookingPricingLine, loadVendorPricingRules } from "@/lib/booking-pricing";

export async function POST(request, { params }) {
  try {
    const { slug } = await params;
    const body = await request.json();
    const verifiedEmail = getVerifiedEmail(body.verifiedEmailToken);
    if (!verifiedEmail) {
      return NextResponse.json({ success: false, message: "Verify your email before continuing." }, { status: 401 });
    }

    const vendor = await prisma.vendors.findFirst({
      where: { slug },
      select: {
        id: true,
        userId: true,
        name: true,
        stripeSecretKey: true,
        stripePublishableKey: true,
        esewaProductCode: true,
        esewaSecretKey: true,
        settings: {
          select: {
            onlineBookingEnabled: true,
            onlinePaymentsEnabled: true,
            countryCode: true,
            depositsEnabled: true,
            currencyCode: true,
            timeZone: true,
            cashPaymentsEnabled: true,
            payAtBusinessEnabled: true,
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
    if (!settings.onlinePaymentsEnabled) {
      return NextResponse.json({ success: false, message: "Online payments are currently unavailable for this business." }, { status: 403 });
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

    const pricingRules = await loadVendorPricingRules(prisma, vendor.id);
    const pricing = calculateBookingPricing({
      services: [service],
      ...pricingRules,
      currencyCode: settings.currencyCode,
      paymentChannel: "ONLINE",
    });
    const pricingLine = getBookingPricingLine(pricing, service.id);
    const paymentAmount = roundCurrencyAmount(pricingLine.totalAmount, settings.currencyCode);
    const bookingService = { ...service, price: paymentAmount };
    const paymentRequirement = getEffectivePaymentRequirement(bookingService, settings);
    const deposit = getRequiredDeposit({ ...bookingService, prepaymentType: paymentRequirement }, settings);
    if (!Number.isFinite(deposit) || deposit <= 0) {
      return NextResponse.json({ success: false, message: "This service does not require a deposit." }, { status: 400 });
    }
    const paymentProvider = body.paymentProvider || (settings.countryCode === "NP" ? "esewa" : "stripe");
    if (!["stripe", "esewa"].includes(paymentProvider)) {
      return NextResponse.json({ success: false, message: "Select a supported payment provider." }, { status: 400 });
    }
    if (
      (settings.countryCode === "NP" && paymentProvider !== "esewa")
      || (settings.countryCode !== "NP" && paymentProvider === "esewa")
      || (paymentProvider === "stripe" && !["AU", "US"].includes(settings.countryCode))
    ) {
      return NextResponse.json({ success: false, message: "The selected payment provider is not available in this country." }, { status: 403 });
    }
    if (paymentProvider === "esewa") {
      if (settings.countryCode !== "NP") {
        return NextResponse.json({ success: false, message: "eSewa is available only for businesses in Nepal." }, { status: 403 });
      }
      if (settings.currencyCode !== "NPR") {
        return NextResponse.json({ success: false, message: "Set the business currency to NPR before accepting eSewa payments." }, { status: 400 });
      }
      if (!vendor.esewaProductCode || !vendor.esewaSecretKey) {
        return NextResponse.json({ success: false, message: "eSewa sandbox is not configured for this business." }, { status: 503 });
      }
    } else if (!vendor.stripeSecretKey || !vendor.stripePublishableKey) {
      return NextResponse.json({ success: false, message: "Card payments are not configured for this business. Please contact the business." }, { status: 503 });
    }

    const location = await prisma.location.findFirst({
      where: { id: selection.locationId, vendorId: vendor.id },
      select: {
        businessHours: {
          select: { day: true, isOpen: true, openTime: true, closeTime: true },
        },
      },
    });
    const weekday = new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      timeZone: settings.timeZone,
    }).format(selection.scheduledAt);
    const hours = location?.businessHours.find((item) => item.day === weekday);
    const startMinutes = selection.startMinutes;
    const endMinutes = startMinutes + Number(service.duration);
    const openMinutes = hours?.openTime ? Number(hours.openTime.slice(0, 2)) * 60 + Number(hours.openTime.slice(3, 5)) : Number.MAX_SAFE_INTEGER;
    const closeMinutes = hours?.closeTime ? Number(hours.closeTime.slice(0, 2)) * 60 + Number(hours.closeTime.slice(3, 5)) : 0;
    if (!hours?.isOpen || startMinutes < openMinutes || endMinutes > closeMinutes || selection.scheduledAt <= new Date()) {
      return NextResponse.json({ success: false, message: "The selected time is no longer available. Choose another appointment time." }, { status: 409 });
    }

    if (selection.professionalId) {
      const professional = await prisma.professional.findFirst({
        where: {
          id: selection.professionalId,
          vendorId: vendor.id,
          locationId: selection.locationId,
        },
        select: { id: true, name: true },
      });
      if (!professional) {
        return NextResponse.json({ success: false, message: "The selected professional is no longer available." }, { status: 404 });
      }
      // Checked before any payment is started: working hours and time off.
      const unavailable = await checkProfessionalAvailability(
        professional,
        selection.scheduledAt,
        new Date(selection.scheduledAt.getTime() + Number(service.duration) * 60 * 1000),
        settings.timeZone,
      );
      if (unavailable) {
        return NextResponse.json({ success: false, message: unavailable.message, code: unavailable.code }, { status: 409 });
      }
    }

    const dayBounds = getZonedDayBounds(selection.date, settings.timeZone);
    if (!dayBounds) {
      return NextResponse.json({ success: false, message: "Unable to determine the selected business day." }, { status: 400 });
    }
    await prisma.bookings.updateMany({
      where: {
        locationId: selection.locationId,
        status: "PENDING_PAYMENT",
        esewaTransactionUuid: { not: null },
        paymentLinkExpiresAt: { lte: new Date() },
      },
      data: { status: "PAYMENT_EXPIRED", paymentStatus: "FAILED" },
    });
    const existingBookings = await prisma.bookings.findMany({
      where: {
        locationId: selection.locationId,
        professionalId: selection.professionalId,
        scheduledAt: { gte: dayBounds.start, lt: dayBounds.end },
        status: { notIn: ["CANCELED", "PAYMENT_EXPIRED"] },
      },
      select: { scheduledAt: true, scheduledEnd: true },
    });
    const scheduledEnd = new Date(selection.scheduledAt.getTime() + Number(service.duration) * 60 * 1000);
    const conflicts = existingBookings.some((booking) => {
      const existingStart = new Date(booking.scheduledAt);
      const existingEnd = booking.scheduledEnd ? new Date(booking.scheduledEnd) : new Date(existingStart.getTime() + Number(service.duration) * 60 * 1000);
      return selection.scheduledAt < existingEnd && scheduledEnd > existingStart;
    });
    if (conflicts) {
      return NextResponse.json({ success: false, message: "The selected time has just been booked. Choose another appointment time." }, { status: 409 });
    }

    if (paymentProvider === "esewa") {
      const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
      const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : null;
      if (!fullName || fullName.length > 120) {
        return NextResponse.json({ success: false, message: "Enter your full name." }, { status: 400 });
      }
      if (settings.currencyCode !== "NPR") {
        return NextResponse.json({ success: false, message: "eSewa payments require NPR currency." }, { status: 400 });
      }

      const transactionUuid = randomUUID();
      const transactionAmount = roundCurrencyAmount(deposit, "NPR");
      const pendingUntil = new Date(Date.now() + 15 * 60 * 1000);
      const startTime = selection.startTime;
      const endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;

      try {
        await prisma.$transaction(async (transaction) => {
          await transaction.bookings.updateMany({
            where: {
              locationId: selection.locationId,
              status: "PENDING_PAYMENT",
              esewaTransactionUuid: { not: null },
              paymentLinkExpiresAt: { lte: new Date() },
            },
            data: { status: "PAYMENT_EXPIRED", paymentStatus: "FAILED" },
          });
          const currentBookings = await transaction.bookings.findMany({
            where: {
              locationId: selection.locationId,
              professionalId: selection.professionalId,
              scheduledAt: { gte: dayBounds.start, lt: dayBounds.end },
              status: { notIn: ["CANCELED", "PAYMENT_EXPIRED"] },
            },
            select: { scheduledAt: true, scheduledEnd: true },
          });
          const hasConflict = currentBookings.some((booking) => {
            const existingStart = new Date(booking.scheduledAt);
            const existingEnd = booking.scheduledEnd
              ? new Date(booking.scheduledEnd)
              : new Date(existingStart.getTime() + Number(service.duration) * 60 * 1000);
            return selection.scheduledAt < existingEnd && scheduledEnd > existingStart;
          });
          if (hasConflict) {
            const error = new Error("The selected time has just been booked. Choose another appointment time.");
            error.status = 409;
            throw error;
          }

          let customer = await transaction.customer.findFirst({
            where: { vendorId: vendor.id, email: verifiedEmail },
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
                email: verifiedEmail,
                phone,
              },
            });
          }

          const booking = await transaction.bookings.create({
            data: {
              date: selection.scheduledAt,
              scheduledAt: selection.scheduledAt,
              scheduledEnd,
              startTime,
              endTime,
              userId: vendor.userId,
              serviceId: service.id,
              locationId: selection.locationId,
              professionalId: selection.professionalId,
              customerId: customer.id,
              customerName: fullName,
              customerEmail: verifiedEmail,
              customerPhone: phone,
              status: "PENDING_PAYMENT",
              paymentRequirement,
              paymentAmount,
              ...getBookingPricingFields(pricing, pricingLine),
              depositAmount: transactionAmount,
              paymentStatus: "UNPAID",
              paidAmount: 0,
              remainingBalance: Math.max(0, paymentAmount - transactionAmount),
              paymentGroupId: randomUUID(),
              paymentLinkExpiresAt: pendingUntil,
              esewaTransactionUuid: transactionUuid,
            },
          });
          await createBookingPricingSnapshots(transaction, booking.id, pricingLine);
        }, { isolationLevel: "Serializable" });
      } catch (error) {
        if (error.code === "P2034") {
          return NextResponse.json({ success: false, message: "The selected time has just been booked. Choose another appointment time." }, { status: 409 });
        }
        throw error;
      }

      const successUrl = new URL(`/book/${encodeURIComponent(slug)}/checkout/5`, request.url);
      successUrl.searchParams.set("locationId", selection.locationId);
      successUrl.searchParams.set("esewa", "success");
      const failureUrl = new URL(successUrl);
      failureUrl.searchParams.set("esewa", "failure");
      failureUrl.searchParams.set("transaction_uuid", transactionUuid);
      const fields = buildEsewaPaymentFields({
        amount: transactionAmount,
        transactionUuid,
        productCode: vendor.esewaProductCode,
        successUrl: successUrl.toString(),
        failureUrl: failureUrl.toString(),
        secretKey: vendor.esewaSecretKey,
      });

      return NextResponse.json({
        success: true,
        paymentProvider: "esewa",
        formUrl: ESEWA_SANDBOX_PAYMENT_URL,
        fields,
        pricing,
        depositAmount: transactionAmount,
        paymentRequirement,
      });
    }

    const stripe = new Stripe(vendor.stripeSecretKey, { apiVersion: "2023-10-16" });
    const pricingFingerprint = createHash("sha256").update(JSON.stringify(pricingLine)).digest("hex");
    const idempotencyKey = createHash("sha256")
      .update([vendor.id, service.id, selection.locationId, selection.professionalId || "", selection.scheduledAt.toISOString(), hashVerificationToken(body.verifiedEmailToken)].join(":"))
      .digest("hex");
    const paymentIntent = await stripe.paymentIntents.create({
      amount: toMinorCurrencyUnits(deposit, settings.currencyCode),
      currency: settings.currencyCode.toLowerCase(),
      receipt_email: verifiedEmail,
      description: `Guest booking deposit: ${service.name}`,
      metadata: {
        guestBooking: "true",
        vendorId: vendor.id,
        serviceId: service.id,
        paymentAmount: String(paymentAmount),
        paymentRequirement,
        depositAmount: String(deposit),
        depositType: service.depositType || "",
        depositValue: service.depositValue === null ? "" : String(service.depositValue),
        locationId: selection.locationId,
        professionalId: selection.professionalId || "",
        date: selection.date,
        startTime: selection.startTime,
        currencyCode: settings.currencyCode,
        verificationId: hashVerificationToken(body.verifiedEmailToken),
        pricingFingerprint,
      },
    }, { idempotencyKey });

    await prisma.bookingPricingQuote.upsert({
      where: { stripePaymentIntentId: paymentIntent.id },
      create: {
        stripePaymentIntentId: paymentIntent.id,
        vendorId: vendor.id,
        serviceId: service.id,
        locationId: selection.locationId,
        professionalId: selection.professionalId || null,
        scheduledAt: selection.scheduledAt,
        startTime: selection.startTime,
        customerEmail: verifiedEmail,
        verificationId: hashVerificationToken(body.verifiedEmailToken),
        currencyCode: settings.currencyCode,
        paymentRequirement,
        paymentAmount,
        depositAmount: deposit,
        pricingServiceAmount: pricingLine.serviceAmount.toFixed(4),
        pricingChargeAmount: pricingLine.chargeAmount.toFixed(4),
        pricingTaxAmount: pricingLine.taxAmount.toFixed(4),
        pricingTotalAmount: pricingLine.totalAmount.toFixed(4),
        pricingChannel: pricing.paymentChannel,
        pricingSnapshot: pricingLine,
        pricingFingerprint,
      },
      update: {},
    });

    return NextResponse.json({
      success: true,
      clientSecret: paymentIntent.client_secret,
      publishableKey: vendor.stripePublishableKey,
      depositAmount: deposit,
      paymentRequirement,
      currencyCode: settings.currencyCode,
      pricing,
    });
  } catch (error) {
    console.error("Guest booking payment setup failed:", error);
    if (error.type === "StripeIdempotencyError") {
      return NextResponse.json(
        { success: false, message: "Pricing changed while checkout was open. Restart checkout to see the updated total." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { success: false, message: error.message || "Unable to set up the deposit payment." },
      { status: error.status || 500 },
    );
  }
}
