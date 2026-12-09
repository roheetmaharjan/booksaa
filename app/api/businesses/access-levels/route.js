import { NextResponse } from "next/server";
import { getSettingsVendorFromRequest } from "@/lib/settings-access";
import { getVendorAccessLevels } from "@/lib/access-levels";

export async function GET(request) {
  try {
    const vendor = await getSettingsVendorFromRequest(request);
    const accessLevels = await getVendorAccessLevels(vendor.id);
    return NextResponse.json({ accessLevels });
  } catch (error) {
    console.error("GET access levels failed:", error);
    return NextResponse.json({ error: error.message || "Unable to load access levels." }, { status: error.status || 500 });
  }
}
