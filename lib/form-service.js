import { getCurrentSession } from "@/lib/auth";

export class FormServiceIntegrationError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

export async function requireFormServiceAdmin() {
  const session = await getCurrentSession();
  if (!session) throw new FormServiceIntegrationError("Unauthorized.", 401);
  if (session.role !== "ADMIN") {
    throw new FormServiceIntegrationError("Only Booksaa administrators can manage forms.", 403);
  }
  return session;
}

export async function requestFormService(path, { session, method = "GET", body, headers: extraHeaders = {} } = {}) {
  const baseUrl = process.env.FORM_SERVICE_URL;
  const clientId = process.env.FORM_SERVICE_PARTNER_CLIENT_ID;
  const clientSecret = process.env.FORM_SERVICE_PARTNER_CLIENT_SECRET;
  if (!baseUrl || !clientId || !clientSecret) {
    throw new FormServiceIntegrationError(
      "Form Service is not configured. Set FORM_SERVICE_URL and the partner Client ID/Secret on the Booksaa server.",
      503,
    );
  }

  let endpoint;
  try {
    endpoint = new URL(path, `${baseUrl.replace(/\/+$/, "")}/`);
  } catch {
    throw new FormServiceIntegrationError("FORM_SERVICE_URL must be a valid URL.", 503);
  }
  if (!["http:", "https:"].includes(endpoint.protocol)) {
    throw new FormServiceIntegrationError("FORM_SERVICE_URL must use HTTP or HTTPS.", 503);
  }

  const headers = {
    Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    ...extraHeaders,
  };
  if (session?.id) headers["X-User-Id"] = session.id;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(endpoint, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new FormServiceIntegrationError(
      `Form Service returned a non-JSON response (${response.status}, ${response.headers.get("content-type") || "unknown content type"}) for ${method} ${endpoint.pathname}.`,
      502,
    );
  }
  return Response.json(data, { status: response.status });
}

function workspaceSlug(vendorId) {
  const suffix = String(vendorId).toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return `vendor-${suffix}`.slice(0, 63).replace(/-+$/g, "");
}

async function updateWorkspaceStatus(workspaceId, active) {
  const response = await requestFormService(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}`, {
    method: "PATCH",
    body: {
      status: active ? "ACTIVE" : "SUSPENDED",
      statusReason: active ? "Booksaa Forms add-on active." : "Booksaa Forms add-on inactive.",
    },
  });
  const result = await response.json();
  if (!response.ok) {
    throw new FormServiceIntegrationError(result.error || "Form Service workspace status update failed.", response.status);
  }
  return result.data;
}

export async function getFormServiceWorkspaces() {
  const response = await requestFormService("/api/v1/workspaces");
  const result = await response.json();
  if (!response.ok) {
    throw new FormServiceIntegrationError(result.error || "Unable to list Form Service workspaces.", response.status);
  }
  if (!Array.isArray(result.data)) {
    throw new FormServiceIntegrationError("Form Service returned an invalid workspace list.", 502);
  }
  return result.data;
}

export async function findFormServiceWorkspace(vendorId) {
  const workspaces = await getFormServiceWorkspaces();
  return workspaces.find((workspace) => workspace.externalVendorId === vendorId) || null;
}

export async function provisionFormServiceVendor(vendor, active = true) {
  if (!vendor?.id || !vendor.name || !vendor.user?.email) {
    throw new FormServiceIntegrationError("Business ID, name, and owner email are required to provision a Form Service workspace.", 400);
  }

  const response = await requestFormService("/api/v1/workspaces", {
    method: "POST",
    body: {
      name: vendor.name,
      slug: workspaceSlug(vendor.id),
      contactPerson: vendor.name,
      contactEmail: vendor.user.email,
      status: active ? "ACTIVE" : "SUSPENDED",
      externalVendorId: vendor.id,
      phone: vendor.phone || null,
      description: vendor.description || null,
    },
  });
  const result = await response.json();
  if (!response.ok) {
    throw new FormServiceIntegrationError(result.error || "Form Service vendor provisioning failed.", response.status);
  }
  const workspace = result.data;
  if (!workspace?.id) {
    throw new FormServiceIntegrationError("Form Service did not return a workspace ID.", 502);
  }
  if (workspace.status !== (active ? "ACTIVE" : "SUSPENDED")) {
    return { ...workspace, ...(await updateWorkspaceStatus(workspace.id, active)) };
  }
  return workspace;
}

export async function setFormServiceVendorAccess(vendorId, active) {
  const workspace = await findFormServiceWorkspace(vendorId);
  if (!workspace) return null;
  return updateWorkspaceStatus(workspace.id, active);
}
