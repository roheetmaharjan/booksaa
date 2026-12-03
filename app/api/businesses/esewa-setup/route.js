import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSettingsVendorFromRequest } from "@/lib/settings-access";
import { getVendorSettings } from "@/lib/business-settings";

export async function GET(request) {
  try {
    const vendor = await getSettingsVendorFromRequest(request);
    const [settings, credentials] = await Promise.all([
      getVendorSettings(vendor.id),
      prisma.vendors.findUnique({
        where: { id: vendor.id },
        select: { esewaProductCode: true, esewaSecretKey: true },
      }),
    ]);

    return NextResponse.json({
      countryCode: settings.countryCode,
      productCode: credentials?.esewaProductCode || "",
      hasSecretKey: Boolean(credentials?.esewaSecretKey),
    });
  } catch (error) {
    console.error("GET eSewa credentials error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to retrieve eSewa credentials." },
      { status: error.status || 500 },
    );
  }
}

export async function POST(request) {
  try {
    const vendor = await getSettingsVendorFromRequest(request);
    const settings = await getVendorSettings(vendor.id);
    if (settings.countryCode !== "NP") {
      return NextResponse.json({ error: "eSewa is available only for businesses in Nepal." }, { status: 403 });
    }

    const body = await request.json();
    const productCode = typeof body.productCode === "string" ? body.productCode.trim() : "";
    let secretKey = typeof body.secretKey === "string" ? body.secretKey.trim() : "";
    if (!/^[A-Za-z0-9_-]+$/.test(productCode)) {
      return NextResponse.json({ error: "Enter a valid eSewa product code." }, { status: 400 });
    }
    if (!secretKey) {
      const saved = await prisma.vendors.findUnique({
        where: { id: vendor.id },
        select: { esewaSecretKey: true },
      });
      secretKey = saved?.esewaSecretKey || "";
    }
    if (!secretKey) {
      return NextResponse.json({ error: "An eSewa sandbox signing secret is required." }, { status: 400 });
    }

    await prisma.vendors.update({
      where: { id: vendor.id },
      data: { esewaProductCode: productCode, esewaSecretKey: secretKey },
    });

    return NextResponse.json({ success: true, message: "eSewa sandbox credentials saved." });
  } catch (error) {
    console.error("POST eSewa credentials error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to save eSewa credentials." },
      { status: error.status || 500 },
    );
  }
}
