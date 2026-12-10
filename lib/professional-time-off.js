import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getVendorSettings } from "@/lib/business-settings";
import { getZonedDayBounds, isSupportedTimeZone, zonedDateTimeToDate } from "@/lib/time-zones";
import { hasScheduleOverlap } from "@/lib/booking-workspace";

// Time off for a professional. Entered as dates / times in the business time zone and stored in UTC.
// All-day entries cover whole days (startDate..endDate inclusive) in the business time zone.

export const REASON_MAX = 200;
// Bookings in these states don't occupy the professional (same rule as app/api/bookings).
const INACTIVE_BOOKING_STATUSES = ["CANCELED", "PAYMENT_EXPIRED", "COMPLETED"];

function timeOffError(message, status = 400, extra) {
  const error = new Error(message);
  error.status = status;
  if (extra) Object.assign(error, extra);
  return error;
}

export async function getVendorTimeZone(vendorId) {
  const settings = await getVendorSettings(vendorId);
  return isSupportedTimeZone(settings.timeZone) ? settings.timeZone : "UTC";
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Turns { allDay, startDate, endDate?, startTime?, endTime?, reason? } into
 * { startsAt, endsAt, allDay, reason }. A partial-day entry on one day needs only startDate.
 */
export function parseTimeOffInput(input = {}, timeZone) {
  const allDay = Boolean(input.allDay);
  const startDate = String(input.startDate || "");
  const endDate = String(input.endDate || input.startDate || "");
  if (!DATE_PATTERN.test(startDate) || !DATE_PATTERN.test(endDate)) throw timeOffError("Enter a valid start and end date.");

  let startsAt;
  let endsAt;
  if (allDay) {
    startsAt = getZonedDayBounds(startDate, timeZone)?.start;
    endsAt = getZonedDayBounds(endDate, timeZone)?.end;
  } else {
    startsAt = zonedDateTimeToDate(startDate, String(input.startTime || ""), timeZone);
    endsAt = zonedDateTimeToDate(endDate, String(input.endTime || ""), timeZone);
    if (!startsAt || !endsAt) throw timeOffError("Enter a valid start and end time.");
  }
  if (!startsAt || !endsAt) throw timeOffError("Enter a valid start and end date.");
  if (endsAt <= startsAt) throw timeOffError("Time off must end after it starts.");
  if (endsAt - startsAt > 366 * 24 * 60 * 60 * 1000) throw timeOffError("Time off can't be longer than a year. Split it into shorter periods.");

  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reason.length > REASON_MAX) throw timeOffError(`Reason must be ${REASON_MAX} characters or fewer.`);
  return { startsAt, endsAt, allDay, reason: reason || null };
}

function formatInZone(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** Shape sent to the UI: UTC instants plus the dates / times as entered in the business time zone. */
export function serializeTimeOff(row, timeZone) {
  const start = formatInZone(row.startsAt, timeZone);
  // An all-day entry ends at midnight after its last day; show that last day.
  const end = formatInZone(row.allDay ? new Date(row.endsAt.getTime() - 1) : row.endsAt, timeZone);
  return {
    id: row.id,
    professionalId: row.professionalId,
    allDay: row.allDay,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    startDate: start.date,
    endDate: end.date,
    startTime: row.allDay ? null : start.time,
    endTime: row.allDay ? null : end.time,
    reason: row.reason,
    timeZone,
  };
}

export async function listTimeOff(professionalId, { from, to } = {}) {
  return prisma.professionalTimeOff.findMany({
    where: {
      professionalId,
      ...(from ? { endsAt: { gt: from } } : {}),
      ...(to ? { startsAt: { lt: to } } : {}),
    },
    orderBy: { startsAt: "asc" },
  });
}

/** Rejects an entry that overlaps another entry of the same professional. */
async function assertNoOverlap(professionalId, { startsAt, endsAt }, exceptId) {
  const clash = await prisma.professionalTimeOff.findFirst({
    where: {
      professionalId,
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (clash) throw timeOffError("This overlaps time off that's already added. Edit that entry instead.", 409, { code: "TIME_OFF_OVERLAP", timeOffId: clash.id });
}

/** Upcoming bookings of the professional that fall inside the period. */
export async function findConflictingBookings(professionalId, { startsAt, endsAt }) {
  // scheduledEnd can be missing; look back a day so long bookings starting earlier are included.
  const candidates = await prisma.bookings.findMany({
    where: {
      professionalId,
      status: { notIn: INACTIVE_BOOKING_STATUSES },
      scheduledAt: { lt: endsAt, gt: new Date(startsAt.getTime() - 24 * 60 * 60 * 1000) },
    },
    select: {
      id: true,
      scheduledAt: true,
      scheduledEnd: true,
      status: true,
      service: { select: { name: true, duration: true } },
      customer: { select: { fullName: true } },
    },
    orderBy: { scheduledAt: "asc" },
  });
  return candidates.filter((booking) => hasScheduleOverlap(booking, startsAt, endsAt)).map((booking) => ({
    id: booking.id,
    scheduledAt: booking.scheduledAt,
    scheduledEnd: booking.scheduledEnd,
    status: booking.status,
    serviceName: booking.service?.name || null,
    customerName: booking.customer?.fullName || null,
  }));
}

/**
 * Saves time off (create when `existing` is null). Bookings inside the period are never cancelled:
 * without `force`, the request fails with 409 and the list of bookings, so the manager can confirm.
 */
export async function saveTimeOff(professional, input, { existing = null, force = false } = {}) {
  const timeZone = await getVendorTimeZone(professional.vendorId);
  const period = parseTimeOffInput(input, timeZone);
  await assertNoOverlap(professional.id, period, existing?.id);

  if (!force) {
    const bookings = await findConflictingBookings(professional.id, period);
    if (bookings.length) {
      throw timeOffError(
        `${professional.name} has ${bookings.length} booking${bookings.length === 1 ? "" : "s"} during this time. Save anyway and reassign or reschedule them in the calendar?`,
        409,
        { code: "BOOKINGS_CONFLICT", bookings },
      );
    }
  }

  const row = existing
    ? await prisma.professionalTimeOff.update({ where: { id: existing.id }, data: period })
    : await prisma.professionalTimeOff.create({ data: { ...period, professionalId: professional.id, vendorId: professional.vendorId } });
  return serializeTimeOff(row, timeZone);
}

/** JSON error for time-off routes, carrying the conflicting bookings or entry when there are any. */
export function timeOffErrorResponse(error, fallback) {
  if (!error.status || error.status >= 500) console.error(fallback, error);
  return NextResponse.json(
    {
      error: error.status && error.status < 500 ? error.message : fallback,
      ...(error.code ? { code: error.code } : {}),
      ...(error.bookings ? { bookings: error.bookings } : {}),
      ...(error.timeOffId ? { timeOffId: error.timeOffId } : {}),
    },
    { status: error.status || 500 },
  );
}
