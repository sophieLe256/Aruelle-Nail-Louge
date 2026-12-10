"use client";

import { FormEvent, useEffect, useState } from "react";
import { TECHNICIANS } from "@/lib/booking-rules";
import { FIRST_VISIT_OFFER } from "@/lib/first-visit-offer";
import { services } from "@/lib/site-data";

type SubmitState = {
  loading?: boolean;
  code?: string;
  manageUrl?: string;
  receiptAccepted?: boolean;
  error?: string;
};

type AvailabilityState = {
  loading: boolean;
  times: string[];
  techniciansByTime: Record<string, string[]>;
  error?: string;
};

const DEFAULT_AVAILABILITY: AvailabilityState = {
  loading: false,
  times: [],
  techniciansByTime: {},
};

export function BookingForm({ firstVisitOffer = false }: { firstVisitOffer?: boolean }) {
  const [submitState, setSubmitState] = useState<SubmitState>({});
  const [service, setService] = useState("");
  const [appointmentDate, setAppointmentDate] = useState("");
  const [appointmentTime, setAppointmentTime] = useState("");
  const [technician, setTechnician] = useState("No preference");
  const [availability, setAvailability] = useState<AvailabilityState>(DEFAULT_AVAILABILITY);
  const [availabilityVersion, setAvailabilityVersion] = useState(0);

  useEffect(() => {
    if (!service || !appointmentDate) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      date: appointmentDate,
      service,
      technician,
    });

    fetch(`/api/availability?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        const json = await response.json() as {
          availableTimes?: string[];
          availableTechniciansByTime?: Record<string, string[]>;
          error?: string;
        };
        if (!response.ok) throw new Error(json.error || "Unable to load available times.");
        const times = json.availableTimes || [];
        setAvailability({
          loading: false,
          times,
          techniciansByTime: json.availableTechniciansByTime || {},
        });
        setAppointmentTime((currentTime) => (
          currentTime && times.includes(currentTime) ? currentTime : ""
        ));
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setAvailability({
          loading: false,
          times: [],
          techniciansByTime: {},
          error: error instanceof Error ? error.message : "Unable to load available times.",
        });
      });

    return () => controller.abort();
  }, [service, appointmentDate, technician, availabilityVersion]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitState({ loading: true });
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));

    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await response.json() as {
        confirmationCode?: string; manageUrl?: string; receiptAccepted?: boolean; error?: string;
      };
      if (!response.ok) {
        if (response.status === 409) {
          setAppointmentTime("");
          setAvailability({
            loading: true,
            times: [],
            techniciansByTime: {},
          });
          setAvailabilityVersion((version) => version + 1);
        }
        throw new Error(json.error || "Unable to send request.");
      }

      setSubmitState({
        code: json.confirmationCode, manageUrl: json.manageUrl, receiptAccepted: json.receiptAccepted,
      });
      form.reset();
      setService("");
      setAppointmentDate("");
      setAppointmentTime("");
      setTechnician("No preference");
      setAvailability(DEFAULT_AVAILABILITY);
    } catch (error) {
      setSubmitState({
        error: error instanceof Error ? error.message : "Unable to send request.",
      });
    }
  }

  const canSelectTime = Boolean(service && appointmentDate && !availability.loading);

  return (
    <form className="form" onSubmit={submit}>
      {submitState.code && (
        <div className="success" role="status">
          <p><strong>Appointment request received.</strong><br />
            Reference: <b>{submitState.code}</b>. Your appointment is not confirmed yet.
          </p>
          <p>{submitState.receiptAccepted
            ? "Check your inbox for the request receipt."
            : "Save your private link to return to your appointment."}</p>
          {submitState.manageUrl && (
            <a className="text-link" href={submitState.manageUrl}>Manage this appointment</a>
          )}
        </div>
      )}
      {submitState.error && <div className="error">{submitState.error}</div>}

      {firstVisitOffer && (
        <div className="first-visit-booking">
          <label>
            <input type="checkbox" name="offer" value={FIRST_VISIT_OFFER.code} defaultChecked />
            Request {FIRST_VISIT_OFFER.discount} off my first visit
          </label>
          <p>{FIRST_VISIT_OFFER.terms} We’ll verify eligibility before applying the discount.</p>
        </div>
      )}
      <div className="field full">
        <label htmlFor="service">Service</label>
        <select
          id="service"
          name="service"
          required
          value={service}
          onChange={(event) => {
            const nextService = event.target.value;
            setService(nextService);
            setAppointmentTime("");
            setAvailability(
              nextService && appointmentDate
                ? { loading: true, times: [], techniciansByTime: {} }
                : DEFAULT_AVAILABILITY,
            );
          }}
        >
          <option value="" disabled>Select a service</option>
          {services.map((item) => (
            <option key={item.title} value={`${item.title} — ${item.price}`}>
              {item.title} — {item.price} · {item.time}
            </option>
          ))}
        </select>
      </div>

      {services.some((item) => item.group === "Waxing" && service === `${item.title} — ${item.price}`) && (
        <p className="form-note">Waxing times are estimates. The salon will confirm pricing and staff availability before your visit.</p>
      )}

      <div className="field">
        <label htmlFor="appointmentDate">Preferred date</label>
        <input
          type="date"
          id="appointmentDate"
          name="appointmentDate"
          required
          min={new Date().toLocaleDateString("en-CA")}
          value={appointmentDate}
          onChange={(event) => {
            const nextDate = event.target.value;
            setAppointmentDate(nextDate);
            setAppointmentTime("");
            setAvailability(
              service && nextDate
                ? { loading: true, times: [], techniciansByTime: {} }
                : DEFAULT_AVAILABILITY,
            );
          }}
        />
      </div>

      <div className="field">
        <label htmlFor="appointmentTime">Available time</label>
        <select
          id="appointmentTime"
          name="appointmentTime"
          required
          value={appointmentTime}
          disabled={!canSelectTime || availability.times.length === 0}
          onChange={(event) => setAppointmentTime(event.target.value)}
        >
          <option value="" disabled>
            {availability.loading
              ? "Checking availability…"
              : !service || !appointmentDate
                ? "Choose service and date first"
                : availability.times.length === 0
                  ? "No times available"
                  : "Select an available time"}
          </option>
          {availability.times.map((time) => <option key={time}>{time}</option>)}
        </select>
        {appointmentTime && (
          <small className="field-availability">
            Available technicians: {
              availability.techniciansByTime[appointmentTime]?.join(", ") || "None"
            }
          </small>
        )}
        {availability.error && <small className="field-error">{availability.error}</small>}
      </div>

      <div className="field full">
        <label htmlFor="technician">Preferred technician</label>
        <select
          id="technician"
          name="technician"
          value={technician}
          onChange={(event) => {
            setTechnician(event.target.value);
            if (service && appointmentDate) {
              setAvailability((current) => ({
                ...current,
                loading: true,
                error: undefined,
              }));
            }
          }}
        >
          <option>No preference</option>
          {TECHNICIANS.map((name) => <option key={name}>{name}</option>)}
        </select>
      </div>

      <div className="field">
        <label htmlFor="firstName">First name</label>
        <input id="firstName" name="firstName" required autoComplete="given-name" />
      </div>
      <div className="field">
        <label htmlFor="lastName">Last name</label>
        <input id="lastName" name="lastName" required autoComplete="family-name" />
      </div>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input type="email" id="email" name="email" required autoComplete="email" />
      </div>
      <div className="field">
        <label htmlFor="phone">Phone</label>
        <input type="tel" id="phone" name="phone" required autoComplete="tel" />
      </div>
      <div className="field full">
        <label htmlFor="notes">Notes or design ideas</label>
        <textarea
          id="notes"
          name="notes"
          placeholder="Tell us about removal, nail art, or anything we should know."
        />
      </div>

      <p className="form-note">
        Available times update from the live booking calendar. Your appointment is confirmed after the salon contacts you.
      </p>
      <button className="button" disabled={submitState.loading || !appointmentTime}>
        {submitState.loading ? "Sending…" : "Request appointment"}
      </button>
    </form>
  );
}
