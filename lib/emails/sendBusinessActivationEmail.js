import { transporter } from "@/utils/mailer";
import { booksaaEmailTemplate } from "@/lib/emails/emailLayout";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

export async function sendBusinessActivationEmail({ email, name, token }) {
  const appUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  const activationUrl = new URL("/auth/activate-business", appUrl);
  activationUrl.searchParams.set("token", token);

  await transporter.sendMail({
    from: process.env.SMTP_USER,
    to: email,
    subject: "Activate your Booksaa business account",
    text: `Hi ${name || "there"},\n\nActivate your Booksaa business account using this link:\n${activationUrl.toString()}\n\nThis link expires in 24 hours. If you did not sign up for Booksaa, you can ignore this email.`,
    html: booksaaEmailTemplate(`
      <p>Hi ${escapeHtml(name || "there")},</p>
      <p>Thanks for signing up for Booksaa. Activate your business account to start your free trial.</p>
      <p><a href="${activationUrl.toString()}" style="display:inline-block;padding:12px 20px;background:#062B3D;color:#ffffff;text-decoration:none;border-radius:6px">Activate now</a></p>
      <p>This link expires in 24 hours. If you did not sign up for Booksaa, you can ignore this email.</p>
    `),
  });
}
