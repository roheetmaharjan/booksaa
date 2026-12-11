"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

function statusLabel(item) {
  const status = item.subscription?.status || "INACTIVE";
  if (status === "ACTIVE" && item.subscription?.complimentary) return "COMPLIMENTARY";
  if (status === "ACTIVE" && item.isFree) return "FREE";
  if (status === "ACTIVE") return "PAID";
  return status;
}

export default function BusinessAddOns({ vendorId }) {
  const [addOns, setAddOns] = useState([]);
  const [complimentary, setComplimentary] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");

  const load = async () => {
    try {
      const response = await fetch(`/api/admin/businesses/${vendorId}/addons`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load add-ons.");
      setAddOns(data.addOns);
      setComplimentary(Object.fromEntries(data.addOns.map((item) => [item.id, Boolean(item.subscription?.complimentary)])));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [vendorId]);

  const update = async (item, action) => {
    setSavingId(item.id);
    try {
      const response = await fetch(`/api/admin/businesses/${vendorId}/addons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addOnId: item.id, action, complimentary: complimentary[item.id] }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to update add-on.");
      toast.success(action === "activate" ? "Add-on activated." : "Add-on canceled.");
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSavingId("");
    }
  };

  if (loading) return <p className="p-4 text-sm text-muted-foreground">Loading add-ons...</p>;
  if (!addOns.length) return <p className="p-4 text-sm text-muted-foreground">No add-ons are configured.</p>;
  return (
    <div className="space-y-4">
      {addOns.map((item) => {
        const status = statusLabel(item);
        const active = item.subscription?.status === "ACTIVE";
        const nextBilling = item.subscription?.nextBillingDate;
        return (
          <section key={item.id} className="rounded-xl border bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{item.name}</h3><Badge variant="outline">{status}</Badge></div>
                <p className="mt-1 text-sm text-muted-foreground">{item.isFree ? "Free for all businesses" : `$${Number(item.monthlyPrice).toFixed(2)} / month`}</p>
                <div className="mt-3 grid gap-x-8 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
                  <p>Activation: {item.subscription?.activationDate ? new Date(item.subscription.activationDate).toLocaleDateString() : "—"}</p>
                  <p>Next billing: {nextBilling ? new Date(nextBilling).toLocaleDateString() : active && item.subscription?.complimentary ? "Complimentary" : "—"}</p>
                </div>
              </div>
              <div className="flex flex-col items-end gap-3">
                {!item.isFree && <label className="flex items-center gap-2 text-xs"><Switch checked={!!complimentary[item.id]} onCheckedChange={(value) => setComplimentary((state) => ({ ...state, [item.id]: value }))} /> Grant complimentary access</label>}
                <Button size="sm" variant={active ? "outline" : "default"} disabled={savingId === item.id || (!item.featureAvailable && !active)} onClick={() => update(item, active ? "cancel" : "activate")}>
                  {savingId === item.id ? "Saving..." : active ? "Cancel add-on" : "Activate add-on"}
                </Button>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
