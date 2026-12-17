CREATE TABLE booking_reminder_deliveries (
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  appointment_date TEXT NOT NULL,
  appointment_time TEXT NOT NULL,
  accepted_at TEXT NOT NULL,
  PRIMARY KEY (booking_id, appointment_date, appointment_time)
);

CREATE INDEX bookings_reminder_window ON bookings(appointment_date, status);
