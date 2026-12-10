import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";
import { getSubscriptionState } from "@/lib/subscription-state";
import { resolvePermissions } from "@/constants/access-levels";

export const PROFESSIONAL_ROLE = "PROFESSIONAL";
export const PROFESSIONAL_HOME = "/professional";

function accessError(message, status, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

const PROFESSIONAL_CONTEXT_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  status: true,
  vendorId: true,
  locationId: true,
  accessLevel: true,
  accessLevelId: true,
  accessLevelRef: { select: { id: true, name: true, description: true, level: true, isSystem: true, permissions: true } },
  user: { select: { id: true, status: true, inviteAcceptedAt: true } },
  vendor: {
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      trialEndsAt: true,
      subscriptionExpiresAt: true,
      plan: { select: { billing_cycle: true } },
      subscriptions: {
        take: 1,
        orderBy: { createdAt: "desc" },
        select: { status: true, expiryDate: true, createdAt: true },
      },
    },
  },
};

/** Same rule the vendor dashboard layout uses to send an expired business to /subscription-expired. */
export function isVendorSubscriptionExpired(vendor) {
  const latest = vendor?.subscriptions?.[0];
  return getSubscriptionState({
    subscriptionStatus: latest?.status ?? vendor?.status,
    trialEndsAt: vendor?.trialEndsAt,
    subscriptionExpiresAt: latest?.expiryDate ?? vendor?.subscriptionExpiresAt,
    subscriptionCreatedAt: latest?.createdAt,
    billingCycle: vendor?.plan?.billing_cycle,
  }).isExpired;
}

/**
 * Login state of a professional, derived from its Users row:
 * NONE (no login), INVITED (invitation not accepted), ACTIVE, DISABLED (login turned off).
 * A professional given a password directly gets inviteAcceptedAt set when the login is created.
 */
export function getLoginState(user) {
  if (!user) return "NONE";
  if (user.status === "ACTIVE") return "ACTIVE";
  return user.inviteAcceptedAt ? "DISABLED" : "INVITED";
}

/**
 * Checks that a professional login may be used right now. Returns the loaded context,
 * or throws an error with an HTTP status and a message meant for the professional.
 */
export async function loadProfessionalContext(userId) {
  const professional = await prisma.professional.findUnique({
    where: { userId },
    select: PROFESSIONAL_CONTEXT_SELECT,
  });
  if (!professional) {
    throw accessError("This login is not linked to a professional profile. Contact your business.", 403, "NOT_LINKED");
  }

  const loginState = getLoginState(professional.user);
  if (loginState === "INVITED") {
    throw accessError("Your invitation hasn't been accepted yet. Use the link in your invitation email, or ask your business to send a new one.", 403, "INVITE_PENDING");
  }
  if (loginState !== "ACTIVE") {
    throw accessError("Your login has been turned off. Contact your business.", 403, "LOGIN_DISABLED");
  }
  if (professional.status !== "ACTIVE") {
    throw accessError("Your professional profile is inactive. Contact your business.", 403, "PROFESSIONAL_INACTIVE");
  }
  if (isVendorSubscriptionExpired(professional.vendor)) {
    throw accessError("Your business's Booksaa subscription has expired. Contact your business.", 403, "SUBSCRIPTION_EXPIRED");
  }

  const level = professional.accessLevelRef;
  const permissions = resolvePermissions(level?.level || professional.accessLevel, level?.permissions);
  return { professional, permissions };
}

/** Extra session fields for a professional login. */
export function buildProfessionalSessionFields(professional) {
  return {
    professionalId: professional.id,
    vendorId: professional.vendorId,
    vendorSlug: professional.vendor?.slug || null,
    accessLevelId: professional.accessLevelId,
  };
}

/**
 * For portal routes: the signed-in professional, re-checked against the database on every call,
 * so removing a login, deactivating, changing a level or an expired subscription applies at once.
 * Returns { session, professional, permissions } or throws an error with an HTTP status.
 */
export async function getProfessionalSession() {
  const session = await getCurrentSession();
  if (!session) throw accessError("Unauthorized", 401, "UNAUTHENTICATED");
  if (session.role !== PROFESSIONAL_ROLE) throw accessError("This area is for professionals.", 403, "NOT_PROFESSIONAL");

  const { professional, permissions } = await loadProfessionalContext(session.id);
  return { session, professional, permissions };
}
