import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeProfessionalAction } from "@/lib/team-access";
import { saveTimeOff, timeOffErrorResponse } from "@/lib/professional-time-off";

async function loadEntry(params) {
  const { id, timeOffId } = await params;
  const { professional } = await authorizeProfessionalAction(id, "manageWorkingHours", "modify");
  const entry = await prisma.professionalTimeOff.findFirst({ where: { id: timeOffId, professionalId: professional.id } });
  if (!entry) {
    const error = new Error("Time off not found.");
    error.status = 404;
    throw error;
  }
  return { professional, entry };
}

/** Same body as POST; replaces the entry's period and reason. */
export async function PATCH(request, { params }) {
  try {
    const { professional, entry } = await loadEntry(params);
    const body = await request.json().catch(() => ({}));
    const timeOff = await saveTimeOff(professional, body, { existing: entry, force: body.force === true });
    return NextResponse.json({ timeOff });
  } catch (error) {
    return timeOffErrorResponse(error, "Unable to update time off.");
  }
}

export async function DELETE(request, { params }) {
  try {
    const { entry } = await loadEntry(params);
    await prisma.professionalTimeOff.delete({ where: { id: entry.id } });
    return NextResponse.json({ deleted: entry.id });
  } catch (error) {
    return timeOffErrorResponse(error, "Unable to delete time off.");
  }
}
