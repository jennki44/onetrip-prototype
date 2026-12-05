"use client";
import { useState } from "react";
import { zip } from "fflate";

export type ZipPhoto = { url: string; name: string };
type Labels = { downloadAll: string; zipping: string; failed: string };

/** Fetch every photo, zip them in the browser and download one file. A photo that fails is skipped and counted. */
export function PhotoZip({ photos, fileName, labels, className = "btn btn-outline w-full" }: { photos: ZipPhoto[]; fileName: string; labels: Labels; className?: string }) {
  const [busy, setBusy] = useState<number | null>(null); const [failed, setFailed] = useState(0);
  if (!photos.length) return null;
  const run = async () => {
    setBusy(0); setFailed(0);
    const files: Record<string, Uint8Array> = {}; const used = new Set<string>(); let bad = 0, done = 0;
    await Promise.all(photos.map(async (p, i) => {
      try {
        const r = await fetch(p.url); if (!r.ok) throw new Error(String(r.status));
        let name = (p.name || `photo-${i + 1}.jpg`).replace(/[\\/:*?"<>|]/g, "_");
        if (!/\.\w{2,5}$/.test(name)) name += ".jpg";
        while (used.has(name)) name = name.replace(/(\.\w+)$/, `-${i + 1}$1`);
        used.add(name); files[name] = new Uint8Array(await r.arrayBuffer());
      } catch { bad++; }
      setBusy(++done);
    }));
    setFailed(bad);
    if (!Object.keys(files).length) { setBusy(null); return; }
    // Photos are already compressed, so store them as-is (level 0): much faster on phones.
    zip(files, { level: 0 }, (err, data) => {
      setBusy(null); if (err) { setFailed(photos.length); return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data as BlobPart], { type: "application/zip" }));
      a.download = `${fileName.replace(/[\\/:*?"<>|]/g, "_")}.zip`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    });
  };
  return (
    <div>
      <button type="button" onClick={run} disabled={busy !== null} className={className}>
        {busy !== null ? labels.zipping.replace("{n}", String(busy)).replace("{total}", String(photos.length)) : labels.downloadAll}
      </button>
      {failed > 0 && <p role="alert" className="mt-2 text-[0.875rem] font-bold text-warn">{labels.failed.replace("{n}", String(failed))}</p>}
    </div>
  );
}
