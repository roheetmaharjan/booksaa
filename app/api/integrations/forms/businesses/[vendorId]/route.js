import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  findFormServiceWorkspace,
  FormServiceIntegrationError,
  provisionFormServiceVendor,
  requestFormService,
} from "@/lib/form-service";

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
    const workspace = session.role === "VENDOR"
      ? await provisionFormServiceVendor(vendor, true)
      : await findFormServiceWorkspace(vendorId);
    if (!workspace) return Response.json({ data: [] });
    return await requestFormService("/api/v1/forms", {
      session,
      headers: { "X-Company-Id": workspace.id },
    });
  } catch (error) {
    if (!(error instanceof FormServiceIntegrationError)) console.error("Failed to load business forms:", error);
    return Response.json(
      { error: error.message || "Unable to load forms." },
      { status: error.status || 502 },
    );
  }
}

export async function POST(request, { params }) {
  try {
    const session = await getCurrentSession();
    if (!session) throw new FormServiceIntegrationError("Unauthorized.", 401);
    const { vendorId } = await params;
    const vendor = await prisma.vendors.findUnique({
      where: { id: vendorId },
      include: { user: { select: { email: true } } },
    });
    if (!vendor) throw new FormServiceIntegrationError("Business not found.", 404);
    if (session.role !== "ADMIN" && (session.role !== "VENDOR" || vendor.userId !== session.id)) {
      throw new FormServiceIntegrationError("You cannot create forms for another business.", 403);
    }

    if (session.role !== "ADMIN") {
      const [activeAddOn, freeForms] = await Promise.all([
        prisma.vendorAddOn.findFirst({
          where: { vendorId, status: "ACTIVE", addOn: { key: "forms", featureAvailable: true } },
        }),
        prisma.addOn.findFirst({ where: { key: "forms", isFree: true, featureAvailable: true } }),
      ]);
      if (!activeAddOn && !freeForms) {
        throw new FormServiceIntegrationError("The Forms add-on is not active for this business.", 403);
      }
    }

    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (!name) throw new FormServiceIntegrationError("Enter a form name.", 400);
    if (name.length > 200) throw new FormServiceIntegrationError("Form name must be 200 characters or fewer.", 400);
    if (description.length > 2000) throw new FormServiceIntegrationError("Description must be 2000 characters or fewer.", 400);

    const workspace = session.role === "VENDOR"
      ? await provisionFormServiceVendor(vendor, true)
      : await findFormServiceWorkspace(vendorId);
    if (!workspace) throw new FormServiceIntegrationError("Form Service workspace has not been provisioned for this business.", 409);

    return await requestFormService("/api/v1/forms", {
      session,
      method: "POST",
      headers: { "X-Company-Id": workspace.id },
      body: { name, description },
    });
  } catch (error) {
    if (!(error instanceof FormServiceIntegrationError)) {
      console.error("Failed to create business form:", error);
    }
    return Response.json(
      { error: error.message || "Unable to create form." },
      { status: error.status || 502 },
    );
  }
}
