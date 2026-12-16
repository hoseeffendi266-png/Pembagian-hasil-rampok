import type { ReactNode } from "react";
import { MoneyRain } from "./money-rain";

/**
 * Banner utama dashboard: foto brankas (gelap, dikaburkan gradien), uang jatuh pelan,
 * dan konten di atasnya. Tinggi tetap lewat min-h agar tidak ada layout shift.
 */
export function Hero({ children, image = "vault-door", rain = true, art }: { children: ReactNode; image?: "vault-door" | "money-stacks"; rain?: boolean; art?: string }) {
  return (
    <section className="relative isolate overflow-hidden rounded-3xl border border-line bg-panel">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/images/${image}.webp`} alt="" width={1080} height={image === "vault-door" ? 590 : 616} loading="lazy" decoding="async" className="absolute inset-0 -z-10 size-full object-cover object-center opacity-[0.62]" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-canvas via-canvas/65 to-transparent" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-canvas/55 to-transparent" />
      {rain && <MoneyRain />}
      <div className="relative z-10 flex min-h-56 flex-col justify-between gap-6 p-6 sm:p-9">{children}</div>
      {art && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={art} alt="" width={120} height={120} loading="lazy" decoding="async" className="pointer-events-none absolute bottom-5 right-5 z-10 hidden size-24 opacity-90 drop-shadow-[0_8px_20px_rgba(0,0,0,0.7)] sm:block" />
      )}
    </section>
  );
}
