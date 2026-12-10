import { NextResponse } from "next/server";
import {
  findValidToken,
  INVALID_LINK_MESSAGE,
  isPendingProfessionalInvite,
  setPasswordWithToken,
  validateNewPassword,
} from "@/lib/password-tokens";

const INVALID_INVITE = "This invitation link is invalid or has expired. Ask your business to send a new one.";

/** Loads a token only if it belongs to a professional whose invitation is still pending. */
async function findInvite(token) {
  const tokenRow = await findValidToken(token);
  if (!tokenRow || !isPendingProfessionalInvite(tokenRow.user)) return null;
  return tokenRow;
}

/** Details shown on the accept-invite page before the professional sets a password. */
export async function GET(request) {
  try {
    const token = new URL(request.url).searchParams.get("token")?.trim() || "";
    const invite = await findInvite(token);
    if (!invite) {
      return NextResponse.json({ error: INVALID_INVITE }, { status: 400 });
    }
    return NextResponse.json({
      email: invite.user.email,
      name: invite.user.professional?.name || invite.user.firstname,
      businessName: invite.user.professional?.vendor?.name || null,
    });
  } catch (error) {
    console.error("Invitation lookup failed:", error);
    return NextResponse.json({ error: INVALID_LINK_MESSAGE }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const confirmPassword = typeof body?.confirmPassword === "string" ? body.confirmPassword : "";

    const passwordError = validateNewPassword(password, confirmPassword);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    const invite = await findInvite(token);
    if (!invite) {
      return NextResponse.json({ error: INVALID_INVITE }, { status: 400 });
    }

    const accepted = await setPasswordWithToken(invite, password);
    if (!accepted) {
      return NextResponse.json({ error: INVALID_INVITE }, { status: 400 });
    }

    return NextResponse.json({ message: "Invitation accepted. You can now log in.", email: invite.user.email });
  } catch (error) {
    console.error("Accepting invitation failed:", error);
    return NextResponse.json({ error: "Unable to accept the invitation. Please try again." }, { status: 500 });
  }
}
