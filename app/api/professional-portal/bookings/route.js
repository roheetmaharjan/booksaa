import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findProfessionalBookings, getPortalContext, portalErrorResponse, serializeBooking } from "@/lib/professional-portal";

const PAGE_SIZE = 20;
const STATUSES = ["PENDING", "CONFIRMED", "CANCELED", "COMPLETED", "DRAFT", "PENDING_PAYMENT", "CHECKED_IN", "IN_SERVICE", "PAYMENT_EXPIRED"];

/**
 * The professional's own bookings. ?scope=upcoming (default) | past | all, ?status=, ?page= (from 1).
 * Upcoming is soonest first; past is most recent first.
 */
export async function GET(request) {
  try {
    const { professional, permissions, timeZone } = await getPortalContext();
    const params = new URL(request.url).searchParams;
    const scope = ["upcoming", "past", "all"].includes(params.get("scope")) ? params.get("scope") : "upcoming";
    const status = STATUSES.includes(params.get("status")) ? params.get("status") : null;
    const page = Math.max(1, Number.parseInt(params.get("page") || "1", 10) || 1);
    const now = new Date();

    const where = {
      ...(scope === "upcoming" ? { scheduledAt: { gte: now } } : scope === "past" ? { scheduledAt: { lt: now } } : {}),
      ...(status ? { status } : {}),
    };
    const orderBy = { scheduledAt: scope === "upcoming" ? "asc" : "desc" };

    const [rows, total] = await Promise.all([
      findProfessionalBookings(professional.id, where, { take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE, orderBy }),
      prisma.bookings.count({ where: { professionalId: professional.id, ...where } }),
    ]);

    return NextResponse.json({
      timeZone,
      scope,
      page,
      pageSize: PAGE_SIZE,
      total,
      bookings: rows.map((booking) => serializeBooking(booking, permissions)),
    });
  } catch (error) {
    return portalErrorResponse(error, "Unable to load your bookings.");
  }
}
