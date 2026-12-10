import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendBusinessActivationEmail } from "@/lib/emails/sendBusinessActivationEmail";
import { createPasswordResetToken } from "@/utils/passwordReset";

const ACTIVATION_TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000;

export async function POST(request) {
  try {
    const body = await request.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }

    const user = await prisma.users.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: {
        id: true,
        email: true,
        firstname: true,
        lastname: true,
        status: true,
        role: { select: { name: true } },
        vendors: { select: { status: true } },
      },
    });

    if (
      !user ||
      user.role.name !== "VENDOR" ||
      user.status !== "INACTIVE" ||
      user.vendors?.status !== "PENDING"
    ) {
      return NextResponse.json(
        { error: "No pending business activation was found for that email." },
        { status: 404 },
      );
    }

    const { token, tokenHash } = createPasswordResetToken();
    await prisma.businessActivationToken.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + ACTIVATION_TOKEN_LIFETIME_MS),
      },
      update: {
        tokenHash,
        expiresAt: new Date(Date.now() + ACTIVATION_TOKEN_LIFETIME_MS),
        usedAt: null,
      },
    });

    await sendBusinessActivationEmail({
      email: user.email,
      name: `${user.firstname} ${user.lastname}`.trim(),
      token,
    });

    return NextResponse.json({ success: true, message: "Activation link sent." });
  } catch (error) {
    console.error("Resending business activation email failed:", error);
    return NextResponse.json(
      { error: "Unable to send the activation email. Please try again later." },
      { status: 500 },
    );
  }
}
