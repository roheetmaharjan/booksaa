import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  FormServiceIntegrationError,
  getFormServiceWorkspaces,
  requestFormService,
} from "@/lib/form-service";

async function loadPartnerForms(session) {
  try {
    const response = await requestFormService("/api/v1/forms", { session });
    const result = await response.json();
    if (!response.ok) {
      return {
        forms: [],
        error: result.error || `Form Service returned ${response.status}.`,
      };
    }
    return {
      forms: Array.isArray(result.data) ? result.data : [],
      error: null,
    };
  } catch (error) {
    return {
      forms: [],
      error: error.message || "Unable to load partner workspace forms.",
    };
  }
}

async function loadVendorForms(vendor, session, workspace) {
  if (!workspace) {
    return {
      ...vendor,
      forms: [],
      error: "Form Service workspace has not been provisioned for this business.",
    };
  }
  try {
    const response = await requestFormService("/api/v1/forms", {
      session,
      headers: { "X-Company-Id": workspace.id },
    });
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
      forms: Array.isArray(result.data) ? result.data : result.forms || result.data?.forms || [],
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

    const [vendors, workspaces, partnerFormsResult] = await Promise.all([
      prisma.vendors.findMany({
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          slug: true,
          user: { select: { email: true } },
        },
      }),
      getFormServiceWorkspaces(),
      loadPartnerForms(session),
    ]);
    const workspacesByVendorId = new Map(
      workspaces.filter((workspace) => workspace.externalVendorId).map((workspace) => [workspace.externalVendorId, workspace]),
    );
    const businesses = [];
    for (let index = 0; index < vendors.length; index += 10) {
      const batch = vendors.slice(index, index + 10);
      businesses.push(...await Promise.all(batch.map((vendor) =>
        loadVendorForms(vendor, session, workspacesByVendorId.get(vendor.id) || null),
      )));
    }
    return Response.json({
      partnerForms: partnerFormsResult.forms,
      partnerFormsError: partnerFormsResult.error,
      businesses,
    });
  } catch (error) {
    if (!(error instanceof FormServiceIntegrationError)) console.error("Failed to load all business forms:", error);
    return Response.json(
      { error: error.message || "Unable to load business forms." },
      { status: error.status || 502 },
    );
  }
}
