import { describe, expect, it } from "vitest";
import { allScenes, filmCounts, mealOf, resolveTrack, sceneAt, sceneCount, snapDur, totalSecs, visibleScenes, type FilmSource } from "./scenes";

const item = (id: string, day: number, time = "10:00", extra = {}) => ({ id, day, title: `T ${id}`, time, photo: `/p/${id}.jpg`, ...extra });
const src: FilmSource = {
  title: "Sydney", emoji: "🐨", dates: "25 Sep – 3 Oct", people: "A, B", draft: false, today: 2, totalDays: 2, poster: "/p/poster.jpg", endPhoto: "/p/end.jpg",
  days: [
    { day: 1, theme: "Arrive", banner: "/p/b1.jpg", sights: [item("a", 1, "08:00")], meals: [item("m1", 1, "09:00", { meal: "breakfast" })], moments: [item("snap1", 1)] },
    { day: 2, theme: "Harbour", banner: null, sights: [item("b", 2), item("c", 2)], meals: [item("m2", 2, "19:00", { meal: "dinner" })], moments: [] },
    { day: 3, theme: "Empty", banner: "/p/b3.jpg", sights: [], meals: [], moments: [] },
  ],
};

describe("mealOf", () => {
  it("splits the day at 10:30 and 15:00", () => {
    expect(mealOf("07:15")).toBe("breakfast"); expect(mealOf("10:29")).toBe("breakfast");
    expect(mealOf("10:30")).toBe("lunch"); expect(mealOf("14:59")).toBe("lunch"); expect(mealOf("15:00")).toBe("dinner");
  });
});

describe("allScenes", () => {
  it("full film: title, a chapter per day with scenes, places, meals, moments, ending", () => {
    const s = allScenes(src, "full");
    expect(s.map(x => x.id)).toEqual(["title", "c:1", "s:a", "m:m1", "x:snap1", "c:2", "s:b", "s:c", "m:m2", "end"]);
    expect(s[0].photo).toBe("/p/poster.jpg"); expect(s.at(-1)!.photo).toBe("/p/end.jpg");
  });
  it("skips days with nothing to show, and uses the first scene photo when a day has no banner", () => {
    const s = allScenes(src, "full");
    expect(s.some(x => x.id === "c:3")).toBe(false);
    expect(s.find(x => x.id === "c:2")!.photo).toBe("/p/b.jpg");
  });
  it("themed films keep only their kind", () => {
    expect(allScenes(src, "sights").filter(x => x.kind !== "title" && x.kind !== "end").every(x => x.kind === "place")).toBe(true);
    expect(sceneCount(allScenes(src, "meals"))).toBe(2);
  });
  it("picked items join the moments once, even if picked twice or already a moment", () => {
    const s = allScenes(src, "moments", ["b", "b", "snap1", "nope"]);
    expect(s.map(x => x.id)).toEqual(["title", "x:snap1", "x:b", "end"]);
  });
  it("no scenes at all gives an empty film (no lone title card)", () => {
    expect(allScenes({ ...src, days: [] }, "full")).toEqual([]);
    expect(allScenes(src, "moments", [])).toHaveLength(3);
  });
});

describe("timing", () => {
  it("snaps to 2-beat steps, bars for title/end, never below one step", () => {
    expect(snapDur(2.6, 84)).toBeCloseTo((60 / 84) * 4);
    expect(snapDur(0.2, 120)).toBeCloseTo(1);
    expect(snapDur(3.6, 66, true)).toBeCloseTo((60 / 66) * 4);
    expect(snapDur(2.6, null)).toBe(2.6);
  });
  it("auto music follows the theme; none means no track", () => {
    expect(resolveTrack("meals", "auto")).toBe("cafe"); expect(resolveTrack("meals", "pop")).toBe("pop"); expect(resolveTrack("full", "none")).toBeNull();
  });
  it("hidden scenes drop out but the title and ending stay", () => {
    const v = visibleScenes(allScenes(src, "sights"), ["s:b", "title", "end"], null);
    expect(v.map(x => x.id)).toEqual(["title", "s:a", "s:c", "end"]);
    expect(totalSecs(v)).toBeCloseTo(3.6 + 2.6 + 2.6 + 3.6);
  });
  it("sceneAt finds the scene and its start; past the end returns the length", () => {
    const v = visibleScenes(allScenes(src, "sights"), [], null);
    expect(sceneAt(v, 0)).toEqual([0, 0]); expect(sceneAt(v, 3.7)[0]).toBe(1); expect(sceneAt(v, 999)[0]).toBe(v.length);
  });
  it("counts days, places, meals and moments for the ending", () => {
    expect(filmCounts(allScenes(src, "full"))).toEqual({ days: 2, places: 3, meals: 2, moments: 1 });
  });
});
