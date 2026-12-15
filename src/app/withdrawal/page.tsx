"use client";

import { Check, HandCoins, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useCan } from "@/components/auth";
import { PaymentConfirm, Stat, WithdrawalBadge, clearHash, newId } from "@/components/balance-parts";
import { useFeedback } from "@/components/feedback";
import { EmptyState, Modal, MoneyInput, PageHeader } from "@/components/ui";
import { isDuplicateSubmission, validateManualWithdrawal } from "@/lib/balance";
import { NEEDS_DB, useLoad, type Row } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";
import { supabase } from "@/lib/supabase";

type Mode = "detail" | "reject" | "pay";
const FILTERS = [["", "Semua"], ["pending", "Pending"], ["approved", "Approved"], ["paid", "Paid"], ["rejected", "Rejected"]] as const;

/** Detail permintaan: saldo sebelum penarikan, nominal, alasan, catatan, riwayat penarikan sebelumnya + aksi. */
function DetailDialog({ r, mode: initial, onClose, onDone }: { r: Row; mode: Mode; onClose: () => void; onDone: () => Promise<void> }) {
  const { toast } = useFeedback();
  const canApprove = useCan("WITHDRAWAL_APPROVE");
  const canReject = useCan("WITHDRAWAL_REJECT");
  const canPay = useCan("WITHDRAWAL_PAY");
  const [mode, setMode] = useState<Mode>(initial);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { data, loading } = useLoad(
    async () => {
      const [acc, pay, prev] = await Promise.all([
        supabase!.from("personal_balance_accounts").select().eq("user_id", r.user_id).maybeSingle(),
        supabase!.from("withdrawal_payments").select().eq("request_id", r.id).maybeSingle(),
        supabase!.from("withdrawal_requests").select().eq("user_id", r.user_id).eq("status", "paid").neq("id", r.id).order("paid_at", { ascending: false }).limit(6),
      ]);
      return { acc: (acc.data ?? {}) as Row, pay: (pay.data ?? null) as Row | null, prev: (prev.data ?? []) as Row[] };
    },
    { acc: {} as Row, pay: null as Row | null, prev: [] as Row[] },
  );
  const balance = Number(data.acc.balance ?? 0);
  const reserved = Number(data.acc.reserved ?? 0);
  // untuk yang sudah dibayar, "saldo sebelum penarikan" adalah angka yang tercatat saat pembayaran
  const before = r.status === "paid" && data.pay ? Number(data.pay.balance_before) : balance;

  const run = async (fn: string, args: Row, ok: string): Promise<boolean> => {
    setBusy(true);
    const { error } = await supabase!.rpc(fn, args);
    setBusy(false);
    if (error) {
      toast(error.message, "error");
      return false;
    }
    toast(ok);
    await onDone();
    return true;
  };

  if (mode === "pay") {
    return (
      <PaymentConfirm
        title="Mark as Paid"
        lines={[{ label: "Member", value: r.user_name }, { label: "Nominal dibayarkan", value: rupiah(Number(r.amount)) }, { label: "Alasan", value: r.reason }]}
        checkLabel={`Saya konfirmasi uang ${rupiah(Number(r.amount))} benar-benar sudah diserahkan kepada ${r.user_name}.`}
        confirmLabel="Mark as Paid"
        onClose={onClose}
        onConfirm={() => run("wd_pay", { p_id: r.id, p_confirmed: true }, `Dibayar. Saldo ${r.user_name} berkurang ${rupiah(Number(r.amount))}.`)}
      >
        <p className="mt-3 text-xs text-muted">Saldo pribadi baru berkurang setelah ini, satu kali. Waktu pembayaran dan namamu dicatat.</p>
      </PaymentConfirm>
    );
  }

  return (
    <Modal title={`Withdrawal ${r.user_name}`} onClose={() => !busy && onClose()} wide>
      <div className="flex items-center gap-2"><WithdrawalBadge status={r.status} />{r.source === "manual" && <span className="text-xs text-muted">dicatat manual oleh Bendahara</span>}</div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted">Nama member</dt><dd className="font-medium">{r.user_name}</dd></div>
        <div><dt className="text-xs text-muted">Saldo sebelum penarikan</dt><dd className="num font-medium">{loading ? "…" : rupiah(before)}</dd></div>
        <div><dt className="text-xs text-muted">Nominal yang diminta</dt><dd className="num font-display text-lg font-bold text-accent">{rupiah(Number(r.amount))}</dd></div>
        <div><dt className="text-xs text-muted">Tanggal</dt><dd>{formatDateTime(r.created_at)}</dd></div>
        <div><dt className="text-xs text-muted">Alasan penarikan</dt><dd>{r.reason}</dd></div>
        <div><dt className="text-xs text-muted">Catatan member</dt><dd className="text-muted">{r.note || "-"}</dd></div>
        {(r.status === "pending" || r.status === "approved") && !loading && (
          <div className="sm:col-span-2 rounded-xl bg-panel2 px-3 py-2 text-xs text-muted">
            Saldo sekarang {rupiah(balance)}, dicadangkan {rupiah(reserved)}, tersedia {rupiah(Math.max(0, balance - reserved))}.
            {r.status === "pending" && Number(r.amount) > Math.max(0, balance - reserved) && <b className="text-warn"> Nominal melebihi saldo tersedia: approve akan ditolak.</b>}
          </div>
        )}
        {r.status === "approved" && <div className="sm:col-span-2 text-xs text-muted">Disetujui oleh {r.decided_by_name} pada {formatDateTime(r.decided_at)}. Nominal dicadangkan; saldo belum berkurang.</div>}
        {r.status === "rejected" && <div className="sm:col-span-2 text-sm text-danger">Ditolak oleh {r.decided_by_name} ({formatDateTime(r.decided_at)}): {r.reject_reason}</div>}
        {r.status === "paid" && <div className="sm:col-span-2 text-sm">Dibayar oleh <b>{r.paid_by_name}</b> pada {formatDateTime(r.paid_at)}{data.pay && <> · saldo {rupiah(Number(data.pay.balance_before))} menjadi {rupiah(Number(data.pay.balance_after))}</>}</div>}
      </dl>

      <h3 className="mb-2 mt-5 text-sm font-semibold">Riwayat penarikan sebelumnya</h3>
      {loading ? <p className="text-sm text-muted">Memuat…</p> : data.prev.length === 0 ? <p className="text-sm text-muted">Belum ada penarikan sebelumnya.</p> : (
        <ul className="divide-y divide-line rounded-xl border border-line text-sm">
          {data.prev.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 px-3 py-2"><span>{formatDateTime(p.paid_at)} <span className="text-muted">· {p.reason}</span></span><span className="num font-medium">{rupiah(Number(p.amount))}</span></li>)}
        </ul>
      )}

      {mode === "reject" ? (
        <div className="mt-5 grid gap-2">
          <label className="label" htmlFor="rej">{r.status === "approved" ? "Alasan membatalkan persetujuan (wajib)" : "Alasan penolakan (wajib)"}</label>
          <input id="rej" className="field" autoFocus maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Mis. saldo dipakai untuk kebutuhan lain" />
          <div className="flex justify-end gap-2">
            <button className="btn btn-ghost" disabled={busy} onClick={() => setMode("detail")}>Kembali</button>
            <button className="btn btn-danger" disabled={busy || !reason.trim()} onClick={async () => (await run("wd_reject", { p_id: r.id, p_reason: reason }, "Permintaan ditolak. Saldo tidak berkurang.")) && onClose()}>REJECT</button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {r.status === "pending" && canApprove && (
            <button className="btn btn-primary" disabled={busy} onClick={async () => (await run("wd_approve", { p_id: r.id }, `Disetujui. ${rupiah(Number(r.amount))} dicadangkan dari saldo ${r.user_name}.`)) && onClose()}><Check className="size-4" /> APPROVE</button>
          )}
          {r.status === "approved" && canPay && <button className="btn btn-primary" disabled={busy} onClick={() => setMode("pay")}><HandCoins className="size-4" /> MARK AS PAID</button>}
          {(r.status === "pending" || r.status === "approved") && canReject && (
            <button className="btn btn-ghost" disabled={busy} onClick={() => setMode("reject")}><X className="size-4" /> {r.status === "approved" ? "Batalkan persetujuan" : "REJECT"}</button>
          )}
          <button className="btn btn-ghost" onClick={onClose}>Tutup</button>
        </div>
      )}
    </Modal>
  );
}

/** Manual Withdrawal: uang sudah diserahkan langsung, Bendahara mencatat. Saldo langsung berkurang lewat ledger. */
function ManualDialog({ members, onClose, onDone }: { members: Row[]; onClose: () => void; onDone: () => Promise<void> }) {
  const { toast } = useFeedback();
  const [id] = useState(newId);
  const [userId, setUserId] = useState("");
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date().toISOString()), 30_000);
    return () => clearInterval(t);
  }, []);
  const m = members.find((x) => x.user_id === userId);
  const available = Number(m?.available ?? 0);
  const problem = validateManualWithdrawal({ userId, amount, available, reason, confirmed });

  const submit = async () => {
    if (problem) return toast(problem, "error");
    setBusy(true);
    const { error } = await supabase!.rpc("wd_manual", { p_id: id, p_user: userId, p_amount: amount, p_reason: reason, p_note: note || null, p_confirmed: true });
    setBusy(false);
    if (error && !isDuplicateSubmission(error.message)) return toast(error.message, "error");
    toast(`Tercatat. Saldo ${m?.name} berkurang ${rupiah(amount)}.`);
    await onDone();
    onClose();
  };

  return (
    <Modal title="Manual Withdrawal" onClose={() => !busy && onClose()}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className="text-sm text-muted">Untuk uang yang sudah diserahkan langsung ke member. Wajib beralasan dan masuk audit log; saldo tidak diubah tanpa transaksi.</p>
        <div>
          <label className="label" htmlFor="mw-user">Member</label>
          <select id="mw-user" className="field" value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Pilih member…</option>
            {members.map((x) => <option key={x.user_id} value={x.user_id}>{x.name} · tersedia {rupiah(Number(x.available))}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="mw-amt">Nominal penarikan</label>
          <MoneyInput id="mw-amt" value={amount} onChange={setAmount} />
          {m && <p className="mt-1 text-xs text-muted">Saldo tersedia {rupiah(available)}{Number(m.reserved) > 0 && ` (${rupiah(Number(m.reserved))} dicadangkan untuk withdrawal yang disetujui)`}</p>}
        </div>
        <div>
          <label className="label" htmlFor="mw-reason">Alasan penarikan (wajib)</label>
          <input id="mw-reason" className="field" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="mw-note">Catatan tambahan (opsional)</label>
          <input id="mw-note" className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="text-xs text-muted">Tanggal dan waktu dicatat otomatis oleh server (sekarang sekitar {formatDateTime(now)}).</p>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-panel2 p-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-accent)]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>Saya konfirmasi uang {amount > 0 ? rupiah(amount) : ""} sudah benar-benar diserahkan{m ? ` kepada ${m.name}` : ""}.</span>
        </label>
        {problem && (amount > 0 || reason !== "" || userId !== "") && <p className="text-sm text-danger" role="alert">{problem}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Batal</button>
          <button className="btn btn-primary" disabled={busy || !!problem}>{busy ? "Mencatat…" : "Catat & kurangi saldo"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function WithdrawalPage() {
  const canManual = useCan("WITHDRAWAL_MANUAL");
  const canApprove = useCan("WITHDRAWAL_APPROVE");
  const canPay = useCan("WITHDRAWAL_PAY");
  const canReject = useCan("WITHDRAWAL_REJECT");
  const { toast, confirm } = useFeedback();
  const { data, loading, error, reload } = useLoad(
    async () => {
      const [req, ov] = await Promise.all([
        supabase!.from("withdrawal_requests").select().order("created_at", { ascending: false }).limit(300),
        supabase!.rpc("pb_overview"),
      ]);
      if (req.error) throw new Error("Gagal memuat permintaan. Pastikan supabase/payout.sql sudah dijalankan.");
      return { req: req.data as Row[], members: ((ov.data ?? []) as Row[]).filter((m) => m.role !== "viewer") };
    },
    { req: [] as Row[], members: [] as Row[] },
  );
  const [filter, setFilter] = useState<string>("");
  const [act, setAct] = useState<{ r: Row; mode: Mode } | null>(null);
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    const f = () => window.location.hash === "#manual" && setManual(true);
    f();
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  if (!supabase) return <p>{NEEDS_DB}</p>;

  const list = filter ? data.req.filter((r) => r.status === filter) : data.req;
  const sum = (s: string) => data.req.filter((r) => r.status === s).reduce((t, r) => t + Number(r.amount), 0);
  const count = (s: string) => data.req.filter((r) => r.status === s).length;

  const approve = async (r: Row) => {
    if (!(await confirm({ title: "Approve withdrawal?", message: `${rupiah(Number(r.amount))} untuk ${r.user_name} akan dicadangkan dari saldo tersedia. Saldo baru berkurang saat kamu menekan Mark as Paid.`, confirmLabel: "Approve" }))) return;
    setBusy(r.id);
    const { error: e } = await supabase!.rpc("wd_approve", { p_id: r.id });
    setBusy("");
    toast(e ? e.message : `Disetujui. ${rupiah(Number(r.amount))} dicadangkan.`, e ? "error" : "ok");
    await reload();
  };

  return (
    <>
      <PageHeader
        title="Withdrawal Requests"
        description="Permintaan penarikan saldo pribadi member. APPROVE hanya mencadangkan nominal; saldo baru berkurang setelah MARK AS PAID, ketika uang benar-benar sudah diberikan."
        actions={canManual && <button className="btn btn-primary" onClick={() => setManual(true)}><HandCoins className="size-4" /> Manual Withdrawal</button>}
      />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Menunggu persetujuan" value={count("pending")} tone={count("pending") ? "warn" : undefined} hint={rupiah(sum("pending"))} />
        <Stat label="Disetujui, belum dibayar" value={count("approved")} hint={`${rupiah(sum("approved"))} dicadangkan`} />
        <Stat label="Sudah dibayar" value={rupiah(sum("paid"))} tone="accent" hint={`${count("paid")} transaksi`} />
        <Stat label="Ditolak" value={count("rejected")} />
      </div>

      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter status">
        {FILTERS.map(([v, l]) => (
          <button key={v || "all"} aria-pressed={filter === v} onClick={() => setFilter(v)} className={`rounded-full border px-3 py-1 text-xs ${filter === v ? "border-accent bg-accent/12 text-accent" : "border-line text-muted hover:text-fg"}`}>{l}</button>
        ))}
      </div>
      {loading ? <p className="text-sm text-muted">Memuat…</p> : list.length === 0 ? (
        <EmptyState icon={HandCoins} title="Tidak ada permintaan" text="Permintaan withdrawal member akan muncul di sini. Gunakan Manual Withdrawal untuk mencatat uang yang sudah diserahkan langsung." />
      ) : (
        <div className="card scroll-x">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="text-left text-muted"><tr>{["Member", "Nominal", "Alasan", "Tanggal", "Status", "Aksi"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="p-3 font-medium"><button className="cursor-pointer text-left underline-offset-2 hover:text-accent hover:underline" onClick={() => setAct({ r, mode: "detail" })}>{r.user_name}</button></td>
                  <td className="num p-3 font-medium">{rupiah(Number(r.amount))}</td>
                  <td className="max-w-56 truncate p-3 text-muted" title={r.reason}>{r.reason}</td>
                  <td className="p-3">{formatDateTime(r.created_at)}</td>
                  <td className="p-3"><WithdrawalBadge status={r.status} /></td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {r.status === "pending" && canApprove && <button className="btn btn-primary px-3 py-1.5 text-xs" disabled={busy === r.id} onClick={() => approve(r)}>Approve</button>}
                      {r.status === "pending" && canReject && <button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={() => setAct({ r, mode: "reject" })}>Reject</button>}
                      {r.status === "approved" && canPay && <button className="btn btn-primary px-3 py-1.5 text-xs" onClick={() => setAct({ r, mode: "pay" })}>Mark as Paid</button>}
                      <button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={() => setAct({ r, mode: "detail" })}>Detail</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {act && <DetailDialog key={act.r.id + act.mode} r={act.r} mode={act.mode} onClose={() => setAct(null)} onDone={reload} />}
      {manual && canManual && <ManualDialog members={data.members} onClose={() => { setManual(false); clearHash(); }} onDone={reload} />}
    </>
  );
}
