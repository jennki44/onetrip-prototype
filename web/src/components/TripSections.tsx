"use client";
import { useState, useSyncExternalStore, type ReactNode } from "react";

/** One trip card, plus the text the search box matches (name + destination). */
export type TripItem = { id: string; search: string; node: ReactNode };
/** A heading with its trips. `fold` = can be folded (Finished); the others are always open. Empty sections are not drawn. */
export type TripSection = { key: string; icon: string; label: string; items: TripItem[]; fold?: boolean; live?: boolean };
export type TripSectionText = { showMore: string; find: string; results: string; noMatch: string };

const KEY = "onetrip-trip-sections";
/** A folded section shows this many trips before "Show more". */
const FIRST = 5;
/** The search box appears from this many trips. */
export const SEARCH_FROM = 8;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); window.addEventListener("storage", l); return () => { listeners.delete(l); window.removeEventListener("storage", l); }; };

/* Your trips: each trip appears once, in On now, Coming up or Finished.
   On now and Coming up are always open; Finished folds (remembered on this device) and shows 5, then "Show more".
   From 8 trips a search box finds any trip by name or place.                                                      */
export function TripSections({ sections, text, total }: { sections: TripSection[]; text: TripSectionText; total: number }) {
  const saved = useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(KEY); } catch { return null; } }, () => null);
  let open: string[] = [];
  try { if (saved) open = JSON.parse(saved) as string[]; } catch { /* bad value: everything folded */ }
  const [all, setAll] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const toggle = (k: string) => {
    const next = open.includes(k) ? open.filter(x => x !== k) : [...open, k];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
    listeners.forEach(l => l());
  };

  const q = query.trim().toLowerCase();
  const hits = q ? sections.flatMap(s => s.items).filter(i => i.search.toLowerCase().includes(q)) : [];
  const head = (s: TripSection) => <><span aria-hidden>{s.icon}</span><span>{s.label}</span><span className="font-bold text-ink-3">{s.items.length}</span></>;

  return (
    <div className="flex flex-col gap-5">
      {total >= SEARCH_FROM && <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={text.find} aria-label={text.find} className="input" />}
      {q ? (
        <section aria-live="polite">
          <h2 className="mb-2 flex min-h-[44px] items-center gap-2 text-[1.0625rem]">{text.results}<span className="font-bold text-ink-3">{hits.length}</span></h2>
          {hits.length ? <div className="flex flex-col gap-3">{hits.map(i => <div key={i.id}>{i.node}</div>)}</div> : <p className="rounded-2xl bg-surface-2 p-3 text-ink-2">{text.noMatch}</p>}
        </section>
      ) : sections.filter(s => s.items.length).map(s => {
        const isOpen = !s.fold || open.includes(s.key);
        const shown = s.fold && !all.includes(s.key) ? s.items.slice(0, FIRST) : s.items;
        return (
          <section key={s.key}>
            {s.fold ? (
              <h2 className="mb-2 text-[1.0625rem]">
                <button type="button" onClick={() => toggle(s.key)} aria-expanded={isOpen} className="flex min-h-[44px] w-full items-center gap-2 text-left">
                  {head(s)}<span aria-hidden className={`ml-auto text-ink-3 transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
                </button>
              </h2>
            ) : (
              <h2 className="mb-2 flex min-h-[44px] items-center gap-2 text-[1.0625rem]">{head(s)}{s.live && <span aria-hidden className="ml-auto h-2.5 w-2.5 rounded-full bg-good" />}</h2>
            )}
            {isOpen && <div className="flex flex-col gap-3">
              {shown.map(i => <div key={i.id}>{i.node}</div>)}
              {shown.length < s.items.length && <button type="button" onClick={() => setAll([...all, s.key])} className="btn btn-outline btn-block text-teal-text">{text.showMore.replace("{n}", String(s.items.length - shown.length))}</button>}
            </div>}
          </section>
        );
      })}
    </div>
  );
}
