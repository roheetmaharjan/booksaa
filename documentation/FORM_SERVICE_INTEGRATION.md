# Forms add-on integration

Booksaa provisions a vendor workspace only after the Forms add-on is active (or when a vendor with the globally free Forms feature first opens Forms). Workspace creation is sent with a stable idempotency key so the Form Service must return the existing workspace for repeat requests with the same Booksaa vendor ID.

Configure these server-side environment variables:

```text
FORM_SERVICE_URL=https://your-form-service.example
FORM_SERVICE_PARTNER_CLIENT_ID=...
FORM_SERVICE_PARTNER_CLIENT_SECRET=...
FORM_SERVICE_TENANT_ID=<existing white-label tenant ID>
FORM_SERVICE_VENDOR_PROVISIONING_PATH=/api/v1/partner/vendors
FORM_SERVICE_VENDOR_FORMS_PATH=/api/v1/vendors
```

The partner API must support:

- `POST /api/v1/partner/vendors` with `Idempotency-Key: booksaa-vendor-<whiteLabelId>-<vendorId>` and JSON `{ vendorId, whiteLabelId, vendorName, email, active }`.
- `PATCH /api/v1/partner/vendors/<vendorId>/access` with `{ vendorId, whiteLabelId, active }` to suspend/reactivate access without deleting forms or submissions.
- `GET /api/v1/vendors/<vendorId>/forms?whiteLabelId=<tenantId>` returning that vendor's forms only.
- `POST /api/v1/sessions` accepting `kind: "builder"` and, for vendor sessions, the vendor ID, tenant ID, name and email; it must return a short-lived URL scoped to that vendor.

All calls use the configured partner Client ID/Secret over HTTPS. The Business Forms API checks the Booksaa session and its add-on entitlement before forwarding a vendor ID. Super Admins can inspect a vendor's forms from that business's detail page.

Stripe's existing webhook endpoint must have `payment_intent.succeeded` and `payment_intent.payment_failed` enabled. Run the existing auto-renewal cron regularly; it retries failed add-on payments and suspends add-ons when the business subscription expires.

Apply the Prisma migration `20261204000000_add_ons` before deploying the new application code.
