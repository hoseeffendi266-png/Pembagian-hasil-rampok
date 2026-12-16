"use client";

import { CheckCheck, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Calculation } from "@/lib/calc";
import { percentId, rupiah } from "@/lib/format";
import { matchesFilter, summarizePayout, type PayFilter } from "@/lib/payout";
import { useStore } from "@/lib/store";
import type { Heist } from "@/lib/types";
import { useFeedback } from "./feedback";
import { ResultTable, StatusLabel } from "./result-parts";
import { AnimatedNumber, Badge, Callout } from "./ui";

/** Ringkasan status pembagian uang + progress bar. Tampil hanya bila pembagian valid. */
export function PayoutSummary({ heist, calc, compact = false }: { heist: Heist; calc: Calculation; compact?: boolean }) {
  if (!calc.isValid || heist.participants.length === 0) return null;
  const s = summarizePayout(heist, calc);
  const items: { label: string; value: number; money?: boolean; tone?: string }[] = [
    { label: "Total peserta", value: s.total },
    { label: "Sudah menerima", value: s.paidCount, tone: "text-emerald" },
    { label: "Belum menerima", value: s.unpaidCount },
    { label: "Uang sudah dibagikan", value: s.paidAmount, money: true, tone: "text-emerald" },
    { label: "Uang belum dibagikan", value: s.unpaidAmount, money: true },
  ];
  return (
    <section className="card mb-8 p-6" aria-labelledby={`payout-title-${compact ? "c" : "f"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={`payout-title-${compact ? "c" : "f"}`} className="font-display text-lg font-semibold">
          Status pembagian uang
        </h2>
        {compact && (
          <Link href="/hasil" className="text-sm text-accent underline-offset-2 hover:underline">
            Kelola checklist
          </Link>
        )}
      </div>

      <p className="mt-2 text-sm">
        <span className="num font-semibold">
          {s.paidCount} dari {s.total}
        </span>{" "}
        peserta sudah menerima uang.
      </p>
      <div
        className="mt-3 h-3 overflow-hidden rounded-full bg-panel2"
        role="progressbar"
        aria-label="Progress pembagian uang"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(s.percent)}
      >
        <div className="h-full rounded-full bg-emerald transition-[width] duration-500 ease-out" style={{ width: `${s.percent}%` }} />
      </div>
      <p className="num mt-2 text-sm text-muted">Progress: {percentId(s.percent)}</p>

      {compact ? (
        <p className="num mt-3 text-sm text-muted">
          Sudah dibagikan <span className="font-medium text-emerald">{rupiah(s.paidAmount)}</span> · belum <span className="font-medium text-fg">{rupiah(s.unpaidAmount)}</span>
        </p>
      ) : (
        <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
          {items.map((it, i) => (
            <div key={it.label} className={`rounded-xl bg-panel2 px-4 py-3 ${i === items.length - 1 ? "col-span-2 lg:col-span-1" : ""}`}>
              <dt className="text-xs text-muted">{it.label}</dt>
              <dd className={`num mt-1 text-lg font-semibold ${it.tone ?? ""}`}>{it.money ? <AnimatedNumber value={it.value} /> : it.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

const FILTERS: { id: PayFilter; label: string }[] = [
  { id: "all", label: "Semua" },
  { id: "paid", label: "Sudah Dibagikan" },
  { id: "unpaid", label: "Belum Dibagikan" },
];

/**
 * Tabel pembagian dengan checklist status pembayaran, tombol kelola checklist, dan filter.
 * Dipakai di Hasil Pembagian (rampokan aktif) dan Detail Riwayat (rampokan tersimpan); keduanya
 * mengubah rampokan dengan id yang sama sehingga status selalu sinkron dan tidak tercampur antar rampokan.
 */
export function PayoutTable({ heist, calc }: { heist: Heist; calc: Calculation }) {
  const { setPaid, setAllPaid } = useStore();
  const { confirm, toast } = useFeedback();
  const [filter, setFilter] = useState<PayFilter>("all");

  if (!calc.isValid) return <ResultTable calc={calc} />;

  const s = summarizePayout(heist, calc);
  const byId = new Map(heist.participants.map((p) => [p.id, p]));
  const staleById = new Map(s.stale.map((x) => [x.participantId, x]));
  const counts: Record<PayFilter, number> = { all: s.total, paid: s.paidCount, unpaid: s.unpaidCount };
  const rows = calc.rows.filter((r) => {
    const p = byId.get(r.participantId);
    return p ? matchesFilter(p, filter) : false;
  });
  const shareTotal = calc.rows.reduce((sum, r) => sum + r.share, 0);

  const toggle = (id: string, name: string, checked: boolean) => {
    setPaid(heist.id, id, checked);
    if (checked && s.paidCount + 1 === s.total) toast("Semua peserta sudah menerima uang.");
    else if (!checked) toast(`Checklist ${name} dibatalkan.`);
  };

  const markAll = () => {
    setAllPaid(heist.id, true);
    toast("Semua peserta ditandai sudah dibagikan.");
  };

  const cancelAll = async () => {
    const yes = await confirm({
      title: "Batalkan semua checklist?",
      message: `Status dan waktu pembagian ${s.paidCount} peserta akan dihapus. Nominal pembagian tidak berubah.`,
      confirmLabel: "Batalkan semua",
      danger: true,
    });
    if (yes) {
      setAllPaid(heist.id, false);
      toast("Semua checklist dibatalkan.");
    }
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={s.unpaidCount === 0} onClick={markAll}>
          <CheckCheck className="size-4" /> Tandai Semua Sudah Dibagikan
        </button>
        <button className="btn btn-ghost" disabled={s.paidCount === 0} onClick={cancelAll}>
          <RotateCcw className="size-4" /> Batalkan Semua Checklist
        </button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter status pembagian">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition-colors ${
              filter === f.id ? "border-accent bg-accent/12 text-accent" : "border-line bg-panel2 text-muted hover:border-muted/60 hover:text-fg"
            }`}
          >
            {f.label}
            <span className="num rounded-md bg-canvas/60 px-1.5 text-xs">{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {s.stale.length > 0 && (
        <div className="mb-4">
          <Callout tone="info">
            Nominal berubah setelah peserta ditandai sudah dibagikan:{" "}
            {s.stale.map((x, i) => (
              <span key={x.participantId} className="num">
                {i > 0 && "; "}
                {x.name} (dicatat {rupiah(x.paidAmount)}, sekarang {rupiah(x.currentTotal)})
              </span>
            ))}
            . Periksa kembali; hapus centang lalu centang ulang untuk memperbarui catatannya.
          </Callout>
        </div>
      )}

      <div className="card overflow-hidden">
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">
            {filter === "paid" ? "Belum ada peserta yang ditandai sudah dibagikan." : "Semua peserta sudah ditandai sudah dibagikan."}
          </p>
        ) : (
          <>
            {/* Tablet & desktop */}
            <div className="scroll-x hidden sm:block">
              <table className="w-full min-w-[44rem] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-muted">
                    <th className="w-12 px-4 py-3 font-medium">No</th>
                    <th className="px-4 py-3 font-medium">Nama Peserta</th>
                    <th className="px-4 py-3 text-right font-medium">Bagian Hasil</th>
                    <th className="px-4 py-3 text-right font-medium">Penggantian Alat</th>
                    <th className="px-4 py-3 text-right font-medium">Total Diterima</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const p = byId.get(r.participantId)!;
                    const paid = p.paidAt !== null;
                    const no = calc.rows.indexOf(r) + 1;
                    return (
                      <tr key={r.participantId} className={`border-b border-line/60 last:border-0 ${paid ? "bg-emerald/[0.06]" : ""}`}>
                        <td className="num px-4 py-3 text-muted">{no}</td>
                        <td className="px-4 py-3">
                          <span className="font-medium">{r.name}</span>
                          {r.hasPurchases && (
                            <span className="ml-2 align-middle">
                              <Badge>Beli alat</Badge>
                            </span>
                          )}
                        </td>
                        <td className="num px-4 py-3 text-right">
                          {rupiah(r.share)}
                          {r.roundingExtra > 0 && (
                            <span className="ml-1 text-xs text-warn" title="Sisa pembulatan Rp1">
                              +1
                            </span>
                          )}
                        </td>
                        <td className={`num px-4 py-3 text-right ${r.reimbursement ? "" : "text-muted"}`}>{r.reimbursement ? rupiah(r.reimbursement) : "-"}</td>
                        <td className="num px-4 py-3 text-right font-semibold text-accent">{rupiah(r.total)}</td>
                        <td className="px-2 py-1.5">
                          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-panel2">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-accent"
                              checked={paid}
                              aria-label={`${r.name}: ${paid ? "sudah" : "belum"} dibagikan`}
                              onChange={(e) => toggle(r.participantId, r.name, e.target.checked)}
                            />
                            <StatusLabel paid={paid} paidAt={p.paidAt} />
                          </label>
                          {staleById.has(r.participantId) && <p className="num px-2 pb-1 text-xs text-warn">Dicatat {rupiah(staleById.get(r.participantId)!.paidAmount)}</p>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-panel2/60 font-medium">
                    <td className="px-4 py-3" />
                    <td className="px-4 py-3">Total</td>
                    <td className="num px-4 py-3 text-right">{rupiah(shareTotal)}</td>
                    <td className="num px-4 py-3 text-right">{rupiah(calc.totalReimbursement)}</td>
                    <td className="num px-4 py-3 text-right text-accent">{rupiah(calc.totalPaidOut)}</td>
                    <td className="num px-4 py-3 text-sm text-muted">
                      {s.paidCount}/{s.total} dibagikan
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Smartphone: satu kartu per peserta, checkbox besar di bawah nominal */}
            <ul className="divide-y divide-line sm:hidden">
              {rows.map((r) => {
                const p = byId.get(r.participantId)!;
                const paid = p.paidAt !== null;
                const no = calc.rows.indexOf(r) + 1;
                return (
                  <li key={r.participantId} className={`px-4 py-4 ${paid ? "bg-emerald/[0.06]" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                          <span className="num text-muted">{no}.</span>
                          <span className="truncate">{r.name}</span>
                          {r.hasPurchases && <Badge>Beli alat</Badge>}
                        </p>
                        <p className="num mt-1 text-xs text-muted">
                          Bagian {rupiah(r.share)}
                          {r.roundingExtra > 0 && <span className="ml-1 text-warn">+1</span>}
                          {r.reimbursement > 0 && <> + alat {rupiah(r.reimbursement)}</>}
                        </p>
                      </div>
                      <p className="num shrink-0 text-right text-lg font-semibold text-accent">{rupiah(r.total)}</p>
                    </div>
                    <label className="mt-3 flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-line bg-panel2 px-3 py-3">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-5 shrink-0 cursor-pointer accent-accent"
                        checked={paid}
                        aria-label={`${r.name}: ${paid ? "sudah" : "belum"} dibagikan`}
                        onChange={(e) => toggle(r.participantId, r.name, e.target.checked)}
                      />
                      <StatusLabel paid={paid} paidAt={p.paidAt} />
                    </label>
                    {staleById.has(r.participantId) && <p className="num mt-2 text-xs text-warn">Nominal berubah. Dicatat {rupiah(staleById.get(r.participantId)!.paidAmount)}</p>}
                  </li>
                );
              })}
              <li className="num flex items-center justify-between bg-panel2/60 px-4 py-3 text-sm font-medium">
                <span>Total ({s.paidCount}/{s.total} dibagikan)</span>
                <span className="text-accent">{rupiah(calc.totalPaidOut)}</span>
              </li>
            </ul>
          </>
        )}
      </div>
      {filter !== "all" && rows.length > 0 && (
        <p className="mt-2 text-xs text-muted">
          Menampilkan {rows.length} dari {s.total} peserta. Total di bawah tetap untuk semua peserta.
        </p>
      )}
    </div>
  );
}
