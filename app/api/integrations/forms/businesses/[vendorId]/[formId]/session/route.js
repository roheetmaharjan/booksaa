import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  FormServiceIntegrationError,
  provisionFormServiceVendor,
  requestFormService,
} from "@/lib/form-service";

export async function POST(_request, { params }) {
  try {
    const session = await getCurrentSession();
    if (session?.role !== "VENDOR") {
      throw new FormServiceIntegrationError("Only the business owner can open this form.", session ? 403 : 401);
    }

    const { vendorId, formId } = await params;
    const vendor = await prisma.vendors.findUnique({
      where: { id: vendorId },
      include: { user: { select: { email: true } } },
    });
    if (!vendor || vendor.userId !== session.id) {
      throw new FormServiceIntegrationError("You cannot access forms for another business.", 403);
    }

    const [activeAddOn, freeForms] = await Promise.all([
      prisma.vendorAddOn.findFirst({
        where: { vendorId, status: "ACTIVE", addOn: { key: "forms", featureAvailable: true } },
      }),
      prisma.addOn.findFirst({ where: { key: "forms", isFree: true, featureAvailable: true } }),
    ]);
    if (!activeAddOn && !freeForms) {
      throw new FormServiceIntegrationError("The Forms add-on is not active for this business.", 403);
    }

    const workspace = await provisionFormServiceVendor(vendor, true);
    const formsResponse = await requestFormService("/api/v1/forms", {
      session,
      headers: { "X-Company-Id": workspace.id },
    });
    const formsResult = await formsResponse.json();
    if (!formsResponse.ok) {
      throw new FormServiceIntegrationError(formsResult.error || "Unable to verify this form.", formsResponse.status);
    }
    const forms = Array.isArray(formsResult.data)
      ? formsResult.data
      : formsResult.forms || formsResult.data?.forms || [];
    const form = forms.find((item) => String(item.id || item._id) === formId);
    if (!form) throw new FormServiceIntegrationError("This form does not belong to the business.", 404);

    return await requestFormService("/api/v1/sessions", {
      session,
      method: "POST",
      headers: { "X-Company-Id": workspace.id },
      body: { kind: "builder", formId },
    });
  } catch (error) {
    if (!(error instanceof FormServiceIntegrationError)) {
      console.error("Failed to create a Form Service form session:", error);
    }
    return Response.json(
      { error: error.message || "Unable to open form builder." },
      { status: error.status || 502 },
    );
  }
}
