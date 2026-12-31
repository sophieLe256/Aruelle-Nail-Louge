"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { hasSlotStarted, parseTime, salonToday, TECHNICIANS } from "@/lib/booking-rules";
import { appointmentStatusLabel, EDITABLE_APPOINTMENT_STATUSES, nextAppointmentStatus } from "@/lib/appointment-status";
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
const serviceActions = [
  { action: "check-in", label: "Check in" },
  { action: "start-service", label: "Start service" },
  { action: "complete", label: "Complete" },
  { action: "no-show", label: "Mark no-show" },
] as const;
const changeEmailStatus = (accepted: boolean) => accepted
  ? "Email accepted by the provider."
  : "No email was accepted. Please notify the guest directly.";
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
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editOptions, setEditOptions] = useState<{ key: string; times: string[]; error?: string }>();
  const phoneForm = useRef<HTMLFormElement>(null);
  const editForm = useRef<HTMLFormElement>(null);
  const week = addDays(day, -((calendarDate(day).getUTCDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const availabilityKey = `${day}|${service}|${reload}`;
  const slotData = availability?.key === availabilityKey ? availability : undefined;
  const phoneOptions = Object.entries(slotData?.slots ?? {}).flatMap(([time, names]) =>
    names.map((technician) => ({ time, technician })));
  const showSlots = Boolean(signedIn && service && (view === "technicians" || phoneOpen));
  const editKey = JSON.stringify([editing?.confirmationCode, editing?.updatedAt, editDate, reload]);
  const editData = editOptions?.key === editKey ? editOptions : undefined;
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
    if (editing) editForm.current?.focus();
  }, [editing]);

  useEffect(() => {
    if (!signedIn || !editing || !editDate) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ edit: editing.confirmationCode, date: editDate });
    api<{ availableTimes: string[]; updatedAt: string | null }>(`bookings?${query}`, "GET", undefined, controller.signal)
      .then(({ availableTimes, updatedAt }) => {
        if (controller.signal.aborted) return;
        setEditOptions(updatedAt === editing.updatedAt ? { key: editKey, times: availableTimes } :
          { key: editKey, times: [], error: "This appointment changed. Close this form and reopen it from the refreshed list." });
      }).catch((error: Error) => {
        if (!controller.signal.aborted) setEditOptions({ key: editKey, times: [], error: error.message });
      });
    return () => controller.abort();
  }, [signedIn, editing, editDate, editKey]);

  useEffect(() => {
    if (!showSlots) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ date: day, service, technician: "No preference" });
    fetch(`/api/availability?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as { availableTechniciansByTime?: Record<string, string[]>; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Could not check availability.");
        if (!data.availableTechniciansByTime) throw new Error("Could not check availability.");
        const slots = Object.fromEntries(Object.entries(data.availableTechniciansByTime)
          .filter(([time, names]) => names.length > 0 && !hasSlotStarted(day, time)));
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

  function startReschedule(booking: Appointment) {
    setPhoneOpen(false);
    setError("");
    setNotice("");
    setEditOptions(undefined);
    setEditDate(booking.appointmentDate);
    setEditTime("");
    setEditing(booking);
  }

  function reschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !editData?.times.includes(editTime)) return;
    void perform(async () => {
      try {
        const result = await api<{ emailAccepted: boolean }>("bookings", "PATCH", { action: "reschedule",
          confirmationCode: editing.confirmationCode, updatedAt: editing.updatedAt,
          appointmentDate: editDate, appointmentTime: editTime });
        setNotice(`Appointment ${editing.confirmationCode} moved to ${editDate} at ${editTime}. ${changeEmailStatus(result.emailAccepted)}`);
        setEditing(null);
        chooseDay(editDate);
        refresh();
      } catch (error) {
        if ((error as { status?: number }).status === 409) {
          setEditTime("");
          refresh();
        }
        throw error;
      }
    });
  }

  function cancelAppointment(booking: Appointment) {
    if (!window.confirm(`Cancel appointment ${booking.confirmationCode} at ${booking.appointmentTime}?`)) return;
    void perform(async () => {
      try {
        const result = await api<{ emailAccepted: boolean }>("bookings", "PATCH", {
          action: "cancel", confirmationCode: booking.confirmationCode, updatedAt: booking.updatedAt,
        });
        if (editing?.confirmationCode === booking.confirmationCode) setEditing(null);
        setNotice(`Appointment ${booking.confirmationCode} cancelled. The time is open again. ${changeEmailStatus(result.emailAccepted)}`);
      } finally {
        refresh();
      }
    });
  }

  function renderAppointments(items: Appointment[], showTechnician: boolean) {
    if (items.length === 0) return <p className="admin-muted">No appointments.</p>;
    return <ul className="admin-list">{items.map((booking) => {
      const slotStarted = hasSlotStarted(booking.appointmentDate, booking.appointmentTime);
      const canEdit = EDITABLE_APPOINTMENT_STATUSES.includes(booking.status) && !slotStarted;
      const canConfirm = booking.status === "requested" && day >= salonToday();
      const actions = serviceActions.filter(({ action }) => nextAppointmentStatus(booking.status, action, {
        appointmentToday: booking.appointmentDate === salonToday(), slotStarted,
      }));
      return (
        <li className="admin-booking" key={booking.confirmationCode}>
          <div className="admin-booking-details">
            <div className="admin-booking-title">
              <span className="admin-booking-time">{booking.appointmentTime}</span>
              <strong>{booking.firstName} {booking.lastName}</strong>
              <span className="admin-status" data-status={booking.status}>{appointmentStatusLabel(booking.status)}</span>
            </div>
            <p>{booking.service}{showTechnician ? ` · ${booking.technician && booking.technician !== "No preference" ? booking.technician : "Unassigned"}` : ""}</p>
            <small>{booking.confirmationCode}</small>
          </div>
          {(canConfirm || canEdit || actions.length > 0) && <div className="admin-booking-actions">
            {canConfirm && <button
              className="button button-small" disabled={busy} onClick={() => confirm(booking)}
              aria-label={`Confirm appointment ${booking.confirmationCode}`}>Confirm</button>}
            {actions.map(({ action, label }) => <button key={action} type="button" disabled={busy}
              className={action === "no-show" ? "admin-plain admin-cancel" : "button button-small"}
              onClick={() => updateServiceStatus(booking, action)} aria-label={`${label}: ${booking.confirmationCode}`}>{label}</button>)}
            {canEdit && <>
              <button className="button button-small button-light" disabled={busy} onClick={() => startReschedule(booking)}
                aria-label={`Reschedule appointment ${booking.confirmationCode}`}>Reschedule</button>
              <button className="admin-plain admin-cancel" disabled={busy} onClick={() => cancelAppointment(booking)}
                aria-label={`Cancel appointment ${booking.confirmationCode}`}>Cancel</button>
            </>}
          </div>}
        </li>
      );
    })}</ul>;
  }

  function timesFor(name: string) {
    return Object.keys(slotData?.slots ?? {}).filter((time) => slotData?.slots[time]?.includes(name))
      .sort((a, b) => (parseTime(a) ?? 0) - (parseTime(b) ?? 0));
  }

  function updateServiceStatus(booking: Appointment, action: typeof serviceActions[number]["action"]) {
    if (action === "no-show" && !window.confirm(`Mark ${booking.confirmationCode} as a no-show?`)) return;
    void perform(async () => {
      try {
        const result = await api<{ status: string }>("bookings", "PATCH", {
          action, confirmationCode: booking.confirmationCode, updatedAt: booking.updatedAt,
        });
        if (editing?.confirmationCode === booking.confirmationCode) setEditing(null);
        setNotice(`Appointment ${booking.confirmationCode} · ${appointmentStatusLabel(result.status)}.`);
      } finally {
        refresh();
      }
    });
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
      {error && <p className="error admin-banner" role="alert">{error}</p>}
      {notice && <p className="success admin-banner" role="status">{notice}</p>}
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
          <div className="admin-actions admin-desk-heading">
            <h2>Booking desk</h2>
            <div>
              <button className="button button-small" disabled={busy} onClick={() => { setEditing(null); setPhoneOpen(true); setChoice(null); }}>+ Phone booking</button>
              <button className="button button-small button-light" disabled={busy} onClick={() => { setError(""); setNotice(""); refresh(); }}>Refresh</button>
              <button className="admin-plain" disabled={busy} onClick={() => void perform(async () => {
                await api("session", "DELETE");
                setAppointments([]);
                setEditing(null);
                setSignedIn(false);
              })}>Sign out</button>
            </div>
          </div>
          {editing && <form ref={editForm} tabIndex={-1} aria-label="Reschedule appointment" className="admin-phone" onSubmit={reschedule}>
            <div className="admin-actions"><h3>Reschedule {editing.confirmationCode}</h3>
              <button type="button" className="admin-plain" disabled={busy} onClick={() => setEditing(null)}>Close</button>
            </div>
            <p className="full">{editing.firstName} {editing.lastName} · {editing.service} · {editing.technician || "No preference"}</p>
            <label className="field">New date
              <input type="date" min={salonToday()} value={editDate} required disabled={busy}
                onChange={(event) => { setEditDate(event.target.value); setEditTime(""); }} />
            </label>
            <label className="field">Available time
              <select value={editTime} required disabled={busy || !editData?.times.length} onChange={(event) => setEditTime(event.target.value)}>
                <option value="">Choose a time</option>
                {editData?.times.map((time) => <option key={time}>{time}</option>)}
              </select>
            </label>
            {editDate && <p className="admin-muted full" role="status">{!editData ? "Checking availability…" :
              editData.error || (!editData.times.length ? "No other times available on this date." : "An email is attempted only for the configured preview test inbox.")}</p>}
            <button className="button button-small" disabled={busy || !editData?.times.includes(editTime)}>Save new time</button>
          </form>}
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
          {!phoneOpen && showSlots && !slotData && <p className="admin-muted" role="status">Checking availability…</p>}
          {!phoneOpen && slotData?.error && showSlots && <p className="admin-muted" role="status">{slotData.error}</p>}
          {phoneOpen && <form ref={phoneForm} tabIndex={-1} aria-label="Phone booking" className="admin-phone" onSubmit={savePhone}>
            <div className="admin-actions"><h3>Phone booking</h3>
              <button type="button" className="admin-plain" onClick={() => { setPhoneOpen(false); setChoice(null); }}>Close</button>
            </div>
            <div className="full">
              <p className="admin-muted">Booking date: {dateLabel(day, { weekday: "long", month: "long", day: "numeric" })}</p>
              {!service ? <p role="status">Choose a service above to see available times and technicians.</p>
                : !slotData ? <p role="status">Checking availability…</p>
                : slotData.error ? <>
                  <p role="status">Could not load availability. {slotData.error}</p>
                  <button type="button" className="button button-small button-light" disabled={busy} onClick={() => {
                    setChoice(null);
                    refresh();
                  }}>Try again</button>
                </> : phoneOptions.length === 0 ? <>
                  <p role="status">No available times for this service on this date.</p>
                  <button type="button" className="button button-small button-light" disabled={busy}
                    onClick={() => chooseDay(addDays(day, 1))}>Next day</button>
                </> : <label className="field">Available time and technician
                  <select required value={choice ? `${choice.time}|${choice.technician}` : ""} onChange={(event) => {
                    const [time, technician] = event.target.value.split("|");
                    setChoice(technician ? { time, technician } : null);
                  }}>
                    <option value="">Choose a time and technician</option>
                    {phoneOptions.map(({ time, technician }) =>
                      <option key={`${time}|${technician}`} value={`${time}|${technician}`}>{time} · {technician}</option>)}
                  </select>
                </label>}
            </div>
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
                  return <button key={date} type="button" aria-pressed={date === day} onClick={() => chooseDay(date)}
                    aria-label={`${dateLabel(date, { weekday: "long", month: "long", day: "numeric" })}, ${items.length} bookings`}>
                    <span className="admin-week-day">{dateLabel(date, { weekday: "short" })}</span>
                    <span className="admin-week-date">{dateLabel(date, { day: "numeric" })}</span>
                    <small>{items.length ? `${items.length} ${items.length === 1 ? "booking" : "bookings"}` : "No bookings"}</small>
                  </button>;
                })}</div>}
                <div className="admin-day-summary">
                  <strong>{rows.length} {rows.length === 1 ? "appointment" : "appointments"}</strong>
                  <span>{count(rows, "confirmed")} confirmed</span>
                  <span>{count(rows, "requested")} pending</span>
                  {["checked-in", "in-service", "completed", "no-show"].map((status) => {
                    const total = count(rows, status);
                    return total > 0 && <span key={status}>{total} {appointmentStatusLabel(status).toLowerCase()}</span>;
                  })}
                </div>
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
