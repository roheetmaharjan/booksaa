import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reactivateSuspendedVendorAddOns, suspendVendorAddOn } from "@/lib/addons";

export async function PUT(request, { params }) {
  const session = await getCurrentSession();
  if (session?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { id } = await params;
    const body = await request.json();
    const monthlyPrice = Number(body.monthlyPrice);
    if (!String(body.name || "").trim() || !Number.isFinite(monthlyPrice) || monthlyPrice < 0) {
      return NextResponse.json({ error: "A name and a valid non-negative monthly price are required." }, { status: 400 });
    }
    const previous = await prisma.addOn.findUnique({ where: { id } });
    if (!previous) return NextResponse.json({ error: "Add-on not found." }, { status: 404 });
    const addOn = await prisma.addOn.update({
      where: { id },
      data: {
        name: String(body.name).trim(),
        monthlyPrice: body.isFree ? 0 : monthlyPrice,
        isFree: !!body.isFree,
        featureAvailable: !!body.featureAvailable,
        availableForPurchase: !!body.availableForPurchase,
      },
    });
    await prisma.vendorAddOn.updateMany({
      where: { addOnId: id, complimentary: false },
      data: { monthlyPrice: addOn.isFree ? 0 : addOn.monthlyPrice },
    });
    if (addOn.key === "forms" && previous.featureAvailable && !addOn.featureAvailable) {
      const activeSubscriptions = await prisma.vendorAddOn.findMany({
        where: { addOnId: id, status: "ACTIVE" },
        include: { addOn: true },
      });
      for (const subscription of activeSubscriptions) await suspendVendorAddOn(subscription);
    } else if (addOn.key === "forms" && !previous.featureAvailable && addOn.featureAvailable) {
      const suspendedSubscriptions = await prisma.vendorAddOn.findMany({
        where: { addOnId: id, status: "SUSPENDED" },
        select: { vendorId: true, nextBillingDate: true },
      });
      for (const subscription of suspendedSubscriptions) {
        await reactivateSuspendedVendorAddOns(subscription.vendorId, subscription.nextBillingDate);
      }
    }
    return NextResponse.json({ addOn });
  } catch (error) {
    console.error("Failed to update add-on:", error);
    return NextResponse.json({ error: "Unable to update add-on." }, { status: 500 });
  }
}
