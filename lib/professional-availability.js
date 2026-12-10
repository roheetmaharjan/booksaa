import { prisma } from "@/lib/prisma";

// When a professional can be booked: inside their working hours and outside their time off.
// Working hours are the professional's own, or their location's business hours when they have none;
// with neither set, hours don't restrict bookings (as before this feature).
// Double-booking stays with each booking route, which already checks overlapping bookings.

const DAY_MS = 24 * 60 * 60 * 1000;

function toMinutes(time) {
  const [hours, minutes] = String(time || "").split(":").map(Number);
  return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : null;
}

function localParts(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "long" })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return { dateKey: `${parts.year}-${parts.month}-${parts.day}`, weekday: parts.weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function hoursByDay(rows, { open, start, end }) {
  return Object.fromEntries(rows.map((row) => [row.day, { isWorking: Boolean(row[open]), start: toMinutes(row[start]), end: toMinutes(row[end]) }]));
}

/**
 * Working hours and time off for some professionals over [from, to).
 * Returns Map(professionalId -> { source, days, timeOff }), where days is null when hours don't apply.
 */
export async function loadProfessionalSchedules(professionalIds, { from, to }, client = prisma) {
  const ids = [...new Set(professionalIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const professionals = await client.professional.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      workingHours: { select: { day: true, isWorking: true, startTime: true, endTime: true } },
      location: { select: { businessHours: { select: { day: true, isOpen: true, openTime: true, closeTime: true } } } },
      timeOff: {
        where: { startsAt: { lt: to }, endsAt: { gt: from } },
        select: { startsAt: true, endsAt: true, allDay: true, reason: true },
      },
    },
  });

  return new Map(professionals.map((professional) => {
    let source = "NONE";
    let days = null;
    if (professional.workingHours.length) {
      source = "PROFESSIONAL";
      days = hoursByDay(professional.workingHours, { open: "isWorking", start: "startTime", end: "endTime" });
    } else if (professional.location?.businessHours?.length) {
      source = "LOCATION";
      days = hoursByDay(professional.location.businessHours, { open: "isOpen", start: "openTime", end: "closeTime" });
    }
    return [professional.id, { source, days, timeOff: professional.timeOff }];
  }));
}

/**
 * The working window on one business day, in minutes from midnight: { start, end }, null when not
 * working that day, or undefined when hours don't apply.
 */
export function getWorkingWindow(schedule, weekday) {
  if (!schedule?.days) return undefined;
  const day = schedule.days[weekday];
  if (!day?.isWorking || day.start == null || day.end == null || day.end <= day.start) return null;
  return { start: day.start, end: day.end };
}

/** The first time-off entry overlapping [start, end), or null. */
export function findTimeOff(schedule, start, end) {
  return schedule?.timeOff?.find((entry) => start < entry.endsAt && end > entry.startsAt) || null;
}

/**
 * Why the professional can't take [start, end), or null when they can.
 * { code: "OUTSIDE_WORKING_HOURS" | "TIME_OFF", message }
 */
export function getUnavailableReason(schedule, start, end, timeZone, name = "This professional") {
  if (findTimeOff(schedule, start, end)) {
    return { code: "TIME_OFF", message: `${name} is on time off then. Choose another time or professional.` };
  }
  const from = localParts(start, timeZone);
  const window = getWorkingWindow(schedule, from.weekday);
  if (window === undefined) return null;
  const to = localParts(new Date(end.getTime() - 1), timeZone);
  const endMinutes = to.minutes + 1;
  if (window === null || from.dateKey !== to.dateKey || from.minutes < window.start || endMinutes > window.end) {
    return { code: "OUTSIDE_WORKING_HOURS", message: `${name} isn't working then. Choose another time or professional.` };
  }
  return null;
}

/** Loads one professional's schedule around [start, end) and returns getUnavailableReason's result. */
export async function checkProfessionalAvailability(professional, start, end, timeZone, client = prisma) {
  if (!professional?.id) return null;
  const schedules = await loadProfessionalSchedules([professional.id], { from: new Date(start.getTime() - DAY_MS), to: new Date(end.getTime() + DAY_MS) }, client);
  return getUnavailableReason(schedules.get(professional.id), start, end, timeZone, professional.name);
}

/** Same, throwing a 409 error carrying `code` when the professional isn't available. */
export async function assertProfessionalAvailable(professional, start, end, timeZone, client = prisma) {
  const reason = await checkProfessionalAvailability(professional, start, end, timeZone, client);
  if (reason) {
    const error = new Error(reason.message);
    error.status = 409;
    error.code = reason.code;
    throw error;
  }
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Weekday name of a business date key ("YYYY-MM-DD"). */
export function weekdayOf(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}
