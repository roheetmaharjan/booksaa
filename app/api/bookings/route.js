import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";
import { createCustomerCode, findCustomerDuplicates, getCurrentVendorOrThrow, normalizeEmail, normalizePhone } from "@/lib/customer-crm";
import { getVendorSettings, zonedDateTimeToDate } from "@/lib/business-settings";
import { getEffectivePaymentRequirement, getRequiredDeposit } from "@/lib/public-booking";
import { roundCurrencyAmount } from "@/lib/booking-deposit";
import { calculateBookingPricing, createBookingPricingSnapshots, getBookingPricingFields, getBookingPricingLine, loadVendorPricingRules } from "@/lib/booking-pricing";
import { sendPaymentLinkEmail, sendBookingConfirmationEmail } from "@/lib/emails/sendBookingEmails";
import { BookingStatus } from "@/constants/enums";

function formatTimeInTimeZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.hour}:${values.minute}`;
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);

    const locationId = searchParams.get("locationId");
    const professionalId = searchParams.get("professionalId");
    const startDate = searchParams.get("startDate") || searchParams.get("start");
    const endDate = searchParams.get("endDate") || searchParams.get("end");
    const vendorId = searchParams.get("vendorId");

    // Dynamic auto-expiration of unpaid payment-link bookings
    const now = new Date();
    await prisma.bookings.updateMany({
      where: {
        status: "PENDING_PAYMENT",
        paymentLinkExpiresAt: { lt: now },
      },
      data: {
        status: BookingStatus.PAYMENT_EXPIRED,
      },
    });

    // Build filter object
    const where = {};

    if (vendorId) {
      try {
        // Get all professionals for this vendor
        const professionals = await prisma.professional.findMany({
          where: { vendorId },
          select: { id: true },
        });
        where.professionalId = { in: professionals.map((p) => p.id) };
      } catch (error) {
        console.error("Error fetching professionals:", error);
      }
    }

    if (professionalId) {
      where.professionalId = professionalId;
    }

    if (locationId) {
      where.locationId = locationId;
    }

    // Date range filtering
    if (startDate || endDate) {
      where.date = {};
      if (startDate) {
        where.date.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setDate(end.getDate() + 1);
        where.date.lt = end;
      }
    }

    // Fetch bookings with relations
    const bookings = await prisma.bookings.findMany({
      where,
      include: {
        service: true,
        customer: true,
        chargeSnapshots: true,
        taxSnapshots: true,
        payments: {
          orderBy: { createdAt: "asc" },
        },
        professional: {
          include: {
            role: true,
          },
        },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });

    return Response.json({ bookings: bookings || [] }, { status: 200 });
  } catch (error) {
    console.error("Fetch bookings error:", error);
    return Response.json({ bookings: [] }, { status: 200 });
  }
}

export async function POST(req) {
  try {
    const session = await getCurrentSession();
    const vendor = await getCurrentVendorOrThrow(session);
    const vendorSettings = await getVendorSettings(vendor.id);
    const body = await req.json();

    // Support single serviceId or array of serviceIds
    const serviceIds = Array.isArray(body.serviceIds)
      ? body.serviceIds
      : body.serviceId
      ? [body.serviceId]
      : [];

    if (serviceIds.length === 0 || (!body.scheduledAt && !(body.date && body.startTime))) {
      return Response.json({ error: "Service and scheduled time are required." }, { status: 400 });
    }
    const requestedStartTime = body.date && body.startTime
      ? zonedDateTimeToDate(body.date, body.startTime, vendorSettings.timeZone)
      : new Date(body.scheduledAt);
    if (!requestedStartTime || Number.isNaN(requestedStartTime.getTime())) {
      return Response.json({ error: "The selected business date and time are invalid." }, { status: 400 });
    }

    // Fetch details of selected services
    const services = await prisma.service.findMany({
      where: {
        id: { in: serviceIds },
        vendorId: vendor.id,
      },
      include: { chargeOverrides: true, taxOverrides: true },
    });

    if (services.length !== serviceIds.length) {
      return Response.json({ error: "One or more services not found for this business." }, { status: 404 });
    }

    let existingBooking = null;
    let existingGroupBookings = [];
    if (body.addToBookingId) {
      existingBooking = await prisma.bookings.findFirst({
        where: { id: body.addToBookingId, service: { vendorId: vendor.id } },
        select: {
          id: true,
          paymentGroupId: true,
          status: true,
          customerId: true,
          customerName: true,
          customerEmail: true,
          customerPhone: true,
          locationId: true,
        },
      });
      if (!existingBooking) {
        return Response.json({ error: "Appointment not found." }, { status: 404 });
      }
      if (!existingBooking.paymentGroupId || ["COMPLETED", "CANCELED", "PAYMENT_EXPIRED"].includes(existingBooking.status)) {
        return Response.json({ error: "A service cannot be added to this appointment." }, { status: 409 });
      }

      existingGroupBookings = await prisma.bookings.findMany({
        where: {
          paymentGroupId: existingBooking.paymentGroupId,
          service: { vendorId: vendor.id },
        },
        select: { serviceId: true, scheduledEnd: true },
      });
      if (existingGroupBookings.some((booking) => serviceIds.includes(booking.serviceId))) {
        return Response.json({ error: "This service is already part of the appointment." }, { status: 409 });
      }
      if (existingBooking.locationId && services.some((service) => service.locationId !== existingBooking.locationId)) {
        return Response.json({ error: "Services must be at the same location as the appointment." }, { status: 400 });
      }
      const lastScheduledEnd = existingGroupBookings
        .map((booking) => booking.scheduledEnd)
        .filter(Boolean)
        .sort((left, right) => new Date(right) - new Date(left))[0];
      if (lastScheduledEnd && requestedStartTime < new Date(lastScheduledEnd)) {
        return Response.json({ error: "The added service must start after the appointment's existing services." }, { status: 400 });
      }
      if (body.customerId && body.customerId !== existingBooking.customerId) {
        return Response.json({ error: "The appointment customer cannot be changed while adding a service." }, { status: 400 });
      }
    }

    // Customer resolution
    const email = existingBooking?.customerEmail || normalizeEmail(body.customerEmail);
    const phone = existingBooking?.customerPhone || normalizePhone(body.customerPhone);
    let customer = null;

    const requestedCustomerId = existingBooking?.customerId || body.customerId;
    if (requestedCustomerId) {
      customer = await prisma.customer.findFirst({
        where: { id: requestedCustomerId, vendorId: vendor.id },
      });
    }

    if (!customer && (email || phone || body.customerName)) {
      const duplicates = await findCustomerDuplicates(vendor.id, { email, phone });
      customer = duplicates[0] || null;

      if (!customer && body.customerName) {
        customer = await prisma.customer.create({
          data: {
            vendorId: vendor.id,
            customerCode: await createCustomerCode(vendor.id),
            fullName: body.customerName,
            email,
            phone,
            notes: body.notes || null,
          },
        });
      }
    }

    const customerName = existingBooking?.customerName || customer?.fullName || body.customerName || "Customer";
    const customerEmail = existingBooking?.customerEmail || customer?.email || email;

    // Fetch professional details if any
    const professional = body.professionalId
      ? await prisma.professional.findFirst({ where: { id: body.professionalId, vendorId: vendor.id } })
      : null;

    const paymentOption = existingBooking ? "pay_later" : body.paymentOption || "pay_later";
    const pricingChannel = ["collect_now_card", "send_link"].includes(paymentOption) ? "ONLINE" : "IN_PERSON";
    const pricingRules = await loadVendorPricingRules(prisma, vendor.id);
    const pricing = calculateBookingPricing({
      services,
      ...pricingRules,
      currencyCode: vendorSettings.currencyCode,
      paymentChannel: pricingChannel,
    });

    // Calculate the payment requirement from each final service total.
    let totalAmount = 0;
    let totalDepositRequired = 0;
    const servicesPaymentInfo = services.map((svc) => {
      const pricingLine = getBookingPricingLine(pricing, svc.id);
      const price = roundCurrencyAmount(pricingLine.totalAmount, vendorSettings.currencyCode);
      const bookingService = { ...svc, price };
      const paymentRequirement = getEffectivePaymentRequirement(bookingService, vendorSettings);
      const deposit = getRequiredDeposit(bookingService, vendorSettings);
      totalAmount = roundCurrencyAmount(totalAmount + price, vendorSettings.currencyCode);
      totalDepositRequired += deposit;
      return {
        serviceId: svc.id,
        price,
        depositRequired: deposit,
        paymentRequirement,
        pricingLine,
      };
    });
    totalDepositRequired = roundCurrencyAmount(totalDepositRequired, vendorSettings.currencyCode);
    totalAmount = roundCurrencyAmount(pricing.totalAmount, vendorSettings.currencyCode);

    // Group ID to link these bookings
    const paymentGroupId = existingBooking?.paymentGroupId || Math.random().toString(36).substring(2, 10).toUpperCase();

    // Determine target booking status and payment status based on payment option chosen
    if (paymentOption === "collect_now_cash" && !vendorSettings.cashPaymentsEnabled) {
      return Response.json({ error: "Cash payments are disabled for this business." }, { status: 400 });
    }
    if (["collect_now_card", "send_link"].includes(paymentOption) && !vendorSettings.onlinePaymentsEnabled) {
      return Response.json({ error: "Online payments are disabled for this business." }, { status: 400 });
    }
    if (paymentOption === "pay_at_business" && !vendorSettings.payAtBusinessEnabled) {
      return Response.json({ error: "Pay-at-business is disabled for this business." }, { status: 400 });
    }
    if (paymentOption === "pay_at_business" && services.some((service) => !service.allowPayAtBusiness)) {
      return Response.json({ error: "Pay-at-business is disabled for one or more selected services." }, { status: 400 });
    }
    let targetBookingStatus;
    let paymentMethod = null;
    let stripePaymentIntentId = body.stripePaymentIntentId || null;
    let paymentLink = null;
    let paymentLinkExpiresAt = null;

    if (paymentOption === "collect_now_cash") {
      targetBookingStatus = "CONFIRMED";
      paymentMethod = "CASH";
    } else if (paymentOption === "collect_now_card") {
      targetBookingStatus = "CONFIRMED";
      paymentMethod = "CARD";
    } else if (paymentOption === "send_link") {
      targetBookingStatus = "CONFIRMED";
      paymentLinkExpiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes
      const origin = req.headers.get("origin") || "http://localhost:3000";
      paymentLink = `${origin}/pay/${paymentGroupId}`;
    } else {
      // pay_later (standard when no prepayment is required)
      targetBookingStatus = "PENDING_PAYMENT";
      paymentMethod = "PAY_LATER";
    }
    if (existingBooking) {
      targetBookingStatus = existingBooking.status;
      paymentMethod = null;
    }

    // Sequential booking creation
    let currentStartTime = requestedStartTime;
    const createdBookings = [];

    for (let i = 0; i < services.length; i++) {
      const svc = services[i];
      const servicePaymentInfo = servicesPaymentInfo.find((item) => item.serviceId === svc.id);
      const duration = svc.duration || 30;
      const scheduledEnd = new Date(currentStartTime.getTime() + duration * 60 * 1000);

      const collectNow = paymentOption === "collect_now_cash" || paymentOption === "collect_now_card";
      const svcPaidAmount = collectNow
        ? totalDepositRequired > 0
          ? servicePaymentInfo.depositRequired
          : servicePaymentInfo.price
        : 0;
      const svcRemainingBalance = roundCurrencyAmount(Math.max(0, servicePaymentInfo.price - svcPaidAmount), vendorSettings.currencyCode);
      const svcPaymentStatus = svcPaidAmount >= servicePaymentInfo.price
        ? "PAID"
        : svcPaidAmount > 0
          ? "PARTIALLY_PAID"
          : "UNPAID";

      // Format start and end time strings (HH:mm)
      const startTimeStr = formatTimeInTimeZone(currentStartTime, vendorSettings.timeZone);
      const endTimeStr = formatTimeInTimeZone(scheduledEnd, vendorSettings.timeZone);

      const booking = await prisma.$transaction(async (transaction) => {
        const created = await transaction.bookings.create({
          data: {
          date: currentStartTime,
          scheduledAt: currentStartTime,
          scheduledEnd: scheduledEnd,
          startTime: startTimeStr,
          endTime: endTimeStr,
          userId: session.id,
          serviceId: svc.id,
          locationId: body.locationId || svc.locationId || null,
          professionalId: body.professionalId || null,
          customerId: existingBooking?.customerId || customer?.id || null,
          customerName,
          customerEmail,
          customerPhone: phone,
          notes: body.notes || null,
          status: targetBookingStatus,
          paymentRequirement: servicePaymentInfo.paymentRequirement,
          paymentAmount: servicePaymentInfo.price,
          depositAmount: servicePaymentInfo.depositRequired,
          ...getBookingPricingFields(pricing, servicePaymentInfo.pricingLine),
          paymentStatus: svcPaymentStatus,
          paidAmount: svcPaidAmount,
          remainingBalance: svcRemainingBalance,
          stripePaymentIntentId,
          paymentLink,
          paymentLinkExpiresAt,
          paymentGroupId,
          payments: svcPaidAmount > 0 ? {
            create: {
              amount: svcPaidAmount,
              method: paymentMethod,
              type: svcPaidAmount < servicePaymentInfo.price ? "DEPOSIT" : "BALANCE",
              status: "PAID",
            },
          } : undefined,
          },
        });
        await createBookingPricingSnapshots(transaction, created.id, servicePaymentInfo.pricingLine);
        return created;
      });

      createdBookings.push(booking);

      // Advance time for next service
      currentStartTime = scheduledEnd;
    }

    // Handle notifications / emails
    const bookingDetailsForEmail = createdBookings.map((booking) => {
      const line = servicesPaymentInfo.find((item) => item.serviceId === booking.serviceId)?.pricingLine;
      return {
        serviceName: services.find((service) => service.id === booking.serviceId)?.name,
        professionalName: professional?.name || "Staff Member",
        scheduledAt: booking.scheduledAt,
        startTime: booking.startTime,
        price: booking.paymentAmount,
        pricingBreakdown: {
          chargeSnapshots: line?.chargeSnapshots || [],
          taxSnapshots: line?.taxSnapshots || [],
        },
      };
    });

    if (!existingBooking && paymentOption === "send_link" && customerEmail) {
      await sendPaymentLinkEmail(
        customerEmail,
        customerName,
        bookingDetailsForEmail,
        paymentLink,
        totalDepositRequired > 0 ? totalDepositRequired : totalAmount,
        vendorSettings.currencyCode,
      );
    } else if (!existingBooking && targetBookingStatus === "CONFIRMED" && customerEmail && vendorSettings.notifyBookingConfirmation) {
      await sendBookingConfirmationEmail(customerEmail, customerName, bookingDetailsForEmail, vendorSettings.currencyCode);
    }

    return Response.json({
      booking: createdBookings[0], // Return first booking for calendar backwards compatibility
      bookings: createdBookings,
      paymentGroupId,
      paymentLink,
    }, { status: 201 });
  } catch (error) {
    console.error("Create booking error:", error);
    return Response.json({ error: error.message || "Unable to create booking." }, { status: error.status || 500 });
  }
}
