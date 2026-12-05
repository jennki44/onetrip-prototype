import type { Trip } from "@/lib/supabase/types";

export type TripPhase = "now" | "upcoming" | "done";

/** On now = a trip day today; upcoming = starts later (or no dates); done = ended. Uses the same day rule as currentDay. */
export function tripPhase(trip: Trip, now: Date): TripPhase {
  if (!trip.start_date) return "upcoming";
  // Same day rule as currentDay(): compare calendar days in local time. (Kept free of other imports so tests run.)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (today < new Date(trip.start_date + "T00:00:00").getTime()) return "upcoming";
  if (trip.end_date && today > new Date(trip.end_date + "T00:00:00").getTime()) return "done";
  return "now";
}

/** Split trips into the Your trips sections (each trip in exactly one): on now and upcoming soonest first, done newest first. */
export function groupTrips<T extends { trip: Trip; now: Date }>(rows: T[]) {
  const by = (p: TripPhase) => rows.filter(r => tripPhase(r.trip, r.now) === p);
  const start = (r: T) => r.trip.start_date || "9999";
  return {
    now: by("now").sort((a, b) => start(a).localeCompare(start(b))),
    upcoming: by("upcoming").sort((a, b) => start(a).localeCompare(start(b))),
    done: by("done").sort((a, b) => (b.trip.end_date || "").localeCompare(a.trip.end_date || "")),
  };
}

/** Calendar days from today until the trip starts (1 = tomorrow). Null when the trip has no start date. */
export function daysUntil(trip: Trip, now: Date): number | null {
  if (!trip.start_date) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((new Date(trip.start_date + "T00:00:00").getTime() - today) / 86400000);
}
