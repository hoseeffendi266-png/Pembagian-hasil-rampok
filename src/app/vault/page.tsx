"use client";

import { useState, type FormEvent } from "react";
import { useCan } from "@/components/auth";
import { useFeedback } from "@/components/feedback";
import { Badge, PageHeader } from "@/components/ui";
import { NEEDS_DB, useLoad, type Row } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";
import { ITEMS } from "@/lib/loot";
import { supabase } from "@/lib/supabase";

const fmt = (id: string, n: number) => (id === "dirty-money" ? rupiah(n) : n.toLocaleString("id-ID"));
const label = (id: string) => ITEMS.find((i) => i.id === id)?.name ?? id;

export default function VaultPage() {
  const manage = useCan("TREASURY_PURCHASE");
  const detail = useCan("HEIST_READ");
  const { toast } = useFeedback();
  const [mode, setMode] = useState<"" | "masuk" | "keluar" | "koreksi">("");
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useLoad(async () => {
    const s = await supabase!.rpc("vault_stock");
    if (s.error) throw new Error("Gagal memuat. Pastikan supabase/vault.sql sudah dijalankan.");
    const [tx, rc, h] = await Promise.all([
      supabase!.from("vault_transactions").select().order("at", { ascending: false }).limit(1000),
      supabase!.from("vault_receipts").select("id,heist_id").limit(1000),
      supabase!.from("heists").select("id,data").limit(200),
    ]);
    return { stock: s.data as Row[], tx: (tx.data ?? []) as Row[], rc: (rc.data ?? []) as Row[], heists: (h.data ?? []) as Row[] };
  }, { stock: [] as Row[], tx: [] as Row[], rc: [] as Row[], heists: [] as Row[] });
  if (!supabase) return <p>{NEEDS_DB}</p>;

  const of = (id: string): Row => data.stock.find((s) => s.item === id) ?? { stock: 0, total_in: 0, total_out: 0 };
  // saldo berjalan: mundur dari stok saat ini
  const run: Record<string, number> = Object.fromEntries(data.stock.map((s) => [s.item, Number(s.stock)]));
  const rows = data.tx.map((t) => { const saldo = run[t.item]; run[t.item] -= t.delta; return { ...t, saldo } as Row; })
    .filter((t) => {
      const day = new Date(t.at).toLocaleDateString("sv");
      return (!f.item || t.item === f.item) && (!f.type || t.heist_type === f.type) && (!f.kind || t.kind === f.kind) && (!f.from || day >= f.from) && (!f.to || day <= f.to);
    });
  const heist = data.heists.find((h) => h.id === f.heist);
  const ref: Row = heist?.data?.loot?.counts ?? {};
  const received = (item: string): number => {
    const ids = new Set(data.rc.filter((r) => r.heist_id === f.heist).map((r) => r.id));
    return data.tx.filter((t) => ids.has(t.receipt_id) && t.item === item).reduce((a, t) => a + Number(t.delta), 0);
  };
  const set = (k: string) => ({ value: f[k] ?? "", onChange: (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value })) });
  const start = (m: typeof mode) => { setMode(m); setF({ id: crypto.randomUUID() }); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error: err } = mode === "masuk"
      ? await supabase!.rpc("vault_receive", { p_id: f.id, p_heist: f.heist, p_note: f.note ?? "", p_items: Object.fromEntries(ITEMS.filter((i) => Number(f["q" + i.id]) > 0).map((i) => [i.id, Number(f["q" + i.id])])) })
      : mode === "keluar"
        ? await supabase!.rpc("vault_out", { p_id: f.id, p_item: f.item, p_qty: Number(f.qty), p_to: f.recipient, p_purpose: f.purpose, p_note: f.note ?? "" })
        : await supabase!.rpc("vault_adjust", { p_id: f.id, p_item: f.item, p_delta: Number(f.qty), p_reason: f.note ?? "" });
    setBusy(false);
    toast(err ? err.message : "Transaksi vault dicatat.", err ? "error" : "ok");
    if (!err) { setMode(""); setF({}); await reload(); }
  };

  return (
    <>
      <PageHeader title="Heist Vault" description="Barang hasil rampokan di brankas bersama. Terpisah dari kas dan stok alat."
        actions={manage && <>
          <button className="btn btn-primary" onClick={() => start("masuk")}>Tambah Barang ke Vault</button>
          <button className="btn btn-ghost" onClick={() => start("keluar")}>Barang Keluar</button>
          <button className="btn btn-ghost" onClick={() => start("koreksi")}>Koreksi</button>
        </>} />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}

      {manage && mode && (
        <form onSubmit={submit} className="card mb-6 grid max-w-xl gap-3 p-5">
          {mode === "masuk" ? <>
            <select className="field" required aria-label="Heist asal" {...set("heist")}>
              <option value="">Pilih heist asal</option>
              {data.heists.map((h) => <option key={h.id} value={h.id}>{h.data?.title || h.id}</option>)}
            </select>
            {ITEMS.map((i) => (
              <label key={i.id} className="grid grid-cols-[1fr_9rem] items-center gap-3 text-sm">
                <span>{i.name}
                  {f.heist && <span className="block text-xs text-muted">Tercatat di heist {fmt(i.id, ref[i.id] ?? 0)}, sudah masuk {fmt(i.id, received(i.id))}, selisih <b className={received(i.id) + Number(f["q" + i.id] || 0) === (ref[i.id] ?? 0) ? "" : "text-warn"}>{fmt(i.id, received(i.id) + Number(f["q" + i.id] || 0) - (ref[i.id] ?? 0))}</b></span>}
                </span>
                <input className="field num" type="number" min={0} step={1} placeholder="Diterima" {...set("q" + i.id)} />
              </label>
            ))}
          </> : <>
            <select className="field" required aria-label="Jenis barang" {...set("item")}>
              <option value="">Pilih barang</option>
              {ITEMS.map((i) => <option key={i.id} value={i.id}>{i.name} (tersedia {fmt(i.id, of(i.id).stock)})</option>)}
            </select>
            <input className="field" type="number" required step={1} min={mode === "keluar" ? 1 : undefined} max={mode === "keluar" && f.item ? of(f.item).stock : undefined} placeholder={mode === "keluar" ? "Jumlah" : "Selisih (+ atau −)"} {...set("qty")} />
            {mode === "keluar" && <>
              <input className="field" required placeholder="Nama penerima" maxLength={60} {...set("recipient")} />
              <input className="field" required placeholder="Tujuan pengeluaran" maxLength={120} {...set("purpose")} />
            </>}
          </>}
          <input className="field" required={mode === "koreksi"} placeholder={mode === "koreksi" ? "Alasan koreksi (wajib)" : "Catatan (opsional)"} maxLength={200} {...set("note")} />
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={busy}>{mode === "masuk" ? "Konfirmasi Barang Masuk" : mode === "keluar" ? "Konfirmasi Barang Keluar" : "Simpan Koreksi"}</button>
            <button type="button" className="btn btn-ghost" onClick={() => start("")}>Batal</button>
          </div>
        </form>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {ITEMS.map((i) => (
          <article key={i.id} className="card grid gap-2 p-4 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/images/heist-items/${i.id}.png`} alt={i.name} className="mx-auto h-28 w-full object-contain" />
            <h2 className="font-display font-semibold">{i.name}</h2>
            <p className="num font-display text-3xl font-bold text-accent">{fmt(i.id, of(i.id).stock)}</p>
            <p className="text-xs text-muted">Masuk {fmt(i.id, of(i.id).total_in)}, keluar {fmt(i.id, of(i.id).total_out)}</p>
            {detail && <a href="#riwayat" className="btn btn-ghost" onClick={() => { setMode(""); setF({ item: i.id }); }}>Detail</a>}
          </article>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted">Total tersimpan: {ITEMS.filter((i) => i.id !== "dirty-money").reduce((a, i) => a + Number(of(i.id).stock), 0).toLocaleString("id-ID")} barang, ditambah Dirty Money {rupiah(of("dirty-money").stock)}</p>

      {detail && (
        <section id="riwayat" className="mt-8 grid gap-3">
          <h2 className="font-display text-xl font-semibold">Vault History</h2>
          {!mode && <div className="flex flex-wrap gap-2">
            <select className="field w-44" aria-label="Barang" {...set("item")}><option value="">Semua barang</option>{ITEMS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
            <select className="field w-44" aria-label="Jenis heist" {...set("type")}><option value="">Semua heist</option>{[...new Set(data.tx.map((t) => t.heist_type).filter(Boolean))].map((t) => <option key={t}>{t}</option>)}</select>
            <select className="field w-44" aria-label="Aktivitas" {...set("kind")}><option value="">Semua aktivitas</option><option value="masuk">Masuk</option><option value="keluar">Keluar</option><option value="koreksi">Koreksi</option></select>
            <input className="field w-44" type="date" aria-label="Dari tanggal" {...set("from")} />
            <input className="field w-44" type="date" aria-label="Sampai tanggal" {...set("to")} />
          </div>}
          <div className="card scroll-x">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="text-left text-muted"><tr>{["Tanggal", "Heist", "Barang", "Masuk", "Keluar", "Saldo", "Oleh", "Keterangan"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
              <tbody>{rows.map((t) => (
                <tr key={t.id} className="border-t border-line">
                  <td className="p-3">{formatDateTime(t.at)}</td><td className="p-3">{t.heist_title ?? "-"}</td><td className="p-3">{label(t.item)} {t.kind === "koreksi" && <Badge tone="warn">Koreksi</Badge>}</td>
                  <td className="num p-3">{t.delta > 0 ? fmt(t.item, t.delta) : "-"}</td><td className="num p-3">{t.delta < 0 ? fmt(t.item, -t.delta) : "-"}</td><td className="num p-3">{fmt(t.item, t.saldo)}</td>
                  <td className="p-3">{t.actor_name}</td><td className="p-3 text-muted">{[t.recipient, t.purpose, t.note].filter(Boolean).join(", ")}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
