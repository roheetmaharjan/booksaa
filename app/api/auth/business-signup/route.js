import bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendBusinessActivationEmail } from "@/lib/emails/sendBusinessActivationEmail";
import { createVendorSubscription } from "@/lib/subscriptions";
import { toBusinessSlug } from "@/lib/utils";
import { getSystemAccessLevelId } from "@/lib/access-levels";
import { createPasswordResetToken } from "@/utils/passwordReset";

const ACTIVATION_TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000;

function isPresent(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

function missingFields(payload) {
  const required = [
    "firstname",
    "lastname",
    "email",
    "password",
    "name",
    "categoryId",
    "planId",
    "address",
    "city",
    "postal_code",
    "country",
    "state",
  ];

  return required.filter((field) => !isPresent(payload[field]));
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const email = searchParams.get("email")?.trim().toLowerCase();

    if (email) {
      const user = await prisma.users.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      });

      return NextResponse.json({ exists: !!user });
    }

    const [categories, plans, professionalRoles, addOns] = await Promise.all([
      prisma.category.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.$queryRaw`
        SELECT
          "id",
          "name",
          "price",
          "duration",
          "trial_period",
          "billing_cycle",
          "professional",
          "location",
          "extraProfessionalPrice",
          "extraLocationPrice"
        FROM "Plans"
        ORDER BY "price" ASC
      `,
      prisma.professionalRole.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.addOn.findMany({
        where: { key: "forms", featureAvailable: true, availableForPurchase: true },
        select: { id: true, key: true, name: true, monthlyPrice: true, isFree: true },
      }),
    ]);

    return NextResponse.json({ categories, plans, professionalRoles, addOns });
  } catch (error) {
    console.error("Business signup options failed:", error);
    return NextResponse.json(
      { error: "Unable to load signup options." },
      { status: 500 },
    );
  }
}

export async function POST(req) {
  try {
    const body = await req.json();
    const missing = missingFields(body);

    if (missing.length > 0) {
      return NextResponse.json(
        { error: "Missing required fields", fields: missing },
        { status: 400 },
      );
    }

    if (String(body.password).length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 },
      );
    }

    if (!body.offerAtBusiness && !body.offerAtClient) {
      return NextResponse.json(
        { error: "Select at least one service location option." },
        { status: 400 },
      );
    }

    const existingUser = await prisma.users.findFirst({
      where: {
        email: {
          equals: String(body.email).trim().toLowerCase(),
          mode: "insensitive",
        },
      },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "Email already exists." },
        { status: 400 },
      );
    }

    const plan = await prisma.plans.findUnique({
      where: { id: body.planId },
    });

    if (!plan) {
      return NextResponse.json({ error: "Plan not found." }, { status: 400 });
    }

    let selectedFormsAddOn = null;
    if (body.formsAddonEnabled) {
      selectedFormsAddOn = await prisma.addOn.findFirst({
        where: { key: "forms", featureAvailable: true, availableForPurchase: true },
      });
      if (!selectedFormsAddOn) {
        return NextResponse.json({ error: "The Forms add-on is not currently available." }, { status: 400 });
      }
    }

    const category = await prisma.category.findUnique({
      where: { id: body.categoryId },
    });

    if (!category) {
      return NextResponse.json(
        { error: "Category not found." },
        { status: 400 },
      );
    }

    const role = await prisma.role.findUnique({
      where: { name: "VENDOR" },
    });

    if (!role) {
      return NextResponse.json(
        { error: "Vendor role is not configured." },
        { status: 500 },
      );
    }

    const now = new Date();
    const slug = toBusinessSlug(body.name);
    const { token, tokenHash } = createPasswordResetToken();
    const password = await bcrypt.hash(body.password, 10);
    const setup = body.setup || {};
    const services = Array.isArray(setup.services) ? setup.services : [];
    if (
      services.length !== 1 ||
      !isPresent(services[0]?.name) ||
      !isPresent(services[0]?.price) ||
      !Number.isFinite(Number(services[0].price)) ||
      Number(services[0].price) < 0 ||
      !Number.isInteger(Number(services[0]?.duration)) ||
      Number(services[0].duration) < 1
    ) {
      return NextResponse.json(
        { error: "Add a service name, a valid price, and a duration of at least one minute." },
        { status: 400 },
      );
    }

    const professionals = Array.isArray(setup.professionals)
      ? setup.professionals
      : [];
    const businessHours = Array.isArray(setup.businessHours)
      ? setup.businessHours
      : [];
    const subscriptionProfessionalLimit = Math.max(
      Number(body.subscriptionProfessionalLimit || 1),
      1,
    );
    const subscriptionLocationLimit = Math.max(
      Number(body.subscriptionLocationLimit || 1),
      1,
    );

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.users.create({
        data: {
          firstname: body.firstname,
          lastname: body.lastname,
          email: String(body.email).toLowerCase(),
          phone: body.phone || null,
          password,
          roleId: role.id,
          status: "INACTIVE",
        },
        include: { role: true },
      });

      const vendor = await tx.vendors.create({
        data: {
          name: body.name,
          slug,
          categoryId: body.categoryId,
          planId: body.planId,
          joinedAt: now,
          trialEndsAt: null,
          userId: user.id,
          status: "PENDING",
        },
      });

      const subscription = await createVendorSubscription(tx, {
        vendorId: vendor.id,
        plan,
        status: "PENDING",
        locationCount: subscriptionLocationLimit,
        professionalCount: subscriptionProfessionalLimit,
      });
      await tx.businessActivationToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(now.getTime() + ACTIVATION_TOKEN_LIFETIME_MS),
        },
      });
      const vendorAddOn = selectedFormsAddOn && !selectedFormsAddOn.isFree
        ? await tx.vendorAddOn.create({
          data: {
            vendorId: vendor.id,
            addOnId: selectedFormsAddOn.id,
            status: "PENDING",
            complimentary: false,
            monthlyPrice: selectedFormsAddOn.monthlyPrice,
          },
        })
        : null;

      const location = await tx.location.create({
        data: {
          name: body.locationName || "Main Location",
          vendorId: vendor.id,
          address: body.address,
          phone: body.locationPhone || body.phone || null,
          latitude: isPresent(body.latitude) ? Number(body.latitude) : null,
          longitude: isPresent(body.longitude) ? Number(body.longitude) : null,
          offerAtBusiness: !!body.offerAtBusiness,
          offerAtClient: !!body.offerAtClient,
          travelFee: isPresent(body.travelFee) ? Number(body.travelFee) : 0,
          maxTravelDistance: isPresent(body.maxTravelDistance)
            ? Number(body.maxTravelDistance)
            : 5,
          isActive: true,
          isDefault: true,
        },
      });

      await tx.vendors.update({
        where: { id: vendor.id },
        data: { defaultLocationId: location.id },
      });

      const serviceCreates = services
        .filter(
          (service) =>
            isPresent(service.name) &&
            isPresent(service.price) &&
            isPresent(service.duration),
        )
        .map((service) =>
          tx.service.create({
            data: {
              name: String(service.name).trim(),
              description: isPresent(service.description)
                ? String(service.description).trim()
                : null,
              price: Number(service.price),
              duration: Number(service.duration),
              vendorId: vendor.id,
              locationId: location.id,
            },
          }),
        );

      // Built-in access levels for the new business; signup professionals get the Professionals level.
      const professionalAccessLevelId = await getSystemAccessLevelId(vendor.id, "PROFESSIONAL", tx);

      const professionalCreates = professionals
        .filter(
          (professional) =>
            isPresent(professional.name) &&
            isPresent(professional.email) &&
            isPresent(professional.phone) &&
            isPresent(professional.roleId),
        )
        .map((professional) =>
          tx.professional.create({
            data: {
              name: String(professional.name).trim(),
              email: String(professional.email).trim().toLowerCase(),
              phone: String(professional.phone).trim(),
              roleId: professional.roleId,
              status: professional.status || "ACTIVE",
              accessLevelId: professionalAccessLevelId,
              vendorId: vendor.id,
              locationId: location.id,
            },
          }),
        );

      const hourCreates = businessHours
        .filter((hour) => isPresent(hour.day))
        .map((hour) =>
          tx.$executeRaw`
            INSERT INTO "BusinessHour" ("id", "vendorId", "locationId", "day", "isOpen", "openTime", "closeTime", "createdAt", "updatedAt")
            VALUES (
              ${randomUUID()},
              ${vendor.id},
              ${location.id},
              ${String(hour.day)},
              ${!!hour.isOpen},
              ${hour.isOpen && isPresent(hour.openTime) ? String(hour.openTime) : null},
              ${hour.isOpen && isPresent(hour.closeTime) ? String(hour.closeTime) : null},
              NOW(),
              NOW()
            )
          `,
        );

      await Promise.all([
        ...serviceCreates,
        ...professionalCreates,
        ...hourCreates,
      ]);

      return { user, vendor, location, subscription, vendorAddOn, formsAddonSelected: Boolean(selectedFormsAddOn) };
    });

    if (selectedFormsAddOn?.isFree) {
      try {
        const { provisionFormServiceVendor } = await import("@/lib/form-service");
        await provisionFormServiceVendor({ ...result.vendor, user: result.user }, true);
      } catch (provisionError) {
        console.error("Forms workspace provisioning after signup failed:", provisionError);
      }
    }

    try {
      await sendBusinessActivationEmail({
        email: result.user.email,
        name: `${result.user.firstname} ${result.user.lastname}`.trim(),
        token,
      });
    } catch (emailError) {
      console.error("Business activation email failed:", emailError);
      return NextResponse.json(
        {
          accountCreated: true,
          email: result.user.email,
          emailSent: false,
          error: "Your business was created, but we couldn't send the activation email. Please resend the link.",
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      accountCreated: true,
      email: result.user.email,
      emailSent: true,
      status: "PENDING",
      trial: {
        active: false,
        days: Number(plan.trial_period) || 0,
        endsAt: null,
      },
    });
  } catch (error) {
    console.error("Business signup failed:", error);
    return NextResponse.json(
      { error: "Unable to create business account." },
      { status: 500 },
    );
  }
}
