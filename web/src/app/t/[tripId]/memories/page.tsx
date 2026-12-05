import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTrip } from "@/lib/trip/load";
import { getT } from "@/lib/i18n/server";
import { currentUser } from "@/lib/supabase/server";
import { demoNow } from "@/lib/trip/clock";
import { allPhotos, dayCount, dayLabel, inCurrency, itemTitle, nowSlots, photoOf, placeName, spentBase } from "@/lib/trip/derive";
import { PageHead, Pill } from "@/components/ui";
import { PhotoZip } from "@/components/PhotoZip";
import { TripFilm } from "@/components/TripFilm";
import { filmSource } from "@/lib/film/source";
import { THEMES, type FilmSetting, type Music, type Theme } from "@/lib/film/scenes";
import { supabaseServer } from "@/lib/supabase/server";
import type { TripFilmRow } from "@/lib/supabase/types";

export default async function Memories({ params, searchParams }: { params: Promise<{ tripId: string }>; searchParams: Promise<{ film?: string }> }) {
  const [{ tripId }, { film }] = await Promise.all([params, searchParams]);
  const sb = await supabaseServer();
  const [b, { t, locale }, user, { data: filmRows }] = await Promise.all([loadTrip(tripId), getT(), currentUser(), sb.from("trip_films").select("*").eq("trip_id", tripId)]); if (!b) notFound();
  // Trip films: what the family changed on each auto-made film (no row = automatic version).
  const filmSaved: Partial<Record<Theme, FilmSetting>> = {}; const filmEditors: Partial<Record<Theme, string>> = {};
  for (const r of (filmRows || []) as TripFilmRow[]) { filmSaved[r.theme] = { title: r.title, music: r.music as Music, hidden: r.hidden || [], picked: r.picked || [] }; const who = b.everyone.find(m => m.user_id === r.updated_by)?.profile.name; if (who) filmEditors[r.theme] = who; }
  const me = b.members.find(m => m.user_id === user?.id);
  const rc = b.everyone.find(m => m.user_id === user?.id)?.profile.reporting_currency || b.trip.home_currency; const day = nowSlots(b, demoNow(b.trip)).day;
  const places = new Set(b.items.filter(i => i.place_id).map(i => i.place_id)).size; const meals = b.items.filter(i => i.category === "food").length; const drive = b.items.reduce((a, i) => a + (i.travel_min || 0), 0);
  const big = [...b.expenses].sort((x, y) => y.base_minor - x.base_minor)[0]; const best = [...b.places].filter(p => p.rating).sort((x, y) => (y.rating || 0) - (x.rating || 0))[0];
  // Album = activity photos plus trip-album photos (saved with no activity) for each day.
  const tripPhotos = b.tripPhotos || []; const albumDays = [...new Set([...b.items.filter(i => b.itemPhotos?.[i.id]?.length).map(i => i.day), ...tripPhotos.filter(p => p.day > 0).map(p => p.day)])].sort((x, y) => x - y);
  const albumCount = Object.values(b.itemPhotos || {}).reduce((a, v) => a + v.length, 0) + tripPhotos.length; const otherPhotos = tripPhotos.filter(p => p.day <= 0);
  const grid = (list: { id: string; url: string; name: string }[]) => <div className="grid grid-cols-3 gap-2">{list.map(ph => <a key={ph.id} href={ph.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl"><img src={ph.url} alt={ph.name} loading="lazy" className="aspect-square w-full object-cover" /></a>)}</div>;
  const shots = b.items.filter(i => photoOf(b, i)).filter((_, k) => k % 8 === 0).slice(0, 6);
  return (
    <div className="mx-auto max-w-[640px]">
      <PageHead title={b.trip.name} sub={t("ui.memoriesSub")} right={<Pill>{t("ui.dayN", { n: Math.max(0, day) })} / {dayCount(b.trip)}</Pill>} />
      {/* 2 tiles a row on phones so money amounts fit; a long amount shrinks to its tile instead of breaking, and the currency symbol is smaller. */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">{[[places, t("ui.places")], [meals, t("ui.mealsOut")], [b.documents.length, t("ui.documents")], [(() => { const [, sym, n] = /^([^\d-]*)(.*)$/.exec(inCurrency(b, spentBase(b), rc, { decimals: 0 }))!; return <span className="block whitespace-nowrap" style={{ fontSize: `min(1em, calc(140cqi / ${n.length + 1}))` }}><span className="text-[0.6em]">{sym}</span>{n}</span>; })(), t("ui.spentSoFar")], [`${Math.round(drive / 60)} h`, t("ui.driving")], [b.members.length, t("common.travellers")]].map(([v, l], k) => <div key={k} className="card min-w-0 px-3 py-3.5 text-center [container-type:inline-size]"><div className="num font-display text-[1.375rem] font-bold leading-tight">{v}</div><div className="text-[0.75rem] text-ink-2">{l}</div></div>)}</div>
      <section className="mt-5"><div className="eyebrow mb-2">{t("ui.highlights")}</div><div className="card divide-y divide-line-2 p-0">{[["🏨", t("ui.biggestExpense"), big ? `${big.merchant} · ${inCurrency(b, big.base_minor, rc)}` : "—"], ["⭐", t("ui.bestRated"), best ? `${placeName(best, locale)} · ${best.rating}` : "—"], ["📍", t("ui.mostVisited"), (() => { const c = new Map<string, number>(); for (const i of b.items) { const a = b.places.find(p => p.id === i.place_id)?.area; if (a) c.set(a, (c.get(a) || 0) + 1); } return [...c.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || "—"; })()]].map(([e, title, sub]) => <div key={title} className="flex items-center gap-3 px-4 py-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2 text-[1.1875rem]">{e}</span><div><div className="font-bold">{title}</div><div className="text-[0.8125rem] text-ink-2">{sub}</div></div></div>)}</div></section>
      <TripFilm tripId={tripId} source={filmSource(b, locale, demoNow(b.trip), t("film.snap"))} saved={filmSaved} editors={filmEditors} canEdit={["owner", "admin", "traveller"].includes(me?.role || "")} meName={me?.profile.name || ""} initialFilm={THEMES.includes(film as Theme) ? (film as Theme) : null} />
      <section className="mt-5"><div className="mb-2 flex items-center justify-between gap-2"><div className="eyebrow">{t("ui.album")}{albumCount ? ` · ${albumCount}` : ""}</div>{albumCount > 0 && <PhotoZip photos={allPhotos(b).map(p => ({ url: p.url, name: p.name }))} fileName={b.trip.name} className="btn btn-sm btn-outline" labels={{ downloadAll: t("photoSave.downloadAll"), zipping: t("photoSave.zipping"), failed: t("photoSave.failed") }} />}</div>
        {albumDays.length ? albumDays.map(d => <div key={d} className="mb-4"><div className="mb-2 font-display text-[1.05rem] font-bold">{dayLabel(b.trip, d, locale, true)}</div>
          {b.items.filter(i => i.day === d && b.itemPhotos?.[i.id]?.length).sort((x, y) => x.start_time.localeCompare(y.start_time)).map(i => <div key={i.id} className="mb-3"><Link href={`/t/${tripId}/plan/${i.id}`} className="flex min-h-11 items-center justify-between text-[0.9rem] font-bold"><span>{i.emoji} {itemTitle(i, locale)}</span><span className="text-ink-3">›</span></Link>
            {grid(b.itemPhotos?.[i.id] || [])}</div>)}
          {tripPhotos.some(p => p.day === d) && <div className="mb-3"><div className="mb-1.5 text-[0.9rem] font-bold">🖼️ {t("photo.everyday")}</div>{grid(tripPhotos.filter(p => p.day === d))}</div>}
        </div>) : !otherPhotos.length && <div className="card text-ink-2">{t("ui.albumEmpty")}</div>}
        {otherPhotos.length > 0 && <div className="mb-4"><div className="mb-2 font-display text-[1.05rem] font-bold">🖼️ {t("photo.otherPhotos")}</div>{grid(otherPhotos)}</div>}
      </section>
      <section className="mt-5"><div className="eyebrow mb-2">{t("ui.photos")}</div><div className="grid grid-cols-3 gap-2">{shots.map(i => <div key={i.id} className="relative aspect-square overflow-hidden rounded-xl"><img src={photoOf(b, i)!} alt="" className="h-full w-full object-cover" /><span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[0.75rem] font-bold text-white">{itemTitle(i, locale)}</span></div>)}</div></section>
    </div>
  );
}
