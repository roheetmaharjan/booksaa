import { NextResponse } from "next/server";
import { authorizeProfessionalAction } from "@/lib/team-access";
import { validateNewPassword } from "@/lib/password-tokens";
import { setLoginPassword } from "@/lib/professional-logins";
import { getTeamMember } from "@/lib/team-members";

/**
 * Sets a new password for a professional's login: { password, confirmPassword }.
 * Also turns the login on if it was invited or turned off, and cancels pending invite links.
 */
export async function POST(request, { params }) {
  try {
    const { professional } = await authorizeProfessionalAction((await params).id, "manageProfessionals", "modify", {
      selfMessage: "You can't set your own password here. Use Forgot password instead.",
    });
    const body = await request.json().catch(() => ({}));
    const passwordError = validateNewPassword(body.password, body.confirmPassword);
    if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });

    await setLoginPassword(professional, body.password);
    return NextResponse.json({ professional: await getTeamMember(professional.id) });
  } catch (error) {
    if (!error.status || error.status >= 500) console.error("Set password failed:", error);
    return NextResponse.json({ error: error.status && error.status < 500 ? error.message : "Unable to set the password." }, { status: error.status || 500 });
  }
}
