"use client";

import { useEffect, useState } from "react";

const KEY = "rampokan:motion";

/** Saklar "Kurangi animasi". Menonaktifkan animasi uang dan transisi di seluruh aplikasi. */
export function MotionToggle({ className = "" }: { className?: string }) {
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(document.documentElement.dataset.motion === "reduce"), []);
  const toggle = () => {
    const next = !reduced;
    setReduced(next);
    if (next) document.documentElement.dataset.motion = "reduce";
    else delete document.documentElement.dataset.motion;
    try {
      localStorage.setItem(KEY, next ? "reduce" : "full");
    } catch {
      /* penyimpanan diblokir: pengaturan hanya berlaku sampai halaman ditutup */
    }
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={reduced}
      onClick={toggle}
      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-1 py-1 text-left text-xs text-muted transition-colors hover:text-fg ${className}`}
    >
      <span>Kurangi animasi</span>
      <span className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${reduced ? "border-accent bg-accent/25" : "border-line bg-panel2"}`}>
        <span className={`absolute top-0.5 size-3.5 rounded-full transition-all ${reduced ? "left-[18px] bg-accent" : "left-0.5 bg-muted"}`} />
      </span>
    </button>
  );
}
