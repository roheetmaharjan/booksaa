import { prisma } from "@/lib/prisma";
import {
  ACCESS_LEVELS,
  getAccessLevel,
  isAssignableAccessLevel,
  resolvePermissions,
  validateAccessLevelDetails,
  validatePermissions,
} from "@/constants/access-levels";

// A business's access levels live in VendorAccessLevel:
// - one built-in row (isSystem) per ACCESS_LEVELS entry; empty stored permissions mean "defaults";
// - any number of custom rows. `level` is the base tier a level's defaults come from.

const SYSTEM_LEVEL_NAMES = {
  OWNER: "Owner",
  MANAGER: "Manager",
  ADMIN: "Admin",
  PROFESSIONAL: "Professionals",
};

function levelError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function hasStoredPermissions(permissions) {
  return Boolean(permissions && typeof permissions === "object" && Object.keys(permissions).length);
}

/** Creates any built-in level rows a business is missing. Safe to call repeatedly. */
export async function ensureSystemAccessLevels(vendorId, client = prisma) {
  const existing = await client.vendorAccessLevel.findMany({
    where: { vendorId, isSystem: true },
    select: { level: true },
  });
  const have = new Set(existing.map((row) => row.level));
  const missing = ACCESS_LEVELS.filter((level) => !have.has(level.key));
  if (!missing.length) return;

  await client.vendorAccessLevel.createMany({
    data: missing.map((level) => ({
      vendorId,
      level: level.key,
      name: SYSTEM_LEVEL_NAMES[level.key] || level.label,
      isSystem: true,
      permissions: {},
    })),
    skipDuplicates: true,
  });
}

/** Shape sent to the UI. */
function serializeLevel(row) {
  const template = getAccessLevel(row.level);
  const locked = row.isSystem && Boolean(template?.locked);
  return {
    id: row.id,
    key: row.isSystem ? row.level : row.id,
    name: row.name,
    label: row.name,
    description: row.description ?? (row.isSystem ? template?.description || "" : ""),
    baseLevel: row.level,
    isSystem: row.isSystem,
    locked,
    assignable: !locked && isAssignableAccessLevel(row.level),
    permissions: resolvePermissions(row.level, row.permissions),
    customized: row.isSystem ? hasStoredPermissions(row.permissions) : false,
    memberCount: row._count?.professionals ?? 0,
    updatedAt: row.updatedAt,
  };
}

const SYSTEM_ORDER = Object.fromEntries(ACCESS_LEVELS.map((level, index) => [level.key, index]));

function sortLevels(a, b) {
  if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
  if (a.isSystem) return SYSTEM_ORDER[a.baseLevel] - SYSTEM_ORDER[b.baseLevel];
  return a.name.localeCompare(b.name);
}

const WITH_COUNT = { _count: { select: { professionals: true } } };

/** Every access level of a business: built-in first, then custom by name. */
export async function getVendorAccessLevels(vendorId) {
  await ensureSystemAccessLevels(vendorId);
  const rows = await prisma.vendorAccessLevel.findMany({ where: { vendorId }, include: WITH_COUNT });
  return rows.map(serializeLevel).sort(sortLevels);
}

/**
 * One level by id. For older links, a built-in tier key ("admin", "MANAGER") also works.
 * Throws a 404 error when the business has no such level.
 */
export async function getVendorAccessLevel(vendorId, idOrKey) {
  await ensureSystemAccessLevels(vendorId);
  const raw = String(idOrKey || "");
  const tier = getAccessLevel(raw.toUpperCase());
  const row = await prisma.vendorAccessLevel.findFirst({
    where: tier ? { vendorId, isSystem: true, level: tier.key } : { vendorId, id: raw },
    include: WITH_COUNT,
  });
  if (!row) throw levelError("Access level not found.", 404);
  return serializeLevel(row);
}

async function assertNameAvailable(vendorId, name, exceptId) {
  const clash = await prisma.vendorAccessLevel.findFirst({
    where: { vendorId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw levelError(`An access level named "${name}" already exists.`, 409);
}

function checkPermissions(input) {
  if (input === undefined) return undefined;
  const validation = validatePermissions(input);
  if (validation.error) throw levelError(validation.error);
  return validation.permissions;
}

// Each change below takes an optional { authorize } hook, called with (current level or null,
// permissions after the change) before anything is written. Routes use it to stop staff from
// granting access they don't have (lib/team-access.js).

/** Creates a custom level. Missing permissions start from the base tier's defaults. */
export async function createVendorAccessLevel(vendorId, input = {}, { authorize } = {}) {
  const details = validateAccessLevelDetails(input);
  if (details.error) throw levelError(details.error);
  const baseLevel = String(input.baseLevel || "").toUpperCase();
  if (!isAssignableAccessLevel(baseLevel)) throw levelError("Choose which access level this one is based on.");
  const permissions = checkPermissions(input.permissions) || {};

  const finalPermissions = resolvePermissions(baseLevel, permissions);
  await authorize?.(null, finalPermissions);

  await ensureSystemAccessLevels(vendorId);
  await assertNameAvailable(vendorId, details.name);
  const row = await prisma.vendorAccessLevel.create({
    data: {
      vendorId,
      name: details.name,
      description: details.description,
      isSystem: false,
      level: baseLevel,
      permissions: finalPermissions,
    },
    include: WITH_COUNT,
  });
  return serializeLevel(row);
}

/**
 * Updates permissions (any level but Owner) and, for custom levels, name and description.
 * Partial permission sets are merged over the current ones.
 */
export async function updateVendorAccessLevel(vendorId, idOrKey, input = {}, { authorize } = {}) {
  const current = await getVendorAccessLevel(vendorId, idOrKey);
  if (current.locked) throw levelError(`${current.name} always has full access and cannot be changed.`);

  const data = {};
  if (input.name !== undefined || input.description !== undefined) {
    if (current.isSystem) throw levelError("Built-in access levels can't be renamed.");
    const details = validateAccessLevelDetails({
      name: input.name ?? current.name,
      description: input.description !== undefined ? input.description : current.description,
    });
    if (details.error) throw levelError(details.error);
    await assertNameAvailable(vendorId, details.name, current.id);
    data.name = details.name;
    data.description = details.description;
  }

  const permissions = checkPermissions(input.permissions);
  if (permissions) {
    data.permissions = resolvePermissions(current.baseLevel, { ...current.permissions, ...permissions });
  }

  if (!Object.keys(data).length) return current;
  await authorize?.(current, data.permissions || current.permissions);
  await prisma.vendorAccessLevel.update({ where: { id: current.id }, data });
  return getVendorAccessLevel(vendorId, current.id);
}

/** Restores a built-in level's default permissions. */
export async function resetVendorAccessLevel(vendorId, idOrKey, { authorize } = {}) {
  const current = await getVendorAccessLevel(vendorId, idOrKey);
  if (current.locked) throw levelError(`${current.name} always has full access and cannot be changed.`);
  if (!current.isSystem) throw levelError("Only built-in access levels can be reset. Edit or delete this one instead.");
  await authorize?.(current, resolvePermissions(current.baseLevel, {}));
  await prisma.vendorAccessLevel.update({ where: { id: current.id }, data: { permissions: {} } });
  return getVendorAccessLevel(vendorId, current.id);
}

/**
 * Deletes a custom level. Professionals assigned to it move to `reassignToId` in the same
 * transaction; that is required when the level has any. `authorize` is called with (level, null)
 * and `authorizeTarget` with the level professionals move to.
 */
export async function deleteVendorAccessLevel(vendorId, idOrKey, reassignToId, { authorize, authorizeTarget } = {}) {
  const current = await getVendorAccessLevel(vendorId, idOrKey);
  if (current.isSystem) throw levelError("Built-in access levels can't be deleted. You can reset their permissions instead.");
  await authorize?.(current, null);

  let target = null;
  if (current.memberCount > 0) {
    if (!reassignToId) throw levelError(`Choose an access level for the ${current.memberCount} professional(s) using ${current.name}.`);
    target = await getVendorAccessLevel(vendorId, reassignToId).catch(() => null);
    if (!target || target.id === current.id || !target.assignable) throw levelError("Choose a different access level to move these professionals to.");
    await authorizeTarget?.(target);
  }

  await prisma.$transaction(async (transaction) => {
    if (target) {
      await transaction.professional.updateMany({
        where: { vendorId, accessLevelId: current.id },
        data: { accessLevelId: target.id, accessLevel: target.baseLevel },
      });
    }
    await transaction.vendorAccessLevel.delete({ where: { id: current.id } });
  });
  return { deleted: current.id, movedTo: target?.id || null, moved: current.memberCount };
}

/** The built-in level row for a tier, used to fill Professional.accessLevelId. */
export async function getSystemAccessLevelId(vendorId, levelKey, client = prisma) {
  await ensureSystemAccessLevels(vendorId, client);
  const row = await client.vendorAccessLevel.findFirst({
    where: { vendorId, level: levelKey, isSystem: true },
    select: { id: true },
  });
  return row?.id || null;
}

/**
 * Picks the level to give a professional from a request body: `accessLevelId` (preferred) or a
 * built-in tier key in `accessLevel` (older clients). Returns { accessLevelId, accessLevel, level }
 * (level is the full level), or null when neither was sent. Throws for a level that is missing,
 * another business's, or Owner.
 */
export async function resolveAssignableLevel(vendorId, { accessLevelId, accessLevel } = {}) {
  const requested = accessLevelId || accessLevel;
  if (!requested) return null;
  const level = await getVendorAccessLevel(vendorId, requested).catch(() => null);
  if (!level || !level.assignable) throw levelError("Select a valid access level.");
  return { accessLevelId: level.id, accessLevel: level.baseLevel, level };
}
