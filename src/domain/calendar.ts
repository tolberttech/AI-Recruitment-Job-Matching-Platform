/** Converts "2026-03-01T14:30" on a wall clock in `tz` to an instant. */
export function zonedToUtc(local: string, tz: string): Date {
  const guess = new Date(`${local}:00Z`);
  if (Number.isNaN(guess.getTime())) return guess;
  const off = (d: Date) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(d).map((x) => [x.type, +x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - d.getTime();
  };
  const first = new Date(guess.getTime() - off(guess));
  return new Date(guess.getTime() - off(first)); // second pass settles daylight-saving edges
}
export const formatInZone = (d: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }).format(d);

export interface CalendarEvent { uid: string; sequence: number; title: string; description: string; location: string; start: Date; end: Date; cancelled?: boolean }
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
const esc = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
const fold = (l: string) => l.match(/.{1,60}/gu)?.join("\r\n ") ?? l;

export function toIcs(e: CalendarEvent, now = new Date()): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AI Talent Africa//EN", `METHOD:${e.cancelled ? "CANCEL" : "PUBLISH"}`, "BEGIN:VEVENT", `UID:${e.uid}@aitalentafrica`, `SEQUENCE:${e.sequence}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`, `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.description)}`, `LOCATION:${esc(e.location)}`, `STATUS:${e.cancelled ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
}
export const googleCalendarUrl = (e: CalendarEvent) => `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${stamp(e.start)}/${stamp(e.end)}`, details: e.description, location: e.location })}`;
