import { Prisma } from "@prisma/client";

const Decimal = Prisma.Decimal;

function pricingError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function getCurrencyDigits(currencyCode) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currencyCode }).resolvedOptions().maximumFractionDigits;
  } catch {
    throw pricingError("A supported currency is required to calculate booking prices.");
  }
}

function decimal(value, label) {
  try {
    const result = new Decimal(value ?? 0);
    if (!result.isFinite()) throw new Error();
    return result;
  } catch {
    throw pricingError(`${label} must be a valid amount.`);
  }
}

function rounded(amount, digits) {
  return amount.toDecimalPlaces(digits, Decimal.ROUND_HALF_UP);
}

function assignmentIds(assignments, idField) {
  return new Set((assignments || []).map((assignment) => assignment[idField] || assignment[idField.replace(/Id$/, "")]?.id).filter(Boolean));
}

function ruleMatchesService(rule, service, kind) {
  if (service.pricingMode === "NONE") return false;
  const assignments = kind === "charge" ? service.chargeOverrides : service.taxOverrides;
  const assignedIds = assignmentIds(assignments, kind === "charge" ? "chargeId" : "taxId");

  if (service.pricingMode === "CUSTOM") return assignedIds.has(rule.id);
  if (rule.applicationScope === "ALL_SERVICES") return true;

  const configuredServiceIds = new Set((rule.services || []).map((item) => item.serviceId || item.service?.id).filter(Boolean));
  return configuredServiceIds.has(service.id);
}

function channelMatches(ruleChannel, paymentChannel) {
  return ruleChannel === "BOTH" || ruleChannel === paymentChannel;
}

function asSnapshotRule(rule, calculationType, value, amount, extra = {}) {
  return {
    id: rule.id,
    name: rule.name,
    calculationType,
    rateOrValue: value.toString(),
    amount: amount.toFixed(extra.fractionDigits),
    taxable: Boolean(rule.taxable),
    paymentChannel: rule.paymentChannel,
    ...extra,
  };
}

function toAmount(amount, digits) {
  return Number(amount.toFixed(digits));
}

export async function loadVendorPricingRules(prisma, vendorId) {
  const [charges, taxes] = await Promise.all([
    prisma.vendorServiceCharge.findMany({
      where: { vendorId, active: true },
      include: { services: { select: { serviceId: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.vendorTax.findMany({
      where: { vendorId, active: true },
      include: { services: { select: { serviceId: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  return { charges, taxes };
}

export function calculateBookingPricing({
  services = [],
  charges = [],
  taxes = [],
  currencyCode = "USD",
  paymentChannel = "IN_PERSON",
}) {
  if (!Array.isArray(services) || !Array.isArray(charges) || !Array.isArray(taxes)) {
    throw pricingError("Services, charges, and taxes must be lists.");
  }
  if (!["ONLINE", "IN_PERSON"].includes(paymentChannel)) {
    throw pricingError("Select a valid booking payment channel.");
  }

  const fractionDigits = getCurrencyDigits(currencyCode);
  const serviceLines = services.map((service) => {
    const serviceAmount = rounded(decimal(service.price, "Service price"), fractionDigits);
    if (serviceAmount.isNegative()) throw pricingError("Service price cannot be negative.");
    return {
      serviceId: service.id,
      name: service.name,
      serviceAmount,
      chargeAmount: new Decimal(0),
      taxAmount: new Decimal(0),
      totalAmount: new Decimal(0),
      chargeSnapshots: [],
      taxSnapshots: [],
    };
  });

  const applicableCharges = charges.filter((charge) => charge.active !== false
    && channelMatches(charge.paymentChannel || "BOTH", paymentChannel));

  for (const charge of applicableCharges) {
    const matchedLines = serviceLines.filter((line) => {
      const service = services.find((item) => item.id === line.serviceId);
      return ruleMatchesService(charge, service, "charge");
    });
    if (!matchedLines.length) continue;

    const value = decimal(charge.value, `Charge "${charge.name}"`);
    if (value.isNegative()) throw pricingError(`Charge "${charge.name}" cannot be negative.`);
    if (value.isZero()) continue;
    if (charge.calculationType === "PERCENTAGE" && value.gt(100)) {
      throw pricingError(`Charge "${charge.name}" must be between 0 and 100 percent.`);
    }

    if (charge.calculationType === "PERCENTAGE") {
      for (const line of matchedLines) {
        const amount = rounded(line.serviceAmount.mul(value).div(100), fractionDigits);
        line.chargeAmount = line.chargeAmount.plus(amount);
        line.chargeSnapshots.push(asSnapshotRule(charge, charge.calculationType, value, amount, { fractionDigits }));
      }
    } else if (charge.calculationType === "FIXED") {
      const amount = rounded(value, fractionDigits);
      const line = matchedLines[0];
      line.chargeAmount = line.chargeAmount.plus(amount);
      line.chargeSnapshots.push(asSnapshotRule(charge, charge.calculationType, value, amount, { fractionDigits }));
    } else {
      throw pricingError(`Charge "${charge.name}" has an unsupported calculation type.`);
    }
  }

  for (const line of serviceLines) {
    const service = services.find((item) => item.id === line.serviceId);
    const lineTaxes = taxes.filter((tax) => tax.active !== false && ruleMatchesService(tax, service, "tax"));
    const taxableCharges = line.chargeSnapshots.reduce((sum, snapshot) => {
      if (!snapshot.taxable) return sum;
      return sum.plus(decimal(snapshot.amount, "Charge amount"));
    }, new Decimal(0));
    const inclusiveTaxes = lineTaxes.filter((tax) => tax.calculationMethod === "INCLUSIVE");
    const inclusiveServiceRateTotal = inclusiveTaxes.reduce((sum, tax) => sum.plus(decimal(tax.rate, `Tax "${tax.name}"`)), new Decimal(0));
    const inclusiveChargeRateTotal = inclusiveTaxes
      .filter((tax) => tax.appliesToCharges)
      .reduce((sum, tax) => sum.plus(decimal(tax.rate, `Tax "${tax.name}"`)), new Decimal(0));

    for (const tax of lineTaxes) {
      const rate = decimal(tax.rate, `Tax "${tax.name}"`);
      if (rate.isNegative() || rate.gt(100)) throw pricingError(`Tax "${tax.name}" must be between 0 and 100 percent.`);

      const serviceTaxable = line.serviceAmount;
      const chargeTaxable = tax.appliesToCharges ? taxableCharges : new Decimal(0);
      let serviceTax = new Decimal(0);
      let chargeTax = new Decimal(0);
      if (tax.calculationMethod === "INCLUSIVE") {
        serviceTax = rounded(serviceTaxable.mul(rate).div(new Decimal(100).plus(inclusiveServiceRateTotal)), fractionDigits);
        if (tax.appliesToCharges) {
          chargeTax = rounded(chargeTaxable.mul(rate).div(new Decimal(100).plus(inclusiveChargeRateTotal)), fractionDigits);
        }
      } else if (tax.calculationMethod === "EXCLUSIVE") {
        serviceTax = rounded(serviceTaxable.mul(rate).div(100), fractionDigits);
        chargeTax = rounded(chargeTaxable.mul(rate).div(100), fractionDigits);
        line.totalAmount = line.totalAmount.plus(serviceTax).plus(chargeTax);
      } else {
        throw pricingError(`Tax "${tax.name}" has an unsupported calculation method.`);
      }

      const amount = serviceTax.plus(chargeTax);
      line.taxAmount = line.taxAmount.plus(amount);
      line.taxSnapshots.push({
        id: tax.id,
        name: tax.name,
        rate: rate.toString(),
        calculationMethod: tax.calculationMethod,
        taxableServiceAmount: serviceTaxable.toFixed(fractionDigits),
        taxableChargeAmount: chargeTaxable.toFixed(fractionDigits),
        amount: amount.toFixed(fractionDigits),
        appliesToCharges: Boolean(tax.appliesToCharges),
      });
    }

    line.totalAmount = line.totalAmount
      .plus(line.serviceAmount)
      .plus(line.chargeAmount);
  }

  const serviceAmount = serviceLines.reduce((sum, line) => sum.plus(line.serviceAmount), new Decimal(0));
  const chargeAmount = serviceLines.reduce((sum, line) => sum.plus(line.chargeAmount), new Decimal(0));
  const taxAmount = serviceLines.reduce((sum, line) => sum.plus(line.taxAmount), new Decimal(0));
  const totalAmount = serviceLines.reduce((sum, line) => sum.plus(line.totalAmount), new Decimal(0));

  return {
    currencyCode,
    paymentChannel,
    serviceAmount: toAmount(serviceAmount, fractionDigits),
    chargeAmount: toAmount(chargeAmount, fractionDigits),
    taxAmount: toAmount(taxAmount, fractionDigits),
    totalAmount: toAmount(totalAmount, fractionDigits),
    services: serviceLines.map((line) => ({
      serviceId: line.serviceId,
      name: line.name,
      serviceAmount: toAmount(line.serviceAmount, fractionDigits),
      chargeAmount: toAmount(line.chargeAmount, fractionDigits),
      taxAmount: toAmount(line.taxAmount, fractionDigits),
      totalAmount: toAmount(line.totalAmount, fractionDigits),
      chargeSnapshots: line.chargeSnapshots,
      taxSnapshots: line.taxSnapshots,
    })),
  };
}

export function serializePricingSnapshots(pricingService) {
  return {
    chargeSnapshots: pricingService.chargeSnapshots.map(({ fractionDigits: _fractionDigits, ...snapshot }) => ({
      chargeId: snapshot.id,
      name: snapshot.name,
      calculationType: snapshot.calculationType,
      rateOrValue: snapshot.rateOrValue,
      amount: snapshot.amount,
      taxable: snapshot.taxable,
      paymentChannel: snapshot.paymentChannel,
    })),
    taxSnapshots: pricingService.taxSnapshots.map((snapshot) => ({
      taxId: snapshot.id,
      name: snapshot.name,
      rate: snapshot.rate,
      calculationMethod: snapshot.calculationMethod,
      taxableServiceAmount: snapshot.taxableServiceAmount,
      taxableChargeAmount: snapshot.taxableChargeAmount,
      amount: snapshot.amount,
      appliesToCharges: snapshot.appliesToCharges,
    })),
  };
}

export function getBookingPricingLine(pricing, serviceId) {
  const line = pricing.services.find((service) => service.serviceId === serviceId);
  if (!line) throw pricingError("Unable to find the calculated service price.");
  return line;
}

export function getBookingPricingFields(pricing, line) {
  return {
    pricingCurrencyCode: pricing.currencyCode,
    pricingServiceAmount: line.serviceAmount.toFixed(4),
    pricingChargeAmount: line.chargeAmount.toFixed(4),
    pricingTaxAmount: line.taxAmount.toFixed(4),
    pricingTotalAmount: line.totalAmount.toFixed(4),
    pricingChannel: pricing.paymentChannel,
  };
}

export async function createBookingPricingSnapshots(transaction, bookingId, line) {
  const snapshots = serializePricingSnapshots(line);
  if (snapshots.chargeSnapshots.length) {
    await transaction.bookingChargeSnapshot.createMany({
      data: snapshots.chargeSnapshots.map((snapshot) => ({
        bookingId,
        ...snapshot,
      })),
    });
  }
  if (snapshots.taxSnapshots.length) {
    await transaction.bookingTaxSnapshot.createMany({
      data: snapshots.taxSnapshots.map((snapshot) => ({
        bookingId,
        ...snapshot,
      })),
    });
  }
}
