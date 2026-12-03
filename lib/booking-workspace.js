import { addMinutes } from "date-fns";

export function getNextBookableDate(base = new Date()) {
  const next = new Date(base);
  if (next <= new Date()) next.setTime(addMinutes(new Date(), 5).getTime());
  next.setMinutes(Math.ceil(next.getMinutes() / 15) * 15, 0, 0);
  return next;
}

export function isBookableSlot(date) {
  return date instanceof Date && !Number.isNaN(date.getTime()) && date > new Date();
}

export function hasScheduleOverlap(booking, start, end) {
  const bookingStart = new Date(booking.scheduledAt);
  const bookingEnd = booking.scheduledEnd
    ? new Date(booking.scheduledEnd)
    : new Date(bookingStart.getTime() + Number(booking.service?.duration || 30) * 60 * 1000);
  return start < bookingEnd && end > bookingStart;
}

export function displayBookingTime(value) {
  if (!value) return "";
  const [hours, minutes] = String(value).split(":").map(Number);
  if (Number.isNaN(hours)) return String(value);
  return `${hours % 12 || 12}:${String(minutes || 0).padStart(2, "0")}${hours >= 12 ? "pm" : "am"}`;
}

export function toAppointment(booking) {
  if (!booking || ["CANCELED", "PAYMENT_EXPIRED"].includes(booking.status)) return null;
  const service = booking.service;
  const scheduledAt = booking.scheduledAt ? new Date(booking.scheduledAt) : null;
  const start = booking.startTime || scheduledAt?.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) || "";
  const end = booking.endTime || (booking.scheduledEnd && new Date(booking.scheduledEnd).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })) || "";
  const paid = Number(booking.paidAmount || 0);
  const bookedPrice = Number(booking.paymentAmount ?? service?.price ?? 0);
  const latestPayment = booking.payments?.at(-1);

  return {
    id: booking.id,
    bookingGroupKey: booking.paymentGroupId || booking.id,
    paymentGroupId: booking.paymentGroupId,
    stage: {
      PENDING: "unconfirmed",
      PENDING_PAYMENT: "unconfirmed",
      CHECKED_IN: "arrived",
      IN_SERVICE: "in_service",
      COMPLETED: "completed",
    }[booking.status] || "confirmed",
    client: booking.customerName || booking.customer?.fullName || "Customer",
    customerId: booking.customerId || booking.customer?.id || "",
    phone: booking.customerPhone || booking.customer?.phone || "",
    email: booking.customerEmail || booking.customer?.email || "",
    locationId: booking.locationId || "",
    professionalId: booking.professionalId || "",
    start: displayBookingTime(start),
    end: displayBookingTime(end),
    showRate: 100,
    avgVisit: bookedPrice,
    bookedOn: booking.createdAt ? new Date(booking.createdAt).toLocaleDateString() : "",
    note: booking.notes || "",
    services: service
      ? [{
          id: service.id,
          bookingId: booking.id,
          name: service.name,
          staff: booking.professional?.name || "Unassigned",
          professionalId: booking.professionalId || "",
          price: bookedPrice,
          basePrice: booking.pricingServiceAmount === null || booking.pricingServiceAmount === undefined
            ? Number(service.price || 0)
            : Number(booking.pricingServiceAmount),
          duration: service.duration || 30,
          start: displayBookingTime(start),
          end: displayBookingTime(end),
          scheduledAt: booking.scheduledAt || null,
          scheduledEnd: booking.scheduledEnd || null,
          color: service.color || "",
          chargeSnapshots: booking.chargeSnapshots || [],
          taxSnapshots: booking.taxSnapshots || [],
        }]
      : [],
    paid: paid > 0 || booking.paymentStatus === "PAID"
      ? { total: paid, method: latestPayment?.method || "Unknown", tip: 0 }
      : null,
  };
}

export function groupAppointmentsByPayment(appointments) {
  const groups = new Map();
  for (const appointment of appointments.filter(Boolean)) {
    const key = appointment.bookingGroupKey || appointment.id;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { ...appointment, bookingIds: [appointment.id] });
      continue;
    }

    group.services.push(...appointment.services);
    group.bookingIds.push(appointment.id);
    group.avgVisit += appointment.avgVisit;
    const paidTotal = Number(group.paid?.total || 0) + Number(appointment.paid?.total || 0);
    group.paid = paidTotal > 0
      ? { total: paidTotal, method: group.paid?.method || appointment.paid?.method || "Card", tip: 0 }
      : null;
    const stageOrder = ["arrived", "in_service", "unconfirmed", "confirmed", "completed"];
    if (stageOrder.indexOf(appointment.stage) < stageOrder.indexOf(group.stage)) group.stage = appointment.stage;
  }

  return [...groups.values()].map((group) => ({
    ...group,
    services: group.services.sort((left, right) => new Date(left.scheduledAt) - new Date(right.scheduledAt)),
  }));
}
