"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer, currentUser } from "@/lib/supabase/server";
import { namesMatch } from "@/lib/trip/manage";

type SB = Awaited<ReturnType<typeof supabaseServer>>;
const BUCKETS = ["receipts", "documents", "photos"] as const;
const uuid = z.string().uuid();

/** Every file path under a folder, walking into sub-folders (folders come back from list() with no id). */
async function listAll(sb: SB, bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw error;
    for (const f of data || []) {
      const path = `${prefix}/${f.name}`;
      if (f.id) out.push(path); else out.push(...await listAll(sb, bucket, path));
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function myRole(sb: SB, tripId: string, userId: string) {
  const { data } = await sb.from("trip_members").select("role").eq("trip_id", tripId).eq("user_id", userId).is("left_at", null).maybeSingle();
  return (data as { role: string } | null)?.role || null;
}

/** Owner deletes the whole trip: files first (the storage rule checks ownership, which needs the trip row), then the trip (tables cascade). */
export async function deleteTrip(form: FormData) {
  const tripId = uuid.parse(form.get("tripId")); const typed = String(form.get("name") || "");
  const back = (err: string) => redirect(`/t/${tripId}/manage/delete?err=${err}`);
  const user = await currentUser(); if (!user) redirect("/signin");
  const sb = await supabaseServer();
  const { data: trip } = (await sb.from("trips").select("name").eq("id", tripId).maybeSingle()) as { data: { name: string } | null };
  if (!trip) redirect("/trips");
  if (await myRole(sb, tripId, user.id) !== "owner") back("owner");
  if (!namesMatch(typed, trip.name)) back("name");
  try {
    for (const bucket of BUCKETS) {
      const paths = await listAll(sb, bucket, tripId);
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await sb.storage.from(bucket).remove(paths.slice(i, i + 100)); if (error) throw error;
      }
    }
  } catch (e) { console.error("deleteTrip files", tripId, e); back("files"); }
  const { data: gone, error } = await sb.from("trips").delete().eq("id", tripId).select("id");
  if (error || !gone?.length) { console.error("deleteTrip row", tripId, error); back("fail"); }
  revalidatePath("/trips");
  redirect(`/trips?deleted=${encodeURIComponent(trip.name)}`);
}

/** A non-owner leaves (soft): the database refuses if they own the trip or still owe / are owed money. */
export async function leaveTrip(form: FormData) {
  const tripId = uuid.parse(form.get("tripId"));
  const user = await currentUser(); if (!user) redirect("/signin");
  const sb = await supabaseServer();
  const { data: trip } = (await sb.from("trips").select("name").eq("id", tripId).maybeSingle()) as { data: { name: string } | null };
  if (!trip) redirect("/trips");
  const { error } = await sb.rpc("leave_trip", { p_trip: tripId });
  if (error) {
    const err = /settle/.test(error.message) ? "balance" : /owner/.test(error.message) ? "owner" : "fail";
    if (err === "fail") console.error("leaveTrip", tripId, error);
    redirect(`/t/${tripId}/manage/leave?err=${err}`);
  }
  revalidatePath("/trips");
  redirect(`/trips?left=${encodeURIComponent(trip.name)}`);
}

/** The owner hands the trip to another active member; they become a traveller. */
export async function handOver(form: FormData) {
  const tripId = uuid.parse(form.get("tripId")); const to = uuid.parse(form.get("to"));
  const user = await currentUser(); if (!user) redirect("/signin");
  const sb = await supabaseServer();
  const { error } = await sb.rpc("transfer_ownership", { p_trip: tripId, p_new: to });
  if (error) {
    const err = /active member/.test(error.message) ? "gone" : /only the owner/.test(error.message) ? "owner" : "fail";
    if (err === "fail") console.error("handOver", tripId, error);
    redirect(`/t/${tripId}/manage/handover?err=${err}`);
  }
  revalidatePath(`/t/${tripId}`, "layout"); revalidatePath("/trips");
  redirect(`/t/${tripId}/manage/handover?done=${to}`);
}
