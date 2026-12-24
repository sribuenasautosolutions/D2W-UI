/*
 * One date format for every screen and print: "05 Dec 2026" and "05 Dec 2026, 4:30 pm".
 * Not for input values, API parameters or file names, which stay YYYY-MM-DD.
 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A plain "YYYY-MM-DD" is that day here, not midnight UTC. */
function parse(value) {
  if (value == null || value === "") return null;
  const date = new Date(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value, empty = "—") {
  const date = parse(value);
  if (!date) return value ? String(value) : empty;
  return `${String(date.getDate()).padStart(2, "0")} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatTime(value) {
  const date = parse(value);
  if (!date) return "";
  const hours = date.getHours();
  return `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, "0")} ${hours < 12 ? "am" : "pm"}`;
}

/** Shows the date alone when the value has no time. */
export function formatDateTime(value, empty = "—") {
  if (!parse(value) || (typeof value === "string" && !/[T ]\d/.test(value))) return formatDate(value, empty);
  return `${formatDate(value)}, ${formatTime(value)}`;
}
