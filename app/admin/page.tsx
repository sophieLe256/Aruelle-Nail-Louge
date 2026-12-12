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
        <p>See who’s booked, find an open slot, and take phone appointments.</p>
      </header>
      <AdminBookings />
    </main>
  );
}
