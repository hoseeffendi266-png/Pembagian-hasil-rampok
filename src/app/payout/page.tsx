"use client";

import { CalendarCheck, ChevronLeft, ChevronRight, Users } from "lucide-react";
import { useRef, useState } from "react";
import { useCan } from "@/components/auth";
import { PaymentConfirm, Stat, newId } from "@/components/balance-parts";
import { useFeedback } from "@/components/feedback";
import { Badge, Callout, EmptyState, MoneyInput, PageHeader } from "@/components/ui";
import { eligibleForPayout, isDuplicateSubmission, rowFromDb, shiftWeek, summarizePayout, validatePayoutAmount, weekLabel, weekStartWIB, type PayoutRow, type PayoutStatus } from "@/lib/balance";
import { NEEDS_DB, useLoad, type Row } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";
import { supabase } from "@/lib/supabase";

const STATUS_TONE: Record<PayoutStatus, "warn" | "accent" | "muted"> = { Pending: "warn", "Partially Paid": "muted", Paid: "accent" };
const FILTERS = [["", "Semua"], ["Pending", "Belum dibayar"], ["Partially Paid", "Sebagian"], ["Paid", "Sudah dibayar"]] as const;

/** Bayar satu member: penuh atau sebagian. ID dibuat sekali per dialog supaya kirim ulang tidak membayar dua kali. */
function PayDialog({ row, week, onClose, onDone }: { row: PayoutRow; week: string; onClose: () => void; onDone: () => Promise<void> }) {
  const { toast } = useFeedback();
  const [id] = useState(newId);
  const [full, setFull] = useState(true);
  const [amount, setAmount] = useState(row.remaining);
  const pay = full ? row.remaining : amount;
  const problem = validatePayoutAmount(pay, row.remaining);
  return (
    <PaymentConfirm
      title={`Bayar ${row.name}`}
      lines={[
        { label: "Periode", value: weekLabel(week) },
        { label: "Saldo tersedia", value: rupiah(row.remaining) },
        ...(row.reserved > 0 ? [{ label: "Dicadangkan (tidak ikut dibayar)", value: rupiah(row.reserved) }] : []),
        { label: "Dibayarkan sekarang", value: <b className="text-accent">{rupiah(pay)}</b> },
        { label: "Sisa setelah ini", value: rupiah(Math.max(0, row.remaining - pay)) },
      ]}
      checkLabel={`Saya konfirmasi uang ${rupiah(pay)} benar-benar sudah diserahkan kepada ${row.name}.`}
      confirmLabel={problem ? "Nominal belum valid" : `Tandai dibayar ${rupiah(pay)}`}
      onClose={onClose}
      onConfirm={async () => {
        if (problem) {
          toast(problem, "error");
          return false;
        }
        const { error } = await supabase!.rpc("wp_pay", { p_id: id, p_week: week, p_user: row.user_id, p_amount: full ? null : amount, p_confirmed: true });
        if (error && !isDuplicateSubmission(error.message)) {
          toast(error.message, "error");
          return false;
        }
        toast(`Pembayaran ${rupiah(pay)} untuk ${row.name} tercatat.`);
        await onDone();
        return true;
      }}
    >
      <fieldset className="mt-4 grid gap-2 text-sm">
        <legend className="sr-only">Jenis pembayaran</legend>
        <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="kind" checked={full} onChange={() => setFull(true)} className="accent-[var(--color-accent)]" /> Pembayaran penuh ({rupiah(row.remaining)})</label>
        <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="kind" checked={!full} onChange={() => setFull(false)} className="accent-[var(--color-accent)]" /> Pembayaran sebagian</label>
        {!full && <MoneyInput ariaLabel="Nominal pembayaran" value={amount} onChange={setAmount} />}
        {!full && problem && <p className="text-xs text-danger" role="alert">{problem}</p>}
      </fieldset>
    </PaymentConfirm>
  );
}

/** Bayar seluruh member yang memenuhi syarat. Nominal dihitung server saat diproses (saldo tersedia saat itu). */
function PayAllDialog({ rows, week, onClose, onDone }: { rows: PayoutRow[]; week: string; onClose: () => void; onDone: () => Promise<void> }) {
  const { toast } = useFeedback();
  // satu ID per member selama dialog terbuka: kirim ulang dengan ID yang sama ditolak database, bukan dibayar dua kali
  const ids = useRef(new Map<string, string>());
  const idFor = (u: string) => ids.current.get(u) ?? (ids.current.set(u, newId()), ids.current.get(u)!);
  const total = rows.reduce((s, r) => s + r.remaining, 0);
  return (
    <PaymentConfirm
      title="Bayar semua yang memenuhi syarat"
      lines={[{ label: "Periode", value: weekLabel(week) }, { label: "Jumlah member", value: rows.length }, { label: "Total dibayarkan", value: <b className="text-accent">{rupiah(total)}</b> }]}
      checkLabel={`Saya konfirmasi uang ${rupiah(total)} benar-benar sudah diserahkan kepada ${rows.length} member sesuai daftar di bawah.`}
      confirmLabel={`Tandai ${rows.length} pembayaran sudah diserahkan`}
      onClose={onClose}
      onConfirm={async () => {
        const items = rows.map((r) => ({ id: idFor(r.user_id), user_id: r.user_id }));
        const { data, error } = await supabase!.rpc("wp_pay_all", { p_week: week, p_items: items, p_confirmed: true });
        if (error) {
          toast(error.message, "error");
          return false;
        }
        const r = data as { paid: number; total: number };
        toast(`${r.paid} pembayaran tercatat, total ${rupiah(Number(r.total))}.`);
        await onDone();
        return true;
      }}
    >
      <ul className="mt-3 max-h-48 divide-y divide-line overflow-y-auto rounded-xl border border-line text-sm">
        {rows.map((r) => <li key={r.user_id} className="flex justify-between gap-3 px-3 py-1.5"><span>{r.name}</span><span className="num font-medium">{rupiah(r.remaining)}</span></li>)}
      </ul>
    </PaymentConfirm>
  );
}

function WeekView({ week, current }: { week: string; current: boolean }) {
  const canPay = useCan("WEEKLY_PAYOUT_PAY") && current;
  const { data, loading, error, reload } = useLoad(
    async () => {
      const [o, d] = await Promise.all([
        supabase!.rpc("wp_overview", { p_week: week }),
        supabase!.from("weekly_payout_details").select().eq("week_start", week).order("paid_at", { ascending: false }).limit(200),
      ]);
      if (o.error) throw new Error(o.error.message);
      return { rows: (o.data as Row[]).map(rowFromDb), details: (d.data ?? []) as Row[] };
    },
    { rows: [] as PayoutRow[], details: [] as Row[] },
  );
  const [filter, setFilter] = useState<string>("");
  const [one, setOne] = useState<PayoutRow | null>(null);
  const [all, setAll] = useState(false);
  const s = summarizePayout(data.rows);
  const eligible = data.rows.filter(eligibleForPayout);
  const list = filter ? data.rows.filter((r) => r.status === filter) : data.rows;

  return (
    <>
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      {!current && <div className="mb-4"><Callout tone="info">Ini periode yang sudah lewat, hanya untuk dilihat. Pembayaran hanya bisa diproses untuk minggu berjalan.</Callout></div>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Member yang memiliki saldo" value={s.membersWithBalance} />
        <Stat label="Total saldo tersedia" value={rupiah(s.totalAvailable)} hint="seluruh saldo yang masih dipegang" />
        <Stat label="Dicadangkan untuk withdrawal" value={rupiah(s.totalReserved)} tone={s.totalReserved ? "warn" : undefined} />
        <Stat label="Siap dibayarkan" value={rupiah(s.totalReady)} tone="accent" hint="tersedia dikurangi cadangan" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Stat label="Belum dibayar" value={s.unpaid} tone={s.unpaid ? "warn" : undefined} />
        <Stat label="Dibayar sebagian" value={s.partial} />
        <Stat label="Sudah dibayar" value={s.paid} tone="accent" hint={`${rupiah(s.totalPaid)} minggu ini`} />
      </div>

      <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter status pembayaran">
          {FILTERS.map(([v, l]) => (
            <button key={v || "all"} aria-pressed={filter === v} onClick={() => setFilter(v)} className={`rounded-full border px-3 py-1 text-xs ${filter === v ? "border-accent bg-accent/12 text-accent" : "border-line text-muted hover:text-fg"}`}>{l}</button>
          ))}
        </div>
        {canPay && <button className="btn btn-primary" disabled={eligible.length === 0} onClick={() => setAll(true)}><Users className="size-4" /> Bayar semua yang memenuhi syarat ({eligible.length})</button>}
      </div>

      {loading ? <p className="text-sm text-muted">Memuat…</p> : list.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="Tidak ada saldo untuk periode ini" text="Member yang memiliki saldo atau pembayaran pada minggu ini akan muncul di sini." />
      ) : (
        <div className="card scroll-x">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="text-left text-muted"><tr>{["Member", "Total Saldo", "Sudah Ditarik", "Saldo Siap Dibayar", "Sudah Dibayar", "Sisa", "Status", ...(canPay ? ["Aksi"] : [])].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.user_id} className="border-t border-line">
                  <td className="p-3 font-medium">{r.name}</td>
                  <td className="num p-3">{rupiah(r.total_saldo)}</td>
                  <td className="num p-3">{rupiah(r.withdrawn)}</td>
                  <td className="num p-3 font-semibold text-accent">{rupiah(r.ready)}{r.reserved > 0 && <span className="ml-1 text-xs font-normal text-warn">({rupiah(r.reserved)} dicadangkan)</span>}</td>
                  <td className="num p-3">{rupiah(r.paid)}</td>
                  <td className="num p-3">{rupiah(r.remaining)}</td>
                  <td className="p-3"><Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge></td>
                  {canPay && <td className="p-3"><button className="btn btn-primary px-3 py-1.5 text-xs" disabled={!eligibleForPayout(r)} onClick={() => setOne(r)}>Bayar</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Pembayaran yang sudah dikonfirmasi</h2>
      {data.details.length === 0 ? <p className="text-sm text-muted">Belum ada pembayaran pada periode ini.</p> : (
        <div className="card scroll-x">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="text-left text-muted"><tr>{["Waktu", "Member", "Nominal", "Saldo sebelum", "Saldo sesudah", "Dibayar oleh"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {data.details.map((d) => (
                <tr key={d.id} className="border-t border-line">
                  <td className="p-3">{formatDateTime(d.paid_at)}</td><td className="p-3">{d.user_name}</td>
                  <td className="num p-3 font-medium">{rupiah(Number(d.amount))}</td>
                  <td className="num p-3 text-muted">{rupiah(Number(d.balance_before))}</td><td className="num p-3 text-muted">{rupiah(Number(d.balance_after))}</td>
                  <td className="p-3 text-muted">{d.paid_by_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {one && <PayDialog row={one} week={week} onClose={() => setOne(null)} onDone={reload} />}
      {all && <PayAllDialog rows={eligible} week={week} onClose={() => setAll(false)} onDone={reload} />}
    </>
  );
}

export default function PayoutPage() {
  const thisWeek = weekStartWIB();
  const [week, setWeek] = useState(thisWeek);
  if (!supabase) return <p>{NEEDS_DB}</p>;
  const current = week === thisWeek;
  return (
    <>
      <PageHeader
        title="Weekly Payout"
        description="Pembagian saldo pribadi member di akhir minggu (Senin sampai Minggu, WIB). Uang dianggap dibayar hanya setelah kamu mengonfirmasi bahwa uang benar-benar sudah diserahkan. Saldo yang dicadangkan untuk withdrawal tidak ikut dibayar."
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button className="btn-icon border border-line" aria-label="Minggu sebelumnya" onClick={() => setWeek(shiftWeek(week, -1))}><ChevronLeft className="size-4" /></button>
        <div className="min-w-48 text-center">
          <p className="font-display text-lg font-semibold">{weekLabel(week)}</p>
          <p className="text-xs text-muted">{current ? "Minggu ini" : "Periode lalu"}</p>
        </div>
        <button className="btn-icon border border-line" aria-label="Minggu berikutnya" disabled={current} onClick={() => setWeek(shiftWeek(week, 1))}><ChevronRight className="size-4" /></button>
        {!current && <button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={() => setWeek(thisWeek)}>Ke minggu ini</button>}
      </div>
      <WeekView key={week} week={week} current={current} />
    </>
  );
}
