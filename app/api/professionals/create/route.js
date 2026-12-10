import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getActiveVendorSubscription, getSubscriptionLimits } from "@/lib/subscriptions";
import { DEFAULT_PROFESSIONAL_ACCESS_LEVEL } from "@/constants/access-levels";
import { assertCanAssignLevel, assertTeamAccess } from "@/lib/team-access";
import { resolveAssignableLevel } from "@/lib/access-levels";
import { assertEmailAvailable, parseLoginRequest, sendInvite, upsertLogin } from "@/lib/professional-logins";
import { getLocationHours, saveWorkingHours, validateWorkingHours } from "@/lib/professional-hours";
import { getTeamMember, validateServiceIds } from "@/lib/team-members";

function fail(message, status = 400) {
  return NextResponse.json({ message, error: message }, { status });
}

/**
 * Creates a professional. Besides the profile fields it takes:
 * - accessLevelId (or a built-in tier key in accessLevel)
 * - serviceIds: services at the professional's location
 * - workingHours: [{ day, isWorking, startTime, endTime }]; defaults to the location's business hours
 * - loginMethod: "none" (default) | "password" (+ password, confirmPassword) | "invite"
 * Response: the professional, plus inviteSent / inviteError when an invitation was requested.
 */
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const { vendorId, locationId, name, email, phone, role, status, accessLevelId: requestedLevelId, accessLevel: requestedTier } = body;

  if (!vendorId || !locationId || !name || !email || !phone || !role || !status) {
    return fail("All fields are required");
  }

  // Owner, platform admin, or a professional with Manage Professionals (modify) in this business.
  let actor;
  try {
    actor = await assertTeamAccess(vendorId, "manageProfessionals", "modify");
  } catch (error) {
    return fail(error.message, error.status || 403);
  }

  // Everything that can be checked before writing anything.
  let level;
  let login;
  let serviceIds;
  let workingHours;
  let normalizedEmail;
  try {
    // accessLevelId is a built-in or custom level of this business; the tier key is for older clients.
    // Staff can't give a level with more access than their own.
    level = await resolveAssignableLevel(vendorId, {
      accessLevelId: requestedLevelId,
      accessLevel: requestedLevelId ? undefined : requestedTier || DEFAULT_PROFESSIONAL_ACCESS_LEVEL,
    });
    assertCanAssignLevel(actor, level.level);
    login = parseLoginRequest(body);
    normalizedEmail = await assertEmailAvailable(email);
    serviceIds = await validateServiceIds(vendorId, locationId, body.serviceIds);
    if (body.workingHours !== undefined) {
      workingHours = validateWorkingHours(body.workingHours);
      // Hours set by someone else count as managing working hours.
      if (actor.kind === "staff" && !actor.permissions.manageWorkingHours?.modify) {
        return fail("Your access level doesn't let you set working hours.", 403);
      }
    }
  } catch (error) {
    return fail(error.message, error.status || 400);
  }

  try {
    const vendor = await prisma.vendors.findUnique({
      where: { id: vendorId },
      include: {
        plan: true,
        professionals: true,
        locations: true,
      },
    });
    if (!vendor) return fail("Vendor not found", 404);

    const location = await prisma.location.findFirst({
      where: { id: locationId, vendorId },
    });
    if (!location) return fail("Location not found for this business", 404);

    const subscription = await getActiveVendorSubscription(vendorId);
    const { professionalLimit } = getSubscriptionLimits(subscription, vendor.plan);
    const currentProfessionalCount = vendor.professionals.length;

    if (currentProfessionalCount >= professionalLimit) {
      return fail(
        `Professional limit reached. Your subscription allows ${professionalLimit} professional${professionalLimit !== 1 ? "s" : ""}. Add a professional add-on from Usage & Billing to create more.`,
        403,
      );
    }

    // Default hours: the location's business hours. A location without hours leaves none, and the
    // professional then follows the business hours whenever they are set.
    const hours = workingHours || (await getLocationHours(locationId));

    const professional = await prisma.$transaction(async (tx) => {
      const created = await tx.professional.create({
        data: {
          name,
          email: normalizedEmail,
          phone,
          roleId: role,
          status,
          accessLevel: level.accessLevel,
          accessLevelId: level.accessLevelId,
          vendorId,
          locationId,
          ...(serviceIds?.length ? { services: { connect: serviceIds.map((id) => ({ id })) } } : {}),
        },
      });
      if (hours) await saveWorkingHours(tx, created.id, hours);
      await upsertLogin(tx, created, login);
      return created;
    });

    // The email goes out after the professional is saved; a failed email can be resent.
    const invite = login.method === "invite" ? await sendInvite(professional.id) : null;
    const member = await getTeamMember(professional.id);
    return NextResponse.json(
      { ...member, ...(invite ? { inviteSent: invite.sent, inviteError: invite.error || null } : {}) },
      { status: 201 },
    );
  } catch (error) {
    if (error?.code === "P2002") return fail("This email is already in use.", 409);
    console.error(error);
    return fail(error.status && error.status < 500 ? error.message : "Something went wrong", error.status || 500);
  }
}
