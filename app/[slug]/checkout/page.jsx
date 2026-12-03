"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { BoardTopBar } from "@/components/checkout/BoardTopBar";
import { AppointmentCard } from "@/components/checkout/AppointmentCard";
import { AppointmentDetail } from "@/components/checkout/AppointmentDetail";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useFetch } from "@/hooks/useFetch";
import { filterDueBookings } from "@/lib/checkout-utils";
import { currency, STAGES } from "@/lib/appointments";

function displayTime(value) {
  if (!value) return "";
  const [hours, minutes] = String(value).split(":").map(Number);
  if (Number.isNaN(hours)) return String(value);
  return `${hours % 12 || 12}:${String(minutes || 0).padStart(2, "0")}${hours >= 12 ? "pm" : "am"}`;
}

function toAppointment(booking) {
  if (["CANCELED", "PAYMENT_EXPIRED"].includes(booking.status)) return null;
  const service = booking.service;
  const scheduledAt = booking.scheduledAt ? new Date(booking.scheduledAt) : new Date();
  const start = booking.startTime || scheduledAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const end = booking.endTime || (booking.scheduledEnd && new Date(booking.scheduledEnd).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  const paid = Number(booking.paidAmount || 0);
  const bookedPrice = Number(booking.paymentAmount ?? service?.price ?? 0);
  const latestPayment = booking.payments?.at(-1);
  return {
    id: booking.id,
    // A payment group represents one visit. Do not group a customer's later
    // booking with an earlier, completed visit from the same day.
    bookingGroupKey: booking.paymentGroupId || booking.id,
    stage:
      {
        PENDING: "unconfirmed",
        PENDING_PAYMENT: "unconfirmed",
        CHECKED_IN: "arrived",
        IN_SERVICE: "in_service",
        COMPLETED: "completed",
      }[booking.status] || "confirmed",
    client: booking.customerName || booking.customer?.fullName || "Customer",
    phone: booking.customerPhone || booking.customer?.phone || "",
    start: displayTime(start),
    end: displayTime(end),
    showRate: 100,
    avgVisit: bookedPrice,
    visitCadence: "",
    bookedOn: booking.createdAt ? new Date(booking.createdAt).toLocaleDateString() : "",
    tags: [],
    note: booking.notes || "",
    services: service ? [{
      id: service.id,
      bookingId: booking.id,
      name: service.name,
      staff: booking.professional?.name || "Unassigned",
      price: bookedPrice,
      basePrice: booking.pricingServiceAmount === null || booking.pricingServiceAmount === undefined
        ? Number(service.price || 0)
        : Number(booking.pricingServiceAmount),
      duration: service.duration || 30,
      start: displayTime(start),
      end: displayTime(end),
      chargeSnapshots: booking.chargeSnapshots || [],
      taxSnapshots: booking.taxSnapshots || [],
    }] : [],
    paid: paid > 0 || booking.paymentStatus === "PAID" ? { total: paid, method: latestPayment?.method || "Unknown", tip: 0 } : null,
  };
}

function groupByBookingGroup(appointments) {
  const groups = new Map();
  for (const appointment of appointments) {
    const key = appointment.bookingGroupKey || appointment.id;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { ...appointment, bookingIds: [appointment.id] });
      continue;
    }

    group.services.push(...appointment.services);
    group.bookingIds.push(appointment.id);
    group.avgVisit += appointment.avgVisit;
    const groupPaidTotal = Number(group.paid?.total || 0) + Number(appointment.paid?.total || 0);
    group.paid = groupPaidTotal > 0 ? { total: groupPaidTotal, method: group.paid?.method || appointment.paid?.method || "Card", tip: 0 } : null;
    // Keep the most active service's stage and the earliest scheduled time on the card.
    const stageOrder = ["arrived", "in_service", "unconfirmed", "confirmed", "completed"];
    if (stageOrder.indexOf(appointment.stage) < stageOrder.indexOf(group.stage)) group.stage = appointment.stage;
  }
  return [...groups.values()];
}

export default function CheckoutPage() {
  const routeParams = useParams();
  const params = useSearchParams();
  const bookingId = params.get("bookingId");
  const locationId = params.get("locationId");
  const [query, setQuery] = useState("");
  const [staff, setStaff] = useState("ALL");
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [selectedId, setSelectedId] = useState(bookingId);
  const [list, setList] = useState([]);
  const [currencyCode, setCurrencyCode] = useState("USD");
  const [cashPaymentsEnabled, setCashPaymentsEnabled] = useState(null);
  const [draggedAppointment, setDraggedAppointment] = useState(null);

  const url = useMemo(() => {
    const start = new Date(selectedDate);
    start.setHours(0, 0, 0, 0);
    // The bookings API makes `end` exclusive after advancing it by one day.
    const end = new Date(start);
    const requestParams = new URLSearchParams({
      start: start.toISOString(),
      end: end.toISOString(),
    });
    if (locationId) {
      requestParams.set("locationId", locationId);
    }
    return `${process.env.NEXT_PUBLIC_API_URL}/api/bookings?${requestParams.toString()}`;
  }, [locationId, selectedDate]);

  const { data, loading, error, refetch } = useFetch(url);

  useEffect(() => {
    let active = true;
    const slug = routeParams?.slug;
    const query = slug ? `?slug=${encodeURIComponent(slug)}` : "";
    fetch(`/api/businesses/settings${query}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load business currency.");
        if (active) {
          setCurrencyCode(result.settings.currencyCode);
          setCashPaymentsEnabled(result.settings.cashPaymentsEnabled === true);
        }
      })
      .catch((settingsError) => {
        if (active) toast.error(settingsError.message || "Unable to load business currency.");
      });
    return () => {
      active = false;
    };
  }, [routeParams?.slug]);

  useEffect(() => {
    const appointments = groupByBookingGroup(
      filterDueBookings(data?.bookings || [], selectedDate)
        .map(toAppointment)
        .filter(Boolean),
    );
    setList(appointments);
    if (bookingId && appointments.some((item) => item.bookingIds.includes(bookingId))) setSelectedId(appointments.find((item) => item.bookingIds.includes(bookingId)).id);
    else if (selectedId && !appointments.some((item) => item.id === selectedId)) setSelectedId(null);
  }, [data, bookingId, selectedDate]);

  const filtered = list.filter((item) => item.client.toLowerCase().includes(query.trim().toLowerCase()) && (staff === "ALL" || item.services.some((service) => service.staff === staff)));
  const selected = list.find((item) => item.id === selectedId) || null;
  const staffOptions = ["ALL", ...new Set(list.flatMap((item) => item.services.map((service) => service.staff)).filter(Boolean))];
  const revenue = list.filter((item) => item.paid).reduce((sum, item) => sum + Number(item.paid.total || 0), 0);
  const move = async (appointment, stage, message) => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/bookings/${appointment.id}/checkout`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage, bookingIds: appointment.bookingIds }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to move booking");
      setList((items) => items.map((item) => (item.id === appointment.id ? { ...item, stage } : item)));
      toast.success(message);
    } catch (moveError) {
      toast.error(moveError.message);
    }
  };
  const handleDragStart = (event, appointment) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", appointment.id);
    setDraggedAppointment(appointment);
  };
  const handleDrop = (event, stage) => {
    event.preventDefault();
    const appointment = draggedAppointment;
    setDraggedAppointment(null);
    if (!appointment || appointment.stage === stage) return;
    if (stage === "completed") {
      setSelectedId(appointment.id);
      return;
    }
    move(appointment, stage, `${appointment.client} moved to ${STAGES.find((item) => item.id === stage)?.label || stage}`);
  };
  const complete = async (id, total, method, _tip, bookingIds = [id]) => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/bookings/${id}/checkout`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amountPaid: total, paymentMethod: method, bookingIds }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to complete checkout");
      toast.success(`Checked out — ${currency(total, currencyCode)}`);
      await refetch();
    } catch (checkoutError) {
      toast.error(checkoutError.message);
    }
  };

  const handleBookingSuccess = async (bookingResult) => {
    const createdBookingId = bookingResult?.booking?.id || bookingResult?.bookings?.[0]?.id;
    await refetch();
    if (createdBookingId) setSelectedId(createdBookingId);
  };

  const handleQrPaymentSuccess = async () => {
    toast.success("Stripe QR payment received — appointment completed");
    await refetch();
  };
  const openBookingCheckout = (booking) => {
    if (booking?.id) setSelectedId(booking.id);
  };

  return (
    <div className="min-h-screen bg-surface">
      <BoardTopBar query={query} onQuery={setQuery} staff={staff} onStaff={setStaff} staffOptions={staffOptions} selectedDate={selectedDate} onDateChange={setSelectedDate} onBookingSuccess={handleBookingSuccess} />
      <div className="flex items-center gap-6 border-b border-border bg-surface-raised/60 px-5 py-2 text-sm">
        <span className="text-muted-foreground">
          Checked out today: <strong className="text-foreground">{currency(revenue, currencyCode)}</strong>
        </span>
        <span className="text-muted-foreground">
          In shop: <strong className="text-foreground">{list.filter((item) => item.stage === "arrived").length}</strong>
        </span>
        {loading && <span className="text-muted-foreground">Loading…</span>}
        {error && (
          <button className="text-destructive" onClick={refetch}>
            Unable to load appointments. Retry
          </button>
        )}
      </div>
      <main className="flex gap-4 overflow-x-auto board-scroll h-[calc(100vh-150px)]">
        {STAGES.map((stage) => {
          const items = filtered.filter((item) => item.stage === stage.id);
          return (
            <section key={stage.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleDrop(event, stage.id)} className={`w-[280px] shrink-0 rounded-lg transition-colors ${draggedAppointment && draggedAppointment.stage !== stage.id ? "bg-primary/5" : ""}`}>
              <h2 className="text-sm uppercase font-semibold tracking-tight bg-gray-100 py-1">
                {stage.label} <span className="text-base font-normal italic text-muted-foreground">({items.length})</span>
              </h2>
              <div className="mt-3 space-y-2">
                {items.map((item) => (
                  <AppointmentCard key={item.id} appt={item} active={item.id === selectedId} onCheckout={openBookingCheckout} onDragStart={handleDragStart} onDragEnd={() => setDraggedAppointment(null)} currencyCode={currencyCode} />
                ))}
                {!items.length && <p className="rounded-md border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">Nothing here</p>}
              </div>
            </section>
          );
        })}
      </main>
      <Drawer open={Boolean(selected)} onOpenChange={(open) => !open && setSelectedId(null)} direction="right" dismissible={false}>
        <DrawerContent className="inset-y-0 right-0 left-auto mt-0 h-full rounded-l-xl w-full max-w-5xl border-y-0 border-r-0 border-l border-border bg-card p-0 shadow-pop">
          <DrawerTitle className="sr-only">Appointment details for {selected?.client}</DrawerTitle>
          {selected && <AppointmentDetail key={selected.id} appt={selected} currencyCode={currencyCode} cashPaymentsEnabled={cashPaymentsEnabled} onClose={() => setSelectedId(null)} onConfirm={() => move(selected, "confirmed", `${selected.client} confirmed`)} onArrive={() => move(selected, "arrived", `${selected.client} marked as arrived`)} onCheckout={(total, method) => complete(selected.id, total, method, 0, selected.bookingIds)} onQrPaid={handleQrPaymentSuccess} onRefundSuccess={refetch} />}
        </DrawerContent>
      </Drawer>
      {/* <Toaster /> */}
    </div>
  );
}
