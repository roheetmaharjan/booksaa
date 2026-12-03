import test from "node:test";
import assert from "node:assert/strict";
import { groupAppointmentsByPayment, hasScheduleOverlap, toAppointment } from "../../lib/booking-workspace.js";

function booking(id, paymentGroupId, serviceId, scheduledAt, status = "CONFIRMED") {
  return {
    id,
    paymentGroupId,
    status,
    customerId: "customer-1",
    customerName: "Rohit Maharjan",
    customerEmail: "rohit@example.com",
    customerPhone: "9800000000",
    scheduledAt,
    scheduledEnd: new Date(new Date(scheduledAt).getTime() + 30 * 60 * 1000).toISOString(),
    startTime: "08:00",
    endTime: "08:30",
    paymentAmount: 20,
    paidAmount: 0,
    service: { id: serviceId, name: serviceId, price: 20, duration: 30 },
    professional: { name: "John Doe" },
  };
}

test("groups services from one visit and exposes customer email", () => {
  const result = groupAppointmentsByPayment([
    toAppointment(booking("booking-1", "visit-1", "haircut", "2026-12-03T08:00:00.000Z")),
    toAppointment(booking("booking-2", "visit-1", "color", "2026-12-03T08:30:00.000Z")),
  ]);

  assert.equal(result.length, 1);
  assert.deepEqual(result[0].bookingIds, ["booking-1", "booking-2"]);
  assert.deepEqual(result[0].services.map((service) => service.name), ["haircut", "color"]);
  assert.equal(result[0].email, "rohit@example.com");
  assert.equal(result[0].avgVisit, 40);
});

test("does not merge separate visits for the same customer", () => {
  const result = groupAppointmentsByPayment([
    toAppointment(booking("booking-1", "visit-1", "haircut", "2026-12-03T08:00:00.000Z")),
    toAppointment(booking("booking-2", "visit-2", "haircut", "2026-12-03T10:00:00.000Z")),
  ]);

  assert.equal(result.length, 2);
});

test("omits cancelled bookings from appointment groups", () => {
  const result = groupAppointmentsByPayment([
    toAppointment(booking("booking-1", "visit-1", "haircut", "2026-12-03T08:00:00.000Z")),
    toAppointment(booking("booking-2", "visit-1", "color", "2026-12-03T08:30:00.000Z", "CANCELED")),
  ]);

  assert.equal(result.length, 1);
  assert.deepEqual(result[0].bookingIds, ["booking-1"]);
  assert.equal(result[0].services.length, 1);
});

test("detects an overlap when a booking has no stored end time", () => {
  const scheduledBooking = {
    scheduledAt: "2026-12-03T08:30:00.000Z",
    service: { duration: 45 },
  };

  assert.equal(
    hasScheduleOverlap(scheduledBooking, new Date("2026-12-03T09:00:00.000Z"), new Date("2026-12-03T09:30:00.000Z")),
    true,
  );
});

test("allows a service to begin exactly when another booking ends", () => {
  const scheduledBooking = {
    scheduledAt: "2026-12-03T08:30:00.000Z",
    scheduledEnd: "2026-12-03T09:00:00.000Z",
    service: { duration: 45 },
  };

  assert.equal(
    hasScheduleOverlap(scheduledBooking, new Date("2026-12-03T09:00:00.000Z"), new Date("2026-12-03T09:30:00.000Z")),
    false,
  );
});
