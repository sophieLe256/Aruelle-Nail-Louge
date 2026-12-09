import { ManageAppointment } from "@/components/manage-appointment";
import { PageShell } from "@/components/page-shell";

export default async function ManageAppointmentPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; token?: string }>;
}) {
  const { code = "", token = "" } = await searchParams;
  return (
    <PageShell>
      <main>
        <section className="page-hero">
          <p className="eyebrow">Your appointment</p>
          <h1>Manage your visit.</h1>
          <p>Review, reschedule, or cancel your appointment request securely.</p>
        </section>
        <section className="booking-layout">
          <aside className="booking-aside">
            <p className="eyebrow">Private link</p>
            <h2>Keep it safe</h2>
            <p>Anyone with this link can manage your appointment. Do not share it publicly.</p>
            <p>Rescheduled visits return to requested status until the salon confirms the new time.</p>
          </aside>
          <ManageAppointment code={code} token={token} />
        </section>
      </main>
    </PageShell>
  );
}
