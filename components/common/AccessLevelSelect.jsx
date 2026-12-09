"use client";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ASSIGNABLE_ACCESS_LEVELS, getAccessLevel } from "@/constants/access-levels";

/** Picks which access level a team member gets. Permissions per level are set under Settings → Access Levels. */
export default function AccessLevelSelect({ id = "accessLevel", value, onChange, error }) {
  const selected = getAccessLevel(value);
  return (
    <div className="mb-3">
      <Label htmlFor={id}>Access Level <span className="astrick">*</span></Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue placeholder="Select an access level" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {ASSIGNABLE_ACCESS_LEVELS.map((level) => (
              <SelectItem key={level.key} value={level.key}>{level.label}</SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {selected && <p className="mt-1 text-xs text-muted-foreground">{selected.description}</p>}
      {error && <p className="text-sm text-red-500">{error}</p>}
    </div>
  );
}
