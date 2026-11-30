import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getVendorSettings } from "@/lib/business-settings";
import { getSettingsVendorFromRequest } from "@/lib/settings-access";
import { validateServicePaymentConfiguration } from "@/lib/booking-deposit";

const PAYMENT_RULES = ["pay_later", "deposit", "full"];
const SETTINGS_FIELDS = ["depositsEnabled", "defaultDepositPercentage", "defaultPrepaymentType", "defaultAllowPayAtBusiness"];

const serviceSelect = {
  id: true,
  name: true,
  price: true,
  duration: true,
  color: true,
  locationId: true,
  prepaymentType: true,
  depositType: true,
  depositValue: true,
  allowPayAtBusiness: true,
  location: { select: { id: true, name: true, address: true, isActive: true } },
};

function badRequest(message) {
  return NextResponse.json({ error: message }, { status: 400 });
}

function pickDepositSettings(settings) {
  return Object.fromEntries(SETTINGS_FIELDS.map((field) => [field, settings[field]]));
}

async function loadDepositState(vendorId) {
  const [settings, services, vendor] = await Promise.all([
    getVendorSettings(vendorId),
    prisma.service.findMany({
      where: { vendorId },
      select: serviceSelect,
      orderBy: [{ location: { name: "asc" } }, { name: "asc" }],
    }),
    prisma.vendors.findUnique({ where: { id: vendorId }, select: { stripeSecretKey: true } }),
  ]);

  return {
    settings: pickDepositSettings(settings),
    paymentContext: {
      currencyCode: settings.currencyCode,
      onlinePaymentsEnabled: settings.onlinePaymentsEnabled,
      cashPaymentsEnabled: settings.cashPaymentsEnabled,
      payAtBusinessEnabled: settings.payAtBusinessEnabled,
      stripeConnected: Boolean(vendor?.stripeSecretKey),
    },
    services,
  };
}

function validateSettingsInput(input) {
  if (input === undefined) return { settings: {} };
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Deposit settings must be an object." };

  const settings = {};
  for (const field of ["depositsEnabled", "defaultAllowPayAtBusiness"]) {
    if (input[field] === undefined) continue;
    if (typeof input[field] !== "boolean") return { error: `${field} must be a boolean.` };
    settings[field] = input[field];
  }
  if (input.defaultPrepaymentType !== undefined) {
    if (!PAYMENT_RULES.includes(input.defaultPrepaymentType)) return { error: "Select a supported default payment rule." };
    settings.defaultPrepaymentType = input.defaultPrepaymentType;
  }
  if (input.defaultDepositPercentage !== undefined) {
    if (input.defaultDepositPercentage === null || input.defaultDepositPercentage === "") {
      settings.defaultDepositPercentage = null;
    } else {
      const value = Number(input.defaultDepositPercentage);
      if (!Number.isFinite(value) || value <= 0 || value > 100) {
        return { error: "Default deposit percentage must be greater than 0 and at most 100." };
      }
      settings.defaultDepositPercentage = value;
    }
  }
  return { settings };
}

export async function GET(request) {
  try {
    const vendor = await getSettingsVendorFromRequest(request);
    return NextResponse.json(await loadDepositState(vendor.id));
  } catch (error) {
    console.error("GET deposit settings failed:", error);
    return NextResponse.json({ error: error.message || "Unable to load deposit settings." }, { status: error.status || 500 });
  }
}

export async function PUT(request) {
  try {
    const vendor = await getSettingsVendorFromRequest(request);
    const body = await request.json();
    if (!body || typeof body !== "object") return badRequest("Invalid request body.");

    const settingsValidation = validateSettingsInput(body.settings);
    if (settingsValidation.error) return badRequest(settingsValidation.error);

    const currentSettings = await getVendorSettings(vendor.id);
    const nextSettings = { ...currentSettings, ...settingsValidation.settings };
    if (nextSettings.defaultPrepaymentType === "deposit" && !(Number(nextSettings.defaultDepositPercentage) > 0)) {
      return badRequest("Set a default deposit percentage before choosing deposits as the default payment rule.");
    }

    const serviceUpdates = body.services ?? [];
    if (!Array.isArray(serviceUpdates)) return badRequest("Services must be a list.");
    if (serviceUpdates.length > 1000) return badRequest("Too many services in one update.");

    const ids = serviceUpdates.map((service) => service?.id);
    if (ids.some((id) => typeof id !== "string" || !id)) return badRequest("Each service update needs an id.");
    if (new Set(ids).size !== ids.length) return badRequest("A service appears more than once in the update.");

    const existingServices = ids.length
      ? await prisma.service.findMany({ where: { id: { in: ids }, vendorId: vendor.id }, select: { id: true, name: true, price: true } })
      : [];
    if (existingServices.length !== ids.length) {
      return NextResponse.json({ error: "One or more services were not found for this business." }, { status: 404 });
    }
    const servicesById = new Map(existingServices.map((service) => [service.id, service]));

    const updates = [];
    for (const input of serviceUpdates) {
      const service = servicesById.get(input.id);
      try {
        const configuration = validateServicePaymentConfiguration({
          price: service.price,
          prepaymentType: input.prepaymentType,
          depositType: input.prepaymentType === "deposit" ? input.depositType : null,
          depositValue: input.prepaymentType === "deposit" ? input.depositValue : null,
          allowPayAtBusiness: input.allowPayAtBusiness,
        });
        updates.push({ id: service.id, data: configuration });
      } catch (error) {
        return badRequest(`${service.name}: ${error.message}`);
      }
    }

    await prisma.$transaction(async (tx) => {
      if (Object.keys(settingsValidation.settings).length) {
        await tx.vendorSettings.upsert({
          where: { vendorId: vendor.id },
          create: { vendorId: vendor.id, ...settingsValidation.settings },
          update: settingsValidation.settings,
        });
      }
      for (const update of updates) {
        await tx.service.update({ where: { id: update.id }, data: update.data });
      }
    });

    return NextResponse.json({ ...(await loadDepositState(vendor.id)), updatedServices: updates.length });
  } catch (error) {
    console.error("PUT deposit settings failed:", error);
    return NextResponse.json({ error: error.message || "Unable to save deposit settings." }, { status: error.status || 500 });
  }
}

export const dynamic = "force-dynamic";
