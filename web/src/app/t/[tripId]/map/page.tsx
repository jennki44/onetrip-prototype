import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTrip } from "@/lib/trip/load";
import { getT } from "@/lib/i18n/server";
import { demoNow } from "@/lib/trip/clock";
import { itemTitle, itemsOnDay, nowSlots } from "@/lib/trip/derive";
import { PageHead } from "@/components/ui";
import { TripMap } from "@/components/TripMap";

export default async function MapPage({ params, searchParams }: { params: Promise<{ tripId: string }>; searchParams: Promise<{ focus?: string; filter?: string; from?: string }> }) {
  const { tripId } = await params; const sp = await searchParams; const [b, { t, locale }] = await Promise.all([loadTrip(tripId), getT()]); if (!b) notFound();
  const day = nowSlots(b, demoNow(b.trip)).day; const todayIds = day >= 1 ? itemsOnDay(b, day).map(i => i.place_id).filter(Boolean) as string[] : [];
  const bookedIds = b.items.filter(i => i.booking === "booked" && i.place_id).map(i => i.place_id as string);
  // Opened from an activity or an expense: a link straight back to it (only ids from this trip, never a free URL).
  const m = /^(item|expense)-([0-9a-f-]{36})$/.exec(sp.from || ""); const fromItem = m?.[1] === "item" ? b.items.find(i => i.id === m[2]) : undefined; const fromExp = m?.[1] === "expense" ? b.expenses.find(x => x.id === m[2]) : undefined;
  const back = fromItem ? { href: `/t/${tripId}/plan/${fromItem.id}`, label: itemTitle(fromItem, locale) } : fromExp ? { href: `/t/${tripId}/money/${fromExp.id}`, label: fromExp.merchant } : null;
  return (
    <div>
      {back && <Link href={back.href} className="tap mb-2 inline-block max-w-full break-words text-[0.875rem] font-extrabold text-ink-2">‹ {back.label}</Link>}
      <PageHead title={t("nav.map")} sub={t("ui.map.mapSub")} />
      <TripMap tripId={tripId} places={b.places} todayIds={todayIds} bookedIds={bookedIds} focus={sp.focus || null} initialFilter={sp.filter || "all"} links={Object.fromEntries(b.places.map(p => [p.id, { items: b.items.filter(i => i.place_id === p.id).map(i => ({ id: i.id, title: itemTitle(i, locale), day: i.day })), decisions: b.decisions.filter(d => b.options.some(o => o.decision_id === d.id && o.place_id === p.id)).map(d => ({ id: d.id, title: (locale.startsWith("zh") && d.title_zh) || d.title })), expenses: b.expenses.filter(e => e.place_id === p.id).length }]))} />
      <p className="mt-3 text-[0.7813rem] text-ink-3">{t("ui.mapNote")}</p>
      <Link href={`/t/${tripId}/plan/new`} className="sr-only">{t("plan.addActivity")}</Link>
    </div>
  );
}
