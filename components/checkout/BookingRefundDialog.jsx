"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatVendorCurrency } from "@/lib/vendor-currency";

export default function BookingRefundDialog({ bookingId, bookingIds, open, onOpenChange, onComplete }) {
  const [preview, setPreview] = useState(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const query = useMemo(() => {
    const params = new URLSearchParams();
    bookingIds.forEach((id) => params.append("bookingIds", id));
    return params.toString();
  }, [bookingIds]);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setError("");
    fetch(`/api/bookings/${bookingId}/refund?${query}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load refund details.");
        if (active) {
          setPreview(result);
          setAmount(String(result.suggestedAmount));
        }
      })
      .catch((fetchError) => {
        if (active) setError(fetchError.message || "Unable to load refund details.");
      });
    return () => { active = false; };
  }, [bookingId, open, query]);

  const submit = async (event) => {
    event.preventDefault();
    if (!reason.trim()) {
      setError("Enter a reason for cancelling this booking.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/bookings/${bookingId}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingIds, amount: amount === "" ? 0 : Number(amount), reason }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to cancel or refund this booking.");
      toast.success(Number(amount) > 0 ? "Booking cancelled and refund recorded." : "Booking cancelled.");
      onOpenChange(false);
      await onComplete?.();
    } catch (submitError) {
      setError(submitError.message || "Unable to cancel or refund this booking.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel booking and process refund</DialogTitle>
          <DialogDescription>Refunds are calculated from payments actually recorded. Card refunds are sent to Stripe; cash and eSewa refunds are recorded for staff to process manually.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {preview && (
          <form onSubmit={submit} className="space-y-4">
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <p>Refundable payments: <strong>{formatVendorCurrency(preview.totalRefundable, preview.currencyCode)}</strong></p>
              <p className="mt-1">Policy suggestion: <strong>{formatVendorCurrency(preview.suggestedAmount, preview.currencyCode)} ({preview.percentage}%)</strong></p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="booking-refund-amount">Refund amount</Label>
              <Input id="booking-refund-amount" type="number" min="0" max={preview.totalRefundable} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="booking-refund-reason">Cancellation / refund reason</Label>
              <Textarea id="booking-refund-reason" maxLength={500} required value={reason} onChange={(event) => setReason(event.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground">Changing the suggested amount requires a reason. The reason is saved with the cancellation and refund record.</p>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={loading} onClick={() => onOpenChange(false)}>Keep booking</Button>
              <Button type="submit" variant="destructive" disabled={loading}>{loading ? "Processing..." : "Cancel booking"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
