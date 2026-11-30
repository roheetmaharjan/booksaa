import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertBusinessAccess } from "@/lib/settings-access";

const VALID_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function isPresent(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

export async function PUT(req) {
  try {
    const { vendorId, locationId, hours } = await req.json();

    if (!vendorId || !locationId || !Array.isArray(hours)) {
      return NextResponse.json(
        { error: "vendorId, locationId, and hours are required." },
        { status: 400 }
      );
    }

    try {
      await assertBusinessAccess(vendorId);
    } catch (error) {
      return NextResponse.json({ error: error.message }, { status: error.status || 403 });
    }

    const location = await prisma.location.findFirst({
      where: { id: locationId, vendorId },
      select: { id: true },
    });

    if (!location) {
      return NextResponse.json(
        { error: "Location not found for this business." },
        { status: 404 }
      );
    }

    const entries = hours.filter((hour) => isPresent(hour?.day));
    for (const hour of entries) {
      const day = String(hour.day);
      if (!VALID_DAYS.includes(day)) {
        return NextResponse.json({ error: `${day} is not a valid day.` }, { status: 400 });
      }
      const isOpen = !!(hour.isOpen ?? hour.open);
      if (!isOpen) continue;
      const openTime = String(hour.openTime || "");
      const closeTime = String(hour.closeTime || "");
      if (!TIME_PATTERN.test(openTime) || !TIME_PATTERN.test(closeTime)) {
        return NextResponse.json({ error: `Enter valid opening and closing times for ${day}.` }, { status: 400 });
      }
      if (closeTime <= openTime) {
        return NextResponse.json({ error: `${day}: closing time must be after opening time.` }, { status: 400 });
      }
    }

    await prisma.$transaction(
      entries.map((hour) => {
        const isOpen = !!(hour.isOpen ?? hour.open);
        const data = {
          vendorId,
          isOpen,
          openTime: isOpen ? String(hour.openTime || "") || null : null,
          closeTime: isOpen ? String(hour.closeTime || "") || null : null,
        };
        return prisma.businessHour.upsert({
          where: {
            locationId_day: {
              locationId,
              day: String(hour.day),
            },
          },
          update: data,
          create: { ...data, locationId, day: String(hour.day) },
        });
      })
    );

    const updatedHours = await prisma.businessHour.findMany({
      where: { vendorId, locationId },
      orderBy: { day: "asc" },
    });

    return NextResponse.json(updatedHours, { status: 200 });
  } catch (error) {
    console.error("Business hours update failed:", error);
    return NextResponse.json(
      { error: "Failed to update business hours." },
      { status: 500 }
    );
  }
}
