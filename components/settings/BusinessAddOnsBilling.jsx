"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

export default function BusinessAddOnsBilling({ hasPaymentMethod }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const response = await fetch("/api/addons", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load add-ons.");
      setData(result);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const activate = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/addons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addOnId: selected.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.needsPaymentMethod) {
          toast.error(result.error);
          setSelected(null);
          return;
        }
        throw new Error(result.error || "Unable to activate add-on.");
      }
      toast.success(`${selected.name} is active.`);
      setSelected(null);
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const cancel = async (item) => {
    if (!window.confirm(`Cancel ${item.name}? The feature will no longer be available.`)) return;
    try {
      const response = await fetch("/api/addons", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addOnId: item.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to cancel add-on.");
      toast.success(`${item.name} was canceled.`);
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <>
      <Card className="card">
        <CardHeader><CardTitle className="card-title">Add-ons</CardTitle><CardDescription>Feature access and recurring add-on charges for your business.</CardDescription></CardHeader>
        <CardContent>
          {data && <div className="mb-4 flex flex-wrap justify-between gap-2 rounded-md bg-muted/50 p-3 text-sm">
            <span>Next renewal total: <strong>${Number(data.baseRenewalAmount || 0).toFixed(2)}</strong></span>
            <span>Billing date: <strong>{data.cycleEnd ? new Date(data.cycleEnd).toLocaleDateString() : "Not scheduled"}</strong></span>
          </div>}
          {loading ? <p className="text-sm text-muted-foreground">Loading add-ons...</p> : !data?.addOns?.length ? <p className="text-sm text-muted-foreground">No add-ons are currently available.</p> : (
            <div className="divide-y">
              {data.addOns.map((item) => {
                const status = item.isActive ? (item.isFree ? "FREE" : item.subscription?.complimentary ? "COMPLIMENTARY" : "PAID") : item.subscription?.status || "INACTIVE";
                return <div key={item.id} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2"><p className="font-medium">{item.name}</p><Badge variant="outline">{status}</Badge></div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.isFree ? "Free" : `$${Number(item.monthlyPrice).toFixed(2)} / month`}
                      {item.subscription?.activationDate ? ` · Active since ${new Date(item.subscription.activationDate).toLocaleDateString()}` : ""}
                      {item.subscription?.nextBillingDate ? ` · Next billing ${new Date(item.subscription.nextBillingDate).toLocaleDateString()}` : ""}
                    </p>
                    {item.subscription?.status === "FAILED" && <p className="mt-1 text-xs text-red-600">Most recent payment failed. Retry activation after reviewing your payment method.</p>}
                  </div>
                  {item.isActive ? item.subscription?.complimentary || item.isFree ? null : <Button size="sm" variant="outline" onClick={() => cancel(item)}>Cancel</Button> :
                    item.availableForPurchase && <Button size="sm" onClick={() => setSelected(item)}>{item.subscription?.status === "FAILED" ? "Retry payment" : "Activate"}</Button>}
                </div>;
              })}
            </div>
          )}
        </CardContent>
      </Card>
      <Card className="card">
        <CardHeader><CardTitle className="card-title">Billing History</CardTitle><CardDescription>Subscription and add-on payments for your business.</CardDescription></CardHeader>
        <CardContent>
          {!data?.paymentHistory?.length ? <p className="py-6 text-center text-sm text-muted-foreground">No billing history yet.</p> : (
            <div className="divide-y">
              {data.paymentHistory.map((payment) => <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{payment.addOnName ? `${payment.addOnName} add-on` : payment.type.replaceAll("_", " ")}</p>
                  <p className="text-xs text-muted-foreground">{payment.chargedAt ? new Date(payment.chargedAt).toLocaleDateString() : payment.nextRetryAt ? `Retry scheduled ${new Date(payment.nextRetryAt).toLocaleDateString()}` : "Payment date pending"}</p>
                  {payment.failureMessage && <p className="text-xs text-red-600">{payment.failureMessage}</p>}
                </div>
                <div className="flex items-center gap-3"><span>{payment.currency} {Number(payment.amount).toFixed(2)}</span><Badge variant="outline">{payment.status}</Badge></div>
              </div>)}
            </div>
          )}
        </CardContent>
      </Card>
      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Confirm {selected?.name} add-on</DialogTitle><DialogDescription>The current subscription renewal date will remain unchanged.</DialogDescription></DialogHeader>
          {selected && <div className="space-y-3 rounded-md bg-muted/50 p-4 text-sm">
            <div className="flex justify-between"><span>Charge today (prorated)</span><strong>${Number(selected.isFree ? 0 : selected.proratedAmount).toFixed(2)}</strong></div>
            <div className="flex justify-between"><span>Next renewal total</span><strong>${(Number(data?.baseRenewalAmount || 0) + Number(selected.isFree ? 0 : selected.monthlyPrice)).toFixed(2)}</strong></div>
            <div className="flex justify-between"><span>Next billing date</span><strong>{data?.cycleEnd ? new Date(data.cycleEnd).toLocaleDateString() : "Current cycle end"}</strong></div>
            {!hasPaymentMethod && !selected.isFree && <p className="text-xs text-amber-700">A saved payment method is required. Add one to continue.</p>}
            <p className="text-xs text-muted-foreground">Your saved default payment method will be charged immediately for the remaining days in the current cycle.</p>
          </div>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button>
            {!hasPaymentMethod && !selected?.isFree
              ? <Button onClick={() => { setSelected(null); document.getElementById("payment-methods")?.scrollIntoView({ behavior: "smooth" }); }}>Add payment method</Button>
              : <Button onClick={activate} disabled={saving}>{saving ? "Processing..." : "Confirm and activate"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
