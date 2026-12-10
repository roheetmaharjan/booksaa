import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPasswordResetToken } from "@/utils/passwordReset";

export async function POST(request) {
  try {
    const body = await request.json();
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!token) {
      return NextResponse.json({ error: "Activation link is invalid or has expired." }, { status: 400 });
    }

    const activation = await prisma.$transaction(async (transaction) => {
      const tokenRow = await transaction.businessActivationToken.findUnique({
        where: { tokenHash: hashPasswordResetToken(token) },
        include: { user: { select: { id: true, email: true, status: true } } },
      });

      if (!tokenRow) return null;
      const vendor = await transaction.vendors.findUnique({
        where: { userId: tokenRow.userId },
        select: { id: true, status: true, planId: true },
      });

      if (tokenRow.usedAt) {
        return tokenRow.user.status === "ACTIVE" && ["ACTIVE", "TRIAL_ACTIVE"].includes(vendor?.status)
          ? { alreadyActivated: true, trialActive: vendor.status === "TRIAL_ACTIVE" }
          : null;
      }

      const now = new Date();
      if (
        tokenRow.expiresAt <= now ||
        tokenRow.user.status !== "INACTIVE" ||
        vendor?.status !== "PENDING"
      ) {
        return null;
      }

      const plan = await transaction.plans.findUnique({
        where: { id: vendor.planId },
        select: { trial_period: true },
      });
      if (!plan) return null;

      const trialDays = Math.max(0, Number(plan.trial_period) || 0);
      const trialEndsAt = trialDays > 0
        ? new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000)
        : null;
      const consumed = await transaction.businessActivationToken.updateMany({
        where: { id: tokenRow.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) return null;

      const vendorStatus = trialDays > 0 ? "TRIAL_ACTIVE" : "ACTIVE";
      await transaction.users.update({
        where: { id: tokenRow.userId },
        data: { status: "ACTIVE" },
      });
      await transaction.vendors.update({
        where: { id: vendor.id },
        data: { status: vendorStatus, trialEndsAt },
      });
      await transaction.vendorSubscription.updateMany({
        where: { vendorId: vendor.id, status: "PENDING" },
        data: { status: vendorStatus },
      });

      return { trialEndsAt, trialDays, trialActive: trialDays > 0 };
    });

    if (!activation) {
      return NextResponse.json(
        { error: "Activation failed. This link is invalid or has expired." },
        { status: 400 },
      );
    }

    return NextResponse.json({
      success: true,
      alreadyActivated: Boolean(activation.alreadyActivated),
      trialActive: Boolean(activation.trialActive),
      trialEndsAt: activation.trialEndsAt || null,
      trialDays: activation.trialDays || 0,
    });
  } catch (error) {
    console.error("Business account activation failed:", error);
    return NextResponse.json(
      { error: "Unable to activate your business account. Please try again." },
      { status: 500 },
    );
  }
}
