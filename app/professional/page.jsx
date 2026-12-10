"use client";

import Link from "next/link";
import { CalendarCheck, CalendarDays, CalendarRange, CheckCircle2, Loader2 } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PortalPage } from "@/components/professional_portal/ProfessionalLayoutShell";
import { BookingCard } from "@/components/professional_portal/BookingCard";
import { formatDate, usePortalData } from "@/components/professional_portal/portal-format";

function Stat({ icon: Icon, label, value }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <span className="rounded-md bg-muted p-2"><Icon className="size-5 text-slate-700" /></span>
        <div>
          <p className="text-2xl font-semibold text-slate-900">{value}</p>
          <p className="text-xs text-muted-foreground">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export default function ProfessionalDashboardPage() {
  const { data, error, loading } = usePortalData("/api/professional-portal/dashboard");

  if (loading && !data) return <div className="flex min-h-64 items-center justify-center"><Loader2 className="size-6 animate-spin" aria-label="Loading dashboard" /></div>;
  if (error) return <PortalPage title="Dashboard"><Alert variant="destructive"><AlertTitle>{error}</AlertTitle></Alert></PortalPage>;

  const { timeZone, todayBookings, nextBooking, week } = data;
  return (
    <PortalPage title="Dashboard" description={formatDate(new Date(), timeZone, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={CalendarDays} label="Appointments today" value={todayBookings.length} />
        <Stat icon={CalendarRange} label="This week" value={week.total} />
        <Stat icon={CalendarCheck} label="Still to come this week" value={week.upcoming} />
        <Stat icon={CheckCircle2} label="Completed this week" value={week.completed} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base">Today</CardTitle>
            <Button asChild variant="outline" size="sm"><Link href="/professional/schedule">Open schedule</Link></Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {todayBookings.length === 0 ? (
              <p className="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">No appointments today.</p>
            ) : (
              todayBookings.map((booking) => <BookingCard key={booking.id} booking={booking} timeZone={timeZone} />)
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Next appointment</CardTitle>
          </CardHeader>
          <CardContent>
            {nextBooking ? (
              <BookingCard booking={nextBooking} timeZone={timeZone} showDate />
            ) : (
              <p className="text-sm text-muted-foreground">Nothing coming up.</p>
            )}
            <Button asChild variant="link" className="mt-2 h-auto px-0"><Link href="/professional/bookings">See all bookings</Link></Button>
          </CardContent>
        </Card>
      </div>
      <p className="text-xs text-muted-foreground">Times are in the business time zone ({timeZone}).</p>
    </PortalPage>
  );
}
