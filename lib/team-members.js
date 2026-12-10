import { prisma } from "@/lib/prisma";
import { getLoginState } from "@/lib/professional-session";

function memberError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * Checks service ids belong to the business and the professional's location (each service has
 * one location). Returns the de-duplicated ids. `undefined` means "not sent".
 */
export async function validateServiceIds(vendorId, locationId, serviceIds) {
  if (serviceIds === undefined) return undefined;
  if (!Array.isArray(serviceIds)) throw memberError("Services must be a list.");
  const ids = [...new Set(serviceIds.map(String).filter(Boolean))];
  if (!ids.length) return [];
  const found = await prisma.service.findMany({ where: { id: { in: ids }, vendorId }, select: { id: true, name: true, locationId: true } });
  if (found.length !== ids.length) throw memberError("One or more services weren't found for this business.");
  const elsewhere = found.filter((service) => locationId && service.locationId !== locationId);
  if (elsewhere.length) {
    throw memberError(`${elsewhere.map((service) => service.name).join(", ")} ${elsewhere.length === 1 ? "is" : "are"} offered at a different location.`);
  }
  return ids;
}

export const TEAM_MEMBER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  status: true,
  vendorId: true,
  locationId: true,
  accessLevel: true,
  accessLevelId: true,
  createdAt: true,
  role: { select: { id: true, name: true } },
  location: { select: { id: true, name: true, address: true } },
  accessLevelRef: { select: { id: true, name: true, level: true } },
  services: { select: { id: true, name: true } },
  user: { select: { status: true, inviteAcceptedAt: true } },
  _count: { select: { workingHours: true } },
};

/** A professional as the team screens show it. */
export function serializeTeamMember(row) {
  const { user, _count, ...rest } = row;
  return {
    ...rest,
    loginState: getLoginState(user),
    serviceIds: row.services.map((service) => service.id),
    hasOwnWorkingHours: (_count?.workingHours ?? 0) > 0,
  };
}

export async function getTeamMember(id) {
  const row = await prisma.professional.findUnique({ where: { id }, select: TEAM_MEMBER_SELECT });
  return row ? serializeTeamMember(row) : null;
}
