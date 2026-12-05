/* Trip films on 回憶: turn a trip into themed scene lists. Pure and self-contained (no "@/" imports) so vitest can run it.

   FilmSource (built on the server from the trip)          FilmSetting (what the family changed, table trip_films)
        │                                                        │
        ▼                                                        ▼
   allScenes(src, theme, picked) ──▶ every scene, in order ──▶ visibleScenes(all, hidden, bpm) ──▶ player
                                         │                         (drop switched-off scenes, cut on the beat)
                                         └──▶ edit sheet lists them all with on/off switches                       */

export type Theme = "full" | "sights" | "meals" | "moments";
export const THEMES: Theme[] = ["full", "sights", "meals", "moments"];
export type TrackId = "warm" | "cine" | "road" | "cafe" | "pop";
export const TRACKS: TrackId[] = ["warm", "cine", "road", "cafe", "pop"];
export type Music = "auto" | "none" | TrackId;
export const TRACK_BPM: Record<TrackId, number> = { warm: 72, cine: 66, road: 100, cafe: 84, pop: 118 };
/** Automatic music per theme (the reason is shown in the picker). */
export const AUTO_TRACK: Record<Theme, TrackId> = { full: "cine", sights: "road", meals: "cafe", moments: "warm" };
/** A theme needs this many photo scenes before its film is offered. */
export const MIN_SCENES = 6;

export type Meal = "breakfast" | "lunch" | "dinner";
export type FilmItem = { id: string; day: number; title: string; time: string; photo: string; meal?: Meal };
export type FilmDay = { day: number; theme: string; banner: string | null; sights: FilmItem[]; meals: FilmItem[]; moments: FilmItem[] };
export type FilmSource = { title: string; emoji: string; dates: string; people: string; draft: boolean; today: number; totalDays: number; poster: string | null; endPhoto: string | null; days: FilmDay[] };
export type FilmSetting = { title: string | null; music: Music; hidden: string[]; picked: string[]; updatedBy?: string | null };
export const EMPTY_SETTING: FilmSetting = { title: null, music: "auto", hidden: [], picked: [] };

export type SceneKind = "title" | "chapter" | "place" | "meal" | "moment" | "end";
export type Scene = { id: string; kind: SceneKind; photo: string; dur: number; day?: number; time?: string; meal?: Meal; text: string };

/** Breakfast before 10:30, lunch before 15:00, otherwise dinner. */
export function mealOf(time: string): Meal {
  const [h, m] = time.split(":").map(Number); const min = (h || 0) * 60 + (m || 0);
  return min < 630 ? "breakfast" : min < 900 ? "lunch" : "dinner";
}

/** Every activity and meal scene of the trip: the family can pick any of them as an extra ⭐ moment. */
export const pickable = (src: FilmSource) => src.days.flatMap(d => [...d.sights, ...d.meals]);

/** All scenes of one theme, in play order, before switched-off scenes are removed. `picked` = item ids added as moments. */
export function allScenes(src: FilmSource, theme: Theme, picked: string[] = []): Scene[] {
  const full = theme === "full"; const out: Scene[] = [];
  const firstPhoto = src.days.flatMap(d => [d.banner, ...d.sights.map(x => x.photo), ...d.meals.map(x => x.photo)]).find(Boolean) || null;
  const pickedSet = new Set(picked);
  for (const d of src.days) {
    const day: Scene[] = [];
    if (theme === "full" || theme === "sights") for (const x of d.sights) day.push({ id: `s:${x.id}`, kind: "place", photo: x.photo, day: d.day, time: x.time, text: x.title, dur: full ? 1.6 : 2.6 });
    if (theme === "full" || theme === "meals") for (const x of d.meals) day.push({ id: `m:${x.id}`, kind: "meal", photo: x.photo, day: d.day, time: x.time, meal: x.meal, text: x.title, dur: full ? 1.6 : 2.8 });
    if (theme === "full" || theme === "moments") {
      const seen = new Set<string>();
      const moments = [...d.moments, ...[...d.sights, ...d.meals].filter(x => pickedSet.has(x.id))].filter(x => !seen.has(x.id) && seen.add(x.id));
      for (const x of moments) day.push({ id: `x:${x.id}`, kind: "moment", photo: x.photo, day: d.day, time: x.time, text: x.title, dur: full ? 2.4 : 3 });
    }
    if (!day.length) continue;
    const chapterPhoto = d.banner || day[0].photo;
    if (full) out.push({ id: `c:${d.day}`, kind: "chapter", photo: chapterPhoto, day: d.day, text: d.theme, dur: 2.2 });
    out.push(...day);
  }
  const titlePhoto = full ? src.poster || firstPhoto : out[0]?.photo;
  if (!out.length || !titlePhoto) return out;
  return [
    { id: "title", kind: "title", photo: titlePhoto, text: src.title, dur: 3.6 },
    ...out,
    { id: "end", kind: "end", photo: src.endPhoto || out[out.length - 1].photo, text: "", dur: 3.6 },
  ];
}

/** Number of photo scenes (not the title or ending). */
export const sceneCount = (all: Scene[]) => all.filter(s => s.kind !== "title" && s.kind !== "end").length;

/** Cut on the beat: a scene lasts a whole number of 2-beat steps; title and ending last whole bars (4 beats). No music = no snapping. */
export function snapDur(d: number, bpm: number | null, bar = false): number {
  if (!bpm) return d;
  const beat = 60 / bpm, unit = bar ? 4 : 2;
  return Math.max(unit, Math.round(d / beat / unit) * unit) * beat;
}

export const resolveTrack = (theme: Theme, music: Music): TrackId | null => (music === "auto" ? AUTO_TRACK[theme] : music === "none" ? null : music);

/** The scenes that play: switched-off ones removed (title and ending always stay), durations cut on the beat. */
export function visibleScenes(all: Scene[], hidden: string[], track: TrackId | null): Scene[] {
  const off = new Set(hidden); const bpm = track ? TRACK_BPM[track] : null;
  return all.filter(s => s.kind === "title" || s.kind === "end" || !off.has(s.id)).map(s => ({ ...s, dur: snapDur(s.dur, bpm, s.kind === "title" || s.kind === "end") }));
}

export const totalSecs = (list: Scene[]) => list.reduce((a, s) => a + s.dur, 0);
export const fmtDur = (secs: number) => { const s = Math.round(secs); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** Which scene is playing at time t, and when it started. Past the end returns index = list.length. */
export function sceneAt(list: Scene[], t: number): [number, number] {
  let a = 0;
  for (let j = 0; j < list.length; j++) { if (t < a + list[j].dur) return [j, a]; a += list[j].dur; }
  return [list.length, a];
}

/** Counts for the ending card. */
export function filmCounts(list: Scene[]) {
  return { days: new Set(list.filter(s => s.day).map(s => s.day)).size, places: list.filter(s => s.kind === "place").length, meals: list.filter(s => s.kind === "meal").length, moments: list.filter(s => s.kind === "moment").length };
}
