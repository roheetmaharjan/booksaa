import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getVendorSettings } from "@/lib/business-settings";
import { validateServicePaymentConfiguration } from "@/lib/booking-deposit";
import { assertBusinessAccess } from "@/lib/settings-access";

export async function POST(req) {
  try {
    const {
      name,
      price,
      duration,
      description,
      color,
      vendorId,
      locationId,
      prepaymentType: requestedPrepaymentType,
      depositType: requestedDepositType,
      depositValue: requestedDepositValue,
      allowPayAtBusiness: requestedAllowPayAtBusiness,
      pricingMode: requestedPricingMode = "GLOBAL",
      chargeIds = [],
      taxIds = [],
    } = await req.json();

    // Validate required fields
    if (!vendorId || !locationId) {
      return NextResponse.json(
        { error: "Vendor ID and Location Id are required" },
        { status: 400 }
      );
    }

    if (!name?.trim() || isNaN(Number(price)) || isNaN(Number(duration))) {
      return NextResponse.json(
        { error: "Invalid input: name, price, and duration are required" },
        { status: 400 }
      );
    }

    // Check vendor exists and the signed-in user can manage it
    try {
      await assertBusinessAccess(vendorId);
    } catch (error) {
      return NextResponse.json({ error: error.message }, { status: error.status || 403 });
    }

    const locationExists = await prisma.location.findFirst({
      where: { id: locationId, vendorId },
    });

    if (!locationExists) {
      return NextResponse.json(
        { error: "Location not found for this business" },
        { status: 404 }
      );
    }

    // Check if service name already exists for this vendor
    const exists = await prisma.service.findUnique({
      where: {
        name_vendorId_locationId: {
          name: name.trim(),
          vendorId,
          locationId
        },
      },
    });

    if (exists) {
      return NextResponse.json(
        { error: "Service name is already taken" },
        { status: 409 }
      );
    }

    const vendorSettings = await getVendorSettings(vendorId);
    if (!["GLOBAL", "CUSTOM", "NONE"].includes(requestedPricingMode)) {
      return NextResponse.json({ error: "Select a valid service pricing mode." }, { status: 400 });
    }
    if (requestedPricingMode === "NONE" && !vendorSettings.allowServicePricingOptOut) {
      return NextResponse.json({ error: "This business does not allow services to opt out of charges and taxes." }, { status: 400 });
    }
    if (requestedPricingMode === "CUSTOM") {
      if (!Array.isArray(chargeIds) || !Array.isArray(taxIds) || (!chargeIds.length && !taxIds.length)) {
        return NextResponse.json({ error: "Choose at least one custom charge or tax." }, { status: 400 });
      }
      const [charges, taxes] = await Promise.all([
        prisma.vendorServiceCharge.findMany({ where: { id: { in: chargeIds }, vendorId }, select: { id: true } }),
        prisma.vendorTax.findMany({ where: { id: { in: taxIds }, vendorId }, select: { id: true } }),
      ]);
      if (chargeIds.length !== new Set(chargeIds).size || taxIds.length !== new Set(taxIds).size
        || charges.length !== chargeIds.length || taxes.length !== taxIds.length) {
        return NextResponse.json({ error: "One or more selected pricing rules do not belong to this business." }, { status: 400 });
      }
    }
    const prepaymentType = requestedPrepaymentType ?? vendorSettings.defaultPrepaymentType;
    const depositType = prepaymentType === "deposit"
      ? requestedDepositType || "percentage"
      : requestedDepositType;
    const depositValue = prepaymentType === "deposit"
      ? requestedDepositValue === undefined || requestedDepositValue === null || requestedDepositValue === ""
        ? depositType === "percentage" || depositType === "percent"
          ? vendorSettings.defaultDepositPercentage
          : requestedDepositValue
        : requestedDepositValue
      : requestedDepositValue;
    const paymentConfiguration = validateServicePaymentConfiguration({
      price,
      prepaymentType,
      depositType,
      depositValue,
      allowPayAtBusiness: requestedAllowPayAtBusiness ?? vendorSettings.defaultAllowPayAtBusiness,
    });

    const service = await prisma.service.create({
      data: {
        name,
        description,
        color: color || "#2563eb",
        price: parseFloat(price),
        duration: parseFloat(duration),
        vendorId,
        locationId,
        pricingMode: requestedPricingMode,
        ...(requestedPricingMode === "CUSTOM" ? {
          chargeOverrides: { create: chargeIds.map((chargeId) => ({ chargeId })) },
          taxOverrides: { create: taxIds.map((taxId) => ({ taxId })) },
        } : {}),
        ...paymentConfiguration,
      },
    });

    return NextResponse.json(service, { status: 201 });
  } catch (err) {
    console.error("Service create error:", err);
    return NextResponse.json({ error: err.message || "Server error" }, { status: err.status || 500 });
  }
}
