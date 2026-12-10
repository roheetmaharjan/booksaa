import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ACTIVE_BOOKING_FILTER,
  findProfessionalBookings,
  getPortalContext,
  getTodayAndWeek,
  portalErrorResponse,
  serializeBooking,
} from "@/lib/professional-portal";

/** Today's appointments, the next one, and this week's counts (business time zone, week from Monday). */
export async function GET() {
  try {
    const { professional, permissions, timeZone } = await getPortalContext();
    const { todayKey, today, week } = getTodayAndWeek(timeZone);
    const now = new Date();

    const [todayBookings, next, weekCounts] = await Promise.all([
      findProfessionalBookings(professional.id, { ...ACTIVE_BOOKING_FILTER, scheduledAt: { gte: today.start, lt: today.end } }),
      findProfessionalBookings(professional.id, { ...ACTIVE_BOOKING_FILTER, status: { notIn: ["CANCELED", "PAYMENT_EXPIRED", "COMPLETED"] }, scheduledAt: { gte: now } }, { take: 1 }),
      prisma.bookings.groupBy({
        by: ["status"],
        where: { professionalId: professional.id, ...ACTIVE_BOOKING_FILTER, scheduledAt: { gte: week.start, lt: week.end } },
        _count: { _all: true },
      }),
    ]);

    const byStatus = Object.fromEntries(weekCounts.map((row) => [row.status, row._count._all]));
    const weekTotal = weekCounts.reduce((sum, row) => sum + row._count._all, 0);
    const completed = byStatus.COMPLETED || 0;

    return NextResponse.json({
      timeZone,
      today: todayKey,
      todayBookings: todayBookings.map((booking) => serializeBooking(booking, permissions)),
      nextBooking: next[0] ? serializeBooking(next[0], permissions) : null,
      week: { start: week.start, end: week.end, total: weekTotal, completed, upcoming: weekTotal - completed },
    });
  } catch (error) {
    return portalErrorResponse(error, "Unable to load your dashboard.");
  }
}
