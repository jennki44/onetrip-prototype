import Link from "next/link";
import { notFound } from "next/navigation";
import { loadTrip } from "@/lib/trip/load";
import { getT } from "@/lib/i18n/server";
import { currentUser } from "@/lib/supabase/server";
import { allPhotos } from "@/lib/trip/derive";
import { PhotoZip } from "@/components/PhotoZip";
import { deleteTrip } from "../actions";

const ERR: Record<string, string> = { name: "tripDel.errName", owner: "tripDel.errOwner", files: "tripDel.errFiles", fail: "tripDel.errFail" };

export default async function DeleteTrip({ params, searchParams }: { params: Promise<{ tripId: string }>; searchParams: Promise<{ err?: string }> }) {
  const { tripId } = await params; const sp = await searchParams;
  const [b, { t }, user] = await Promise.all([loadTrip(tripId), getT(), currentUser()]); if (!b) notFound();
  const owner = b.members.find(m => m.user_id === user?.id)?.role === "owner";
  const photos = allPhotos(b);
  return (
    <div className="mx-auto max-w-[560px]">
      <Link href="/trips" className="tap mb-3 inline-block font-bold text-teal-text">‹ {t("trips.title")}</Link>
      <h1 className="text-[1.75rem] leading-tight">🗑 {t("tripDel.title", { name: b.trip.name })}</h1>
      <p className="mt-1 text-ink-2">{t("tripDel.sub")}</p>
      {!owner ? <p role="alert" className="mt-4 rounded-2xl bg-bad-soft p-3 font-bold text-bad">{t("tripDel.errOwner")}</p> : <>
        <div className="card mt-4">
          <div className="eyebrow mb-2">{t("tripDel.loses")}</div>
          <ul className="flex flex-col gap-1.5 font-bold"><li>📋 {t("tripDel.lose1")}</li><li>💰 {t("tripDel.lose2")}</li><li>📁 {t("tripDel.lose3")}</li></ul>
        </div>
        <div className={`card mt-3 ${photos.length ? "border-2 border-warn" : ""}`}>
          <p className={`font-bold ${photos.length ? "mb-3" : ""}`}>{photos.length ? `📸 ${t("tripDel.photos", { n: photos.length })}` : t("tripDel.noPhotos")}</p>
          <PhotoZip photos={photos.map(p => ({ url: p.url, name: p.name }))} fileName={b.trip.name} labels={{ downloadAll: t("tripDel.download"), zipping: t("photoSave.zipping"), failed: t("photoSave.failed") }} />
        </div>
        <form action={deleteTrip} className="card mt-3 flex flex-col gap-3">
          <input type="hidden" name="tripId" value={tripId} />
          <label className="font-bold" htmlFor="del-name">{t("tripDel.type", { name: b.trip.name })}</label>
          <input id="del-name" name="name" required autoComplete="off" className="input" placeholder={b.trip.name} />
          {sp.err && ERR[sp.err] && <p role="alert" className="font-bold text-bad">{t(ERR[sp.err])}</p>}
          <button className="btn w-full bg-bad text-white">{t("tripDel.btn")}</button>
        </form>
      </>}
    </div>
  );
}
