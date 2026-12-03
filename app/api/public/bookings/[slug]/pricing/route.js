import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calculateBookingPricing, loadVendorPricingRules } from "@/lib/booking-pricing";
import { DEFAULT_VENDOR_SETTINGS } from "@/lib/business-settings";
import { getEffectivePaymentRequirement, getRequiredDeposit } from "@/lib/public-booking";
import { roundCurrencyAmount } from "@/lib/booking-deposit";

export async function GET(request, { params }) {
  try {
    const { slug } = await params;
    const { searchParams } = new URL(request.url);
    const serviceId = searchParams.get("serviceId");
    const locationId = searchParams.get("locationId");
    const paymentChannel = searchParams.get("channel") || "ONLINE";
    if (!serviceId || !locationId || !["ONLINE", "IN_PERSON"].includes(paymentChannel)) {
      return NextResponse.json({ success: false, message: "Choose a service, location, and payment channel." }, { status: 400 });
    }

    const vendor = await prisma.vendors.findFirst({
      where: { slug },
      select: {
        id: true,
        settings: {
          select: {
            currencyCode: true,
            depositsEnabled: true,
            defaultDepositPercentage: true,
            defaultPrepaymentType: true,
            defaultAllowPayAtBusiness: true,
          },
        },
      },
    });
    if (!vendor) return NextResponse.json({ success: false, message: "Business not found." }, { status: 404 });

    const service = await prisma.service.findFirst({
      where: { id: serviceId, vendorId: vendor.id, locationId },
      include: { chargeOverrides: true, taxOverrides: true },
    });
    if (!service) return NextResponse.json({ success: false, message: "The selected service is unavailable." }, { status: 404 });

    const rules = await loadVendorPricingRules(prisma, vendor.id);
    const pricing = calculateBookingPricing({
      services: [service],
      ...rules,
      currencyCode: vendor.settings?.currencyCode || "USD",
      paymentChannel,
    });
    const line = pricing.services[0];
    const settings = { ...DEFAULT_VENDOR_SETTINGS, ...vendor.settings };
    const paymentAmount = roundCurrencyAmount(line.totalAmount, pricing.currencyCode);
    const paymentRequirement = getEffectivePaymentRequirement({ ...service, price: paymentAmount }, settings);
    const depositAmount = getRequiredDeposit({ ...service, price: paymentAmount }, settings);
    return NextResponse.json({
      success: true,
      pricing,
      paymentRequirement,
      depositAmount,
      remainingBalance: Math.max(0, paymentAmount - depositAmount),
    });
  } catch (error) {
    console.error("Public booking pricing preview failed:", error);
    return NextResponse.json({ success: false, message: error.message || "Unable to calculate this booking price." }, { status: error.status || 500 });
  }
}
