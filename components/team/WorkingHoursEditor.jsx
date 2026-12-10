"use client";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

/** Weekly hours, one block per day. `value` is a list of { day, isWorking, startTime, endTime }. */
export default function WorkingHoursEditor({ value, onChange, errors = {}, disabled = false, idPrefix = "hours" }) {
  const update = (day, patch) => onChange(value.map((row) => (row.day === day ? { ...row, ...patch } : row)));

  return (
    <div className="divide-y rounded-md border">
      {value.map((row) => (
        <div key={row.day} className="flex flex-wrap items-center gap-3 px-3 py-2">
          <div className="flex w-36 items-center gap-2">
            <Switch
              id={`${idPrefix}-${row.day}`}
              aria-label={`Works on ${row.day}`}
              checked={row.isWorking}
              disabled={disabled}
              onCheckedChange={(checked) => update(row.day, { isWorking: checked })}
            />
            <label htmlFor={`${idPrefix}-${row.day}`} className="text-sm font-medium">{row.day}</label>
          </div>
          {row.isWorking ? (
            <div className="flex items-center gap-2">
              <Input
                type="time"
                aria-label={`${row.day} start`}
                className="h-8 w-28"
                value={row.startTime || ""}
                disabled={disabled}
                onChange={(event) => update(row.day, { startTime: event.target.value })}
              />
              <span className="text-sm text-muted-foreground">to</span>
              <Input
                type="time"
                aria-label={`${row.day} end`}
                className="h-8 w-28"
                value={row.endTime || ""}
                disabled={disabled}
                onChange={(event) => update(row.day, { endTime: event.target.value })}
              />
            </div>
          ) : (
            <span className="text-sm text-muted-foreground">Not working</span>
          )}
          {errors[row.day] && <p className="w-full text-xs text-red-600">{errors[row.day]}</p>}
        </div>
      ))}
    </div>
  );
}
