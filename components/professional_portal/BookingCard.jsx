"use client";

import { Clock, MapPin, Phone, Mail, StickyNote } from "lucide-react";
import { BookingStatusBadge, formatDate, formatRange } from "@/components/professional_portal/portal-format";

/** One booking: time, service, customer (contact details only when the API included them), status. */
export function BookingCard({ booking, timeZone, showDate = false }) {
  return (
    <div className="flex gap-3 rounded-lg border p-3">
      <span className="w-1 shrink-0 rounded-full" style={{ backgroundColor: booking.service?.color || "#2563eb" }} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium text-slate-900">{booking.service?.name || "Service"}</p>
          <BookingStatusBadge status={booking.status} />
        </div>
        <p className="flex items-center gap-1.5 text-sm text-slate-700">
          <Clock className="size-3.5 text-muted-foreground" />
          {showDate && `${formatDate(booking.start, timeZone)} · `}
          {formatRange(booking.start, booking.end, timeZone)}
        </p>
        <p className="text-sm text-slate-700">{booking.customer.name}</p>
        {(booking.customer.phone || booking.customer.email) && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {booking.customer.phone && <span className="flex items-center gap-1"><Phone className="size-3" />{booking.customer.phone}</span>}
            {booking.customer.email && <span className="flex items-center gap-1"><Mail className="size-3" />{booking.customer.email}</span>}
          </div>
        )}
        {booking.location?.name && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3" />{booking.location.name}</p>
        )}
        {booking.notes && (
          <p className="flex items-start gap-1 text-xs text-muted-foreground"><StickyNote className="mt-0.5 size-3" />{booking.notes}</p>
        )}
      </div>
    </div>
  );
}
