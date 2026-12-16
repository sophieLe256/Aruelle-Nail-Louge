"use client";

import { appointmentStatusLabel } from "@/lib/appointment-status";

import { FormEvent, useEffect, useState } from "react";

type Appointment = {
  confirmationCode: string;
  service: string;
  appointmentDate: string;
  appointmentTime: string;
  technician: string | null;
  firstName: string;
  status: string;
};

export function ManageAppointment({ code, token }: { code: string; token: string }) {
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [times, setTimes] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const canEdit = appointment && ["requested", "confirmed"].includes(appointment.status);

  useEffect(() => {
    const params = new URLSearchParams({ code, token });
    fetch(`/api/bookings/manage?${params.toString()}`)
      .then(async (response) => {
        const json = await response.json() as { appointment?: Appointment; error?: string };
        if (!response.ok || !json.appointment) throw new Error(json.error || "Unable to load appointment.");
        setAppointment(json.appointment);
        setDate(json.appointment.appointmentDate);
        setTime(json.appointment.appointmentTime);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load appointment."))
      .finally(() => setLoading(false));
  }, [code, token]);

  useEffect(() => {
    if (!appointment || !date || !canEdit) return;
    const params = new URLSearchParams({
      date,
      service: appointment.service,
      technician: appointment.technician || "No preference",
    });
    fetch(`/api/availability?${params.toString()}`)
      .then(async (response) => {
        const json = await response.json() as { availableTimes?: string[]; error?: string };
        if (!response.ok) throw new Error(json.error || "Unable to load times.");
        const nextTimes = json.availableTimes || [];
        if (date === appointment.appointmentDate && !nextTimes.includes(appointment.appointmentTime)) {
          nextTimes.push(appointment.appointmentTime);
        }
        setTimes(nextTimes);
        setTime((current) => nextTimes.includes(current) ? current : "");
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load times."));
  }, [appointment, date, canEdit]);

  async function update(action: "cancel" | "reschedule") {
    if (action === "cancel" && !window.confirm("Cancel this appointment request?")) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/bookings/manage", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          confirmationCode: code,
          token,
          appointmentDate: date,
          appointmentTime: time,
        }),
      });
      const json = await response.json() as { appointment?: Appointment; error?: string };
      if (!response.ok || !json.appointment) throw new Error(json.error || "Unable to update appointment.");
      setAppointment(json.appointment);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update appointment.");
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update("reschedule");
  }

  if (loading) return <div className="form"><p>Loading your appointment…</p></div>;
  if (error && !appointment) return <div className="form"><div className="error">{error}</div></div>;
  if (!appointment) return null;

  return (
    <form className="form" onSubmit={submit}>
      <div className="success">
        <strong>Hi {appointment.firstName}.</strong><br />
        Reference <b>{appointment.confirmationCode}</b> · Status: <b>{appointmentStatusLabel(appointment.status)}</b>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="field full"><label>Service</label><input value={appointment.service} disabled /></div>
      <div className="field">
        <label htmlFor="manageDate">Appointment date</label>
        <input id="manageDate" type="date" min={new Date().toLocaleDateString("en-CA")} value={date}
          onChange={(event) => { setDate(event.target.value); setTime(""); }} disabled={!canEdit || saving} />
      </div>
      <div className="field">
        <label htmlFor="manageTime">Appointment time</label>
        <select id="manageTime" value={time} onChange={(event) => setTime(event.target.value)} disabled={!canEdit || saving}>
          <option value="" disabled>Select an available time</option>
          {times.map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      <div className="field full"><label>Technician</label><input value={appointment.technician || "No preference"} disabled /></div>
      {canEdit ? (
        <div className="field full">
          <button className="button" disabled={saving || !date || !time}>{saving ? "Saving…" : "Save new time"}</button>{" "}
          <button className="text-link" type="button" disabled={saving} onClick={() => void update("cancel")}>Cancel appointment</button>
        </div>
      ) : <p className="form-note">This appointment can no longer be changed online. Please contact the salon for help.</p>}
    </form>
  );
}
