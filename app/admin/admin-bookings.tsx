"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { hasSlotStarted, parseTime, salonToday, TECHNICIANS } from "@/lib/booking-rules";
import { services } from "@/lib/site-data";

type Appointment = {
  confirmationCode: string;
  firstName: string;
  lastName: string;
  service: string;
  technician: string | null;
  appointmentDate: string;
  appointmentTime: string;
  status: string;
  updatedAt: string | null;
};
type Choice = { time: string; technician: string };
const serviceLabel = (item: (typeof services)[number]) => `${item.title} — ${item.price}`;
const calendarDate = (date: string) => new Date(`${date}T12:00:00Z`);
const dateLabel = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(calendarDate(date));
function addDays(date: string, days: number) {
  const value = calendarDate(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

async function api<T = unknown>(path: string, method = "GET", body?: object, signal?: AbortSignal) {
  const result = await fetch(`/api/admin/${path}`, {
    method, cache: "no-store", credentials: "same-origin", signal,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await result.json() as T & { error?: string };
  if (!result.ok) throw Object.assign(new Error(data.error || "Please try again."), { status: result.status });
  return data;
}

export function AdminBookings() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [limited, setLimited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [day, setDay] = useState(salonToday);
  const [view, setView] = useState<"calendar" | "technicians">("calendar");
  const [period, setPeriod] = useState<"day" | "week">("week");
  const [service, setService] = useState("");
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [availability, setAvailability] = useState<{ key: string; slots: Record<string, string[]>; error?: string }>();
  const [reload, setReload] = useState(0);
  const [loadedWeek, setLoadedWeek] = useState("");
  const phoneForm = useRef<HTMLFormElement>(null);
  const week = addDays(day, -((calendarDate(day).getUTCDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const availabilityKey = `${day}|${service}|${reload}`;
  const slotData = availability?.key === availabilityKey ? availability : undefined;
  const showSlots = Boolean(signedIn && service && (view === "technicians" || phoneOpen));
  const rows = loadedWeek === week ? appointments.filter((item) => item.appointmentDate === day)
    .sort((a, b) => (parseTime(a.appointmentTime) ?? 0) - (parseTime(b.appointmentTime) ?? 0)) : [];
  const count = (items: Appointment[], status: string) => items.filter((item) => item.status === status).length;

  function refresh() { setReload((value) => value + 1); }

  useEffect(() => {
    let mounted = true;
    api<{ authenticated: boolean }>("session").then(({ authenticated }) => {
      if (!mounted) return;
      setSignedIn(authenticated);
    }).catch((error: Error) => {
      if (mounted) {
        setError(error.message);
        setSignedIn((current) => current ?? false);
      }
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ start: week, end: addDays(week, 6) });
    api<{ appointments: Appointment[]; limited: boolean }>(`bookings?${query}`, "GET", undefined, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setAppointments(data.appointments);
        setLimited(data.limited);
        setLoadedWeek(week);
      }).catch((error: Error & { status?: number }) => {
        if (controller.signal.aborted) return;
        if (error.status === 401) {
          setSignedIn(false);
          setAppointments([]);
        }
        setError(error.message);
      });
    return () => controller.abort();
  }, [signedIn, week, reload]);

  useEffect(() => {
    if (phoneOpen) phoneForm.current?.focus();
  }, [phoneOpen]);

  useEffect(() => {
    if (!showSlots) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ date: day, service, technician: "No preference" });
    fetch(`/api/availability?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as { availableTechniciansByTime?: Record<string, string[]>; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Could not check availability.");
        const slots = Object.fromEntries(Object.entries(data.availableTechniciansByTime ?? {})
          .filter(([time]) => !hasSlotStarted(day, time)));
        if (!controller.signal.aborted) setAvailability({ key: availabilityKey, slots });
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) setAvailability({ key: availabilityKey, slots: {},
          error: error instanceof Error ? error.message : "Could not check availability." });
      });
    return () => controller.abort();
  }, [availabilityKey, day, service, showSlots]);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    setError("");
    try { await action(); } catch (error) {
      if ((error as { status?: number }).status === 401 && signedIn) {
        setSignedIn(false);
        setAppointments([]);
      }
      setError(error instanceof Error ? error.message : "Please try again.");
    } finally { setBusy(false); }
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const accessKey = new FormData(form).get("accessKey");
    void perform(async () => {
      await api("session", "POST", { accessKey });
      form.reset();
      setSignedIn(true);
    });
  }

  function chooseDay(date: string) {
    if (!date || !Number.isFinite(calendarDate(date).getTime())) return;
    setDay(date);
    setChoice(null);
  }

  function savePhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choice || !slotData?.slots[choice.time]?.includes(choice.technician)) return;
    const details = Object.fromEntries(new FormData(event.currentTarget));
    void perform(async () => {
      try {
        const result = await api<{ confirmationCode: string; emailAccepted: boolean }>("bookings", "POST", {
          ...details, service, appointmentDate: day, appointmentTime: choice.time, technician: choice.technician,
        });
        setNotice(`Phone booking ${result.confirmationCode} confirmed. ${result.emailAccepted
          ? "Confirmation email accepted." : "No email sent; share the reference with the guest."}`);
        setPhoneOpen(false);
        setChoice(null);
        refresh();
      } catch (error) {
        if ((error as { status?: number }).status === 409) {
          setChoice(null);
          refresh();
        }
        throw error;
      }
    });
  }

  function renderAppointments(items: Appointment[], showTechnician: boolean) {
    if (items.length === 0) return <p className="admin-muted">No appointments.</p>;
    return <ul className="admin-list">{items.map((booking) => (
      <li className="admin-booking" key={booking.confirmationCode}>
        <div>
          <strong>{booking.appointmentTime} · {booking.firstName} {booking.lastName}</strong>
          <p>{booking.service}{showTechnician ? ` · ${booking.technician && booking.technician !== "No preference" ? booking.technician : "Unassigned"}` : ""}</p>
          <small>{booking.confirmationCode}</small>
        </div>
        <div className="admin-booking-actions">
          <span className="admin-status" data-status={booking.status}>{booking.status}</span>
          {booking.status === "requested" && day >= salonToday() && <button
            className="button button-small" disabled={busy} onClick={() => confirm(booking)}
            aria-label={`Confirm appointment ${booking.confirmationCode}`}>Confirm</button>}
        </div>
      </li>
    ))}</ul>;
  }

  function timesFor(name: string) {
    return Object.keys(slotData?.slots ?? {}).filter((time) => slotData?.slots[time]?.includes(name))
      .sort((a, b) => (parseTime(a) ?? 0) - (parseTime(b) ?? 0));
  }

  function confirm(booking: Appointment) {
    void perform(async () => {
      const result = await api<{ alreadyConfirmed?: boolean; emailAccepted?: boolean }>("bookings", "PATCH", {
        confirmationCode: booking.confirmationCode, updatedAt: booking.updatedAt,
      });
      setNotice(result.alreadyConfirmed
        ? "Already confirmed. No additional email was sent."
        : result.emailAccepted
          ? "Appointment confirmed. The email provider accepted the confirmation."
          : "Appointment confirmed. No confirmation email was accepted; contact the guest if needed.");
      refresh();
    });
  }

  return (
    <section className="admin-panel" aria-label="Staff console">
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {signedIn === null ? <p role="status">Checking staff access…</p> : !signedIn ? (
        <form className="admin-login" onSubmit={signIn}>
          <h2>Staff sign-in</h2>
          <label className="field">Access key
            <input name="accessKey" type="password" required autoComplete="current-password" maxLength={64} />
          </label>
          <button className="button" disabled={busy}>Sign in</button>
        </form>
      ) : (
        <>
          <div className="admin-actions">
            <h2>Booking desk</h2>
            <div>
              <button className="button button-small" disabled={busy} onClick={() => { setPhoneOpen(true); setChoice(null); }}>+ Phone booking</button>
              <button className="button button-small" disabled={busy} onClick={() => { setError(""); setNotice(""); refresh(); }}>Refresh</button>
              <button className="button button-small button-light" disabled={busy} onClick={() => void perform(async () => {
                await api("session", "DELETE");
                setAppointments([]);
                setSignedIn(false);
              })}>Sign out</button>
            </div>
          </div>
          <div className="admin-toolbar">
            <div className="admin-switch" aria-label="Schedule view">
              <button type="button" aria-pressed={view === "calendar"} onClick={() => setView("calendar")}>Calendar</button>
              <button type="button" aria-pressed={view === "technicians"} onClick={() => setView("technicians")}>By technician</button>
            </div>
            <div className="admin-date-controls">
              <button type="button" aria-label="Previous period" onClick={() => chooseDay(addDays(day, view === "calendar" && period === "week" ? -7 : -1))}>‹</button>
              <input type="date" aria-label="Schedule date" value={day} onChange={(event) => chooseDay(event.target.value)} />
              <button type="button" aria-label="Next period" onClick={() => chooseDay(addDays(day, view === "calendar" && period === "week" ? 7 : 1))}>›</button>
              <button type="button" onClick={() => chooseDay(salonToday())}>Today</button>
            </div>
          </div>
          {(view === "technicians" || phoneOpen) && <label className="field admin-service">Service for availability
            <select value={service} onChange={(event) => { setService(event.target.value); setChoice(null); }}>
              <option value="">Choose service</option>
              {services.map((item) => <option key={item.title} value={serviceLabel(item)}>{item.title} · {item.time}</option>)}
            </select>
          </label>}
          {showSlots && !slotData && <p className="admin-muted" role="status">Checking availability…</p>}
          {slotData?.error && showSlots && <p className="admin-muted" role="status">{slotData.error}</p>}
          {phoneOpen && <form ref={phoneForm} tabIndex={-1} aria-label="Phone booking" className="admin-phone" onSubmit={savePhone}>
            <div className="admin-actions"><h3>Phone booking</h3>
              <button type="button" className="admin-plain" onClick={() => { setPhoneOpen(false); setChoice(null); }}>Close</button>
            </div>
            <label className="field full">Available time and technician
              <select required value={choice ? `${choice.time}|${choice.technician}` : ""} onChange={(event) => {
                const [time, technician] = event.target.value.split("|");
                setChoice(technician ? { time, technician } : null);
              }}>
                <option value="">Choose a time and technician</option>
                {Object.entries(slotData?.slots ?? {}).flatMap(([time, names]) => names.map((name) =>
                  <option key={`${time}|${name}`} value={`${time}|${name}`}>{time} · {name}</option>))}
              </select>
            </label>
            <label className="field">First name<input name="firstName" required maxLength={80} /></label>
            <label className="field">Last name<input name="lastName" required maxLength={80} /></label>
            <label className="field">Phone<input name="phone" type="tel" required maxLength={32} /></label>
            <label className="field">Email (optional)<input name="email" type="email" maxLength={254} /></label>
            <button className="button button-small" disabled={busy || !choice || !slotData?.slots[choice.time]?.includes(choice.technician)}>Confirm phone booking</button>
          </form>}
          {loadedWeek !== week ? <p role="status">Loading appointments…</p> : (
            <>
              {limited && <p className="admin-muted">Showing the first 500 appointments in this week. Counts may be lower than the actual totals.</p>}
              {view === "calendar" ? <>
                <div className="admin-calendar-heading">
                  <h3>{dateLabel(day, { weekday: "long", month: "long", day: "numeric" })}</h3>
                  <div className="admin-switch" aria-label="Calendar period">
                    <button type="button" aria-pressed={period === "day"} onClick={() => setPeriod("day")}>Day</button>
                    <button type="button" aria-pressed={period === "week"} onClick={() => setPeriod("week")}>Week</button>
                  </div>
                </div>
                {period === "week" && <div className="admin-week">{days.map((date) => {
                  const items = appointments.filter((item) => item.appointmentDate === date);
                  return <button key={date} type="button" aria-pressed={date === day} onClick={() => chooseDay(date)}>
                    <strong>{dateLabel(date, { weekday: "short", day: "numeric" })}</strong>
                    <span>{items.length} bookings</span>
                    <small>{count(items, "confirmed")} confirmed · {count(items, "requested")} pending</small>
                  </button>;
                })}</div>}
                <p className="admin-day-summary"><strong>{rows.length} appointments</strong> · {count(rows, "confirmed")} confirmed · {count(rows, "requested")} pending</p>
                {renderAppointments(rows, true)}
              </> : (
                <div className="admin-technicians">
                  {TECHNICIANS.map((name) => {
                    const items = rows.filter((item) => item.technician === name);
                    const times = timesFor(name);
                    return <article key={name} className="admin-tech-card">
                      <h3>{name} <small>· {items.length} appointments</small></h3>
                      {renderAppointments(items, false)}
                      <div className="admin-slots">
                        <strong>Available starts</strong>
                        {!service ? <p className="admin-muted">Choose a service to see open times.</p> : null}
                        {slotData && !slotData.error && times.length === 0 && <p className="admin-muted">No open starts for this service.</p>}
                        {times.map((time) => <button key={time} type="button" disabled={busy}
                          aria-label={`Book ${name} at ${time}`} onClick={() => { setChoice({ time, technician: name }); setPhoneOpen(true); }}>
                          {time}
                        </button>)}
                      </div>
                    </article>;
                  })}
                  <article className="admin-tech-card">
                    <h3>Unassigned</h3>
                    {renderAppointments(rows.filter((item) => !item.technician || item.technician === "No preference"), false)}
                  </article>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
