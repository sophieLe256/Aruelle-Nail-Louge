import type { Metadata } from "next";
import Link from "next/link";
import { AdminBookings } from "./admin-bookings";
import "./admin.css";

export const metadata: Metadata = {
  title: "Staff appointments",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <main className="admin-page">
      <header className="admin-header">
        <Link className="eyebrow" href="/">Aurelle Nail Lounge</Link>
        <h1>Staff appointments</h1>
        <p>Review upcoming requests and confirm visits.</p>
      </header>
      <AdminBookings />
    </main>
  );
}
