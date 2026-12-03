"use client";

import { formatVendorCurrency } from "@/lib/vendor-currency";

export default function PriceBreakdown({ pricing, serviceName = "Service", className = "" }) {
  const line = pricing?.services?.[0];
  if (!line) return null;

  return (
    <div className={`space-y-2 border-t border-slate-200 pt-4 text-sm ${className}`}>
      <div className="flex items-center justify-between gap-4 text-slate-600">
        <span>{serviceName}</span>
        <span className="font-medium text-slate-900">{formatVendorCurrency(line.serviceAmount, pricing.currencyCode)}</span>
      </div>
      {line.chargeSnapshots.map((charge, index) => (
        <div key={`${charge.id || charge.name}-${index}`} className="flex items-center justify-between gap-4 text-slate-600">
          <span>{charge.name}</span>
          <span className="font-medium text-slate-900">{formatVendorCurrency(charge.amount, pricing.currencyCode)}</span>
        </div>
      ))}
      {line.taxSnapshots.map((tax, index) => (
        <div key={`${tax.id || tax.name}-${index}`} className="flex items-center justify-between gap-4 text-slate-600">
          <span>{tax.name}{tax.calculationMethod === "INCLUSIVE" ? " (included)" : ""}</span>
          <span className="font-medium text-slate-900">{formatVendorCurrency(tax.amount, pricing.currencyCode)}</span>
        </div>
      ))}
      <div className="flex items-baseline justify-between gap-4 border-t border-dashed border-slate-200 pt-3">
        <div>
          <span className="font-bold text-slate-900">Total amount</span>
          <p className="text-[11px] text-slate-400">Based on the business&apos;s current pricing settings</p>
        </div>
        <span className="text-xl font-black text-slate-900">{formatVendorCurrency(line.totalAmount, pricing.currencyCode)}</span>
      </div>
      {pricing.amountPaid !== undefined && (
        <div className="flex justify-between gap-4 text-slate-600">
          <span>Amount paid</span>
          <span className="font-medium text-slate-900">{formatVendorCurrency(pricing.amountPaid, pricing.currencyCode)}</span>
        </div>
      )}
      {pricing.remainingBalance !== undefined && (
        <div className="flex justify-between gap-4 text-slate-600">
          <span>Remaining balance</span>
          <span className="font-medium text-slate-900">{formatVendorCurrency(pricing.remainingBalance, pricing.currencyCode)}</span>
        </div>
      )}
    </div>
  );
}
