import { TZDateMini } from "@date-fns/tz";

// Work days are Toronto calendar days even if the browser or server is elsewhere.
const toronto = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getTorontoDateKey(date = new Date()): string {
  const parts = Object.fromEntries(toronto.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function getPlanningDays(now = new Date()) {
  const today = getTorontoDateKey(now);
  // Advance the calendar date itself. A local day can last 23 or 25 hours.
  const next = new Date(today + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  return { today, tomorrow: next.toISOString().slice(0, 10) };
}

export function nextTorontoMidnight(now = new Date()) {
  const [year, month, day] = getPlanningDays(now).tomorrow.split("-").map(Number);
  return new TZDateMini(year, month - 1, day, "America/Toronto").getTime();
}
