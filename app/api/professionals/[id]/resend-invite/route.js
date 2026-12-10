import { NextResponse } from "next/server";
import { authorizeProfessionalAction } from "@/lib/team-access";
import { sendInvite } from "@/lib/professional-logins";

/** Sends a fresh invitation; earlier links stop working. */
export async function POST(request, { params }) {
  try {
    const { professional } = await authorizeProfessionalAction((await params).id, "manageProfessionals", "modify", {
      selfMessage: "You can't resend your own invitation.",
    });
    const invite = await sendInvite(professional.id);
    if (!invite.sent) {
      const pending = invite.error !== "This professional has no pending invitation.";
      return NextResponse.json({ error: invite.error }, { status: pending ? 502 : 400 });
    }
    return NextResponse.json({ inviteSent: true });
  } catch (error) {
    if (!error.status || error.status >= 500) console.error("Resend invite failed:", error);
    return NextResponse.json({ error: error.status && error.status < 500 ? error.message : "Unable to resend the invitation." }, { status: error.status || 500 });
  }
}
