import { NextResponse } from "next/server";
import { findValidToken, setPasswordWithToken, validateNewPassword } from "@/lib/password-tokens";

const INVALID_RESET_LINK = "This password reset link is invalid or has expired.";

export async function POST(request) {
  try {
    const body = await request.json();
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const confirmPassword =
      typeof body?.confirmPassword === "string" ? body.confirmPassword : "";

    if (!token) {
      return NextResponse.json({ error: INVALID_RESET_LINK }, { status: 400 });
    }

    const passwordError = validateNewPassword(password, confirmPassword);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    const tokenRow = await findValidToken(token);
    if (!tokenRow) {
      return NextResponse.json({ error: INVALID_RESET_LINK }, { status: 400 });
    }

    // Also activates a professional whose invitation was still pending.
    const updated = await setPasswordWithToken(tokenRow, password);
    if (!updated) {
      return NextResponse.json({ error: INVALID_RESET_LINK }, { status: 400 });
    }

    return NextResponse.json({ message: "Password updated successfully." });
  } catch (error) {
    console.error("Password reset failed:", error);
    return NextResponse.json(
      { error: "Unable to reset the password. Please try again." },
      { status: 500 },
    );
  }
}
