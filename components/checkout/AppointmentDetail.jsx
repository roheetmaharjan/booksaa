"use client";

import { useEffect, useMemo, useState } from "react";
import { Banknote, CalendarDays, Clock3, Plus, ScanQrCode, X } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { currency } from "@/lib/appointments";
import { getCurrencySymbol } from "@/lib/vendor-currency";
import { StageBadges } from "./StageBadges";
import BookingRefundDialog from "@/components/checkout/BookingRefundDialog";

function toAmount(value) {
  const amount = Number.parseFloat(value);
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
}

function MoneyInput({ value, onChange, label, currencyCode = "USD", className = "" }) {
  return (
    <label className={`flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 focus-within:border-primary ${className}`}>
      <span className="min-w-[30px] text-center text-xs text-muted-foreground">{getCurrencySymbol(currencyCode)}</span>
      <input aria-label={label} type="number" min="0" step="0.01" inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} className="w-20 border-none bg-transparent px-0 py-1 text-right text-sm font-semibold outline-none" />
    </label>
  );
}

function SummaryRow({ label, value, children, strong = false }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${strong ? "border-t border-border pt-3" : ""}`}>
      <span className={strong ? "font-semibold text-foreground" : "text-sm text-muted-foreground"}>{label}</span>
      {children || <span className={strong ? "text-sm font-bold text-foreground" : "text-sm font-semibold"}>{value}</span>}
    </div>
  );
}

export function AppointmentDetail({
  appt,
  currencyCode = "USD",
  cashPaymentsEnabled = false,
  onClose,
  onAddService,
  onCheckout,
  onQrPaid,
  onRefundSuccess,
}) {
  const [discount, setDiscount] = useState("0");
  const [tip, setTip] = useState("0");
  const [amountPaid, setAmountPaid] = useState("0");
  const [qrPayment, setQrPayment] = useState(null);
  const [qrError, setQrError] = useState("");
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const serviceSubtotal = useMemo(() => appt.services.reduce((sum, service) => sum + Number(service.basePrice ?? service.price ?? 0), 0), [appt.services]);
  const chargeTotal = useMemo(() => appt.services.reduce((sum, service) => sum + (service.chargeSnapshots || []).reduce((total, charge) => total + Number(charge.amount || 0), 0), 0), [appt.services]);
  const taxTotal = useMemo(() => appt.services.reduce((sum, service) => sum + (service.taxSnapshots || []).reduce((total, tax) => total + Number(tax.amount || 0), 0), 0), [appt.services]);
  const subtotal = useMemo(() => appt.services.reduce((sum, service) => sum + Number(service.price || 0), 0), [appt.services]);
  const priorPaid = Number(appt.paid?.total || 0);
  const total = Math.max(0, subtotal - toAmount(discount)) + toAmount(tip);
  const amountPaidValue = toAmount(amountPaid);
  const amountDue = Math.max(0, total - priorPaid);
  const changeDue = Math.max(0, amountPaidValue - amountDue);

  useEffect(() => {
    const initialTip = Number(appt.paid?.tip || 0);
    setDiscount("0");
    setTip(String(initialTip));
    setAmountPaid(Math.max(0, subtotal + initialTip - Number(appt.paid?.total || 0)).toFixed(2));
  }, [appt.id, appt.paid?.tip, appt.paid?.total, subtotal]);

  const startQrPayment = async () => {
    setQrError("");
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/bookings/${appt.id}/qr-payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountPaid: amountPaidValue, bookingIds: appt.bookingIds }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to create QR payment.");
      const imageUrl = await QRCode.toDataURL(result.checkoutUrl, { width: 320, margin: 2 });
      setQrPayment({ ...result, imageUrl });
    } catch (error) {
      setQrError(error.message || "Unable to create QR payment.");
    }
  };

  useEffect(() => {
    if (!qrPayment) return undefined;
    const poll = async () => {
      try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/bookings/${appt.id}/qr-payment/${qrPayment.sessionId}`);
        const result = await response.json();
        if (response.ok && result.paid) {
          setQrPayment(null);
          await onQrPaid?.();
        }
      } catch (error) {
        console.error("QR payment status check failed:", error);
      }
    };
    poll();
    const timer = window.setInterval(poll, 2500);
    return () => window.clearInterval(timer);
  }, [appt.id, onQrPaid, qrPayment]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-border p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-semibold text-foreground">{appt.client}</h2>
              <StageBadges appt={appt} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{appt.phone || "No phone number"}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{appt.email || "No email address"}</p>
          </div>
          <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" onClick={onClose} aria-label="Close appointment details">
            <X className="size-4" />
          </Button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-border bg-muted/40 px-3 py-2">
            <span className="block text-[11px] text-muted-foreground">Show rate</span>
            <span className="text-sm font-bold">{appt.showRate}%</span>
          </div>
          <div className="rounded-lg border border-border bg-muted/40 px-3 py-2">
            <span className="block text-[11px] text-muted-foreground">Avg. visit</span>
            <span className="text-sm font-bold">{currency(appt.avgVisit, currencyCode)}</span>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-foreground"><CalendarDays className="size-3.5 text-muted-foreground" />Booked date</span>
          <span className="font-medium">{appt.bookedOn || "—"}</span>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Service details</h3>
            {appt.stage !== "completed" && (
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-primary" onClick={onAddService} disabled={!onAddService}>
                <Plus className="size-3.5" /> Add service
              </Button>
            )}
          </div>
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {appt.services.map((service) => (
              <div key={service.bookingId || service.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{service.name}</p>
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Clock3 className="size-3 shrink-0" /> {service.duration} min · {service.start}–{service.end}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{service.staff}</p>
                  {service.chargeSnapshots?.map((charge) => (
                    <p key={charge.id} className="mt-1 text-[11px] text-muted-foreground">{charge.name}: {currency(charge.amount, currencyCode)}</p>
                  ))}
                  {service.taxSnapshots?.map((tax) => (
                    <p key={tax.id} className="mt-1 text-[11px] text-muted-foreground">{tax.name}{tax.calculationMethod === "INCLUSIVE" ? " (included)" : ""}: {currency(tax.amount, currencyCode)}</p>
                  ))}
                </div>
                <span className="text-right text-sm font-semibold text-foreground">{currency(service.price, currencyCode)}</span>
              </div>
            ))}
          </div>
          {appt.note && <p className="mt-2 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">{appt.note}</p>}
        </section>

        <section className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
          <SummaryRow label="Services" value={currency(serviceSubtotal, currencyCode)} />
          {chargeTotal > 0 && <SummaryRow label="Service charges" value={currency(chargeTotal, currencyCode)} />}
          {taxTotal > 0 && <SummaryRow label="Taxes" value={currency(taxTotal, currencyCode)} />}
          <SummaryRow label="Discount">
            <MoneyInput label="Discount" value={discount} onChange={setDiscount} currencyCode={currencyCode} />
          </SummaryRow>
          <SummaryRow label="Deposit paid" value={`− ${currency(priorPaid, currencyCode)}`} />
          <SummaryRow label="Tip">
            <MoneyInput label="Tip" value={tip} onChange={setTip} currencyCode={currencyCode} />
          </SummaryRow>
          <SummaryRow label="Total" value={currency(total, currencyCode)} strong />
          <SummaryRow label="Amount due" value={currency(amountDue, currencyCode)} />
          {appt.stage !== "completed" && (
            <SummaryRow label="Amount paid">
              <MoneyInput label="Amount paid" value={amountPaid} onChange={setAmountPaid} currencyCode={currencyCode} />
            </SummaryRow>
          )}
          {appt.stage !== "completed" && <SummaryRow label="Change due" value={currency(changeDue, currencyCode)} />}
        </section>
      </div>

      <div className="shrink-0 space-y-2 border-t border-border bg-card p-4">
        {qrError && <p className="text-sm text-destructive">{qrError}</p>}
        {appt.stage !== "completed" ? (
          <>
            <div className={`grid gap-2 ${cashPaymentsEnabled ? "grid-cols-2" : "grid-cols-1"}`}>
              {cashPaymentsEnabled && (
                <Button type="button" variant="outline" disabled={amountPaidValue <= 0} onClick={() => onCheckout(amountPaidValue, "CASH")}>
                  <Banknote className="size-4" /> Pay by cash
                </Button>
              )}
              <Button type="button" disabled={amountPaidValue <= 0} onClick={startQrPayment}>
                <ScanQrCode className="size-4" /> Pay by card
              </Button>
            </div>
            <Button type="button" className="w-full" variant="destructive" onClick={() => setRefundDialogOpen(true)}>Cancel / refund booking</Button>
          </>
        ) : (
          <Button type="button" className="w-full" variant="outline" disabled>Completed</Button>
        )}
      </div>

      <Dialog open={Boolean(qrPayment)} onOpenChange={(open) => !open && setQrPayment(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Pay by card</DialogTitle>
            <DialogDescription>Ask {appt.client} to scan this code and complete the secure card payment.</DialogDescription>
          </DialogHeader>
          {qrPayment && (
            <>
              <img className="mx-auto size-72" src={qrPayment.imageUrl} alt={`Stripe payment QR code for ${currency(amountPaidValue, currencyCode)}`} />
              <p className="text-center text-sm font-medium">Waiting for {currency(amountPaidValue, currencyCode)} payment…</p>
            </>
          )}
        </DialogContent>
      </Dialog>
      <BookingRefundDialog
        bookingId={appt.id}
        bookingIds={appt.bookingIds || [appt.id]}
        open={refundDialogOpen}
        onOpenChange={setRefundDialogOpen}
        onComplete={onRefundSuccess}
      />
    </div>
  );
}
