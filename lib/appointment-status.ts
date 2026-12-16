export const EDITABLE_APPOINTMENT_STATUSES = ["requested", "confirmed"];
export const STAFF_CALENDAR_STATUSES = [...EDITABLE_APPOINTMENT_STATUSES, "checked-in", "in-service", "completed", "no-show"];

const labels: Readonly<Record<string, string>> = {
  requested: "Requested",
  confirmed: "Confirmed",
  "checked-in": "Checked in",
  "in-service": "In service",
  completed: "Completed",
  "no-show": "No-show",
  cancelled: "Cancelled",
};

export function appointmentStatusLabel(status: string) {
  return Object.hasOwn(labels, status) ? labels[status] : status;
}

export function isServiceAction(action: unknown) {
  return action === "check-in" || action === "start-service" || action === "complete" || action === "no-show";
}

export function nextAppointmentStatus(
  status: string, action: unknown, timing: { appointmentToday: boolean; slotStarted: boolean },
) {
  if (status === "confirmed" && action === "check-in" && timing.appointmentToday) return "checked-in";
  if (status === "confirmed" && action === "no-show" && timing.slotStarted) return "no-show";
  if (status === "checked-in" && action === "start-service") return "in-service";
  if (status === "in-service" && action === "complete") return "completed";
  return null;
}
