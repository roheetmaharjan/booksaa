import { NextResponse } from "next/server";
import { authorizeProfessionalAction } from "@/lib/team-access";
import { getVendorTimeZone, listTimeOff, saveTimeOff, serializeTimeOff, timeOffErrorResponse } from "@/lib/professional-time-off";

function parseDate(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Time off, optionally limited with ?from=&to= (ISO dates). Defaults to entries not yet over. */
export async function GET(request, { params }) {
  try {
    const { professional } = await authorizeProfessionalAction((await params).id, "manageWorkingHours", "view");
    const searchParams = new URL(request.url).searchParams;
    const from = parseDate(searchParams.get("from")) || (searchParams.get("all") ? undefined : new Date());
    const to = parseDate(searchParams.get("to"));
    const timeZone = await getVendorTimeZone(professional.vendorId);
    const rows = await listTimeOff(professional.id, { from, to });
    return NextResponse.json({ timeZone, timeOff: rows.map((row) => serializeTimeOff(row, timeZone)) });
  } catch (error) {
    return timeOffErrorResponse(error, "Unable to load time off.");
  }
}

/**
 * Adds time off: { allDay, startDate, endDate?, startTime?, endTime?, reason?, force? }.
 * 409 BOOKINGS_CONFLICT lists bookings inside the period; resend with force: true to save anyway.
 */
export async function POST(request, { params }) {
  try {
    const { professional } = await authorizeProfessionalAction((await params).id, "manageWorkingHours", "modify");
    const body = await request.json().catch(() => ({}));
    const timeOff = await saveTimeOff(professional, body, { force: body.force === true });
    return NextResponse.json({ timeOff }, { status: 201 });
  } catch (error) {
    return timeOffErrorResponse(error, "Unable to add time off.");
  }
}
