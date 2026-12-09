# Forms add-on integration

Booksaa provisions a vendor workspace only after the Forms add-on is active (or when a vendor with the globally free Forms feature first opens Forms). The Booksaa vendor ID is sent as `externalVendorId`, which makes repeated workspace provisioning idempotent.

Configure these server-side environment variables:

```text
FORM_SERVICE_URL=https://your-form-service.example
FORM_SERVICE_PARTNER_CLIENT_ID=...
FORM_SERVICE_PARTNER_CLIENT_SECRET=...
```

The Form Service partner API must support:

- `POST /api/v1/workspaces` with vendor details and `externalVendorId`; it returns the workspace `id`.
- `PATCH /api/v1/workspaces/<workspaceId>` with `{ status: "ACTIVE" | "SUSPENDED" }` to sync the Booksaa Forms add-on state without deleting forms or submissions.
- `GET /api/v1/forms` with `X-Company-Id: <workspaceId>` to list forms scoped to that vendor.
- `POST /api/v1/forms` with `X-Company-Id: <workspaceId>` and JSON `{ name, description }` to create a form in that vendor's workspace.
- `POST /api/v1/sessions` with `kind: "builder"` and `X-Company-Id: <workspaceId>` to return a short-lived vendor-scoped builder URL. To open a specific form, include its `formId`; Form Service verifies the form belongs to that workspace and signs the ID into the session token.
- Booksaa verifies the form belongs to the vendor workspace and redirects to the returned `/builder/session?token=...` SSO URL unchanged. Form Service completes the SSO handoff and redirects to the selected form's editor.

All calls use the configured partner Client ID/Secret. Use HTTPS in deployed environments; local development may use `http://localhost`. The Business Forms API checks the Booksaa session and its add-on entitlement before accessing the vendor workspace. Super Admins can inspect a vendor's forms from that business's detail page.

Stripe's existing webhook endpoint must have `payment_intent.succeeded` and `payment_intent.payment_failed` enabled. Run the existing auto-renewal cron regularly; it retries failed add-on payments and suspends add-ons when the business subscription expires.

Apply the Prisma migration `20261204000000_add_ons` before deploying the new application code.
