"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CalendarOff, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { teamRequest } from "@/components/team/team-api";

const EMPTY = { allDay: true, startDate: "", endDate: "", startTime: "09:00", endTime: "17:00", reason: "" };

function describe(entry) {
  const sameDay = entry.startDate === entry.endDate;
  if (entry.allDay) return sameDay ? `${entry.startDate}, all day` : `${entry.startDate} to ${entry.endDate}, all day`;
  return sameDay ? `${entry.startDate}, ${entry.startTime}–${entry.endTime}` : `${entry.startDate} ${entry.startTime} to ${entry.endDate} ${entry.endTime}`;
}

function formatBooking(booking) {
  const when = new Date(booking.scheduledAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  return [when, booking.serviceName, booking.customerName].filter(Boolean).join(" · ");
}

/**
 * Upcoming time off for one professional, with add and delete. Bookings inside new time off are
 * listed for confirmation and never cancelled automatically.
 */
export default function TimeOffManager({ professionalId, professionalName, canModify = true }) {
  const base = `/api/professionals/${professionalId}/time-off`;
  const [entries, setEntries] = useState(null);
  const [timeZone, setTimeZone] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(null);

  const load = async () => {
    try {
      const data = await teamRequest(base);
      setEntries(data.timeOff);
      setTimeZone(data.timeZone);
    } catch (error) {
      toast.error(error.message);
      setEntries([]);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  const submit = async (force = false) => {
    setSaving(true);
    try {
      const body = { ...form, endDate: form.endDate || form.startDate, force };
      if (body.allDay) {
        delete body.startTime;
        delete body.endTime;
      }
      await teamRequest(base, { method: "POST", body });
      toast.success("Time off added.");
      setForm(EMPTY);
      setConflict(null);
      await load();
    } catch (error) {
      if (error.data?.code === "BOOKINGS_CONFLICT") setConflict(error.data);
      else toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (entry) => {
    if (!window.confirm(`Delete time off on ${describe(entry)}?`)) return;
    try {
      await teamRequest(`${base}/${entry.id}`, { method: "DELETE" });
      toast.success("Time off deleted.");
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-medium">Upcoming time off</p>
        {entries === null ? (
          <Loader2 className="size-4 animate-spin" aria-label="Loading time off" />
        ) : entries.length === 0 ? (
          <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">No upcoming time off.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="flex items-start gap-2">
                  <CalendarOff className="mt-0.5 size-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm">{describe(entry)}</p>
                    {entry.reason && <p className="text-xs text-muted-foreground">{entry.reason}</p>}
                  </div>
                </div>
                {canModify && (
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-red-600" aria-label="Delete time off" onClick={() => remove(entry)}>
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {timeZone && <p className="text-xs text-muted-foreground">Times are in the business time zone ({timeZone}).</p>}
      </div>

      {canModify && (
        <div className="space-y-3 rounded-md border p-3">
          <p className="text-sm font-medium">Add time off</p>
          <div className="flex items-center gap-2">
            <Checkbox id="time-off-all-day" checked={form.allDay} onCheckedChange={(checked) => set({ allDay: checked === true })} />
            <Label htmlFor="time-off-all-day" className="font-normal">All day</Label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="time-off-start">From</Label>
              <div className="flex gap-2">
                <Input id="time-off-start" type="date" value={form.startDate} onChange={(event) => set({ startDate: event.target.value })} />
                {!form.allDay && <Input type="time" aria-label="Start time" className="w-28" value={form.startTime} onChange={(event) => set({ startTime: event.target.value })} />}
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="time-off-end">To</Label>
              <div className="flex gap-2">
                <Input id="time-off-end" type="date" value={form.endDate} min={form.startDate || undefined} placeholder="Same day" onChange={(event) => set({ endDate: event.target.value })} />
                {!form.allDay && <Input type="time" aria-label="End time" className="w-28" value={form.endTime} onChange={(event) => set({ endTime: event.target.value })} />}
              </div>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="time-off-reason">Reason (optional)</Label>
              <Input id="time-off-reason" maxLength={200} value={form.reason} placeholder="e.g. Holiday" onChange={(event) => set({ reason: event.target.value })} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Leave "To" empty for a single day.</p>
          <div className="flex justify-end">
            <Button type="button" size="sm" disabled={saving || !form.startDate} onClick={() => submit(false)}>
              {saving && <Loader2 className="mr-2 size-4 animate-spin" />}Add time off
            </Button>
          </div>
        </div>
      )}

      {conflict && (
        <Dialog open onOpenChange={(open) => !open && setConflict(null)}>
          <DialogContent className="sm:max-w-[480px]">
            <DialogHeader>
              <DialogTitle>Bookings during this time off</DialogTitle>
              <DialogDescription>
                {professionalName || "This professional"} has {conflict.bookings.length} booking{conflict.bookings.length === 1 ? "" : "s"} in this period.
                They won't be cancelled. After saving, reassign or reschedule them in the calendar.
              </DialogDescription>
            </DialogHeader>
            <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
              {conflict.bookings.map((booking) => <li key={booking.id}>{formatBooking(booking)}</li>)}
            </ul>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConflict(null)}>Cancel</Button>
              <Button type="button" disabled={saving} onClick={() => submit(true)}>
                {saving && <Loader2 className="mr-2 size-4 animate-spin" />}Save time off anyway
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
