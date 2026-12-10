"use client";

import { useCallback, useEffect, useState } from "react";

// Client helpers for the team screens. Used by the owner dashboard and the professional portal;
// the server decides what each user may do (lib/team-access.js).

/** fetch + JSON; throws an Error carrying status and the response body on failure. */
export async function teamRequest(url, { method = "GET", body } = {}) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || data.message || "Request failed.");
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

/**
 * Team data from /api/professional-portal/team: professionals, locations (with business hours),
 * services, access levels, job titles, subscription limit and the viewer's permissions.
 * `vendorId` is needed for owners and platform admins; professionals get their own business.
 */
export function useTeamData(vendorId) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const url = `/api/professional-portal/team${vendorId ? `?vendorId=${encodeURIComponent(vendorId)}` : ""}`;

  const reload = useCallback(async () => {
    try {
      const next = await teamRequest(url);
      setData(next);
      setError("");
      return next;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  return { data, loading, error, reload, setData };
}

export function can(viewer, permission, mode = "view") {
  const value = viewer?.permissions?.[permission];
  return typeof value === "boolean" ? value : Boolean(value?.[mode]);
}

export const LOGIN_STATE_LABELS = {
  NONE: { label: "No login", className: "border-slate-200 bg-slate-50 text-slate-600" },
  INVITED: { label: "Invited", className: "border-amber-200 bg-amber-50 text-amber-800" },
  ACTIVE: { label: "Can log in", className: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  DISABLED: { label: "Login off", className: "border-red-200 bg-red-50 text-red-700" },
};

export const WEEK_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** A location's business hours as working-hours rows (every day present, Monday first). */
export function hoursFromLocation(location) {
  const byDay = Object.fromEntries((location?.businessHours || []).map((row) => [row.day, row]));
  return WEEK_DAYS.map((day) => {
    const row = byDay[day];
    const isWorking = Boolean(row?.isOpen && row.openTime && row.closeTime);
    return {
      day,
      isWorking,
      startTime: isWorking ? row.openTime : "09:00",
      endTime: isWorking ? row.closeTime : "17:00",
    };
  });
}

/** Problems with hours the API would reject, by day. */
export function validateHours(hours) {
  const errors = {};
  for (const row of hours) {
    if (!row.isWorking) continue;
    if (!row.startTime || !row.endTime) errors[row.day] = "Enter start and end times.";
    else if (row.endTime <= row.startTime) errors[row.day] = "End must be after start.";
  }
  return errors;
}
