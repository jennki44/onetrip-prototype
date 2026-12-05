"use client";
import { useSyncExternalStore, type ReactNode } from "react";

export type TripSection = { key: string; icon: string; label: string; count: number; pinned?: boolean; content: ReactNode };

const KEY = "onetrip-trip-sections";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); window.addEventListener("storage", l); return () => { listeners.delete(l); window.removeEventListener("storage", l); }; };

/** Your trips headings. A pinned section (on now) is always open; the others fold open on tap. Open/closed is remembered on this device. */
export function TripSections({ sections, defaultOpen }: { sections: TripSection[]; defaultOpen: string[] }) {
  // Saved choice lives in localStorage; the server render (and first visit) uses defaultOpen.
  const saved = useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(KEY); } catch { return null; } }, () => null);
  let open = defaultOpen;
  try { if (saved) open = JSON.parse(saved) as string[]; } catch { /* bad value: use default */ }
  const toggle = (k: string) => {
    const next = open.includes(k) ? open.filter(x => x !== k) : [...open, k];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
    listeners.forEach(l => l());
  };
  return (
    <div className="flex flex-col gap-4">
      {sections.map(s => {
        const isOpen = s.pinned || open.includes(s.key);
        return (
          <section key={s.key}>
            {s.pinned ? (
              <h2 className="mb-2 flex items-center gap-2 text-[1.0625rem]"><span>{s.icon}</span><span className="flex-1">{s.label} ({s.count})</span><span aria-hidden className="h-2.5 w-2.5 rounded-full bg-good" /></h2>
            ) : (
              <h2 className="mb-2 text-[1.0625rem]">
                <button type="button" onClick={() => toggle(s.key)} aria-expanded={isOpen} className="flex min-h-[44px] w-full items-center gap-2 text-left">
                  <span>{s.icon}</span><span className="flex-1">{s.label} ({s.count})</span>
                  <span aria-hidden className={`text-ink-3 transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
                </button>
              </h2>
            )}
            {isOpen && <div className="flex flex-col gap-3">{s.content}</div>}
          </section>
        );
      })}
    </div>
  );
}
