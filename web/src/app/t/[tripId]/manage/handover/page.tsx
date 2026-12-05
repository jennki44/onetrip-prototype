import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTrip } from "@/lib/trip/load";
import { getT } from "@/lib/i18n/server";
import { currentUser } from "@/lib/supabase/server";
import { Avatar } from "@/components/ui";
import { ConfirmButton } from "@/components/ConfirmButton";
import { handOver } from "../actions";

const ERR: Record<string, string> = { gone: "handover.errGone", owner: "tripDel.errOwner", fail: "handover.errFail" };

export default async function HandOver({ params, searchParams }: { params: Promise<{ tripId: string }>; searchParams: Promise<{ err?: string; done?: string }> }) {
  const { tripId } = await params; const sp = await searchParams;
  const [b, { t }, user] = await Promise.all([loadTrip(tripId), getT(), currentUser()]); if (!b) notFound();
  const me = b.members.find(m => m.user_id === user?.id);
  const newOwner = sp.done ? b.everyone.find(m => m.user_id === sp.done) : undefined;
  const others = b.members.filter(m => m.user_id !== user?.id);
  return (
    <div className="mx-auto max-w-[560px]">
      <Link href="/trips" className="tap mb-3 inline-block font-bold text-teal-text">‹ {t("trips.title")}</Link>
      <h1 className="text-[1.75rem] leading-tight">👑 {t("handover.title", { name: b.trip.name })}</h1>
      {newOwner ? <>
        <p role="status" className="mt-4 rounded-2xl bg-good-soft p-3 font-bold">✅ {t("handover.done", { name: newOwner.profile.name })}</p>
        <div className="mt-4 flex gap-3"><Link href={`/t/${tripId}`} className="btn btn-outline flex-1">{t("trips.open")}</Link><Link href={`/t/${tripId}/manage/leave`} className="btn flex-1 text-bad">🚪 {t("trips.leave")}</Link></div>
      </> : me?.role !== "owner" ? <p role="alert" className="mt-4 rounded-2xl bg-bad-soft p-3 font-bold text-bad">{t("tripDel.errOwner")}</p> : <>
        <p className="mt-1 text-ink-2">{t("handover.sub")}</p>
        {sp.err && ERR[sp.err] && <p role="alert" className="mt-4 font-bold text-bad">{t(ERR[sp.err])}</p>}
        {!others.length ? <>
          <p className="mt-4 rounded-2xl bg-surface-2 p-3 font-bold">{t("handover.none")}</p>
          <Link href={`/t/${tripId}/invite`} className="btn btn-sun mt-3 w-full">✉️ {t("trips.invite")}</Link>
        </> : <div className="card mt-4 divide-y divide-line-2 p-0">{others.map(m => (
          <form key={m.user_id} action={handOver} className="flex items-center gap-3 px-4 py-3">
            <input type="hidden" name="tripId" value={tripId} /><input type="hidden" name="to" value={m.user_id} />
            <Avatar p={m.profile} size="lg" /><div className="min-w-0 flex-1"><div className="font-bold">{m.profile.name}</div><div className="text-[0.8125rem] text-ink-2">{t(`ui.roles.${m.role}`)}</div></div>
            <ConfirmButton message={t("handover.confirm", { name: m.profile.name })} className="btn btn-sm btn-sun">{t("handover.btn")}</ConfirmButton>
          </form>
        ))}</div>}
      </>}
    </div>
  );
}
