import { describe, expect, it } from "vitest";
import type { Trip } from "@/lib/supabase/types";
import { groupTrips, tripPhase } from "./sections";
import { namesMatch } from "./manage";

const trip = (id: string, start: string, end: string) => ({ id, name: id, start_date: start, end_date: end } as Trip);
const now = new Date(2026, 11, 5, 10, 0); // 5 Dec 2026

describe("tripPhase", () => {
  it("on now when today is a trip day, including first and last day", () => {
    expect(tripPhase(trip("a", "2026-12-05", "2026-12-08"), now)).toBe("now");
    expect(tripPhase(trip("b", "2026-12-01", "2026-12-05"), now)).toBe("now");
  });
  it("upcoming before the start, done after the end", () => {
    expect(tripPhase(trip("c", "2026-12-06", "2026-12-09"), now)).toBe("upcoming");
    expect(tripPhase(trip("d", "2026-11-01", "2026-12-04"), now)).toBe("done");
  });
});

describe("groupTrips", () => {
  it("sorts upcoming soonest first and done newest first; all keeps every trip", () => {
    const rows = [trip("late", "2027-03-01", "2027-03-05"), trip("old", "2025-01-01", "2025-01-03"), trip("soon", "2026-12-20", "2026-12-22"), trip("recent", "2026-10-01", "2026-10-05"), trip("on", "2026-12-04", "2026-12-06")].map(t => ({ trip: t, now }));
    const g = groupTrips(rows);
    expect(g.now.map(r => r.trip.id)).toEqual(["on"]);
    expect(g.upcoming.map(r => r.trip.id)).toEqual(["soon", "late"]);
    expect(g.done.map(r => r.trip.id)).toEqual(["recent", "old"]);
    expect(g.all).toHaveLength(5);
  });
});

describe("namesMatch (delete confirmation)", () => {
  it("needs the exact name, ignoring outer spaces only", () => {
    expect(namesMatch("  Sydney 2026 ", "Sydney 2026")).toBe(true);
    expect(namesMatch("sydney 2026", "Sydney 2026")).toBe(false);
    expect(namesMatch("Sydney", "Sydney 2026")).toBe(false);
    expect(namesMatch("聖誕節假", "聖誕節假")).toBe(true);
    expect(namesMatch("", "")).toBe(false);
  });
});
