"use client";

import { Delete } from "lucide-react";
import { useEffect, useReducer } from "react";
import { PIN_LENGTH, pinReducer } from "@/lib/pin";

/** Keadaan PIN + dukungan papan ketik fisik (angka, Backspace, Enter). PIN hanya hidup di memori komponen. */
export function usePinInput(active: boolean, onEnter?: () => void) {
  const [pin, dispatch] = useReducer(pinReducer, "");
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || t?.tagName === "INPUT" || t?.tagName === "TEXTAREA") return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        dispatch({ type: "digit", digit: e.key });
      } else if (e.key === "Backspace") {
        e.preventDefault();
        dispatch({ type: "back" });
      } else if (e.key === "Enter" && onEnter && t?.tagName !== "BUTTON") {
        onEnter();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [active, onEnter]);
  return { pin, dispatch };
}

/** Empat lingkaran. Angka tidak pernah ditampilkan. */
export function PinDots({ length, error }: { length: number; error?: boolean }) {
  return (
    <div className={`flex justify-center gap-4 ${error ? "pin-shake" : ""}`} role="img" aria-label={`PIN: ${length} dari ${PIN_LENGTH} digit terisi`}>
      {Array.from({ length: PIN_LENGTH }, (_, i) => (
        <span
          key={`${i}-${i < length ? "on" : "off"}`}
          aria-hidden="true"
          className={`size-4 rounded-full border-2 transition-colors ${i < length ? "pin-dot-on border-[var(--lg-accent)] bg-[var(--lg-accent)]" : "border-[var(--lg-dot)] bg-transparent"}`}
        />
      ))}
    </div>
  );
}

const key =
  "grid h-14 min-h-12 cursor-pointer select-none place-items-center rounded-2xl bg-[var(--lg-key)] text-xl font-semibold text-[var(--lg-text)] transition-[background-color,transform] duration-100 hover:bg-[var(--lg-key-hover)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 max-[380px]:h-12";

/** 1 2 3 / 4 5 6 / 7 8 9 / ⌫ 0 */
export function Keypad({ onDigit, onBack, disabled }: { onDigit: (d: string) => void; onBack: () => void; disabled?: boolean }) {
  return (
    <div className="mx-auto grid w-full max-w-[17rem] grid-cols-3 gap-3" role="group" aria-label="Papan angka PIN">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
        <button key={d} type="button" className={key} disabled={disabled} onClick={() => onDigit(d)} aria-label={d}>
          {d}
        </button>
      ))}
      <button type="button" className={key} disabled={disabled} onClick={onBack} aria-label="Hapus digit terakhir">
        <Delete className="size-6" aria-hidden="true" />
      </button>
      <button type="button" className={key} disabled={disabled} onClick={() => onDigit("0")} aria-label="0">
        0
      </button>
    </div>
  );
}
