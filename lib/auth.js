import bcrypt from "bcrypt";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  AUTH_COOKIE_NAME,
  createSessionToken,
  getSessionCookieOptions,
  verifySessionToken,
} from "@/lib/auth-session";
import {
  buildProfessionalSessionFields,
  loadProfessionalContext,
  PROFESSIONAL_ROLE,
} from "@/lib/professional-session";

export function buildSessionUser(user) {
  return {
    id: user.id,
    name: user.firstname,
    email: user.email,
    role: user.role.name,
  };
}

export async function authenticateUser(identifier, password) {
  if (!identifier || !password) {
    return null;
  }

  const user = await prisma.users.findFirst({
    where: {
      OR: [{ email: identifier }, { username: identifier }],
    },
    include: {
      role: true,
    },
  });

  if (!user) {
    return null;
  }

  if (user.role.name === PROFESSIONAL_ROLE) {
    // loadProfessionalContext throws a message for the professional when the login can't be used
    // (invite pending, login turned off, profile inactive, subscription expired). Those reasons are
    // only shown after a correct password, except "invite pending": an invited professional has no
    // password yet, so the hint is the only way they learn what to do.
    const isValidPassword = await bcrypt.compare(password, user.password);
    let context;
    try {
      context = await loadProfessionalContext(user.id);
    } catch (error) {
      if (isValidPassword || error.code === "INVITE_PENDING") throw error;
      return null;
    }
    if (!isValidPassword) {
      return null;
    }
    return { ...buildSessionUser(user), ...buildProfessionalSessionFields(context.professional) };
  }

  if (user.status !== "ACTIVE") {
    throw new Error("Your account is not active. Please complete your profile.");
  }

  const isValidPassword = await bcrypt.compare(password, user.password);
  if (!isValidPassword) {
    return null;
  }

  return buildSessionUser(user);
}

export async function getSessionFromCookieStore(cookieStore) {
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function getCurrentSession() {
  return getSessionFromCookieStore(await cookies());
}

export { AUTH_COOKIE_NAME, createSessionToken, getSessionCookieOptions, verifySessionToken };
