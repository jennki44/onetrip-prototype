import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { setRates, type ItemPhoto, type TripBundle } from "./derive";
import { loadRates } from "@/lib/rates";
import type { Profile, TripMember } from "@/lib/supabase/types";

/** Load everything about a trip in one round of parallel queries. RLS guarantees the caller is a member. Cached per request. */
export const loadTrip = cache(async (tripId: string): Promise<TripBundle | null> => {
  const sb = await supabaseServer();
  const q = <T,>(table: string, order?: string) => { let r = sb.from(table).select("*").eq("trip_id", tripId); if (order) r = r.order(order); return r as unknown as Promise<{ data: T[] | null }>; };
  type TripRow = TripBundle["trip"];
  const ratesP = loadRates();
  // Follow-up lookups start as soon as the rows they need arrive, instead of after every query has finished.
  const membersP = q<TripMember>("trip_members");
  const profilesP = membersP.then(m => { const ids = (m.data || []).map(x => x.user_id); return ids.length ? (sb.from("profiles").select("*").in("id", ids) as unknown as Promise<{ data: Profile[] | null }>) : { data: [] as Profile[] }; });
  const documentsP = q<TripBundle["documents"][number]>("documents", "created_at");
  // Activity photos live in the private documents bucket; one batched call turns them into links that last an hour.
  const photosP = documentsP.then(async d => {
    // Activity photos (linked to an item) and trip-album photos (linked to the trip, stored under <trip>/days/<day>/).
    const photoDocs = (d.data || []).filter(x => (x.linked_type === "item" || x.linked_type === "trip") && x.linked_id && x.storage_path && x.category === "Photos").sort((x, y) => x.created_at.localeCompare(y.created_at)).slice(0, 600);
    const signed = photoDocs.length ? (await sb.storage.from("documents").createSignedUrls(photoDocs.map(x => x.storage_path as string), 3600)).data || [] : [];
    return { photoDocs, signed };
  });
  const [trip, days, members, places, items, bookings, decisions, options, votes, expenses, shares, settlements, notifications, activity, notes, documents, { data: profiles }, { photoDocs, signed }] = await Promise.all([
    sb.from("trips").select("*").eq("id", tripId).maybeSingle() as unknown as Promise<{ data: TripRow | null }>,
    q<TripBundle["days"][number]>("trip_days", "day"), membersP, q<TripBundle["places"][number]>("places", "name"),
    q<TripBundle["items"][number]>("itinerary_items", "start_time"), q<TripBundle["bookings"][number]>("bookings", "date"), q<TripBundle["decisions"][number]>("decisions", "created_at"),
    q<TripBundle["options"][number]>("decision_options", "sort"), q<TripBundle["votes"][number]>("votes"), q<TripBundle["expenses"][number]>("expenses", "date"),
    q<TripBundle["shares"][number]>("expense_shares"), q<TripBundle["settlements"][number]>("settlements", "date"), q<TripBundle["notifications"][number]>("notifications", "created_at"),
    q<TripBundle["activity"][number]>("activity_log", "created_at"), q<TripBundle["notes"][number]>("notes", "created_at"), documentsP, profilesP, photosP,
  ]);
  setRates(await ratesP);
  if (!trip.data) return null;
  const itemPhotos: Record<string, ItemPhoto[]> = {};
  const tripPhotos: (ItemPhoto & { day: number })[] = [];
  photoDocs.forEach((d, k) => {
    const url = signed[k]?.signedUrl; if (!url) return; const ph = { id: d.id, url, name: d.name, added_by: d.added_by, created_at: d.created_at };
    if (d.linked_type === "trip") tripPhotos.push({ ...ph, day: Number(/\/days\/(\d+)\//.exec(d.storage_path || "")?.[1]) || 0 });
    else (itemPhotos[d.linked_id as string] ||= []).push(ph);
  });
  const pmap = new Map((profiles || []).map(p => [p.id, p]));
  const everyone = (members.data || []).map(m => ({ ...m, profile: pmap.get(m.user_id) || { id: m.user_id, name: "Traveller", initials: "?", color: "#8A949C", locale: "en", reporting_currency: null, created_at: "" } }));
  return {
    trip: trip.data, days: days.data || [], everyone, members: everyone.filter(m => !m.left_at),
    places: places.data || [], items: items.data || [], bookings: bookings.data || [], decisions: decisions.data || [], options: options.data || [], votes: votes.data || [],
    expenses: expenses.data || [], shares: shares.data || [], settlements: settlements.data || [], notifications: (notifications.data || []).reverse(), activity: (activity.data || []).reverse(), notes: notes.data || [], documents: (documents.data || []).reverse(), itemPhotos, tripPhotos,
  };
});

export async function myTrips({ photos = true }: { photos?: boolean } = {}) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser(); if (!user) return [];
  // Only this user's own memberships — members can read the whole member list of a trip, so filter explicitly.
  const { data } = (await sb.from("trip_members").select("role, trips(*)").eq("user_id", user.id).order("joined_at", { ascending: false })) as unknown as { data: { role: TripMember["role"]; trips: TripBundle["trip"] | null }[] | null };
  const rows = (data || []).filter(r => r.trips).map(r => ({ role: r.role, trip: r.trips as TripBundle["trip"], photo: null as string | null }));
  if (!rows.length || !photos) return rows;
  // Card picture = each trip's first photo (oldest), as a link that lasts an hour. One query for all trips.
  const { data: docs } = await sb.from("documents").select("trip_id, storage_path, created_at").in("trip_id", rows.map(r => r.trip.id)).eq("category", "Photos").not("storage_path", "is", null).order("created_at", { ascending: true }).limit(2000);
  const first = new Map<string, string>();
  for (const d of (docs || []) as { trip_id: string; storage_path: string }[]) if (!first.has(d.trip_id)) first.set(d.trip_id, d.storage_path);
  if (first.size) {
    const paths = [...first.values()];
    const { data: signed } = await sb.storage.from("documents").createSignedUrls(paths, 3600);
    const url = new Map((signed || []).map((x, i) => [paths[i], x.signedUrl] as const));
    for (const r of rows) { const p = first.get(r.trip.id); if (p && url.get(p)) r.photo = url.get(p) as string; }
  }
  return rows;
}
