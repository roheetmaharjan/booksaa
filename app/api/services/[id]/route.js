import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateServicePaymentConfiguration } from "@/lib/booking-deposit";
import { getVendorSettings } from "@/lib/business-settings";
import { assertBusinessAccess } from "@/lib/settings-access";

async function loadOwnedService(id) {
  const service = await prisma.service.findUnique({
    where: { id },
    include: { chargeOverrides: true, taxOverrides: true },
  });
  if (!service) {
    const error = new Error("Service not found");
    error.status = 404;
    throw error;
  }
  await assertBusinessAccess(service.vendorId);
  return service;
}

export async function DELETE(req, { params }) {
  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: "Service ID missing" }, { status: 400 });
  }

  try {
    await loadOwnedService(id);

    const bookingCount = await prisma.bookings.count({ where: { serviceId: id } });
    if (bookingCount > 0) {
      return NextResponse.json(
        { error: `This service has ${bookingCount} booking${bookingCount === 1 ? "" : "s"} and can't be deleted.` },
        { status: 409 }
      );
    }

    const deletedService = await prisma.service.delete({
      where: { id },
    });

    return NextResponse.json(deletedService, { status: 200 });
  } catch (error) {
    console.error("Service delete failed:", error);
    return NextResponse.json(
      { error: error.status ? error.message : "Failed to delete service" },
      { status: error.status || 500 }
    );
  }
}

export async function PATCH(req, { params }) {
  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: "Service ID missing" }, { status: 400 });
  }

  try {
    const {
      name,
      description,
      price,
      duration,
      color,
      locationId,
      prepaymentType: requestedPrepaymentType,
      depositType: requestedDepositType,
      depositValue: requestedDepositValue,
      allowPayAtBusiness: requestedAllowPayAtBusiness,
      pricingMode: requestedPricingMode,
      chargeIds,
      taxIds,
    } = await req.json();
    
    const numericPrice = Number(price);
    const numericDuration = Number(duration);
    if (!name?.trim() || price === "" || price === null || price === undefined || !Number.isFinite(numericPrice) || numericPrice < 0 || !Number.isFinite(numericDuration) || numericDuration <= 0) {
      return NextResponse.json({ error: "Name, a valid price, and a duration are required." }, { status: 400 });
    }

    const existingService = await loadOwnedService(id);
    const vendorSettings = await getVendorSettings(existingService.vendorId);
    const pricingMode = requestedPricingMode ?? existingService.pricingMode;
    if (!["GLOBAL", "CUSTOM", "NONE"].includes(pricingMode)) {
      return NextResponse.json({ error: "Select a valid service pricing mode." }, { status: 400 });
    }
    if (pricingMode === "NONE" && !vendorSettings.allowServicePricingOptOut) {
      return NextResponse.json({ error: "This business does not allow services to opt out of charges and taxes." }, { status: 400 });
    }
    const nextChargeIds = chargeIds ?? (requestedPricingMode === undefined ? existingService.chargeOverrides.map((item) => item.chargeId) : []);
    const nextTaxIds = taxIds ?? (requestedPricingMode === undefined ? existingService.taxOverrides.map((item) => item.taxId) : []);
    if (pricingMode === "CUSTOM") {
      if (!Array.isArray(nextChargeIds) || !Array.isArray(nextTaxIds) || (!nextChargeIds.length && !nextTaxIds.length)) {
        return NextResponse.json({ error: "Choose at least one custom charge or tax." }, { status: 400 });
      }
      const [charges, taxes] = await Promise.all([
        prisma.vendorServiceCharge.findMany({ where: { id: { in: nextChargeIds }, vendorId: existingService.vendorId }, select: { id: true } }),
        prisma.vendorTax.findMany({ where: { id: { in: nextTaxIds }, vendorId: existingService.vendorId }, select: { id: true } }),
      ]);
      if (nextChargeIds.length !== new Set(nextChargeIds).size || nextTaxIds.length !== new Set(nextTaxIds).size
        || charges.length !== nextChargeIds.length || taxes.length !== nextTaxIds.length) {
        return NextResponse.json({ error: "One or more selected pricing rules are invalid for this business." }, { status: 400 });
      }
    }

    if (locationId && locationId !== existingService.locationId) {
      const location = await prisma.location.findFirst({ where: { id: locationId, vendorId: existingService.vendorId }, select: { id: true } });
      if (!location) {
        return NextResponse.json({ error: "Location not found for this business." }, { status: 404 });
      }
    }

    const paymentConfiguration = validateServicePaymentConfiguration({
      price,
      prepaymentType: requestedPrepaymentType ?? existingService.prepaymentType,
      depositType: requestedPrepaymentType === undefined ? existingService.depositType : requestedDepositType,
      depositValue: requestedPrepaymentType === undefined ? existingService.depositValue : requestedDepositValue,
      allowPayAtBusiness: requestedAllowPayAtBusiness ?? existingService.allowPayAtBusiness,
    });

    const updatedService = await prisma.$transaction(async (transaction) => {
      await transaction.serviceChargeAssignment.deleteMany({ where: { serviceId: id } });
      await transaction.serviceTaxAssignment.deleteMany({ where: { serviceId: id } });
      if (pricingMode === "CUSTOM") {
        if (nextChargeIds.length) {
          await transaction.serviceChargeAssignment.createMany({ data: nextChargeIds.map((chargeId) => ({ serviceId: id, chargeId })) });
        }
        if (nextTaxIds.length) {
          await transaction.serviceTaxAssignment.createMany({ data: nextTaxIds.map((taxId) => ({ serviceId: id, taxId })) });
        }
      }
      return transaction.service.update({
        where: { id },
        data: {
          name: name.trim(),
          description,
          color: color || "#2563eb",
          price: numericPrice,
          duration: numericDuration,
          locationId: locationId || undefined,
          pricingMode,
          ...paymentConfiguration,
        },
      });
    });

    return NextResponse.json(updatedService, { status: 200 });
  } catch (error) {
    console.error("Update fail: ", error);
    if (error.code === "P2002") {
      return NextResponse.json({ error: "A service with this name already exists at this location." }, { status: 409 });
    }
    return NextResponse.json(
      { error: error.message || "Service Edit Fail" },
      { status: error.status || 400 }
    );
  }
}

export async function GET(req, { params }) {
  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: "Service ID missing" }, { status: 400 });
  }
  try {
    const service = await prisma.service.findUnique({
      where: { id },
    });
    if (!service) {
      return NextResponse.json({ error: "Service not found" }, { status: 404 });
    }
    return NextResponse.json(service, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to fetch service" },
      { status: 500 }
    );
  }
}
