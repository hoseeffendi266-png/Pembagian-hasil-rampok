"use client";

import { Bell, Check, X } from "lucide-react";
import { useState } from "react";
import { useCan } from "@/components/auth";
import { useFeedback } from "@/components/feedback";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { NEEDS_DB, loadInventory, useLoad, type InvItem, type Row } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { supabase } from "@/lib/supabase";

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Menunggu Persetujuan", cls: "text-warn" },
  approved: { label: "Approved", cls: "text-accent" },
  rejected: { label: "Rejected", cls: "text-danger" },
};

function RequestCard({ r, stock, onDone }: { r: Row; stock: number; onDone: () => Promise<void> }) {
  const { toast } = useFeedback();
  const [qty, setQty] = useState(Math.max(1, Math.min(r.qty, stock || 1)));
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const over = qty > stock;

  const decide = async (approve: boolean) => {
    setBusy(true);
    const { error } = await supabase!.rpc("inv_decide", { p_id: r.id, p_approve: approve, p_qty: approve ? qty : null, p_reason: approve ? null : reason });
    setBusy(false);
    toast(error ? error.message : approve ? `Disetujui ${qty} ${r.item}. Stok berkurang.` : "Permintaan ditolak.", error ? "error" : "ok");
    await onDone();
  };

  return (
    <li className="card grid gap-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-display text-lg font-semibold">{r.user_name} <span className="text-muted">meminta</span> {r.qty} {r.item}</p>
          <p className="text-sm text-muted">{formatDateTime(r.created_at)} · stok saat ini <b className={stock === 0 ? "text-danger" : "text-fg"}>{stock}</b></p>
        </div>
        <Badge tone="warn">Pending</Badge>
      </div>
      {r.note && <p className="rounded-xl bg-panel2 px-3 py-2 text-sm">“{r.note}”</p>}
      {rejecting ? (
        <div className="grid gap-2">
          <input className="field" autoFocus placeholder="Alasan penolakan (wajib)" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex gap-2">
            <button className="btn btn-danger" disabled={busy || !reason.trim()} onClick={() => decide(false)}>Tolak permintaan</button>
            <button className="btn btn-ghost" onClick={() => setRejecting(false)}>Batal</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-muted">
            Jumlah disetujui
            <input className="field num w-24" type="number" min={1} max={r.qty} value={qty} onChange={(e) => setQty(Math.min(r.qty, Math.max(1, Math.floor(Number(e.target.value)) || 1)))} />
          </label>
          <button className="btn btn-primary" disabled={busy || over || stock === 0} onClick={() => decide(true)}><Check className="size-4" /> APPROVE</button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => setRejecting(true)}><X className="size-4" /> REJECT</button>
          {over && <p className="w-full text-sm text-warn">Jumlah melebihi stok ({stock}). Kecilkan jumlah yang disetujui atau tolak permintaan.</p>}
        </div>
      )}
    </li>
  );
}

function ApproverView() {
  const { data, loading, error, reload } = useLoad(
    async () => {
      const [req, inv] = await Promise.all([supabase!.from("inventory_requests").select().order("created_at", { ascending: false }).limit(200), loadInventory()]);
      if (req.error) throw new Error("Gagal memuat permintaan.");
      return { req: req.data as Row[], inv };
    },
    { req: [] as Row[], inv: [] as InvItem[] },
  );
  const stock = (name: string) => data.inv.find((i) => i.name === name)?.stock ?? 0;
  const pending = data.req.filter((r) => r.status === "pending").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const done = data.req.filter((r) => r.status !== "pending").slice(0, 40);

  return (
    <>
      <PageHeader title="Item Requests" description="Stok baru berkurang setelah kamu menekan APPROVE. Dua persetujuan bersamaan tidak bisa membuat stok minus." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <h2 className="mb-3 font-display text-xl font-semibold">Menunggu persetujuan ({pending.length})</h2>
      {loading ? <p className="text-sm text-muted">Memuat…</p> : pending.length === 0 ? (
        <EmptyState icon={Check} title="Tidak ada permintaan" text="Semua permintaan barang sudah diproses." />
      ) : (
        <ul className="grid gap-3">{pending.map((r) => <RequestCard key={r.id} r={r} stock={stock(r.item)} onDone={reload} />)}</ul>
      )}
      {done.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Sudah diproses</h2>
          <div className="card scroll-x">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="text-left text-muted"><tr>{["Diproses", "Pemohon", "Barang", "Diminta", "Disetujui", "Status", "Oleh / alasan"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
              <tbody>{done.map((r) => (
                <tr key={r.id} className="border-t border-line"><td className="p-3">{formatDateTime(r.decided_at)}</td><td className="p-3">{r.user_name}</td><td className="p-3">{r.item}</td><td className="num p-3">{r.qty}</td><td className="num p-3">{r.approved_qty ?? "-"}</td>
                  <td className={`p-3 font-medium ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</td><td className="p-3 text-muted">{r.decided_by_name}{r.reject_reason ? `: ${r.reject_reason}` : ""}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function MyRequestsView() {
  const { toast } = useFeedback();
  const { data, loading, error, reload } = useLoad(
    async () => {
      const [req, notes] = await Promise.all([
        supabase!.from("inventory_requests").select().order("created_at", { ascending: false }).limit(100),
        supabase!.from("notifications").select().order("created_at", { ascending: false }).limit(20),
      ]);
      if (req.error) throw new Error("Gagal memuat permintaan.");
      return { req: req.data as Row[], notes: (notes.data ?? []) as Row[] };
    },
    { req: [] as Row[], notes: [] as Row[] },
  );
  const unread = data.notes.filter((n) => !n.read).length;
  return (
    <>
      <PageHeader title="My Item Requests" description="Status permintaan barangmu. Stok tidak berkurang sebelum Bendahara menyetujui." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      {data.notes.length > 0 && (
        <section className="card mb-6 p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><Bell className="size-4" /> Notifikasi {unread > 0 && <Badge tone="warn">{unread} baru</Badge>}</h2>
            {unread > 0 && <button className="text-sm text-accent underline-offset-2 hover:underline" onClick={async () => { const { error: e } = await supabase!.rpc("notif_read_all"); if (e) toast(e.message, "error"); await reload(); }}>Tandai dibaca</button>}
          </div>
          <ul className="mt-3 grid gap-2">{data.notes.map((n) => <li key={n.id} className={`text-sm ${n.read ? "text-muted" : "font-medium"}`}>{n.text} <span className="text-xs text-muted">· {formatDateTime(n.created_at)}</span></li>)}</ul>
        </section>
      )}
      {loading ? <p className="text-sm text-muted">Memuat…</p> : data.req.length === 0 ? (
        <EmptyState icon={Bell} title="Belum ada permintaan" text="Buka menu Inventory, pilih barang, lalu tekan Request Item." />
      ) : (
        <div className="card scroll-x">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="text-left text-muted"><tr>{["Tanggal", "Barang", "Diminta", "Disetujui", "Status", "Catatan"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>{data.req.map((r) => (
              <tr key={r.id} className="border-t border-line"><td className="p-3">{formatDateTime(r.created_at)}</td><td className="p-3">{r.item}</td><td className="num p-3">{r.qty}</td><td className="num p-3">{r.approved_qty ?? "-"}</td>
                <td className={`p-3 font-medium ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</td><td className="p-3 text-muted">{r.reject_reason ? `Ditolak: ${r.reject_reason}` : (r.note ?? "")}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function RequestsPage() {
  const approver = useCan("INVENTORY_REQUEST_APPROVE");
  if (!supabase) return <p>{NEEDS_DB}</p>;
  return approver ? <ApproverView /> : <MyRequestsView />;
}
