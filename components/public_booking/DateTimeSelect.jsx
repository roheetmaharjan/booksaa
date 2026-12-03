"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";

import { api } from "@/utils/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

function formatDate(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getTodayInTimeZone(timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date()).map((part) => [part.type, Number(part.value)]));
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
}

function formatDateLabel(date, dateFormat) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  if (dateFormat === "MM/DD/YYYY") return `${month}/${day}/${year}`;
  if (dateFormat === "YYYY-MM-DD") return `${year}-${month}-${day}`;
  return `${day}/${month}/${year}`;
}

function getMinutes(time) {
  const match = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);

  if (!match) {
    const time24Match = time.match(/^(\d{2}):(\d{2})$/);
    return time24Match ? Number(time24Match[1]) * 60 + Number(time24Match[2]) : Number.MAX_SAFE_INTEGER;
  }

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3].toUpperCase();

  if (period === "PM" && hour !== 12) hour += 12;
  if (period === "AM" && hour === 12) hour = 0;

  return hour * 60 + minute;
}

export default function DateTimeSelect({ slug, locationId, serviceId, professionalId, professionalName, initialAppointment, onContinue, onBack, timeZone = "Asia/Kathmandu", dateFormat = "DD/MM/YYYY" }) {
  const [selectedDate, setSelectedDate] = useState(() => getTodayInTimeZone(timeZone));
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const today = getTodayInTimeZone(timeZone);
    return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  });
  const [selectedTime, setSelectedTime] = useState("");
  const [availability, setAvailability] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!initialAppointment) return;

    const [year, month, day] = initialAppointment.date.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    setSelectedDate(date);
    setVisibleMonth(new Date(Date.UTC(year, month - 1, 1)));
    setSelectedTime(initialAppointment.time);
  }, [initialAppointment]);

  const days = useMemo(() => {
    const year = visibleMonth.getUTCFullYear();
    const month = visibleMonth.getUTCMonth();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    return Array.from({ length: daysInMonth }, (_, index) => {
      const date = new Date(Date.UTC(year, month, index + 1));
      return {
        date,
        key: formatDate(date),
        number: date.getUTCDate(),
      };
    });
  }, [visibleMonth]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(Date.UTC(visibleMonth.getUTCFullYear(), visibleMonth.getUTCMonth(), 1)).getUTCDay();
    const leadingEmptyDays = (firstDay + 6) % 7;
    const cells = [...Array(leadingEmptyDays).fill(null), ...days];
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [days, visibleMonth]);

  const selectedDateKey = formatDate(selectedDate);
  const selectedSlots = availability[selectedDateKey] ?? [];
  const availableSlots = useMemo(
    () => selectedSlots.filter((slot) => slot.available).sort((a, b) => getMinutes(a.time) - getMinutes(b.time)),
    [selectedSlots],
  );

  // Fetch availability for each day displayed in the calendar.
  useEffect(() => {
    if (!slug || !locationId || !serviceId || !professionalId) {
      setAvailability({});
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function fetchAvailability() {
      setLoading(true);
      setError("");
      setAvailability({});

      try {
        const results = await Promise.all(
          days.map(async (day) => {
            const query = new URLSearchParams({ locationId, serviceId, date: day.key });
            if (professionalId) query.set("professionalId", professionalId);

            const response = await api.get(`/api/public/bookings/${slug}/availability?${query.toString()}`);
            const body = response;

            if (!body?.success) {
              throw new Error(body?.message || `Could not load availability for ${day.key}`);
            }

            return {
              date: day.key,
              slots: body.data?.slots ?? [],
            };
          }),
        );

        if (!cancelled) {
          const nextAvailability = {};

          results.forEach(({ date, slots }) => {
            nextAvailability[date] = slots;
          });

          setAvailability(nextAvailability);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to load available times.");
          setAvailability({});
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchAvailability();

    return () => {
      cancelled = true;
    };
  }, [slug, locationId, serviceId, professionalId, days]);

  const selectedSlot = selectedSlots.find((slot) => slot.time === selectedTime && slot.available);

  const handleMonthChange = (offset) => {
    setSelectedTime("");
    const next = new Date(Date.UTC(visibleMonth.getUTCFullYear(), visibleMonth.getUTCMonth() + offset, 1));
    setVisibleMonth(next);
    setSelectedDate(next);
  };

  const handleContinue = () => {
    if (!selectedSlot || !professionalId) return;

    onContinue?.({
      date: selectedDateKey,
      time: selectedTime,
      locationId,
      serviceId,
      professionalId,
      professionalName,
    });
  };

  const monthLabel = visibleMonth.toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });

  return (
    <>
      <div className="space-y-3">
        <Card className="w-full border-none shadow-none">
          <CardContent className="!p-0">
            {error && (
              <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
                {error}
                <Button
                  type="button"
                  variant="link"
                  className="ml-2 h-auto p-0 text-red-700"
                  onClick={() => setVisibleMonth((previous) => new Date(previous))}
                >
                  Try again
                </Button>
              </div>
            )}

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(260px,0.8fr)]">
              <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
                <div className="mb-5 flex items-center justify-between gap-3">
                  <h2 className="font-semibold text-slate-900">{monthLabel}</h2>
                  <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 rounded-none border-r" onClick={() => handleMonthChange(-1)} aria-label="Previous month">
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 rounded-none" onClick={() => handleMonthChange(1)} aria-label="Next month">
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-7 text-center">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((weekday) => (
                    <div key={weekday} className="pb-2 text-xs font-medium text-slate-500">{weekday}</div>
                  ))}
                  {calendarCells.map((day, index) => {
                    if (!day) return <div key={`empty-${index}`} className="h-12" aria-hidden="true" />;

                    const isSelected = selectedDateKey === day.key;
                    const hasAvailability = (availability[day.key] ?? []).some((slot) => slot.available);

                    return (
                      <div key={day.key} className="flex h-12 items-center justify-center">
                        <button
                          type="button"
                          aria-label={`${day.key}${hasAvailability ? ", available times" : ", no available times"}`}
                          aria-pressed={isSelected}
                          onClick={() => {
                            if (selectedDateKey !== day.key) setSelectedTime("");
                            setSelectedDate(day.date);
                          }}
                          className={`flex h-10 w-10 flex-col items-center justify-center rounded-full border text-sm transition-colors ${isSelected ? "border-primary bg-primary/10 font-semibold text-primary" : "border-transparent text-slate-700 hover:bg-slate-100"}`}
                        >
                          <span>{day.number}</span>
                          {hasAvailability && <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 max-h-5xl">
                <div className="mb-3">
                  <h2 className="font-semibold text-slate-900">Available times</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {selectedDate.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" })}, {formatDateLabel(selectedDate, dateFormat)}
                  </p>
                </div>

                {loading ? (
                  <div className="flex min-h-48 flex-col items-center justify-center text-sm text-slate-500">
                    <LoaderCircle className="mb-2 h-5 w-5 animate-spin" />
                    Loading available times...
                  </div>
                ) : error ? (
                  <div className="flex min-h-48 items-center justify-center text-center text-sm text-slate-500">
                    Unable to load times. Please try again.
                  </div>
                ) : availableSlots.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                    {availableSlots.map((slot) => {
                      const isSelected = selectedTime === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          onClick={() => setSelectedTime(slot.time)}
                          className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${isSelected ? "border-primary bg-primary text-primary-foreground" : "border-slate-200 text-slate-700 hover:border-primary hover:text-primary"}`}
                        >
                          {slot.time}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 text-center">
                    <p className="font-semibold text-slate-700">All slots booked</p>
                    <p className="mt-1 text-sm text-slate-500">Choose another day to see available times.</p>
                  </div>
                )}
              </section>
            </div>

            {/* Selected appointment */}
            <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <div>
                <p className="text-[11px] font-medium text-slate-400">Selected appointment</p>
                <p className="mt-1 text-sm font-bold text-slate-800">
                  {selectedDate.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" })}, {formatDateLabel(selectedDate, dateFormat)}
                  {selectedTime ? ` at ${selectedTime}` : ""}
                </p>
              </div>

              {selectedTime && selectedSlot && <span className="text-xs font-medium text-green-700">Available</span>}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom navigation */}
      <div className="mt-5 flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          <ChevronLeft className="mr-1 h-4 w-4" />
          Back
        </Button>

        <Button type="button" onClick={handleContinue} disabled={!selectedSlot || !professionalId || loading}>
          Select time
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </>
  );
}
