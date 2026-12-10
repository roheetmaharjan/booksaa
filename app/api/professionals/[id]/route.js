import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveAssignableLevel } from "@/lib/access-levels";
import {
  assertCanAssignLevel,
  assertCanManageProfessional,
  assertTeamAccess,
  isSelf,
} from "@/lib/team-access";
import { assertEmailAvailable, removeLogin, syncLoginDetails } from "@/lib/professional-logins";
import { getTeamMember, validateServiceIds } from "@/lib/team-members";

/**
 * Loads the professional and checks the caller may use `mode` of Manage Professionals in its
 * business (owner, platform admin, or staff with the permission).
 * Returns { professional, actor } or { response } with the error to send.
 */
async function loadAuthorizedProfessional(params, mode) {
  const { id } = await params;
  if (!id) return { response: NextResponse.json({ error: "Professional ID missing" }, { status: 400 }) };

  const professional = await prisma.professional.findUnique({ where: { id } });
  if (!professional) return { response: NextResponse.json({ error: "Professional not found" }, { status: 404 }) };

  try {
    const actor = await assertTeamAccess(professional.vendorId, "manageProfessionals", mode);
    return { professional, actor };
  } catch (error) {
    return { response: NextResponse.json({ error: error.message }, { status: error.status || 403 }) };
  }
}

function forbidden(message, status = 403) {
  return NextResponse.json({ error: message }, { status });
}

export async function DELETE(req, { params }) {
  try {
    const { professional, actor, response } = await loadAuthorizedProfessional(params, "modify");
    if (response) return response;

    if (isSelf(actor, professional)) return forbidden("You can't delete yourself.");
    try {
      await assertCanManageProfessional(actor, professional);
    } catch (error) {
      return forbidden(error.message, error.status);
    }

    // The login goes too: deleted, or turned off if that account created bookings.
    const deletedProfessional = await prisma.$transaction(async (tx) => {
      await removeLogin(tx, professional);
      return tx.professional.delete({ where: { id: professional.id } });
    });

    return NextResponse.json(deletedProfessional, { status: 200 });
  } catch (error) {
    console.error("Delete professional failed:", error);
    return NextResponse.json({ error: "Cannot delete professional" }, { status: 400 });
  }
}

export async function PATCH(req, { params }) {
  try {
    const { professional, actor, response } = await loadAuthorizedProfessional(params, "modify");
    if (response) return response;

    try {
      await assertCanManageProfessional(actor, professional);
    } catch (error) {
      return forbidden(error.message, error.status);
    }

    const body = await req.json().catch(() => ({}));
    const { name, email, roleId, status, phone, locationId, accessLevelId: requestedLevelId, accessLevel: requestedTier } = body;

    if (!name || !roleId || !status || !phone || !email) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // accessLevelId is a built-in or custom level of this business; the tier key is for older clients.
    let level = null;
    try {
      level = await resolveAssignableLevel(professional.vendorId, {
        accessLevelId: requestedLevelId,
        accessLevel: requestedLevelId ? undefined : requestedTier,
      });
    } catch (error) {
      return NextResponse.json({ error: error.message }, { status: error.status || 400 });
    }

    const levelChanges = level && level.accessLevelId !== professional.accessLevelId;
    if (isSelf(actor, professional)) {
      if (levelChanges) return forbidden("You can't change your own access level.");
      if (status !== professional.status) return forbidden("You can't change your own status.");
    }
    if (levelChanges) {
      try {
        assertCanAssignLevel(actor, level.level);
      } catch (error) {
        return forbidden(error.message, error.status);
      }
    }

    if (locationId) {
      const location = await prisma.location.findFirst({
        where: { id: locationId, vendorId: professional.vendorId },
        select: { id: true },
      });
      if (!location) {
        return NextResponse.json({ error: "Location not found for this business" }, { status: 404 });
      }
    }
    const nextLocationId = locationId || professional.locationId;

    // Email must stay unique across professionals and logins; a login's email is its sign-in email.
    let normalizedEmail;
    let serviceIds;
    try {
      normalizedEmail = await assertEmailAvailable(email, { professionalId: professional.id, userId: professional.userId || undefined });
      serviceIds = await validateServiceIds(professional.vendorId, nextLocationId, body.serviceIds);
    } catch (error) {
      return NextResponse.json({ error: error.message }, { status: error.status || 400 });
    }

    // Each service belongs to one location: moving location drops services from the old one.
    let servicesUpdate;
    if (serviceIds !== undefined) {
      servicesUpdate = { set: serviceIds.map((id) => ({ id })) };
    } else if (nextLocationId !== professional.locationId) {
      const kept = await prisma.service.findMany({
        where: { professionals: { some: { id: professional.id } }, locationId: nextLocationId },
        select: { id: true },
      });
      servicesUpdate = { set: kept };
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.professional.update({
        where: { id: professional.id },
        data: {
          name,
          roleId,
          status,
          email: normalizedEmail,
          phone,
          locationId: locationId || undefined,
          ...(level ? { accessLevelId: level.accessLevelId, accessLevel: level.accessLevel } : {}),
          ...(servicesUpdate ? { services: servicesUpdate } : {}),
        },
      });
      await syncLoginDetails(tx, updated);
    });

    return NextResponse.json(await getTeamMember(professional.id), { status: 200 });
  } catch (error) {
    console.error("Update fail: ", error);
    return NextResponse.json(
      { error: error.message || "Cannot Edit Professional" },
      { status: 400 }
    );
  }
}

export async function GET(req, { params }) {
  try {
    const { professional, response } = await loadAuthorizedProfessional(params, "view");
    if (response) return response;
    return NextResponse.json(await getTeamMember(professional.id), { status: 200 });
  } catch (error) {
    console.error("Fetch professional failed:", error);
    return NextResponse.json(
      { error: "Failed to fetch professional" },
      { status: 500 }
    );
  }
}
