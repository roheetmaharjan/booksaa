"use client";

import { useEffect, useState } from "react";
import { SettingsLayout } from "@/app/admin/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Puzzle } from "lucide-react";
import { toast } from "sonner";
import {
  PageHeader,
  TableCard,
  TableEmptyRow,
  TableLoadingRows,
  tableHeadRowClass,
  tableHeadClass,
  tableCellClass,
} from "@/components/components_admin/AdminUI";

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
      <PageHeader
        title="Add-ons"
        description="Configure features available to businesses and their monthly price."
      />

      <div className="space-y-6">
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow className={tableHeadRowClass}>
                <TableHead className={tableHeadClass}>Add-on</TableHead>
                <TableHead className={tableHeadClass}>Monthly price (USD)</TableHead>
                <TableHead className={`${tableHeadClass} text-center`}>Free for all</TableHead>
                <TableHead className={`${tableHeadClass} text-center`}>Feature available</TableHead>
                <TableHead className={`${tableHeadClass} text-center`}>For purchase</TableHead>
                <TableHead className={`${tableHeadClass} text-right`}>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableLoadingRows columns={6} rows={3} />
              ) : addOns.length === 0 ? (
                <TableEmptyRow columns={6} icon={Puzzle} title="No add-ons yet" description="Create one below." />
              ) : (
                addOns.map((addOn) => {
                  const draft = drafts[addOn.id];
                  if (!draft) return null;
                  return (
                    <TableRow key={addOn.id}>
                      <TableCell className={`${tableCellClass} min-w-[220px]`}>
                        <Input
                          aria-label="Add-on name"
                          value={draft.name}
                          onChange={(event) => updateDraft(addOn.id, "name", event.target.value)}
                          className="h-9"
                        />
                        <p className="mt-1 font-mono text-xs text-muted-foreground">Key: {addOn.key}</p>
                      </TableCell>
                      <TableCell className={tableCellClass}>
                        <Input
                          aria-label="Monthly price (USD)"
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={draft.isFree}
                          value={draft.isFree ? "0" : draft.monthlyPrice}
                          onChange={(event) => updateDraft(addOn.id, "monthlyPrice", event.target.value)}
                          className="h-9 w-32"
                        />
                      </TableCell>
                      <TableCell className={`${tableCellClass} text-center`}>
                        <Switch
                          aria-label="Free for all businesses"
                          checked={draft.isFree}
                          onCheckedChange={(value) => updateDraft(addOn.id, "isFree", value)}
                        />
                      </TableCell>
                      <TableCell className={`${tableCellClass} text-center`}>
                        <Switch
                          aria-label="Feature available"
                          checked={draft.featureAvailable}
                          onCheckedChange={(value) => updateDraft(addOn.id, "featureAvailable", value)}
                        />
                      </TableCell>
                      <TableCell className={`${tableCellClass} text-center`}>
                        <Switch
                          aria-label="Available for purchase"
                          checked={draft.availableForPurchase}
                          onCheckedChange={(value) => updateDraft(addOn.id, "availableForPurchase", value)}
                        />
                      </TableCell>
                      <TableCell className={`${tableCellClass} text-right`}>
                        <Button size="sm" onClick={() => save(addOn.id)}>Save</Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableCard>

        <form onSubmit={create}>
          <Card className="bg-white shadow-sm">
            <CardHeader className="border-b px-5 py-4 sm:px-6">
              <CardTitle className="text-base">Add a new add-on</CardTitle>
              <CardDescription>New add-ons become available to businesses once created.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 px-5 py-6 sm:px-6">
              <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
                <div className="grid gap-2">
                  <Label htmlFor="new-addon-name">Add-on name</Label>
                  <Input
                    id="new-addon-name"
                    required
                    value={newAddOn.name}
                    onChange={(event) => setNewAddOn({ ...newAddOn, name: event.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="new-addon-price">Monthly price (USD)</Label>
                  <Input
                    id="new-addon-price"
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={newAddOn.isFree}
                    value={newAddOn.isFree ? "0" : newAddOn.monthlyPrice}
                    onChange={(event) => setNewAddOn({ ...newAddOn, monthlyPrice: event.target.value })}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-4 text-sm sm:flex-row sm:flex-wrap sm:gap-8">
                <label className="flex items-center gap-2">
                  <Switch checked={newAddOn.isFree} onCheckedChange={(value) => setNewAddOn({ ...newAddOn, isFree: value })} />
                  Free for all businesses
                </label>
                <label className="flex items-center gap-2">
                  <Switch checked={newAddOn.featureAvailable} onCheckedChange={(value) => setNewAddOn({ ...newAddOn, featureAvailable: value })} />
                  Feature available
                </label>
                <label className="flex items-center gap-2">
                  <Switch checked={newAddOn.availableForPurchase} onCheckedChange={(value) => setNewAddOn({ ...newAddOn, availableForPurchase: value })} />
                  Available for purchase
                </label>
              </div>
            </CardContent>
            <CardFooter className="justify-end border-t px-5 py-4 sm:px-6">
              <Button type="submit" disabled={creating}>{creating ? "Creating..." : "Create add-on"}</Button>
            </CardFooter>
          </Card>
        </form>
      </div>
    </SettingsLayout>
  );
}
