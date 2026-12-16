"use client";
import { useEffect, useState } from "react";
import { useAuth, useCan } from "@/components/auth";
import { useFeedback } from "@/components/feedback";
import { MoneyInput, PageHeader } from "@/components/ui";
import { loadInventory, toolImage } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";
import { HEIST_TYPES, heistTypeLabel } from "@/lib/heist-types";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";

type Row = Record<string, any>;
const STATUS: Record<string, string> = { pending: "Belum Dicuci", washed: "Sudah Dicuci", void: "Dibatalkan" };
const sum = (rows: Row[], k: string) => rows.reduce((s, r) => s + Number(r[k]), 0);
const empty = { deps: [] as Row[], buys: [] as Row[], items: [] as Row[], ledger: [] as Row[], log: [] as Row[], wash: 25, stock: {} as Record<string, number> };

export default function TreasuryPage() {
  const auth = useAuth();
  const { data } = useStore();
  const { confirm, toast } = useFeedback();
  const [d, setD] = useState(empty);
  const [form, setForm] = useState<{ id: string; type: string; heist: string; gross: number; note: string } | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [f, setF] = useState({ type: "", status: "", q: "" });
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState(false);
  // setiap aksi punya permission sendiri (ditegakkan juga oleh database)
  const canDeposit = useCan("TREASURY_DEPOSIT_CREATE");
  const canWash = useCan("TREASURY_LAUNDER_CONFIRM");
  const canBuy = useCan("TREASURY_PURCHASE");
  const canCorrect = useCan("TREASURY_CORRECT");
  const owner = auth?.role === "owner";

  const load = async () => {
    const q = (t: string) => supabase!.from(t).select();
    const r = await Promise.all([q("t_deposits").order("created_at", { ascending: false }), q("t_purchases").order("created_at", { ascending: false }), q("t_items").order("price"), q("t_ledger"), q("audit_log").or("action.like.kas*,action.like.stok*").order("id", { ascending: false }).limit(50), q("t_config"), loadInventory().catch(() => [])]);
    if (r.slice(0, 6).some((x) => (x as { error?: unknown }).error)) return toast("Gagal memuat data kas. Muat ulang halaman.");
    const [deps, buys, items, ledger, log, cfg] = r.slice(0, 6).map((x) => (x as { data: unknown }).data as Row[]);
    setD({ deps, buys, items, ledger, log, wash: cfg[0].wash, stock: Object.fromEntries((r[6] as { name: string; stock: number }[]).map((i) => [i.name, i.stock])) });
  };
  useEffect(() => {
    if (!supabase) return;
    void load();
    const p = new URLSearchParams(location.search);
    if (p.get("aksi") === "setoran" && !p.get("heist")) setForm({ id: crypto.randomUUID(), type: "paleto", heist: "", gross: 0, note: "" });
    if (p.get("heist")) setForm({ id: crypto.randomUUID(), heist: p.get("heist")!, type: p.get("type") ?? "paleto", gross: 0, note: "" });
  }, []);
  if (!supabase) return <p>Kas Heist memerlukan Supabase. Ikuti supabase/SETUP.md.</p>;

  const run = async (fn: string, args: Row, ok: string) => {
    setBusy(true);
    const { error } = await supabase!.rpc(fn, args);
    setBusy(false);
    toast(error ? (error.code === "23505" ? "Setoran ini sudah tercatat." : error.message) : ok);
    await load();
    return !error;
  };
  const balance = sum(d.ledger, "amount");
  const washed = d.deps.filter((x) => x.status === "washed");
  const bought = d.buys.filter((x) => !x.void);
  const stats: [string, string | number][] = [
    ["Setoran kotor (dicuci)", rupiah(sum(washed, "gross"))], ["Biaya cuci", rupiah(sum(washed, "gross") - sum(washed, "net"))],
    ["Kas bersih masuk", rupiah(sum(washed, "net"))], ["Pembelian alat", rupiah(sum(bought, "total"))],
    ["Transaksi setoran", d.deps.filter((x) => x.status !== "void").length], ["Transaksi pembelian", bought.length],
  ];
  const shown = d.deps.filter((x) => (!f.type || x.heist_type === f.type) && (!f.status || x.status === f.status) && `${x.id} ${x.by_name} ${x.note}`.toLowerCase().includes(f.q.toLowerCase()));
  const net = form ? form.gross - Math.round((form.gross * d.wash) / 100) : 0;
  const cancel = (id: string) => {
    const reason = window.prompt("Alasan pembatalan");
    if (reason) void run("kas_void", { p_id: id, p_reason: reason }, "Transaksi dibatalkan.");
  };
  const correct = (x: Row) => {
    const gross = Number(window.prompt("Nominal dirty money yang benar (angka saja)", x.gross));
    const reason = gross > 0 && window.prompt("Alasan koreksi");
    if (reason) void run("kas_correct", { p_id: x.id, p_gross: Math.round(gross), p_reason: reason }, "Nominal dikoreksi.");
  };
  const setting = (key: string, now: number) => {
    const v = window.prompt(key === "wash" ? "Persentase biaya cuci" : `Harga ${key}`, String(now));
    if (v && Number.isInteger(Number(v))) void run("kas_set", { p_key: key, p_val: Number(v) }, "Pengaturan disimpan.");
  };

  return (
    <>
      <PageHeader title="Kas Heist" />
      <section className="card mb-4 p-6">
        <p className="text-sm text-muted">Saldo kas bersih</p>
        <p className="num font-display text-4xl font-bold text-accent sm:text-5xl">{rupiah(balance)}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
          {stats.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className={`num font-semibold ${k === "Pembelian alat" ? "text-danger" : ""}`}>{v}</dd></div>)}
        </dl>
        {(canDeposit || canWash || canBuy) && (
          <div className="mt-5 flex flex-wrap gap-2">
            {canDeposit && <button className="btn btn-primary" onClick={() => setForm({ id: crypto.randomUUID(), type: "paleto", heist: "", gross: 0, note: "" })}>Tambah Setoran</button>}
            {canWash && <button className="btn btn-ghost" onClick={() => { setF({ type: "", status: "pending", q: "" }); document.getElementById("setoran")?.scrollIntoView(); }}>Konfirmasi Uang Sudah Dicuci</button>}
            {canBuy && <a className="btn btn-ghost" href="#alat">Beli Perlengkapan</a>}
            {owner && <button className="btn btn-ghost" onClick={() => setting("wash", d.wash)}>Biaya cuci {d.wash}%</button>}
          </div>
        )}
      </section>

      {canDeposit && form && (
        <form className="card mb-4 grid gap-3 p-5" onSubmit={async (e) => { e.preventDefault(); if (await run("kas_deposit", { p_id: form.id, p_heist: form.heist || null, p_type: form.type, p_gross: form.gross, p_note: form.note }, "Setoran dicatat, menunggu dicuci.")) setForm(null); }}>
          <select className="field" aria-label="Jenis heist" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value, heist: "" })}>
            {Object.entries(HEIST_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select className="field" aria-label="Transaksi heist" value={form.heist} onChange={(e) => setForm({ ...form, heist: e.target.value })}>
            <option value="">Tanpa heist terkait</option>
            {data.history.filter((h) => h.type === form.type).map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
          </select>
          <MoneyInput ariaLabel="Nominal dirty money" value={form.gross} onChange={(gross) => setForm({ ...form, gross })} placeholder="Nominal dirty money" />
          <p className="num text-sm">Biaya cuci {rupiah(form.gross - net)}, kas bersih <b className="text-accent">{rupiah(net)}</b>. Dicatat oleh {auth?.name}.</p>
          <input className="field" placeholder="Catatan (opsional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <div className="flex gap-2"><button className="btn btn-primary" disabled={busy || !form.gross}>Simpan setoran</button><button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Tutup</button></div>
        </form>
      )}

      <h2 id="alat" className="mb-3 mt-8 font-display text-xl font-semibold">Perlengkapan dan target</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {d.items.map((i) => {
          const n = qty[i.name] ?? 1;
          const total = n * i.price;
          return (
            <div key={i.name} className="card grid gap-2 p-4">
              <p className="flex items-center justify-between gap-2 font-semibold"><span className="flex items-center gap-2"><img src={toolImage(i.name)} alt="" width={32} height={32} loading="lazy" className="size-8" />{i.name}</span><span className="num">{rupiah(i.price)}</span></p>
              <p className="num text-sm">Stok tim: <b className={(d.stock[i.name] ?? 0) === 0 ? "text-danger" : "text-accent"}>{d.stock[i.name] ?? 0}</b> pcs</p>
              <progress className="h-2 w-full accent-accent" aria-label={`Target ${i.name}`} max={i.price} value={Math.min(balance, i.price)} />
              <p className="num text-sm text-muted">{Math.min(100, Math.floor((balance / i.price) * 100))}%, saldo {rupiah(balance)}, kurang {rupiah(Math.max(0, i.price - balance))}. Total dibeli: {sum(bought.filter((b) => b.item === i.name), "qty")}</p>
              {canBuy && (
                <>
                  <input className="field" type="number" min={1} max={999} aria-label={`Jumlah ${i.name}`} value={n} onChange={(e) => setQty({ ...qty, [i.name]: Math.min(999, Math.max(1, Math.floor(Number(e.target.value)) || 1)) })} />
                  <button className="btn btn-primary" disabled={busy || total > balance} onClick={async () => { if (await confirm({ title: `Beli ${n} ${i.name}?`, message: `Total ${rupiah(total)}. Saldo ${rupiah(balance)} menjadi ${rupiah(balance - total)}. Stok ${i.name} bertambah ${n}.`, confirmLabel: "Konfirmasi Pembelian" })) void run("kas_buy", { p_id: crypto.randomUUID(), p_item: i.name, p_qty: n }, "Pembelian dicatat."); }}>Beli {rupiah(total)}</button>
                </>
              )}
              {owner && <button className="btn btn-ghost" onClick={() => setting(i.name, i.price)}>Ubah harga</button>}
            </div>
          );
        })}
      </div>

      <h2 id="setoran" className="mb-3 mt-8 font-display text-xl font-semibold">Riwayat setoran</h2>
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <select className="field" aria-label="Filter jenis" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">Semua jenis</option>{Object.entries(HEIST_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <select className="field" aria-label="Filter status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Semua status</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input className="field" placeholder="Cari ID, nama, catatan" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      </div>
      <div className="card scroll-x">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="text-left text-muted"><tr>{["Tanggal", "Jenis", "Dirty money", "Biaya cuci", "Kas bersih", "Status"].map((h) => <th key={h} className="p-3">{h}</th>)}</tr></thead>
          <tbody>
            {shown.map((x) => [
              <tr key={x.id} className="border-t border-line">
                <td className="p-3"><button className="cursor-pointer underline" onClick={() => setOpen(open === x.id ? "" : x.id)}>{formatDateTime(x.created_at)}</button></td>
                <td className="p-3">{heistTypeLabel(x.heist_type as never)}</td>
                <td className="num p-3">{rupiah(Number(x.gross))}</td><td className="num p-3">{rupiah(x.gross - x.net)}</td><td className="num p-3">{rupiah(Number(x.net))}</td>
                <td className="p-3">{STATUS[x.status]} {canWash && x.status === "pending" && <button className="btn btn-primary" disabled={busy} onClick={async () => { if (await confirm({ title: "Uang sudah dicuci?", message: `${rupiah(Number(x.net))} masuk ke saldo kas.`, confirmLabel: "Konfirmasi Sudah Dicuci" })) void run("kas_wash", { p_id: x.id }, "Saldo kas bertambah."); }}>Konfirmasi</button>}</td>
              </tr>,
              open === x.id && (
                <tr key={x.id + "d"}><td colSpan={6} className="whitespace-normal p-3 text-muted">
                  ID {x.id}. Dicatat {x.by_name}. Dicuci: {x.washed_at ? formatDateTime(x.washed_at) : "belum"}. {x.note}
                  {canCorrect && x.status !== "void" && <button className="btn btn-ghost ml-2 text-danger" onClick={() => cancel(x.id)}>Batalkan</button>}
                  {canCorrect && x.status !== "void" && <button className="btn btn-ghost ml-2" onClick={() => correct(x)}>Koreksi</button>}
                </td></tr>
              ),
            ])}
          </tbody>
        </table>
      </div>

      <h2 className="mb-2 mt-8 font-display text-xl font-semibold">Riwayat pembelian</h2>
      {d.buys.map((b) => (
        <p key={b.id} className="flex flex-wrap items-center gap-2 border-t border-line py-2 text-sm">
          <span>{formatDateTime(b.created_at)}, {b.by_name}: {b.qty} {b.item}</span><span className="num text-danger">{rupiah(Number(b.total))}</span>
          {b.void ? <span>Dibatalkan</span> : canCorrect && <button className="btn-icon !w-auto px-2" onClick={() => cancel(b.id)}>Batalkan</button>}
        </p>
      ))}

      {canBuy && (
        <>
          <h2 className="mb-2 mt-8 font-display text-xl font-semibold">Aktivitas kas</h2>
          {d.log.map((l) => <p key={l.id} className="break-all text-sm text-muted">{formatDateTime(l.at)}, {l.actor_name ?? "sistem"}: {l.action} {Object.entries(l.detail ?? {}).map(([k, v]) => `${k} ${v}`).join(", ")}</p>)}
        </>
      )}
    </>
  );
}
