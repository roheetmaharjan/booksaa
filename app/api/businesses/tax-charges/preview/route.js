import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSettingsVendorFromRequest } from "@/lib/settings-access";
import { getVendorSettings } from "@/lib/business-settings";
import { calculateBookingPricing, loadVendorPricingRules } from "@/lib/booking-pricing";

export async function POST(request) {
  try {
    const vendor = await getSettingsVendorFromRequest(request);
    const body = await request.json();
    const serviceId = typeof body.serviceId === "string" ? body.serviceId : "";
    const type = body.type;
    const channel = ["ONLINE", "IN_PERSON"].includes(body.channel) ? body.channel : "IN_PERSON";
    if (!serviceId || !["charge", "tax"].includes(type)) {
      return NextResponse.json({ error: "Choose a service and a pricing rule type." }, { status: 400 });
    }

    const service = await prisma.service.findFirst({
      where: { id: serviceId, vendorId: vendor.id },
      select: {
        id: true,
        name: true,
        price: true,
        pricingMode: true,
        chargeOverrides: { select: { chargeId: true } },
        taxOverrides: { select: { taxId: true } },
      },
    });
    if (!service) return NextResponse.json({ error: "Service not found for this business." }, { status: 404 });

    const [existingRules, settings] = await Promise.all([
      loadVendorPricingRules(prisma, vendor.id),
      getVendorSettings(vendor.id),
    ]);
    const selectedServiceIds = Array.isArray(body.draft?.serviceIds)
      ? body.draft.serviceIds.filter((id) => typeof id === "string")
      : [];
    if (selectedServiceIds.length) {
      const count = await prisma.service.count({ where: { vendorId: vendor.id, id: { in: selectedServiceIds } } });
      if (count !== new Set(selectedServiceIds).size) {
        return NextResponse.json({ error: "One or more preview services do not belong to this business." }, { status: 400 });
      }
    }

    const draft = body.draft || {};
    if (typeof draft.id === "string" && draft.id) {
      existingRules.charges = existingRules.charges.filter((rule) => !(type === "charge" && rule.id === draft.id));
      existingRules.taxes = existingRules.taxes.filter((rule) => !(type === "tax" && rule.id === draft.id));
    }
    if (type === "charge") {
      const value = Number(draft.value);
      if (!draft.name || !["PERCENTAGE", "FIXED"].includes(draft.calculationType)
        || !["ALL_SERVICES", "SELECTED_SERVICES"].includes(draft.applicationScope)
        || !["ONLINE", "IN_PERSON", "BOTH"].includes(draft.paymentChannel)
        || typeof draft.taxable !== "boolean"
        || !Number.isFinite(value) || value <= 0
        || (draft.calculationType === "PERCENTAGE" && value > 100)) {
        return NextResponse.json({ error: "Complete the charge fields with valid values to preview." }, { status: 400 });
      }
      if (draft.applicationScope === "SELECTED_SERVICES" && !selectedServiceIds.length) {
        return NextResponse.json({ error: "Select at least one service to preview this rule." }, { status: 400 });
      }
      existingRules.charges.push({
        id: "__preview_charge__",
        name: draft.name,
        calculationType: draft.calculationType,
        value: value.toFixed(4),
        applicationScope: draft.applicationScope,
        paymentChannel: draft.paymentChannel,
        taxable: draft.taxable,
        active: true,
        services: selectedServiceIds.map((id) => ({ serviceId: id })),
      });
    } else {
      const rate = Number(draft.rate);
      if (!draft.name || !["INCLUSIVE", "EXCLUSIVE"].includes(draft.calculationMethod)
        || !["ALL_SERVICES", "SELECTED_SERVICES"].includes(draft.applicationScope)
        || typeof draft.appliesToCharges !== "boolean"
        || !Number.isFinite(rate) || rate <= 0 || rate > 100) {
        return NextResponse.json({ error: "Complete the tax fields with valid values to preview." }, { status: 400 });
      }
      if (draft.applicationScope === "SELECTED_SERVICES" && !selectedServiceIds.length) {
        return NextResponse.json({ error: "Select at least one service to preview this rule." }, { status: 400 });
      }
      existingRules.taxes.push({
        id: "__preview_tax__",
        name: draft.name,
        rate: rate.toFixed(4),
        calculationMethod: draft.calculationMethod,
        applicationScope: draft.applicationScope,
        appliesToCharges: draft.appliesToCharges,
        active: true,
        services: selectedServiceIds.map((id) => ({ serviceId: id })),
      });
    }

    const result = calculateBookingPricing({
      services: [{ ...service, pricingMode: "GLOBAL" }],
      ...existingRules,
      currencyCode: settings.currencyCode,
      paymentChannel: channel,
    });
    return NextResponse.json({ success: true, pricing: result, previewService: { id: service.id, name: service.name } });
  } catch (error) {
    console.error("Pricing preview failed:", error);
    return NextResponse.json({ error: error.message || "Unable to calculate the pricing preview." }, { status: error.status || 500 });
  }
}
