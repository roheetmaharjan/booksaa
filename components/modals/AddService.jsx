"use client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { validateForm } from "@/utils/formValidator";
import { PriceField } from "@/components/common/PriceField";
import { useFormState } from "@/hooks/useFormState";
import { useEffect, useState } from "react";
import ServicePricingOverrides from "@/components/modals/ServicePricingOverrides";

const SERVICE_COLOR_OPTIONS = ["#2563eb", "#16a34a", "#dc2626", "#f59e0b", "#7c3aed", "#0891b2", "#db2777", "#4b5563"];

export default function AddService({ open, setAddServiceOpen, vendorId, locations = [], locationId, slug, onAdded }) {
  const [formErrors, setFormErrors] = useState({});
  const [services, setServices] = useState();
  const [loading, setLoading] = useState();
  const [error, setError] = useState();
  const {
    formState: serviceForm,
    setFormState: setServiceForm,
    handleChange: handleServiceChange,
    resetForm,
  } = useFormState({
    id: "",
    name: "",
    description: "",
    color: "#2563eb",
    price: "",
    duration: "",
    locationId: locationId || "",
    pricingMode: "GLOBAL",
    chargeIds: [],
    taxIds: [],
  });

  useEffect(() => {
    if (locationId) {
      setServiceForm((prev) => ({ ...prev, locationId }));
    }
  }, [locationId, setServiceForm]);

  const validationRules = {
    name: { required: true, message: "Service name is required" },
    price: { required: true, message: "Price is required" },
    duration: { required: true, message: "Duration is required" },
    locationId: { required: true, message: "Location is required" },
  };

  const handleAddService = async (e) => {
    e.preventDefault();
    const errors = validateForm(serviceForm, validationRules);
    setFormErrors(errors);
    if (Object.keys(errors).length) return;
    if (serviceForm.pricingMode === "CUSTOM" && !serviceForm.chargeIds.length && !serviceForm.taxIds.length) {
      setError("Choose at least one custom charge or tax, or select no additional charges.");
      return;
    }
    setLoading(true);

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/services/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...serviceForm, locationId: serviceForm.locationId || locationId, vendorId }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Service creation failed");
        setLoading(false);
        return;
      }

      resetForm();
      setAddServiceOpen(false);
      toast.success("Service has been created.");
      if (onAdded) onAdded();
    } catch (err) {
      console.error("Submit error:", err);
      setError("Something went wrong.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <Dialog open={open} onOpenChange={setAddServiceOpen}>
        <form onSubmit={handleAddService}>
          <DialogContent className="sm:max-w-[650px]">
            <DialogHeader>
              <DialogTitle>Add Service</DialogTitle>
            </DialogHeader>
            <div className="mb-3">
              <Label htmlFor="name">
                Service Name <span className="astrick">*</span>
              </Label>
              <Input id="name" name="name" onChange={handleServiceChange} value={serviceForm.name} />
              {formErrors && formErrors.name && <p className="text-sm text-red-500">{formErrors.name}</p>}
            </div>
            {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
            <div className="mb-2">
              <Label htmlFor="description">Description</Label>
              <Textarea name="description" onChange={handleServiceChange} value={serviceForm.description} />
            </div>
            <div className="mb-3">
              <Label htmlFor="color">Color</Label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {SERVICE_COLOR_OPTIONS.map((color) => (
                  <button key={color} type="button" aria-label={`Select ${color}`} onClick={() => setServiceForm((prev) => ({ ...prev, color }))} className={`h-8 w-8 rounded-full border transition ${serviceForm.color === color ? "border-foreground ring-2 ring-ring ring-offset-2" : "border-border"}`} style={{ backgroundColor: color }} />
                ))}
                <Input id="color" name="color" type="color" onChange={handleServiceChange} value={serviceForm.color} className="h-8 w-12 cursor-pointer p-1" />
              </div>
            </div>
            <div className="grid gap-2 grid-cols-12">
              <div className="col-span-6">
                <PriceField onChange={handleServiceChange} value={serviceForm.price} />
                {formErrors && formErrors.price && <p className="text-sm text-red-500">{formErrors.price}</p>}
              </div>
              <div className="col-span-6">
                <Label htmlFor="price">
                  Duration <span className="astrick">*</span>
                </Label>
                <div className="flex items-center">
                  <Input type="number" id="duration" name="duration" value={serviceForm.duration} placeholder="Enter duration" onChange={handleServiceChange} className="rounded-r-none" />
                  <span className="px-3 py-[7px] bg-muted text-muted-foreground rounded-r-md border border-l-0">min</span>
                </div>
                {formErrors && formErrors.duration && <p className="text-sm text-red-500">{formErrors.duration}</p>}
              </div>
            </div>
            <ServicePricingOverrides
              slug={slug}
              value={serviceForm}
              onChange={(pricing) => setServiceForm((current) => ({ ...current, ...pricing }))}
            />
            <div className="mt-3 grid gap-3 rounded-md border bg-slate-50 p-3">
              <p className="text-sm text-muted-foreground">
                New services use the payment defaults configured in Settings &gt; Deposits.
              </p>
            </div>
            <DialogFooter className="mt-4">
              <Button type="button" variant="secondary" onClick={() => setAddServiceOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={loading}>
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </form>
      </Dialog>
    </>
  );
}
