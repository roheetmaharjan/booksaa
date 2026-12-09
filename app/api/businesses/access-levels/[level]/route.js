import { NextResponse } from "next/server";
import { getSettingsVendorFromRequest } from "@/lib/settings-access";
import { getVendorAccessLevel, resetVendorAccessLevel, saveVendorAccessLevel } from "@/lib/access-levels";
import { getAccessLevel, resolvePermissions, validatePermissions } from "@/constants/access-levels";

function resolveLevel(raw) {
  const level = getAccessLevel(String(raw || "").toUpperCase());
  if (!level) return { response: NextResponse.json({ error: "Access level not found." }, { status: 404 }) };
  return { level };
}

function errorResponse(error, fallback) {
  console.error(fallback, error);
  return NextResponse.json({ error: error.message || fallback }, { status: error.status || 500 });
}

export async function GET(request, { params }) {
  try {
    const { level, response } = resolveLevel((await params).level);
    if (response) return response;
    const vendor = await getSettingsVendorFromRequest(request);
    return NextResponse.json({ accessLevel: await getVendorAccessLevel(vendor.id, level.key) });
  } catch (error) {
    return errorResponse(error, "Unable to load access level.");
  }
}

export async function PUT(request, { params }) {
  try {
    const { level, response } = resolveLevel((await params).level);
    if (response) return response;
    const vendor = await getSettingsVendorFromRequest(request);
    if (level.locked) {
      return NextResponse.json({ error: `${level.label} always has full access and cannot be changed.` }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const validation = validatePermissions(body?.permissions);
    if (validation.error) return NextResponse.json({ error: validation.error }, { status: 400 });

    // Merge over the current set so a partial update keeps the other permissions.
    const current = await getVendorAccessLevel(vendor.id, level.key);
    const permissions = resolvePermissions(level.key, { ...current.permissions, ...validation.permissions });
    const accessLevel = await saveVendorAccessLevel(vendor.id, level.key, permissions);
    return NextResponse.json({ accessLevel });
  } catch (error) {
    return errorResponse(error, "Unable to save access level.");
  }
}

/** Restores the default permissions for a level. */
export async function DELETE(request, { params }) {
  try {
    const { level, response } = resolveLevel((await params).level);
    if (response) return response;
    const vendor = await getSettingsVendorFromRequest(request);
    if (level.locked) {
      return NextResponse.json({ error: `${level.label} always has full access and cannot be changed.` }, { status: 400 });
    }
    return NextResponse.json({ accessLevel: await resetVendorAccessLevel(vendor.id, level.key) });
  } catch (error) {
    return errorResponse(error, "Unable to reset access level.");
  }
}
