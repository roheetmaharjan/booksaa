# Vendor Pricing, Taxes, and Refund Policies

This guide describes vendor-configured service charges and taxes, their
application to bookings, and staff-managed cancellations and refunds. These
settings are configuration tools, not tax or legal compliance advice. Vendors
are responsible for choosing appropriate rates and policies for their business.

## Vendor settings

Open **Settings → Tax & Charges** in the vendor dashboard:

- **Payment Methods** reuses the existing cash, online payment, pay-at-business,
  and Stripe/eSewa provider settings.
- **Service Charges** supports active/inactive percentage or fixed charges,
  all-services or selected-services scopes, online/in-person channels, and
  taxable flags.
- **Taxes** supports multiple percentage taxes, inclusive or exclusive
  calculation, all-services or selected-services scopes, and whether a tax
  applies to taxable service charges.
- **Payment & Refund Policies** reuses deposit settings, customer
  cancellation/rescheduling preferences, the cancellation deadline, and
  editable refund tiers.

Rule names are unique within each vendor. Duplicate equivalent tax
configurations for the same scope are rejected. Inactive rules do not affect
new bookings. Deleting a rule does not remove its booking snapshot.

### Calculation rules

The shared server-side calculator in `lib/booking-pricing.js` is authoritative
for settings previews and booking amounts:

1. Percentage charges are calculated against each eligible service's configured
   price. Fixed charges are applied once per booking group, to its first
   eligible service line.
2. Service-level modes are **GLOBAL** (use vendor rules), **CUSTOM** (use only
   selected active vendor rules), and **NONE** (apply no additional charges or
   taxes when the vendor allows opt-out).
3. A charge's payment channel is checked against the booking channel. Online
   and in-person charges therefore can differ.
4. Taxes are calculated against the applicable service price and, when
   configured, taxable charges. Taxes do not compound on other taxes.
5. Exclusive tax is added to the total. Inclusive tax is extracted from the
   listed service/charge price and is shown as included; it does not increase
   the total.
6. Monetary values are rounded using the currency's standard fraction digits
   and half-up rounding. The vendor's configured currency is used.
7. Deposits are calculated from the final total, including applicable charges
   and taxes. Pay-later bookings still save their calculated total.

The calculator uses the service price currently saved in Booksaa. It does not
add a separate discount calculation.

## Booking and payment records

The server derives prices from the selected vendor, service, and active rules;
it does not accept a customer-submitted total as authoritative. The public
checkout shows a price breakdown before confirmation. Staff-created bookings
use the same calculator.

Each booking stores its currency and calculated service, charge, tax, and total
amounts. Charge and tax snapshot rows retain the applied rule names and
calculation details so later edits or deletions of vendor rules do not change
the historical booking breakdown.

Stripe deposit checkout stores a server-created pricing quote alongside the
PaymentIntent. Confirmation verifies the quote, payment amount, currency, and
booking selection before creating a booking. Repeated confirmation of the same
PaymentIntent returns the existing booking rather than creating another one.
eSewa checkout stores the calculated booking snapshot before redirecting to
the existing eSewa UAT flow. The provider receives only the amount due at
checkout, such as a configured deposit; the booking retains the full total and
remaining balance.

The saved breakdown is displayed in booking confirmation emails and the staff
appointment details. The current customer invoice model is not linked to these
booking snapshots, so this change does not add a booking invoice/PDF generator.

## Cancellation and refunds

Refund tiers use the number of hours before the booking start time. A tier
applies when its minimum-hours threshold is met; the highest eligible threshold
is used. New vendors receive editable defaults of:

| Minimum hours before booking | Suggested refund |
| ---: | ---: |
| 24 | 100% |
| 6 | 50% |
| 0 | 0% |

These are defaults, not prescribed policy. Disable the refund policy to make
the suggested refund zero. Staff initiate cancellation/refund from the
appointment details. The amount is capped at recorded, unrefunded payments;
an override requires a reason.

- Stripe card refunds are submitted to Stripe using an idempotency key.
- Cash and eSewa refunds are recorded for staff to process manually outside
  Booksaa.
- A partial refund leaves the remaining payment amount refundable. A full
  refund marks the payment refunded.
- The booking's pricing snapshots remain unchanged after cancellation or
  refund.

Refund policy suggestions do not automatically cancel bookings or issue
refunds. Customer self-service cancellation is not implemented by this flow.

## Data model and endpoints

The Prisma schema adds vendor-owned `VendorServiceCharge`, `VendorTax`, and
`RefundPolicyRule` records; service rule assignments and a service pricing
mode; immutable `BookingChargeSnapshot` and `BookingTaxSnapshot` rows; and
`PaymentRefund` and `BookingPricingQuote` records. New booking totals use
PostgreSQL `DECIMAL`; legacy booking/payment amount fields remain for
compatibility.

Vendor settings APIs use the existing settings authorization helper and scope
reads and writes to the authenticated vendor:

| Endpoint | Responsibility |
| --- | --- |
| `/api/businesses/tax-charges` | Read rules and services; create charges/taxes; save refund tiers. |
| `/api/businesses/tax-charges/[id]` | Vendor-scoped rule edit/delete. |
| `/api/businesses/tax-charges/preview` | Server-calculated draft-rule price preview. |
| `/api/public/bookings/[slug]/pricing` | Public booking price preview. |
| `/api/public/bookings/[slug]/payment-intent` | Calculate and initialize online payment using server pricing. |
| `/api/public/bookings/[slug]/confirm` | Verify payment/quote and save booking price snapshots. |
| `/api/bookings` | Calculate and save staff-created booking prices. |
| `/api/bookings/[id]/refund` | Preview policy amount and process staff cancellation/refund. |

## Database deployment

The forward-only migration is
`prisma/migrations/20261203115000_vendor_pricing_refunds/migration.sql`.
It creates the pricing, snapshot, quote, and refund tables and adds booking and
settings fields. It does not reset or delete existing data.

After backing up and reviewing the target database, deploy with:

```sh
npx prisma migrate deploy
npx prisma generate
```

For local development, use the repository's normal migration workflow; do not
use `migrate reset` on a database containing data. On Windows, stop a running
Booksaa/Next.js process if it holds Prisma's query-engine DLL and generation
fails with `EPERM`.

## Verification checklist

- [ ] Confirm vendor A cannot read or modify vendor B's rules or service assignments.
- [ ] Check no-rule, percentage, fixed, multiple-charge, inclusive-tax, and
      exclusive-tax prices in the shared calculator.
- [ ] Check selected-service and custom-service rule eligibility and both
      payment channels.
- [ ] Verify deposits use the final total and pay-later bookings retain the
      same full-price breakdown.
- [ ] Verify Stripe quote/payment verification, retry idempotency, and saved
      snapshots after changing a rule.
- [ ] Verify eSewa deposit amount and snapshot through the UAT return flow.
- [ ] Verify policy boundaries, partial/full refunds, duplicate refund retries,
      and manual cash/eSewa refund recording.
- [ ] Format and validate the Prisma schema, regenerate the Prisma Client, run
      the focused pricing tests, then run the production build.

The calculator tests currently live in `tests/lib/booking-pricing.test.js`.
Payment gateway, database migration, and end-to-end refund checks require
configured test credentials and a non-production test database.
