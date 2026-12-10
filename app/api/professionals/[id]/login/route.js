import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeProfessionalAction } from "@/lib/team-access";
import { getLoginState } from "@/lib/professional-session";
import { assertEmailAvailable, parseLoginRequest, removeLogin, sendInvite, upsertLogin } from "@/lib/professional-logins";
import { getTeamMember } from "@/lib/team-members";

function errorResponse(error, fallback) {
  if (!error.status || error.status >= 500) console.error(fallback, error);
  return NextResponse.json({ error: error.status && error.status < 500 ? error.message : fallback }, { status: error.status || 500 });
}

/**
 * Gives a professional login access, or turns a removed one back on.
 * Body: { method: "password", password, confirmPassword } or { method: "invite" }.
 */
export async function POST(request, { params }) {
  try {
    const { professional } = await authorizeProfessionalAction((await params).id, "manageProfessionals", "modify", {
      selfMessage: "You can't change your own login here. Use Forgot password to change your password.",
    });
    const body = await request.json().catch(() => ({}));
    const login = parseLoginRequest(body, { allowNone: false });

    const user = professional.userId
      ? await prisma.users.findUnique({ where: { id: professional.userId }, select: { status: true, inviteAcceptedAt: true } })
      : null;
    if (getLoginState(user) === "ACTIVE") {
      return NextResponse.json({ error: "This professional already has an active login." }, { status: 409 });
    }
    if (!professional.email) return NextResponse.json({ error: "Add an email address before giving login access." }, { status: 400 });
    await assertEmailAvailable(professional.email, { professionalId: professional.id, userId: professional.userId || undefined });

    await prisma.$transaction((tx) => upsertLogin(tx, professional, login));
    const invite = login.method === "invite" ? await sendInvite(professional.id) : null;
    return NextResponse.json({
      professional: await getTeamMember(professional.id),
      ...(invite ? { inviteSent: invite.sent, inviteError: invite.error || null } : {}),
    });
  } catch (error) {
    return errorResponse(error, "Unable to give login access.");
  }
}

/** Removes login access. Bookings, hours and services are untouched. */
export async function DELETE(request, { params }) {
  try {
    const { professional } = await authorizeProfessionalAction((await params).id, "manageProfessionals", "modify", {
      selfMessage: "You can't remove your own login.",
    });
    if (!professional.userId) return NextResponse.json({ error: "This professional has no login." }, { status: 400 });
    const result = await prisma.$transaction((tx) => removeLogin(tx, professional));
    return NextResponse.json({ result, professional: await getTeamMember(professional.id) });
  } catch (error) {
    return errorResponse(error, "Unable to remove login access.");
  }
}
