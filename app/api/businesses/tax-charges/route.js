import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSettingsVendorFromRequest } from "@/lib/settings-access";
import { DEFAULT_VENDOR_SETTINGS, getVendorSettings } from "@/lib/business-settings";

const defaultRefundRules = [
  { minimumHoursBefore: 24, refundPercentage: "100.00" },
  { minimumHoursBefore: 6, refundPercentage: "50.00" },
  { minimumHoursBefore: 0, refundPercentage: "0.00" },
];

const chargeTypes = new Set(["PERCENTAGE", "FIXED"]);
const taxMethods = new Set(["INCLUSIVE", "EXCLUSIVE"]);
const scopes = new Set(["ALL_SERVICES", "SELECTED_SERVICES"]);
const channels = new Set(["ONLINE", "IN_PERSON", "BOTH"]);

function responseError(error) {
  return NextResponse.json({ error: error.message || "Unable to update tax and charge settings." }, { status: error.status || 500 });
}

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function parseServiceIds(value, scope) {
  if (scope === "ALL_SERVICES") return [];
  if (!Array.isArray(value) || !value.length || value.some((id) => typeof id !== "string" || !id)) {
    invalid("Choose at least one service for a selected-services rule.");
  }
  const ids = [...new Set(value)];
  if (ids.length !== value.length) invalid("A service can only be selected once.");
  return ids;
}

async function validateServices(vendorId, serviceIds) {
  if (!serviceIds.length) return;
  const count = await prisma.service.count({ where: { vendorId, id: { in: serviceIds } } });
  if (count !== serviceIds.length) invalid("One or more selected services do not belong to this business.");
}

async function ensureRefundDefaults(vendorId) {
  await prisma.refundPolicyRule.createMany({
    data: defaultRefundRules.map((rule) => ({ vendorId, ...rule })),
    skipDuplicates: true,
  });
}

export async function GET(request) {
  try {
    const vendor = await getSettingsVendorFromRequest(request);
    await ensureRefundDefaults(vendor.id);
    const [charges, taxes, refundRules, services, settings] = await Promise.all([
      prisma.vendorServiceCharge.findMany({
        where: { vendorId: vendor.id },
        include: { services: { select: { serviceId: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.vendorTax.findMany({
        where: { vendorId: vendor.id },
        include: { services: { select: { serviceId: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.refundPolicyRule.findMany({
        where: { vendorId: vendor.id },
        orderBy: { minimumHoursBefore: "desc" },
      }),
      prisma.service.findMany({
        where: { vendorId: vendor.id },
        select: { id: true, name: true, price: true, locationId: true, pricingMode: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
      getVendorSettings(vendor.id),
    ]);

    return NextResponse.json({
      charges,
      taxes,
      refundRules,
      services,
      currencyCode: settings.currencyCode || DEFAULT_VENDOR_SETTINGS.currencyCode,
      refundPolicyEnabled: settings.refundPolicyEnabled !== false,
      allowServicePricingOptOut: settings.allowServicePricingOptOut !== false,
    });
  } catch (error) {
    console.error("GET tax and charge settings failed:", error);
    return responseError(error);
  }
}

async function validateUniqueName(vendorId, name, model, excludeId) {
  const existing = await model.findFirst({
    where: {
      vendorId,
      name: { equals: name, mode: "insensitive" },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (existing) invalid("A rule with this name already exists.");
}

function sameSelectedServices(rule, serviceIds) {
  const configuredIds = (rule.services || []).map((assignment) => assignment.serviceId).sort();
  const requestedIds = [...serviceIds].sort();
  return configuredIds.length === requestedIds.length
    && configuredIds.every((serviceId, index) => serviceId === requestedIds[index]);
}

export async function POST(request) {
  try {
    const vendor = await getSettingsVendorFromRequest(request);
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) invalid("A valid settings object is required.");

    if (body.type === "refundPolicy") {
      if (typeof body.enabled !== "boolean" || !Array.isArray(body.rules) || !body.rules.length) {
        invalid("Refund policy must include an enabled state and at least one rule.");
      }
      const rules = body.rules.map((rule) => {
        const minimumHoursBefore = Number(rule.minimumHoursBefore);
        const refundPercentage = Number(rule.refundPercentage);
        if (!Number.isInteger(minimumHoursBefore) || minimumHoursBefore < 0 || minimumHoursBefore > 8760) {
          invalid("Refund time thresholds must be whole hours from 0 to 8760.");
        }
        if (!Number.isFinite(refundPercentage) || refundPercentage < 0 || refundPercentage > 100) {
          invalid("Refund percentages must be between 0 and 100.");
        }
        return { minimumHoursBefore, refundPercentage: refundPercentage.toFixed(2) };
      });
      if (new Set(rules.map((rule) => rule.minimumHoursBefore)).size !== rules.length) {
        invalid("Refund rules cannot use the same time threshold more than once.");
      }
      if (!rules.some((rule) => rule.minimumHoursBefore === 0)) {
        invalid("Include a 0-hour rule for cancellations less than the first threshold.");
      }

      await prisma.$transaction(async (transaction) => {
        await transaction.vendorSettings.upsert({
          where: { vendorId: vendor.id },
          create: { vendorId: vendor.id, refundPolicyEnabled: body.enabled },
          update: { refundPolicyEnabled: body.enabled },
        });
        await transaction.refundPolicyRule.deleteMany({ where: { vendorId: vendor.id } });
        await transaction.refundPolicyRule.createMany({
          data: rules.map((rule) => ({ vendorId: vendor.id, ...rule })),
        });
      });
      return NextResponse.json({ success: true });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80) invalid("Rule name must be between 1 and 80 characters.");
    if (typeof body.active !== "undefined" && typeof body.active !== "boolean") invalid("Active status must be a boolean.");

    if (body.type === "charge") {
      if (!chargeTypes.has(body.calculationType)) invalid("Choose percentage or fixed amount.");
      if (!scopes.has(body.applicationScope)) invalid("Choose all services or selected services.");
      if (!channels.has(body.paymentChannel)) invalid("Choose a valid payment channel.");
      if (typeof body.taxable !== "boolean") invalid("Choose whether the charge is taxable.");
      const value = Number(body.value);
      if (!Number.isFinite(value) || value <= 0 || value > 1000000
        || (body.calculationType === "PERCENTAGE" && value > 100)) {
        invalid(body.calculationType === "PERCENTAGE" ? "Percentage charges must be greater than 0 and at most 100%." : "Fixed charges must be greater than 0 and within the supported amount.");
      }
      const serviceIds = parseServiceIds(body.serviceIds, body.applicationScope);
      await validateServices(vendor.id, serviceIds);
      await validateUniqueName(vendor.id, name, prisma.vendorServiceCharge);

      const charge = await prisma.vendorServiceCharge.create({
        data: {
          vendorId: vendor.id,
          name,
          calculationType: body.calculationType,
          value: value.toFixed(4),
          applicationScope: body.applicationScope,
          paymentChannel: body.paymentChannel,
          taxable: body.taxable,
          active: body.active ?? true,
          services: { create: serviceIds.map((serviceId) => ({ serviceId })) },
        },
        include: { services: { select: { serviceId: true } } },
      });
      return NextResponse.json({ success: true, charge }, { status: 201 });
    }

    if (body.type === "tax") {
      if (!taxMethods.has(body.calculationMethod)) invalid("Choose inclusive or exclusive tax.");
      if (!scopes.has(body.applicationScope)) invalid("Choose all services or selected services.");
      if (typeof body.appliesToCharges !== "boolean") invalid("Choose whether this tax applies to service charges.");
      const rate = Number(body.rate);
      if (!Number.isFinite(rate) || rate <= 0 || rate > 100) invalid("Tax rates must be greater than 0 and at most 100%.");
      const serviceIds = parseServiceIds(body.serviceIds, body.applicationScope);
      await validateServices(vendor.id, serviceIds);
      await validateUniqueName(vendor.id, name, prisma.vendorTax);
      const duplicates = await prisma.vendorTax.findMany({
        where: {
          vendorId: vendor.id,
          rate: rate.toFixed(4),
          calculationMethod: body.calculationMethod,
          applicationScope: body.applicationScope,
          appliesToCharges: body.appliesToCharges,
        },
        include: { services: { select: { serviceId: true } } },
      });
      if (duplicates.some((tax) => body.applicationScope === "ALL_SERVICES" || sameSelectedServices(tax, serviceIds))) {
        invalid("An equivalent tax already applies to this scope. Edit it instead of adding duplicate tax.");
      }

      const tax = await prisma.vendorTax.create({
        data: {
          vendorId: vendor.id,
          name,
          rate: rate.toFixed(4),
          calculationMethod: body.calculationMethod,
          applicationScope: body.applicationScope,
          appliesToCharges: body.appliesToCharges,
          active: body.active ?? true,
          services: { create: serviceIds.map((serviceId) => ({ serviceId })) },
        },
        include: { services: { select: { serviceId: true } } },
      });
      return NextResponse.json({ success: true, tax }, { status: 201 });
    }

    invalid("Unsupported pricing configuration type.");
  } catch (error) {
    console.error("POST tax and charge settings failed:", error);
    return responseError(error);
  }
}
