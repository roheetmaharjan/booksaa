import { prisma } from "@/lib/prisma";
import { ACCESS_LEVELS, resolvePermissions } from "@/constants/access-levels";

/** Every access level for a business, with stored permissions merged over the defaults. */
export async function getVendorAccessLevels(vendorId) {
  const rows = await prisma.vendorAccessLevel.findMany({ where: { vendorId } });
  const byLevel = Object.fromEntries(rows.map((row) => [row.level, row]));
  return ACCESS_LEVELS.map((level) => ({
    ...level,
    permissions: resolvePermissions(level.key, byLevel[level.key]?.permissions),
    customized: Boolean(byLevel[level.key]),
    updatedAt: byLevel[level.key]?.updatedAt || null,
  }));
}

export async function getVendorAccessLevel(vendorId, levelKey) {
  const levels = await getVendorAccessLevels(vendorId);
  return levels.find((level) => level.key === levelKey) || null;
}

export async function saveVendorAccessLevel(vendorId, levelKey, permissions) {
  await prisma.vendorAccessLevel.upsert({
    where: { vendorId_level: { vendorId, level: levelKey } },
    create: { vendorId, level: levelKey, permissions },
    update: { permissions },
  });
  return getVendorAccessLevel(vendorId, levelKey);
}

export async function resetVendorAccessLevel(vendorId, levelKey) {
  await prisma.vendorAccessLevel.deleteMany({ where: { vendorId, level: levelKey } });
  return getVendorAccessLevel(vendorId, levelKey);
}
