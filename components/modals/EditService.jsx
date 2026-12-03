"use client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PriceField } from "@/components/common/PriceField";
import { useFormState } from "@/hooks/useFormState";
import { useState, useEffect } from "react";
import { validateForm } from "@/utils/formValidator";
import ServicePricingOverrides from "@/components/modals/ServicePricingOverrides";

const SERVICE_COLOR_OPTIONS = [
  "#2563eb",
  "#16a34a",
  "#dc2626",
  "#f59e0b",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#4b5563",
];

export default function EditService({
  openEdit,
  setEditServiceOpen,
  service,
  slug,
  onEdited
}) {
  const [formErrors, setFormErrors] = useState({});

  const {
    formState: serviceForm,
    setFormState: setServiceForm,
    handleChange: handleServiceChange,
  } = useFormState({
    id: "",
    name: "",
    description: "",
    color: "#2563eb",
    price: "",
    duration: "",
    locationId: "",
    pricingMode: "GLOBAL",
    chargeIds: [],
    taxIds: [],
  });

  useEffect(() => {
    if (service) {
      setServiceForm({
        id: service.id || "",
        name: service.name || "",
        description: service.description || "",
        color: service.color || "#2563eb",
        price: service.price || "",
        duration: service.duration || "",
        locationId: service.locationId || "",
        pricingMode: service.pricingMode || "GLOBAL",
        chargeIds: (service.chargeOverrides || []).map((assignment) => assignment.chargeId),
        taxIds: (service.taxOverrides || []).map((assignment) => assignment.taxId),
      });
    }
  }, [service, setServiceForm]);

  const validationRules = {
    name: { required: true, message: "Service name is required" },
    price: { required: true, message: "Price is required" },
    duration: { required: true, message: "Duration is required" },
  };
  const handleUpdate = async (e) => {
    e.preventDefault();
    // Validate form
    const errors = validateForm(serviceForm, validationRules);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;
    if (serviceForm.pricingMode === "CUSTOM" && !serviceForm.chargeIds.length && !serviceForm.taxIds.length) {
      toast.error("Choose at least one custom charge or tax, or select no additional charges.");
      return;
    }

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/services/${service.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(serviceForm),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Service updated successfully");
        setEditServiceOpen(false);
        if(onEdited)onEdited();
      } else {
        toast.error(data.error || "failed to update service");
      }
    } catch (error) {
      console.error("Update error", error);
      toast.error("An error occurred");
    }
  };
  return (
    <Dialog open={openEdit} onOpenChange={setEditServiceOpen}>
      <form onSubmit={handleUpdate}>
        <DialogContent className="sm:max-w-[650px]">
          <DialogHeader>
            <DialogTitle>Edit Service</DialogTitle>
          </DialogHeader>
          <div className="mb-3">
            <Label htmlFor="name">
              Service Name <span className="astrick">*</span>
            </Label>
            <Input
              id="name"
              name="name"
              onChange={handleServiceChange}
              value={serviceForm.name}
            />
            {formErrors && formErrors.name && (
              <p className="text-sm text-red-500">{formErrors.name}</p>
            )}
          </div>
          <div className="mb-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              name="description"
              onChange={handleServiceChange}
              value={serviceForm.description}
            />
          </div>
          <div className="mb-3">
            <Label htmlFor="color">Color</Label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {SERVICE_COLOR_OPTIONS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Select ${color}`}
                  onClick={() => setServiceForm((prev) => ({ ...prev, color }))}
                  className={`h-8 w-8 rounded-full border transition ${
                    serviceForm.color === color
                      ? "border-foreground ring-2 ring-ring ring-offset-2"
                      : "border-border"
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
              <Input
                id="color"
                name="color"
                type="color"
                onChange={handleServiceChange}
                value={serviceForm.color}
                className="h-8 w-12 cursor-pointer p-1"
              />
            </div>
          </div>
          <div className="grid gap-2 grid-cols-12">
            <div className="col-span-6">
              <PriceField
                onChange={handleServiceChange}
                value={serviceForm.price}
              />
              {formErrors && formErrors.price && (
                <p className="text-sm text-red-500">{formErrors.price}</p>
              )}
            </div>
            <div className="col-span-6">
              <Label htmlFor="price">
                Duration <span className="astrick">*</span>
              </Label>
              <div className="flex items-center">
                <Input
                  type="number"
                  id="duration"
                  name="duration"
                  placeholder="Enter duration"
                  onChange={handleServiceChange}
                  className="rounded-r-none"
                  value={serviceForm.duration}
                />
                <span className="px-3 py-[7px] bg-muted text-muted-foreground rounded-r-md border border-l-0">
                  min
                </span>
              </div>
              {formErrors && formErrors.duration && (
                <p className="text-sm text-red-500">{formErrors.duration}</p>
              )}
            </div>
          </div>
          <ServicePricingOverrides
            slug={slug}
            value={serviceForm}
            onChange={(pricing) => setServiceForm((current) => ({ ...current, ...pricing }))}
          />
          <div className="mt-3 grid gap-3 rounded-md border bg-slate-50 p-3">
            <p className="text-sm text-muted-foreground">
              Payment settings for this service are managed in Settings &gt; Deposits.
            </p>
          </div>
          <DialogFooter className="mt-4">
            <Button type="button" variant="secondary" onClick={() => setEditServiceOpen(false)}>Cancel</Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </DialogContent>
      </form>
    </Dialog>
  );
}
