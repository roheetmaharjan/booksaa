import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSettingsVendorFromRequest } from "@/lib/settings-access";

const chargeTypes = new Set(["PERCENTAGE", "FIXED"]);
const taxMethods = new Set(["INCLUSIVE", "EXCLUSIVE"]);
const scopes = new Set(["ALL_SERVICES", "SELECTED_SERVICES"]);
const channels = new Set(["ONLINE", "IN_PERSON", "BOTH"]);

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function errorResponse(error) {
  return NextResponse.json({ error: error.message || "Unable to update pricing rule." }, { status: error.status || 500 });
}

async function validateServices(vendorId, serviceIds, scope) {
  if (scope === "ALL_SERVICES") return [];
  if (!Array.isArray(serviceIds) || serviceIds.length === 0 || serviceIds.some((id) => typeof id !== "string" || !id)) {
    invalid("Choose at least one service for a selected-services rule.");
  }
  const ids = [...new Set(serviceIds)];
  if (ids.length !== serviceIds.length) invalid("A service can only be selected once.");
  const count = await prisma.service.count({ where: { vendorId, id: { in: ids } } });
  if (count !== ids.length) invalid("One or more selected services do not belong to this business.");
  return ids;
}

async function ensureUniqueName(vendorId, name, model, id) {
  const existing = await model.findFirst({
    where: { vendorId, name: { equals: name, mode: "insensitive" }, id: { not: id } },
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

export async function PATCH(request, { params }) {
  try {
    const { id } = await params;
    const vendor = await getSettingsVendorFromRequest(request);
    const body = await request.json();
    if (!body || !["charge", "tax"].includes(body.type)) invalid("Specify a charge or tax rule.");
    const isCharge = body.type === "charge";
    const model = isCharge ? prisma.vendorServiceCharge : prisma.vendorTax;
    const existing = await model.findFirst({ where: { id, vendorId: vendor.id } });
    if (!existing) return NextResponse.json({ error: "Pricing rule not found." }, { status: 404 });

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80) invalid("Rule name must be between 1 and 80 characters.");
    const scope = body.applicationScope;
    if (!scopes.has(scope)) invalid("Choose all services or selected services.");
    const serviceIds = await validateServices(vendor.id, body.serviceIds, scope);
    if (typeof body.active !== "boolean") invalid("Active status must be a boolean.");
    await ensureUniqueName(vendor.id, name, model, id);

    let ruleData;
    if (isCharge) {
      if (!chargeTypes.has(body.calculationType) || !channels.has(body.paymentChannel)) {
        invalid("Choose a supported charge calculation and payment channel.");
      }
      if (typeof body.taxable !== "boolean") invalid("Choose whether the charge is taxable.");
      const value = Number(body.value);
      if (!Number.isFinite(value) || value <= 0 || value > 1000000
        || (body.calculationType === "PERCENTAGE" && value > 100)) {
        invalid(body.calculationType === "PERCENTAGE" ? "Percentage charges must be greater than 0 and at most 100%." : "Fixed charges must be greater than 0 and within the supported amount.");
      }
      ruleData = {
        name,
        calculationType: body.calculationType,
        value: value.toFixed(4),
        applicationScope: scope,
        paymentChannel: body.paymentChannel,
        taxable: body.taxable,
        active: body.active,
      };
    } else {
      if (!taxMethods.has(body.calculationMethod) || typeof body.appliesToCharges !== "boolean") {
        invalid("Choose a supported tax method and service-charge tax option.");
      }
      const rate = Number(body.rate);
      if (!Number.isFinite(rate) || rate <= 0 || rate > 100) invalid("Tax rates must be greater than 0 and at most 100%.");
      const duplicates = await prisma.vendorTax.findMany({
        where: {
          vendorId: vendor.id,
          id: { not: id },
          rate: rate.toFixed(4),
          calculationMethod: body.calculationMethod,
          applicationScope: scope,
          appliesToCharges: body.appliesToCharges,
        },
        include: { services: { select: { serviceId: true } } },
      });
      if (duplicates.some((tax) => scope === "ALL_SERVICES" || sameSelectedServices(tax, serviceIds))) {
        invalid("An equivalent tax already applies to this scope. Edit it instead of adding duplicate tax.");
      }
      ruleData = {
        name,
        rate: rate.toFixed(4),
        calculationMethod: body.calculationMethod,
        applicationScope: scope,
        appliesToCharges: body.appliesToCharges,
        active: body.active,
      };
    }

    const updated = await prisma.$transaction(async (transaction) => {
      if (isCharge) {
        await transaction.serviceChargeAssignment.deleteMany({ where: { chargeId: id } });
        if (serviceIds.length) {
          await transaction.serviceChargeAssignment.createMany({ data: serviceIds.map((serviceId) => ({ chargeId: id, serviceId })) });
        }
        return transaction.vendorServiceCharge.update({ where: { id }, data: ruleData, include: { services: { select: { serviceId: true } } } });
      }
      await transaction.serviceTaxAssignment.deleteMany({ where: { taxId: id } });
      if (serviceIds.length) {
        await transaction.serviceTaxAssignment.createMany({ data: serviceIds.map((serviceId) => ({ taxId: id, serviceId })) });
      }
      return transaction.vendorTax.update({ where: { id }, data: ruleData, include: { services: { select: { serviceId: true } } } });
    });

    return NextResponse.json({ success: true, rule: updated });
  } catch (error) {
    console.error("PATCH pricing rule failed:", error);
    return errorResponse(error);
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    const vendor = await getSettingsVendorFromRequest(request);
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type");
    if (!["charge", "tax"].includes(type)) invalid("Specify a charge or tax rule.");
    const model = type === "charge" ? prisma.vendorServiceCharge : prisma.vendorTax;
    const result = await model.deleteMany({ where: { id, vendorId: vendor.id } });
    if (!result.count) return NextResponse.json({ error: "Pricing rule not found." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE pricing rule failed:", error);
    return errorResponse(error);
  }
}
