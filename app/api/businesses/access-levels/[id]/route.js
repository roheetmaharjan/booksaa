import { NextResponse } from "next/server";
import { deleteVendorAccessLevel, getVendorAccessLevel, updateVendorAccessLevel } from "@/lib/access-levels";
import { assertCanAssignLevel, assertCanManageLevel, getTeamVendorFromRequest } from "@/lib/team-access";

function errorResponse(error, fallback) {
  if (!error.status || error.status >= 500) console.error(fallback, error);
  return NextResponse.json({ error: error.message || fallback }, { status: error.status || 500 });
}

export async function GET(request, { params }) {
  try {
    const { vendor } = await getTeamVendorFromRequest(request, ["manageAccessLevels", "manageProfessionals"], "view");
    return NextResponse.json({ accessLevel: await getVendorAccessLevel(vendor.id, (await params).id) });
  } catch (error) {
    return errorResponse(error, "Unable to load access level.");
  }
}

/** { permissions?, name?, description? }. Name and description only for custom levels. */
export async function PUT(request, { params }) {
  try {
    const { vendor, actor } = await getTeamVendorFromRequest(request, "manageAccessLevels", "modify");
    const body = await request.json().catch(() => null);
    const accessLevel = await updateVendorAccessLevel(vendor.id, (await params).id, body || {}, {
      authorize: (current, permissions) => assertCanManageLevel(actor, current, permissions),
    });
    return NextResponse.json({ accessLevel });
  } catch (error) {
    return errorResponse(error, "Unable to save access level.");
  }
}

/** Deletes a custom level. Body { reassignToId } is required when professionals use it. */
export async function DELETE(request, { params }) {
  try {
    const { vendor, actor } = await getTeamVendorFromRequest(request, "manageAccessLevels", "modify");
    const body = await request.json().catch(() => null);
    const result = await deleteVendorAccessLevel(vendor.id, (await params).id, body?.reassignToId, {
      authorize: (current) => assertCanManageLevel(actor, current),
      authorizeTarget: (target) => assertCanAssignLevel(actor, target),
    });
    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error, "Unable to delete access level.");
  }
}
