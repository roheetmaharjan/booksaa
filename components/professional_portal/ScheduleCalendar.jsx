"use client";

import { useCallback, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import dayGridPlugin from "@fullcalendar/daygrid";
import { toWallClock } from "@/components/professional_portal/portal-format";

const DAY_INDEX = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Read-only calendar of the professional's bookings and time off, with working hours shaded.
 * FullCalendar runs in the device's local time; events are given as wall-clock times in the
 * business time zone, so the calendar shows business times whatever the device is set to.
 */
export default function ScheduleCalendar({ onSelectBooking }) {
  const [timeZone, setTimeZone] = useState("");
  const [businessHours, setBusinessHours] = useState(false);
  const [error, setError] = useState("");

  const loadEvents = useCallback(async (info, success, failure) => {
    try {
      // The visible range is in wall-clock time; pad a day each side to cover any time zone gap.
      const from = new Date(info.start.getTime() - DAY_MS).toISOString();
      const to = new Date(info.end.getTime() + DAY_MS).toISOString();
      const response = await fetch(`/api/professional-portal/schedule?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to load your schedule.");

      setTimeZone(data.timeZone);
      setError("");
      const working = data.workingHours.hours
        .filter((row) => row.isWorking && row.startTime && row.endTime)
        .map((row) => ({ daysOfWeek: [DAY_INDEX[row.day]], startTime: row.startTime, endTime: row.endTime }));
      setBusinessHours(working.length ? working : false);

      success([
        ...data.bookings.map((booking) => ({
          id: booking.id,
          title: `${booking.service?.name || "Booking"} · ${booking.customer.name}`,
          start: toWallClock(booking.start, data.timeZone),
          end: toWallClock(booking.end, data.timeZone),
          backgroundColor: booking.service?.color || "#2563eb",
          borderColor: booking.service?.color || "#2563eb",
          extendedProps: { booking, timeZone: data.timeZone },
        })),
        ...data.timeOff.map((entry) => ({
          id: `off-${entry.id}`,
          title: entry.reason ? `Time off: ${entry.reason}` : "Time off",
          start: toWallClock(entry.startsAt, data.timeZone),
          end: toWallClock(entry.endsAt, data.timeZone),
          display: "background",
          backgroundColor: "#94a3b8",
        })),
        // All-day time off also gets a label in the all-day row and month view.
        ...data.timeOff.filter((entry) => entry.allDay).map((entry) => ({
          id: `off-label-${entry.id}`,
          title: entry.reason ? `Time off: ${entry.reason}` : "Time off",
          start: entry.startDate,
          end: new Date(Date.parse(`${entry.endDate}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10),
          allDay: true,
          backgroundColor: "#e2e8f0",
          borderColor: "#cbd5e1",
          textColor: "#334155",
          classNames: ["pointer-events-none"],
        })),
      ]);
    } catch (err) {
      setError(err.message);
      failure(err);
    }
  }, []);

  return (
    <div className="space-y-2">
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="rounded-lg border p-2">
        <FullCalendar
          plugins={[timeGridPlugin, dayGridPlugin]}
          initialView="timeGridDay"
          headerToolbar={{ left: "prev,next today", center: "title", right: "timeGridDay,timeGridWeek,dayGridMonth" }}
          buttonText={{ today: "Today", day: "Day", week: "Week", month: "Month" }}
          firstDay={1}
          height="auto"
          slotMinTime="06:00:00"
          slotMaxTime="22:00:00"
          nowIndicator
          allDaySlot
          businessHours={businessHours}
          events={loadEvents}
          eventClick={(info) => info.event.extendedProps.booking && onSelectBooking?.(info.event.extendedProps.booking, info.event.extendedProps.timeZone)}
        />
      </div>
      {timeZone && <p className="text-xs text-muted-foreground">Times are in the business time zone ({timeZone}). Shaded hours are outside your working hours; grey blocks are time off.</p>}
    </div>
  );
}
