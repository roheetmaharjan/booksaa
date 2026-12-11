import { vendorEmailTemplate } from "@/lib/emails/emailLayout";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatMoney(value, currencyCode) {
  const amount = Number(value || 0);
  if (currencyCode === "NPR") {
    return `Rs. ${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
  }
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currencyCode || "USD" }).format(amount);
}

export function guestBookingOtpTemplate(code, businessName, vendorLogoUrl) {
  return vendorEmailTemplate(`
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a;max-width:560px;margin:auto;padding:24px">
      <h1 style="font-size:22px">Verify your email</h1>
      <p>Use this code to continue booking with ${escapeHtml(businessName)}:</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:8px">${escapeHtml(code)}</p>
      <p>This code expires in 10 minutes. If you did not request it, you can ignore this email.</p>
    </div>`, { vendorName: businessName, vendorLogoUrl });
}

export function guestBookingConfirmationTemplate({
  name,
  businessName,
  serviceName,
  professionalName,
  locationName,
  date,
  time,
  paidAmount,
  remainingBalance,
  currencyCode = "USD",
  pricingBreakdown,
  vendorLogoUrl,
}) {
  const charges = (pricingBreakdown?.chargeSnapshots || []).map((charge) => (
    `<tr><td>${escapeHtml(charge.name)}</td><td style="text-align:right">${escapeHtml(formatMoney(charge.amount, currencyCode))}</td></tr>`
  )).join("");
  const taxes = (pricingBreakdown?.taxSnapshots || []).map((tax) => (
    `<tr><td>${escapeHtml(tax.name)}${tax.calculationMethod === "INCLUSIVE" ? " (included)" : ""}</td><td style="text-align:right">${escapeHtml(formatMoney(tax.amount, currencyCode))}</td></tr>`
  )).join("");
  const pricingSummary = pricingBreakdown ? `
    <h3>Price breakdown</h3>
    <table style="width:100%;border-collapse:collapse">
      <tr><td>Service</td><td style="text-align:right">${escapeHtml(formatMoney(pricingBreakdown.serviceAmount, currencyCode))}</td></tr>
      ${charges}
      ${taxes}
      <tr style="font-weight:bold;border-top:1px solid #cbd5e1"><td>Total payable</td><td style="text-align:right">${escapeHtml(formatMoney(pricingBreakdown.totalAmount, currencyCode))}</td></tr>
      <tr><td>Amount paid</td><td style="text-align:right">${escapeHtml(formatMoney(paidAmount, currencyCode))}</td></tr>
      <tr><td>Remaining balance</td><td style="text-align:right">${escapeHtml(formatMoney(remainingBalance, currencyCode))}</td></tr>
    </table>` : "";
  return vendorEmailTemplate(`
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a;max-width:560px;margin:auto;padding:24px">
      <h1 style="font-size:22px;color:#15803d">Your appointment is confirmed</h1>
      <p>Hello ${escapeHtml(name)}, your appointment with ${escapeHtml(businessName)} is confirmed.</p>
      <p><strong>Service:</strong> ${escapeHtml(serviceName)}<br>
      <strong>Professional:</strong> ${escapeHtml(professionalName || "To be assigned")}<br>
      <strong>Location:</strong> ${escapeHtml(locationName)}<br>
      <strong>Date:</strong> ${escapeHtml(date)}<br>
      <strong>Time:</strong> ${escapeHtml(time)}</p>
      ${pricingSummary}
      ${!pricingBreakdown && paidAmount > 0 ? `<p>Deposit paid: ${escapeHtml(formatMoney(paidAmount, currencyCode))}</p>` : ""}
      <p>Thank you for booking with ${escapeHtml(businessName)}.</p>
    </div>`, { vendorName: businessName, vendorLogoUrl });
}
