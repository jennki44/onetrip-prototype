"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/lib/i18n/provider";
import { saveFilm } from "@/app/t/[tripId]/memories/actions";
import { EMPTY_SETTING, MIN_SCENES, THEMES, TRACKS, AUTO_TRACK, allScenes, filmCounts, fmtDur, pickable, resolveTrack, sceneAt, sceneCount, totalSecs, visibleScenes, type FilmSetting, type FilmSource, type Music, type Scene, type Theme, type TrackId } from "@/lib/film/scenes";
import { pauseAudio, playingTrack, resumeAudio, setLevel, startTrack, stopTrack } from "@/lib/film/music";

/* 回憶 trip films: a shelf of themed posters, a full-screen player and the family's edit sheet.

   poster tap ─▶ open(theme) ─▶ begin() ─▶ requestAnimationFrame(tick) ─┬─▶ show(next scene) when the time crosses a cut
        ▲                                                               ├─▶ music level: fade in 1.5 s / out over the last 3 s
        │   middle tap = halt()/begin(), sides = seek(±1)               └─▶ past the end: halt(), "finished"
        └─ close(): stop music, back to 回憶
   ✏️ / Share open a sheet (playback pauses). Closing it resumes; saving restarts from the start with the new settings. */

type Settings = Partial<Record<Theme, FilmSetting>>;
type Layer = { photo: string; key: number; anim: string; dur: number } | null;
const ICON: Record<Theme, string> = { full: "", sights: "📍", meals: "🍽️", moments: "⭐" };
const TRACK_ICON: Record<TrackId, string> = { warm: "🎹", cine: "🎻", road: "🎸", cafe: "☕", pop: "🎉" };
const MEAL_ICON = { breakfast: "🍳", lunch: "🥪", dinner: "🍽️" } as const;
/** Playback clock in milliseconds; only called from handlers and animation frames. */
const clock = () => performance.now();
const ANIMS = ["kbA", "kbB", "kbC", "kbD"];

export function TripFilm({ tripId, source, saved, editors, canEdit, meName, initialFilm }: { tripId: string; source: FilmSource; saved: Settings; editors: Partial<Record<Theme, string>>; canEdit: boolean; meName: string; initialFilm?: Theme | null }) {
  const { t } = useT();
  const [settings, setSettings] = useState<Settings>(saved);
  const [names, setNames] = useState(editors);
  const get = (k: Theme, s: Settings = settings) => s[k] ?? EMPTY_SETTING;
  const icon = (k: Theme) => ICON[k] || source.emoji;
  const momentPicks = get("moments").picked;
  const all = useMemo(() => Object.fromEntries(THEMES.map(k => [k, allScenes(source, k, momentPicks)])) as Record<Theme, Scene[]>, [source, momentPicks]);
  /** Scenes that play for a theme with a given setting (picks for moments come from the moments setting). */
  const playList = (k: Theme, s: FilmSetting, picks = momentPicks) => visibleScenes(k === "moments" || k === "full" ? allScenes(source, k, k === "moments" ? s.picked : picks) : all[k], s.hidden, resolveTrack(k, s.music));
  const ready = (k: Theme) => sceneCount(all[k]) >= MIN_SCENES;
  const titleOf = (k: Theme, s: FilmSetting = get(k)) => s.title || (k === "full" ? source.title : t(`film.themes.${k}`));
  const trackName = (id: TrackId | null) => (id ? `${TRACK_ICON[id]} ${t(`film.tracks.${id}`)}` : t("film.none"));

  const start = initialFilm && ready(initialFilm) ? initialFilm : null;
  const [cur, setCur] = useState<Theme | null>(start);
  const [idx, setIdx] = useState(-1);
  const [layers, setLayers] = useState<[Layer, Layer]>([null, null]);
  const [front, setFront] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [sheet, setSheet] = useState<null | "edit" | "share">(null);
  const [draft, setDraft] = useState<FilmSetting | null>(null);
  const [muted, setMuted] = useState(false);
  const [preview, setPreview] = useState<TrackId | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [shown, setShown] = useState<Scene[]>([]);
  // Controls fade out while the film plays untouched; any tap, mouse move, key or focus brings them back.
  const [awake, setAwake] = useState(true); const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined); const wokeByTap = useRef(false);
  const [playSetting, setPlaySetting] = useState<FilmSetting>(start ? get(start) : EMPTY_SETTING);

  const listRef = useRef<Scene[]>([]); const elapsed = useRef(0); const t0 = useRef(0); const playingRef = useRef(false);
  const raf = useRef(0); const idxRef = useRef(-1); const frontRef = useRef(0); const mutedRef = useRef(false); const prevTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const progRef = useRef<HTMLDivElement>(null); const curRef = useRef<Theme | null>(start); const settingRef = useRef<FilmSetting>(start ? get(start) : EMPTY_SETTING);

  const now = () => (playingRef.current ? elapsed.current + (clock() - t0.current) / 1000 : elapsed.current);
  const total = () => totalSecs(listRef.current);
  const setProgress = (x: number) => { if (progRef.current) progRef.current.style.width = `${Math.min(100, Math.max(0, x * 100))}%`; };

  function show(j: number) {
    const sc = listRef.current[j]; if (!sc) return;
    idxRef.current = j; setIdx(j);
    const nf = frontRef.current ^ 1; frontRef.current = nf;
    setLayers(ls => { const next: [Layer, Layer] = [ls[0], ls[1]]; next[nf] = { photo: sc.photo, key: clock() + j, anim: ANIMS[j % 4], dur: sc.dur + 1 }; return next; });
    setFront(nf);
    const after = listRef.current[j + 1]; if (after) new Image().src = after.photo; // fetch the next photo early
  }
  function tick() {
    if (!playingRef.current) return;
    const tm = now(), tot = total(); const [j] = sceneAt(listRef.current, tm);
    if (j >= listRef.current.length) { halt(); elapsed.current = tot; setEnded(true); setProgress(1); return; }
    if (j !== idxRef.current) show(j);
    setLevel(mutedRef.current ? 0 : Math.min(1, tm / 1.5, (tot - tm) / 3));
    setProgress(tm / tot);
    raf.current = requestAnimationFrame(tick);
  }
  function poke() { setAwake(true); clearTimeout(idleTimer.current); idleTimer.current = setTimeout(() => setAwake(false), 2500); }
  function stopPreview() { clearTimeout(prevTimer.current); setPreview(null); }
  function begin() {
    const k = curRef.current; if (!k) return;
    if (!listRef.current.length) { listRef.current = playList(k, settingRef.current); setShown(listRef.current); }
    if (elapsed.current >= total()) { elapsed.current = 0; idxRef.current = -1; }
    stopPreview(); setEnded(false);
    const want = resolveTrack(k, settingRef.current.music);
    if (playingTrack() !== want) { startTrack(want); setLevel(0); }
    resumeAudio();
    playingRef.current = true; t0.current = clock(); setPlaying(true); poke();
    cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(tick);
  }
  function halt() {
    if (playingRef.current) elapsed.current += (clock() - t0.current) / 1000;
    playingRef.current = false; setPlaying(false); cancelAnimationFrame(raf.current); pauseAudio();
  }
  /** Start a theme from the beginning with a given setting. */
  function open(k: Theme, s: FilmSetting = get(k), picks = momentPicks) {
    halt(); stopTrack();
    curRef.current = k; settingRef.current = s; setPlaySetting(s); setCur(k);
    listRef.current = playList(k, s, picks); setShown(listRef.current);
    elapsed.current = 0; idxRef.current = -1; setIdx(-1); setProgress(0); setEnded(false);
    begin();
  }
  function seek(d: number) {
    const list = listRef.current; if (!list.length) return;
    const [j] = sceneAt(list, now()); const target = Math.max(0, Math.min(list.length - 1, j + d));
    elapsed.current = list.slice(0, target).reduce((a, s) => a + s.dur, 0) + 0.01; t0.current = clock();
    setEnded(false); show(target); setProgress(elapsed.current / total());
  }
  function close() {
    halt(); stopTrack(); stopPreview(); setCur(null); curRef.current = null; setSheet(null); setDraft(null);
    listRef.current = []; setLayers([null, null]); setIdx(-1); setMsg(null);
  }
  /** Moments with too few photos: open straight into the picker so the family can add some. */
  function startPicking(k: Theme) {
    curRef.current = k; settingRef.current = get(k); setPlaySetting(get(k)); setCur(k); listRef.current = []; setShown([]);
    setMsg(null); setDraft({ ...get(k) }); setSheet("edit");
  }
  function openSheet(which: "edit" | "share") { halt(); setMsg(null); if (which === "edit" && cur) setDraft({ ...get(cur) }); setSheet(which); }
  function closeSheet() { stopPreview(); if (preview) stopTrack(); setSheet(null); setDraft(null); if (cur && !ready(cur)) close(); else begin(); }
  function togglePreview(id: TrackId) {
    clearTimeout(prevTimer.current);
    if (preview === id) { stopTrack(); setPreview(null); return; }
    startTrack(id); setLevel(mutedRef.current ? 0 : 1); setPreview(id);
    prevTimer.current = setTimeout(() => { stopTrack(); setPreview(null); }, 8000);
  }
  async function save(reset = false) {
    if (!cur || !draft || busy) return;
    setBusy(true); setMsg(null);
    const next: FilmSetting = reset ? { ...EMPTY_SETTING } : { ...draft, title: draft.title?.trim() && draft.title.trim() !== titleOf(cur, EMPTY_SETTING) ? draft.title.trim() : null };
    const res = await saveFilm({ tripId, theme: cur, title: next.title, music: next.music, hidden: next.hidden, picked: next.picked, reset });
    setBusy(false);
    if (!res.ok) { setMsg({ tone: "bad", text: res.error === "role" ? t("film.viewOnly") : t("film.failed") }); return; }
    const ns = { ...settings }; if (reset) delete ns[cur]; else ns[cur] = next;
    setSettings(ns); setNames(n => ({ ...n, [cur]: reset ? undefined : meName }));
    stopPreview(); setSheet(null); setDraft(null);
    const picks = cur === "moments" ? next.picked : get("moments", ns).picked;
    if (sceneCount(allScenes(source, cur, picks)) < MIN_SCENES) { close(); return; }
    open(cur, next, picks);
    setMsg({ tone: "ok", text: t("film.saved") }); setTimeout(() => setMsg(null), 2200);
  }
  async function share() {
    if (!cur) return;
    const url = `${window.location.origin}/t/${tripId}/memories?film=${cur}`;
    try {
      if (navigator.share) { await navigator.share({ title: titleOf(cur), url }); return; }
      await navigator.clipboard.writeText(url); setMsg({ tone: "ok", text: t("film.copied") });
    } catch { /* share sheet dismissed */ }
  }
  function toggleMute() { const m = !mutedRef.current; mutedRef.current = m; setMuted(m); setLevel(m ? 0 : 1); }

  // Keyboard on desktop: space = pause/play, arrows = scene, Esc = close. The handler is refreshed each render.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keys.current = e => {
      if (!curRef.current || (e.target as HTMLElement)?.tagName === "INPUT") return;
      poke();
      if (e.key === "Escape") { if (sheet) closeSheet(); else close(); }
      else if (sheet) return;
      else if (e.key === " ") { e.preventDefault(); if (playingRef.current) halt(); else begin(); }
      else if (e.key === "ArrowRight") seek(1); else if (e.key === "ArrowLeft") seek(-1);
    };
  });
  useEffect(() => { const h = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  useEffect(() => () => { cancelAnimationFrame(raf.current); clearTimeout(prevTimer.current); clearTimeout(idleTimer.current); stopTrack(); }, []);
  // Lock the page behind the player.
  useEffect(() => { if (!cur) return; const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, [cur]);

  const dayN = (n?: number) => t("ui.dayN", { n: n || 0 });
  const plainLabel = (s: Scene) => s.kind === "chapter" ? `${dayN(s.day)} · ${s.text}` : `${dayN(s.day)} · ${s.kind === "meal" && s.meal ? t(`film.meals.${s.meal}`) + " · " : s.time ? s.time + " · " : ""}${s.text}`;
  const sc = cur && idx >= 0 ? shown[idx] : null;
  const showDay = cur !== "full";
  const chrome = awake || !playing || ended || !!sheet;
  const fade = `transition-opacity duration-300 ${chrome ? "opacity-100" : "pointer-events-none opacity-0"}`;

  function caption(s: Scene) {
    if (!cur) return null;
    if (s.kind === "title") return <div className="film-cap absolute inset-x-5 inset-y-0 flex flex-col justify-center text-center">
      <div className="text-[0.8125rem] font-extrabold tracking-[0.12em] text-sun">ONETRIP · {icon(cur)} {t(`film.themes.${cur}`)}</div>
      <div className="mt-2 font-display text-[2.25rem] font-extrabold leading-tight [text-shadow:0_2px_12px_rgba(0,0,0,.6)]">{titleOf(cur, playSetting)}</div>
      <div className="mt-2 text-[0.9375rem] text-white/90 [text-shadow:0_1px_8px_rgba(0,0,0,.7)]">{source.draft ? t("film.draft", { n: source.today }) : source.dates} · {source.people}</div></div>;
    if (s.kind === "end") {
      const c = filmCounts(shown);
      return <div className="film-cap absolute inset-x-5 inset-y-0 flex flex-col justify-center text-center">
        <div className="font-display text-[1.75rem] font-extrabold">{source.draft ? t("film.endDraft") : t("film.end")}</div>
        <div className="mt-2 text-[0.9375rem] text-white/90">{cur === "moments" ? t("film.endMoments", { n: c.moments }) : t("film.endLine", { days: c.days, places: c.places, meals: c.meals })}</div>
        <div className="mt-4 text-[0.875rem] text-white/60">{t("film.madeBy")}</div></div>;
    }
    const kicker = s.kind === "chapter" ? dayN(s.day)
      : s.kind === "place" ? `📍 ${showDay ? `${dayN(s.day)} · ` : ""}${s.time}`
      : s.kind === "meal" ? `${MEAL_ICON[s.meal || "lunch"]} ${showDay ? `${dayN(s.day)} · ` : ""}${t(`film.meals.${s.meal || "lunch"}`)}`
      : showDay ? dayN(s.day) : "";
    return <div className="film-cap absolute inset-x-5 bottom-28">
      {kicker && <div className="text-[0.8125rem] font-extrabold tracking-[0.12em] text-sun [text-shadow:0_1px_6px_rgba(0,0,0,.8)]">{kicker}</div>}
      <div className={`mt-1.5 font-display font-extrabold leading-tight [text-shadow:0_2px_12px_rgba(0,0,0,.6)] ${s.kind === "chapter" ? "text-[1.875rem]" : s.kind === "moment" ? "inline-block rounded-2xl bg-black/45 px-3.5 py-2.5 text-[1.625rem]" : "text-[1.375rem]"}`}>{s.text}</div></div>;
  }

  if (!source.days.length) return <section className="mt-6"><div className="eyebrow mb-2">{t("film.shelf")}</div><div className="card text-ink-2">{t("film.notYet")}</div></section>;

  const editAll = cur && draft ? (cur === "moments" ? allScenes(source, cur, draft.picked) : all[cur]).filter(s => s.kind !== "title" && s.kind !== "end") : [];
  const draftList = cur && draft ? playList(cur, draft) : [];
  return (
    <section className="mt-6">
      <div className="eyebrow mb-2 flex items-center gap-2">{t("film.shelf")}<span className="rounded-full bg-sun px-2 py-px text-[0.6875rem] tracking-normal text-[#17302f]">{t("film.isNew")}</span></div>
      <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {THEMES.map(k => {
          const n = sceneCount(all[k]), ok = n >= MIN_SCENES, photo = all[k][0]?.photo || source.poster; const canPick = !ok && k === "moments" && canEdit && pickable(source).length > 0;
          return <button key={k} type="button" disabled={!ok && !canPick} onClick={() => (ok ? open(k) : startPicking(k))} className="relative h-[300px] w-[220px] shrink-0 snap-start overflow-hidden rounded-[18px] bg-black text-left text-white disabled:cursor-default">
            {photo && <img src={photo} alt="" className={`absolute inset-0 h-full w-full object-cover ${ok ? "film-drift" : "brightness-50 grayscale-[.6]"}`} />}
            <div className="absolute inset-0 bg-gradient-to-b from-transparent from-40% to-black/85" />
            {ok && <span aria-hidden className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-white/90 text-[1.125rem] text-black">▶</span>}
            <div className="absolute inset-x-3.5 bottom-3.5">
              <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-[0.75rem] font-extrabold">{icon(k)} {t(`film.themes.${k}`)}{source.draft ? ` · ${t("film.draft", { n: source.today })}` : ""}</span>
              <div className="mt-2 font-display text-[1.3rem] font-extrabold leading-tight">{titleOf(k)}</div>
              <div className="mt-0.5 text-[0.8125rem] text-white/85">{ok ? `${fmtDur(totalSecs(playList(k, get(k))))} · ${trackName(resolveTrack(k, get(k).music))}` : t("film.notEnough", { n, min: MIN_SCENES }) + (canPick ? ` · ${t("film.pickHint")}` : "")}</div>
            </div>
          </button>;
        })}
      </div>
      <p className="mt-2 text-[0.8125rem] text-ink-2">{t("film.note")}</p>

      {cur && <div role="dialog" aria-modal="true" aria-label={titleOf(cur)} onPointerMove={e => { if (e.pointerType === "mouse") poke(); }} onPointerDownCapture={() => { wokeByTap.current = !chrome; poke(); }} onFocusCapture={poke} className={`fixed inset-0 z-[70] select-none overflow-hidden bg-black text-white ${playing ? "" : "film-paused"} ${chrome ? "" : "cursor-none"}`}>
        {layers.map((l, i) => l && <div key={l.key} className={`absolute inset-0 transition-opacity duration-[900ms] ${front === i ? "opacity-100" : "opacity-0"}`}>
          <img src={l.photo} alt="" className="film-kb h-full w-full object-cover" style={{ animationName: l.anim, animationDuration: `${l.dur}s` }} /></div>)}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent via-30% to-black/75" />
        {sc && <div key={idx} className="pointer-events-none absolute inset-0 mx-auto max-w-[640px]">{caption(sc)}</div>}
        {!playing && !sheet && <div className="pointer-events-none absolute inset-0 grid place-items-center"><span className="grid h-[76px] w-[76px] place-items-center rounded-full bg-black/55 text-[1.875rem]">▶</span></div>}
        {ended && <div className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-[0.9375rem] font-bold">{t("film.ended")}</div>}
        <button type="button" aria-label={t("film.prev")} onClick={() => seek(-1)} className="absolute bottom-20 left-0 top-20 w-[28%]" />
        <button type="button" aria-label={t("film.pause")} onClick={() => { if (wokeByTap.current) { wokeByTap.current = false; return; } if (playing) halt(); else begin(); }} className="absolute bottom-20 left-[28%] right-[28%] top-20" />
        <button type="button" aria-label={t("film.next")} onClick={() => seek(1)} className="absolute bottom-20 right-0 top-20 w-[28%]" />
        <div className="absolute inset-x-3 top-3 mx-auto max-w-[640px]">
          <div className="h-[3px] overflow-hidden rounded bg-white/25"><div ref={progRef} className="h-full w-0 bg-white" /></div>
          <div className={`mt-2.5 flex items-center gap-2 ${fade}`}><span className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold [text-shadow:0_1px_6px_#000]">{icon(cur)} {titleOf(cur, playSetting)} · {fmtDur(totalSecs(shown))}</span>
            <button type="button" onClick={toggleMute} aria-label={muted ? t("film.unmute") : t("film.mute")} className="h-11 w-11 rounded-full bg-black/50 text-[1.125rem]">{muted ? "🔇" : "🔊"}</button>
            <button type="button" onClick={close} aria-label={t("film.close")} className="h-11 w-11 rounded-full bg-black/50 text-[1.25rem]">✕</button></div>
        </div>
        <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 ${fade}`}><div className="mx-auto flex max-w-[640px] gap-2">
          {canEdit && <button type="button" onClick={() => openSheet("edit")} className="h-12 flex-1 rounded-2xl bg-white/15 font-extrabold backdrop-blur">{t("film.edit")}</button>}
          <button type="button" onClick={() => open(cur, settingRef.current)} className="h-12 flex-1 rounded-2xl bg-white/15 font-extrabold backdrop-blur">{t("film.replay")}</button>
          <button type="button" onClick={() => openSheet("share")} className="h-12 flex-1 rounded-2xl bg-sun font-extrabold text-[#17302f]">{t("film.share")}</button>
        </div></div>
        {msg && !sheet && <div role="status" className={`absolute left-1/2 top-20 -translate-x-1/2 rounded-full px-4 py-2 text-[0.875rem] font-bold ${msg.tone === "ok" ? "bg-white text-black" : "bg-bad-soft text-bad"}`}>{msg.text}</div>}

        {sheet && <div className="absolute inset-0 z-10 bg-black/50" onClick={closeSheet} />}
        {sheet === "edit" && draft && <div className="absolute inset-x-0 bottom-0 z-20 mx-auto max-h-[85vh] max-w-[640px] overflow-y-auto rounded-t-3xl bg-surface p-4 pb-6 text-ink">
          <h3 className="font-display text-[1.125rem] font-bold">{t("film.editTitle")}</h3>
          <p className="text-[0.8125rem] text-ink-2">{t("film.editSub")}{names[cur] ? ` ${t("film.lastBy", { name: names[cur] as string })}` : ""}</p>
          <label className="eyebrow mt-4 block" htmlFor="film-title">{t("film.filmTitle")}</label>
          <input id="film-title" value={draft.title ?? titleOf(cur, EMPTY_SETTING)} maxLength={60} onChange={e => setDraft({ ...draft, title: e.target.value })} className="mt-1.5 w-full rounded-xl border-2 border-line bg-ground px-3 py-2.5 text-[1rem]" />
          <div className="eyebrow mt-4">{t("film.music")}</div>
          <div role="radiogroup" aria-label={t("film.music")} className="mt-1.5 flex flex-col gap-2">
            {(["auto", ...TRACKS, "none"] as Music[]).map(m => {
              const tr = m === "auto" ? AUTO_TRACK[cur] : m === "none" ? null : m;
              const title = m === "auto" ? t("film.auto", { track: trackName(tr) }) : m === "none" ? t("film.none") : `${TRACK_ICON[m]} ${t(`film.moods.${m}`)} · ${t(`film.tracks.${m}`)}`;
              const sub = m === "auto" ? t("film.autoSub", { why: t(`film.why.${cur}`) }) : m === "none" ? t("film.noneSub") : t(`film.trackDesc.${m}`);
              const on = draft.music === m;
              return <div key={m} className={`flex items-center gap-2 rounded-2xl border-2 px-3 py-2 ${on ? "border-teal bg-teal-soft/30" : "border-line"}`}>
                <button type="button" role="radio" aria-checked={on} onClick={() => setDraft({ ...draft, music: m })} className="flex min-h-[44px] flex-1 items-center gap-3 text-left">
                  <span aria-hidden className={`h-5 w-5 shrink-0 rounded-full border-2 ${on ? "border-[6px] border-teal" : "border-line"}`} />
                  <span><span className="block text-[0.9375rem] font-bold">{title}</span><span className="block text-[0.75rem] text-ink-2">{sub}</span></span></button>
                {tr && <button type="button" onClick={() => togglePreview(tr)} className="btn btn-sm shrink-0">{preview === tr ? t("film.stop") : t("film.preview")}</button>}
              </div>;
            })}
          </div>
          <p className="mt-1.5 text-[0.75rem] text-ink-3">{t("film.builtIn")}</p>
          {cur === "moments" && <>
            <div className="eyebrow mt-4">{t("film.pick")}</div><p className="text-[0.8125rem] text-ink-2">{t("film.pickSub")}</p>
            <div className="mt-1 divide-y divide-line-2">{pickable(source).map(x => { const on = draft.picked.includes(x.id); return <div key={x.id} className="flex items-center gap-3 py-2">
              <img src={x.photo} alt="" className="h-11 w-11 rounded-lg object-cover" /><div className="min-w-0 flex-1 text-[0.875rem]"><span className="block truncate font-bold">{x.title}</span><span className="text-ink-2">{dayN(x.day)} · {x.time}</span></div>
              <button type="button" role="switch" aria-checked={on} aria-label={x.title} onClick={() => setDraft({ ...draft, picked: on ? draft.picked.filter(p => p !== x.id) : [...draft.picked, x.id] })} className={`relative h-7 w-12 shrink-0 rounded-full ${on ? "bg-teal" : "bg-line"}`}><span className={`absolute top-[3px] h-[22px] w-[22px] rounded-full bg-white transition-all ${on ? "left-[23px]" : "left-[3px]"}`} /></button>
            </div>; })}</div></>}
          <div className="eyebrow mt-4">{t("film.scenes", { on: editAll.filter(s => !draft.hidden.includes(s.id)).length, all: editAll.length, dur: fmtDur(totalSecs(draftList)) })}</div>
          <div className="mt-1 divide-y divide-line-2">{editAll.map(s => { const on = !draft.hidden.includes(s.id); return <div key={s.id} className="flex items-center gap-3 py-2">
            <img src={s.photo} alt="" className="h-11 w-11 rounded-lg object-cover" /><div className="min-w-0 flex-1 text-[0.875rem] leading-snug">{plainLabel(s)}</div>
            <button type="button" role="switch" aria-checked={on} aria-label={t("film.show")} onClick={() => setDraft({ ...draft, hidden: on ? [...draft.hidden, s.id] : draft.hidden.filter(h => h !== s.id) })} className={`relative h-7 w-12 shrink-0 rounded-full ${on ? "bg-teal" : "bg-line"}`}><span className={`absolute top-[3px] h-[22px] w-[22px] rounded-full bg-white transition-all ${on ? "left-[23px]" : "left-[3px]"}`} /></button>
          </div>; })}</div>
          {msg?.tone === "bad" && <p role="alert" className="mt-3 font-bold text-bad">{msg.text}</p>}
          <button type="button" disabled={busy} onClick={() => save()} className="btn btn-sun mt-4 w-full">{busy ? t("film.saving") : t("film.save")}</button>
          <button type="button" disabled={busy} onClick={() => save(true)} className="btn mt-2 w-full">{t("film.reset")}</button>
        </div>}
        {sheet === "share" && <div className="absolute inset-x-0 bottom-0 z-20 mx-auto max-w-[640px] rounded-t-3xl bg-surface p-4 pb-6 text-ink">
          <h3 className="font-display text-[1.125rem] font-bold">{t("film.shareTitle", { name: titleOf(cur) })}</h3>
          <p className="text-[0.8125rem] text-ink-2">{t("film.shareSub")}</p>
          <button type="button" onClick={share} className="btn btn-sun mt-4 w-full">{t("film.shareBtn")}</button>
          <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/t/${tripId}/memories?film=${cur}`); setMsg({ tone: "ok", text: t("film.copied") }); } catch { setMsg({ tone: "bad", text: t("film.failed") }); } }} className="btn mt-2 w-full">{t("film.copy")}</button>
          {msg && <p role="status" className={`mt-2 text-center font-bold ${msg.tone === "ok" ? "text-good" : "text-bad"}`}>{msg.text}</p>}
          <p className="mt-3 text-[0.75rem] text-ink-3">{t("film.later")}</p>
        </div>}
      </div>}
    </section>
  );
}
