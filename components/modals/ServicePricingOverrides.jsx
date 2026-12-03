"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";

export default function ServicePricingOverrides({ slug, value, onChange }) {
  const [options, setOptions] = useState(null);
  const [error, setError] = useState("");
  const endpoint = slug
    ? `/api/businesses/tax-charges?slug=${encodeURIComponent(slug)}`
    : "/api/businesses/tax-charges";

  useEffect(() => {
    let active = true;
    fetch(endpoint, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load vendor pricing rules.");
        if (active) setOptions(data);
      })
      .catch((fetchError) => {
        if (active) setError(fetchError.message || "Unable to load vendor pricing rules.");
      });
    return () => { active = false; };
  }, [endpoint]);

  if (error) return <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>;
  if (!options) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading pricing choices...</div>;

  const pricingModes = [
    { value: "GLOBAL", label: "Use vendor-wide charges and taxes", description: "Follow the default active rules configured in Tax & Charges." },
    { value: "CUSTOM", label: "Choose custom rules for this service", description: "Select from the vendor's existing service charges and taxes." },
    ...(options.allowServicePricingOptOut || value.pricingMode === "NONE"
      ? [{ value: "NONE", label: "No additional charges or taxes", description: options.allowServicePricingOptOut ? "Exclude this service from vendor-wide and custom pricing rules." : "This service is already excluded; opt-out is currently disabled for new changes." }]
      : []),
  ];

  const toggle = (field, id) => {
    const current = value[field] || [];
    onChange({
      ...value,
      [field]: current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    });
  };

  return (
    <div className="space-y-3 rounded-md border p-3">
      <div>
        <Label htmlFor="service-pricing-mode">Service charges and taxes</Label>
        <select
          id="service-pricing-mode"
          value={value.pricingMode}
          onChange={(event) => onChange({ ...value, pricingMode: event.target.value })}
          className="mt-2 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          {pricingModes.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
        </select>
        <p className="mt-1 text-xs text-muted-foreground">{pricingModes.find((mode) => mode.value === value.pricingMode)?.description}</p>
      </div>

      {value.pricingMode === "CUSTOM" && (
        <div className="space-y-4 rounded-md bg-muted/30 p-3">
          <div className="space-y-2">
            <p className="text-sm font-medium">Service charges</p>
            {options.charges.filter((rule) => rule.active).length
              ? options.charges.filter((rule) => rule.active).map((rule) => (
                <label key={rule.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={value.chargeIds.includes(rule.id)} onCheckedChange={() => toggle("chargeIds", rule.id)} />
                  <span>{rule.name}</span>
                </label>
              ))
              : <p className="text-xs text-muted-foreground">No active vendor service charges.</p>}
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Taxes</p>
            {options.taxes.filter((rule) => rule.active).length
              ? options.taxes.filter((rule) => rule.active).map((rule) => (
                <label key={rule.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={value.taxIds.includes(rule.id)} onCheckedChange={() => toggle("taxIds", rule.id)} />
                  <span>{rule.name}</span>
                </label>
              ))
              : <p className="text-xs text-muted-foreground">No active vendor taxes.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
