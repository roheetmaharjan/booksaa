import { NextResponse } from "next/server";
import { createVendorAccessLevel, getVendorAccessLevels } from "@/lib/access-levels";
import { assertCanGrantPermissions, getTeamVendorFromRequest } from "@/lib/team-access";

function errorResponse(error, fallback) {
  if (!error.status || error.status >= 500) console.error(fallback, error);
  return NextResponse.json({ error: error.message || fallback }, { status: error.status || 500 });
}

/** Listing is needed both to manage levels and to pick one for a professional. */
export async function GET(request) {
  try {
    const { vendor } = await getTeamVendorFromRequest(request, ["manageAccessLevels", "manageProfessionals"], "view");
    return NextResponse.json({ accessLevels: await getVendorAccessLevels(vendor.id) });
  } catch (error) {
    return errorResponse(error, "Unable to load access levels.");
  }
}

/** Creates a custom level: { name, description?, baseLevel, permissions? }. */
export async function POST(request) {
  try {
    const { vendor, actor } = await getTeamVendorFromRequest(request, "manageAccessLevels", "modify");
    const body = await request.json().catch(() => null);
    const accessLevel = await createVendorAccessLevel(vendor.id, body || {}, {
      authorize: (_current, permissions) => assertCanGrantPermissions(actor, permissions),
    });
    return NextResponse.json({ accessLevel }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Unable to create access level.");
  }
}
