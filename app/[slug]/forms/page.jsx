"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export default function BusinessFormsPage() {
  const router = useRouter();
  const [business, setBusiness] = useState(null);
  const [forms, setForms] = useState([]);
  const [formsAddOn, setFormsAddOn] = useState(null);
  const [billing, setBilling] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creatingForm, setCreatingForm] = useState(false);
  const [openingFormId, setOpeningFormId] = useState("");
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [activating, setActivating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState("");
  const active = Boolean(business?.formsAddOnAvailable || business?.addOns?.some((item) => item.key === "forms"));
  const pending = formsAddOn?.subscription?.status === "PENDING" || formsAddOn?.subscription?.status === "FAILED";

  const refreshForms = useCallback(async (vendorId) => {
    if (!vendorId) return;
    const response = await fetch(`/api/integrations/forms/businesses/${vendorId}`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to load this business's forms.");
    const vendorForms = Array.isArray(data.data)
      ? data.data
      : data.forms || data.data?.forms || [];
    setForms(vendorForms);
  }, []);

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
        await refreshForms(businessData.vendor.id);
      } else {
        setForms([]);
      }
    } catch (loadError) {
      setError(loadError.message || "Unable to load Forms.");
    } finally {
      setLoading(false);
    }
  }, [refreshForms]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!business?.id || !active) return undefined;
    const refreshOnReturn = () => {
      refreshForms(business.id).catch((refreshError) => {
        setError(refreshError.message || "Unable to refresh this business's forms.");
      });
    };
    window.addEventListener("focus", refreshOnReturn);
    return () => window.removeEventListener("focus", refreshOnReturn);
  }, [active, business?.id, refreshForms]);

  const createForm = async (event) => {
    event.preventDefault();
    if (!business?.id || !formName.trim()) return;
    setCreatingForm(true);
    setError("");
    try {
      const response = await fetch(`/api/integrations/forms/businesses/${business.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: formName.trim(), description: formDescription.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to create form.");
      setFormDialogOpen(false);
      setFormName("");
      setFormDescription("");
      toast.success("Form created.");
      await refreshForms(business.id);
    } catch (createError) {
      setError(createError.message || "Unable to create form.");
    } finally {
      setCreatingForm(false);
    }
  };

  const openForm = async (form) => {
    const formId = form.id || form._id;
    if (!business?.id || !formId) {
      setError("This form cannot be opened because Form Service did not return its ID.");
      return;
    }
    setOpeningFormId(formId);
    setError("");
    try {
      const response = await fetch(
        `/api/integrations/forms/businesses/${encodeURIComponent(business.id)}/${encodeURIComponent(formId)}/session`,
        { method: "POST" },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to open this form.");
      const url = result.data?.url || result.url;
      if (!url) throw new Error("Form Service did not return a builder URL for this form.");
      window.location.assign(url);
    } catch (openError) {
      setError(openError.message || "Unable to open this form.");
      setOpeningFormId("");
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
            <Button onClick={() => setFormDialogOpen(true)}>Create new form</Button>
          </CardHeader>
          <CardContent>
            {forms.length ? <div className="divide-y rounded-md border">
              {forms.map((form) => <div key={form.id || form._id || form.name} className="flex items-center justify-between gap-3 p-4">
                <div><p className="font-medium">{form.name || form.title || "Untitled form"}</p><p className="text-xs text-muted-foreground">{form.updatedAt ? `Updated ${new Date(form.updatedAt).toLocaleDateString()}` : ""}</p></div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{form.status || (form.published ? "Published" : "Draft")}</Badge>
                  <Button size="sm" variant="outline" onClick={() => openForm(form)} disabled={!form.id && !form._id || Boolean(openingFormId)}>
                    {openingFormId === (form.id || form._id) ? "Opening..." : "Open form"}
                  </Button>
                </div>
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
      <Dialog open={formDialogOpen} onOpenChange={setFormDialogOpen}>
        <DialogContent>
          <form onSubmit={createForm} className="space-y-5">
            <DialogHeader>
              <DialogTitle>Create a form</DialogTitle>
              <DialogDescription>Enter a name and description for the new form.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="form-name" className="text-sm font-medium">Form name</label>
                <Input
                  id="form-name"
                  autoFocus
                  maxLength={200}
                  value={formName}
                  onChange={(event) => setFormName(event.target.value)}
                  placeholder="e.g. Client intake form"
                  required
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="form-description" className="text-sm font-medium">Description</label>
                <Textarea
                  id="form-description"
                  maxLength={2000}
                  value={formDescription}
                  onChange={(event) => setFormDescription(event.target.value)}
                  placeholder="What is this form for?"
                  rows={4}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormDialogOpen(false)} disabled={creatingForm}>Cancel</Button>
              <Button type="submit" disabled={creatingForm || !formName.trim()}>{creatingForm ? "Creating..." : "Create form"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
