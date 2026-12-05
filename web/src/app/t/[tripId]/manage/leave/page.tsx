import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTrip } from "@/lib/trip/load";
import { getT } from "@/lib/i18n/server";
import { currentUser } from "@/lib/supabase/server";
import { myBalanceText, plan } from "@/lib/trip/derive";
import { leaveTrip } from "../actions";

const ERR: Record<string, string> = { balance: "tripLeave.errBalance", owner: "tripLeave.errOwner", fail: "tripLeave.errFail" };

export default async function LeaveTrip({ params, searchParams }: { params: Promise<{ tripId: string }>; searchParams: Promise<{ err?: string }> }) {
  const { tripId } = await params; const sp = await searchParams;
  const [b, { t }, user] = await Promise.all([loadTrip(tripId), getT(), currentUser()]); if (!b) notFound();
  const me = b.members.find(m => m.user_id === user?.id);
  const rc = me?.profile.reporting_currency || b.trip.home_currency;
  const owing = !!user && plan(b).some(p => p.fromUserId === user.id || p.toUserId === user.id);
  return (
    <div className="mx-auto max-w-[560px]">
      <Link href="/trips" className="tap mb-3 inline-block font-bold text-teal-text">‹ {t("trips.title")}</Link>
      <h1 className="text-[1.75rem] leading-tight">🚪 {t("tripLeave.title", { name: b.trip.name })}</h1>
      {me?.role === "owner" ? <>
        <p role="alert" className="mt-4 rounded-2xl bg-warn-soft p-3 font-bold">{t("tripLeave.owner")}</p>
        <Link href={`/t/${tripId}/manage/handover`} className="btn btn-sun mt-4 w-full">👑 {t("trips.handover")}</Link>
      </> : <>
        <p className="mt-1 text-ink-2">{t("tripLeave.sub")}</p>
        {owing && <div className="card mt-4 border-2 border-warn">
          <p className="font-bold">{t("tripLeave.owes", { text: myBalanceText(b, user?.id, rc, t) || "" })}</p>
          <Link href={`/t/${tripId}/money/settle`} className="btn btn-sun mt-3 w-full">{t("tripLeave.settle")}</Link>
        </div>}
        {sp.err && ERR[sp.err] && <p role="alert" className="mt-4 font-bold text-bad">{t(ERR[sp.err])}</p>}
        <form action={leaveTrip} className="mt-4">
          <input type="hidden" name="tripId" value={tripId} />
          <button disabled={owing} className="btn w-full bg-bad text-white disabled:opacity-40">{t("tripLeave.btn")}</button>
        </form>
      </>}
    </div>
  );
}
