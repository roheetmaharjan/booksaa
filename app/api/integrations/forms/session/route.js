import { FormServiceIntegrationError, provisionFormServiceVendor, requestFormService, requireFormServiceAdmin } from "@/lib/form-service";
import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function POST() {
  try {
    const session = await getCurrentSession();
    if (!session) throw new FormServiceIntegrationError("Unauthorized.", 401);
    if (session.role === "ADMIN") {
      await requireFormServiceAdmin();
      return await requestFormService("/api/v1/sessions", {
        session,
        method: "POST",
        body: { kind: "builder" },
      });
    }
    if (session.role !== "VENDOR") throw new FormServiceIntegrationError("Forbidden.", 403);

    const vendor = await prisma.vendors.findUnique({
      where: { userId: session.id },
      include: { user: { select: { email: true } } },
    });
    if (!vendor) throw new FormServiceIntegrationError("Business not found.", 404);
    const [activeAddOn, freeForms] = await Promise.all([
      prisma.vendorAddOn.findFirst({
        where: { vendorId: vendor.id, status: "ACTIVE", addOn: { key: "forms", featureAvailable: true } },
      }),
      prisma.addOn.findFirst({ where: { key: "forms", isFree: true, featureAvailable: true } }),
    ]);
    if (!activeAddOn && !freeForms) throw new FormServiceIntegrationError("The Forms add-on is not active for this business.", 403);
    const workspace = await provisionFormServiceVendor(vendor, true);
    return await requestFormService("/api/v1/sessions", {
      session,
      method: "POST",
      headers: { "X-Company-Id": workspace.id },
      body: { kind: "builder" },
    });
  } catch (error) {
    if (!(error instanceof FormServiceIntegrationError)) {
      console.error("Failed to create a Form Service builder session:", error);
    }
    return Response.json(
      { error: error.message || "Unable to connect to Form Service." },
      { status: error.status || 502 },
    );
  }
}
