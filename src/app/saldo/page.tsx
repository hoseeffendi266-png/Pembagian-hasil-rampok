"use client";

import { useState } from "react";
import { useCan } from "@/components/auth";
import { useFeedback } from "@/components/feedback";
import { AnimatedNumber, EmptyState, MoneyInput, PageHeader } from "@/components/ui";
import { NEEDS_DB, useLoad, type Row } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";
import { PiggyBank } from "lucide-react";

const KIND: Record<string, string> = { alokasi: "Alokasi heist", "koreksi alokasi": "Perubahan alokasi", koreksi: "Koreksi" };

function LedgerTable({ rows }: { rows: Row[] }) {
  if (rows.length === 0) return <EmptyState icon={PiggyBank} title="Belum ada transaksi saldo" text="Saldo bertambah saat Sekretaris mengalokasikannya dari heist yang kamu ikuti." />;
  return (
    <div className="card scroll-x">
      <table className="w-full whitespace-nowrap text-sm">
        <thead className="text-left text-muted"><tr>{["Tanggal", "Sumber", "Heist", "Catatan", "Nominal", "Dicatat oleh"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((l) => (
          <tr key={l.id} className="border-t border-line"><td className="p-3">{formatDateTime(l.at)}</td><td className="p-3">{KIND[l.kind] ?? l.kind}</td><td className="p-3">{l.heist_title ?? "-"}</td>
            <td className="max-w-56 truncate p-3 text-muted">{l.note ?? ""}</td>
            <td className={`num p-3 font-medium ${Number(l.amount) < 0 ? "text-danger" : "text-accent"}`}>{Number(l.amount) > 0 ? "+" : ""}{rupiah(Number(l.amount))}</td><td className="p-3 text-muted">{l.actor_name ?? "-"}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function MyBalance() {
  const { data, loading, error } = useLoad(
    async () => {
      const [acc, led] = await Promise.all([supabase!.from("personal_balance_accounts").select().maybeSingle(), supabase!.from("personal_balance_ledger").select().order("at", { ascending: false }).limit(300)]);
      if (led.error) throw new Error("Gagal memuat saldo.");
      return { balance: Number((acc.data as Row | null)?.balance ?? 0), rows: led.data as Row[] };
    },
    { balance: 0, rows: [] as Row[] },
  );
  const inn = data.rows.filter((r) => Number(r.amount) > 0).reduce((s, r) => s + Number(r.amount), 0);
  const out = -data.rows.filter((r) => Number(r.amount) < 0).reduce((s, r) => s + Number(r.amount), 0);
  return (
    <>
      <PageHeader title="My Balance" description="Saldo pribadimu. Terpisah dari kas bersama dan dari pembagian uang heist. Hanya kamu yang melihat saldo ini (selain Bendahara dan Owner)." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <section className="card p-6 sm:p-8">
        <p className="text-sm text-muted">Saldo saat ini</p>
        <p className="mt-1 font-display text-5xl font-bold text-accent sm:text-6xl">{loading ? "…" : <AnimatedNumber value={data.balance} />}</p>
        <dl className="mt-6 grid grid-cols-2 gap-4 text-sm">
          <div><dt className="text-xs text-muted">Total saldo masuk</dt><dd className="num font-semibold">{rupiah(inn)}</dd></div>
          <div><dt className="text-xs text-muted">Total saldo keluar</dt><dd className="num font-semibold">{rupiah(out)}</dd></div>
        </dl>
      </section>
      <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Riwayat saldo</h2>
      <LedgerTable rows={data.rows} />
    </>
  );
}

function Overview() {
  const canCorrect = useCan("PERSONAL_BALANCE_CORRECT");
  const { toast } = useFeedback();
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await supabase!.rpc("pb_overview");
    if (r.error) throw new Error(r.error.message);
    return r.data as Row[];
  }, [] as Row[]);
  const [sel, setSel] = useState<Row | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [amt, setAmt] = useState(0);
  const [neg, setNeg] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const open = async (m: Row) => {
    setSel(m);
    const r = await supabase!.from("personal_balance_ledger").select().eq("user_id", m.user_id).order("at", { ascending: false }).limit(200);
    setRows((r.data ?? []) as Row[]);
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

  return (
    <>
      <PageHeader title="Personal Balance Overview" description="Saldo pribadi setiap anggota. Perubahan hanya lewat transaksi koreksi yang tercatat beserta alasannya." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <p className="mb-3 text-sm text-muted">Total seluruh saldo pribadi: <b className="num text-fg">{rupiah(total)}</b></p>
      <div className="card scroll-x">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="text-left text-muted"><tr>{["Nama", "Role", "Saldo", "Total masuk", "Total keluar"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {loading && <tr><td className="p-4 text-muted" colSpan={5}>Memuat…</td></tr>}
            {data.map((m) => (
              <tr key={m.user_id} className={`cursor-pointer border-t border-line hover:bg-panel2 ${sel?.user_id === m.user_id ? "bg-panel2" : ""}`} onClick={() => open(m)}>
                <td className="p-3 font-medium">{m.name}</td><td className="p-3 text-muted">{ROLE_LABEL[m.role as Role] ?? m.role}</td>
                <td className="num p-3 font-semibold text-accent">{rupiah(Number(m.balance))}</td><td className="num p-3">{rupiah(Number(m.total_in))}</td><td className="num p-3">{rupiah(Number(m.total_out))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sel && (
        <section className="mt-6">
          <h2 className="mb-3 font-display text-xl font-semibold">Riwayat saldo {sel.name}</h2>
          {canCorrect && (
            <form className="card mb-3 grid gap-2 p-4 sm:grid-cols-[10rem_14rem_1fr_auto]" onSubmit={(e) => { e.preventDefault(); void correct(); }}>
              <select className="field" aria-label="Tambah atau kurangi" value={neg ? "-" : "+"} onChange={(e) => setNeg(e.target.value === "-")}><option value="+">Tambah saldo</option><option value="-">Kurangi saldo</option></select>
              <MoneyInput ariaLabel="Nominal koreksi" value={amt} onChange={setAmt} />
              <input className="field" placeholder="Alasan koreksi (wajib)" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
              <button className="btn btn-primary" disabled={busy || !amt || !reason.trim()}>Catat koreksi</button>
            </form>
          )}
          <LedgerTable rows={rows} />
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
