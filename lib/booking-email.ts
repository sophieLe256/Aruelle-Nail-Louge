type PreviewEmailConfig = {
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

    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `booking-request/${booking.confirmationCode}`,
      },
      signal: AbortSignal.timeout(4_000),
      body: JSON.stringify({
        from: "Aurelle Nail Lounge <onboarding@resend.dev>",
        to: [recipient],
        subject: `Appointment request received — ${booking.confirmationCode}`,
        text: [
          "Aurelle Nail Lounge received your appointment request. Your appointment is not confirmed yet.",
          "",
          `Reference: ${booking.confirmationCode}`,
          `Service: ${booking.service}`,
          `Requested time: ${booking.appointmentDate} at ${booking.appointmentTime} (salon local time)`,
          `Preferred technician: ${booking.technician}`,
          "",
          "Keep your private link to view, reschedule, or cancel your request. Do not share it:",
          manage.href,
        ].join("\n"),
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
