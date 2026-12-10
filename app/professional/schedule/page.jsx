"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PortalPage } from "@/components/professional_portal/ProfessionalLayoutShell";
import { BookingCard } from "@/components/professional_portal/BookingCard";

const ScheduleCalendar = dynamic(() => import("@/components/professional_portal/ScheduleCalendar"), {
  ssr: false,
  loading: () => <div className="flex min-h-64 items-center justify-center"><Loader2 className="size-6 animate-spin" aria-label="Loading schedule" /></div>,
});

export default function ProfessionalSchedulePage() {
  const [selected, setSelected] = useState(null);

  return (
    <PortalPage title="Schedule" description="Your daily and weekly appointments, working hours and time off.">
      <ScheduleCalendar onSelectBooking={(booking, timeZone) => setSelected({ booking, timeZone })} />
      {selected && (
        <Dialog open onOpenChange={(open) => !open && setSelected(null)}>
          <DialogContent className="sm:max-w-[440px]">
            <DialogHeader>
              <DialogTitle>Appointment</DialogTitle>
            </DialogHeader>
            <BookingCard booking={selected.booking} timeZone={selected.timeZone} showDate />
          </DialogContent>
        </Dialog>
      )}
    </PortalPage>
  );
}
