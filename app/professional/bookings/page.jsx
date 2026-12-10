"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PortalPage } from "@/components/professional_portal/ProfessionalLayoutShell";
import { BookingCard } from "@/components/professional_portal/BookingCard";
import { BOOKING_STATUS, usePortalData } from "@/components/professional_portal/portal-format";

export default function ProfessionalBookingsPage() {
  const [scope, setScope] = useState("upcoming");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ scope, page: String(page), ...(status !== "all" ? { status } : {}) });
  const { data, error, loading } = usePortalData(`/api/professional-portal/bookings?${params.toString()}`);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const changeScope = (value) => {
    setScope(value);
    setPage(1);
  };

  return (
    <PortalPage title="My Bookings" description="Appointments booked with you.">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={scope} onValueChange={changeScope}>
          <TabsList>
            <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
            <TabsTrigger value="past">Past</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        <Select value={status} onValueChange={(value) => { setStatus(value); setPage(1); }}>
          <SelectTrigger className="w-48" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {Object.entries(BOOKING_STATUS).map(([key, info]) => <SelectItem key={key} value={key}>{info.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {error && <Alert variant="destructive"><AlertTitle>{error}</AlertTitle></Alert>}
      {loading && !data ? (
        <div className="flex min-h-40 items-center justify-center"><Loader2 className="size-6 animate-spin" aria-label="Loading bookings" /></div>
      ) : data && (
        <>
          {data.bookings.length === 0 ? (
            <p className="rounded-md border border-dashed px-3 py-10 text-center text-sm text-muted-foreground">No bookings here.</p>
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {data.bookings.map((booking) => <BookingCard key={booking.id} booking={booking} timeZone={data.timeZone} showDate />)}
            </div>
          )}
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>{data.total} booking{data.total === 1 ? "" : "s"} · times in {data.timeZone}</span>
            {pages > 1 && (
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</Button>
                <span>Page {page} of {pages}</span>
                <Button variant="outline" size="sm" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            )}
          </div>
        </>
      )}
    </PortalPage>
  );
}
