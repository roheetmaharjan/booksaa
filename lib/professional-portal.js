import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getProfessionalSession } from "@/lib/professional-session";
import { getVendorSettings } from "@/lib/business-settings";
import { getZonedDateParts, getZonedDayBounds, isSupportedTimeZone } from "@/lib/time-zones";
import { hasPermission } from "@/constants/access-levels";

// Shared by the /api/professional-portal/* routes. Everything is scoped to the signed-in
// professional taken from the session, never from the request.

/** { session, professional, permissions, timeZone, currencyCode } or throws with an HTTP status. */
export async function getPortalContext() {
  const context = await getProfessionalSession();
  const settings = await getVendorSettings(context.professional.vendorId);
  return {
    ...context,
    timeZone: isSupportedTimeZone(settings.timeZone) ? settings.timeZone : "UTC",
    currencyCode: settings.currencyCode || "USD",
  };
}

export function portalErrorResponse(error, fallback) {
  if (!error.status || error.status >= 500) console.error(fallback, error);
  return NextResponse.json({ error: error.status && error.status < 500 ? error.message : fallback }, { status: error.status || 500 });
}

/** "YYYY-MM-DD" of a date in the business time zone. */
export function zonedDateKey(date, timeZone) {
  const parts = getZonedDateParts(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function addDays(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Today and this week (Monday to Sunday) in the business time zone, as UTC instants. */
export function getTodayAndWeek(timeZone, now = new Date()) {
  const todayKey = zonedDateKey(now, timeZone);
  const today = getZonedDayBounds(todayKey, timeZone);
  const weekday = new Date(`${todayKey}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const mondayKey = addDays(todayKey, weekday === 0 ? -6 : 1 - weekday);
  const week = { start: getZonedDayBounds(mondayKey, timeZone).start, end: getZonedDayBounds(addDays(mondayKey, 6), timeZone).end };
  return { todayKey, today, mondayKey, week };
}

export const BOOKING_SELECT = {
  id: true,
  scheduledAt: true,
  scheduledEnd: true,
  status: true,
  paymentStatus: true,
  notes: true,
  customerName: true,
  customerEmail: true,
  customerPhone: true,
  service: { select: { id: true, name: true, duration: true, color: true } },
  location: { select: { id: true, name: true, address: true } },
  customer: { select: { id: true, fullName: true, email: true, phone: true } },
};

/** Bookings that aren't cancelled or expired. */
export const ACTIVE_BOOKING_FILTER = { status: { notIn: ["CANCELED", "PAYMENT_EXPIRED"] } };

/**
 * A booking as the portal shows it. Customer contact details only with Customer Management (view);
 * the customer's name is always shown so the professional knows who is coming.
 */
export function serializeBooking(booking, permissions) {
  const showContact = hasPermission(permissions, "customerManagement", "view");
  const end = booking.scheduledEnd || new Date(new Date(booking.scheduledAt).getTime() + (booking.service?.duration || 30) * 60000);
  return {
    id: booking.id,
    start: booking.scheduledAt,
    end,
    status: booking.status,
    paymentStatus: booking.paymentStatus,
    notes: booking.notes || null,
    service: booking.service ? { id: booking.service.id, name: booking.service.name, duration: booking.service.duration, color: booking.service.color } : null,
    location: booking.location ? { name: booking.location.name, address: booking.location.address } : null,
    customer: {
      name: booking.customer?.fullName || booking.customerName || "Customer",
      email: showContact ? booking.customer?.email || booking.customerEmail || null : null,
      phone: showContact ? booking.customer?.phone || booking.customerPhone || null : null,
    },
  };
}

export async function findProfessionalBookings(professionalId, where = {}, { take, skip, orderBy = { scheduledAt: "asc" } } = {}) {
  return prisma.bookings.findMany({
    where: { professionalId, ...where },
    select: BOOKING_SELECT,
    orderBy,
    ...(take ? { take } : {}),
    ...(skip ? { skip } : {}),
  });
}
