import { prisma } from "@/lib/prisma";

// Weekly working hours of a professional: one block per day, "HH:mm" in the business time zone.
// A professional with no rows works the location's business hours (see getEffectiveWorkingHours).

export const WEEK_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function hoursError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * Validates submitted hours: a list of { day, isWorking, startTime, endTime }.
 * Days left out are saved as not working. Returns 7 normalized entries, Monday first.
 */
export function validateWorkingHours(input) {
  if (!Array.isArray(input)) throw hoursError("Working hours must be a list of days.");
  const byDay = new Map();
  for (const entry of input) {
    const day = String(entry?.day || "");
    if (!WEEK_DAYS.includes(day)) throw hoursError(`${day || "A day"} is not a valid day.`);
    if (byDay.has(day)) throw hoursError(`${day} is listed twice.`);
    const isWorking = Boolean(entry.isWorking ?? entry.isOpen);
    if (!isWorking) {
      byDay.set(day, { day, isWorking: false, startTime: null, endTime: null });
      continue;
    }
    const startTime = String(entry.startTime ?? entry.openTime ?? "");
    const endTime = String(entry.endTime ?? entry.closeTime ?? "");
    if (!TIME_PATTERN.test(startTime) || !TIME_PATTERN.test(endTime)) throw hoursError(`Enter valid start and end times for ${day}.`);
    if (endTime <= startTime) throw hoursError(`${day}: the end time must be after the start time.`);
    byDay.set(day, { day, isWorking: true, startTime, endTime });
  }
  return WEEK_DAYS.map((day) => byDay.get(day) || { day, isWorking: false, startTime: null, endTime: null });
}

/** The location's business hours in the same shape, or null when the location has none set. */
export async function getLocationHours(locationId, client = prisma) {
  if (!locationId) return null;
  const rows = await client.businessHour.findMany({ where: { locationId } });
  if (!rows.length) return null;
  const byDay = Object.fromEntries(rows.map((row) => [row.day, row]));
  return WEEK_DAYS.map((day) => {
    const row = byDay[day];
    const isWorking = Boolean(row?.isOpen && row.openTime && row.closeTime);
    return { day, isWorking, startTime: isWorking ? row.openTime : null, endTime: isWorking ? row.closeTime : null };
  });
}

/** Replaces a professional's weekly hours. */
export async function saveWorkingHours(tx, professionalId, entries) {
  await tx.professionalWorkingHour.deleteMany({ where: { professionalId } });
  await tx.professionalWorkingHour.createMany({
    data: entries.map((entry) => ({ professionalId, ...entry })),
  });
}

/**
 * The hours that apply to a professional: their own, or the location's when they have none.
 * Returns { source: "PROFESSIONAL" | "LOCATION" | "NONE", hours }.
 */
export async function getEffectiveWorkingHours(professional, client = prisma) {
  const rows = await client.professionalWorkingHour.findMany({ where: { professionalId: professional.id } });
  if (rows.length) {
    const byDay = Object.fromEntries(rows.map((row) => [row.day, row]));
    return {
      source: "PROFESSIONAL",
      hours: WEEK_DAYS.map((day) => ({
        day,
        isWorking: Boolean(byDay[day]?.isWorking),
        startTime: byDay[day]?.startTime || null,
        endTime: byDay[day]?.endTime || null,
      })),
    };
  }
  const locationHours = await getLocationHours(professional.locationId, client);
  if (locationHours) return { source: "LOCATION", hours: locationHours };
  return { source: "NONE", hours: WEEK_DAYS.map((day) => ({ day, isWorking: false, startTime: null, endTime: null })) };
}
