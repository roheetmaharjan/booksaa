"use client";

import { useEffect, useState } from "react";

// Dates in the portal are shown in the business time zone (the API returns it with each response),
// so a professional sees the same times as the business, whatever their device is set to.

export function formatTime(value, timeZone) {
  return new Intl.DateTimeFormat(undefined, { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export function formatDate(value, timeZone, options = { weekday: "short", day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat(undefined, { timeZone, ...options }).format(new Date(value));
}

export function formatRange(start, end, timeZone) {
  return `${formatTime(start, timeZone)} – ${formatTime(end, timeZone)}`;
}

/** "YYYY-MM-DDTHH:mm" wall-clock time in the business time zone (for FullCalendar, which runs in local time). */
export function toWallClock(value, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export const BOOKING_STATUS = {
  PENDING: { label: "Pending", className: "border-amber-200 bg-amber-50 text-amber-800" },
  CONFIRMED: { label: "Confirmed", className: "border-sky-200 bg-sky-50 text-sky-800" },
  CHECKED_IN: { label: "Checked in", className: "border-indigo-200 bg-indigo-50 text-indigo-800" },
  IN_SERVICE: { label: "In service", className: "border-violet-200 bg-violet-50 text-violet-800" },
  COMPLETED: { label: "Completed", className: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  CANCELED: { label: "Cancelled", className: "border-slate-200 bg-slate-50 text-slate-500" },
  PENDING_PAYMENT: { label: "Awaiting payment", className: "border-amber-200 bg-amber-50 text-amber-800" },
  PAYMENT_EXPIRED: { label: "Payment expired", className: "border-slate-200 bg-slate-50 text-slate-500" },
  DRAFT: { label: "Draft", className: "border-slate-200 bg-slate-50 text-slate-600" },
};

export function BookingStatusBadge({ status }) {
  const info = BOOKING_STATUS[status] || { label: status, className: "border-slate-200 bg-slate-50 text-slate-600" };
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${info.className}`}>{info.label}</span>;
}

/** GET a portal API; returns { data, error, loading, reload }. */
export function usePortalData(url) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!url) return undefined;
    let active = true;
    setState((current) => ({ ...current, loading: true }));
    fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Something went wrong.");
        if (active) setState({ data, error: "", loading: false });
      })
      .catch((error) => active && setState({ data: null, error: error.message, loading: false }));
    return () => {
      active = false;
    };
  }, [url, version]);

  return { ...state, reload: () => setVersion((value) => value + 1) };
}
