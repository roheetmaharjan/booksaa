import { prisma } from "@/lib/prisma";
import { provisionFormServiceVendor, setFormServiceVendorAccess } from "@/lib/form-service";

export async function activateVendorAddOn(vendorAddOnId, { complimentary = false, paymentIntentId } = {}) {
  const vendorAddOn = await prisma.vendorAddOn.findUnique({
    where: { id: vendorAddOnId },
    include: { addOn: true, vendor: { include: { user: { select: { email: true } } } } },
  });
  if (!vendorAddOn) throw new Error("Add-on subscription not found.");

  if (vendorAddOn.addOn.key === "forms") {
    await provisionFormServiceVendor(vendorAddOn.vendor, true);
  }

  const activated = await prisma.vendorAddOn.update({
    where: { id: vendorAddOnId },
    data: {
      status: "ACTIVE",
      complimentary,
      activationDate: vendorAddOn.activationDate || new Date(),
      nextBillingDate: complimentary ? null : vendorAddOn.nextBillingDate,
      ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
    },
    include: { addOn: true, vendor: { include: { user: { select: { email: true } } } } },
  });

  return activated;
}

export async function deactivateVendorAddOn(vendorAddOn) {
  if (vendorAddOn.addOn.key === "forms") {
    await setFormServiceVendorAccess(vendorAddOn.vendorId, false);
  }
  const updated = await prisma.vendorAddOn.update({
    where: { id: vendorAddOn.id },
    data: { status: "INACTIVE", nextBillingDate: null },
    include: { addOn: true },
  });
  return updated;
}

export async function suspendVendorAddOn(vendorAddOn) {
  if (vendorAddOn.addOn.key === "forms") {
    await setFormServiceVendorAccess(vendorAddOn.vendorId, false);
  }
  return prisma.vendorAddOn.update({
    where: { id: vendorAddOn.id },
    data: { status: "SUSPENDED" },
  });
}

export async function reactivateSuspendedVendorAddOns(vendorId, nextBillingDate) {
  const vendor = await prisma.vendors.findUnique({
    where: { id: vendorId },
    select: { status: true, subscriptionExpiresAt: true, trialEndsAt: true },
  });
  const activeUntil = vendor?.subscriptionExpiresAt || vendor?.trialEndsAt;
  if (!vendor || !["ACTIVE", "TRIAL_ACTIVE", "TRIAL_EXPIRING"].includes(vendor.status) || (activeUntil && activeUntil <= new Date())) return;

  const suspended = await prisma.vendorAddOn.findMany({
    where: { vendorId, status: "SUSPENDED" },
    include: { addOn: true, vendor: { include: { user: { select: { email: true } } } } },
  });
  for (const item of suspended) {
    try {
      if (item.addOn.key === "forms") await provisionFormServiceVendor(item.vendor, true);
      await prisma.vendorAddOn.update({
        where: { id: item.id },
        data: { status: "ACTIVE", nextBillingDate: item.complimentary ? null : nextBillingDate },
      });
    } catch (error) {
      console.error(`Failed to restore add-on ${item.id} for business ${vendorId}:`, error);
    }
  }
}
