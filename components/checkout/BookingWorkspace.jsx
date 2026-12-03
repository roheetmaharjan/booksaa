"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { addDays, addMinutes, addMonths, endOfMonth, endOfWeek, format, isSameDay, startOfDay, startOfMonth, startOfWeek } from "date-fns";
import { Calendar, dateFnsLocalizer, Views } from "react-big-calendar";
import { format as formatDate, getDay, parse, startOfWeek as getWeekStart } from "date-fns";
import enUS from "date-fns/locale/en-US";
import { CalendarDays, Calendar as CalendarIcon, ChevronLeft, ChevronRight, Kanban, Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Loading from "@/components/common/Loading";
import NewAppointment from "@/components/common/NewAppointment";
import ResourceHeader from "@/components/common/ResourceHeader";
import { AppointmentCard } from "@/components/checkout/AppointmentCard";
import { AppointmentDetail } from "@/components/checkout/AppointmentDetail";
import { STAGES, currency } from "@/lib/appointments";
import { filterDueBookings } from "@/lib/checkout-utils";
import { getNextBookableDate, isBookableSlot, toAppointment, groupAppointmentsByPayment } from "@/lib/booking-workspace";
import "react-big-calendar/lib/css/react-big-calendar.css";

const locales = { "en-US": enUS };
const localizer = dateFnsLocalizer({
  format: formatDate,
  parse,
  startOfWeek: getWeekStart,
  getDay,
  locales,
});

const CALENDAR_VIEWS = [
  { label: "Day", value: Views.DAY },
  { label: "Week", value: Views.WEEK },
  { label: "Month", value: Views.MONTH },
];

function formatWorkspaceDate(date, board, view) {
  if (board || view === Views.DAY) {
    return isSameDay(date, new Date())
      ? `Today, ${format(date, "MMM d, yyyy")}`
      : format(date, "EEE, MMM d, yyyy");
  }

  const start = view === Views.WEEK ? startOfWeek(date) : startOfMonth(date);
  const end = view === Views.WEEK ? endOfWeek(date) : endOfMonth(date);
  const startFormat = start.getFullYear() === end.getFullYear() ? "MMM d" : "MMM d, yyyy";
  return `${format(start, startFormat)} – ${format(end, "MMM d, yyyy")}`;
}

function getDateFromSearch(value) {
  if (!value) return new Date();
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function getCalendarRange(date, view, board) {
  if (board || view === Views.DAY) {
    const start = startOfDay(date);
    return { start, end: start };
  }
  if (view === Views.WEEK) {
    return { start: startOfWeek(date), end: endOfWeek(date) };
  }
  return {
    start: startOfWeek(startOfMonth(date)),
    end: endOfWeek(endOfMonth(date)),
  };
}

function EventComponent({ event }) {
  return (
    <div className="rbc-custom-event flex h-full flex-col gap-px overflow-hidden px-1.5 py-1">
      <span className="rbc-ev-title">{event.title}</span>
      <span className="rbc-ev-sub">{event.bookingService.name}</span>
      <span className="rbc-ev-time">{format(event.start, "h:mm a")}</span>
    </div>
  );
}

function getAddedServiceStart(appointment) {
  const lastService = appointment?.services?.at(-1);
  if (lastService?.scheduledEnd) return new Date(lastService.scheduledEnd);
  if (lastService?.scheduledAt) return new Date(lastService.scheduledAt);
  return new Date();
}

export default function BookingWorkspace({ initialView = "board" }) {
  const routeParams = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = typeof routeParams?.slug === "string" ? routeParams.slug : "";
  const board = pathname?.endsWith("/checkout") || initialView === "board" && !pathname?.endsWith("/calendar");
  const locationId = searchParams.get("locationId") || "";
  const bookingIdFromUrl = searchParams.get("bookingId") || "";

  const [vendor, setVendor] = useState(null);
  const [settings, setSettings] = useState({ currencyCode: "USD", cashPaymentsEnabled: false });
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [loadingVendor, setLoadingVendor] = useState(true);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [loadedBookingsKey, setLoadedBookingsKey] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [query, setQuery] = useState("");
  const [staff, setStaff] = useState("ALL");
  const [selectedDate, setSelectedDate] = useState(() => getDateFromSearch(searchParams.get("date")));
  const [calendarView, setCalendarView] = useState(() => CALENDAR_VIEWS.some((view) => view.value === searchParams.get("calendarView")) ? searchParams.get("calendarView") : Views.DAY);
  const [selectedId, setSelectedId] = useState(bookingIdFromUrl);
  const [selectionDismissed, setSelectionDismissed] = useState(false);
  const [draggedAppointment, setDraggedAppointment] = useState(null);
  const [appointmentDialogOpen, setAppointmentDialogOpen] = useState(false);
  const [bookingStart, setBookingStart] = useState(null);
  const [bookingProfessionalId, setBookingProfessionalId] = useState("");
  const [addServiceOpen, setAddServiceOpen] = useState(false);
  const bookingRequestSequence = useRef(0);

  const professionals = vendor?.professionals || [];
  const services = vendor?.services || [];
  const selectedLocationId = locationId || vendor?.selectedLocationId || vendor?.defaultLocationId || vendor?.locations?.[0]?.id || "";
  const currencyCode = settings.currencyCode || vendor?.currencyCode || "USD";
  const requestRange = useMemo(() => getCalendarRange(selectedDate, calendarView, board), [selectedDate, calendarView, board]);
  const requestKey = `${selectedLocationId}|${requestRange.start.toISOString()}|${requestRange.end.toISOString()}`;

  const setSearchParam = useCallback((key, value) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  useEffect(() => {
    const dateParam = searchParams.get("date");
    if (dateParam) setSelectedDate(getDateFromSearch(dateParam));
    const viewParam = searchParams.get("calendarView");
    if (CALENDAR_VIEWS.some((view) => view.value === viewParam)) setCalendarView(viewParam);
    const bookingId = searchParams.get("bookingId");
    if (bookingId) setSelectedId(bookingId);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    const loadVendor = async () => {
      setLoadingVendor(true);
      try {
        const currentResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/current${slug ? `?slug=${encodeURIComponent(slug)}` : ""}`, { cache: "no-store" });
        const currentData = await currentResponse.json();
        if (!currentResponse.ok || !currentData.vendor?.id) throw new Error(currentData.error || "Unable to load business.");

        const query = locationId ? `?locationId=${encodeURIComponent(locationId)}` : "";
        const vendorResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${encodeURIComponent(currentData.vendor.id)}${query}`, { cache: "no-store" });
        const vendorData = await vendorResponse.json();
        if (!vendorResponse.ok) throw new Error(vendorData.error || "Unable to load business details.");
        if (active) setVendor(vendorData);
      } catch (error) {
        if (active) {
          setVendor(null);
          toast.error(error.message || "Unable to load business.");
        }
      } finally {
        if (active) setLoadingVendor(false);
      }
    };

    loadVendor();
    return () => {
      active = false;
    };
  }, [locationId, slug]);

  useEffect(() => {
    let active = true;
    const query = slug ? `?slug=${encodeURIComponent(slug)}` : "";
    fetch(`/api/businesses/settings${query}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load business settings.");
        if (active) {
          setSettings(result.settings);
          setSettingsLoaded(true);
        }
      })
      .catch((error) => {
        if (active) toast.error(error.message || "Unable to load business settings.");
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const refreshBookings = useCallback(async () => {
    if (!vendor) return;
    const requestId = ++bookingRequestSequence.current;
    const params = new URLSearchParams({
      start: requestRange.start.toISOString(),
      end: requestRange.end.toISOString(),
    });
    if (selectedLocationId) params.set("locationId", selectedLocationId);

    setLoadingBookings(true);
    setBookingError("");
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/bookings?${params.toString()}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load appointments.");
      if (requestId !== bookingRequestSequence.current) return;
      setBookings(result.bookings || []);
      setLoadedBookingsKey(requestKey);
    } catch (error) {
      if (requestId !== bookingRequestSequence.current) return;
      setBookingError(error.message || "Unable to load appointments.");
      toast.error(error.message || "Unable to load appointments.");
    } finally {
      if (requestId === bookingRequestSequence.current) setLoadingBookings(false);
    }
  }, [requestKey, requestRange, selectedLocationId, vendor]);

  useEffect(() => {
    refreshBookings();
  }, [refreshBookings]);

  const appointments = useMemo(() => {
    const source = board ? filterDueBookings(bookings, selectedDate) : bookings;
    return groupAppointmentsByPayment(source.map(toAppointment));
  }, [board, bookings, selectedDate]);

  useEffect(() => {
    if (bookingIdFromUrl) {
      const matchingAppointment = appointments.find((appointment) => appointment.bookingIds.includes(bookingIdFromUrl));
      if (matchingAppointment && !selectionDismissed) setSelectedId(matchingAppointment.id);
      else if (loadedBookingsKey === requestKey && !loadingBookings) {
        setSelectedId("");
        setSearchParam("bookingId", "");
      }
      return;
    }
    if (selectedId && !appointments.some((appointment) => appointment.bookingIds.includes(selectedId)) && loadedBookingsKey === requestKey && !loadingBookings) {
      setSelectedId("");
    }
  }, [appointments, bookingIdFromUrl, loadedBookingsKey, loadingBookings, requestKey, selectedId, selectionDismissed, setSearchParam]);

  const selected = appointments.find((appointment) => appointment.bookingIds.includes(selectedId)) || null;
  const staffOptions = ["ALL", ...new Set([
    ...professionals.map((professional) => professional.name),
    ...appointments.flatMap((appointment) => appointment.services.map((service) => service.staff)),
  ].filter(Boolean))];
  const normalizedQuery = query.trim().toLowerCase();
  const matchesAppointment = (appointment) =>
    !normalizedQuery ||
    [appointment.client, appointment.phone, appointment.email, ...appointment.services.map((service) => service.name)]
      .some((value) => String(value || "").toLowerCase().includes(normalizedQuery));
  const matchesStaff = (appointment) => staff === "ALL" || appointment.services.some((service) => service.staff === staff);
  const filteredAppointments = appointments.filter((appointment) => matchesAppointment(appointment) && matchesStaff(appointment));
  const revenue = appointments.filter((appointment) => appointment.paid).reduce((sum, appointment) => sum + Number(appointment.paid.total || 0), 0);
  const inShopCount = appointments.filter((appointment) => appointment.stage === "arrived").length;
  const resources = professionals.map((professional) => ({ id: professional.id, title: professional.name, roleName: professional.role?.name || "" }));
  const visibleResources = staff === "ALL" ? resources : resources.filter((resource) => resource.title === staff);
  const events = filteredAppointments.flatMap((appointment) =>
    appointment.services.map((service) => {
      if (!service.scheduledAt) return null;
      const start = new Date(service.scheduledAt);
      const end = service.scheduledEnd ? new Date(service.scheduledEnd) : addMinutes(start, service.duration || 30);
      return {
        id: service.bookingId,
        title: appointment.client,
        start,
        end,
        resourceId: service.professionalId || appointment.professionalId,
        resource: appointment,
        bookingService: service,
        color: service.color || "#2563eb",
      };
    }).filter((event) => event && !Number.isNaN(event.start.getTime()) && !Number.isNaN(event.end.getTime())),
  );

  const handleSelectAppointment = (appointment) => {
    setSelectionDismissed(false);
    setSelectedId(appointment.id);
    setSearchParam("bookingId", appointment.id);
  };

  const handleDateChange = (date) => {
    setSelectedDate(date);
    setSearchParam("date", format(date, "yyyy-MM-dd"));
  };

  const handleCalendarViewChange = (view) => {
    setCalendarView(view);
    setSearchParam("calendarView", view);
  };

  const changeView = (view) => {
    const nextPath = `/${slug}/${view === "calendar" ? "calendar" : "checkout"}`;
    const params = new URLSearchParams(searchParams.toString());
    if (view === "board" && selected?.services[0]?.scheduledAt) {
      params.set("date", format(new Date(selected.services[0].scheduledAt), "yyyy-MM-dd"));
    }
    const query = params.toString();
    router.push(query ? `${nextPath}?${query}` : nextPath);
  };

  const navigateDate = (direction) => {
    const delta = direction === "previous" ? -1 : 1;
    const nextDate = board || calendarView === Views.DAY
      ? addDays(selectedDate, delta)
      : calendarView === Views.WEEK
        ? addDays(selectedDate, delta * 7)
        : addMonths(selectedDate, delta);
    handleDateChange(nextDate);
  };

  const openNewAppointment = (date = getNextBookableDate(), professionalId = professionals[0]?.id || "") => {
    if (!isBookableSlot(date)) {
      toast.error("Please choose a future date and time.");
      return;
    }
    setBookingStart(date);
    setBookingProfessionalId(professionalId);
    setAppointmentDialogOpen(true);
  };

  const handleBookingSuccess = async (result) => {
    const createdBookingId = result?.booking?.id || result?.bookings?.[0]?.id;
    if (createdBookingId) {
      setSelectionDismissed(false);
      setSelectedId(createdBookingId);
      setSearchParam("bookingId", createdBookingId);
    }
    const createdStart = result?.booking?.scheduledAt ? new Date(result.booking.scheduledAt) : null;
    if (createdStart && !Number.isNaN(createdStart.getTime()) && !isSameDay(createdStart, selectedDate)) {
      handleDateChange(createdStart);
    } else {
      await refreshBookings();
    }
    setAppointmentDialogOpen(false);
    setAddServiceOpen(false);
  };

  const updateStage = async (appointment, stage) => {
    const label = STAGES.find((item) => item.id === stage)?.label || stage;
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/bookings/${appointment.id}/checkout`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage, bookingIds: appointment.bookingIds }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update appointment.");
      toast.success(`${appointment.client} moved to ${label}`);
      await refreshBookings();
    } catch (error) {
      toast.error(error.message || "Unable to update appointment.");
    }
  };

  const completeCheckout = async (appointment, amountPaid, paymentMethod) => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/bookings/${appointment.id}/checkout`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountPaid, paymentMethod, bookingIds: appointment.bookingIds }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to complete checkout.");
      toast.success(`Checked out — ${currency(amountPaid, currencyCode)}`);
      await refreshBookings();
    } catch (error) {
      toast.error(error.message || "Unable to complete checkout.");
    }
  };

  const handleDrop = (event, stage) => {
    event.preventDefault();
    const appointment = draggedAppointment;
    setDraggedAppointment(null);
    if (!appointment || appointment.stage === stage) return;
    if (stage === "completed") {
      handleSelectAppointment(appointment);
      return;
    }
    updateStage(appointment, stage);
  };

  const addedServiceStart = useMemo(() => selected ? getAddedServiceStart(selected) : null, [selected]);
  const availableServices = useMemo(
    () => addServiceOpen && selected
      ? services.filter((service) => !selected.services.some((bookedService) => bookedService.id === service.id))
      : services,
    [addServiceOpen, selected, services],
  );
  const initialCustomer = useMemo(() => selected ? {
    id: selected.customerId,
    fullName: selected.client,
    phone: selected.phone,
    email: selected.email,
  } : undefined, [selected]);

  if (loadingVendor) return <Loading />;

  return (
    <div className="flex h-screen min-h-0 flex-col overflow-hidden bg-surface">
      <header className="z-20 shrink-0 border-b border-border bg-card">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-foreground">Checkout</h1>
            <div className="hidden h-6 w-px bg-border sm:block" />
            <div className="flex items-center rounded-lg border border-border bg-muted/60 p-1">
              <Button type="button" variant={board ? "outline" : "ghost"} size="sm" className="h-8" onClick={() => changeView("board")}>
                <Kanban className="size-4" /> Board
              </Button>
              <Button type="button" variant={!board ? "outline" : "ghost"} size="sm" className="h-8" onClick={() => changeView("calendar")}>
                <CalendarDays className="size-4" /> Calendar
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/50 p-1">
            <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => navigateDate("previous")} aria-label="Previous date">
              <ChevronLeft className="size-4" />
            </Button>
            <button type="button" className="flex min-w-[100px] items-center justify-center gap-2 px-2 text-sm font-medium" onClick={() => handleDateChange(new Date())}>
              {formatWorkspaceDate(selectedDate, board, calendarView)}
            </button>
            <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => navigateDate("next")} aria-label="Next date">
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="lg" onClick={() => handleDateChange(new Date())}>Today</Button>
            {!board && (
              <Select value={calendarView} onValueChange={handleCalendarViewChange}>
                <SelectTrigger aria-label="Calendar view" className="h-9 w-[120px] bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CALENDAR_VIEWS.map(({ label, value }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>

          <label className="relative min-w-[180px] flex-1 md:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer or phone…" className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring" />
          </label>

          <div className="ml-auto flex items-center gap-2">
            <Select value={staff} onValueChange={setStaff}>
              <SelectTrigger className="h-9 w-[175px] bg-background">
                <SelectValue placeholder="All professionals" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All professionals</SelectItem>
                {staffOptions.filter((name) => name !== "ALL").map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button type="button" onClick={() => openNewAppointment()}>
              <Plus className="size-4" /> New Appointment
            </Button>
          </div>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-card">
          {board ? (
            <>
              <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/30 px-5 py-3 text-sm">
                <div className="flex items-center gap-5">
                  <span className="text-muted-foreground">{isSameDay(selectedDate, new Date()) ? "Checked out today" : `Checked out ${format(selectedDate, "MMM d")}`}: <strong className="text-foreground">{currency(revenue, currencyCode)}</strong></span>
                  <span className="text-muted-foreground">In shop: <strong className="text-foreground">{inShopCount}</strong></span>
                </div>
                <span className="text-xs text-muted-foreground">{loadingBookings ? "Updating appointments…" : "Appointments synced"}</span>
              </div>
              <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto overflow-y-hidden p-5">
                {STAGES.map((stage) => {
                  const items = filteredAppointments.filter((appointment) => appointment.stage === stage.id);
                  return (
                    <section key={stage.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleDrop(event, stage.id)} className={`flex h-full max-h-full w-[280px] shrink-0 flex-col rounded-lg ${draggedAppointment && draggedAppointment.stage !== stage.id ? "bg-primary/5" : ""}`}>
                      <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold tracking-tight text-foreground">
                        {stage.label}<span className="font-normal text-muted-foreground">({items.length})</span>
                      </h2>
                      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
                        {items.map((appointment) => (
                          <AppointmentCard
                            key={appointment.id}
                            appt={appointment}
                            active={appointment.bookingIds.includes(selectedId)}
                            onSelect={() => handleSelectAppointment(appointment)}
                            onDragStart={(event, item) => {
                              event.dataTransfer.effectAllowed = "move";
                              event.dataTransfer.setData("text/plain", item.id);
                              setDraggedAppointment(item);
                            }}
                            onDragEnd={() => setDraggedAppointment(null)}
                            currencyCode={currencyCode}
                          />
                        ))}
                        {!items.length && <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-xs text-muted-foreground">Nothing here</p>}
                      </div>
                    </section>
                  );
                })}
              </div>
              {bookingError && <button type="button" className="border-t border-border p-2 text-sm text-destructive" onClick={refreshBookings}>Unable to load appointments. Retry</button>}
            </>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="rbc-host min-h-0 flex-1 overflow-auto p-2">
                <Calendar
                  localizer={localizer}
                  view={calendarView}
                  date={selectedDate}
                  onView={handleCalendarViewChange}
                  onNavigate={handleDateChange}
                  resourceIdAccessor="id"
                  resourceTitleAccessor="title"
                  resources={calendarView === Views.DAY || calendarView === Views.WEEK ? visibleResources : undefined}
                  components={{
                    event: EventComponent,
                    resourceHeader: ({ resource }) => <ResourceHeader resource={resource} professionals={professionals} />,
                  }}
                  events={events}
                  eventPropGetter={(event) => ({ style: { backgroundColor: event.color, border: "none", borderRadius: "6px", color: "#fff", padding: 0 } })}
                  slotPropGetter={(date) => (startOfDay(date) < startOfDay(new Date()) ? { className: "rbc-past-slot" } : {})}
                  selectable
                  onSelectSlot={(slot) => {
                    if (!isBookableSlot(slot.start)) {
                      toast.error("Please choose a future date and time.");
                      return;
                    }
                    openNewAppointment(slot.start, slot.resourceId || professionals[0]?.id);
                  }}
                  onSelectEvent={(event) => handleSelectAppointment(event.resource)}
                  toolbar={false}
                  step={15}
                  timeslots={4}
                  min={new Date(0, 0, 0, 1, 0)}
                  max={new Date(0, 0, 0, 23, 59)}
                  style={{ height: "100%" }}
                  formats={{
                    timeGutterFormat: (date, culture, localizerInstance) => localizerInstance.format(date, "h a", culture),
                    dayHeaderFormat: (date, culture, localizerInstance) => localizerInstance.format(date, "EEE, MMM d", culture),
                  }}
                />
              </div>
              {bookingError && <button type="button" className="border-t border-border p-2 text-sm text-destructive" onClick={refreshBookings}>Unable to load appointments. Retry</button>}
            </div>
          )}
        </section>

        {selected && (
          <aside className="flex h-full w-full max-w-[480px] shrink-0 flex-col border-l border-border bg-card shadow-lg">
            <AppointmentDetail
              key={selected.id}
              appt={selected}
              currencyCode={currencyCode}
              cashPaymentsEnabled={settings.cashPaymentsEnabled === true}
              onClose={() => {
                setSelectionDismissed(true);
                setSelectedId("");
                setSearchParam("bookingId", "");
              }}
              onAddService={() => setAddServiceOpen(true)}
              onCheckout={(amount, method) => completeCheckout(selected, amount, method)}
              onQrPaid={async () => {
                toast.success("Card payment received — appointment updated.");
                await refreshBookings();
              }}
              onRefundSuccess={refreshBookings}
            />
          </aside>
        )}
      </main>

      <NewAppointment
        open={appointmentDialogOpen || addServiceOpen}
        onOpenChange={(open) => {
          if (addServiceOpen) setAddServiceOpen(open);
          else setAppointmentDialogOpen(open);
        }}
        onBookingSuccess={handleBookingSuccess}
        initialStart={addServiceOpen ? addedServiceStart : bookingStart}
        initialProfessionalId={addServiceOpen ? selected?.services.at(-1)?.professionalId || selected?.professionalId : bookingProfessionalId}
        initialCustomer={addServiceOpen ? initialCustomer : undefined}
        initialPaymentSettings={settingsLoaded ? settings : undefined}
        addToBookingId={addServiceOpen ? selected?.id : undefined}
        professionals={professionals}
        services={availableServices}
      />

      <style>{`
        .rbc-host .rbc-calendar { font-family: inherit; }
        .rbc-host .rbc-toolbar { display: none; }
        .rbc-host .rbc-time-header { border-bottom: 1px solid hsl(var(--border)); }
        .rbc-host .rbc-header { background: hsl(var(--muted)); border-color: hsl(var(--border)); padding: 0; }
        .rbc-host .rbc-header + .rbc-header { border-left: 1px solid hsl(var(--border)); }
        .rbc-host .rbc-resource-header { background: hsl(var(--muted)); border-right: 1px solid hsl(var(--border)); }
        .rbc-host .rbc-time-gutter .rbc-timeslot-group, .rbc-host .rbc-timeslot-group, .rbc-host .rbc-time-content, .rbc-host .rbc-time-column { border-color: hsl(var(--border)); }
        .rbc-host .rbc-time-slot, .rbc-host .rbc-label { color: hsl(var(--muted-foreground)); font-size: 10px; }
        .rbc-host .rbc-label { padding: 0 8px; }
        .rbc-host .rbc-timeslot-group { min-height: 84px; }
        .rbc-host .rbc-day-slot .rbc-time-slot { border-color: hsl(var(--border) / 0.6); }
        .rbc-host .rbc-past-slot, .rbc-host .rbc-off-range-bg { background: hsl(var(--muted) / 0.55); }
        .rbc-host .rbc-current-time-indicator, .rbc-host .rbc-current-time-indicator::before { background-color: hsl(var(--destructive)); }
        .rbc-host .rbc-current-time-indicator { height: 2px; }
        .rbc-host .rbc-slot-selection { background: hsl(var(--primary) / 0.08); border: 1px solid hsl(var(--primary) / 0.2); border-radius: 6px; color: hsl(var(--primary)); font-size: 11px; }
        .rbc-host .rbc-event { border-radius: 6px !important; border: 0 !important; padding: 0 !important; opacity: .94; }
        .rbc-host .rbc-event:hover { opacity: 1; }
        .rbc-host .rbc-event:focus { outline: 2px solid hsl(var(--primary)); outline-offset: 1px; }
        .rbc-host .rbc-month-view, .rbc-host .rbc-month-row, .rbc-host .rbc-day-bg + .rbc-day-bg { border-color: hsl(var(--border)); }
        .rbc-host .rbc-today { background: hsl(var(--primary) / 0.04); }
        .rbc-host .rbc-date-cell { color: hsl(var(--foreground)); font-size: 12px; font-weight: 600; padding: 4px 6px; text-align: right; }
        .rbc-host .rbc-date-cell a { color: inherit; }
        .rbc-host .rbc-agenda-view table { border-color: hsl(var(--border)); font-size: 13px; }
        .rbc-host .rbc-agenda-date-cell, .rbc-host .rbc-agenda-time-cell { color: hsl(var(--muted-foreground)); font-size: 12px; }
        .rbc-ev-title { color: #fff; font-size: 11px; font-weight: 600; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .rbc-ev-sub { color: rgb(255 255 255 / .8); font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .rbc-ev-time { color: rgb(255 255 255 / .7); font-size: 10px; }
      `}</style>
    </div>
  );
}
