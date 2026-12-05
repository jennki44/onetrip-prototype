"use client";

/** Photos taken with OneTRIP's camera are not put in the phone's album. This opens the Share sheet ("Save image"), or downloads on desktop. */
export async function saveToPhone(files: File[]) {
  if (!files.length) return;
  try {
    if (typeof navigator.canShare === "function" && navigator.canShare({ files })) { await navigator.share({ files }); return; }
  } catch (e) { if (e instanceof DOMException && e.name === "AbortError") return; /* else fall back to download */ }
  for (const f of files) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name || "photo.jpg";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
}

export function SaveToPhone({ files, label, className = "btn btn-sm btn-outline" }: { files: File[]; label: string; className?: string }) {
  if (!files.length) return null;
  return <button type="button" onClick={() => saveToPhone(files)} className={className}>{label}</button>;
}
