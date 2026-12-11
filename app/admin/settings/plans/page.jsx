"use client"
import { SettingsLayout } from "@/app/admin/layout";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import AddPlans from "@/components/modals/AddPlan";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FileText, Plus } from "lucide-react";
import {
  PageHeader,
  TableCard,
  TableEmptyRow,
  TableLoadingRows,
  tableHeadRowClass,
  tableHeadClass,
  tableCellClass,
} from "@/components/components_admin/AdminUI";

function FieldLabel({ children }) {
  return <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{children}</span>;
}

export default function Plan() {
  const [plans, setPlans] = useState([]);
  const [openAdd, setAdd] = useState(false);
  const [savingPlanId, setSavingPlanId] = useState("");
  const [loading, setLoading] = useState(true);
  const fetchPlans = () => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/plans`)
      .then((res) => res.json())
      .then((data) =>
        setPlans(
          data.map((plan) => ({
            ...plan,
            price: plan.price ?? 0,
            professional: plan.professional ?? 1,
            location: plan.location ?? 1,
            extraProfessionalPrice: plan.extraProfessionalPrice ?? 0,
            extraLocationPrice: plan.extraLocationPrice ?? 0,
          }))
        )
      )
      .catch((error) => console.error("Failed to fetch plans:", error))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchPlans();
  }, [openAdd]);

  const updatePlanField = (planId, field, value) => {
    setPlans((prev) =>
      prev.map((plan) =>
        plan.id === planId ? { ...plan, [field]: value } : plan
      )
    );
  };

  const savePlan = async (plan) => {
    try {
      setSavingPlanId(plan.id);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/plans/${plan.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          price: plan.price,
          professional: plan.professional,
          location: plan.location,
          extraProfessionalPrice: plan.extraProfessionalPrice,
          extraLocationPrice: plan.extraLocationPrice,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update plan");
      toast.success("Plan pricing updated.");
      fetchPlans();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSavingPlanId("");
    }
  };

  return (
    <SettingsLayout>
      <PageHeader
        title="Plans"
        description="Subscription plans, included limits and add-on pricing. Edit a row and press Save."
        actions={
          <Button onClick={() => setAdd(true)}>
            <Plus />
            Add Plan
          </Button>
        }
      />
      <AddPlans open={openAdd} setAdd={setAdd} />

      <TableCard>
        <Table>
          <TableHeader>
            <TableRow className={tableHeadRowClass}>
              <TableHead className={`${tableHeadClass} w-14`}>#</TableHead>
              <TableHead className={tableHeadClass}>Name</TableHead>
              <TableHead className={tableHeadClass}>Price</TableHead>
              <TableHead className={tableHeadClass}>Billing Cycle</TableHead>
              <TableHead className={tableHeadClass}>Trial Period</TableHead>
              <TableHead className={tableHeadClass}>Duration</TableHead>
              <TableHead className={tableHeadClass}>Vendors</TableHead>
              <TableHead className={tableHeadClass}>Included</TableHead>
              <TableHead className={tableHeadClass}>Add-on Pricing</TableHead>
              <TableHead className={`${tableHeadClass} text-right`}>Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableLoadingRows columns={10} rows={3} />
            ) : plans.length === 0 ? (
              <TableEmptyRow columns={10} icon={FileText} title="No plans yet" description="Add a plan to get started." />
            ) : (
              plans.map((plan, idx) => (
                <TableRow key={plan.id} className="align-top">
                  <TableCell className={`${tableCellClass} pt-5 text-muted-foreground`}>{idx + 1}</TableCell>
                  <TableCell className={`${tableCellClass} pt-5`}>
                    <span className="whitespace-nowrap font-medium text-foreground">{plan.name}</span>
                  </TableCell>
                  <TableCell className={tableCellClass}>
                    <FieldLabel>Price</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={plan.price ?? 0}
                      onChange={(event) => updatePlanField(plan.id, "price", event.target.value)}
                      className="h-9 w-28"
                    />
                  </TableCell>
                  <TableCell className={`${tableCellClass} pt-5 capitalize`}>{plan.billing_cycle}</TableCell>
                  <TableCell className={`${tableCellClass} pt-5`}>{plan.trial_period}</TableCell>
                  <TableCell className={`${tableCellClass} pt-5`}>{plan.duration}</TableCell>
                  <TableCell className={`${tableCellClass} pt-5`}>
                    <Badge variant="secondary" className="font-medium shadow-none">
                      {plan._count?.vendors || 0}
                    </Badge>
                  </TableCell>
                  <TableCell className={tableCellClass}>
                    <div className="flex gap-2">
                      <div>
                        <FieldLabel>Pros</FieldLabel>
                        <Input
                          type="number"
                          min={1}
                          value={plan.professional ?? 1}
                          onChange={(event) => updatePlanField(plan.id, "professional", event.target.value)}
                          className="h-9 w-20"
                          aria-label="Included professionals"
                        />
                      </div>
                      <div>
                        <FieldLabel>Locations</FieldLabel>
                        <Input
                          type="number"
                          min={1}
                          value={plan.location ?? 1}
                          onChange={(event) => updatePlanField(plan.id, "location", event.target.value)}
                          className="h-9 w-20"
                          aria-label="Included locations"
                        />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className={tableCellClass}>
                    <div className="flex gap-2">
                      <div>
                        <FieldLabel>Per pro</FieldLabel>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={plan.extraProfessionalPrice ?? 0}
                          onChange={(event) => updatePlanField(plan.id, "extraProfessionalPrice", event.target.value)}
                          className="h-9 w-24"
                          aria-label="Extra professional price"
                        />
                      </div>
                      <div>
                        <FieldLabel>Per location</FieldLabel>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={plan.extraLocationPrice ?? 0}
                          onChange={(event) => updatePlanField(plan.id, "extraLocationPrice", event.target.value)}
                          className="h-9 w-24"
                          aria-label="Extra location price"
                        />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className={`${tableCellClass} pt-[26px] text-right`}>
                    <Button size="sm" onClick={() => savePlan(plan)} disabled={savingPlanId === plan.id}>
                      {savingPlanId === plan.id ? "Saving..." : "Save"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableCard>
    </SettingsLayout>
  );
}
