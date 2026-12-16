"use client";

import { History, Inbox, Minus, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useCan } from "@/components/auth";
import { useFeedback } from "@/components/feedback";
import { Badge, PageHeader } from "@/components/ui";
import { NEEDS_DB, loadInventory, toolImage, useLoad, type InvItem } from "@/lib/db";
import { rupiah } from "@/lib/format";
import { supabase } from "@/lib/supabase";

function ItemCard({ item, onChanged }: { item: InvItem; onChanged: () => Promise<void> }) {
  const canRequest = useCan("ITEM_REQUEST_CREATE");
  const canManage = useCan("INVENTORY_UPDATE");
  const canBuy = useCan("TREASURY_PURCHASE");
  const { toast } = useFeedback();
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"tambah" | "koreksi">("tambah");
  const [amount, setAmount] = useState(1);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const act = async (fn: string, args: Record<string, unknown>, ok: string, done: () => void) => {
    setBusy(true);
    const { error } = await supabase!.rpc(fn, args);
    setBusy(false);
    if (error) return toast(error.message, "error");
    toast(ok);
    done();
    await onChanged();
  };

  return (
    <article id={item.name.toLowerCase().replace(/\s+/g, "-")} className="card flex flex-col gap-4 p-5">
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={toolImage(item.name)} alt={item.name} width={64} height={64} loading="lazy" decoding="async" className="size-16 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-semibold">{item.name}</h2>
          <p className="num text-sm text-muted">{item.price > 0 ? `Harga ${rupiah(item.price)}` : "Stok ditambah manual"}</p>
        </div>
        <div className="text-right">
          <p className={`num font-display text-4xl font-bold ${item.stock === 0 ? "text-danger" : "text-accent"}`}>{item.stock}</p>
          <p className="text-xs text-muted">{item.stock === 0 ? "Habis" : "pcs tersedia"}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-xl bg-panel2 px-3 py-2"><dt className="text-xs text-muted">Total masuk</dt><dd className="num font-medium">{item.total_in}</dd></div>
        <div className="rounded-xl bg-panel2 px-3 py-2"><dt className="text-xs text-muted">Total keluar</dt><dd className="num font-medium">{item.total_out}</dd></div>
      </dl>

      {canRequest && (
        <form
          className="grid gap-2 border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act("inv_request", { p_id: crypto.randomUUID(), p_item: item.name, p_qty: qty, p_note: note }, "Permintaan dikirim ke Admin. Stok belum berkurang sampai disetujui.", () => { setQty(1); setNote(""); });
          }}
        >
          <div className="flex gap-2">
            <input className="field w-24 shrink-0" type="number" min={1} max={999} aria-label={`Jumlah ${item.name}`} value={qty} onChange={(e) => setQty(Math.min(999, Math.max(1, Math.floor(Number(e.target.value)) || 1)))} />
            <input className="field" placeholder="Alasan / catatan (opsional)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {qty > item.stock && <p className="text-xs text-warn">Jumlah melebihi stok saat ini ({item.stock}). Permintaan tetap bisa diajukan, tetapi hanya bisa disetujui sesuai stok.</p>}
          <button className="btn btn-primary" disabled={busy}>Request Item</button>
        </form>
      )}

      {canManage && (
        <form
          className="grid gap-2 border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === "tambah") void act("inv_add", { p_item: item.name, p_qty: amount, p_note: reason }, "Stok ditambah.", () => setReason(""));
            else void act("inv_correct", { p_item: item.name, p_delta: amount, p_reason: reason }, "Koreksi stok dicatat.", () => setReason(""));
          }}
        >
          <div className="flex gap-2">
            <select className="field w-36 shrink-0" aria-label="Jenis perubahan" value={mode} onChange={(e) => { setMode(e.target.value as "tambah" | "koreksi"); setAmount(1); }}>
              <option value="tambah">Tambah stok</option>
              <option value="koreksi">Koreksi (+/−)</option>
            </select>
            <div className="flex items-center gap-1">
              {mode === "koreksi" && <button type="button" className="btn-icon" aria-label="Kurangi" onClick={() => setAmount((a) => (a === 1 ? -1 : a - 1))}><Minus className="size-4" /></button>}
              <input className="field num w-20" type="number" aria-label="Jumlah perubahan" value={amount} onChange={(e) => { const v = Math.floor(Number(e.target.value)) || 0; setAmount(mode === "tambah" ? Math.max(1, v) : v); }} />
              {mode === "koreksi" && <button type="button" className="btn-icon" aria-label="Tambah" onClick={() => setAmount((a) => (a === -1 ? 1 : a + 1))}><Plus className="size-4" /></button>}
            </div>
          </div>
          <input className="field" placeholder={mode === "koreksi" ? "Alasan koreksi (wajib)" : "Catatan (opsional)"} maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button className="btn btn-ghost" disabled={busy || amount === 0 || (mode === "koreksi" && !reason.trim())}>{mode === "tambah" ? "Simpan penambahan" : "Simpan koreksi"}</button>
        </form>
      )}
      {canBuy && item.price > 0 && (
        <Link href="/treasury#alat" className="inline-flex items-center gap-2 text-sm text-accent underline-offset-2 hover:underline">
          <Wallet className="size-4" /> Beli dengan kas (stok bertambah otomatis)
        </Link>
      )}
    </article>
  );
}

export default function InventoryPage() {
  const canRequest = useCan("ITEM_REQUEST_CREATE");
  const canManage = useCan("INVENTORY_UPDATE");
  const { data: items, loading, error, reload } = useLoad(loadInventory, [] as InvItem[]);
  if (!supabase) return <p>{NEEDS_DB}</p>;
  const total = items.reduce((s, i) => s + i.stock, 0);

  return (
    <>
      <PageHeader
        title="Inventory Stock"
        description="Stok perlengkapan heist milik tim (bukan milik pribadi). Stok bertambah lewat pembelian Admin dan berkurang hanya setelah permintaan disetujui."
        actions={
          <>
            <span className="mr-1 hidden items-center gap-1 sm:flex" aria-hidden="true">{["pistol", "keycard", "heist-bag"].map((n) => (/* eslint-disable-next-line @next/next/no-img-element */ <img key={n} src={`/images/art/${n}.svg`} alt="" width={40} height={40} loading="lazy" className="size-10 opacity-80" />))}</span>
            <Badge>{total} pcs total</Badge>
            {canRequest && <Link href="/permintaan" className="btn btn-ghost"><Inbox className="size-4" /> Permintaan saya</Link>}
            {canManage && <Link href="/inventory/riwayat" className="btn btn-ghost"><History className="size-4" /> Riwayat</Link>}
          </>
        }
      />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      {loading ? <p className="text-sm text-muted">Memuat stok…</p> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{items.map((i) => <ItemCard key={i.name} item={i} onChanged={reload} />)}</div>
      )}
    </>
  );
}
