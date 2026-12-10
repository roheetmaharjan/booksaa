"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

/** Picks the services a professional offers, from those at their location. `value` is a list of ids. */
export default function ServicesPicker({ services = [], locationId, value = [], onChange, disabled = false }) {
  const available = services.filter((service) => !locationId || service.locationId === locationId);
  const selected = new Set(value);
  const toggle = (id, checked) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    onChange([...next]);
  };

  if (!available.length) {
    return <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">No services at this location yet.</p>;
  }

  return (
    <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
      {available.map((service) => {
        const id = `service-${service.id}`;
        return (
          <div key={service.id} className="flex items-center gap-2 rounded px-1 py-1 hover:bg-muted/50">
            <Checkbox id={id} checked={selected.has(service.id)} disabled={disabled} onCheckedChange={(checked) => toggle(service.id, checked === true)} />
            <Label htmlFor={id} className="flex flex-1 cursor-pointer justify-between gap-2 text-sm font-normal">
              <span>{service.name}</span>
              <span className="text-muted-foreground">{service.duration} min</span>
            </Label>
          </div>
        );
      })}
    </div>
  );
}
