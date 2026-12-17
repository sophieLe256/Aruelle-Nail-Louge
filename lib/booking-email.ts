export type PreviewEmailConfig = {
  AURELLE_BOOKING_EMAIL_ORIGIN?: string;
  BOOKING_EMAIL_TEST_RECIPIENT?: string;
  RESEND_API_KEY?: string;
};

export function sendBookingReminder(
  config: PreviewEmailConfig,
  booking: Pick<BookingReceipt, "confirmationCode" | "email" | "service" | "appointmentDate" | "appointmentTime">,
  send = fetch,
) {
  const { confirmationCode, appointmentDate, appointmentTime, service } = booking;
  return deliverPreviewEmail(config, booking.email, `booking-reminder/${confirmationCode}/${appointmentDate}/${appointmentTime}`, {
    subject: `Appointment reminder — ${confirmationCode}`,
    text: [
      "A reminder from Aurelle Nail Lounge: your appointment is confirmed.",
      `${appointmentDate} at ${appointmentTime} (salon local time)`,
      `Service: ${service}`,
      `Reference: ${confirmationCode}`,
      "If your plans change, use your original private booking link or contact the salon.",
    ].join("\n"),
  }, send);
}

type BookingReceipt = {
  email: string;
  confirmationCode: string;
  service: string;
  appointmentDate: string;
  appointmentTime: string;
  technician: string;
  manageUrl: string;
};
type BookingChange = Omit<BookingReceipt, "manageUrl"> & {
  revision: string;
} & (
  { action: "cancel" } |
  { action: "reschedule"; previousDate: string; previousTime: string; status: string }
);

export async function sendBookingChangeNotice(
  config: PreviewEmailConfig, booking: BookingChange, send = fetch,
): Promise<boolean> {
  const title = booking.action === "cancel" ? "Appointment cancelled" : "Appointment rescheduled";
  const message = booking.action === "cancel"
    ? "Your appointment at Aurelle Nail Lounge has been cancelled."
    : booking.status === "confirmed"
      ? "Your appointment at Aurelle Nail Lounge was moved and remains confirmed."
      : "Your appointment request was moved. The new time is not confirmed yet.";
  const slot = (date: string, time: string) => `${date} at ${time} (salon local time)`;
  const details = [
    `Reference: ${booking.confirmationCode}`,
    `Service: ${booking.service}`,
    ...(booking.action === "cancel"
      ? [`Cancelled time: ${slot(booking.appointmentDate, booking.appointmentTime)}`]
      : [
        `Previous time: ${slot(booking.previousDate, booking.previousTime)}`,
        `New time: ${slot(booking.appointmentDate, booking.appointmentTime)}`,
        `Preferred technician: ${booking.technician}`,
      ]),
  ];
  const note = booking.action === "reschedule"
    ? "If you already have a private link to manage this appointment, it still works."
    : "If you need another appointment, please book a new time.";
  return deliverPreviewEmail(config, booking.email, `booking-${booking.action}/${booking.confirmationCode}/${booking.revision}`, {
    subject: `${title} — ${booking.confirmationCode}`,
    text: [message, "", ...details, "", note].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;color:#281f28"><h1>${title}</h1><p>${message}</p><ul>${details.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul><p>${note}</p></div>`,
  }, send);
}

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
  const origin = config.AURELLE_BOOKING_EMAIL_ORIGIN;
  if (!origin) return false;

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
    return await deliverPreviewEmail(config, booking.email, revision
      ? `booking-confirmed/${booking.confirmationCode}/${revision}`
      : `booking-request/${booking.confirmationCode}`, {
      subject: `${revision ? "Appointment confirmed" : "Appointment request received"} — ${booking.confirmationCode}`,
      text: [message, "", ...details, "", linkNote, manage.href].join("\n"),
      ...(revision && { html: `<div style="font-family:Arial,sans-serif;color:#281f28"><h1>Appointment confirmed</h1><p>${message}</p><ul>${details.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul><p><a href="${escapeHtml(manage.href)}" style="display:inline-block;background:#6f2946;color:#fff;padding:12px 18px;text-decoration:none">Manage appointment</a></p><p>This is a private link; please do not share it.</p></div>` }),
    }, send);
  } catch {
    return false;
  }
}

async function deliverPreviewEmail(
  config: PreviewEmailConfig, email: string, idempotencyKey: string,
  message: { subject: string; text: string; html?: string }, send: typeof fetch,
) {
  const recipient = config.BOOKING_EMAIL_TEST_RECIPIENT?.trim().toLowerCase();
  if (!config.AURELLE_BOOKING_EMAIL_ORIGIN || !config.RESEND_API_KEY || !recipient ||
      recipient !== email.trim().toLowerCase()) return false;
  try {
    const origin = new URL(config.AURELLE_BOOKING_EMAIL_ORIGIN);
    if (origin.protocol !== "https:" || origin.username || origin.password) return false;
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      signal: AbortSignal.timeout(4_000),
      body: JSON.stringify({
        from: "Aurelle Nail Lounge <onboarding@resend.dev>",
        to: [recipient],
        ...message,
      }),
    });

    if (response.ok) return true;
    // Never log the provider body: it can contain guest data.
    console.warn("Booking email provider rejected the request.", response.status);
  } catch {
    console.warn("Booking email could not be sent.");
  }
  return false;
}
