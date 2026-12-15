"use client";

import { ArrowDownToLine, CalendarCheck, Receipt } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCan } from "@/components/auth";
import { HistoryTable, Stat, WithdrawalBadge, clearHash, newId } from "@/components/balance-parts";
import { useFeedback } from "@/components/feedback";
import { AnimatedNumber, Callout, EmptyState, Modal, MoneyInput, PageHeader } from "@/components/ui";
import { WITHDRAWAL_CATEGORIES, isDuplicateSubmission, validateWithdrawal, type WithdrawalCategory } from "@/lib/balance";
import { NEEDS_DB, useLoad, type Row } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";

/** Form Request Withdrawal. ID dibuat sekali per dialog: kirim ulang tidak membuat permintaan ganda. */
function RequestDialog({ available, onClose, onDone }: { available: number; onClose: () => void; onDone: () => Promise<void> }) {
  const { toast } = useFeedback();
  const [id] = useState(newId);
  const [amount, setAmount] = useState(0);
  const [category, setCategory] = useState<WithdrawalCategory | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const problem = validateWithdrawal({ amount, available, category, note });
  const showProblem = amount > 0 || category !== "" ? problem : null;

  const submit = async () => {
    if (problem) return toast(problem, "error");
    setBusy(true);
    const { error } = await supabase!.rpc("wd_request", { p_id: id, p_amount: amount, p_category: category, p_note: note });
    setBusy(false);
    if (error && !isDuplicateSubmission(error.message)) return toast(error.message, "error");
    toast("Permintaan terkirim. Status PENDING sampai Bendahara memprosesnya; saldo belum berkurang.");
    await onDone();
    onClose();
  };

  return (
    <Modal title="Request Withdrawal" onClose={() => !busy && onClose()}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className="text-sm text-muted">Saldo tersedia: <b className="num text-fg">{rupiah(available)}</b></p>
        <div>
          <label className="label" htmlFor="wd-amount">Nominal uang yang ingin ditarik</label>
          <MoneyInput id="wd-amount" value={amount} onChange={setAmount} />
        </div>
        <div>
          <label className="label" htmlFor="wd-cat">Kategori alasan penarikan</label>
          <select id="wd-cat" className="field" value={category} onChange={(e) => setCategory(e.target.value as WithdrawalCategory | "")}>
            <option value="">Pilih kategori…</option>
            {WITHDRAWAL_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="wd-note">{category === "lainnya" ? "Alasan penarikan (wajib)" : "Keterangan tambahan (opsional)"}</label>
          <textarea id="wd-note" className="field min-h-20" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={category === "lainnya" ? "Tulis alasanmu sendiri" : "Mis. kendaraan untuk heist Pacific malam ini"} />
        </div>
        {showProblem && <p className="text-sm text-danger" role="alert">{showProblem}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Batal</button>
          <button className="btn btn-primary" disabled={busy || !!problem}>{busy ? "Mengirim…" : "Submit Request"}</button>
        </div>
      </form>
    </Modal>
  );
}

function MyBalance() {
  const canRequest = useCan("WITHDRAWAL_REQUEST_CREATE");
  const [open, setOpen] = useState(false);
  const { data, loading, error, reload } = useLoad(
    async () => {
      const [sum, hist, reqs] = await Promise.all([
        supabase!.rpc("pb_summary"),
        supabase!.rpc("pb_history", { p_limit: 500 }),
        supabase!.from("withdrawal_requests").select().order("created_at", { ascending: false }).limit(50),
      ]);
      if (sum.error || hist.error) throw new Error(sum.error?.message ?? hist.error?.message ?? "Gagal memuat saldo.");
      return { s: ((sum.data as Row[])[0] ?? {}) as Row, hist: hist.data as Row[], reqs: (reqs.data ?? []) as Row[] };
    },
    { s: {} as Row, hist: [] as Row[], reqs: [] as Row[] },
  );
  useEffect(() => {
    const f = () => window.location.hash === "#request" && setOpen(true);
    f();
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  const close = () => {
    setOpen(false);
    clearHash();
  };
  const n = (k: string) => Number(data.s[k] ?? 0);

  return (
    <>
      <PageHeader
        title="My Balance"
        description="Saldo pribadimu. Terpisah dari kas bersama (Treasury). Hanya kamu, Bendahara, dan Owner yang melihat saldo ini."
        actions={canRequest && <button className="btn btn-primary" onClick={() => setOpen(true)}><ArrowDownToLine className="size-4" /> Request Withdrawal</button>}
      />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <section className="card p-6 sm:p-8">
        <p className="text-sm text-muted">Saldo tersedia</p>
        <p className="mt-1 font-display text-5xl font-bold text-accent sm:text-6xl">{loading ? "…" : <AnimatedNumber value={n("available")} />}</p>
        {n("reserved") > 0 && <p className="mt-2 text-sm text-muted">Total saldo {rupiah(n("balance"))}, termasuk <b className="num text-fg">{rupiah(n("reserved"))}</b> yang dicadangkan untuk withdrawal yang sudah disetujui.</p>}
      </section>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total saldo yang pernah diperoleh" value={rupiah(n("total_earned"))} />
        <Stat label="Total uang yang sudah ditarik" value={rupiah(n("total_withdrawn"))} />
        <Stat label="Total pembayaran mingguan diterima" value={rupiah(n("total_weekly_paid"))} />
        <Stat label="Request menunggu" value={n("pending_count")} tone={n("pending_count") ? "warn" : undefined} hint={n("pending_count") ? rupiah(n("pending_amount")) : undefined} />
      </div>
      {n("approved_amount") > 0 && (
        <div className="mt-4"><Callout tone="info">Withdrawal {rupiah(n("approved_amount"))} sudah disetujui. Ambil uangnya dari Bendahara; saldo baru berkurang setelah Bendahara menandai sudah dibayar.</Callout></div>
      )}

      <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Status request withdrawal</h2>
      {data.reqs.length === 0 ? (
        <EmptyState icon={ArrowDownToLine} title="Belum ada request" text="Tekan Request Withdrawal untuk meminta sebagian saldo sebelum pembagian mingguan." />
      ) : (
        <div className="card scroll-x">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="text-left text-muted"><tr>{["Tanggal", "Nominal", "Alasan", "Status", "Keterangan"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {data.reqs.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="p-3">{formatDateTime(r.created_at)}</td>
                  <td className="num p-3 font-medium">{rupiah(Number(r.amount))}</td>
                  <td className="max-w-64 truncate p-3 text-muted" title={r.reason}>{r.reason}</td>
                  <td className="p-3"><WithdrawalBadge status={r.status} /></td>
                  <td className="max-w-64 truncate p-3 text-muted">
                    {r.status === "rejected" ? `Ditolak: ${r.reject_reason}` : r.status === "paid" ? `Dibayar ${formatDateTime(r.paid_at)} oleh ${r.paid_by_name}` : r.status === "approved" ? "Disetujui, ambil dari Bendahara" : "Menunggu Bendahara"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 id="riwayat" className="mb-3 mt-8 scroll-mt-20 font-display text-xl font-semibold">Riwayat keuangan</h2>
      <HistoryTable rows={data.hist} loading={loading} />
      {open && <RequestDialog available={n("available")} onClose={close} onDone={reload} />}
    </>
  );
}

function Overview() {
  const canCorrect = useCan("PERSONAL_BALANCE_CORRECT");
  const canPayout = useCan("WEEKLY_PAYOUT_READ");
  const { toast } = useFeedback();
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await supabase!.rpc("pb_overview");
    if (r.error) throw new Error(r.error.message);
    return r.data as Row[];
  }, [] as Row[]);
  const [sel, setSel] = useState<Row | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loadingRows, setLoadingRows] = useState(false);
  const [amt, setAmt] = useState(0);
  const [neg, setNeg] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const open = async (m: Row) => {
    setSel(m);
    setLoadingRows(true);
    const r = await supabase!.rpc("pb_history", { p_user: m.user_id, p_limit: 500 });
    if (r.error) toast(r.error.message, "error");
    setRows((r.data ?? []) as Row[]);
    setLoadingRows(false);
  };
  const correct = async () => {
    if (!sel) return;
    setBusy(true);
    const { error: e } = await supabase!.rpc("pb_correct", { p_user: sel.user_id, p_amount: neg ? -amt : amt, p_reason: reason });
    setBusy(false);
    if (e) return toast(e.message, "error");
    toast("Koreksi tercatat di ledger dan audit log.");
    setAmt(0);
    setReason("");
    await reload();
    await open(sel);
  };
  const total = data.reduce((s, m) => s + Number(m.balance), 0);
  const reserved = data.reduce((s, m) => s + Number(m.reserved), 0);

  return (
    <>
      <PageHeader
        title="Personal Balances"
        description="Saldo pribadi setiap anggota. Terpisah dari Treasury. Perubahan hanya lewat transaksi yang tercatat: alokasi heist, withdrawal, payout mingguan, atau koreksi Owner beserta alasannya."
        actions={
          <>
            <Link href="/withdrawal" className="btn btn-ghost"><ArrowDownToLine className="size-4" /> Withdrawal Requests</Link>
            {canPayout && <Link href="/payout" className="btn btn-ghost"><CalendarCheck className="size-4" /> Weekly Payout</Link>}
            <Link href="/transaksi" className="btn btn-ghost"><Receipt className="size-4" /> Transaction History</Link>
          </>
        }
      />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="Total seluruh saldo pribadi" value={rupiah(total)} />
        <Stat label="Dicadangkan (withdrawal disetujui)" value={rupiah(reserved)} tone={reserved ? "warn" : undefined} />
        <Stat label="Tersedia" value={rupiah(total - reserved)} tone="accent" />
      </div>
      <div className="card scroll-x">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="text-left text-muted"><tr>{["Nama", "Role", "Saldo", "Dicadangkan", "Tersedia", "Total masuk", "Total keluar"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {loading && <tr><td className="p-4 text-muted" colSpan={7}>Memuat…</td></tr>}
            {data.map((m) => (
              <tr key={m.user_id} className={`cursor-pointer border-t border-line hover:bg-panel2 ${sel?.user_id === m.user_id ? "bg-panel2" : ""}`} onClick={() => open(m)}>
                <td className="p-3 font-medium">{m.name}</td><td className="p-3 text-muted">{ROLE_LABEL[m.role as Role] ?? m.role}</td>
                <td className="num p-3">{rupiah(Number(m.balance))}</td>
                <td className="num p-3 text-warn">{Number(m.reserved) ? rupiah(Number(m.reserved)) : ""}</td>
                <td className="num p-3 font-semibold text-accent">{rupiah(Number(m.available))}</td>
                <td className="num p-3">{rupiah(Number(m.total_in))}</td><td className="num p-3">{rupiah(Number(m.total_out))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sel && (
        <section className="mt-6">
          <h2 className="mb-3 font-display text-xl font-semibold">Riwayat keuangan {sel.name}</h2>
          {canCorrect && (
            <form className="card mb-3 grid gap-2 p-4 sm:grid-cols-[10rem_14rem_1fr_auto]" onSubmit={(e) => { e.preventDefault(); void correct(); }}>
              <select className="field" aria-label="Tambah atau kurangi" value={neg ? "-" : "+"} onChange={(e) => setNeg(e.target.value === "-")}><option value="+">Tambah saldo</option><option value="-">Kurangi saldo</option></select>
              <MoneyInput ariaLabel="Nominal koreksi" value={amt} onChange={setAmt} />
              <input className="field" placeholder="Alasan koreksi / Adjustment (wajib)" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
              <button className="btn btn-primary" disabled={busy || !amt || !reason.trim()}>Catat koreksi</button>
            </form>
          )}
          <HistoryTable rows={rows} loading={loadingRows} emptyText="Belum ada transaksi saldo untuk member ini." />
        </section>
      )}
    </>
  );
}

export default function BalancePage() {
  const overview = useCan("PERSONAL_BALANCE_READ");
  if (!supabase) return <p>{NEEDS_DB}</p>;
  return overview ? <Overview /> : <MyBalance />;
}
