# Booking Payment Integration

This document describes payment configuration and payment collection for
Booksaa bookings. It covers vendor-level Stripe and eSewa checkout, plus
cash/card collection from the staff checkout board.

Platform subscription billing is separate from booking payments. Do not use
platform billing credentials in a vendor's booking payment settings.

Vendor service charges, taxes, booking price snapshots, and staff refunds are
documented in
[`vendor_pricing_and_refunds.md`](./vendor_pricing_and_refunds.md).

## Supported payment methods

| Business country | Online booking provider | Currency requirement |
| --- | --- | --- |
| Nepal (`NP`) | eSewa Sandbox (UAT) | NPR |
| Australia (`AU`) | Stripe | The business's configured currency |
| United States (`US`) | Stripe | The business's configured currency |
| Other countries | No online provider | Cash or pay-at-business may still be available |

The server enforces the country/provider rules; hiding a provider in the UI is
not the only check. eSewa is sandbox-only in this integration. Live eSewa
payments are not enabled.

## Configure a business

1. In **Settings → Business**, choose the business country and currency, then
   save. Country selection suggests regional defaults, but currency remains
   editable. eSewa checkout requires both `NP` and `NPR`.
2. In **Settings → Payments**:
   - Nepal displays **eSewa Sandbox Integration**.
   - Australia and the United States display **Stripe Integration**.
   - Other countries display an unsupported-region notice.
3. Configure the provider credentials:
   - **eSewa:** Enter the UAT product code (the form defaults to `EPAYTEST`)
     and signing secret from the [eSewa ePay UAT instructions](https://developer.esewa.com.np/pages/Epay).
   - **Stripe:** Enter the vendor's publishable and secret keys. Use Stripe
     test keys for testing and live keys only for production.
4. In **Settings → Business → Payment settings**, enable **eSewa payments** or
   **Card payments** using **Online payments**. This setting must be on for
   online prepayment.
5. Configure cash acceptance separately using **Cash payments**. **Pay at
   business** is a separate booking option.
6. Configure default and per-service prepayment rules in **Settings →
   Deposits**. Add/Edit Service does not manage these payment rules.

The eSewa form confirms that credentials were saved; it does not perform a
gateway login or verify a live merchant account. The secret is not returned by
the eSewa settings GET endpoint. Do not put gateway secrets in source control,
documentation, browser code, or chat.

## Database setup

The eSewa migration adds the vendor product code and secret fields, plus
transaction UUID and reference fields on bookings. Apply existing migrations
in each environment:

```sh
# Local development
npx prisma migrate dev

# Deployment
npx prisma migrate deploy

# Regenerate the Prisma Client after schema changes
npx prisma generate
```

The vendor pricing/refund schema is deployed by
`prisma/migrations/20261203115000_vendor_pricing_refunds/migration.sql`. See the
pricing guide for the new records and behavior.

On Windows, a running Next.js process can lock Prisma's query-engine DLL and
prevent regeneration. Stop the Booksaa development server normally, then rerun
`npx prisma generate`.

## Online guest-booking flow

1. The customer selects a service and appointment, then verifies their email.
2. If the service requires a deposit or full prepayment, the checkout creates a
   provider payment:
   - **Stripe:** Booksaa creates a PaymentIntent for the required amount and
     displays Stripe Payment Element.
   - **eSewa:** Booksaa creates a pending booking, reserves the appointment for
     up to 15 minutes, signs the ePay form fields, and redirects the customer
     to the eSewa sandbox.
3. After Stripe returns success, or eSewa redirects back, the server verifies
   the gateway transaction before marking the booking paid.
4. The payment is recorded against the booking. Booking approval and
   confirmation email behavior follow the business's manual-approval and
   notification settings.

For eSewa, Booksaa signs `total_amount`, `transaction_uuid`, and `product_code`
with HMAC-SHA256. On return, it verifies the signed response and checks the
transaction with eSewa's server-side status endpoint, including the amount,
product code, and transaction UUID. A failure redirect is also checked against
the status endpoint before Booksaa decides whether the payment completed.

Expired eSewa holds are released during availability/payment requests. If a
late successful payment returns after the hold expires, Booksaa checks that
the appointment is still free before confirming it. If the slot has since
been booked, the customer is told to contact the business to arrange a refund
or another time; the integration does not automatically refund eSewa payments.

If a service does not require prepayment, the customer can confirm the booking
and pay later according to the business's configured instructions. An online
payment provider is not used for that booking.

## Staff checkout board

The staff checkout board reads the business's cash-payment setting:

- **Cash payments on:** the appointment detail panel shows **Pay by cash**.
- **Cash payments off:** that button is not shown.
- **Pay by card:** staff can create a Stripe QR checkout and the board waits
  for payment confirmation.

These in-person collection controls are separate from the provider shown on
the public guest-booking checkout.

## API and implementation map

| Endpoint or file | Responsibility |
| --- | --- |
| `GET/POST /api/businesses/esewa-setup` | Read eSewa setup status and save UAT credentials for the authorized business. |
| `GET/POST /api/businesses/stripe-setup` | Read Stripe setup status and verify/save vendor Stripe keys. |
| `GET /api/public/bookings/[slug]` | Return public booking configuration, including country and an eSewa-configured boolean; never returns the eSewa secret. |
| `POST /api/public/bookings/[slug]/payment-intent` | Enforce provider/country/currency rules and start Stripe or eSewa prepayment. |
| `POST /api/public/bookings/[slug]/confirm` | Verify payment, update booking/payment records, and send the configured confirmation email. |
| `POST /api/public/bookings/[slug]/esewa-failure` | Check eSewa status after a failure redirect and release an unpaid pending booking. |
| `GET /api/public/bookings/[slug]/availability` | Return availability and expire stale eSewa payment holds. |
| `lib/esewa.js` | Build and verify signed ePay data and define sandbox endpoints. |
| `components/settings/Payment.jsx` | Show the country-specific provider configuration UI. |
| `app/[slug]/checkout/page.jsx` | Staff checkout board and cash-payment visibility. |
| `components/checkout/AppointmentDetail.jsx` | Staff cash/card checkout controls. |

## Testing checklist

- [ ] Save country `NP` and currency `NPR`; verify Payments shows eSewa Sandbox only.
- [ ] Save UAT product code and signing secret; verify the UI reports saved
      credentials without exposing the secret on reload.
- [ ] Attempt an eSewa checkout with online payments disabled and verify it is
      rejected.
- [ ] Complete an eSewa sandbox payment and verify the booking/payment record,
      amount, and booking approval behavior.
- [ ] Try a failed or incomplete eSewa payment and verify an unpaid hold is
      released; verify a completed transaction is not incorrectly marked
      failed.
- [ ] Change country to `AU` or `US`; verify only Stripe is shown and the
      public checkout uses Stripe.
- [ ] Disable cash payments; verify **Pay by cash** is absent on staff
      checkout. Enable it and verify the button appears.
- [ ] Verify staff card QR checkout completes and refreshes the appointment.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| eSewa is not shown | The saved business country must be `NP`. |
| eSewa payment is unavailable | Confirm `onlinePaymentsEnabled`, eSewa credentials, and currency `NPR`. |
| Stripe is not shown | The country must be `AU` or `US`; verify vendor Stripe keys are saved. |
| eSewa returns an unverified payment | Check the UAT product code/signing secret and confirm the gateway status, amount, and transaction UUID match. |
| A slot remains unavailable after an abandoned payment | Pending eSewa bookings are held for up to 15 minutes and expire on a subsequent availability/payment request. |
| A successful late payment cannot confirm | The slot may have been booked after the hold expired. Contact the business for a refund or alternate appointment. |
| Prisma Client generation fails on Windows | Stop the running Booksaa Next.js development server to release the query-engine DLL, then rerun `npx prisma generate`. |
