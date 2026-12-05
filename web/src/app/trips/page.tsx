import Link from "next/link";
import { myTrips } from "@/lib/trip/load";
import { getT } from "@/lib/i18n/server";
import { currentDay, dateRange, dayCount } from "@/lib/trip/derive";
import { LangSwitch } from "@/components/LangSwitch";
import { Logo } from "@/components/Logo";
import { UserMenu } from "@/components/UserMenu";
import { InstallTip } from "@/components/InstallTip";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import type { Profile } from "@/lib/supabase/types";
import { demoNow } from "@/lib/trip/clock";
import { daysUntil, groupTrips } from "@/lib/trip/sections";
import { TripSections, type TripSection } from "@/components/TripSections";

export default async function Trips({ searchParams }: { searchParams: Promise<{ deleted?: string; left?: string }> }) {
  const sp = await searchParams;
  const [trips, { t, locale }, user, sb] = await Promise.all([myTrips(), getT(), currentUser(), supabaseServer()]);
  const { data: profile } = (user ? await sb.from("profiles").select("name, initials, color").eq("id", user.id).maybeSingle() : { data: null }) as { data: Pick<Profile, "name" | "initials" | "color"> | null };
  const g = groupTrips(trips.map(r => ({ ...r, now: demoNow(r.trip) })));
  // "in 15 days" / "in 3 months": the countdown on Coming up cards and under the title.
  const when = (r: (typeof g.upcoming)[number]) => { const n = daysUntil(r.trip, r.now); return n == null ? null : n <= 1 ? t("trips.tomorrow") : n < 60 ? t("trips.inDays", { n }) : t("trips.inMonths", { n: Math.round(n / 30) }); };
  return (
    <div className="mx-auto w-full max-w-[640px] px-5 pt-8">
      <div className="mb-4 flex items-center justify-between"><Logo size={40} href={null} /><div className="flex items-center gap-2"><LangSwitch />{profile && <UserMenu profile={profile} next="/trips" />}</div></div>
      {!trips.length ? (
        // A brand-new traveller: three clear ways to start, no tutorial.
        <div className="flex flex-col gap-3">
          <h1 className="text-[1.75rem]">{t("welcomeNew.title", { name: profile?.name || "" }).trim()}</h1><p className="-mt-2 text-ink-2">{t("welcomeNew.sub")}</p>
          <Link href="/new/ai" className="card flex items-center gap-3 border-2 border-teal p-4"><span className="text-[2rem]">✨</span><span className="flex-1"><b className="block text-[1.0625rem]">{t("ai.planTitle")}</b><span className="text-[0.875rem] text-ink-2">{t("ai.planCta")}</span></span><span className="text-teal">›</span></Link>
          <Link href="/new" className="card flex items-center gap-3 p-4"><span className="text-[2rem]">🧳</span><span className="flex-1"><b className="block text-[1.0625rem]">{t("welcomeNew.create")}</b><span className="text-[0.875rem] text-ink-2">{t("welcomeNew.createSub")}</span></span><span className="text-ink-3">›</span></Link>
          <Link href="/join" className="card flex items-center gap-3 p-4"><span className="text-[2rem]">🎟️</span><span className="flex-1"><b className="block text-[1.0625rem]">{t("welcomeNew.join")}</b><span className="text-[0.875rem] text-ink-2">{t("welcomeNew.joinSub")}</span></span><span className="text-ink-3">›</span></Link>
          <InstallTip />
        </div>
      ) : <>
            {(() => {
        const next = g.upcoming[0] ? when(g.upcoming[0]) : null;
        return <div className="mb-4"><h1 className="text-[1.75rem]">{t("trips.title")}</h1><p className="text-ink-2">{trips.length === 1 ? t("trips.countOne") : t("trips.count", { n: trips.length })}{next ? ` · ${t("trips.next", { when: next })}` : ""}</p></div>;
      })()}
      {sp.deleted && <p role="status" className="mb-3 rounded-2xl bg-good-soft p-3 font-bold">✅ {t("trips.deleted", { name: sp.deleted })}</p>}
      {sp.left && <p role="status" className="mb-3 rounded-2xl bg-good-soft p-3 font-bold">👋 {t("trips.left", { name: sp.left })}</p>}
      {(() => {
        const card = ({ trip, role, photo }: (typeof trips)[number], big = false, extra: React.ReactNode = null) => (
          <div key={trip.id} className={`card relative flex items-center gap-3 ${big ? "border-2 border-good" : ""}`}>
            <Link href={`/t/${trip.id}`} className="flex min-w-0 flex-1 items-center gap-3 transition active:scale-[.985]">
              {photo || trip.cover_url ? <img src={(photo || trip.cover_url) as string} alt="" className={`${big ? "h-20 w-20" : "h-16 w-16"} shrink-0 rounded-2xl object-cover`} /> : <span className={`flex ${big ? "h-20 w-20" : "h-16 w-16"} shrink-0 items-center justify-center rounded-2xl bg-teal-soft text-[1.875rem]`}>{trip.emoji}</span>}
              <div className="min-w-0 flex-1"><div className="font-display text-[1.0625rem] font-bold">{trip.name}</div><div className="text-[0.8125rem] text-ink-2">{trip.destination} · {dateRange(trip, locale)}</div><div className="mt-1 flex flex-wrap gap-1.5">{extra}<span className="pill pill-teal">{t(`ui.roles.${role}`)}</span></div></div>
            </Link>
            <details className="relative self-start">
              <summary aria-label={t("trips.menu", { name: trip.name })} className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-full text-[1.25rem] font-black text-ink-2 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">⋯</summary>
              <div className="absolute right-0 z-30 mt-1 w-52 overflow-hidden rounded-2xl border-2 border-line bg-surface shadow-lift">
                <Link href={`/t/${trip.id}`} className="flex items-center gap-3 px-4 py-3 font-bold">▶️ {t("trips.open")}</Link>
                <Link href={`/t/${trip.id}/invite`} className="flex items-center gap-3 border-t-2 border-line-2 px-4 py-3 font-bold">✉️ {t("trips.invite")}</Link>
                {role === "owner" ? <>
                  <Link href={`/t/${trip.id}/manage/handover`} className="flex items-center gap-3 border-t-2 border-line-2 px-4 py-3 font-bold">👑 {t("trips.handover")}</Link>
                  <Link href={`/t/${trip.id}/manage/delete`} className="flex items-center gap-3 border-t-2 border-line-2 px-4 py-3 font-bold text-bad">🗑 {t("trips.delete")}</Link>
                </> : <Link href={`/t/${trip.id}/manage/leave`} className="flex items-center gap-3 border-t-2 border-line-2 px-4 py-3 font-bold text-bad">🚪 {t("trips.leave")}</Link>}
              </div>
            </details>
          </div>
        );
        // Each trip appears once. Empty sections are skipped by TripSections; Finished is the only one that folds.
        const item = (r: (typeof trips)[number], node: React.ReactNode) => ({ id: r.trip.id, search: `${r.trip.name} ${r.trip.destination || ""}`, node });
        const sections: TripSection[] = [
          { key: "now", icon: "🟢", label: t("trips.now"), live: true, items: g.now.map(r => item(r, card(r, true, <span className="pill pill-good">{t("trips.dayOf", { d: Math.min(currentDay(r.trip, r.now), dayCount(r.trip)), n: dayCount(r.trip) })}</span>))) },
          { key: "upcoming", icon: "🧳", label: t("trips.upcoming"), items: g.upcoming.map(r => { const w = when(r); return item(r, card(r, false, w ? <span className="pill pill-warn">{w}</span> : null)); }) },
          { key: "done", icon: "✅", label: t("trips.done"), fold: true, items: g.done.map(r => item(r, card(r))) },
        ];
        const text = { showMore: t("trips.showMore", { n: "{n}" }), find: t("trips.find"), results: t("trips.results"), noMatch: t("trips.noMatch") };
        return <>
          {!g.now.length && !g.upcoming.length && <p className="mb-4 rounded-2xl bg-surface-2 p-3 text-ink-2">{t("trips.nothingNext")}</p>}
          <TripSections sections={sections} text={text} total={trips.length} />
        </>;
      })()}
      <div className="mt-5 flex gap-3"><Link href="/new" className="btn btn-sun flex-1">{t("welcome.create")}</Link><Link href="/join" className="btn btn-outline flex-1">{t("welcome.join")}</Link></div>
      <div className="mt-5"><InstallTip /></div>
      </>}
    </div>
  );
}
