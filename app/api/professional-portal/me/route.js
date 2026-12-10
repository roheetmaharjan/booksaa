import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPortalContext, portalErrorResponse } from "@/lib/professional-portal";
import { getEffectiveWorkingHours } from "@/lib/professional-hours";
import { listTimeOff, serializeTimeOff } from "@/lib/professional-time-off";
import { getAccessLevel, PERMISSION_GROUPS } from "@/constants/access-levels";

/** The signed-in professional: profile, access level with permissions, location, hours, time off. */
export async function GET() {
  try {
    const { professional, permissions, timeZone, currencyCode } = await getPortalContext();
    const [details, hours, timeOff] = await Promise.all([
      prisma.professional.findUnique({
        where: { id: professional.id },
        select: {
          role: { select: { name: true } },
          location: { select: { id: true, name: true, address: true, phone: true } },
          _count: { select: { services: true } },
        },
      }),
      getEffectiveWorkingHours(professional),
      listTimeOff(professional.id, { from: new Date() }),
    ]);

    const level = professional.accessLevelRef;
    return NextResponse.json({
      professional: {
        id: professional.id,
        name: professional.name,
        email: professional.email,
        phone: professional.phone,
        status: professional.status,
        role: details?.role?.name || null,
        serviceCount: details?._count?.services ?? 0,
      },
      business: { id: professional.vendor.id, name: professional.vendor.name, slug: professional.vendor.slug, timeZone, currencyCode },
      location: details?.location || null,
      accessLevel: {
        id: level?.id || null,
        name: level?.name || getAccessLevel(professional.accessLevel)?.label || "Professionals",
        // Built-in levels fall back to the standard description; custom levels only have their own.
        description: level && !level.isSystem
          ? level.description || ""
          : level?.description || getAccessLevel(level?.level || professional.accessLevel)?.description || "",
        permissions,
      },
      // Labels so the profile can list permissions without importing the constants.
      permissionGroups: PERMISSION_GROUPS.map((group) => ({
        key: group.key,
        label: group.label,
        permissions: group.permissions.map(({ key, label, type, modes }) => ({ key, label, type, modes })),
      })),
      workingHours: hours,
      timeOff: timeOff.map((row) => serializeTimeOff(row, timeZone)),
    });
  } catch (error) {
    return portalErrorResponse(error, "Unable to load your profile.");
  }
}
