"use client";

import { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatVendorCurrency } from "@/lib/vendor-currency";

const EMPTY_CHARGE = {
  name: "",
  calculationType: "PERCENTAGE",
  value: "",
  applicationScope: "ALL_SERVICES",
  paymentChannel: "BOTH",
  taxable: false,
  active: true,
  serviceIds: [],
};
const EMPTY_TAX = {
  name: "",
  rate: "",
  calculationMethod: "EXCLUSIVE",
  applicationScope: "ALL_SERVICES",
  appliesToCharges: false,
  active: true,
  serviceIds: [],
};

function SelectField({ label, value, onChange, children, id }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
        {children}
      </select>
    </div>
  );
}

function toForm(rule, type) {
  return {
    id: rule.id,
    name: rule.name,
    ...(type === "charge"
      ? {
          calculationType: rule.calculationType,
          value: String(rule.value),
          paymentChannel: rule.paymentChannel,
          taxable: rule.taxable,
        }
      : {
          rate: String(rule.rate),
          calculationMethod: rule.calculationMethod,
          appliesToCharges: rule.appliesToCharges,
        }),
    applicationScope: rule.applicationScope,
    active: rule.active,
    serviceIds: (rule.services || []).map((service) => service.serviceId),
  };
}

function useMoneyFormatter(currencyCode) {
  return useMemo(() => new Intl.NumberFormat(undefined, { style: "currency", currency: currencyCode || "USD" }), [currencyCode]);
}

function RuleEditor({ type, rule, services, currencyCode, slug, onClose, onSaved }) {
  const [form, setForm] = useState(() => rule ? toForm(rule, type) : { ...(type === "charge" ? EMPTY_CHARGE : EMPTY_TAX) });
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const endpoint = slug ? `/api/businesses/tax-charges?slug=${encodeURIComponent(slug)}` : "/api/businesses/tax-charges";
  const previewServiceId = form.serviceIds[0] || services[0]?.id || "";

  useEffect(() => {
    if (!previewServiceId) {
      setPreview(null);
      return undefined;
    }

    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/businesses/tax-charges/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type,
            serviceId: previewServiceId,
            channel: type === "charge" && form.paymentChannel === "ONLINE" ? "ONLINE" : "IN_PERSON",
            draft: { ...form, serviceIds: form.applicationScope === "SELECTED_SERVICES" ? form.serviceIds : [] },
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to preview this rule.");
        setPreview({ pricing: data.pricing, serviceName: data.previewService.name, error: "" });
      } catch (error) {
        setPreview({ error: error.message || "Unable to preview this rule." });
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [form, previewServiceId, type]);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const toggleService = (serviceId) => update(
    "serviceIds",
    form.serviceIds.includes(serviceId)
      ? form.serviceIds.filter((id) => id !== serviceId)
      : [...form.serviceIds, serviceId],
  );

  const handleSave = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast.error("Enter a name for this rule.");
      return;
    }
    if (form.applicationScope === "SELECTED_SERVICES" && !form.serviceIds.length) {
      toast.error("Select at least one service.");
      return;
    }
    setSaving(true);
    try {
      const body = type === "charge"
        ? {
            type,
            name: form.name,
            calculationType: form.calculationType,
            value: form.value,
            applicationScope: form.applicationScope,
            paymentChannel: form.paymentChannel,
            taxable: form.taxable,
            active: form.active,
            serviceIds: form.serviceIds,
          }
        : {
            type,
            name: form.name,
            rate: form.rate,
            calculationMethod: form.calculationMethod,
            applicationScope: form.applicationScope,
            appliesToCharges: form.appliesToCharges,
            active: form.active,
            serviceIds: form.serviceIds,
          };
      const response = await fetch(form.id ? `/api/businesses/tax-charges/${form.id}?slug=${encodeURIComponent(slug || "")}` : endpoint, {
        method: form.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save this rule.");
      toast.success(`${type === "charge" ? "Service charge" : "Tax"} saved.`);
      await onSaved();
      onClose();
    } catch (error) {
      toast.error(error.message || "Unable to save this rule.");
    } finally {
      setSaving(false);
    }
  };

  const title = `${form.id ? "Edit" : "Add"} ${type === "charge" ? "service charge" : "tax"}`;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {type === "charge"
              ? "Charges are added to the booking price according to the selected services and payment channel."
              : "Configure the tax rate and whether it is included in or added to the service price. Set rates only as appropriate for your business."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor={`${type}-name`}>{type === "charge" ? "Charge name" : "Tax name"}</Label>
              <Input id={`${type}-name`} maxLength={80} value={form.name} onChange={(event) => update("name", event.target.value)} placeholder={type === "charge" ? "e.g. Booking fee" : "e.g. Sales tax"} required />
            </div>
            {type === "charge" ? (
              <>
                <SelectField id="charge-calculation" label="Calculation type" value={form.calculationType} onChange={(value) => update("calculationType", value)}>
                  <option value="PERCENTAGE">Percentage</option>
                  <option value="FIXED">Fixed amount</option>
                </SelectField>
                <div className="space-y-2">
                  <Label htmlFor="charge-value">{form.calculationType === "PERCENTAGE" ? "Rate (%)" : `Amount (${currencyCode})`}</Label>
                  <Input id="charge-value" type="number" min="0.01" max={form.calculationType === "PERCENTAGE" ? 100 : 1000000} step="0.01" value={form.value} onChange={(event) => update("value", event.target.value)} required />
                </div>
                <SelectField id="charge-channel" label="Payment channel" value={form.paymentChannel} onChange={(value) => update("paymentChannel", value)}>
                  <option value="BOTH">Online and in-person</option>
                  <option value="ONLINE">Online payments</option>
                  <option value="IN_PERSON">In-person payments</option>
                </SelectField>
                <div className="flex items-center justify-between rounded-md border px-3">
                  <Label htmlFor="charge-taxable">Taxable charge</Label>
                  <Switch id="charge-taxable" checked={form.taxable} onCheckedChange={(value) => update("taxable", value)} />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="tax-rate">Tax rate (%)</Label>
                  <Input id="tax-rate" type="number" min="0.01" max="100" step="0.01" value={form.rate} onChange={(event) => update("rate", event.target.value)} required />
                </div>
                <SelectField id="tax-method" label="Tax method" value={form.calculationMethod} onChange={(value) => update("calculationMethod", value)}>
                  <option value="EXCLUSIVE">Tax exclusive (added to price)</option>
                  <option value="INCLUSIVE">Tax inclusive (already in price)</option>
                </SelectField>
                <div className="flex items-center justify-between rounded-md border px-3 sm:col-span-2">
                  <Label htmlFor="tax-charges">Apply this tax to taxable service charges</Label>
                  <Switch id="tax-charges" checked={form.appliesToCharges} onCheckedChange={(value) => update("appliesToCharges", value)} />
                </div>
              </>
            )}
            <SelectField id={`${type}-scope`} label="Application scope" value={form.applicationScope} onChange={(value) => update("applicationScope", value)}>
              <option value="ALL_SERVICES">All services</option>
              <option value="SELECTED_SERVICES">Selected services</option>
            </SelectField>
            <div className="flex items-center justify-between rounded-md border px-3">
              <Label htmlFor={`${type}-active`}>Rule active</Label>
              <Switch id={`${type}-active`} checked={form.active} onCheckedChange={(value) => update("active", value)} />
            </div>
          </div>

          {form.applicationScope === "SELECTED_SERVICES" && (
            <fieldset className="space-y-2 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">Choose affected services</legend>
              {!services.length ? <p className="text-sm text-muted-foreground">Add a service before creating a selected-services rule.</p> : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {services.map((service) => (
                    <label key={service.id} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={form.serviceIds.includes(service.id)} onCheckedChange={() => toggleService(service.id)} />
                      <span>{service.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          )}

          <div className="rounded-lg border bg-muted/30 p-4">
            <p className="text-sm font-medium">Live price preview</p>
            {preview?.pricing ? (
              <>
                <p className="mt-1 text-sm text-muted-foreground">Example booking for {preview.serviceName}</p>
                <div className="mt-3 space-y-1 text-sm">
                  <div className="flex justify-between"><span>Service</span><span>{formatVendorCurrency(preview.pricing.serviceAmount, currencyCode)}</span></div>
                  <div className="flex justify-between"><span>Charges</span><span>{formatVendorCurrency(preview.pricing.chargeAmount, currencyCode)}</span></div>
                  <div className="flex justify-between"><span>Tax</span><span>{formatVendorCurrency(preview.pricing.taxAmount, currencyCode)}</span></div>
                  <div className="flex justify-between border-t pt-2 font-semibold"><span>Total</span><span>{formatVendorCurrency(preview.pricing.totalAmount, currencyCode)}</span></div>
                </div>
              </>
            ) : preview?.error ? (
              <p className="mt-1 text-sm text-muted-foreground">{preview.error}</p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                {previewServiceId ? "Complete the rule fields to calculate an example using the selected service." : "Add a service to preview this pricing rule."}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving..." : form.id ? "Save changes" : "Add rule"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function PricingRuleManager({ type, rules = [], services = [], currencyCode, slug, onRefresh }) {
  const [editingRule, setEditingRule] = useState(undefined);
  const [deletingRule, setDeletingRule] = useState(null);
  const [busy, setBusy] = useState(false);
  const money = useMoneyFormatter(currencyCode);
  const isCharge = type === "charge";

  const removeRule = async () => {
    if (!deletingRule) return;
    setBusy(true);
    try {
      const query = slug ? `?type=${type}&slug=${encodeURIComponent(slug)}` : `?type=${type}`;
      const response = await fetch(`/api/businesses/tax-charges/${deletingRule.id}${query}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to delete this rule.");
      toast.success(`${isCharge ? "Service charge" : "Tax"} deleted.`);
      setDeletingRule(null);
      await onRefresh();
    } catch (error) {
      toast.error(error.message || "Unable to delete this rule.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle>{isCharge ? "Service charges" : "Taxes"}</CardTitle>
            <CardDescription className="mt-1">
              {isCharge
                ? "Configure booking fees. Fixed charges apply once per booking group; percentage charges apply to each applicable service price."
                : "Configure tax rates independently. Multiple taxes are calculated on the same eligible base, without tax-on-tax compounding."}
            </CardDescription>
          </div>
          <Button type="button" onClick={() => setEditingRule(null)}><Plus className="mr-2 size-4" />Add {isCharge ? "charge" : "tax"}</Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {rules.length ? rules.map((rule) => (
            <div key={rule.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{rule.name}</p>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${rule.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{rule.active ? "Active" : "Inactive"}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {isCharge
                    ? rule.calculationType === "PERCENTAGE" ? `${rule.value}%` : money.format(Number(rule.value))
                    : `${rule.rate}% · ${rule.calculationMethod === "INCLUSIVE" ? "tax inclusive" : "tax exclusive"}`}
                  {" · "}{rule.applicationScope === "ALL_SERVICES" ? "All services" : `${rule.services?.length || 0} selected services`}
                  {isCharge && ` · ${rule.paymentChannel === "BOTH" ? "Online and in-person" : rule.paymentChannel === "ONLINE" ? "Online only" : "In-person only"}`}
                </p>
                {!isCharge && <p className="mt-1 text-xs text-muted-foreground">Tax applies to charges: {rule.appliesToCharges ? "Yes" : "No"}</p>}
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingRule(rule)}><Pencil className="mr-1 size-4" />Edit</Button>
                <Button type="button" variant="outline" size="sm" aria-label={`Delete ${rule.name}`} onClick={() => setDeletingRule(rule)}><Trash2 className="size-4" /></Button>
              </div>
            </div>
          )) : (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No {isCharge ? "service charges" : "taxes"} configured</p>
              <p className="mt-1 text-sm text-muted-foreground">Customers will not be charged any {isCharge ? "additional service fees" : "tax"} until you add an active rule.</p>
            </div>
          )}
        </CardContent>
      </Card>

      {editingRule !== undefined && (
        <RuleEditor
          key={`${type}-${editingRule?.id || "new"}`}
          type={type}
          rule={editingRule}
          services={services}
          currencyCode={currencyCode}
          slug={slug}
          onClose={() => setEditingRule(undefined)}
          onSaved={onRefresh}
        />
      )}

      <AlertDialog open={Boolean(deletingRule)} onOpenChange={(open) => !open && setDeletingRule(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deletingRule?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Existing bookings keep their saved price snapshots. This rule will no longer apply to new bookings, and services using custom rules will stop referencing it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep rule</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); removeRule(); }}>
              {busy ? "Deleting..." : "Delete rule"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
