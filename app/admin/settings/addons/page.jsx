"use client";

import { useEffect, useState } from "react";
import { SettingsLayout } from "@/app/admin/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

const blankAddOn = { name: "", key: "", monthlyPrice: "25", isFree: false, featureAvailable: true, availableForPurchase: true };

export default function AddOnsSettingsPage() {
  const [addOns, setAddOns] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [creating, setCreating] = useState(false);
  const [newAddOn, setNewAddOn] = useState(blankAddOn);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const response = await fetch("/api/admin/addons", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load add-ons.");
      setAddOns(data.addOns);
      setDrafts(Object.fromEntries(data.addOns.map((item) => [item.id, {
        name: item.name,
        monthlyPrice: String(item.monthlyPrice),
        isFree: item.isFree,
        featureAvailable: item.featureAvailable,
        availableForPurchase: item.availableForPurchase,
      }])));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const save = async (id) => {
    try {
      const response = await fetch(`/api/admin/addons/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(drafts[id]),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save add-on.");
      toast.success("Add-on updated.");
      await load();
    } catch (error) {
      toast.error(error.message || "Unable to save add-on.");
    }
  };

  const create = async (event) => {
    event.preventDefault();
    setCreating(true);
    try {
      const response = await fetch("/api/admin/addons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newAddOn),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to create add-on.");
      setNewAddOn(blankAddOn);
      await load();
      toast.success("Add-on created.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setCreating(false);
    }
  };

  const updateDraft = (id, field, value) => setDrafts((current) => ({ ...current, [id]: { ...current[id], [field]: value } }));

  return (
    <SettingsLayout>
      <div className="space-y-6 p-4">
        <div>
          <h1 className="page-title">Add-ons</h1>
          <p className="text-sm text-muted-foreground">Configure features available to businesses and their monthly price.</p>
        </div>
        {loading ? <p>Loading add-ons...</p> : (
          <div className="space-y-4">
            {addOns.map((addOn) => {
              const draft = drafts[addOn.id];
              return (
                <section key={addOn.id} className="rounded-lg border bg-white p-5 space-y-4">
                  <div className="grid gap-4 md:grid-cols-[2fr_1fr_auto]">
                    <label className="text-sm font-medium">Add-on name
                      <Input value={draft.name} onChange={(event) => updateDraft(addOn.id, "name", event.target.value)} />
                    </label>
                    <label className="text-sm font-medium">Monthly price (USD)
                      <Input type="number" min="0" step="0.01" disabled={draft.isFree} value={draft.isFree ? "0" : draft.monthlyPrice} onChange={(event) => updateDraft(addOn.id, "monthlyPrice", event.target.value)} />
                    </label>
                    <div className="flex items-end"><Button onClick={() => save(addOn.id)}>Save</Button></div>
                  </div>
                  <div className="flex flex-wrap gap-6 text-sm">
                    <label className="flex items-center gap-2"><Switch checked={draft.isFree} onCheckedChange={(value) => updateDraft(addOn.id, "isFree", value)} /> Free for all businesses</label>
                    <label className="flex items-center gap-2"><Switch checked={draft.featureAvailable} onCheckedChange={(value) => updateDraft(addOn.id, "featureAvailable", value)} /> Feature available</label>
                    <label className="flex items-center gap-2"><Switch checked={draft.availableForPurchase} onCheckedChange={(value) => updateDraft(addOn.id, "availableForPurchase", value)} /> Available for purchase</label>
                  </div>
                  <p className="text-xs text-muted-foreground">Key: {addOn.key}</p>
                </section>
              );
            })}
          </div>
        )}
        <form onSubmit={create} className="space-y-4 rounded-lg border bg-white p-5">
          <h2 className="font-semibold">Add a new add-on</h2>
          <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
            <label className="text-sm font-medium">Add-on name<Input required value={newAddOn.name} onChange={(event) => setNewAddOn({ ...newAddOn, name: event.target.value })} /></label>
            <label className="text-sm font-medium">Monthly price (USD)<Input type="number" min="0" step="0.01" disabled={newAddOn.isFree} value={newAddOn.isFree ? "0" : newAddOn.monthlyPrice} onChange={(event) => setNewAddOn({ ...newAddOn, monthlyPrice: event.target.value })} /></label>
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2"><Switch checked={newAddOn.isFree} onCheckedChange={(value) => setNewAddOn({ ...newAddOn, isFree: value })} /> Free for all businesses</label>
            <label className="flex items-center gap-2"><Switch checked={newAddOn.featureAvailable} onCheckedChange={(value) => setNewAddOn({ ...newAddOn, featureAvailable: value })} /> Feature available</label>
            <label className="flex items-center gap-2"><Switch checked={newAddOn.availableForPurchase} onCheckedChange={(value) => setNewAddOn({ ...newAddOn, availableForPurchase: value })} /> Available for purchase</label>
          </div>
          <Button type="submit" disabled={creating}>{creating ? "Creating..." : "Create add-on"}</Button>
        </form>
      </div>
    </SettingsLayout>
  );
}
