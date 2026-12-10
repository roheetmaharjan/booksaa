import bcrypt from "bcrypt";
import { prisma } from "@/lib/prisma";
import { hashPasswordResetToken } from "@/utils/passwordReset";

// Shared by password reset and professional invitations. Both use PasswordResetToken.

export const INVALID_LINK_MESSAGE = "This link is invalid or has expired.";
export const MIN_PASSWORD_LENGTH = 8;

/** Returns an error message, or null when the new password is acceptable. */
export function validateNewPassword(password, confirmPassword) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password !== confirmPassword) {
    return "Passwords do not match.";
  }
  return null;
}

/** The unexpired token row for a raw token, with its user, or null. Expired rows are removed. */
export async function findValidToken(token) {
  if (!token) return null;
  const tokenHash = hashPasswordResetToken(token);
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    select: {
      userId: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          firstname: true,
          status: true,
          inviteAcceptedAt: true,
          role: { select: { name: true } },
          professional: { select: { name: true, vendor: { select: { name: true } } } },
        },
      },
    },
  });
  if (!row) return null;
  if (row.expiresAt <= new Date()) {
    await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
    return null;
  }
  return { tokenHash, ...row };
}

/** True when the user is a professional whose invitation hasn't been accepted yet. */
export function isPendingProfessionalInvite(user) {
  return user?.role?.name === "PROFESSIONAL" && user.status !== "ACTIVE" && !user.inviteAcceptedAt;
}

/**
 * Consumes the token and sets the password in one transaction. An invited professional is
 * activated too: whether they used the invitation or "Forgot password", setting a password is
 * accepting the invite. A professional whose login was turned off stays off.
 * Returns false when the token was already used or expired.
 */
export async function setPasswordWithToken(tokenRow, password) {
  const hashedPassword = await bcrypt.hash(password, 10);
  const activate = isPendingProfessionalInvite(tokenRow.user);

  return prisma.$transaction(async (transaction) => {
    const consumed = await transaction.passwordResetToken.deleteMany({
      where: { tokenHash: tokenRow.tokenHash, expiresAt: { gt: new Date() } },
    });
    if (consumed.count !== 1) return false;

    await transaction.users.update({
      where: { id: tokenRow.userId },
      data: activate
        ? { password: hashedPassword, status: "ACTIVE", inviteAcceptedAt: new Date() }
        : { password: hashedPassword },
    });
    return true;
  });
}
