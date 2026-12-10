import { NextResponse } from "next/server";
import { ACTIVE_BOOKING_FILTER, findProfessionalBookings, getPortalContext, portalErrorResponse, serializeBooking } from "@/lib/professional-portal";
import { getEffectiveWorkingHours } from "@/lib/professional-hours";
import { listTimeOff, serializeTimeOff } from "@/lib/professional-time-off";

const MAX_RANGE_MS = 62 * 24 * 60 * 60 * 1000;

/**
 * The professional's calendar between ?from= and ?to= (ISO instants, at most ~2 months):
 * bookings (not cancelled), time off, and weekly working hours in the business time zone.
 */
export async function GET(request) {
  try {
    const { professional, permissions, timeZone } = await getPortalContext();
    const params = new URL(request.url).searchParams;
    const from = new Date(params.get("from") || "");
    const to = new Date(params.get("to") || "");
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) {
      return NextResponse.json({ error: "Give a valid from and to." }, { status: 400 });
    }
    if (to - from > MAX_RANGE_MS) {
      return NextResponse.json({ error: "Choose a shorter range." }, { status: 400 });
    }

    const [bookings, timeOff, hours] = await Promise.all([
      findProfessionalBookings(professional.id, { ...ACTIVE_BOOKING_FILTER, scheduledAt: { gte: new Date(from.getTime() - 24 * 60 * 60 * 1000), lt: to } }),
      listTimeOff(professional.id, { from, to }),
      getEffectiveWorkingHours(professional),
    ]);

    return NextResponse.json({
      timeZone,
      bookings: bookings
        .map((booking) => serializeBooking(booking, permissions))
        .filter((booking) => new Date(booking.end) > from),
      timeOff: timeOff.map((row) => serializeTimeOff(row, timeZone)),
      workingHours: hours,
    });
  } catch (error) {
    return portalErrorResponse(error, "Unable to load your schedule.");
  }
}
