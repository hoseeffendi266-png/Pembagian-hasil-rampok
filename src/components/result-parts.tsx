"use client";

import { CheckCircle2, FileText, Loader2, Save, Table2, Wrench } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { Calculation } from "@/lib/calc";
import { exportCsv, exportPdf } from "@/lib/export";
import { formatDateTime, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Heist } from "@/lib/types";
import { useFeedback } from "./feedback";
import { Badge } from "./ui";

/** Batang proporsi: ke mana total hasil rampokan pergi (penggantian alat, bagian peserta). */
export function FlowBar({ calc }: { calc: Calculation }) {
  const total = calc.gross;
  const parts = [
    { key: "alat", label: "Penggantian alat", value: calc.totalReimbursement, color: "#1c8f55" },
    { key: "bagi", label: "Dibagi ke peserta", value: Math.max(0, calc.distributable), color: "#3ddc84" },
  ];
  return (
    <div>
      <div className="flex h-3.5 w-full gap-0.5 overflow-hidden rounded-full bg-panel2" role="img" aria-label="Proporsi uang kotor">
        {total > 0 &&
          parts
            .filter((p) => p.value > 0)
            .map((p) => (
              <div key={p.key} className="h-full transition-[width] duration-500 ease-out" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
            ))}
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {parts.map((p) => (
          <div key={p.key} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
            <div className="min-w-0">
              <dt className="text-xs text-muted">{p.label}</dt>
              <dd className="num font-medium">
                {rupiah(p.value)}
                {total > 0 && <span className="ml-1.5 text-xs font-normal text-muted">{Math.round((p.value / total) * 100)}%</span>}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Indikator status pembagian uang: hijau = sudah dibagikan, abu-abu = belum. */
export function StatusLabel({ paid, paidAt }: { paid: boolean; paidAt: string | null }) {
  return (
    <span className="inline-flex items-start gap-2">
      <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${paid ? "bg-accent ring-4 ring-accent/20" : "bg-muted/50"}`} />
      <span className="min-w-0">
        <span className={`block text-sm font-medium ${paid ? "text-accent" : "text-muted"}`}>{paid ? "Sudah Dibagikan" : "Belum Dibagikan"}</span>
        {paid && paidAt && <span className="num block text-xs text-muted">{formatDateTime(paidAt)}</span>}
      </span>
    </span>
  );
}

/** Tabel hasil. Bila `heist` diberikan, kolom Status ditampilkan (hanya baca; checklist ada di halaman Hasil Pembagian). */
export function ResultTable({ calc, heist }: { calc: Calculation; heist?: Heist }) {
  const paidById = heist ? new Map(heist.participants.map((p) => [p.id, p.paidAt])) : null;
  if (!calc.isValid) {
    return (
      <div className="card px-5 py-8 text-center text-sm text-muted">
        Tabel pembagian belum dapat ditampilkan karena perhitungan belum valid. Perbaiki peringatan di atas terlebih dahulu.
      </div>
    );
  }
  const shareTotal = calc.rows.reduce((s, r) => s + r.share, 0);
  return (
    <div className="card overflow-hidden">
      <div className="scroll-x">
        <table className={`w-full text-sm ${paidById ? "min-w-[44rem]" : "min-w-[34rem]"}`}>
          <thead>
            <tr className="border-b border-line text-left text-muted">
              <th className="w-12 px-4 py-3 font-medium">No</th>
              <th className="px-4 py-3 font-medium">Nama Peserta</th>
              <th className="px-4 py-3 text-right font-medium">Bagian Hasil</th>
              <th className="px-4 py-3 text-right font-medium">Penggantian Alat</th>
              <th className="px-4 py-3 text-right font-medium">Total Diterima</th>
              {paidById && <th className="px-4 py-3 font-medium">Status</th>}
            </tr>
          </thead>
          <tbody>
            {calc.rows.map((r, i) => (
              <tr key={r.participantId} className="border-b border-line/60 last:border-0">
                <td className="num px-4 py-3 text-muted">{i + 1}</td>
                <td className="px-4 py-3">
                  <span className="font-medium">{r.name}</span>
                  {r.hasPurchases && (
                    <span className="ml-2 align-middle">
                      <Badge>
                        <Wrench className="size-3" /> Beli alat
                      </Badge>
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
                {paidById && (
                  <td className="px-4 py-3">
                    <StatusLabel paid={paidById.get(r.participantId) != null} paidAt={paidById.get(r.participantId) ?? null} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {calc.rows.length > 0 && (
            <tfoot>
              <tr className="border-t border-line bg-panel2/60 font-medium">
                <td className="px-4 py-3" />
                <td className="px-4 py-3">Total</td>
                <td className="num px-4 py-3 text-right">{rupiah(shareTotal)}</td>
                <td className="num px-4 py-3 text-right">{rupiah(calc.totalReimbursement)}</td>
                <td className="num px-4 py-3 text-right text-accent">{rupiah(calc.totalPaidOut)}</td>
                {paidById && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {calc.rows.length === 0 && (
        <p className="px-5 py-8 text-center text-sm text-muted">
          Belum ada peserta. <Link href="/peserta" className="text-accent underline-offset-2 hover:underline">Tambah peserta</Link>
        </p>
      )}
    </div>
  );
}

export function PurchaseTable({
  calc,
  actions,
}: {
  calc: Calculation;
  actions?: (id: string) => ReactNode;
}) {
  if (calc.purchaseLines.length === 0) return null;
  const qty = calc.purchaseLines.reduce((s, l) => s + l.quantity, 0);
  return (
    <div className="card overflow-hidden">
      <div className="scroll-x">
        <table className="w-full min-w-[48rem] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-muted">
              <th className="px-4 py-3 font-medium">Pembeli</th>
              <th className="px-4 py-3 font-medium">Alat</th>
              <th className="px-4 py-3 text-right font-medium">Jml</th>
              <th className="px-4 py-3 text-right font-medium">Harga Bersih</th>
              <th className="px-4 py-3 text-right font-medium">Uang Kotor Dibutuhkan</th>
              <th className="px-4 py-3 text-right font-medium">Total Bersih</th>
              <th className="px-4 py-3 text-right font-medium">Penggantian (Kotor)</th>
              {actions && <th className="w-24 px-2 py-3" />}
            </tr>
          </thead>
          <tbody>
            {calc.purchaseLines.map((l) => (
              <tr key={l.id} className="border-b border-line/60 last:border-0">
                <td className="px-4 py-3 font-medium">{l.buyerName}</td>
                <td className="px-4 py-3">{l.toolName}</td>
                <td className="num px-4 py-3 text-right">{l.quantity}</td>
                <td className="num px-4 py-3 text-right">{rupiah(l.unitPrice)}</td>
                <td className="num px-4 py-3 text-right">{rupiah(l.unitGross)}</td>
                <td className="num px-4 py-3 text-right text-muted">{rupiah(l.totalPrice)}</td>
                <td className="num px-4 py-3 text-right font-medium text-accent">{rupiah(l.reimbursement)}</td>
                {actions && <td className="px-2 py-2 text-right">{actions(l.id)}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line bg-panel2/60 font-medium">
              <td className="px-4 py-3" colSpan={2}>
                Total
              </td>
              <td className="num px-4 py-3 text-right">{qty}</td>
              <td />
              <td />
              <td className="num px-4 py-3 text-right text-muted">{rupiah(calc.toolCostNet)}</td>
              <td className="num px-4 py-3 text-right text-accent">{rupiah(calc.totalReimbursement)}</td>
              {actions && <td />}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/** Rincian langkah demi langkah agar semua peserta dapat memeriksa angkanya. */
export function Breakdown({ heist, calc }: { heist: Heist; calc: Calculation }) {
  const names = new Map(heist.participants.map((p) => [p.id, p.name]));
  const steps: { title: string; formula: string; result: string }[] = [
    { title: "Total hasil rampokan (uang kotor)", formula: "Dimasukkan manual, tanpa potongan", result: rupiah(calc.gross) },
    {
      title: "Total penggantian alat (uang kotor)",
      formula:
        calc.purchaseLines.length === 0
          ? "Tidak ada pembelian alat"
          : calc.purchaseLines.map((l) => `${l.quantity} × ${rupiah(l.unitGross)} (${l.toolName}, bersih ${rupiah(l.unitPrice)} ÷ ${String((100 - calc.washPercent) / 100).replace(".", ",")})`).join(" + "),
      result: rupiah(calc.totalReimbursement),
    },
    {
      title: "Sisa pembagian",
      formula: `${rupiah(calc.gross)} − ${rupiah(calc.totalReimbursement)}`,
      result: rupiah(calc.distributable),
    },
  ];
  if (calc.isValid) {
    steps.push({
      title: "Bagian hasil per orang",
      formula: `${rupiah(calc.distributable)} ÷ ${calc.participantCount} peserta`,
      result: rupiah(calc.baseShare),
    });
  }

  return (
    <div className="card p-5 sm:p-6">
      <ol className="divide-y divide-line">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-start gap-4 py-3.5 first:pt-0">
            <span className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-panel2 text-xs text-muted">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{s.title}</p>
              <p className="num mt-0.5 break-words text-sm text-muted">{s.formula}</p>
            </div>
            <p className="num shrink-0 text-right font-semibold">{s.result}</p>
          </li>
        ))}
      </ol>

      {calc.isValid && calc.remainder > 0 && (
        <p className="mt-4 rounded-xl bg-panel2 px-4 py-3 text-sm text-muted">
          Sisa pembulatan <span className="num text-fg">{rupiah(calc.remainder)}</span> dibagikan Rp1 kepada {calc.remainder} peserta (dipilih acak
          tetap berdasarkan id rampokan, bukan selalu urutan teratas):{" "}
          <span className="text-fg">{calc.remainderRecipients.map((id) => names.get(id)).join(", ")}</span>.
        </p>
      )}

      {calc.isValid && (
        <p className={`mt-4 flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${calc.isBalanced ? "bg-accent/10 text-accent" : "bg-danger/10 text-danger"}`}>
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span className="num">
            Verifikasi: total bagian hasil + penggantian alat = {rupiah(calc.totalPaidOut)}, {calc.isBalanced ? "sama dengan" : "TIDAK sama dengan"} total hasil rampokan{" "}
            {rupiah(calc.gross)}.
          </span>
        </p>
      )}
    </div>
  );
}

export function SaveButton({ className = "btn btn-primary" }: { className?: string }) {
  const { saveDraft, isSaved, dirty } = useStore();
  const { toast } = useFeedback();
  const label = isSaved ? "Simpan perubahan" : "Simpan ke riwayat";
  return (
    <button
      className={className}
      disabled={isSaved && !dirty}
      onClick={() => {
        const r = saveDraft();
        if (!r.ok) return toast(r.error, "error");
        toast(isSaved ? "Perubahan disimpan ke riwayat." : "Tersimpan ke riwayat.");
      }}
    >
      <Save className="size-4" />
      {isSaved && !dirty ? "Tersimpan" : label}
    </button>
  );
}

export function ExportButtons({ heist, calc }: { heist: Heist; calc: Calculation }) {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const disabled = !calc.isValid;
  return (
    <>
      <button className="btn btn-ghost" disabled={disabled} title={disabled ? "Perhitungan belum valid" : "Unduh CSV"} onClick={() => exportCsv(heist, calc)}>
        <Table2 className="size-4" /> CSV
      </button>
      <button
        className="btn btn-ghost"
        disabled={disabled || busy}
        title={disabled ? "Perhitungan belum valid" : "Unduh PDF"}
        onClick={async () => {
          setBusy(true);
          try {
            await exportPdf(heist, calc);
          } catch {
            toast("Gagal membuat PDF.", "error");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />} PDF
      </button>
    </>
  );
}

