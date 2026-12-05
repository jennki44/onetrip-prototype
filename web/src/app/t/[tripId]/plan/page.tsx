import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTrip } from "@/lib/trip/load";
import { getT } from "@/lib/i18n/server";
import { demoNow } from "@/lib/trip/clock";
import { currentUser } from "@/lib/supabase/server";
import { dayCount, dayDate, dayL, dayLabel, fmtTime, inCurrency, itemNote, itemTitle, itemsOnDay, minutes, nowSlots, photoOf, place, placeName, resolvePhoto } from "@/lib/trip/derive";
import { Avatars, PageHead, Pill } from "@/components/ui";
import { SNAP_INPUT } from "@/components/AiAdd";
import { AiQuickButton } from "@/components/AiQuickButton";
import { ReorderDay } from "@/components/ReorderDay";

export default async function Plan({ params, searchParams }: { params: Promise<{ tripId: string }>; searchParams: Promise<{ day?: string; view?: string; removed?: string; sort?: string }> }) {
  const { tripId } = await params; const sp = await searchParams;
  const [b, { t, locale }, user] = await Promise.all([loadTrip(tripId), getT(), currentUser()]);
  if (!b) notFound();
  const total = dayCount(b.trip); const now = demoNow(b.trip); const todayDay = nowSlots(b, now).day;
  const day = Math.min(total, Math.max(1, Number(sp.day) || (todayDay >= 1 && todayDay <= total ? todayDay : 1)));
  const view = sp.view === "calendar" ? "calendar" : "timeline"; const base = `/t/${tripId}`;
  const myRole = b.everyone.find(m => m.user_id === user?.id)?.role || ""; const canManage = ["owner", "admin"].includes(myRole); const canEdit = ["owner", "admin", "traveller"].includes(myRole);
  const rc = b.everyone.find(m => m.user_id === user?.id)?.profile.reporting_currency || b.trip.home_currency;
  const items = itemsOnDay(b, day); const info = dayL(b.days.find(d => d.day === day), locale); const banner = resolvePhoto(b, info?.banner_url);
  const conflicts = new Set<string>(); for (let k = 1; k < items.length; k++) { const p = items[k - 1], c = items[k]; if (c.travel_min && minutes(p.end_time || p.start_time) + c.travel_min > minutes(c.start_time) + 5) conflicts.add(c.id); }
  const nm = now.getHours() * 60 + now.getMinutes();
  const statusTone = (s: string) => (s === "confirmed" ? "good" : s === "voting" ? "warn" : s === "cancelled" ? "bad" : s === "proposed" ? "teal" : undefined);
  return (
    <div>
      <PageHead title={t("plan.title")} sub={t("plan.sub")} right={<div className="flex flex-col items-end gap-2">{canManage && <Link href={`${base}/settings/trip`} className="btn btn-sm">✏️ {t("tripEdit.edit")}</Link>}<div className="flex rounded-xl bg-surface-2 p-1 text-[0.8438rem] font-extrabold"><Link href={`${base}/plan?day=${day}`} className={`tap rounded-lg px-3 py-1.5 ${view === "timeline" ? "bg-surface shadow-card" : "text-ink-3"}`}>{t("plan.timeline")}</Link><Link href={`${base}/plan?view=calendar`} className={`tap rounded-lg px-3 py-1.5 ${view === "calendar" ? "bg-surface shadow-card" : "text-ink-3"}`}>{t("plan.calendar")}</Link></div></div>} />
      {canEdit && view === "timeline" && day === todayDay && <label htmlFor={SNAP_INPUT} className="btn btn-teal mb-3 flex w-full cursor-pointer items-center justify-center gap-2 py-4 text-[1.0625rem]">📷 {t("ai.snapBig")}</label>}
      {sp.removed && <p className="mb-3 rounded-2xl bg-good-soft p-3 font-bold">✅ {t("item.deleted")}</p>}
      {view === "calendar" ? (
        <div className="grid grid-cols-3 gap-2.5">
          {Array.from({ length: total }, (_, i) => i + 1).map(d => { const it = itemsOnDay(b, d); const di = dayL(b.days.find(x => x.day === d), locale); return (
            <Link key={d} href={`${base}/plan?day=${d}`} className={`card min-h-[120px] p-3 ${d === todayDay ? "outline outline-2 outline-coral" : ""}`}>
              <div className="font-display text-[0.9375rem] font-bold">{t("ui.dayN", { n: d })}</div><div className="mb-2 text-[0.7188rem] text-ink-3">{dayLabel(b.trip, d, locale)}{di?.theme ? ` · ${di.theme}` : ""}</div>
              {it.slice(0, 4).map(x => <div key={x.id} className="truncate text-[0.75rem] text-ink-2">{x.emoji} {itemTitle(x, locale)}</div>)}{it.length > 4 && <div className="text-[0.75rem] text-ink-3">+{it.length - 4}</div>}
              {it.some(x => x.booking === "needed") && <div className="mt-2"><Pill tone="bad">{t("status.notBooked")}</Pill></div>}
            </Link>); })}
        </div>
      ) : (
        <div className="md:grid md:grid-cols-[1.15fr_.85fr] md:gap-6">
          <div>
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
              {Array.from({ length: total }, (_, i) => i + 1).map(d => { const dd = dayDate(b.trip, d); return <Link key={d} href={`${base}/plan?day=${d}`} className={`w-[54px] shrink-0 rounded-2xl border-2 px-1 py-2 text-center ${d === day ? "border-ink bg-ink text-ground" : d === todayDay ? "border-coral bg-surface" : "border-line bg-surface"}`}><div className="text-[0.6875rem] font-extrabold uppercase opacity-70">{dd.toLocaleDateString(locale.startsWith("zh") ? "zh-Hant-HK" : "en-AU", { weekday: "short" })}</div><div className="font-display text-[1.1875rem] font-bold">{dd.getDate()}</div><div className="text-[0.6563rem] opacity-70">{itemsOnDay(b, d).length}</div></Link>; })}
            </div>
            {info && banner && <div className="relative mt-3 overflow-hidden rounded-[28px]"><img src={banner} alt="" className="h-[170px] w-full object-cover" />{canEdit && <Link href={`${base}/plan/day?day=${day}`} aria-label={t("dayEdit.edit")} className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-[rgba(255,255,255,.9)] text-[1.1rem] shadow-card">✏️</Link>}<div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[rgba(10,16,20,.82)] to-transparent px-4 pb-3.5 pt-10 text-white"><div className="eyebrow text-white/85">{t("ui.dayN", { n: day })}{info.theme ? ` · ${info.theme}` : ""}</div><div className="font-display text-[1.125rem] font-bold">{dayLabel(b.trip, day, locale, true)}</div><div className="text-[0.7813rem] text-white/85">{info.stay ? `${t("plan.stay")} ${info.stay}` : ""}{info.drive ? ` · ${t("plan.driving")} ${info.drive}` : ""}</div></div></div>}
            {!banner && (canEdit ? <Link href={`${base}/plan/day?day=${day}`} className="mt-3 flex items-center gap-3 rounded-[22px] border-2 border-dashed border-teal bg-teal-soft/40 px-4 py-3.5 font-extrabold text-teal-text"><span className="text-[1.6rem]">🖼️</span><span className="flex-1"><span className="block">{t("dayEdit.add")}</span><span className="block text-[0.8125rem] font-semibold text-ink-2">{dayLabel(b.trip, day, locale, true)}{info?.theme ? ` · ${info.theme}` : ""}</span></span><span>›</span></Link> : <div className="mt-3 font-display text-[1.125rem] font-bold">{dayLabel(b.trip, day, locale, true)}{info?.theme ? ` · ${info.theme}` : ""}</div>)}
            {info?.rule && <div className="mt-3 flex gap-2 rounded-xl bg-warn-soft p-3 text-[0.875rem]">📌<span>{info.rule}</span></div>}
            <div className="my-3 flex items-center justify-between"><span className="text-[0.7813rem] text-ink-3">{t("plan.plans", { n: items.length })} · {inCurrency(b, items.reduce((a, i) => a + (i.cost_minor || 0), 0), rc)}{conflicts.size ? ` · ${conflicts.size} ⚠️` : ""}</span><div className="flex gap-2">{canEdit && items.length > 1 && (sp.sort === "1" ? <Link href={`${base}/plan?day=${day}`} className="btn btn-teal btn-sm">✓ {t("reorder.done")}</Link> : <Link href={`${base}/plan?day=${day}&sort=1`} className="btn btn-sm">↕️ {t("reorder.button")}</Link>)}{canEdit && sp.sort !== "1" && <AiQuickButton className="btn btn-sun btn-sm" label={t("plan.addActivity")} />}</div></div>
            {canEdit && sp.sort === "1" && items.length > 1 ? <ReorderDay key={items.map(i => i.id + i.start_time + (i.end_time || "")).join()} tripId={tripId} day={day} items={items.map(i => ({ id: i.id, title: itemTitle(i, locale), emoji: i.emoji, start: i.start_time.slice(0, 5), end: i.end_time ? i.end_time.slice(0, 5) : null }))} /> : items.length ? (
              <div className="relative pl-[62px] before:absolute before:bottom-2 before:left-[52px] before:top-2 before:w-0.5 before:bg-line">
                {items.map(i => { const done = day < todayDay || (day === todayDay && minutes(i.end_time || i.start_time) <= nm); const isNow = day === todayDay && minutes(i.start_time) <= nm && minutes(i.end_time || i.start_time) > nm; const pl = place(b, i.place_id); const ph = photoOf(b, i); return (
                  <div key={i.id} className={`relative mb-3 ${done ? "opacity-70" : ""}`}>
                    <div className="num absolute -left-[62px] top-3 w-11 text-right text-[0.7813rem] font-bold text-ink-2">{fmtTime(i.start_time, locale).replace(" ", "\n")}</div>
                    <div className={`absolute -left-[15px] top-4 h-3 w-3 rounded-full border-[3px] bg-surface ${isNow ? "border-coral shadow-[0_0_0_4px_var(--coral-soft)]" : done ? "border-ink-3" : "border-teal"}`} />
                    {i.travel_min ? <div className={`-mt-1 mb-2 ml-1 text-[0.75rem] ${conflicts.has(i.id) ? "font-bold text-bad" : "text-ink-3"}`}>{conflicts.has(i.id) ? "⚠️" : "↓"} {i.travel_min >= 60 ? t("plan.drive", { t: t("plan.hrs", { h: Math.floor(i.travel_min / 60), m: i.travel_min % 60 ? String(i.travel_min % 60) : "" }).trim() }) : t("plan.travel", { n: i.travel_min })}{conflicts.has(i.id) ? ` — ${t("plan.conflict")}` : ""}</div> : null}
                    <Link href={`${base}/plan/${i.id}`} className="card flex items-start gap-3 p-3.5">
                      {ph ? <img src={ph} alt="" className="thumb" /> : <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-[1.375rem]">{i.emoji}</span>}
                      <div className="min-w-0 flex-1"><div className="font-bold">{itemTitle(i, locale)}</div><div className="text-[0.8125rem] text-ink-2">{pl ? `${placeName(pl, locale)}${pl.area ? ` · ${pl.area}` : ""}` : i.address || ""}{i.end_time && i.end_time !== i.start_time ? ` · ${fmtTime(i.end_time, locale)}` : ""}</div>{itemNote(i, locale) && <div className="mt-0.5 line-clamp-2 text-[0.8125rem] text-ink-2">{itemNote(i, locale)}</div>}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5"><Pill tone={statusTone(i.status)}>{t(`status.${i.status}`)}</Pill>{i.booking === "booked" && <Pill tone="good">🎟 {t("status.booked")}</Pill>}{i.booking === "needed" && <Pill tone="bad">{t("status.notBooked")}</Pill>}{i.cost_minor ? <Pill>{inCurrency(b, i.cost_minor, rc)}</Pill> : null}<span className="ml-auto"><Avatars people={b.members.filter(m => i.participant_ids.includes(m.user_id)).map(m => m.profile)} max={4} /></span></div></div>
                    </Link>
                  </div>); })}
              </div>
            ) : <div className="py-10 text-center text-ink-2"><div className="text-[2.5rem]">🗓️</div><b className="text-ink">{t("plan.noPlans", { day: dayLabel(b.trip, day, locale) })}</b><p>{t("plan.noPlansSub")}</p>{canEdit && <AiQuickButton className="btn btn-sun mt-4 px-8 py-4 text-[1rem]" label={t("plan.addActivity")} />}</div>}
          </div>
          <div className="hidden md:block"><div className="sticky top-6 card"><div className="eyebrow mb-2">{dayLabel(b.trip, day, locale)}</div>{info?.caption && <p className="text-[0.875rem] text-ink-2">{info.caption}</p>}<div className="mt-3 grid grid-cols-2 gap-2">{items.filter(i => photoOf(b, i)).slice(0, 6).map(i => <img key={i.id} src={photoOf(b, i)!} alt="" className="h-24 w-full rounded-xl object-cover" />)}</div></div></div>
        </div>
      )}
    </div>
  );
}
