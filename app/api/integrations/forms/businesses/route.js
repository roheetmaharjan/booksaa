import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { FormServiceIntegrationError, requestFormService } from "@/lib/form-service";

async function loadVendorForms(vendor, session, tenantId, basePath) {
  const path = `${basePath}/${encodeURIComponent(vendor.id)}/forms?whiteLabelId=${encodeURIComponent(tenantId)}`;
  try {
    const response = await requestFormService(path, { session });
    const result = await response.json();
    if (!response.ok) {
      return {
        ...vendor,
        forms: [],
        error: result.error || `Form Service returned ${response.status}.`,
      };
    }
    return {
      ...vendor,
      forms: result.forms || result.data?.forms || [],
      error: null,
    };
  } catch (error) {
    return {
      ...vendor,
      forms: [],
      error: error.message || "Unable to load forms for this business.",
    };
  }
}

export async function GET() {
  try {
    const session = await getCurrentSession();
    if (session?.role !== "ADMIN") {
      throw new FormServiceIntegrationError("Only Booksaa administrators can view all business forms.", session ? 403 : 401);
    }
    const tenantId = process.env.FORM_SERVICE_TENANT_ID;
    if (!tenantId) throw new FormServiceIntegrationError("FORM_SERVICE_TENANT_ID is not configured.", 503);

    const vendors = await prisma.vendors.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        user: { select: { email: true } },
      },
    });
    const basePath = (process.env.FORM_SERVICE_VENDOR_FORMS_PATH || "/api/v1/vendors").replace(/\/+$/, "");
    const businesses = [];
    for (let index = 0; index < vendors.length; index += 10) {
      const batch = vendors.slice(index, index + 10);
      businesses.push(...await Promise.all(batch.map((vendor) => loadVendorForms(vendor, session, tenantId, basePath))));
    }
    return Response.json({ businesses });
  } catch (error) {
    if (!(error instanceof FormServiceIntegrationError)) console.error("Failed to load all business forms:", error);
    return Response.json(
      { error: error.message || "Unable to load business forms." },
      { status: error.status || 502 },
    );
  }
}
