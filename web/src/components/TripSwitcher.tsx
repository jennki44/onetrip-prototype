import Link from "next/link";
import { myTrips } from "@/lib/trip/load";
import { getT } from "@/lib/i18n/server";
import type { Trip } from "@/lib/supabase/types";

/** Tap the trip name at the top of Today to switch trips. Plain <details>, so it works without JavaScript. */
export async function TripSwitcher({ trip, extra }: { trip: Trip; extra: string }) {
  const [{ t }, trips] = await Promise.all([getT(), myTrips({ photos: false })]);
  const others = trips.filter(r => r.trip.id !== trip.id).slice(0, 5);
  return (
    <details className="relative">
      <summary aria-label={t("trips.switchTitle")} className="tap eyebrow inline-flex min-h-[32px] cursor-pointer list-none items-center gap-1 rounded-full [&::-webkit-details-marker]:hidden">
        <span>{trip.emoji} {trip.name}{extra}</span><span aria-hidden className="text-[0.75rem]">▾</span>
      </summary>
      <div className="absolute left-0 z-30 mt-2 w-72 max-w-[85vw] overflow-hidden rounded-2xl border-2 border-line bg-surface shadow-lift">
        <div className="px-4 pb-1 pt-3 text-[0.8125rem] font-bold text-ink-3">{t("trips.switchTitle")}</div>
        <div className="flex items-center gap-3 px-4 py-3 font-bold" aria-current="true"><span className="text-[1.25rem]">{trip.emoji}</span><span className="min-w-0 flex-1 truncate">{trip.name}</span><span className="text-teal" aria-label={t("trips.current")}>✓</span></div>
        {others.map(({ trip: o }) => <Link key={o.id} href={`/t/${o.id}`} className="flex items-center gap-3 border-t-2 border-line-2 px-4 py-3 font-bold"><span className="text-[1.25rem]">{o.emoji}</span><span className="min-w-0 flex-1 truncate">{o.name}</span></Link>)}
        <Link href="/trips" className="flex items-center gap-3 border-t-2 border-line px-4 py-3 font-bold text-teal-text">📚 {t("trips.all")}</Link>
        <Link href="/new" className="flex items-center gap-3 border-t-2 border-line-2 px-4 py-3 font-bold text-teal-text">＋ {t("trips.newTrip")}</Link>
      </div>
    </details>
  );
}
