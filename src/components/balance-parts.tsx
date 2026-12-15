"use client";

import { Check, PiggyBank } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge, EmptyState, Modal } from "@/components/ui";
import { HISTORY_FILTERS, LEDGER_KIND_LABEL, WITHDRAWAL_STATUS_LABEL, type WithdrawalStatus } from "@/lib/balance";
import type { Row } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";

export function WithdrawalBadge({ status }: { status: string }) {
  const s = status as WithdrawalStatus;
  const label = WITHDRAWAL_STATUS_LABEL[s] ?? status;
  if (s === "paid") return <Badge tone="accent"><Check className="size-3" /> {label}</Badge>;
  if (s === "approved") return <Badge tone="accent">{label}</Badge>;
  if (s === "rejected") return <Badge tone="danger">{label}</Badge>;
  return <Badge tone="warn">{label}</Badge>;
}

/** Hapus #hash tanpa memuat ulang halaman dan beri tahu menu agar sorotannya ikut berubah. */
export function clearHash() {
  if (!window.location.hash) return;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function Stat({ label, value, tone, hint }: { label: string; value: ReactNode; tone?: "accent" | "warn" | "danger"; hint?: ReactNode }) {
  const color = tone === "accent" ? "text-accent" : tone === "warn" ? "text-warn" : tone === "danger" ? "text-danger" : "";
  return (
    <div className="card p-4 sm:p-5">
      <p className="text-xs text-muted sm:text-sm">{label}</p>
      <p className={`num mt-1 font-display text-xl font-bold sm:text-2xl ${color}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

/**
 * Riwayat keuangan satu member (hasil fungsi pb_history): tanggal, jenis, heist, alasan, masuk, keluar,
 * saldo setelah transaksi, status. Withdrawal yang belum selesai tampil dengan nominal "diminta" tanpa mengubah saldo.
 */
export function HistoryTable({ rows, loading, emptyText }: { rows: Row[]; loading?: boolean; emptyText?: string }) {
  const [filter, setFilter] = useState<string>("");
  const list = filter ? rows.filter((r) => LEDGER_KIND_LABEL[r.kind] === filter) : rows;
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter jenis transaksi">
        {["", ...HISTORY_FILTERS].map((f) => (
          <button key={f || "all"} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1 text-xs ${filter === f ? "border-accent bg-accent/12 text-accent" : "border-line text-muted hover:text-fg"}`}>
            {f || "Semua"}
          </button>
        ))}
      </div>
      {loading ? (
        <p className="text-sm text-muted">Memuat…</p>
      ) : list.length === 0 ? (
        <EmptyState icon={PiggyBank} title="Belum ada transaksi" text={emptyText ?? "Saldo bertambah saat Sekretaris mengalokasikannya dari heist yang kamu ikuti."} />
      ) : (
        <div className="card scroll-x">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="text-left text-muted">
              <tr>{["Tanggal", "Jenis", "Heist", "Alasan", "Masuk", "Keluar", "Saldo setelah", "Status"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const pending = r.requested != null;
                return (
                  <tr key={r.row_key} className="border-t border-line">
                    <td className="p-3">{formatDateTime(r.at)}</td>
                    <td className="p-3">{LEDGER_KIND_LABEL[r.kind] ?? r.kind}</td>
                    <td className="p-3 text-muted">{r.heist_title ?? "-"}</td>
                    <td className="max-w-64 truncate p-3 text-muted" title={r.reason}>{r.reason || "-"}</td>
                    <td className="num p-3 font-medium text-accent">{Number(r.amount_in) > 0 ? `+${rupiah(Number(r.amount_in))}` : ""}</td>
                    <td className="num p-3 font-medium text-danger">{Number(r.amount_out) > 0 ? `-${rupiah(Number(r.amount_out))}` : pending ? <span className="font-normal text-muted">diminta {rupiah(Number(r.requested))}</span> : ""}</td>
                    <td className="num p-3">{r.balance_after == null ? <span className="text-muted">-</span> : rupiah(Number(r.balance_after))}</td>
                    <td className="p-3">{r.status === "Paid" || r.status === "Pending" || r.status === "Approved" || r.status === "Rejected" ? <WithdrawalBadge status={String(r.status).toLowerCase()} /> : <span className="text-muted">{r.status}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/**
 * Konfirmasi pembayaran uang: uang baru dianggap dibayar setelah Bendahara mencentang bahwa uang
 * benar-benar sudah diserahkan. Mengembalikan error dari server lewat onConfirm.
 */
export function PaymentConfirm({
  title, lines, checkLabel, confirmLabel, onConfirm, onClose, children,
}: {
  title: string;
  lines: { label: string; value: ReactNode }[];
  checkLabel: string;
  confirmLabel: string;
  onConfirm: () => Promise<boolean>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={() => !busy && onClose()}>
      <dl className="grid gap-2 text-sm">
        {lines.map((l) => (
          <div key={l.label} className="flex items-baseline justify-between gap-4">
            <dt className="text-muted">{l.label}</dt>
            <dd className="num text-right font-medium">{l.value}</dd>
          </div>
        ))}
      </dl>
      {children}
      <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-panel2 p-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-accent)]" checked={ok} onChange={(e) => setOk(e.target.checked)} />
        <span>{checkLabel}</span>
      </label>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Batal</button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!ok || busy}
          onClick={async () => {
            setBusy(true);
            const done = await onConfirm();
            setBusy(false);
            if (done) onClose();
          }}
        >
          {busy ? "Memproses…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/** UUID untuk ID transaksi sisi klien: ID yang sama tidak bisa diproses dua kali oleh database. */
export const newId = (): string => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16)));
