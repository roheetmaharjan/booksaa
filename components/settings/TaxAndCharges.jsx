"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import Payment from "@/components/settings/Payment";
import Deposits from "@/components/settings/Deposits";
import PricingRuleManager from "@/components/settings/PricingRuleManager";
import { SettingSwitch } from "@/components/settings/BusinessSettingsForm";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Plus, Trash2 } from "lucide-react";

const DEFAULT_REFUND_RULES = [
  { minimumHoursBefore: 24, refundPercentage: "100" },
  { minimumHoursBefore: 6, refundPercentage: "50" },
  { minimumHoursBefore: 0, refundPercentage: "0" },
];

function useSettingsEndpoint(slug) {
  return slug ? `/api/businesses/settings?slug=${encodeURIComponent(slug)}` : "/api/businesses/settings";
}

function PaymentMethods({ slug }) {
  const [settings, setSettings] = useState(null);
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [savingField, setSavingField] = useState("");
  const [savingInstructions, setSavingInstructions] = useState(false);
  const [loadError, setLoadError] = useState("");
  const endpoint = useSettingsEndpoint(slug);

  useEffect(() => {
    let active = true;
    fetch(endpoint, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load payment methods.");
        if (active) {
          setSettings(data.settings);
          setPaymentInstructions(data.settings.paymentInstructions || "");
        }
      })
      .catch((error) => {
        if (active) setLoadError(error.message || "Unable to load payment methods.");
      });
    return () => { active = false; };
  }, [endpoint]);

  const saveField = async (field, value) => {
    setSavingField(field);
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to update payment methods.");
      setSettings(data.settings);
      toast.success("Payment method settings saved.");
    } catch (error) {
      toast.error(error.message || "Unable to update payment methods.");
      setSettings((current) => ({ ...current, [field]: !value }));
    } finally {
      setSavingField("");
    }
  };

  const savePaymentInstructions = async () => {
    setSavingInstructions(true);
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentInstructions }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to update payment instructions.");
      setSettings(data.settings);
      setPaymentInstructions(data.settings.paymentInstructions || "");
      toast.success("Payment instructions saved.");
    } catch (error) {
      toast.error(error.message || "Unable to update payment instructions.");
    } finally {
      setSavingInstructions(false);
    }
  };

  if (loadError) return <Alert variant="destructive"><AlertTitle>Payment methods could not be loaded</AlertTitle><AlertDescription>{loadError}</AlertDescription></Alert>;
  if (!settings) return <div className="flex min-h-32 items-center justify-center"><Loader2 className="size-5 animate-spin" aria-label="Loading payment methods" /></div>;

  const currencyCode = settings.currencyCode || "USD";

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Accepted payment methods</CardTitle>
          <CardDescription>Choose how customers can pay for bookings. Online availability also depends on the connected payment provider.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <SettingSwitch id="tax-charge-cash-payments" label="Cash payments" description="Allow staff to record cash payments for appointments." checked={settings.cashPaymentsEnabled} onCheckedChange={(value) => saveField("cashPaymentsEnabled", value)} />
          <SettingSwitch id="tax-charge-online-payments" label={settings.countryCode === "NP" ? "eSewa payments" : "Card payments"} description={settings.countryCode === "NP" ? "Allow online bookings to use eSewa." : "Allow online bookings to use card payments."} checked={settings.onlinePaymentsEnabled} onCheckedChange={(value) => saveField("onlinePaymentsEnabled", value)} />
          <SettingSwitch id="tax-charge-pay-at-business" label="Pay at the business" description="Let customers book without paying online, then pay at the business." checked={settings.payAtBusinessEnabled} onCheckedChange={(value) => saveField("payAtBusinessEnabled", value)} />
          {savingField && <p className="text-sm text-muted-foreground" role="status">Saving payment method...</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Payment instructions</CardTitle>
          <CardDescription>Add information customers need when paying for a booking.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            id="paymentInstructions"
            maxLength={2000}
            value={paymentInstructions}
            onChange={(event) => setPaymentInstructions(event.target.value)}
            placeholder="Instructions shown to customers"
          />
          <div className="flex justify-end">
            <Button type="button" onClick={savePaymentInstructions} disabled={savingInstructions || paymentInstructions === (settings.paymentInstructions || "")}>
              {savingInstructions ? "Saving..." : "Save instructions"}
            </Button>
          </div>
        </CardContent>
      </Card>
      <Payment slug={slug} currencyCode={currencyCode} />
    </div>
  );
}

function RefundPolicy({ slug, data, onSaved }) {
  const [enabled, setEnabled] = useState(true);
  const [rules, setRules] = useState(DEFAULT_REFUND_RULES);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const endpoint = slug ? `/api/businesses/tax-charges?slug=${encodeURIComponent(slug)}` : "/api/businesses/tax-charges";

  useEffect(() => {
    if (!data) return;
    setEnabled(data.refundPolicyEnabled !== false);
    setRules(data.refundRules?.length ? data.refundRules.map((rule) => ({
      minimumHoursBefore: Number(rule.minimumHoursBefore),
      refundPercentage: String(rule.refundPercentage),
    })) : DEFAULT_REFUND_RULES);
    setLoaded(true);
  }, [data]);

  const orderedRules = useMemo(() => [...rules].sort((a, b) => Number(b.minimumHoursBefore) - Number(a.minimumHoursBefore)), [rules]);
  const hasZeroThreshold = rules.some((rule) => Number(rule.minimumHoursBefore) === 0);

  const updateRule = (index, field, value) => {
    setRules((current) => current.map((rule, rowIndex) => rowIndex === index ? { ...rule, [field]: value } : rule));
  };

  const save = async (event) => {
    event.preventDefault();
    const normalized = rules.map((rule) => ({
      minimumHoursBefore: Number(rule.minimumHoursBefore),
      refundPercentage: Number(rule.refundPercentage),
    }));
    if (normalized.some((rule) => !Number.isInteger(rule.minimumHoursBefore) || rule.minimumHoursBefore < 0 || rule.minimumHoursBefore > 8760
      || !Number.isFinite(rule.refundPercentage) || rule.refundPercentage < 0 || rule.refundPercentage > 100)) {
      toast.error("Use whole-hour thresholds and refund percentages from 0 to 100.");
      return;
    }
    if (new Set(normalized.map((rule) => rule.minimumHoursBefore)).size !== normalized.length || !normalized.some((rule) => rule.minimumHoursBefore === 0)) {
      toast.error("Thresholds must be unique and include a 0-hour rule.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "refundPolicy", enabled, rules: normalized }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save refund policy.");
      toast.success("Refund policy saved.");
      await onSaved();
    } catch (error) {
      toast.error(error.message || "Unable to save refund policy.");
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) return <div className="flex min-h-32 items-center justify-center"><Loader2 className="size-5 animate-spin" aria-label="Loading refund policy" /></div>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Refund policy</CardTitle>
        <CardDescription>Set the percentage of the amount paid that may be refunded based on how far in advance a booking is cancelled. Staff review and process refunds.</CardDescription>
      </CardHeader>
      <form onSubmit={save}>
        <CardContent className="space-y-4">
          <SettingSwitch id="refund-policy-enabled" label="Use this refund policy" description="When disabled, these rules are saved but are not used to calculate the suggested refund." checked={enabled} onCheckedChange={setEnabled} />
          <div className="space-y-3">
            {orderedRules.map((rule, index) => {
              const originalIndex = rules.indexOf(rule);
              const threshold = Number(rule.minimumHoursBefore);
              return (
                <div key={`${originalIndex}-${threshold}`} className="grid items-end gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_auto]">
                  <div className="space-y-2">
                    <Label htmlFor={`refund-hours-${originalIndex}`}>Minimum hours before appointment</Label>
                    <Input id={`refund-hours-${originalIndex}`} type="number" min="0" max="8760" step="1" value={rule.minimumHoursBefore} onChange={(event) => updateRule(originalIndex, "minimumHoursBefore", event.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`refund-rate-${originalIndex}`}>Refund percentage</Label>
                    <Input id={`refund-rate-${originalIndex}`} type="number" min="0" max="100" step="0.01" value={rule.refundPercentage} onChange={(event) => updateRule(originalIndex, "refundPercentage", event.target.value)} />
                  </div>
                  <Button type="button" variant="outline" size="icon" aria-label="Remove refund tier" disabled={threshold === 0} onClick={() => setRules((current) => current.filter((_, rowIndex) => rowIndex !== originalIndex))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              );
            })}
          </div>
          <Button type="button" variant="outline" onClick={() => setRules((current) => [...current, { minimumHoursBefore: "", refundPercentage: "0" }])}>
            <Plus className="mr-2 size-4" />Add refund tier
          </Button>
          {!hasZeroThreshold && <p className="text-sm text-destructive">Add a 0-hour tier before saving.</p>}
          <Alert>
            <AlertTitle>Refund amounts use recorded payments</AlertTitle>
            <AlertDescription>These percentages are suggestions based on the booking start time. A refund cannot exceed the amount actually paid, and the booking’s saved price breakdown is retained if you later change these rules.</AlertDescription>
          </Alert>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save refund policy"}</Button>
          </div>
        </CardContent>
      </form>
    </Card>
  );
}

function ServicePricingDefaults({ slug, allowOptOut, onSaved }) {
  const [saving, setSaving] = useState(false);
  const endpoint = useSettingsEndpoint(slug);

  const updateOptOut = async (value) => {
    setSaving(true);
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowServicePricingOptOut: value }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update service pricing preferences.");
      toast.success("Service pricing preference saved.");
      await onSaved();
    } catch (error) {
      toast.error(error.message || "Unable to update service pricing preferences.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Service-level pricing options</CardTitle>
        <CardDescription>Choose whether individual services may opt out of vendor-wide charges and taxes.</CardDescription>
      </CardHeader>
      <CardContent>
        <SettingSwitch
          id="allow-service-pricing-opt-out"
          label="Allow services with no additional charges or taxes"
          description="When off, services can use vendor-wide rules or selected custom rules, but cannot opt out."
          checked={allowOptOut}
          onCheckedChange={updateOptOut}
        />
        {saving && <p className="mt-2 text-sm text-muted-foreground" role="status">Saving preference...</p>}
      </CardContent>
    </Card>
  );
}

export default function TaxAndCharges({ slug, initialTab = "payment-methods" }) {
  const endpoint = slug ? `/api/businesses/tax-charges?slug=${encodeURIComponent(slug)}` : "/api/businesses/tax-charges";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(initialTab);

  const refresh = useCallback(async () => {
    const response = await fetch(endpoint, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to load tax and charge settings.");
    setData(result);
    setError("");
  }, [endpoint]);

  useEffect(() => {
    let active = true;
    fetch(endpoint, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load tax and charge settings.");
        if (active) setData(result);
      })
      .catch((fetchError) => {
        if (active) setError(fetchError.message || "Unable to load tax and charge settings.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint]);

  if (loading) return <div className="flex min-h-64 items-center justify-center"><Loader2 className="size-6 animate-spin" aria-label="Loading tax and charge settings" /></div>;
  if (error || !data) {
    return <Alert variant="destructive"><AlertTitle>Tax and charge settings unavailable</AlertTitle><AlertDescription>{error || "Refresh this page and try again."}</AlertDescription></Alert>;
  }

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
      <TabsList className="flex h-auto flex-wrap justify-start">
        <TabsTrigger value="payment-methods">Payment Methods</TabsTrigger>
        <TabsTrigger value="service-charges">Service Charges</TabsTrigger>
        <TabsTrigger value="taxes">Taxes</TabsTrigger>
        <TabsTrigger value="payment-refund-policies">Deposits &amp; Refunds</TabsTrigger>
      </TabsList>
      <TabsContent value="payment-methods" className="mt-0">
        <PaymentMethods slug={slug} />
      </TabsContent>
      <TabsContent value="service-charges" className="mt-0">
        <div className="space-y-5">
          <PricingRuleManager type="charge" rules={data.charges} services={data.services} currencyCode={data.currencyCode} slug={slug} onRefresh={refresh} />
          <ServicePricingDefaults slug={slug} allowOptOut={data.allowServicePricingOptOut} onSaved={refresh} />
        </div>
      </TabsContent>
      <TabsContent value="taxes" className="mt-0">
        <PricingRuleManager type="tax" rules={data.taxes} services={data.services} currencyCode={data.currencyCode} slug={slug} onRefresh={refresh} />
      </TabsContent>
      <TabsContent value="payment-refund-policies" className="mt-0 space-y-5">
        <Deposits slug={slug} onNavigateTab={() => setActiveTab("payment-methods")} />
        <RefundPolicy slug={slug} data={data} onSaved={refresh} />
      </TabsContent>
    </Tabs>
  );
}
