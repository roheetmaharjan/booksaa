import { transporter } from "@/utils/mailer";
import { booksaaEmailTemplate } from "@/lib/emails/emailLayout";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

/** Invitation for a professional to set a password and use the Booksaa professional portal. */
export async function sendProfessionalInviteEmail({ email, name, businessName, token, expiresInHours }) {
  const appUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  const acceptUrl = new URL("/auth/accept-invite", appUrl);
  acceptUrl.searchParams.set("token", token);
  const business = businessName || "Your business";

  await transporter.sendMail({
    from: process.env.SMTP_USER,
    to: email,
    subject: `${business} invited you to Booksaa`,
    text: `Hi ${name || "there"},\n\n${business} has invited you to Booksaa, where you can see your bookings, schedule and services.\n\nAccept the invitation and choose your password here (the link expires in ${expiresInHours} hours):\n${acceptUrl.toString()}\n\nIf you weren't expecting this, you can ignore this email.`,
    html: booksaaEmailTemplate(`
      <p>Hi ${escapeHtml(name || "there")},</p>
      <p><strong>${escapeHtml(business)}</strong> has invited you to Booksaa, where you can see your bookings, schedule and services.</p>
      <p><a href="${acceptUrl.toString()}" style="display:inline-block;padding:12px 20px;background:#062B3D;color:#ffffff;text-decoration:none;border-radius:6px">Accept invitation</a></p>
      <p>You'll choose your password after accepting. This link expires in ${expiresInHours} hours.</p>
      <p>If you weren't expecting this, you can ignore this email.</p>
    `),
  });
}
