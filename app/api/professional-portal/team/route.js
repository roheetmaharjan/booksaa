import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getTeamVendorFromRequest } from "@/lib/team-access";
import { getVendorAccessLevels } from "@/lib/access-levels";
import { getActiveVendorSubscription, getSubscriptionLimits } from "@/lib/subscriptions";
import { getVendorTimeZone } from "@/lib/professional-time-off";
import { serializeTeamMember, TEAM_MEMBER_SELECT } from "@/lib/team-members";
import { resolvePermissions } from "@/constants/access-levels";

/**
 * Everything the Team screen needs, scoped to what it may show. Used by the professional portal
 * instead of /api/businesses/{id}, which returns the whole business record (payment keys included).
 * Needs Manage Professionals (view). Owners and platform admins may call it with ?vendorId=.
 */
export async function GET(request) {
  try {
    const { vendor, actor } = await getTeamVendorFromRequest(request, "manageProfessionals", "view");

    const [business, professionals, locations, services, accessLevels, roles, subscription, timeZone] = await Promise.all([
      prisma.vendors.findUnique({ where: { id: vendor.id }, select: { id: true, name: true, slug: true, plan: true } }),
      prisma.professional.findMany({ where: { vendorId: vendor.id }, select: TEAM_MEMBER_SELECT, orderBy: { name: "asc" } }),
      prisma.location.findMany({
        where: { vendorId: vendor.id, isActive: true },
        select: {
          id: true,
          name: true,
          address: true,
          isDefault: true,
          businessHours: { select: { day: true, isOpen: true, openTime: true, closeTime: true } },
        },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      }),
      prisma.service.findMany({
        where: { vendorId: vendor.id },
        select: { id: true, name: true, locationId: true, duration: true, price: true },
        orderBy: { name: "asc" },
      }),
      getVendorAccessLevels(vendor.id),
      prisma.professionalRole.findMany({ orderBy: { name: "asc" } }),
      getActiveVendorSubscription(vendor.id),
      getVendorTimeZone(vendor.id),
    ]);

    const { professionalLimit } = getSubscriptionLimits(subscription, business.plan);
    const permissions = actor.kind === "staff" ? actor.permissions : resolvePermissions("OWNER");

    return NextResponse.json({
      business: { id: business.id, name: business.name, slug: business.slug, timeZone, professionalLimit, professionalCount: professionals.length },
      // What the signed-in user may do here, so the screen can hide what the API would refuse.
      viewer: { kind: actor.kind, professionalId: actor.professional?.id || null, accessLevelId: actor.professional?.accessLevelId || null, permissions },
      professionals: professionals.map(serializeTeamMember),
      locations,
      services,
      accessLevels: accessLevels.map(({ id, name, description, baseLevel, isSystem, locked, assignable, permissions: levelPermissions, memberCount }) => ({
        id, name, description, baseLevel, isSystem, locked, assignable, permissions: levelPermissions, memberCount,
      })),
      roles,
    });
  } catch (error) {
    if (!error.status || error.status >= 500) console.error("Team data failed:", error);
    return NextResponse.json({ error: error.status && error.status < 500 ? error.message : "Unable to load the team." }, { status: error.status || 500 });
  }
}
