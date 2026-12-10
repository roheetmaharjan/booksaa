import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeProfessionalAction } from "@/lib/team-access";
import { getEffectiveWorkingHours, saveWorkingHours, validateWorkingHours } from "@/lib/professional-hours";

function errorResponse(error, fallback) {
  if (!error.status || error.status >= 500) console.error(fallback, error);
  return NextResponse.json({ error: error.status && error.status < 500 ? error.message : fallback }, { status: error.status || 500 });
}

/** { source: "PROFESSIONAL" | "LOCATION" | "NONE", hours: [{ day, isWorking, startTime, endTime }] } */
export async function GET(request, { params }) {
  try {
    const { professional } = await authorizeProfessionalAction((await params).id, "manageWorkingHours", "view");
    return NextResponse.json(await getEffectiveWorkingHours(professional));
  } catch (error) {
    return errorResponse(error, "Unable to load working hours.");
  }
}

/** Body { hours: [...] }. Replaces the weekly hours. */
export async function PUT(request, { params }) {
  try {
    const { professional } = await authorizeProfessionalAction((await params).id, "manageWorkingHours", "modify");
    const body = await request.json().catch(() => ({}));
    const hours = validateWorkingHours(body.hours);
    await prisma.$transaction((tx) => saveWorkingHours(tx, professional.id, hours));
    return NextResponse.json(await getEffectiveWorkingHours(professional));
  } catch (error) {
    return errorResponse(error, "Unable to save working hours.");
  }
}
