"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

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

async function api<T = unknown>(path: string, method = "GET", body?: object) {
  const result = await fetch(`/api/admin/${path}`, {
    method, cache: "no-store", credentials: "same-origin",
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

  const load = useCallback(async () => {
    try {
      const data = await api<{ appointments: Appointment[]; limited: boolean }>("bookings");
      setAppointments(data.appointments);
      setLimited(data.limited);
    } catch (error) {
      if ((error as { status?: number }).status === 401) {
        setSignedIn(false);
        setAppointments([]);
      }
      throw error;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    api<{ authenticated: boolean }>("session").then(({ authenticated }) => {
      if (!mounted) return;
      setSignedIn(authenticated);
      if (authenticated) return load();
    }).catch((error: Error) => {
      if (mounted) {
        setError(error.message);
        setSignedIn((current) => current ?? false);
      }
    });
    return () => { mounted = false; };
  }, [load]);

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
      await load();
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
      await load();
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
            <h2>Upcoming appointments</h2>
            <div>
              <button className="button button-small" disabled={busy} onClick={() => void perform(load)}>Refresh</button>
              <button className="button button-small button-light" disabled={busy} onClick={() => void perform(async () => {
                await api("session", "DELETE");
                setAppointments([]);
                setSignedIn(false);
              })}>Sign out</button>
            </div>
          </div>
          {limited && <p>Showing the first 100 appointments, with requests first.</p>}
          {appointments.length === 0 ? <p>No upcoming appointments.</p> : (
            <ul className="admin-list">
              {appointments.map((booking) => (
                <li className="admin-booking" key={booking.confirmationCode}>
                  <div>
                    <strong>{booking.firstName} {booking.lastName}</strong>
                    <p>{booking.service} · {booking.technician || "No preference"}</p>
                    <p>{booking.appointmentDate} at {booking.appointmentTime} · {booking.confirmationCode}</p>
                  </div>
                  <div className="admin-booking-actions">
                    <span className="admin-status" data-status={booking.status}>{booking.status}</span>
                    {booking.status === "requested" && <button
                      className="button button-small" disabled={busy} onClick={() => confirm(booking)}
                      aria-label={`Confirm appointment ${booking.confirmationCode}`}
                    >Confirm</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
