"use client";

import { useMemo, useState } from "react";
import { PageHeader } from "@/components/ui";
import { NEEDS_DB, useLoad, type Row } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { supabase } from "@/lib/supabase";

interface Line {
  key: string;
  at: string;
  name: string;
  item: string;
  qty: number;
  activity: string;
  status: string;
  note?: string;
}

const KIND: Record<string, string> = { beli: "Pembelian", tambah: "Penambahan stok", keluar: "Pengambilan", koreksi: "Koreksi stok", "batal beli": "Pembatalan pembelian" };

export default function InventoryHistoryPage() {
  const { data, loading, error } = useLoad(
    async () => {
      const [led, req] = await Promise.all([
        supabase!.from("inventory_stock_ledger").select().order("at", { ascending: false }).limit(400),
        supabase!.from("inventory_requests").select().order("created_at", { ascending: false }).limit(400),
      ]);
      if (led.error || req.error) throw new Error("Gagal memuat riwayat inventory.");
      return { led: led.data as Row[], req: req.data as Row[] };
    },
    { led: [] as Row[], req: [] as Row[] },
  );
  const [f, setF] = useState({ item: "", activity: "", q: "" });

  const lines = useMemo(() => {
    const out: Line[] = [];
    for (const r of data.req) {
      out.push({ key: "r" + r.id, at: r.created_at, name: r.user_name, item: r.item, qty: r.qty, activity: "Request", status: "Pending", note: r.note });
      if (r.status === "rejected") out.push({ key: "x" + r.id, at: r.decided_at, name: r.decided_by_name, item: r.item, qty: r.qty, activity: "Penolakan", status: "Rejected", note: r.reject_reason });
      if (r.status === "approved") out.push({ key: "a" + r.id, at: r.decided_at, name: r.decided_by_name, item: r.item, qty: r.approved_qty, activity: "Persetujuan", status: "Approved", note: `untuk ${r.user_name}` });
    }
    for (const l of data.led) {
      out.push({ key: "l" + l.id, at: l.at, name: l.kind === "keluar" ? (l.target_name ?? "-") : (l.actor_name ?? "-"), item: l.item, qty: l.delta, activity: KIND[l.kind] ?? l.kind, status: l.kind === "keluar" ? "Approved" : "Selesai", note: l.note ?? undefined });
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }, [data]);

  if (!supabase) return <p>{NEEDS_DB}</p>;
  const items = [...new Set(lines.map((l) => l.item))];
  const acts = [...new Set(lines.map((l) => l.activity))];
  const shown = lines.filter((l) => (!f.item || l.item === f.item) && (!f.activity || l.activity === f.activity) && `${l.name} ${l.note ?? ""}`.toLowerCase().includes(f.q.toLowerCase()));
  const tone = (s: string) => (s === "Approved" || s === "Selesai" ? "text-accent" : s === "Rejected" ? "text-danger" : "text-warn");

  return (
    <>
      <PageHeader title="Inventory History" description="Semua aktivitas stok: pembelian, penambahan, permintaan, persetujuan, penolakan, pengambilan, dan koreksi. Setiap baris mencatat pelaku dan waktu." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <select className="field" aria-label="Filter barang" value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })}><option value="">Semua barang</option>{items.map((i) => <option key={i}>{i}</option>)}</select>
        <select className="field" aria-label="Filter aktivitas" value={f.activity} onChange={(e) => setF({ ...f, activity: e.target.value })}><option value="">Semua aktivitas</option>{acts.map((i) => <option key={i}>{i}</option>)}</select>
        <input className="field" placeholder="Cari nama atau catatan" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      </div>
      <div className="card scroll-x">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="text-left text-muted"><tr>{["Tanggal", "Nama", "Barang", "Jumlah", "Aktivitas", "Status", "Catatan"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {loading && <tr><td className="p-4 text-muted" colSpan={7}>Memuat…</td></tr>}
            {shown.map((l) => (
              <tr key={l.key} className="border-t border-line">
                <td className="p-3">{formatDateTime(l.at)}</td><td className="p-3">{l.name}</td><td className="p-3">{l.item}</td>
                <td className={`num p-3 ${l.qty < 0 ? "text-danger" : ""}`}>{l.qty > 0 && ["Pembelian", "Penambahan stok", "Koreksi stok"].includes(l.activity) ? "+" : ""}{l.qty}</td>
                <td className="p-3">{l.activity}</td><td className={`p-3 font-medium ${tone(l.status)}`}>{l.status}</td>
                <td className="max-w-64 truncate p-3 text-muted">{l.note ?? ""}</td>
              </tr>
            ))}
            {!loading && shown.length === 0 && <tr><td className="p-4 text-muted" colSpan={7}>Tidak ada aktivitas.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
