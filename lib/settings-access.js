import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function accessError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * Resolves the business a settings request is allowed to act on.
 * Vendors can only reach their own business; admins must name one with ?slug=.
 */
export async function getSettingsVendorFromRequest(request) {
  const session = await getCurrentSession();
  if (!session) throw accessError("Unauthorized", 401);

  const searchParams = new URL(request.url).searchParams;
  const slug = searchParams.get("slug");
  const vendorId = searchParams.get("vendorId");
  if (session.role === "VENDOR") {
    const vendor = await prisma.vendors.findUnique({
      where: { userId: session.id },
      select: { id: true, slug: true },
    });
    if (!vendor) throw accessError("Business not found for this account.", 404);
    if (slug && vendor.slug !== slug) throw accessError("You do not have access to this business.", 403);
    if (vendorId && vendor.id !== vendorId) throw accessError("You do not have access to this business.", 403);
    return vendor;
  }

  if (session.role === "ADMIN" && (slug || vendorId)) {
    const vendor = await prisma.vendors.findFirst({
      where: vendorId ? { id: vendorId } : { slug },
      select: { id: true, slug: true },
    });
    if (vendor) return vendor;
  }

  throw accessError("You do not have permission to access business settings.", 403);
}

/**
 * Ensures the signed-in user may manage the given business: its owner (VENDOR) or an ADMIN.
 * Returns { session, vendor } or throws an error carrying an HTTP status.
 */
export async function assertBusinessAccess(vendorId) {
  const session = await getCurrentSession();
  if (!session) throw accessError("Unauthorized", 401);
  if (!vendorId) throw accessError("Business id is required.", 400);

  const vendor = await prisma.vendors.findUnique({
    where: { id: vendorId },
    select: { id: true, userId: true, slug: true },
  });
  if (!vendor) throw accessError("Business not found.", 404);

  const isAdmin = session.role === "ADMIN";
  const isOwner = session.role === "VENDOR" && vendor.userId === session.id;
  if (!isAdmin && !isOwner) throw accessError("You do not have access to this business.", 403);

  return { session, vendor };
}
