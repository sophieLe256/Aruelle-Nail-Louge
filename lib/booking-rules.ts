import { services } from "@/lib/site-data";

export const TECHNICIANS = ["Nina", "Mia", "Linh", "Jenny"] as const;

export const BOOKING_TIME_SLOTS = {
  weekday: ["9:30 AM", "11:00 AM", "12:30 PM", "2:00 PM", "3:30 PM", "5:00 PM"],
  saturday: ["9:30 AM", "11:00 AM", "12:30 PM", "2:00 PM", "3:30 PM", "5:00 PM"],
  sunday: ["11:00 AM", "12:30 PM", "2:00 PM", "3:30 PM"],
} as const;

const SALON_TIME_ZONE = "America/Chicago";

export type BookingForAvailability = {
  service: string;
  appointmentTime: string;
  technician: string | null;
};

export function getService(serviceLabel: string) {
  return services.find(({ title, price }) => `${title} — ${price}` === serviceLabel);
}

export function getAvailableTimeSlots(appointmentDate: string): readonly string[] {
  const date = parseBookingDate(appointmentDate);
  if (!date) return [];

  const day = date.getUTCDay();
  if (day === 0) return BOOKING_TIME_SLOTS.sunday;
  if (day === 6) return BOOKING_TIME_SLOTS.saturday;
  return BOOKING_TIME_SLOTS.weekday;
}

export function calculateAvailableTimeSlots(
  appointmentDate: string,
  serviceLabel: string,
  technician: string,
  existingBookings: BookingForAvailability[],
) {
  return getAvailableTimeSlots(appointmentDate).filter((appointmentTime) => {
    const requestedInterval = getBookingInterval(serviceLabel, appointmentTime);
    if (!requestedInterval) return false;

    if (technician === "No preference") {
      return getAvailableTechniciansForTime(
        serviceLabel,
        appointmentTime,
        existingBookings,
      ).length > 0;
    }

    return !existingBookings.some((booking) => {
      if (booking.technician !== technician) return false;
      const existingInterval = getBookingInterval(booking.service, booking.appointmentTime);
      return existingInterval && intervalsOverlap(requestedInterval, existingInterval);
    });
  });
}

export function getAvailableTechniciansForTime(
  serviceLabel: string,
  appointmentTime: string,
  existingBookings: BookingForAvailability[],
) {
  const requestedInterval = getBookingInterval(serviceLabel, appointmentTime);
  if (!requestedInterval) return [];

  const overlappingBookings = existingBookings.filter((booking) => {
    const existingInterval = getBookingInterval(booking.service, booking.appointmentTime);
    return existingInterval && intervalsOverlap(requestedInterval, existingInterval);
  });
  const busyTechnicians = new Set(
    overlappingBookings
      .map((booking) => booking.technician)
      .filter((name): name is string => Boolean(name && name !== "No preference")),
  );
  const unassignedBookings = overlappingBookings.filter(
    (booking) => !booking.technician || booking.technician === "No preference",
  ).length;
  const techniciansWithoutAssignedConflicts = TECHNICIANS.filter(
    (name) => !busyTechnicians.has(name),
  );

  return techniciansWithoutAssignedConflicts.slice(
    0,
    Math.max(0, techniciansWithoutAssignedConflicts.length - unassignedBookings),
  );
}

export function salonToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SALON_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function isPastBookingDate(appointmentDate: string) {
  return appointmentDate < salonToday();
}

export function isValidTechnician(technician: string) {
  return technician === "No preference" || TECHNICIANS.some((name) => name === technician);
}

export function getBookingInterval(serviceLabel: string, appointmentTime: string) {
  const service = getService(serviceLabel);
  const start = parseTime(appointmentTime);
  if (!service || start === null) return null;

  const duration = Number.parseInt(service.time, 10);
  return { start, end: start + duration };
}

export function intervalsOverlap(
  first: { start: number; end: number },
  second: { start: number; end: number },
) {
  return first.start < second.end && second.start < first.end;
}

function parseBookingDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseTime(value: string) {
  const match = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(value);
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  if (hour === 12) hour = 0;
  if (match[3] === "PM") hour += 12;
  return hour * 60 + minute;
}
