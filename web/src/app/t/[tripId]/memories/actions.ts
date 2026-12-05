"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer, currentUser } from "@/lib/supabase/server";
import { loadTrip } from "@/lib/trip/load";

const sceneId = z.string().max(80).regex(/^[a-z]:[\w-]+$/);
const Input = z.object({
  tripId: z.string().uuid(),
  theme: z.enum(["full", "sights", "meals", "moments"]),
  title: z.string().trim().max(60).nullable(),
  music: z.enum(["auto", "none", "warm", "cine", "road", "cafe", "pop"]),
  hidden: z.array(sceneId).max(500),
  picked: z.array(z.string().uuid()).max(300),
});

/** Save the family's changes to one trip film. Travellers only (the database checks too). reset = back to the automatic version. */
export async function saveFilm(raw: z.input<typeof Input> & { reset?: boolean }): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const p = Input.parse(raw);
    const user = await currentUser(); if (!user) return { ok: false, error: "auth" };
    const [b, sb] = await Promise.all([loadTrip(p.tripId), supabaseServer()]); if (!b) return { ok: false, error: "trip" };
    if (!["owner", "admin", "traveller"].includes(b.members.find(m => m.user_id === user.id)?.role || "")) return { ok: false, error: "role" };
    const res = raw.reset
      ? await sb.from("trip_films").delete().eq("trip_id", p.tripId).eq("theme", p.theme)
      : await sb.from("trip_films").upsert({ trip_id: p.tripId, theme: p.theme, title: p.title || null, music: p.music, hidden: [...new Set(p.hidden)], picked: [...new Set(p.picked)], updated_by: user.id, updated_at: new Date().toISOString() });
    if (res.error) { console.error("saveFilm", p.tripId, p.theme, res.error.message); return { ok: false, error: "db" }; }
    await sb.from("activity_log").insert({ trip_id: p.tripId, user_id: user.id, text: raw.reset ? `Reset the ${p.theme} trip film` : `Edited the ${p.theme} trip film` });
    revalidatePath(`/t/${p.tripId}/memories`);
    return { ok: true };
  } catch (e) {
    console.error("saveFilm failed", e instanceof Error ? e.message : e);
    return { ok: false, error: "bad" };
  }
}
