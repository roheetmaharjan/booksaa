// Access levels a business can configure for its team, and the permissions each one carries.
// Shared by the settings UI and the API, so the two always agree on keys and defaults.

export const ACCESS_LEVELS = [
  {
    key: "OWNER",
    label: "Owner",
    description: "Gives access to all the functionality of Booksaa.",
    locked: true,
  },
  {
    key: "MANAGER",
    label: "Manager",
    description: "The person in charge of the management of the salon.",
  },
  {
    key: "ADMIN",
    label: "Admin",
    description: "The person in charge of taking appointments and cashier.",
  },
  {
    key: "PROFESSIONAL",
    label: "Professionals",
    description: "An employee of the business with limited access to customer view functionality.",
  },
];

export const ACCESS_LEVEL_KEYS = ACCESS_LEVELS.map((level) => level.key);

// Levels that can be given to a team member. Owner stays with the business account holder.
export const ASSIGNABLE_ACCESS_LEVELS = ACCESS_LEVELS.filter((level) => !level.locked);
export const DEFAULT_PROFESSIONAL_ACCESS_LEVEL = "PROFESSIONAL";

export function isAssignableAccessLevel(key) {
  return ASSIGNABLE_ACCESS_LEVELS.some((level) => level.key === key);
}

// type "switch": value is a boolean.
// type "access": value is { view, modify } limited to the listed modes; modify implies view.
export const PERMISSION_GROUPS = [
  {
    key: "calendar",
    label: "Calendar",
    permissions: [
      { key: "manageCalendar", label: "Manage Calendar", description: "Calendar configuration can be modified.", type: "access", modes: ["view", "modify"] },
      { key: "manageOwnCalendar", label: "Manage Own Calendar", description: "View and manage their own calendar.", type: "access", modes: ["view", "modify"] },
      { key: "manageOtherCalendars", label: "Manage Other Professional Calendars", description: "View and manage other employee calendars.", type: "access", modes: ["view", "modify"] },
      { key: "acceptOwnAppointments", label: "Accept Own Appointments", description: "Ability to accept their own appointments.", type: "switch" },
      { key: "acceptOtherAppointments", label: "Accept Other Professionals' Appointments", description: "Ability to accept other professionals' appointments.", type: "switch" },
    ],
  },
  {
    key: "checkout",
    label: "Checkout",
    permissions: [
      { key: "undoCheckout", label: "Undo Checkout", description: "Ability to undo checkout of appointments for which they have modify calendar rights.", type: "switch" },
      { key: "customerCheckout", label: "Customer Checkout", description: "Ability to use the checkout screen and modify customer checkouts.", type: "switch" },
      { key: "modifyDiscounts", label: "Modify Discounts", description: "Ability to give discounts to customers.", type: "switch" },
      { key: "manageRefunds", label: "Manage Refunds", description: "View and manage refunds.", type: "access", modes: ["view", "modify"] },
      { key: "invoiceManagement", label: "Invoice Management", description: "Invoices can be added, edited and deleted.", type: "access", modes: ["view", "modify"] },
    ],
  },
  {
    key: "customers",
    label: "Customer Management",
    permissions: [
      { key: "customerManagement", label: "Customer Management", description: "Customers can be edited and deleted.", type: "access", modes: ["view", "modify"] },
      { key: "customerNotes", label: "Customer Notes, SOAP Notes, Forms and Files", description: "Ability to add, manage and delete customer notes, SOAP notes, forms and files.", type: "access", modes: ["view", "modify"] },
    ],
  },
  {
    key: "forms",
    label: "Forms",
    permissions: [
      { key: "formsManagement", label: "Forms Management", description: "Forms can be added, edited and deleted.", type: "access", modes: ["view", "modify"] },
    ],
  },
  {
    key: "reports",
    label: "Reports",
    permissions: [
      { key: "runOwnReports", label: "Run Own Reports", description: "Ability to run their own reports.", type: "access", modes: ["view"] },
      { key: "runOthersReports", label: "Run Others' Reports", description: "Ability to run other team members' reports.", type: "access", modes: ["view", "modify"] },
      { key: "multiLocationReports", label: "Multiple Location Reports", description: "View multi-location business filters in all reports.", type: "access", modes: ["view"] },
      { key: "timeCardScreen", label: "Time Card Screen", description: "View and edit employee time card entries.", type: "access", modes: ["view", "modify"] },
      { key: "editOwnTimeCard", label: "Edit Own Time Card", description: "Ability to edit their own time card.", type: "access", modes: ["modify"] },
    ],
  },
];

export const PERMISSIONS = PERMISSION_GROUPS.flatMap((group) => group.permissions);
const PERMISSION_MAP = Object.fromEntries(PERMISSIONS.map((permission) => [permission.key, permission]));

const ALL = { view: true, modify: true };
const VIEW = { view: true, modify: false };
const NONE = { view: false, modify: false };

const FULL_ACCESS = Object.fromEntries(
  PERMISSIONS.map((permission) => [
    permission.key,
    permission.type === "switch" ? true : normalizeAccess(permission, ALL),
  ]),
);

export const DEFAULT_PERMISSIONS = {
  OWNER: FULL_ACCESS,
  MANAGER: { ...FULL_ACCESS },
  ADMIN: {
    manageCalendar: VIEW,
    manageOwnCalendar: ALL,
    manageOtherCalendars: ALL,
    acceptOwnAppointments: true,
    acceptOtherAppointments: true,
    undoCheckout: true,
    customerCheckout: true,
    modifyDiscounts: true,
    manageRefunds: VIEW,
    invoiceManagement: ALL,
    customerManagement: ALL,
    customerNotes: VIEW,
    formsManagement: VIEW,
    runOwnReports: VIEW,
    runOthersReports: NONE,
    multiLocationReports: NONE,
    timeCardScreen: NONE,
    editOwnTimeCard: ALL,
  },
  PROFESSIONAL: {
    manageCalendar: NONE,
    manageOwnCalendar: ALL,
    manageOtherCalendars: NONE,
    acceptOwnAppointments: true,
    acceptOtherAppointments: false,
    undoCheckout: false,
    customerCheckout: false,
    modifyDiscounts: false,
    manageRefunds: NONE,
    invoiceManagement: NONE,
    customerManagement: VIEW,
    customerNotes: VIEW,
    formsManagement: NONE,
    runOwnReports: VIEW,
    runOthersReports: NONE,
    multiLocationReports: NONE,
    timeCardScreen: NONE,
    editOwnTimeCard: NONE,
  },
};

export function getAccessLevel(key) {
  return ACCESS_LEVELS.find((level) => level.key === key) || null;
}

/** Keeps only the modes a permission supports, and makes modify imply view where view exists. */
export function normalizeAccess(permission, value) {
  const view = permission.modes.includes("view") && Boolean(value?.view || (value?.modify && permission.modes.includes("modify")));
  const modify = permission.modes.includes("modify") && Boolean(value?.modify);
  return { view, modify };
}

/** Fills in defaults for any permission missing from a stored set, and drops unknown keys. */
export function resolvePermissions(levelKey, stored) {
  if (levelKey === "OWNER") return { ...FULL_ACCESS };
  const defaults = DEFAULT_PERMISSIONS[levelKey] || {};
  const source = stored && typeof stored === "object" ? stored : {};
  return Object.fromEntries(
    PERMISSIONS.map((permission) => {
      const value = source[permission.key] !== undefined ? source[permission.key] : defaults[permission.key];
      return [
        permission.key,
        permission.type === "switch" ? Boolean(value) : normalizeAccess(permission, value),
      ];
    }),
  );
}

/** Validates a submitted permission set. Returns { permissions } or { error }. */
export function validatePermissions(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Permissions must be an object." };
  const unknown = Object.keys(input).find((key) => !PERMISSION_MAP[key]);
  if (unknown) return { error: `Unknown permission: ${unknown}.` };

  const permissions = {};
  for (const [key, value] of Object.entries(input)) {
    const permission = PERMISSION_MAP[key];
    if (permission.type === "switch") {
      if (typeof value !== "boolean") return { error: `${permission.label} must be on or off.` };
      permissions[key] = value;
      continue;
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: `${permission.label} must set view and modify.` };
    const extra = Object.keys(value).find((mode) => !["view", "modify"].includes(mode));
    if (extra) return { error: `${permission.label} has an unsupported option: ${extra}.` };
    if (Object.values(value).some((flag) => typeof flag !== "boolean")) return { error: `${permission.label} options must be true or false.` };
    permissions[key] = normalizeAccess(permission, value);
  }
  return { permissions };
}

/**
 * Checks a resolved permission set. mode is "view" or "modify" for access permissions; ignored for switches.
 * Example: hasPermission(perms, "manageRefunds", "modify")
 */
export function hasPermission(permissions, key, mode = "view") {
  const value = permissions?.[key];
  if (typeof value === "boolean") return value;
  return Boolean(value?.[mode]);
}
