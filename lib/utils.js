import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// Top-level paths a business slug must not take: /<slug> would be hidden by these routes.
export const RESERVED_BUSINESS_SLUGS = new Set([
  "admin", "api", "auth", "book", "business-signup", "contact", "contact-sales", "customer",
  "features", "home", "industries", "pay", "pricing", "professional", "solutions",
  "subscription-expired", "upgrade", "why-booksaa",
]);

/** Slug for a business name. A reserved slug gets "-business" appended so it can't shadow an app route. */
export function toBusinessSlug(name) {
  const slug = slugifyText(name);
  return RESERVED_BUSINESS_SLUGS.has(slug) ? `${slug}-business` : slug;
}

export function slugifyText(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
