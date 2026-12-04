"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

export default function BusinessFormsPage() {
  const router = useRouter();
  const [business, setBusiness] = useState(null);
  const [forms, setForms] = useState([]);
  const [formsAddOn, setFormsAddOn] = useState(null);
  const [billing, setBilling] = useState(null);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [activating, setActivating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [businessResponse, addOnsResponse] = await Promise.all([
        fetch("/api/businesses/current", { cache: "no-store" }),
        fetch("/api/addons", { cache: "no-store" }),
      ]);
      const [businessData, addOnData] = await Promise.all([businessResponse.json(), addOnsResponse.json()]);
      if (!businessResponse.ok) throw new Error(businessData.error || "Unable to load business.");
      if (!addOnsResponse.ok) throw new Error(addOnData.error || "Unable to load add-on details.");
      setBusiness(businessData.vendor);
      setBilling(addOnData);
      const addon = addOnData.addOns.find((item) => item.key === "forms");
      setFormsAddOn(addon || null);
      const isAvailable = businessData.vendor?.formsAddOnAvailable || businessData.vendor?.addOns?.some((item) => item.key === "forms");
      if (isAvailable) {
        const response = await fetch(`/api/integrations/forms/businesses/${businessData.vendor.id}`, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load this business's forms.");
        setForms(data.forms || data.data?.forms || []);
      } else {
        setForms([]);
      }
    } catch (loadError) {
      setError(loadError.message || "Unable to load Forms.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openBuilder = async () => {
    setOpening(true);
    try {
      const response = await fetch("/api/integrations/forms/session", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to open the form builder.");
      const url = result.data?.url || result.url;
      if (!url) throw new Error("Form Service did not return a builder URL.");
      window.location.assign(url);
    } catch (openError) {
      setError(openError.message || "Unable to connect to Form Service.");
      setOpening(false);
    }
  };

  const activate = async () => {
    if (!formsAddOn) return;
    setActivating(true);
    try {
      const response = await fetch("/api/addons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addOnId: formsAddOn.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.needsPaymentMethod) {
          setDialogOpen(false);
          router.push(`/${business.slug}/settings?tab=billing`);
          toast.error(result.error);
          return;
        }
        throw new Error(result.error || "Unable to activate Forms.");
      }
      setDialogOpen(false);
      toast.success("Forms is now active.");
      await load();
    } catch (activationError) {
      toast.error(activationError.message);
    } finally {
      setActivating(false);
    }
  };

  const active = Boolean(business?.formsAddOnAvailable || business?.addOns?.some((item) => item.key === "forms"));
  const pending = formsAddOn?.subscription?.status === "PENDING" || formsAddOn?.subscription?.status === "FAILED";

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Loading Forms...</div>;
  return (
    <div className="space-y-6 p-4 md:p-6">
      <header>
        <h1 className="text-2xl font-semibold">Forms</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage forms created for {business?.name || "your business"}.</p>
      </header>
      {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {active ? (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div><CardTitle>Your forms</CardTitle><CardDescription>Only forms belonging to this business are shown here.</CardDescription></div>
            <Button onClick={openBuilder} disabled={opening}>{opening ? "Connecting..." : "Open Form Builder"}</Button>
          </CardHeader>
          <CardContent>
            {forms.length ? <div className="divide-y rounded-md border">
              {forms.map((form) => <div key={form.id || form._id} className="flex items-center justify-between gap-3 p-4">
                <div><p className="font-medium">{form.name || form.title || "Untitled form"}</p><p className="text-xs text-muted-foreground">{form.updatedAt ? `Updated ${new Date(form.updatedAt).toLocaleDateString()}` : ""}</p></div>
                <Badge variant="outline">{form.status || (form.published ? "Published" : "Draft")}</Badge>
              </div>)}
            </div> : <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">No forms have been created for this business yet.</div>}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader><CardTitle>Unlock Forms</CardTitle><CardDescription>Build and manage forms for your business.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {formsAddOn ? <>
              <p className="text-sm text-slate-600">
                {formsAddOn.isFree ? "Forms is free for all businesses." : `This feature requires the Forms add-on at $${Number(formsAddOn.monthlyPrice).toFixed(2)}/month.`}
              </p>
              {pending && <p className="text-sm text-amber-700">Activation is pending payment. Retry activation after checking your payment method.</p>}
              {formsAddOn.availableForPurchase && <Button onClick={() => setDialogOpen(true)}>{pending ? "Retry activation" : formsAddOn.isFree ? "Activate free add-on" : "Activate Forms"}</Button>}
              {!formsAddOn.availableForPurchase && <p className="text-sm text-muted-foreground">This add-on is currently unavailable for purchase.</p>}
            </> : <p className="text-sm text-muted-foreground">Forms is not currently available for your business.</p>}
          </CardContent>
        </Card>
      )}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Activate Forms?</DialogTitle><DialogDescription>Review the billing details before activating this add-on.</DialogDescription></DialogHeader>
          <div className="space-y-3 rounded-md bg-muted/50 p-4 text-sm">
            <div className="flex justify-between gap-4"><span>Prorated charge today</span><strong>${Number(formsAddOn?.isFree ? 0 : formsAddOn?.proratedAmount || 0).toFixed(2)}</strong></div>
            <div className="flex justify-between gap-4"><span>Next renewal amount</span><strong>${(Number(billing?.baseRenewalAmount || 0) + Number(formsAddOn?.isFree ? 0 : formsAddOn?.monthlyPrice || 0)).toFixed(2)}</strong></div>
            <div className="flex justify-between gap-4"><span>Next billing date</span><strong>{billing?.cycleEnd ? new Date(billing.cycleEnd).toLocaleDateString() : "Current cycle end"}</strong></div>
            <p className="text-xs text-muted-foreground">The existing subscription renewal date will not change. Your saved default payment method will be charged now for the remaining billing period.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={activate} disabled={activating}>{activating ? "Activating..." : "Confirm and activate"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
