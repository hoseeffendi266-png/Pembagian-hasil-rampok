import type { CSSProperties } from "react";

/**
 * Uang jatuh pelan, murni CSS (tanpa JavaScript). Nilainya tetap (bukan acak) supaya
 * server dan browser menghasilkan HTML yang sama. Disembunyikan otomatis bila Reduce Motion aktif.
 * Pakai hanya di area hero/login, di dalam elemen `relative overflow-hidden`.
 */
const BILLS = [
  { x: 4, w: 34, o: 0.2, r: -18, d: 19, delay: -2, sway: 26 },
  { x: 13, w: 52, o: 0.12, r: 24, d: 26, delay: -14, sway: -34 },
  { x: 22, w: 28, o: 0.22, r: 8, d: 17, delay: -9, sway: 20 },
  { x: 33, w: 44, o: 0.14, r: -30, d: 24, delay: -20, sway: -22 },
  { x: 44, w: 30, o: 0.2, r: 16, d: 20, delay: -5, sway: 30 },
  { x: 53, w: 56, o: 0.1, r: -8, d: 29, delay: -17, sway: -40 },
  { x: 62, w: 36, o: 0.18, r: 30, d: 18, delay: -11, sway: 24 },
  { x: 71, w: 26, o: 0.22, r: -22, d: 16, delay: -3, sway: -18 },
  { x: 79, w: 48, o: 0.13, r: 12, d: 25, delay: -22, sway: 36 },
  { x: 87, w: 32, o: 0.2, r: -12, d: 21, delay: -8, sway: -26 },
  { x: 93, w: 42, o: 0.12, r: 20, d: 27, delay: -15, sway: 18 },
  { x: 28, w: 38, o: 0.1, r: -26, d: 30, delay: -25, sway: 28 },
];

export function MoneyRain({ count = 10 }: { count?: number }) {
  return (
    <div className="rain" aria-hidden="true">
      {BILLS.slice(0, count).map((b, i) => (
        <span
          key={i}
          className="bill"
          style={{ "--x": `${b.x}%`, "--w": `${b.w}px`, "--o": b.o, "--r": `${b.r}deg`, "--d": `${b.d}s`, "--delay": `${b.delay}s`, "--sway": `${b.sway}px` } as CSSProperties}
        />
      ))}
    </div>
  );
}
