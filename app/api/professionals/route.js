import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertTeamAccess } from "@/lib/team-access";

/** Professionals at one location. Needs Manage Professionals (view) in the location's business. */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const locationId = searchParams.get("locationId");
    if (!locationId) {
      return NextResponse.json({ success: false, message: "Location Id is required" }, { status: 400 });
    }

    const location = await prisma.location.findUnique({ where: { id: locationId }, select: { vendorId: true } });
    if (!location) {
      return NextResponse.json({ success: false, message: "Location not found" }, { status: 404 });
    }

    try {
      await assertTeamAccess(location.vendorId, "manageProfessionals", "view");
    } catch (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.status || 403 });
    }

    const professionals = await prisma.professional.findMany({
      where: { locationId },
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ success: true, data: professionals });
  } catch (error) {
    console.error("Error Fetching Professionals", error);
    return NextResponse.json({ success: false, message: "Failed to fetch professionals" }, { status: 500 });
  }
}
