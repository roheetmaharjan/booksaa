"use client";

import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEFAULT_PROFESSIONAL_ACCESS_LEVEL } from "@/constants/access-levels";

/**
 * Picks which of the business's access levels a team member gets (built-in or custom).
 * `value` is an access level id. With no value, it selects the built-in Professionals level.
 * Permissions per level are set under Settings → Access Levels.
 */
export default function AccessLevelSelect({ id = "accessLevelId", vendorId, value, onChange, error }) {
  const [levels, setLevels] = useState([]);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!vendorId) return undefined;
    let active = true;
    fetch(`/api/businesses/access-levels?vendorId=${encodeURIComponent(vendorId)}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Unable to load access levels.");
        if (active) setLevels(data.accessLevels.filter((level) => level.assignable));
      })
      .catch((err) => active && setLoadError(err.message));
    return () => {
      active = false;
    };
  }, [vendorId]);

  useEffect(() => {
    if (value || !levels.length) return;
    const fallback = levels.find((level) => level.isSystem && level.baseLevel === DEFAULT_PROFESSIONAL_ACCESS_LEVEL);
    if (fallback) onChange(fallback.id);
  }, [value, levels, onChange]);

  const selected = levels.find((level) => level.id === value);
  const builtIn = levels.filter((level) => level.isSystem);
  const custom = levels.filter((level) => !level.isSystem);

  return (
    <div className="mb-3">
      <Label htmlFor={id}>Access Level <span className="astrick">*</span></Label>
      <Select value={value || ""} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue placeholder={levels.length ? "Select an access level" : "Loading..."} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {builtIn.map((level) => (
              <SelectItem key={level.id} value={level.id}>{level.name}</SelectItem>
            ))}
          </SelectGroup>
          {custom.length > 0 && (
            <SelectGroup>
              {custom.map((level) => (
                <SelectItem key={level.id} value={level.id}>{level.name}</SelectItem>
              ))}
            </SelectGroup>
          )}
        </SelectContent>
      </Select>
      {selected?.description && <p className="mt-1 text-xs text-muted-foreground">{selected.description}</p>}
      {(error || loadError) && <p className="text-sm text-red-500">{error || loadError}</p>}
    </div>
  );
}
