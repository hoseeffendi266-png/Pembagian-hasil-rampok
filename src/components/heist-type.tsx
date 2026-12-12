"use client";

import { Building2, Check, Dices, Landmark, Waves, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { HEIST_TYPE_LIST, HEIST_TYPES, slotsLeft } from "@/lib/heist-types";
import { useStore } from "@/lib/store";
import type { HeistType } from "@/lib/types";
import { useFeedback } from "./feedback";
import { Callout } from "./ui";

const ICONS: Record<HeistType, LucideIcon> = {
  paleto: Landmark,
  pacific: Waves,
  "maze-bank": Building2,
  casino: Dices,
};

/** Pilihan jenis heist (wajib) dalam bentuk kartu, lengkap dengan info batas peserta. */
export function HeistTypePicker() {
  const { draft, setHeistType } = useStore();
  const { toast } = useFeedback();
  const count = draft.participants.length;

  const choose = (type: HeistType) => {
    if (draft.type === type) return;
    const r = setHeistType(type);
    if (!r.ok) {
      toast(r.error, "error");
      return;
    }
    toast(`Jenis heist: ${HEIST_TYPES[type].label}. Maksimal ${HEIST_TYPES[type].max} peserta.`);
  };

  return (
    <section className="card p-6" aria-labelledby="heist-type-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="heist-type-title" className="font-display text-lg font-semibold">
          Jenis heist
        </h2>
        {!draft.type && <span className="text-sm font-medium text-warn">Wajib dipilih</span>}
      </div>
      <p className="mt-1 text-sm text-muted">Jenis heist menentukan batas maksimal peserta. Pembagian baru dihitung setelah jenis dipilih.</p>

      <div role="radiogroup" aria-label="Jenis heist" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {HEIST_TYPE_LIST.map((t) => {
          const Icon = ICONS[t.id];
          const selected = draft.type === t.id;
          const over = count > t.max;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-disabled={over}
              onClick={() => choose(t.id)}
              className={`relative flex min-h-[7.5rem] cursor-pointer flex-col gap-3 rounded-2xl border p-4 text-left transition-colors ${
                selected ? "border-accent bg-accent/10" : over ? "border-line bg-panel2/50 opacity-70" : "border-line bg-panel2 hover:border-muted/60"
              }`}
            >
              {selected && (
                <span className="absolute right-3 top-3 grid size-5 place-items-center rounded-full bg-accent text-canvas">
                  <Check className="size-3.5" strokeWidth={3} />
                </span>
              )}
              <span className={`grid size-10 place-items-center rounded-xl ${selected ? "bg-accent text-canvas" : "bg-panel text-muted"}`}>
                <Icon className="size-5" />
              </span>
              <span>
                <span className="block font-display text-lg font-semibold leading-tight">{t.label}</span>
                <span className="mt-0.5 block text-sm text-muted">Maksimal {t.max} peserta</span>
                <span className={`num mt-1 block text-xs ${over ? "font-medium text-danger" : "text-muted"}`}>
                  Terdaftar {count}/{t.max}
                  {over && ` · kurangi ${count - t.max}`}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <SlotInfo />
    </section>
  );
}

/** Jumlah peserta saat ini, maksimal, dan sisa slot untuk jenis heist yang dipilih. */
export function SlotInfo() {
  const { draft } = useStore();
  const count = draft.participants.length;
  const info = draft.type ? HEIST_TYPES[draft.type] : null;

  if (!info) {
    return <p className="mt-4 rounded-xl bg-panel2 px-4 py-3 text-sm text-muted">Pilih jenis heist untuk menetapkan batas maksimal peserta.</p>;
  }

  const left = slotsLeft(draft.type, count) ?? 0;
  const over = count > info.max;
  const full = count === info.max;
  const pct = Math.min(100, (count / info.max) * 100);

  return (
    <div className="mt-4">
      <dl className="grid grid-cols-3 gap-3 rounded-xl bg-panel2 px-4 py-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Peserta saat ini</dt>
          <dd className="num mt-0.5 text-lg font-semibold">{count}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Maksimal peserta</dt>
          <dd className="num mt-0.5 text-lg font-semibold">{info.max}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Sisa slot</dt>
          <dd className={`num mt-0.5 text-lg font-semibold ${over ? "text-danger" : full ? "text-warn" : "text-accent"}`}>{left}</dd>
        </div>
      </dl>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-panel2"
        role="progressbar"
        aria-label={`Slot peserta ${info.label}`}
        aria-valuemin={0}
        aria-valuemax={info.max}
        aria-valuenow={Math.min(count, info.max)}
      >
        <div className={`h-full rounded-full transition-[width] duration-300 ${over ? "bg-danger" : full ? "bg-warn" : "bg-accent"}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="num mt-2 text-xs text-muted">
        {info.label}: {count}/{info.max} peserta
      </p>
      {full && (
        <div className="mt-3">
          <Callout tone="info">Batas maksimal peserta {info.label} sudah tercapai ({info.max}/{info.max}). Peserta baru tidak bisa ditambahkan.</Callout>
        </div>
      )}
      {over && (
        <div className="mt-3">
          <Callout tone="error">
            Peserta ({count}) melebihi batas {info.label} ({info.max} orang). Kurangi {count - info.max} peserta di{" "}
            <Link href="/peserta" className="underline">
              halaman Peserta
            </Link>{" "}
            atau pilih jenis heist lain.
          </Callout>
        </div>
      )}
    </div>
  );
}
