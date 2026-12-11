import { getStorageImageUrl } from "@/lib/storage-view";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function getAppUrl() {
  return (process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

function emailLayout(content, header) {
  return `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff">
      <div style="padding-bottom:20px;border-bottom:1px solid #e2e8f0;margin-bottom:24px">${header}</div>
      <div>${content}</div>
      <div style="padding-top:20px;margin-top:24px;border-top:1px solid #e2e8f0;text-align:center;color:#64748b;font-size:12px">Powered by Booksaa</div>
    </div>`;
}

export function booksaaEmailTemplate(content) {
  const logoUrl = `${getAppUrl()}/logo.png`;
  return emailLayout(
    content,
    `<img src="${escapeHtml(logoUrl)}" alt="Booksaa" style="display:block;width:160px;height:auto">`,
  );
}

export function vendorEmailTemplate(content, { vendorName, vendorLogoUrl }) {
  const header = vendorLogoUrl
    ? `<img src="${escapeHtml(vendorLogoUrl)}" alt="${escapeHtml(vendorName)}" style="display:block;max-width:180px;max-height:64px;width:auto;height:auto">`
    : `<strong style="font-size:20px;color:#062B3D">${escapeHtml(vendorName)}</strong>`;
  return emailLayout(content, header);
}

export async function getVendorEmailLogoUrl(vendor) {
  if (!vendor?.image) return null;
  if (vendor.id && vendor.image.startsWith(`vendors/${vendor.id}/branding/`)) {
    return getStorageImageUrl(vendor.image, 604800);
  }
  return vendor.image;
}
