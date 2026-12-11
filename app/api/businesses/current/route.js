import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { calculateBusinessSubscription } from "@/lib/subscription-pricing";
import { getSubscriptionState } from "@/lib/subscription-state";

export async function GET(request) {
  try {
    const session = await getCurrentSession();

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const requestedSlug = new URL(request.url).searchParams.get("slug");
    if (session.role !== "VENDOR" && !(session.role === "ADMIN" && requestedSlug)) {
      return NextResponse.json(
        { error: "You do not have permission to access this business." },
        { status: 403 }
      );
    }

    const vendor = await prisma.vendors.findFirst({
      where: session.role === "ADMIN" ? { slug: requestedSlug } : { userId: session.id },
      select: {
        id: true,
        name: true,
        slug: true,
        image: true,
        autoRenewEnabled: true,
        lastPaymentAttemptAt: true,
        defaultLocationId: true,
        subscriptionExpiresAt: true,
        status: true,
        trialEndsAt: true,

        plan: {
          select: {
            id: true,
            name: true,
            price: true,
            billing_cycle: true,
            professional: true,
            location: true,
            extraLocationPrice: true,
            extraProfessionalPrice: true,
          },
        },
        addOns: {
          where: { status: "ACTIVE" },
          include: { addOn: true },
        },

        // fetch latest subscription with all entitlements
        subscriptions: {
          take: 1,
          orderBy: {
            createdAt: "desc",
          },
          select: {
            status: true,
            expiryDate: true,
            createdAt: true,
            entitlements: {
              select: {
                type: true,
                quantity: true,
                source: true,
              },
            },
          },
        },

        locations: {
          where: {
            isActive: true,
          },
          orderBy: [
            { isDefault: "desc" },
            { createdAt: "asc" },
          ],
          select: {
            id: true,
            name: true,
            address: true,
            isDefault: true,
            isActive: true,
          },
        },

        professionals: {
          where: {
            status: "ACTIVE",
          },
          select: {
            id: true,
          },
        },
        services:{
          select:{
            id: true,
            name:true
          }
        },

        user: {
          select: {
            firstname: true,
            lastname: true,
            email: true,
            image: true,
          },
        },
      },
    });

    if (!vendor) {
      return NextResponse.json(
        { error: "Business not found for this account." },
        { status: 404 }
      );
    }

    const freeForms = await prisma.addOn.findFirst({
      where: { key: "forms", isFree: true, featureAvailable: true },
      select: { id: true },
    });
    if (session.role === "VENDOR" && requestedSlug && vendor.slug !== requestedSlug) {
      return NextResponse.json({ error: "You do not have access to this business." }, { status: 403 });
    }

    // Get entitlements from latest subscription
    const entitlements = vendor.subscriptions?.[0]?.entitlements ?? [];

    // Sum ALL entitlements per type (PLAN base + ADDON extras = total selected)
    const professionalLimit =
      entitlements
        .filter((e) => e.type === "PROFESSIONAL")
        .reduce((sum, e) => sum + Number(e.quantity), 0) ||
      Number(vendor.plan.professional || 1);

    const locationLimit =
      entitlements
        .filter((e) => e.type === "LOCATION")
        .reduce((sum, e) => sum + Number(e.quantity), 0) ||
      Number(vendor.plan.location || 1);

    const latestSubscription = vendor.subscriptions?.[0];

    const subscriptionState = getSubscriptionState({
      subscriptionStatus: latestSubscription?.status ?? vendor.status,
      trialEndsAt: vendor.trialEndsAt,
      subscriptionExpiresAt: latestSubscription?.expiryDate ?? vendor.subscriptionExpiresAt,
      subscriptionCreatedAt: latestSubscription?.createdAt,
      billingCycle: vendor.plan.billing_cycle,
    });

    const subscription = calculateBusinessSubscription({
      plan: vendor.plan,
      locations: vendor.locations,
      professionals: vendor.professionals,
      professionalLimit,
      locationLimit,
      subscriptionStatus:    latestSubscription?.status ?? vendor.status,
      trialEndsAt:           vendor.trialEndsAt,
      subscriptionExpiresAt:
      latestSubscription?.expiryDate ??
      vendor.subscriptionExpiresAt,
      subscriptionCreatedAt: latestSubscription?.createdAt,
    });

    const defaultLocation =
      vendor.locations.find((l) => l.id === vendor.defaultLocationId) ||
      vendor.locations.find((l) => l.isDefault) ||
      vendor.locations[0] ||
      null;

    return NextResponse.json({
      vendorId: vendor.id,

      vendor: {
        id: vendor.id,
        name: vendor.name,
        slug: vendor.slug,
        image: vendor.image,
        addOns: vendor.addOns.map((item) => ({
          id: item.id,
          key: item.addOn.key,
          name: item.addOn.name,
          isFree: item.addOn.isFree,
          complimentary: item.complimentary,
          monthlyPrice: Number(item.monthlyPrice),
          activationDate: item.activationDate,
          nextBillingDate: item.nextBillingDate,
        })),
        formsAddOnAvailable: Boolean(freeForms),

        defaultLocationId: defaultLocation?.id || null,

        locations: vendor.locations,

        owner: vendor.user,
        serviceCount: vendor?.services?.length ?? 0,

        plan: {
          id: vendor.plan.id,
          name: vendor.plan.name,
          price: vendor.plan.price,
          billing_cycle: vendor.plan.billing_cycle,
          professional: vendor.plan.professional,
          location: vendor.plan.location,
          extraLocationPrice: vendor.plan.extraLocationPrice,
          extraProfessionalPrice: vendor.plan.extraProfessionalPrice,
        },
        subscription: {
          ...subscription,
          ...subscriptionState,
        },
        subscriptionExpiresAt: vendor.subscriptionExpiresAt,
        trialEndsAt: vendor.trialEndsAt,
        subscriptionStatus: vendor.subscriptions?.[0]?.status ?? null,

        autoRenewEnabled: vendor.autoRenewEnabled,
        lastPaymentAttemptAt: vendor.lastPaymentAttemptAt,
      },
    });
  } catch (error) {
    console.error("Error resolving current business:", error);

    return NextResponse.json(
      {
        error: "Unable to resolve current business.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}