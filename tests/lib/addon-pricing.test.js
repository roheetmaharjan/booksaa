import test from "node:test";
import assert from "node:assert/strict";

import { calculateAddonProration } from "../../lib/addon-pricing.js";

test("prorates the monthly price for the exact remaining half-cycle", () => {
  const now = new Date("2026-12-01T00:00:00.000Z");
  const result = calculateAddonProration(25, "2026-12-16T00:00:00.000Z", 30, now);

  assert.deepEqual(result, { amount: 12.5, daysRemaining: 15 });
});

test("caps the charge to one monthly price and charges nothing after cycle end", () => {
  const now = new Date("2026-12-01T00:00:00.000Z");
  assert.deepEqual(calculateAddonProration(25, "2027-01-15T00:00:00.000Z", 30, now), {
    amount: 25,
    daysRemaining: 45,
  });
  assert.deepEqual(calculateAddonProration(25, "2026-11-30T00:00:00.000Z", 30, now), {
    amount: 0,
    daysRemaining: 0,
  });
});
