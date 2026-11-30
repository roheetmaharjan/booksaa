import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateServicePaymentConfiguration } from "@/lib/booking-deposit";
import { assertBusinessAccess } from "@/lib/settings-access";

async function loadOwnedService(id) {
  const service = await prisma.service.findUnique({ where: { id } });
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
    } = await req.json();
    
    const numericPrice = Number(price);
    const numericDuration = Number(duration);
    if (!name?.trim() || price === "" || price === null || price === undefined || !Number.isFinite(numericPrice) || numericPrice < 0 || !Number.isFinite(numericDuration) || numericDuration <= 0) {
      return NextResponse.json({ error: "Name, a valid price, and a duration are required." }, { status: 400 });
    }

    const existingService = await loadOwnedService(id);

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

    const updatedService = await prisma.service.update({
      where: { id },
      data: {
        name: name.trim(),
        description,
        color: color || "#2563eb",
        price: numericPrice,
        duration: numericDuration,
        locationId: locationId || undefined,
        ...paymentConfiguration,
      },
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
