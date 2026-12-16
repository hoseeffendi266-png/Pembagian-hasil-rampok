"use client";

import { AlertTriangle, Info, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Calculation } from "@/lib/calc";
import { MAX_MONEY } from "@/lib/defaults";
import { groupDigits, rupiah } from "@/lib/format";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        <div className="gold-rule mt-3 w-40" aria-hidden="true" />
        {description && <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Callout({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  const Icon = tone === "error" ? AlertTriangle : Info;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed ${
        tone === "error" ? "border-danger/40 bg-danger/10 text-danger" : "border-warn/30 bg-warn/10 text-warn"
      }`}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function IssueList({ calc, hideInfo }: { calc: Calculation; hideInfo?: boolean }) {
  const issues = calc.issues.filter((i) => !(hideInfo && i.level === "info"));
  if (issues.length === 0) return null;
  return (
    <div className="mb-5 grid gap-2">
      {issues.map((i, idx) => (
        <Callout key={idx} tone={i.level}>
          {i.message}
        </Callout>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-panel2 text-muted">
        <Icon className="size-6" />
      </span>
      <h3 className="mt-4 font-display text-lg font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Angka Rupiah yang beranimasi halus saat nilainya berubah. */
export function AnimatedNumber({ value, className = "" }: { value: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const current = useRef(value);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
    if (reduce || current.current === value) {
      current.current = value;
      setShown(value);
      return;
    }
    const from = current.current;
    const start = performance.now();
    const duration = 420;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = Math.round(from + (value - from) * eased);
      current.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <span className={`num ${className}`}>{rupiah(shown)}</span>;
}

export function MoneyInput({
  value,
  onChange,
  id,
  placeholder = "0",
  className = "",
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  id?: string;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-muted">Rp</span>
      <input
        id={id}
        aria-label={ariaLabel}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        className={`field num pl-10 ${className}`}
        value={value > 0 ? groupDigits(value) : ""}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 13);
          onChange(digits ? Math.min(MAX_MONEY, Number(digits)) : 0);
        }}
      />
    </div>
  );
}

export function Badge({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "muted" | "warn" | "danger" }) {
  const cls = tone === "accent" ? "bg-accent/15 text-accent" : tone === "warn" ? "bg-warn/15 text-warn" : tone === "danger" ? "bg-danger/15 text-danger" : "bg-panel2 text-muted";
  return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

/** Dialog sederhana: Esc dan klik di luar menutup. Konten diberi form/tombolnya sendiri. */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className={`pop my-auto w-full ${wide ? "max-w-2xl" : "max-w-md"} rounded-2xl border border-line bg-panel p-5 shadow-2xl sm:p-6`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="modal-title" className="font-display text-lg font-semibold">
            {title}
          </h2>
          <button type="button" className="btn-icon -mr-2 -mt-1" aria-label="Tutup" onClick={onClose}>
            <X className="size-4" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
