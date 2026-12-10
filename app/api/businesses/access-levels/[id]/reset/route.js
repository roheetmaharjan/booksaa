import { NextResponse } from "next/server";
import { resetVendorAccessLevel } from "@/lib/access-levels";
import { assertCanManageLevel, getTeamVendorFromRequest } from "@/lib/team-access";

/** Restores a built-in level's default permissions. */
export async function POST(request, { params }) {
  try {
    const { vendor, actor } = await getTeamVendorFromRequest(request, "manageAccessLevels", "modify");
    const accessLevel = await resetVendorAccessLevel(vendor.id, (await params).id, {
      authorize: (current, permissions) => assertCanManageLevel(actor, current, permissions),
    });
    return NextResponse.json({ accessLevel });
  } catch (error) {
    if (!error.status || error.status >= 500) console.error("Reset access level failed:", error);
    return NextResponse.json({ error: error.message || "Unable to reset access level." }, { status: error.status || 500 });
  }
}
