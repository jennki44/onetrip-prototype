import { dayCount, dayL, dayLabel, itemTitle, itemsOnDay, nowSlots, photoOf, resolvePhoto, type TripBundle } from "@/lib/trip/derive";
import { tripPhase } from "@/lib/trip/sections";
import { mealOf, type FilmDay, type FilmItem, type FilmSource } from "./scenes";

/** Everything the films need from a trip, with text already in the reader's language. Days up to today while the trip is on. */
export function filmSource(b: TripBundle, locale: string, now: Date, snapLabel: string): FilmSource {
  const phase = tripPhase(b.trip, now); const total = dayCount(b.trip);
  const today = phase === "done" ? total : phase === "now" ? Math.max(1, nowSlots(b, now).day) : 0;
  const zh = locale.startsWith("zh");
  const days: FilmDay[] = [];
  for (let d = 1; d <= today; d++) {
    const items = itemsOnDay(b, d);
    const withPhoto = (cats: string[]) => items.filter(i => cats.includes(i.category)).flatMap(i => { const photo = photoOf(b, i); return photo ? [{ id: i.id, day: d, title: itemTitle(i, locale), time: i.start_time.slice(0, 5), photo }] : []; });
    const meals: FilmItem[] = withPhoto(["food"]).map(x => ({ ...x, meal: mealOf(x.time) }));
    // Moments: free-day / event items, plus photos saved to the day's album without an activity (隨手影).
    const snaps: FilmItem[] = (b.tripPhotos || []).filter(p => p.day === d).map(p => ({ id: p.id, day: d, title: snapLabel, time: p.created_at.slice(11, 16), photo: p.url }));
    const row = dayL(b.days.find(x => x.day === d), locale);
    days.push({ day: d, theme: row?.theme || dayLabel(b.trip, d, locale, true), banner: resolvePhoto(b, row?.banner_url), sights: withPhoto(["activity"]), meals, moments: [...withPhoto(["free", "event"]), ...snaps] });
  }
  const fmt = (s: string | null) => s ? new Date(s + "T00:00:00").toLocaleDateString(zh ? "zh-Hant-HK" : "en-AU", { day: "numeric", month: "short" }) : "";
  const year = b.trip.end_date?.slice(0, 4) || b.trip.start_date?.slice(0, 4) || "";
  const withBanner = days.filter(d => d.banner);
  return {
    title: b.trip.name, emoji: b.trip.emoji || "🎬", dates: [fmt(b.trip.start_date), fmt(b.trip.end_date)].filter(Boolean).join(" – ") + (year ? ` ${year}` : ""),
    people: b.members.map(m => m.profile.name).join(zh ? "、" : ", "), draft: phase !== "done", today, totalDays: total,
    poster: withBanner.find(d => d.day === 2)?.banner || withBanner[0]?.banner || null, endPhoto: withBanner.at(-1)?.banner || null, days,
  };
}
