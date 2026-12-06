/* Server code only: it writes places with the signed-in user's Supabase client. */
import type { supabaseServer } from "@/lib/supabase/server";
import type { Place } from "@/lib/supabase/types";
import { geocodeAny } from "@/lib/geocode";
import type { Pin, PlaceValue } from "./place-choice";

type Sb = Awaited<ReturnType<typeof supabaseServer>>;
type Bundle = { trip: { id: string; destination: string | null }; places: Place[] };

/** An address typed without a map match gets its pin looked up here; no match keeps the address so Navigate can still search it. */
async function fillPin(pin: Pin, near: string | null): Promise<Pin> {
  if (pin.lat != null && pin.lng != null) return pin;
  if (!pin.address) return { ...pin, lat: null, lng: null };
  const geo = await geocodeAny(pin.address, near);
  return { ...pin, lat: geo?.lat ?? null, lng: geo?.lng ?? null, area: pin.area ?? (pin.address.split(",").slice(-1)[0].trim().slice(0, 60) || null) };
}

/**
 * Turn the 地點 row into a trip place: an existing one (with a new address if one was attached),
 * or a new one. The same spot already in the trip (within ~30 m) is reused instead of duplicated.
 */
export async function resolvePlace(sb: Sb, b: Bundle, userId: string, v: PlaceValue, opts: { fallbackName: string; type: string; emoji: string; nameZh?: string | null }): Promise<Place | null> {
  if (v.kind === "trip") {
    const pl = b.places.find(x => x.id === v.id); if (!pl) return null;
    if (!v.attach) return pl;
    const pin = await fillPin(v.attach, b.trip.destination);
    const patch = { address: pin.address, area: pin.area ?? pl.area, lat: pin.lat, lng: pin.lng };
    await sb.from("places").update(patch).eq("id", pl.id).eq("trip_id", b.trip.id);
    return { ...pl, ...patch };
  }
  if (v.kind !== "new") return null;
  const pin = v.pin ? await fillPin(v.pin, b.trip.destination) : null;
  if (pin?.lat != null && pin.lng != null) {
    const dup = b.places.find(x => x.lat != null && x.lng != null && Math.abs(x.lat - pin.lat!) < 0.0003 && Math.abs(x.lng - pin.lng!) < 0.0003);
    if (dup) return dup;
  }
  const name = (v.name || opts.fallbackName).slice(0, 120);
  const { data } = await sb.from("places").insert({
    trip_id: b.trip.id, name, name_zh: name === opts.fallbackName ? opts.nameZh ?? null : null, type: opts.type, emoji: opts.emoji,
    address: pin?.address ?? null, area: pin?.area ?? null, lat: pin?.lat ?? null, lng: pin?.lng ?? null, saved: false, created_by: userId,
  }).select("*").single();
  return (data as Place | null) ?? null;
}
