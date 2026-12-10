# Professional Portal — implementation plan

Status: built (steps 1–8) on 2026-12-10, tested against a local database. Not yet deployed. Decisions confirmed on 2026-12-10:

| Question | Decision |
|---|---|
| Access levels | Businesses can create **custom levels** (in addition to the 4 built-in ones) |
| Who manages the team | The business owner **and** any professional whose level has the Team permissions (Manager and Admin by default) |
| Availability | Weekly working hours **and** date-specific time off |
| Login | Optional per professional: **No login**, **Set password** or **Send invitation** |

Ground rule: reuse the existing `Professional`, `ProfessionalRole`, `AccessLevel`, `ProfessionalStatus`, `VendorAccessLevel`, `Users`/`Role` auth and `PasswordResetToken`. No parallel auth or permission system.

---

## 1. Database (one migration + backfill)

### Changed models

**`Professional`**
- `userId String? @unique` → `Users`. Null = no login. The `Users` row needs `firstname` / `lastname`: split `Professional.name` at the first space (lastname may be empty) and keep both in sync on edit.
- `accessLevelId String?` → `VendorAccessLevel` (`onDelete: Restrict`).
- `accessLevel AccessLevel` stays; always kept in sync with the assigned level's base tier.
- `services Service[]` (implicit many-to-many).
- `workingHours ProfessionalWorkingHour[]`, `timeOff ProfessionalTimeOff[]`.
- Optional audit: `createdById`, `updatedById`.

**`Service`** — `professionals Professional[]`.

**`VendorAccessLevel`** becomes the full list of a business's levels:
- add `name String`, `description String?`, `isSystem Boolean @default(false)`, `professionals Professional[]`;
- `level AccessLevel` stays and means **base tier** (where default permissions come from);
- unique key changes from `[vendorId, level]` to `[vendorId, name]`.

**`Role`** — seed a `PROFESSIONAL` row (data, not schema) in `prisma/seedSuperAdmin.js` and the migration.

### New models

```prisma
model ProfessionalWorkingHour {
  id             String       @id @default(cuid())
  professionalId String
  day            String       // "Monday" … "Sunday", as BusinessHour uses
  isWorking      Boolean      @default(false)
  startTime      String?      // "HH:mm", business time zone
  endTime        String?
  professional   Professional @relation(fields: [professionalId], references: [id], onDelete: Cascade)
  @@unique([professionalId, day])
}

model ProfessionalTimeOff {
  id             String       @id @default(cuid())
  professionalId String
  vendorId       String
  startsAt       DateTime     // UTC
  endsAt         DateTime
  allDay         Boolean      @default(false)
  reason         String?
  createdById    String?
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt
  professional   Professional @relation(fields: [professionalId], references: [id], onDelete: Cascade)
  vendor         Vendors      @relation(fields: [vendorId], references: [id], onDelete: Cascade)
  @@index([professionalId, startsAt])
}
```

`BusinessHour` is not reused for professionals: its `[locationId, day]` key and the upserts built on it would break.

One working block per day (no split shifts or breaks in this version).

### Backfill
0. `VendorAccessLevel.name` is added as nullable, filled in step 1, then made required.
1. For every business, create the 4 system `VendorAccessLevel` rows (`isSystem = true`, names Owner / Manager / Admin / Professionals). An existing override row becomes that level's system row, so customised permissions are kept.
2. Set each `Professional.accessLevelId` to the row matching its current `accessLevel`.
3. Existing professionals get `userId = null` (**No login**) and no working-hours rows (they fall back to the location's business hours, so bookings behave exactly as today).
4. `ensureSystemAccessLevels(vendorId)` creates the 4 rows for new businesses (signup) and as a fallback on first read.

---

## 2. Permissions and access levels

### New "Team" permission group (`constants/access-levels.js`)

| Permission | Modes | Manager | Admin | Professionals |
|---|---|---|---|---|
| `manageProfessionals` — list, create, edit, delete, assign services / location / level, set password, invite, remove login | view, modify | modify | modify | none |
| `manageWorkingHours` — other professionals' hours and time off | view, modify | modify | modify | none |
| `manageAccessLevels` — create, edit, delete levels | view, modify | modify | view | none |

Owner always has everything. The existing `resolvePermissions` fills these defaults into stored sets that predate them.

### Rules per level

| | Owner | Built-in | Custom |
|---|---|---|---|
| View | yes | yes | yes |
| Edit permissions | no (full access) | yes | yes |
| Rename / description | no | no | yes |
| Delete | no | reset to defaults only | yes, must pick a level to move its professionals to |
| Assignable | no | yes | yes |

### API (`/api/businesses/access-levels`)
- `GET` — levels with resolved permissions and member counts.
- `POST` — `{ name, description, baseLevel, permissions }`.
- `GET | PUT | DELETE /[id]` (replaces the `[level]` folder). `DELETE` body `{ reassignToId }`, done in one transaction.
- `POST /[id]/reset` — built-in levels only.
- `lib/access-levels.js` reads from the database; `constants/access-levels.js` `ACCESS_LEVELS` become the built-in templates.

---

## 3. Authentication

- **Login state is separate from `Professional.status`.** `status` (ACTIVE / INACTIVE / PENDING) stays the owner's switch for whether the professional works and can be booked. Login state is derived:
  - **No login** — `userId` null;
  - **Invited** — `Users.status = INACTIVE`, invitation not accepted yet;
  - **Active** — `Users.status = ACTIVE`;
  - **Disabled** — login removed but the `Users` row had to be kept (see "Remove login" in section 4).
  Add `inviteAcceptedAt DateTime?` to `Users` so the two inactive states can be told apart.
- A professional can sign in only when `Users.status` and `Professional.status` are both `ACTIVE` and the business subscription has not expired. `authenticateUser` currently answers every inactive account with "Please complete your profile"; professionals get their own messages instead ("Your invitation hasn't been accepted yet", "Your login has been turned off. Contact your business").
- `buildSessionUser` adds `professionalId`, `vendorId`, `vendorSlug`, `accessLevelId` for role `PROFESSIONAL`. Login redirects them to `/professional`. The business time zone comes from `VendorSettings.timeZone`.
- `getProfessionalSession()` reloads the professional, its level and the business subscription state on every portal request, so deleting, deactivating, removing login, changing a level or the subscription expiring takes effect immediately (the cookie lives 1 hour).
- Middleware:
  - `/professional/*` → role `PROFESSIONAL` only;
  - `PROFESSIONAL` may call `/api/auth/*`, `/api/professional-portal/*` and the team APIs in section 4 (the permission check itself lives in the route handlers);
  - `PROFESSIONAL` visiting `/[slug]/*` is redirected to `/professional`;
  - reserve `professional` as a business slug. There is no reserved-slug list today: `business-signup` uses `slugifyText(name)`, so a business called "Professional" would get a slug the portal hides. Add a reserved list (`professional`, `admin`, `auth`, `api`, `book`, `pay`, …) to signup and slug editing, and check in the migration that no existing business already uses `professional`.
- Forgot / reset password: existing pages and APIs, with two adjustments:
  - `forgot-password` deletes all of a user's tokens, so asking for a reset cancels a pending invite. That is fine, but `reset-password` must then also activate an invited professional, or they would set a password and still be unable to sign in. Only for role `PROFESSIONAL` in the Invited state, never Disabled.
  - Add a "Forgot password?" link on the login page if missing.
- Invitation: a `PasswordResetToken` with a 72-hour expiry and a new `sendProfessionalInviteEmail` (business name, **Accept invitation** button → `/auth/accept-invite?token=…`, where they set a password). `/api/auth/accept-invite` shares the token helper with `reset-password` and sets `Users.status = ACTIVE`. The legacy `Invitation` model is not used.

---

## 4. Managing professionals (owner and delegated staff)

### Authorization
`assertTeamAccess(vendorId, permission, mode)` in `lib/settings-access.js`:
- `VENDOR` owning the business and platform `ADMIN` pass, as today;
- `PROFESSIONAL` passes only for their own business, with an active account, if their level grants the permission (read from the database).

Used by `/api/professionals/*`, `/api/businesses/access-levels/*`, `/api/professional-roles`, and the location / service lists the Add Professional form needs. All other business APIs stay owner-only.

### Escalation rules (server-side, delegated staff only)
1. Cannot create, edit or assign a level that grants a permission they don't hold.
2. Cannot change their own access level or delete themselves.
3. Cannot edit, delete, reset the password of, or remove login from a professional whose level has permissions they lack.
4. Cannot edit or delete the level they are assigned to.
5. Cannot touch the Owner level or the owner account.
6. The subscription's professional limit and email uniqueness apply the same as for the owner.

### Professionals API
- `POST /api/professionals/create` adds `serviceIds[]`, `accessLevelId`, `workingHours[]` (prefilled from the location's business hours) and `loginMethod: "none" | "password" | "invite"` (+ `password` / `confirmPassword`, min 8 characters). One transaction: optional `Users` row → `Professional` → services → working hours; the invite email is sent after commit (on failure the professional is kept and shown as "Invite not sent — resend").
- `PATCH /api/professionals/[id]` — services and `accessLevelId` too; keeps `Users.email` / name in sync.
- `POST /[id]/login` — give login access later (`password` or `invite`); used for "No login" professionals, including everyone existing today.
- `DELETE /[id]/login` — remove login access. `Bookings.userId` is a required link to `Users` (whoever created the booking), so a referenced `Users` row cannot be deleted. Delete the row (and its tokens) and set `userId` null when nothing references it; otherwise mark it Disabled and keep the link. Giving login again reactivates the same row. Bookings, hours and services are untouched.
- `POST /[id]/resend-invite`, `POST /[id]/set-password`.
- `GET | PUT /[id]/working-hours`.
- `GET | POST /[id]/time-off`, `PATCH | DELETE /[id]/time-off/[timeOffId]`.
- `DELETE /[id]` also removes (or, if referenced, disables and unlinks) the linked `Users` row in the same transaction.
- Email is checked against both `Professional` and `Users`. The owner often works as a professional too; their email already has an owner login, so they can be added only as a **No login** professional, and the error says so.
- Changing the email of a professional with a login changes their sign-in email; the edit form says so.
- Changing a professional's location removes services that belong to the old location (each service has one location); the form warns before saving.
- `GET /api/professional-portal/team` — professionals, locations, services and access levels for the Team screen. It replaces the use of `/api/businesses/{vendorId}`, which returns the whole business record including payment secret keys.

### Time off rules
- End must be after start; entries for one professional may not overlap.
- All-day entries cover whole days in the business time zone (`getZonedDayBounds`).
- Existing bookings are never cancelled automatically: if confirmed or pending bookings fall inside new time off, the API returns `409` with the list; the UI shows it and saves only after the manager confirms (`force: true`).

### UI
- **AddProfessional**: services multi-select (filtered by location), access level, working hours, and **Login access**: No login / Set password / Send invitation.
- **EditProfessional**: same, plus login badge (No login / Invited / Active) with **Give login access**, **Resend invite**, **Set new password**, **Remove login access**; an **Hours** tab with weekly hours and a **Time off** list.
- **ProfessionalList**: login badge, level name, number of services.
- **Settings → Access Levels**: Create access level (name, description, based on, permission grid), System / Custom badges, member counts, delete with reassignment, reset for built-in levels.
- Components take an `apiBase` / `mode` prop so the same screens run in the owner dashboard and the portal.
- An access level without login has no effect; the form shows a hint when a "No login" professional is given a level with Team permissions.

---

## 5. Booking availability

As built (`lib/professional-availability.js`):
- A professional can be booked inside their working hours and outside their time off. Hours are their own, else the location's business hours; with neither, hours don't restrict (as before).
- `loadProfessionalSchedules`, `getWorkingWindow`, `findTimeOff`, `getUnavailableReason` (`OUTSIDE_WORKING_HOURS` | `TIME_OFF`), `checkProfessionalAvailability`, `assertProfessionalAvailable`.
- Double-booking checks were **left in each route as they were** (they carry route-specific rules such as payment groups); the library adds hours and time off on top.

Where it applies:
1. `/api/public/bookings/[slug]/availability`: slots limited to the overlap of location hours and the professional's hours; slots during time off shown as unavailable.
2. `/api/public/bookings/[slug]/payment-intent`: checked before any payment starts (Stripe and eSewa).
3. `/api/public/bookings/[slug]/confirm` (pay later and Stripe): checked before and inside the transaction; a failure refunds the Stripe deposit through the existing catch.
4. `app/api/bookings/route.js` (staff): new appointments with a chosen professional, and adding a service to an appointment (the suggested professionals leave out anyone off schedule).

Deliberately not applied: confirming an **eSewa payment that was already taken** (`confirm` with eSewa data). The slot was valid when the payment started, and time off added since warns the manager about such bookings, so the booking is kept rather than expired after the customer paid.

Professionals offered for a service (`/api/public/bookings/[slug]/professionals`): once a service has professionals assigned, only they are offered; a service with nobody assigned still offers everyone at the location, so existing businesses keep working.

---

## 6. Professional Portal (`app/professional/*`)

Own layout (`ProfessionalLayoutShell`, `ProfessionalSidebar`, business name and logo); not the vendor sidebar.

| Page | Shows | API |
|---|---|---|
| Dashboard | Today's appointments, this week's count, next appointment, completed vs upcoming | `GET /api/professional-portal/dashboard` |
| My Bookings | Own bookings, upcoming / past / status filters; customer contact only with `customerManagement.view` | `GET /api/professional-portal/bookings` |
| Schedule | Day / week FullCalendar of own bookings, working hours and time off; read-only | `GET /api/professional-portal/schedule?from&to` |
| My Services | Name, duration, price (business currency), description | `GET /api/professional-portal/services` |
| Profile | Name, email, phone, role, access level (name, description, permission list), location, working hours, upcoming time off, change password | `GET /api/professional-portal/me` |
| Team* | Professional management (section 4) | team APIs |
| Access Levels* | Level management | access-level APIs |

\* Shown only when the level has `manageProfessionals` / `manageAccessLevels` with at least `view`; edit controls need `modify`.

All portal APIs take the professional from the session and never from the request.

---

## 7. Build order

1. Schema migration, backfill, role seed.
2. Auth: session fields, login redirect, middleware, `getProfessionalSession`, accept-invite.
3. Access levels: custom-level APIs and Settings UI.
4. `assertTeamAccess` and escalation rules, with tests, before any UI uses them.
5. Professional APIs: create / edit / delete, login access, invite, set password, working hours, time off, team endpoint.
6. Owner UI: Add / Edit modals, list.
7. Portal: APIs, layout and pages, then Team and Access Levels sections.
8. `lib/professional-availability.js` and the four booking paths.
9. Tests (below).

## 8. Tests

- Create with each login method; set-password login; invite accept; expired and reused invite links; password reset for a professional.
- No-login professional is bookable but cannot sign in; giving and removing login later; removing login ends an active session.
- Inactive professional or expired subscription blocks login; a subscription expiring mid-session blocks the portal.
- Invited professional who uses Forgot password instead of the invite can sign in afterwards; a Disabled one cannot.
- Removing login from a professional whose account created bookings disables it instead of failing.
- Professional cannot open `/[slug]` pages or owner-only APIs.
- Two professionals cannot see each other's bookings, services or profile through the portal APIs.
- Escalation: Admin promoting themselves, Admin editing a Manager, Admin creating a level with permissions they lack, Professional calling team APIs directly.
- Team endpoint does not return business secret keys.
- Custom level create / edit / delete with reassignment; built-in level reset; Owner level locked.
- Availability: outside working hours, all-day and partial time off, time off added while a customer is paying (confirm blocked), 409 warning for existing bookings, fallback to business hours.

## 9. Existing issues found while planning (not part of this feature)

- `GET /api/locations` has no authentication check.
- Deleting a professional who has bookings fails today (`Bookings.professionalId` foreign key) with "Cannot delete professional". The UI should suggest setting them to Inactive instead.
- `ProfessionalRole` has no `vendorId` and a platform-wide unique name, so roles added by one business appear for every business. Fixing it means adding `vendorId` to `ProfessionalRole`.
- `lib/emails/sendInviteEmail.js` hard-codes `http://localhost:3000//setup-profile` (also has a double slash). The new professional invite email builds its link from the app URL setting instead.
