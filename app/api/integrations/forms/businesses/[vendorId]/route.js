import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { FormServiceIntegrationError, provisionFormServiceVendor, requestFormService } from "@/lib/form-service";

export async function GET(_request, { params }) {
  try {
    const session = await getCurrentSession();
    if (!session) throw new FormServiceIntegrationError("Unauthorized.", 401);
    const { vendorId } = await params;
    const vendor = await prisma.vendors.findUnique({ where: { id: vendorId }, include: { user: { select: { email: true } } } });
    if (!vendor) throw new FormServiceIntegrationError("Business not found.", 404);
    if (session.role !== "ADMIN" && (session.role !== "VENDOR" || vendor.userId !== session.id)) {
      throw new FormServiceIntegrationError("You cannot access forms for another business.", 403);
    }

    if (session.role !== "ADMIN") {
      const [activeAddOn, freeForms] = await Promise.all([
        prisma.vendorAddOn.findFirst({
          where: { vendorId, status: "ACTIVE", addOn: { key: "forms", featureAvailable: true } },
        }),
        prisma.addOn.findFirst({ where: { key: "forms", isFree: true, featureAvailable: true } }),
      ]);
      if (!activeAddOn && !freeForms) throw new FormServiceIntegrationError("The Forms add-on is not active for this business.", 403);
    }
    if (session.role === "VENDOR") await provisionFormServiceVendor(vendor, true);

    const tenantId = process.env.FORM_SERVICE_TENANT_ID;
    if (!tenantId) throw new FormServiceIntegrationError("FORM_SERVICE_TENANT_ID is not configured.", 503);
    const basePath = (process.env.FORM_SERVICE_VENDOR_FORMS_PATH || "/api/v1/vendors").replace(/\/+$/, "");
    const path = `${basePath}/${encodeURIComponent(vendorId)}/forms?whiteLabelId=${encodeURIComponent(tenantId)}`;
    return await requestFormService(path, { session });
  } catch (error) {
    if (!(error instanceof FormServiceIntegrationError)) console.error("Failed to load business forms:", error);
    return Response.json(
      { error: error.message || "Unable to load forms." },
      { status: error.status || 502 },
    );
  }
}
