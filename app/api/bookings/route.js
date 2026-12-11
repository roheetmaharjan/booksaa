import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";
import { createCustomerCode, findCustomerDuplicates, getCurrentVendorOrThrow, normalizeEmail, normalizePhone } from "@/lib/customer-crm";
import { getVendorSettings, getZonedDateParts, getZonedDayBounds, zonedDateTimeToDate } from "@/lib/business-settings";
import { getEffectivePaymentRequirement, getRequiredDeposit } from "@/lib/public-booking";
import { roundCurrencyAmount } from "@/lib/booking-deposit";
import { hasScheduleOverlap } from "@/lib/booking-workspace";
import { checkProfessionalAvailability, getUnavailableReason, loadProfessionalSchedules } from "@/lib/professional-availability";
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
    if (body.addToBookingId && requestedStartTime < new Date()) {
      return Response.json({ error: "Additional services must be scheduled for a future time." }, { status: 400 });
    }

    // Fetch details of selected services
    const services = (await prisma.service.findMany({
      where: {
        id: { in: serviceIds },
        vendorId: vendor.id,
      },
      include: { chargeOverrides: true, taxOverrides: true },
    })).sort((left, right) => serviceIds.indexOf(left.id) - serviceIds.indexOf(right.id));

    if (services.length !== serviceIds.length) {
      return Response.json({ error: "One or more services not found for this business." }, { status: 404 });
    }

    let existingBooking = null;
    let existingGroupBookings = [];
    let appointmentLocationId = "";
    let professional = null;
    let findBusyProfessionals = null;
    let candidateProfessionals = [];
    let additionEndTime = null;
    let offScheduleIds = new Set();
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
          professionalId: true,
          service: { select: { locationId: true } },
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
        select: {
          serviceId: true,
          paymentGroupId: true,
          scheduledAt: true,
          scheduledEnd: true,
          service: { select: { duration: true, locationId: true } },
        },
      });
      if (existingGroupBookings.some((booking) => serviceIds.includes(booking.serviceId))) {
        return Response.json({ error: "This service is already part of the appointment." }, { status: 409 });
      }
      appointmentLocationId = existingBooking.locationId || existingBooking.service.locationId;
      if (body.locationId && body.locationId !== appointmentLocationId) {
        return Response.json({ error: "Services must be added at the appointment's location." }, { status: 400 });
      }
      if (services.some((service) => service.locationId !== appointmentLocationId)) {
        return Response.json({ error: "Services must be at the same location as the appointment." }, { status: 400 });
      }
      const lastScheduledEnd = existingGroupBookings.reduce((latest, booking) => {
        const scheduledStart = new Date(booking.scheduledAt);
        const scheduledEnd = booking.scheduledEnd
          ? new Date(booking.scheduledEnd)
          : new Date(scheduledStart.getTime() + Number(booking.service.duration || 30) * 60 * 1000);
        return !latest || scheduledEnd > latest ? scheduledEnd : latest;
      }, null);
      if (lastScheduledEnd && requestedStartTime < new Date(lastScheduledEnd)) {
        return Response.json({ error: "The added service must start after the appointment's existing services." }, { status: 400 });
      }
      if (body.customerId && body.customerId !== existingBooking.customerId) {
        return Response.json({ error: "The appointment customer cannot be changed while adding a service." }, { status: 400 });
      }

      professional = body.professionalId
        ? await prisma.professional.findFirst({
            where: { id: body.professionalId, vendorId: vendor.id, locationId: appointmentLocationId },
          })
        : null;
      if (!professional) {
        return Response.json({ error: "Choose a professional at this appointment's location." }, { status: 400 });
      }

      additionEndTime = new Date(
        requestedStartTime.getTime() + services.reduce((total, service) => total + Number(service.duration || 30), 0) * 60 * 1000,
      );
      const startParts = getZonedDateParts(requestedStartTime, vendorSettings.timeZone);
      const endParts = getZonedDateParts(additionEndTime, vendorSettings.timeZone);
      const startDate = `${startParts.year}-${startParts.month}-${startParts.day}`;
      const endDate = `${endParts.year}-${endParts.month}-${endParts.day}`;
      const startBounds = getZonedDayBounds(startDate, vendorSettings.timeZone);
      const endBounds = getZonedDayBounds(endDate, vendorSettings.timeZone);
      if (!startBounds || !endBounds) {
        return Response.json({ error: "Unable to validate professional availability for this time." }, { status: 400 });
      }

      candidateProfessionals = await prisma.professional.findMany({
        where: { vendorId: vendor.id, locationId: appointmentLocationId, status: "ACTIVE" },
        select: { id: true, name: true },
      });
      const candidateIds = candidateProfessionals.map((candidate) => candidate.id);
      findBusyProfessionals = async (database) => {
        const scheduledBookings = await database.bookings.findMany({
          where: {
            locationId: appointmentLocationId,
            professionalId: { in: candidateIds },
            scheduledAt: {
              gte: new Date(startBounds.start.getTime() - 24 * 60 * 60 * 1000),
              lt: endBounds.end,
            },
            status: { notIn: ["CANCELED", "PAYMENT_EXPIRED", "COMPLETED"] },
          },
          select: {
            paymentGroupId: true,
            professionalId: true,
            scheduledAt: true,
            scheduledEnd: true,
            service: { select: { duration: true } },
          },
        });
        return scheduledBookings.filter((booking) => {
          if (booking.paymentGroupId === existingBooking.paymentGroupId) return false;
          return hasScheduleOverlap(booking, requestedStartTime, additionEndTime);
        });
      };

      // Professionals outside their working hours or on time off count as busy too.
      const schedules = await loadProfessionalSchedules(candidateIds, {
        from: new Date(requestedStartTime.getTime() - 24 * 60 * 60 * 1000),
        to: new Date(additionEndTime.getTime() + 24 * 60 * 60 * 1000),
      });
      offScheduleIds = new Set(candidateIds.filter((id) => getUnavailableReason(schedules.get(id), requestedStartTime, additionEndTime, vendorSettings.timeZone)));
      const scheduleReason = getUnavailableReason(schedules.get(professional.id), requestedStartTime, additionEndTime, vendorSettings.timeZone, professional.name);

      const busyBookings = await findBusyProfessionals(prisma);
      const busyProfessionalIds = new Set(busyBookings.map((booking) => booking.professionalId));
      if (professional.status !== "ACTIVE" || busyProfessionalIds.has(professional.id) || scheduleReason) {
        return Response.json({
          error: scheduleReason && !busyProfessionalIds.has(professional.id)
            ? scheduleReason.message
            : `${professional.name} is unavailable during the selected time. Choose an available professional or select a different date and time.`,
          code: "PROFESSIONAL_UNAVAILABLE",
          ...(scheduleReason ? { reason: scheduleReason.code } : {}),
          availableProfessionals: candidateProfessionals.filter((candidate) => !busyProfessionalIds.has(candidate.id) && !offScheduleIds.has(candidate.id)),
        }, { status: 409 });
      }

    }

    // New appointment with a chosen professional: they must be working and not on time off.
    if (!existingBooking && body.professionalId) {
      const chosen = await prisma.professional.findFirst({ where: { id: body.professionalId, vendorId: vendor.id }, select: { id: true, name: true } });
      if (chosen) {
        const appointmentEnd = new Date(requestedStartTime.getTime() + services.reduce((total, service) => total + Number(service.duration || 30), 0) * 60 * 1000);
        const scheduleReason = await checkProfessionalAvailability(chosen, requestedStartTime, appointmentEnd, vendorSettings.timeZone);
        if (scheduleReason) {
          return Response.json({ error: scheduleReason.message, code: "PROFESSIONAL_UNAVAILABLE", reason: scheduleReason.code }, { status: 409 });
        }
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
    if (!existingBooking && body.professionalId) {
      professional = await prisma.professional.findFirst({ where: { id: body.professionalId, vendorId: vendor.id } });
    }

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

    const creationResult = await prisma.$transaction(async (transaction) => {
      if (existingBooking) {
        const latestBooking = await transaction.bookings.findUnique({
          where: { id: existingBooking.id },
          select: { status: true },
        });
        if (!latestBooking || ["COMPLETED", "CANCELED", "PAYMENT_EXPIRED"].includes(latestBooking.status)) {
          return { error: "A service cannot be added to this appointment." };
        }

        const latestGroupBookings = await transaction.bookings.findMany({
          where: { paymentGroupId, service: { vendorId: vendor.id } },
          select: { serviceId: true },
        });
        if (latestGroupBookings.some((booking) => serviceIds.includes(booking.serviceId))) {
          return { error: "This service is already part of the appointment." };
        }

        const currentBusyBookings = await findBusyProfessionals(transaction);
        const currentBusyProfessionalIds = new Set(currentBusyBookings.map((booking) => booking.professionalId));
        const currentProfessional = await transaction.professional.findFirst({
          where: { id: professional.id, vendorId: vendor.id, locationId: appointmentLocationId, status: "ACTIVE" },
          select: { id: true },
        });
        if (!currentProfessional || currentBusyProfessionalIds.has(professional.id)) {
          return {
            unavailable: true,
            availableProfessionals: candidateProfessionals.filter((candidate) => !currentBusyProfessionalIds.has(candidate.id) && !offScheduleIds.has(candidate.id)),
          };
        }
      }

      const createdBookings = [];
      let currentStartTime = requestedStartTime;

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

        const startTimeStr = formatTimeInTimeZone(currentStartTime, vendorSettings.timeZone);
        const endTimeStr = formatTimeInTimeZone(scheduledEnd, vendorSettings.timeZone);
        const created = await transaction.bookings.create({
          data: {
            date: currentStartTime,
            scheduledAt: currentStartTime,
            scheduledEnd,
            startTime: startTimeStr,
            endTime: endTimeStr,
            userId: session.id,
            serviceId: svc.id,
            locationId: appointmentLocationId || body.locationId || svc.locationId || null,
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
        createdBookings.push(created);
        currentStartTime = scheduledEnd;
      }

      return { bookings: createdBookings };
    });

    if (creationResult.error) {
      return Response.json({ error: creationResult.error }, { status: 409 });
    }
    if (creationResult.unavailable) {
      return Response.json({
        error: `${professional.name} is unavailable during the selected time. Choose an available professional or select a different date and time.`,
        code: "PROFESSIONAL_UNAVAILABLE",
        availableProfessionals: creationResult.availableProfessionals,
      }, { status: 409 });
    }
    const createdBookings = creationResult.bookings;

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
        vendor,
      );
    } else if (!existingBooking && targetBookingStatus === "CONFIRMED" && customerEmail && vendorSettings.notifyBookingConfirmation) {
      await sendBookingConfirmationEmail(customerEmail, customerName, bookingDetailsForEmail, vendorSettings.currencyCode, vendor);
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
