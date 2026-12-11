"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Search, Wand2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dataTableClass, tableFrameClass, TableFrame } from "@/components/common/DataTable";
import { SettingSwitch } from "@/components/settings/BusinessSettingsForm";

const RULE_LABELS = {
  pay_later: "Pay later",
  deposit: "Deposit",
  full: "Full prepayment",
};

const ALL_LOCATIONS = "__all__";

// Mirrors getEffectivePaymentRequirement in lib/booking-deposit.js: a service with a
// deposit type is treated as a deposit service even if prepaymentType says pay_later.
function toRow(service) {
  const prepaymentType = service.prepaymentType === "full" ? "full" : service.depositType ? "deposit" : "pay_later";
  const depositType = service.depositType === "fixed" ? "fixed" : "percentage";
  return {
    prepaymentType,
    depositType,
    depositValue: prepaymentType === "deposit" && service.depositValue !== null && service.depositValue !== undefined ? String(service.depositValue) : "",
    allowPayAtBusiness: service.allowPayAtBusiness !== false,
  };
}

function rowsEqual(a, b) {
  if (!a || !b) return false;
  if (a.prepaymentType !== b.prepaymentType || a.allowPayAtBusiness !== b.allowPayAtBusiness) return false;
  if (a.prepaymentType !== "deposit") return true;
  return a.depositType === b.depositType && Number(a.depositValue) === Number(b.depositValue);
}

function validateRow(row, price) {
  if (row.prepaymentType !== "deposit") return "";
  const value = Number(row.depositValue);
  if (row.depositValue === "" || !Number.isFinite(value) || value <= 0) return "Enter a deposit greater than 0.";
  if (row.depositType === "percentage" && value > 100) return "Percentage cannot exceed 100%.";
  if (row.depositType === "fixed" && value > Number(price)) return "Deposit cannot exceed the service price.";
  return "";
}

function amountDue(row, price) {
  const servicePrice = Number(price) || 0;
  if (row.prepaymentType === "full") return servicePrice;
  if (row.prepaymentType !== "deposit") return 0;
  const value = Number(row.depositValue);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.min(servicePrice, row.depositType === "fixed" ? value : servicePrice * (value / 100));
}

function settingsEqual(a, b) {
  return Boolean(a && b)
    && a.depositsEnabled === b.depositsEnabled
    && a.defaultPrepaymentType === b.defaultPrepaymentType
    && a.defaultAllowPayAtBusiness === b.defaultAllowPayAtBusiness
    && (a.defaultDepositPercentage ?? null) === (b.defaultDepositPercentage ?? null);
}

export default function Deposits({ slug, onNavigateTab }) {
  const [services, setServices] = useState([]);
  const [rows, setRows] = useState({});
  const [savedRows, setSavedRows] = useState({});
  const [settings, setSettings] = useState(null);
  const [savedSettings, setSavedSettings] = useState(null);
  const [paymentContext, setPaymentContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [locationFilter, setLocationFilter] = useState(ALL_LOCATIONS);
  const [bulk, setBulk] = useState({ prepaymentType: "deposit", depositType: "percentage", depositValue: "" });
  const [showErrors, setShowErrors] = useState(false);

  const depositsUrl = slug ? `/api/businesses/settings/deposits?slug=${encodeURIComponent(slug)}` : "/api/businesses/settings/deposits";

  const currencyFormatter = useMemo(() => {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: paymentContext?.currencyCode || "USD" });
    } catch {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
    }
  }, [paymentContext?.currencyCode]);
  const formatMoney = (value) => currencyFormatter.format(Number(value) || 0);

  const applyServerState = (data) => {
    const nextRows = Object.fromEntries((data.services || []).map((service) => [service.id, toRow(service)]));
    setServices(data.services || []);
    setRows(nextRows);
    setSavedRows(nextRows);
    setSettings(data.settings);
    setSavedSettings(data.settings);
    setPaymentContext(data.paymentContext);
    setShowErrors(false);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(depositsUrl, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load deposit settings.");
        if (active) {
          applyServerState(data);
          setLoadError("");
        }
      })
      .catch((error) => {
        if (active) setLoadError(error.message || "Unable to load deposit settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [depositsUrl]);

  const locations = useMemo(() => {
    const byId = new Map();
    services.forEach((service) => {
      if (service.location) byId.set(service.location.id, service.location);
    });
    return [...byId.values()];
  }, [services]);

  const visibleServices = useMemo(() => {
    const term = search.trim().toLowerCase();
    return services.filter((service) => {
      if (locationFilter !== ALL_LOCATIONS && service.locationId !== locationFilter) return false;
      return !term || service.name.toLowerCase().includes(term);
    });
  }, [services, search, locationFilter]);

  const changedServiceIds = useMemo(() => services.filter((service) => !rowsEqual(rows[service.id], savedRows[service.id])).map((service) => service.id), [services, rows, savedRows]);
  const settingsChanged = !settingsEqual(settings, savedSettings);
  const changeCount = changedServiceIds.length + (settingsChanged ? 1 : 0);
  const dirty = changeCount > 0;

  const rowErrors = useMemo(() => Object.fromEntries(services.map((service) => [service.id, rows[service.id] ? validateRow(rows[service.id], service.price) : ""])), [services, rows]);
  const settingsError = settings?.defaultPrepaymentType === "deposit" && !(Number(settings?.defaultDepositPercentage) > 0)
    ? "Set a default deposit percentage to use deposits as the default rule."
    : settings?.defaultDepositPercentage !== null && settings?.defaultDepositPercentage !== undefined && (Number(settings.defaultDepositPercentage) <= 0 || Number(settings.defaultDepositPercentage) > 100)
      ? "Default deposit must be greater than 0 and at most 100%."
      : "";

  const summary = useMemo(() => {
    const counts = { pay_later: 0, deposit: 0, full: 0 };
    services.forEach((service) => {
      const rule = savedRows[service.id]?.prepaymentType;
      if (rule) counts[rule] += 1;
    });
    return counts;
  }, [services, savedRows]);

  useEffect(() => {
    if (!dirty) return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const updateRow = (id, patch) => {
    setRows((current) => {
      const next = { ...current[id], ...patch };
      if (patch.prepaymentType === "deposit" && !current[id]?.depositValue && next.depositType === "percentage" && Number(settings?.defaultDepositPercentage) > 0) {
        next.depositValue = String(settings.defaultDepositPercentage);
      }
      return { ...current, [id]: next };
    });
  };

  const updateSetting = (field, value) => setSettings((current) => ({ ...current, [field]: value }));

  const bulkError = bulk.prepaymentType === "deposit"
    ? (() => {
        const value = Number(bulk.depositValue);
        if (bulk.depositValue === "" || !Number.isFinite(value) || value <= 0) return "Enter a deposit amount.";
        if (bulk.depositType === "percentage" && value > 100) return "Percentage cannot exceed 100%.";
        return "";
      })()
    : "";

  const applyBulk = () => {
    if (bulkError || !visibleServices.length) return;
    let skipped = 0;
    setRows((current) => {
      const next = { ...current };
      visibleServices.forEach((service) => {
        if (bulk.prepaymentType === "deposit" && bulk.depositType === "fixed" && Number(bulk.depositValue) > Number(service.price)) {
          skipped += 1;
          return;
        }
        next[service.id] = {
          ...current[service.id],
          prepaymentType: bulk.prepaymentType,
          ...(bulk.prepaymentType === "deposit" ? { depositType: bulk.depositType, depositValue: String(bulk.depositValue) } : {}),
        };
      });
      return next;
    });
    const applied = visibleServices.length - skipped;
    toast.success(`Applied "${RULE_LABELS[bulk.prepaymentType]}" to ${applied} service${applied === 1 ? "" : "s"}. Review and save to confirm.`);
    if (skipped) toast.warning(`${skipped} service${skipped === 1 ? " was" : "s were"} skipped because the fixed deposit is higher than the price.`);
  };

  const discardChanges = () => {
    setRows(savedRows);
    setSettings(savedSettings);
    setShowErrors(false);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setShowErrors(true);
    const invalid = changedServiceIds.filter((id) => rowErrors[id]);
    if (invalid.length || settingsError) {
      toast.error(settingsError || `Fix ${invalid.length} service${invalid.length === 1 ? "" : "s"} with invalid deposits before saving.`);
      return;
    }

    setSaving(true);
    try {
      const body = {
        services: changedServiceIds.map((id) => {
          const row = rows[id];
          return {
            id,
            prepaymentType: row.prepaymentType,
            depositType: row.prepaymentType === "deposit" ? row.depositType : null,
            depositValue: row.prepaymentType === "deposit" ? Number(row.depositValue) : null,
            allowPayAtBusiness: row.allowPayAtBusiness,
          };
        }),
        ...(settingsChanged ? { settings } : {}),
      };
      const response = await fetch(depositsUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save deposit settings.");
      applyServerState(data);
      toast.success("Deposit settings saved.");
    } catch (error) {
      toast.error(error.message || "Unable to save deposit settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="flex min-h-64 items-center justify-center"><Loader2 className="size-6 animate-spin" aria-label="Loading deposit settings" /></div>;
  }
  if (loadError || !settings) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Deposit settings could not be loaded.</AlertTitle>
        <AlertDescription>{loadError || "Refresh this page and try again."}</AlertDescription>
      </Alert>
    );
  }

  const onlineCollectionUnavailable = paymentContext && (!paymentContext.onlinePaymentsEnabled || !paymentContext.stripeConnected);

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Deposit collection</CardTitle>
          <CardDescription>Ask customers to pay part of the price upfront when they book online. Deposits are configured per service below.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <SettingSwitch id="deposits-depositsEnabled" label="Collect deposits" description="When off, services set to Deposit are booked as pay later (or full prepayment if pay later is not allowed)." checked={settings.depositsEnabled} onCheckedChange={(value) => updateSetting("depositsEnabled", value)} />

          {onlineCollectionUnavailable && (
            <Alert className="border-amber-200 bg-amber-50 text-amber-900">
              <AlertTriangle className="size-4 text-amber-600" />
              <AlertTitle>Deposits can&apos;t be collected online yet</AlertTitle>
              <AlertDescription className="text-amber-800">
                {!paymentContext.stripeConnected ? "Connect Stripe" : "Turn on online payments"} so customers can pay deposits when booking.{" "}
                <button type="button" className="font-medium underline underline-offset-4" onClick={() => onNavigateTab?.(!paymentContext.stripeConnected ? "payments" : "business-preferences")}>
                  {!paymentContext.stripeConnected ? "Go to Payments" : "Go to Business Preferences"}
                </button>
              </AlertDescription>
            </Alert>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            {Object.entries(RULE_LABELS).map(([rule, label]) => (
              <div key={rule} className="rounded-lg border p-4">
                <p className="text-sm text-muted-foreground">{label}</p>
                <p className="text-2xl font-semibold">{summary[rule]}</p>
                <p className="text-xs text-muted-foreground">service{summary[rule] === 1 ? "" : "s"}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Defaults for new services</CardTitle>
          <CardDescription>Prefilled when you add a service. Existing services are not changed.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="deposits-defaultPrepaymentType">Default payment rule</Label>
              <Select value={settings.defaultPrepaymentType} onValueChange={(value) => updateSetting("defaultPrepaymentType", value)}>
                <SelectTrigger id="deposits-defaultPrepaymentType"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(RULE_LABELS).map(([rule, label]) => <SelectItem key={rule} value={rule}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="deposits-defaultDepositPercentage">Default deposit (%)</Label>
              <Input id="deposits-defaultDepositPercentage" type="number" min="0" max="100" step="0.1" inputMode="decimal" value={settings.defaultDepositPercentage ?? ""} onChange={(event) => updateSetting("defaultDepositPercentage", event.target.value === "" ? null : Number(event.target.value))} placeholder="e.g. 20" aria-invalid={Boolean(showErrors && settingsError)} />
              <p className="text-xs text-muted-foreground">Also prefills the percentage when you switch a service to Deposit below.</p>
            </div>
          </div>
          {settingsError && <p className="text-sm text-red-500">{settingsError}</p>}
          <SettingSwitch id="deposits-defaultAllowPayAtBusiness" label="Allow pay at business by default" description="New services let customers pay the remaining balance in person." checked={settings.defaultAllowPayAtBusiness} onCheckedChange={(value) => updateSetting("defaultAllowPayAtBusiness", value)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Service deposits</CardTitle>
          <CardDescription>Choose what customers pay at booking for each service. Changes apply to new bookings only.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {services.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded border py-8 text-center">
              <h4 className="text-lg font-bold">No services yet</h4>
              <p className="text-sm text-muted-foreground">Add services first, then set their deposits here.</p>
              <Button asChild variant="outline" size="sm"><Link href={slug ? `/${slug}/services` : "#"}>Go to services</Link></Button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3 md:flex-row md:items-center">
                <div className="relative md:max-w-xs md:flex-1">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search services" className="pl-9" aria-label="Search services" />
                </div>
                {locations.length > 1 && (
                  <Select value={locationFilter} onValueChange={setLocationFilter}>
                    <SelectTrigger className="md:w-56" aria-label="Filter by location"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_LOCATIONS}>All locations</SelectItem>
                      {locations.map((location) => <SelectItem key={location.id} value={location.id}>{location.name || location.address || "Location"}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="rounded-lg border bg-muted/30 p-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-medium"><Wand2 className="size-4" /> Quick apply to {visibleServices.length} shown service{visibleServices.length === 1 ? "" : "s"}</p>
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
                  <Select value={bulk.prepaymentType} onValueChange={(value) => setBulk((current) => ({ ...current, prepaymentType: value }))}>
                    <SelectTrigger className="sm:w-44" aria-label="Payment rule to apply"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(RULE_LABELS).map(([rule, label]) => <SelectItem key={rule} value={rule}>{label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {bulk.prepaymentType === "deposit" && (
                    <DepositInput
                      idPrefix="bulk"
                      depositType={bulk.depositType}
                      depositValue={bulk.depositValue}
                      currencyCode={paymentContext?.currencyCode}
                      onTypeChange={(value) => setBulk((current) => ({ ...current, depositType: value }))}
                      onValueChange={(value) => setBulk((current) => ({ ...current, depositValue: value }))}
                    />
                  )}
                  <Button type="button" variant="outline" onClick={applyBulk} disabled={Boolean(bulkError) || !visibleServices.length}>Apply</Button>
                </div>
              </div>

              {visibleServices.length === 0 ? (
                <p className="rounded border py-6 text-center text-sm text-muted-foreground">No services match your filters.</p>
              ) : (
                <div className={tableFrameClass}>
                  <Table className={dataTableClass}>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-48">Service</TableHead>
                        <TableHead className="min-w-40">Payment rule</TableHead>
                        <TableHead className="min-w-56">Deposit</TableHead>
                        <TableHead className="min-w-28 text-right">Due at booking</TableHead>
                        <TableHead className="min-w-28 text-center">Pay at business</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleServices.map((service) => {
                        const row = rows[service.id];
                        if (!row) return null;
                        const changed = !rowsEqual(row, savedRows[service.id]);
                        const error = showErrors || changed ? rowErrors[service.id] : "";
                        const due = amountDue(row, service.price);
                        return (
                          <TableRow key={service.id} className={changed ? "bg-primary/5" : undefined}>
                            <TableCell className="align-top">
                              <div className="flex flex-wrap items-center gap-2 font-medium">
                                {service.name}
                                {changed && <Badge variant="outline">Edited</Badge>}
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {formatMoney(service.price)}
                                {locations.length > 1 && service.location ? ` · ${service.location.name || service.location.address || "Location"}` : ""}
                              </p>
                            </TableCell>
                            <TableCell className="align-top">
                              <Select value={row.prepaymentType} onValueChange={(value) => updateRow(service.id, { prepaymentType: value })}>
                                <SelectTrigger aria-label={`Payment rule for ${service.name}`}><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  {Object.entries(RULE_LABELS).map(([rule, label]) => <SelectItem key={rule} value={rule}>{label}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell className="align-top">
                              {row.prepaymentType === "deposit" ? (
                                <div className="space-y-1">
                                  <DepositInput
                                    idPrefix={service.id}
                                    depositType={row.depositType}
                                    depositValue={row.depositValue}
                                    currencyCode={paymentContext?.currencyCode}
                                    invalid={Boolean(error)}
                                    onTypeChange={(value) => updateRow(service.id, { depositType: value })}
                                    onValueChange={(value) => updateRow(service.id, { depositValue: value })}
                                  />
                                  {error && <p className="text-xs text-red-500">{error}</p>}
                                </div>
                              ) : (
                                <span className="text-sm text-muted-foreground">{row.prepaymentType === "full" ? "Full price upfront" : "No deposit"}</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right align-top">
                              <span className="font-medium">{due === null ? "-" : formatMoney(due)}</span>
                              {row.prepaymentType === "deposit" && !settings.depositsEnabled && <p className="text-xs text-amber-600">Deposits off</p>}
                            </TableCell>
                            <TableCell className="text-center align-top">
                              <Switch checked={row.allowPayAtBusiness} onCheckedChange={(value) => updateRow(service.id, { allowPayAtBusiness: value })} aria-label={`Allow pay at business for ${service.name}`} />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-end gap-2 rounded-lg border bg-background/95 p-3 shadow-sm backdrop-blur">
        {dirty && <span className="mr-auto text-sm text-muted-foreground">{changeCount} unsaved change{changeCount === 1 ? "" : "s"}</span>}
        <Button type="button" variant="outline" onClick={discardChanges} disabled={!dirty || saving}>Discard</Button>
        <Button type="submit" disabled={!dirty || saving}>{saving && <Loader2 className="mr-2 size-4 animate-spin" />}{saving ? "Saving..." : "Save changes"}</Button>
      </div>
    </form>
  );
}

function DepositInput({ idPrefix, depositType, depositValue, currencyCode, invalid, onTypeChange, onValueChange }) {
  return (
    <div className="flex items-center gap-2">
      <Select value={depositType} onValueChange={onTypeChange}>
        <SelectTrigger className="w-28" aria-label="Deposit type" id={`${idPrefix}-deposit-type`}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="percentage">Percent</SelectItem>
          <SelectItem value="fixed">Fixed</SelectItem>
        </SelectContent>
      </Select>
      <div className="relative w-28">
        <Input
          type="number"
          min="0"
          max={depositType === "percentage" ? "100" : undefined}
          step="0.01"
          inputMode="decimal"
          value={depositValue}
          onChange={(event) => onValueChange(event.target.value)}
          className="pr-10"
          aria-label="Deposit amount"
          aria-invalid={invalid || undefined}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{depositType === "percentage" ? "%" : currencyCode || ""}</span>
      </div>
    </div>
  );
}
