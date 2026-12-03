import test from "node:test";
import assert from "node:assert/strict";
import { calculateBookingPricing } from "../../lib/booking-pricing.js";

const service = (id = "service-1", price = "100") => ({
  id,
  name: id,
  price,
  pricingMode: "GLOBAL",
  chargeOverrides: [],
  taxOverrides: [],
});

test("keeps the existing service total when no charges or taxes are configured", () => {
  const result = calculateBookingPricing({
    services: [service()],
    currencyCode: "NPR",
  });

  assert.equal(result.serviceAmount, 100);
  assert.equal(result.chargeAmount, 0);
  assert.equal(result.taxAmount, 0);
  assert.equal(result.totalAmount, 100);
});

test("calculates percentage and fixed charges once for a multi-service booking", () => {
  const result = calculateBookingPricing({
    services: [service("one", "100"), service("two", "50")],
    charges: [
      { id: "percent", name: "Service fee", calculationType: "PERCENTAGE", value: "10", applicationScope: "ALL_SERVICES", paymentChannel: "BOTH", active: true },
      { id: "fixed", name: "Booking fee", calculationType: "FIXED", value: "25", applicationScope: "ALL_SERVICES", paymentChannel: "BOTH", active: true },
    ],
    currencyCode: "NPR",
    paymentChannel: "IN_PERSON",
  });

  assert.equal(result.chargeAmount, 40);
  assert.equal(result.services[0].chargeAmount, 35);
  assert.equal(result.services[1].chargeAmount, 5);
  assert.equal(result.totalAmount, 190);
});

test("extracts inclusive tax without adding it to the service price", () => {
  const result = calculateBookingPricing({
    services: [service()],
    taxes: [
      { id: "vat", name: "VAT", rate: "13", calculationMethod: "INCLUSIVE", applicationScope: "ALL_SERVICES", appliesToCharges: false, active: true },
    ],
    currencyCode: "NPR",
  });

  assert.equal(result.taxAmount, 11.5);
  assert.equal(result.totalAmount, 100);
});

test("applies exclusive tax to taxable charges when configured to do so", () => {
  const result = calculateBookingPricing({
    services: [service()],
    charges: [
      { id: "fee", name: "Service fee", calculationType: "PERCENTAGE", value: "10", applicationScope: "ALL_SERVICES", paymentChannel: "BOTH", taxable: true, active: true },
    ],
    taxes: [
      { id: "sales-tax", name: "Sales tax", rate: "5", calculationMethod: "EXCLUSIVE", applicationScope: "ALL_SERVICES", appliesToCharges: true, active: true },
    ],
    currencyCode: "USD",
  });

  assert.equal(result.chargeAmount, 10);
  assert.equal(result.taxAmount, 5.5);
  assert.equal(result.totalAmount, 115.5);
  assert.equal(result.services[0].taxSnapshots[0].taxableChargeAmount, "10.00");
});

test("limits channel-specific and custom service rules to eligible services", () => {
  const result = calculateBookingPricing({
    services: [
      service("one", "100"),
      { ...service("two", "50"), pricingMode: "CUSTOM", chargeOverrides: [{ chargeId: "selected" }] },
    ],
    charges: [
      { id: "online", name: "Online fee", calculationType: "FIXED", value: "4", applicationScope: "ALL_SERVICES", paymentChannel: "ONLINE", active: true },
      { id: "selected", name: "Custom fee", calculationType: "FIXED", value: "8", applicationScope: "SELECTED_SERVICES", services: [{ serviceId: "two" }], paymentChannel: "BOTH", active: true },
    ],
    currencyCode: "USD",
    paymentChannel: "IN_PERSON",
  });

  assert.equal(result.chargeAmount, 8);
  assert.equal(result.services[0].chargeAmount, 0);
  assert.equal(result.services[1].chargeAmount, 8);
  assert.equal(result.totalAmount, 158);
});
