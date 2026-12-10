"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import WorkingHoursEditor from "@/components/team/WorkingHoursEditor";
import { teamRequest, validateHours } from "@/components/team/team-api";

const SOURCE_NOTES = {
  PROFESSIONAL: "",
  LOCATION: "Using the location's business hours. Save to give this professional their own hours.",
  NONE: "No hours set, and the location has no business hours. Set the days this professional works.",
};

/** Loads and saves one professional's weekly hours. */
export default function WorkingHoursPanel({ professionalId, canModify = true }) {
  const url = `/api/professionals/${professionalId}/working-hours`;
  const [hours, setHours] = useState(null);
  const [source, setSource] = useState("");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    teamRequest(url)
      .then((data) => {
        if (!active) return;
        setHours(data.hours.map((row) => ({ ...row, startTime: row.startTime || "09:00", endTime: row.endTime || "17:00" })));
        setSource(data.source);
      })
      .catch((error) => active && toast.error(error.message));
    return () => {
      active = false;
    };
  }, [url]);

  const save = async () => {
    const problems = validateHours(hours);
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setSaving(true);
    try {
      const data = await teamRequest(url, { method: "PUT", body: { hours } });
      setSource(data.source);
      toast.success("Working hours saved.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  if (!hours) return <Loader2 className="size-4 animate-spin" aria-label="Loading working hours" />;

  return (
    <div className="space-y-3">
      {SOURCE_NOTES[source] && <p className="text-sm text-muted-foreground">{SOURCE_NOTES[source]}</p>}
      <WorkingHoursEditor value={hours} onChange={setHours} errors={errors} disabled={!canModify} idPrefix={`hours-${professionalId}`} />
      {canModify && (
        <div className="flex justify-end">
          <Button type="button" size="sm" disabled={saving} onClick={save}>
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />}Save hours
          </Button>
        </div>
      )}
    </div>
  );
}
