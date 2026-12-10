import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { validateNewPassword } from "@/lib/password-tokens";
import { createPasswordResetToken } from "@/utils/passwordReset";
import { sendProfessionalInviteEmail } from "@/lib/emails/sendProfessionalInviteEmail";
import { getLoginState, PROFESSIONAL_ROLE } from "@/lib/professional-session";

// Login accounts for professionals: a Users row with the PROFESSIONAL role, linked by
// Professional.userId. See getLoginState for the states (NONE, INVITED, ACTIVE, DISABLED).

export const LOGIN_METHODS = ["none", "password", "invite"];
export const INVITE_LIFETIME_HOURS = 72;

function loginError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/** Users needs a first and last name; Professional has one name field. */
export function splitName(name) {
  const clean = String(name || "").trim().replace(/\s+/g, " ");
  const space = clean.indexOf(" ");
  return space === -1
    ? { firstname: clean, lastname: "" }
    : { firstname: clean.slice(0, space), lastname: clean.slice(space + 1) };
}

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

/**
 * An email may belong to one professional and one login. Checked against both tables,
 * ignoring case, so a login can always be added later.
 */
export async function assertEmailAvailable(email, { professionalId, userId } = {}, client = prisma) {
  const normalized = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw loginError("Enter a valid email address.");

  const professional = await client.professional.findFirst({
    where: { email: { equals: normalized, mode: "insensitive" }, ...(professionalId ? { id: { not: professionalId } } : {}) },
    select: { id: true },
  });
  if (professional) throw loginError("Another professional already uses this email.", 409);

  const user = await client.users.findFirst({
    where: { email: { equals: normalized, mode: "insensitive" }, ...(userId ? { id: { not: userId } } : {}) },
    select: { id: true, role: { select: { name: true } }, vendors: { select: { id: true } } },
  });
  if (user) {
    const isOwner = user.role?.name === "VENDOR" || user.vendors;
    throw loginError(
      isOwner
        ? "This email already has a Booksaa business account. Add this professional with No login, or use a different email."
        : "This email already has a Booksaa login. Use a different email.",
      409,
    );
  }
  return normalized;
}

/** Validates the login part of a create / give-login request. Returns { method, password }. */
export function parseLoginRequest({ loginMethod, method, password, confirmPassword } = {}, { allowNone = true } = {}) {
  const chosen = String(loginMethod || method || (allowNone ? "none" : "")).toLowerCase();
  if (!LOGIN_METHODS.includes(chosen) || (!allowNone && chosen === "none")) {
    throw loginError("Choose how the professional will log in: set a password or send an invitation.");
  }
  if (chosen === "password") {
    const passwordError = validateNewPassword(password, confirmPassword);
    if (passwordError) throw loginError(passwordError);
  }
  return { method: chosen, password: chosen === "password" ? password : null };
}

async function unusablePasswordHash() {
  return bcrypt.hash(randomBytes(32).toString("hex"), 10);
}

/**
 * Creates or re-enables the professional's login inside a transaction.
 * "password": active at once. "invite": inactive until the invitation is accepted.
 * Returns the Users row.
 */
export async function upsertLogin(tx, professional, { method, password }) {
  if (method === "none") return null;
  const role = await tx.role.findUnique({ where: { name: PROFESSIONAL_ROLE }, select: { id: true } });
  if (!role) throw loginError("The professional login role is not set up. Run the database migrations.", 500);

  const loginData = method === "password"
    ? { password: await bcrypt.hash(password, 10), status: "ACTIVE", inviteAcceptedAt: new Date() }
    : { password: await unusablePasswordHash(), status: "INACTIVE", inviteAcceptedAt: null };
  const { firstname, lastname } = splitName(professional.name);

  if (professional.userId) {
    await tx.passwordResetToken.deleteMany({ where: { userId: professional.userId } });
    return tx.users.update({
      where: { id: professional.userId },
      data: { ...loginData, email: normalizeEmail(professional.email), firstname, lastname },
    });
  }

  const user = await tx.users.create({
    data: {
      ...loginData,
      email: normalizeEmail(professional.email),
      firstname,
      lastname,
      phone: professional.phone || null,
      roleId: role.id,
    },
  });
  await tx.professional.update({ where: { id: professional.id }, data: { userId: user.id } });
  return user;
}

/** Replaces any pending tokens with a fresh invitation token. Returns the raw token. */
export async function createInviteToken(userId, client = prisma) {
  const { token, tokenHash } = createPasswordResetToken();
  await client.passwordResetToken.deleteMany({ where: { userId } });
  await client.passwordResetToken.create({
    data: { userId, tokenHash, expiresAt: new Date(Date.now() + INVITE_LIFETIME_HOURS * 60 * 60 * 1000) },
  });
  return token;
}

/**
 * Creates an invitation token and emails it. Never throws for a mail failure: returns
 * { sent: false, error } instead, so the professional is kept and the invite can be resent.
 */
export async function sendInvite(professionalId) {
  const professional = await prisma.professional.findUnique({
    where: { id: professionalId },
    select: { name: true, email: true, userId: true, user: { select: { status: true, inviteAcceptedAt: true } }, vendor: { select: { name: true } } },
  });
  if (!professional?.userId || getLoginState(professional.user) !== "INVITED") {
    return { sent: false, error: "This professional has no pending invitation." };
  }
  const token = await createInviteToken(professional.userId);
  try {
    await sendProfessionalInviteEmail({
      email: professional.email,
      name: professional.name,
      businessName: professional.vendor?.name,
      token,
      expiresInHours: INVITE_LIFETIME_HOURS,
    });
    return { sent: true };
  } catch (error) {
    console.error("Professional invite email failed:", error);
    return { sent: false, error: "The invitation email couldn't be sent. Try resending it." };
  }
}

/** Sets a new password for an existing login and turns it on. */
export async function setLoginPassword(professional, password) {
  if (!professional.userId) throw loginError("This professional has no login. Give them login access first.");
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: professional.userId } }),
    prisma.users.update({
      where: { id: professional.userId },
      data: { password: await bcrypt.hash(password, 10), status: "ACTIVE", inviteAcceptedAt: new Date() },
    }),
  ]);
}

/**
 * Removes a professional's login. The Users row is deleted when nothing else points to it;
 * a row that created bookings (Bookings.userId is required) is turned off instead and stays linked.
 * Returns "REMOVED" or "DISABLED".
 */
export async function removeLogin(tx, professional) {
  if (!professional.userId) return "REMOVED";
  const bookingCount = await tx.bookings.count({ where: { userId: professional.userId } });
  await tx.passwordResetToken.deleteMany({ where: { userId: professional.userId } });
  if (bookingCount > 0) {
    const user = await tx.users.findUnique({ where: { id: professional.userId }, select: { inviteAcceptedAt: true } });
    await tx.users.update({
      where: { id: professional.userId },
      data: { status: "INACTIVE", inviteAcceptedAt: user?.inviteAcceptedAt || new Date() },
    });
    return "DISABLED";
  }
  await tx.professional.update({ where: { id: professional.id }, data: { userId: null } });
  await tx.users.delete({ where: { id: professional.userId } });
  return "REMOVED";
}

/** Keeps the login's email and names in step with the professional. */
export async function syncLoginDetails(tx, professional) {
  if (!professional.userId) return;
  const { firstname, lastname } = splitName(professional.name);
  await tx.users.update({
    where: { id: professional.userId },
    data: { email: normalizeEmail(professional.email), firstname, lastname, phone: professional.phone || null },
  });
}
