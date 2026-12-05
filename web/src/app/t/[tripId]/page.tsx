import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTrip } from "@/lib/trip/load";
import { getT } from "@/lib/i18n/server";
import { currentUser } from "@/lib/supabase/server";
import { budgetBase, dateRange, dayCount, dayL, dayLabel, decQuestion, decTitle, fmtTime, forecastBase, healthChecks, inCurrency, itemsOnDay, itemTitle, leadingOption, myBalanceText, nowSlots, optionLabel, photoOf, place, placeName, plan, spentBase, votersOf } from "@/lib/trip/derive";
import { navUrl } from "@/lib/nav";
import { Avatars, Bar, Eyebrow, Pill } from "@/components/ui";
import { demoNow } from "@/lib/trip/clock";
import { SNAP_INPUT } from "@/components/AiAdd";
import { TripSwitcher } from "@/components/TripSwitcher";

export default async function TripHome({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const [b, { t, locale }, user] = await Promise.all([loadTrip(tripId), getT(), currentUser()]);
  if (!b) notFound();
  const now = demoNow(b.trip); const { day, next, current, items } = nowSlots(b, now);
  const base = `/t/${tripId}`; const rc = b.everyone.find(m => m.user_id === user?.id)?.profile.reporting_currency || b.trip.home_currency;
  const spent = spentBase(b), bud = budgetBase(b), fc = forecastBase(b, day);
  const open = b.decisions.filter(d => d.status !== "confirmed"); const checks = healthChecks(b, day, t, locale);
  const total = dayCount(b.trip); const dayInfo = dayL(b.days.find(d => d.day === day), locale);
  const before = day < 1, after = day > total;
  const canEdit = ["owner", "admin", "traveller"].includes(b.everyone.find(m => m.user_id === user?.id)?.role || "");
  // Today card: one state for each moment of the trip, each with one main button.
  const balance = myBalanceText(b, user?.id, rc, t); const owing = plan(b).length > 0;
  const day1 = itemsOnDay(b, 1); const tomorrowFirst = !before && !after && day < total ? itemsOnDay(b, day + 1)[0] || null : null;
  const daysToGo = before ? Math.ceil((new Date(b.trip.start_date + "T00:00:00").getTime() - now.getTime()) / 86400000) : 0;
  const photoCount = Object.values(b.itemPhotos || {}).reduce((a, v) => a + v.length, 0) + (b.tripPhotos || []).length;
  const mainBtn = "btn btn-sun mt-4 flex w-full min-h-12 items-center justify-center gap-2 text-[1.0625rem]";
  const stop = (n: NonNullable<typeof next>) => { const ph = photoOf(b, n); const pl = place(b, n.place_id); return (
    <Link href={`${base}/plan/${n.id}`} className="mt-2 flex items-center gap-3.5">
      {ph ? <img src={ph} alt="" className="h-16 w-16 rounded-2xl object-cover ring-2 ring-white/40" /> : <span className="text-[2.5rem]">{n.emoji}</span>}
      <div className="min-w-0 flex-1"><div className="font-display text-[1.25rem] font-bold leading-tight">{itemTitle(n, locale)}</div><div className="text-[0.875rem] text-white/90">{fmtTime(n.start_time, locale)}{pl ? ` · ${placeName(pl, locale)}` : ""}</div>{n.travel_min ? <div className="mt-1 text-[0.75rem] text-white/80">🚗 {t("home.minAway", { n: n.travel_min })}</div> : null}</div>
      <span className="text-white/70">›</span>
    </Link>); };
  const navBtn = (n: NonNullable<typeof next>) => { const pl = place(b, n.place_id); const url = pl ? navUrl({ lat: pl.lat, lng: pl.lng, address: pl.address, name: placeName(pl, locale) || pl.name, near: b.trip.destination }) : null;
    return url ? <a href={url} target="_blank" rel="noopener noreferrer" aria-label={t("home.navAria", { place: placeName(pl, locale) || itemTitle(n, locale) })} className={mainBtn}>🧭 {t("home.navNext")}</a>
      : canEdit ? <Link href={`${base}/plan/${n.id}`} className="mt-3 inline-block text-[0.875rem] font-bold text-white underline underline-offset-4">📍 {t("home.addPlace")}</Link> : null; };
  const eyebrow = (l: string, r?: string) => <div className="flex items-center justify-between gap-2"><span className="eyebrow text-white/85">{l}</span>{r && <span className="text-[0.75rem] text-white/85">{r}</span>}</div>;
  const hero = (
    <div className="card-hero">
      {before ? <>
        {eyebrow(daysToGo <= 1 ? t("home.startsTomorrow") : t("home.daysToGo", { n: daysToGo }), t("ui.dayN", { n: 1 }))}
        {day1[0] ? stop(day1[0]) : <p className="mt-2 text-white/90">{b.trip.name}</p>}
        <Link href={`${base}/plan`} className={mainBtn}>📋 {t("home.seePlan")}</Link>
      </> : after ? <>
        {eyebrow(t("home.tripDone"))}
        <div className="mt-2 font-display text-[1.375rem] font-bold leading-tight">{t("home.tripStats", { days: total, photos: photoCount })}</div>
        <div className="text-[0.875rem] text-white/90">{b.trip.emoji} {b.trip.name}</div>
        <div className="flex gap-2"><Link href={`${base}/memories`} className={`${mainBtn} flex-1`}>📸 {t("home.seeMemories")}</Link>{owing && <Link href={`${base}/money?tab=balances`} className="btn mt-4 flex min-h-12 items-center bg-white/15 text-white">💰 {t("home.settleUp")}</Link>}</div>
      </> : next ? <>
        <p className="mb-2 rounded-xl bg-white/12 px-3 py-1.5 text-[0.875rem] text-white">{current ? `${t("today.now")} · ${itemTitle(current, locale)}` : t("home.freeNow")}</p>
        {eyebrow(`${t("home.next")} · ${fmtTime(next.start_time, locale)}`, dayLabel(b.trip, day, locale))}
        {stop(next)}
        {navBtn(next)}
      </> : <>
        {current && <p className="mb-2 rounded-xl bg-white/12 px-3 py-1.5 text-[0.875rem] text-white">{t("today.now")} · {itemTitle(current, locale)}</p>}
        {eyebrow(dayLabel(b.trip, day, locale))}
        <div className="mt-2 font-display text-[1.375rem] font-bold leading-tight">{current ? t("home.nothingElse") : t("home.doneToday")}</div>
        {tomorrowFirst && <div className="text-[0.875rem] text-white/90">{t("home.tomorrow", { time: fmtTime(tomorrowFirst.start_time, locale), title: itemTitle(tomorrowFirst, locale) })}</div>}
        <Link href={`${base}/memories`} className={mainBtn}>📸 {t("home.seePhotos")}</Link>
      </>}
    </div>
  );
  return (
    <div>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <TripSwitcher trip={b.trip} extra={` · ${b.members.length} ${t("common.travellers")}`} />
          <h1 className="text-[1.75rem] leading-tight">{b.trip.destination.split(",")[0]}</h1>
          <p className="text-[0.9063rem] text-ink-2"><Link href={`${base}/settings/trip`} className="tap underline decoration-dotted underline-offset-4">{dateRange(b.trip, locale)}</Link>{!before && !after ? ` · ${t("common.day")} ${day} ${t("common.of")} ${total}${dayInfo?.theme ? ` · ${dayInfo.theme}` : ""}` : before ? ` · ${t("ui.startsIn", { n: Math.ceil((new Date(b.trip.start_date + "T00:00:00").getTime() - now.getTime()) / 86400000) })}` : ` · ${t("ui.completed")}`}</p>
        </div>
        <Link href={`${base}/travellers`} className="tap inline-block"><Avatars people={b.members.map(m => m.profile)} /></Link>
      </div>
      {!before && !after && canEdit && <label htmlFor={SNAP_INPUT} className="btn btn-teal mb-4 flex w-full cursor-pointer items-center justify-center gap-2 py-4 text-[1.0625rem]">📷 {t("ai.snapBig")}</label>}

      <div className="md:grid md:grid-cols-[1.15fr_.85fr] md:gap-6">
        <div>
          {hero}

          {!after && <section className="mt-5">
            <Eyebrow action={{ href: `${base}/today`, label: t("home.fullDay") }}>{t("home.today")}</Eyebrow>
            <div className="card divide-y divide-line-2 p-0">
              {(before ? day1 : items).map(i => (
                <Link key={i.id} href={`${base}/plan/${i.id}`} className="flex items-center gap-3 px-4 py-3">
                  <span className="num w-[66px] shrink-0 text-[0.8125rem] font-bold text-ink-2">{fmtTime(i.start_time, locale)}</span><span>{i.emoji}</span>
                  <span className="min-w-0 flex-1 line-clamp-2 break-words font-semibold">{itemTitle(i, locale)}</span>
                  {i.booking === "booked" && <Pill tone="good">🎟 {t("status.booked")}</Pill>}{i.booking === "needed" && <Pill tone="bad">{t("status.notBooked")}</Pill>}
                </Link>
              ))}
              {!items.length && !before && <div className="px-4 py-3 text-ink-2">{t("home.nothingElse")}</div>}
            </div>
          </section>}

          <section className="mt-5">
            <Eyebrow action={{ href: `${base}/decisions`, label: t("home.allDecisions") }}>{t("home.decision")}</Eyebrow>
            {open.slice(0, 2).map(d => { const n = votersOf(b, d).size; const lead = leadingOption(b, d); const mine = b.votes.some(v => v.decision_id === d.id && v.user_id === user?.id); const leadName = lead ? optionLabel(b, lead, locale) : null; return (
              <Link key={d.id} href={`${base}/decisions/${d.id}`} className="card mb-3 block">
                <div className="flex items-start justify-between gap-2"><div><div className="text-[1rem] font-bold">{decTitle(d, locale)}</div><div className="text-[0.7813rem] text-ink-3">{decQuestion(d, locale)}</div></div><Pill tone="warn">{n >= b.members.length - 1 ? t("decisions.almost") : t("decisions.needsVotes")}</Pill></div>
                <div className="mt-3 flex items-center gap-2"><div className="flex-1"><Bar pct={n / b.members.length * 100} /></div><span className="num text-[0.7813rem] font-bold">{t("home.voted", { n, total: b.members.length })}</span></div>
                <div className="mt-3 flex items-center justify-between text-[0.7813rem]"><span>{leadName ? <>{t("home.leading")}: <b>{leadName}</b>{lead ? ` · ≈ ${inCurrency(b, lead.est_pp_minor, rc)}${t("decisions.perPerson")}` : ""}</> : ""}</span>{!mine && <Pill tone="sun">{t("home.needsVote")}</Pill>}</div>
              </Link>); })}
            {!open.length && <div className="card text-ink-2">{t("decisions.empty")}</div>}
          </section>
        </div>

        <div>
          <section className="mt-5 md:mt-0">
            <Eyebrow action={{ href: `${base}/money`, label: t("home.details") }}>{t("home.money")}</Eyebrow>
            <div className="card">
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <div><div className="text-[0.7813rem] text-ink-3">{t("home.budget")}</div><div className="num font-display text-[1.25rem] font-bold">{bud != null ? inCurrency(b, bud, rc) : "—"}</div></div>
                <div><div className="text-[0.7813rem] text-ink-3">{t("home.spent")}</div><div className="num font-display text-[1.25rem] font-bold">{inCurrency(b, spent, rc)}</div></div>
                <div><div className="text-[0.7813rem] text-ink-3">{t("home.remaining")}</div><div className="num font-display text-[1.25rem] font-bold text-good">{bud != null ? inCurrency(b, bud - spent, rc) : "—"}</div></div>
                <div><div className="text-[0.7813rem] text-ink-3">{t("home.forecast")}</div><div className={`num font-display text-[1.25rem] font-bold ${bud != null && fc > bud ? "text-warn" : ""}`}>{inCurrency(b, fc, rc)}</div></div>
              </div>
              {bud != null && <div className="mt-3"><Bar pct={spent / bud * 100} ghost={(fc - spent) / bud * 100} /></div>}
              {balance && <Link href={`${base}/money?tab=balances`} className="mt-3 flex items-center gap-2 rounded-xl bg-surface-2 p-3 text-[0.9063rem] font-bold">💵<span className="min-w-0 flex-1">{balance}</span><span className="text-ink-3">›</span></Link>}
              {bud != null && (fc > bud ? <div className="mt-3 flex gap-2 rounded-xl bg-warn-soft p-3 text-[0.875rem]">⚠️<span>{t("home.over", { amount: inCurrency(b, fc - bud, rc) })}</span></div> : <div className="mt-3 flex gap-2 rounded-xl bg-good-soft p-3 text-[0.875rem]">✅<span>{t("home.under")}</span></div>)}
            </div>
          </section>
          <section className="mt-5">
            <Eyebrow action={{ href: `${base}/health`, label: t("common.open") }}>{t("home.health")}</Eyebrow>
            <div className="card divide-y divide-line-2 p-0">
              {checks.slice(0, 5).map((c, k) => <Link key={k} href={c.link} className="flex items-center gap-3 px-4 py-3"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `var(--${c.tone})` }} /><span className="min-w-0 flex-1 line-clamp-2 break-words text-[0.9063rem] font-semibold">{c.text}</span><span className="text-ink-3">›</span></Link>)}
            </div>
          </section>
          {b.notes.some(n => n.pinned) && <section className="mt-5"><div className="flex items-center justify-between"><Eyebrow>📌 {t("notes.pinned")}</Eyebrow><Link href={`${base}/notes`} className="tap text-[0.8125rem] font-extrabold text-teal-text">{t("notes.all", { n: b.notes.length })} ›</Link></div><div className="card divide-y divide-line-2 p-0">{b.notes.filter(n => n.pinned).map(n => <div key={n.id} className="whitespace-pre-wrap px-4 py-3 text-[0.9063rem]">📝 {n.text}</div>)}</div></section>}
        </div>
      </div>
    </div>
  );
}
