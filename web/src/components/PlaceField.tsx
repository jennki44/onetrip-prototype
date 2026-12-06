"use client";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/provider";
import { findPlaces, placeHere, type PlaceHit } from "@/app/t/[tripId]/plan/place-actions";
import { locate } from "./AiAdd";
import type { Pin, PlaceSrc, PlaceValue } from "@/lib/trip/place-choice";

/** A trip place as the 地點 row needs it. `uses` = other activities at this place (changing its address moves them too). */
export type TripPlaceOpt = { id: string; emoji: string; name: string; alt: string; address: string | null; uses: number };

const hasAddress = (v: PlaceValue, places: TripPlaceOpt[]) =>
  v.kind === "trip" ? !!(v.attach?.address || places.find(p => p.id === v.id)?.address) : v.kind === "new" ? !!v.pin?.address : v.kind === "item";
/** A map result that is a street address ("12 Eastwood Avenue") sets the address; a named spot ("Bondi Beach") becomes the place. */
const isStreetAddress = (h: PlaceHit) => /^\d/.test(h.name) || (!!h.address && h.address.toLowerCase().startsWith(h.name.toLowerCase()));

/*
  One 地點 row for the Add/Edit form and the ✨ quick add card.
  Tap → 喺邊度？ sheet: one search box finds this trip's places as you type, then the map (after a pause),
  plus 📍 我而家喺度 (before typing only), 用「…」做地址, 就叫「…」 and 唔設地點.
  With `name`, the choice is posted as JSON in a hidden field; with `onChange`, the parent keeps it.
*/
export function PlaceField({ tripId, places, initial, name, onChange, activityName }: { tripId: string; places: TripPlaceOpt[]; initial: PlaceValue; name?: string; onChange?: (v: PlaceValue) => void; activityName?: string }) {
  const { t } = useT();
  const [value, setValue] = useState<PlaceValue>(initial);
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  // "✏️ 改地址" on the activity page links to the edit form with #address: open the sheet straight away.
  useEffect(() => { if (name && window.location.hash === "#address") queueMicrotask(() => setOpen(true)); }, [name]);
  const set = (v: PlaceValue) => { setValue(v); onChange?.(v); setOpen(false); btn.current?.focus(); };
  // The activity's name: given by the quick add card, or read from the form's name field.
  const actName = () => (activityName ?? ((btn.current?.form?.elements.namedItem("title") as HTMLInputElement | null)?.value || "")).trim();

  const trip = value.kind === "trip" ? places.find(p => p.id === value.id) : undefined;
  const em = value.kind === "trip" ? trip?.emoji || "📍" : "📍";
  const title = value.kind === "trip" ? trip?.name || "" : value.kind === "new" ? value.name || activityName || "" : value.kind === "item" ? value.address : activityName || t("place.choose");
  const addr = value.kind === "trip" ? value.attach?.address ?? trip?.address ?? null : value.kind === "new" ? value.pin?.address ?? null : null;
  const src: PlaceSrc | undefined = value.kind === "trip" ? value.src ?? "trip" : value.kind === "new" ? value.src : undefined;
  const far = value.kind === "new" ? value.far : undefined;
  const shared = value.kind === "trip" && value.attach && trip ? trip.uses : 0;
  const has = hasAddress(value, places);
  const sub = value.kind === "item" ? null : addr || (value.kind === "none" && !activityName ? t("place.chooseSub") : t("place.noAddress"));

  return (
    <div className="flex flex-col gap-1.5">
      {name && <input type="hidden" name={name} value={JSON.stringify(value)} />}
      <button ref={btn} id={name ? "address" : undefined} type="button" onClick={() => setOpen(true)} aria-label={t("place.aria", { name: title, addr: addr || t("place.noAddress") })}
        className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 p-2.5 text-left ${far ? "border-[#e9c77d] bg-warn-soft" : "border-teal bg-surface"}`}>
        <span aria-hidden className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-surface-2 text-[1.25rem]">{em}</span>
        <span className="min-w-0 flex-1">
          <b className="block break-words text-[1.0625rem] text-ink">{title}</b>
          {sub && <span className={`block break-words text-[0.875rem] ${far ? "font-bold text-warn" : has ? "text-ink-2" : "text-ink-3"}`}>{far ? `⚠️ ${t("place.far", { n: far.toLocaleString() })} · ` : ""}{sub}</span>}
          {src && has && <span className="mt-0.5 inline-block rounded-full bg-teal-soft px-2 text-[0.75rem] font-extrabold text-teal-text">{t(`place.src.${src}`)}</span>}
        </span>
        <span className="flex flex-none items-center gap-1 text-[0.9375rem] font-extrabold text-teal-text">{has || value.kind === "trip" ? t("place.change") : t("place.addAddress")}<span aria-hidden className="text-[1.4rem] leading-none">›</span></span>
      </button>
      {shared > 0 && <p className="text-[0.8125rem] font-bold text-warn">{t("place.shared", { n: shared })}</p>}
      {open && <PlaceSheet tripId={tripId} places={places} value={value} hasAddr={has} actName={actName} currentName={title} onPick={set} onClose={() => { setOpen(false); btn.current?.focus(); }} />}
    </div>
  );
}

function PlaceSheet({ tripId, places, value, hasAddr, actName, currentName, onPick, onClose }: { tripId: string; places: TripPlaceOpt[]; value: PlaceValue; hasAddr: boolean; actName: () => string; currentName: string; onPick: (v: PlaceValue) => void; onClose: () => void }) {
  const { t } = useT();
  const [q, setQ] = useState(""); const [hits, setHits] = useState<PlaceHit[]>([]); const [map, setMap] = useState<"idle" | "wait" | "done" | "error">("idle");
  const [here, setHere] = useState<"idle" | "wait" | "error">("idle");
  const run = useRef(0);
  const raw = q.trim(), lc = raw.toLowerCase();

  // Map search after a short pause in typing; a newer search replaces an older one.
  useEffect(() => {
    const token = ++run.current;
    if (raw.length < 2) return;
    const id = setTimeout(() => {
      findPlaces({ tripId, q: raw }).then(r => { if (token === run.current) { setHits(r); setMap("done"); } }).catch(() => { if (token === run.current) setMap("error"); });
    }, 600);
    return () => clearTimeout(id);
  }, [raw, tripId]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const mine = places.filter(p => !lc || `${p.name} ${p.alt} ${p.address || ""}`.toLowerCase().includes(lc));
  // Keep the name people know when only the address is being set.
  const keepName = () => (value.kind === "trip" ? "" : value.kind === "new" && value.name ? value.name : actName() || currentName);
  const attach = (pin: Pin, src: PlaceSrc, far?: number): PlaceValue =>
    value.kind === "trip" ? { kind: "trip", id: value.id, attach: pin, src } : { kind: "new", name: keepName(), pin, src, far };
  const pickMap = (h: PlaceHit) => {
    const pin: Pin = { lat: h.lat, lng: h.lng, address: h.address || h.name, area: h.area };
    const far = h.km != null && h.km > 300 ? h.km : undefined;
    onPick(!hasAddr || isStreetAddress(h) ? attach(pin, "map", far) : { kind: "new", name: h.name, pin, src: "map", far });
  };
  const pickHere = async () => {
    setHere("wait");
    const pos = await locate(); const pin = pos ? await placeHere({ tripId, ...pos }).catch(() => null) : null;
    if (!pin) { setHere("error"); return; }
    setHere("idle");
    onPick(value.kind === "trip" && !hasAddr ? { kind: "trip", id: value.id, attach: pin, src: "here" } : { kind: "new", name: actName() || keepName(), pin, src: "here" });
  };
  const typedAddress = () => onPick(attach({ lat: null, lng: null, address: raw.slice(0, 160), area: null }, "typed"));
  const nothing = raw.length >= 2 && map === "done" && !hits.length && !mine.length;
  const looksLikeAddress = /\d/.test(raw);

  const asAddress = <Opt em="🏠" title={t("place.useAddress", { text: raw })} sub={t("place.useAddressSub", { name: value.kind === "trip" ? currentName : keepName() || raw })} onClick={typedAddress} dashed />;
  const justName = <Opt em="✏️" title={t("place.justName", { name: raw })} sub={t("place.justNameSub")} onClick={() => onPick({ kind: "new", name: raw.slice(0, 120), pin: null })} dashed />;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[rgba(12,20,24,.45)]" onClick={e => { if (e.target === e.currentTarget) onClose(); }} role="dialog" aria-modal="true" aria-label={t("place.title")}>
      <div className="flex h-[88dvh] w-full max-w-[640px] flex-col rounded-t-[26px] bg-ground px-4 pb-4 pt-2.5">
        <div aria-hidden className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-line" />
        <div className="mb-2.5 flex items-center justify-between"><button type="button" onClick={onClose} className="btn btn-sm">{t("snap.cancel")}</button><h2 className="text-[1.25rem]">{t("place.title")}</h2><span className="w-16" /></div>
        <label className="flex min-h-[3.25rem] items-center gap-2 rounded-2xl border-2 border-teal bg-surface px-3">
          <span aria-hidden>🔍</span>
          <input value={q} onChange={e => { setQ(e.target.value); setMap(e.target.value.trim().length >= 2 ? "wait" : "idle"); }} autoFocus maxLength={120} enterKeyHint="search" aria-label={t("place.search")} placeholder={t("place.search")} className="min-w-0 flex-1 bg-transparent text-[1.0625rem] font-bold text-ink outline-none" />
        </label>
        <div className="mt-2.5 flex-1 overflow-y-auto" aria-live="polite">
          {!raw && <Opt em="📍" title={here === "wait" ? t("snap.locating") : t("place.here")} sub={here === "error" ? t("place.hereFail") : t("place.hereSub", { name: actName() || keepName() || currentName })} onClick={pickHere} dashed />}
          {nothing && <><p className="mx-1 mb-2 text-[0.875rem] text-ink-2">{t("place.nothing", { q: raw })}</p>{looksLikeAddress ? asAddress : null}{justName}{!looksLikeAddress && !hasAddr ? asAddress : null}</>}
          {mine.length > 0 && <><Sec>{t("place.tripPlaces")}</Sec>{mine.map(p => <Opt key={p.id} em={p.emoji} title={p.name} sub={p.address} onClick={() => onPick({ kind: "trip", id: p.id, src: "trip" })} />)}</>}
          {raw.length >= 2 && !nothing && <>
            <Sec>{t("place.map")}</Sec>
            {map === "wait" ? <div role="status" className="flex items-center gap-2.5 px-1.5 py-2.5 font-bold text-ink-2"><span className="h-5 w-5 animate-spin rounded-full border-[3px] border-teal border-b-transparent" />{t("place.searching")}</div>
              : map === "error" ? <p className="mx-1 text-[0.875rem] text-bad">{t("ai.err.failed")}</p>
              : hits.length ? hits.map((h, k) => <Opt key={k} em="🗺️" title={h.name} sub={[h.address || h.area, h.country].filter(Boolean).join(" · ")} onClick={() => pickMap(h)}
                  right={h.km != null && <span className={`flex-none text-[0.75rem] font-bold ${h.km > 300 ? "text-warn" : "text-ink-3"}`}>{h.km > 300 ? "⚠️ " : ""}{t("place.km", { n: h.km.toLocaleString() })}</span>} />)
              : <p className="mx-1 text-[0.875rem] text-ink-2">{t("place.mapNone")}</p>}
          </>}
          {raw && !nothing && <><Sec>{t("place.or")}</Sec>{(looksLikeAddress || !hasAddr) && asAddress}{justName}</>}
          {value.kind !== "none" && !raw && <button type="button" onClick={() => onPick({ kind: "none" })} className="mt-4 min-h-11 w-full text-center text-[0.875rem] font-bold text-ink-2 underline underline-offset-4">{t("place.clear")}</button>}
        </div>
      </div>
    </div>
  );
}

function Opt({ em, title, sub, onClick, dashed, right }: { em: string; title: string; sub?: string | null; onClick: () => void; dashed?: boolean; right?: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`mb-1.5 flex min-h-14 w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left active:bg-teal-soft ${dashed ? "border-2 border-dashed border-line" : "bg-surface"}`}>
      <span aria-hidden className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-surface-2 text-[1.125rem]">{em}</span>
      <span className="min-w-0 flex-1"><b className="block break-words">{title}</b>{sub && <span className="block break-words text-[0.8125rem] text-ink-2">{sub}</span>}</span>{right}
    </button>
  );
}
function Sec({ children }: { children: React.ReactNode }) { return <div className="mx-1 mb-1.5 mt-3.5 text-[0.75rem] font-extrabold uppercase tracking-wider text-ink-3">{children}</div>; }
