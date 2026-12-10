import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";
import { getSettingsVendorFromRequest } from "@/lib/settings-access";
import { getProfessionalSession, PROFESSIONAL_ROLE } from "@/lib/professional-session";
import { hasPermission, PERMISSIONS, resolvePermissions } from "@/constants/access-levels";

// Who may manage a business's team, and what they may do.
//
// - The business owner (VENDOR) and platform admins (ADMIN) can do everything, as before.
// - A professional ("staff") can act only on their own business, only while their login is usable
//   (re-checked against the database), and only with the Team permission the route asks for.
//   On top of that, staff can never give anyone, themselves included, more access than they have.

function teamError(message, status = 403) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * The signed-in user acting on a business's team.
 * { kind: "owner" | "platform" | "staff", session, professional?, permissions? }
 * Throws 401 without a session, 403 for anyone else.
 */
async function getTeamActor() {
  const session = await getCurrentSession();
  if (!session) throw teamError("Unauthorized", 401);
  if (session.role === "ADMIN") return { kind: "platform", session };
  if (session.role === "VENDOR") return { kind: "owner", session };
  if (session.role === PROFESSIONAL_ROLE) {
    const { professional, permissions } = await getProfessionalSession();
    return { kind: "staff", session, professional, permissions };
  }
  throw teamError("You do not have access to this business.");
}

function permissionLabel(key) {
  return PERMISSIONS.find((permission) => permission.key === key)?.label || key;
}

function assertStaffPermission(actor, permission, mode) {
  if (!hasPermission(actor.permissions, permission, mode)) {
    const action = mode === "modify" ? "change" : "view";
    throw teamError(`Your access level doesn't let you ${action} this (${permissionLabel(permission)}).`);
  }
}

/** permission may be a key or a list of keys; any one of them with the mode is enough. */
function assertAnyStaffPermission(actor, permission, mode) {
  const keys = Array.isArray(permission) ? permission : [permission];
  if (keys.some((key) => hasPermission(actor.permissions, key, mode))) return;
  assertStaffPermission(actor, keys[0], mode);
}

/**
 * Checks the signed-in user may use `permission` (view or modify) on the team of `vendorId`.
 * Returns the actor. Owners must own the business; staff must belong to it.
 */
export async function assertTeamAccess(vendorId, permission, mode = "view") {
  if (!vendorId) throw teamError("Business id is required.", 400);
  const actor = await getTeamActor();

  if (actor.kind === "platform") return actor;
  if (actor.kind === "owner") {
    const vendor = await prisma.vendors.findUnique({ where: { id: vendorId }, select: { userId: true } });
    if (!vendor) throw teamError("Business not found.", 404);
    if (vendor.userId !== actor.session.id) throw teamError("You do not have access to this business.");
    return actor;
  }

  if (actor.professional.vendorId !== vendorId) throw teamError("You do not have access to this business.");
  assertAnyStaffPermission(actor, permission, mode);
  return actor;
}

/**
 * Like getSettingsVendorFromRequest, for routes that name the business with ?slug= / ?vendorId=
 * or not at all. Staff always get their own business. Returns { vendor, actor }.
 */
export async function getTeamVendorFromRequest(request, permission, mode = "view") {
  const session = await getCurrentSession();
  if (session?.role !== PROFESSIONAL_ROLE) {
    const vendor = await getSettingsVendorFromRequest(request);
    return { vendor, actor: { kind: session.role === "ADMIN" ? "platform" : "owner", session } };
  }

  const actor = await getTeamActor();
  const vendor = actor.professional.vendor;
  const params = new URL(request.url).searchParams;
  const slug = params.get("slug");
  const vendorId = params.get("vendorId");
  if ((slug && slug !== vendor.slug) || (vendorId && vendorId !== vendor.id)) {
    throw teamError("You do not have access to this business.");
  }
  assertAnyStaffPermission(actor, permission, mode);
  return { vendor: { id: vendor.id, slug: vendor.slug }, actor };
}

// ---------------------------------------------------------------------------
// Escalation rules. Every function below is a no-op for owners and platform admins.
// ---------------------------------------------------------------------------

/** Permissions in `candidate` that `holder` doesn't have. */
export function permissionsBeyond(candidate, holder) {
  return PERMISSIONS.filter((permission) => {
    const value = candidate?.[permission.key];
    if (permission.type === "switch") return Boolean(value) && !hasPermission(holder, permission.key);
    return permission.modes.some((mode) => value?.[mode] && !hasPermission(holder, permission.key, mode));
  }).map((permission) => permission.key);
}

function assertWithinActor(actor, permissions, message) {
  if (actor.kind !== "staff") return;
  const extra = permissionsBeyond(permissions, actor.permissions);
  if (extra.length) {
    throw teamError(`${message} It includes access you don't have: ${extra.map(permissionLabel).join(", ")}.`);
  }
}

/** Resolved permissions of a level as returned by lib/access-levels.js, or a raw row. */
function levelPermissions(level) {
  if (!level) return {};
  if (level.baseLevel) return level.permissions;
  return resolvePermissions(level.level, level.permissions);
}

/** Staff may only create or save a level whose permissions are all ones they hold. */
export function assertCanGrantPermissions(actor, permissions) {
  assertWithinActor(actor, permissions, "You can't give an access level more access than your own.");
}

/**
 * Staff may change a level only if it is not their own level and it doesn't exceed their access
 * (they couldn't have created it). `nextPermissions` is the result after the change, if any.
 */
export function assertCanManageLevel(actor, level, nextPermissions) {
  if (actor.kind !== "staff") return;
  if (level.id === actor.professional.accessLevelId) {
    throw teamError("You can't change or delete the access level you are assigned to.");
  }
  assertWithinActor(actor, levelPermissions(level), `You can't change ${level.name}.`);
  if (nextPermissions) assertCanGrantPermissions(actor, nextPermissions);
}

/** Staff may assign only a level that doesn't exceed their own access. */
export function assertCanAssignLevel(actor, level) {
  assertWithinActor(actor, levelPermissions(level), `You can't assign ${level.name}.`);
}

/** The level a professional currently has (row with permissions), for the checks below. */
export async function loadProfessionalLevel(professional) {
  if (professional.accessLevelId) {
    const row = await prisma.vendorAccessLevel.findUnique({
      where: { id: professional.accessLevelId },
      select: { id: true, name: true, level: true, permissions: true },
    });
    if (row) return row;
  }
  return { id: null, name: "their access level", level: professional.accessLevel, permissions: {} };
}

/**
 * Staff may edit, delete, or manage the login of another professional only when that person's
 * access doesn't exceed their own. `self` actions are checked by the route (see isSelf).
 */
export async function assertCanManageProfessional(actor, professional) {
  if (actor.kind !== "staff" || isSelf(actor, professional)) return;
  const level = await loadProfessionalLevel(professional);
  assertWithinActor(actor, levelPermissions(level), `You can't manage ${professional.name}: they have more access than you.`);
}

export function isSelf(actor, professional) {
  return actor.kind === "staff" && actor.professional.id === professional.id;
}

/**
 * For /api/professionals/[id]/... routes: loads the professional, checks the caller has `permission`
 * in `mode` in its business, and (for staff) that the professional's access doesn't exceed theirs.
 * `selfMessage` set: staff can't do this to themselves. Returns { professional, actor }.
 */
export async function authorizeProfessionalAction(id, permission, mode, { selfMessage } = {}) {
  if (!id) throw teamError("Professional ID missing", 400);
  const professional = await prisma.professional.findUnique({ where: { id } });
  if (!professional) throw teamError("Professional not found", 404);
  const actor = await assertTeamAccess(professional.vendorId, permission, mode);
  if (isSelf(actor, professional)) {
    if (selfMessage) throw teamError(selfMessage);
  } else {
    await assertCanManageProfessional(actor, professional);
  }
  return { professional, actor };
}
