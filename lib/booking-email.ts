export type PreviewEmailConfig = {
  AURELLE_BOOKING_EMAIL_ORIGIN?: string;
  BOOKING_EMAIL_TEST_RECIPIENT?: string;
  RESEND_API_KEY?: string;
};

type BookingReceipt = {
  email: string;
  confirmationCode: string;
  service: string;
  appointmentDate: string;
  appointmentTime: string;
  technician: string;
  manageUrl: string;
};

export async function sendBookingRequestReceipt(
  config: PreviewEmailConfig,
  booking: BookingReceipt,
  send = fetch,
): Promise<boolean> {
  return sendBookingEmail(config, booking, send);
}

export async function sendBookingConfirmation(
  config: PreviewEmailConfig, booking: BookingReceipt, revision: string, send = fetch,
): Promise<boolean> {
  return sendBookingEmail(config, booking, send, revision);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

async function sendBookingEmail(
  config: PreviewEmailConfig, booking: BookingReceipt, send: typeof fetch, revision?: string,
): Promise<boolean> {
  const recipient = config.BOOKING_EMAIL_TEST_RECIPIENT?.trim().toLowerCase();
  const origin = config.AURELLE_BOOKING_EMAIL_ORIGIN;
  if (!origin || !config.RESEND_API_KEY || !recipient || recipient !== booking.email) {
    return false;
  }

  try {
    const base = new URL(origin);
    const manage = new URL(booking.manageUrl, base);
    if (base.protocol !== "https:" || base.username || base.password ||
        manage.origin !== base.origin || manage.pathname !== "/appointment/manage" ||
        manage.searchParams.get("code") !== booking.confirmationCode ||
        !manage.searchParams.get("token")) {
      return false;
    }

    const message = revision
      ? "Aurelle Nail Lounge confirmed your appointment."
      : "Aurelle Nail Lounge received your appointment request. Your appointment is not confirmed yet.";
    const details = [
      `Reference: ${booking.confirmationCode}`,
      `Service: ${booking.service}`,
      `${revision ? "Confirmed time" : "Requested time"}: ${booking.appointmentDate} at ${booking.appointmentTime} (salon local time)`,
      `Preferred technician: ${booking.technician}`,
    ];
    const linkNote = "Keep your private link to view, reschedule, or cancel your request. Do not share it:";
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": revision
          ? `booking-confirmed/${booking.confirmationCode}/${revision}`
          : `booking-request/${booking.confirmationCode}`,
      },
      signal: AbortSignal.timeout(4_000),
      body: JSON.stringify({
        from: "Aurelle Nail Lounge <onboarding@resend.dev>",
        to: [recipient],
        subject: `${revision ? "Appointment confirmed" : "Appointment request received"} — ${booking.confirmationCode}`,
        text: [message, "", ...details, "", linkNote, manage.href].join("\n"),
        ...(revision && { html: `<div style="font-family:Arial,sans-serif;color:#281f28"><h1>Appointment confirmed</h1><p>${message}</p><ul>${details.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul><p><a href="${escapeHtml(manage.href)}" style="display:inline-block;background:#6f2946;color:#fff;padding:12px 18px;text-decoration:none">Manage appointment</a></p><p>This is a private link; please do not share it.</p></div>` }),
      }),
    });

    if (response.ok) return true;
    // Never log the provider body: it can contain guest data.
    console.warn("Booking receipt provider rejected the request.", response.status);
  } catch {
    console.warn("Booking receipt could not be sent.");
  }
  return false;
}
