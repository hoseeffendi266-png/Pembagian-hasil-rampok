"use client";

import { ArrowDownToLine, Banknote, Bell, CalendarCheck, Inbox, Package, PiggyBank, PlusCircle, Wallet, Wrench } from "lucide-react";
import Link from "next/link";
import { useCan } from "@/components/auth";
import { useFeedback } from "@/components/feedback";
import { Stat } from "@/components/balance-parts";
import { AnimatedNumber, Badge, EmptyState, PageHeader } from "@/components/ui";
import { NEEDS_DB, loadInventory, toolImage, useLoad, type InvItem, type Row } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";
import { heistTypeLabel } from "@/lib/heist-types";
import { supabase } from "@/lib/supabase";
import type { HeistType } from "@/lib/types";

const sum = (rows: Row[], k: string) => rows.reduce((s, r) => s + Number(r[k]), 0);

export function StockGrid({ items, href = "/inventory", cta }: { items: InvItem[]; href?: string; cta?: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((i) => (
        <Link key={i.name} href={href} className="card flex flex-col items-center gap-2 p-4 text-center transition-colors hover:border-muted/60">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={toolImage(i.name)} alt="" className="size-14" />
          <p className="text-sm font-medium">{i.name}</p>
          <p className={`num font-display text-2xl font-bold ${i.stock === 0 ? "text-danger" : "text-accent"}`}>{i.stock}</p>
          <p className="text-xs text-muted">{i.stock === 0 ? "Habis" : cta ?? "pcs tersedia"}</p>
        </Link>
      ))}
    </div>
  );
}

/** Ringkasan Personal Balance untuk Bendahara/Owner. Angka dari database; terpisah dari saldo kas bersama. */
export function BalanceSummary() {
  const canSee = useCan("PERSONAL_BALANCE_READ");
  const { data: d } = useLoad(
    async () => {
      const r = await supabase!.rpc("pb_dashboard");
      if (r.error) throw new Error(r.error.message);
      return ((r.data as Row[])[0] ?? {}) as Row;
    },
    {} as Row,
  );
  if (!supabase || !canSee) return null;
  const n = (k: string) => Number(d[k] ?? 0);
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold">Saldo pribadi member</h2>
        <div className="flex gap-4 text-sm">
          <Link href="/withdrawal" className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"><ArrowDownToLine className="size-4" /> Withdrawal Requests</Link>
          <Link href="/payout" className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"><CalendarCheck className="size-4" /> Weekly Payout</Link>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Total saldo seluruh member" value={rupiah(n("total_balance"))} />
        <Stat label="Withdrawal menunggu persetujuan" value={n("pending_count")} tone={n("pending_count") ? "warn" : undefined} hint={rupiah(n("pending_amount"))} />
        <Stat label="Saldo yang sudah dicadangkan" value={rupiah(n("total_reserved"))} />
        <Stat label="Pembayaran mingguan (minggu ini)" value={rupiah(n("weekly_paid"))} tone="accent" />
        <Stat label="Pembayaran belum diselesaikan" value={n("unsettled")} tone={n("unsettled") ? "warn" : undefined} hint="member masih punya sisa" />
      </div>
    </section>
  );
}

export function TreasuryDashboard({ readOnly }: { readOnly?: boolean }) {
  const canDeposit = useCan("TREASURY_DEPOSIT_CREATE");
  const canWash = useCan("TREASURY_LAUNDER_CONFIRM");
  const canBuy = useCan("TREASURY_PURCHASE");
  const canDecide = useCan("INVENTORY_REQUEST_APPROVE");
  const { data: d, loading, error } = useLoad(
    async () => {
      const q = (t: string) => supabase!.from(t).select();
      const [led, dep, buy, inv, req] = await Promise.all([q("t_ledger"), q("t_deposits"), q("t_purchases"), loadInventory(), q("inventory_requests")]);
      if (led.error || dep.error || buy.error) throw new Error("Gagal memuat data kas.");
      return {
        balance: sum(led.data as Row[], "amount"),
        pending: (dep.data as Row[]).filter((x) => x.status === "pending"),
        spent: sum((buy.data as Row[]).filter((x) => !x.void), "total"),
        items: inv,
        requests: ((req.data ?? []) as Row[]).filter((x) => x.status === "pending"),
      };
    },
    { balance: 0, pending: [] as Row[], spent: 0, items: [] as InvItem[], requests: [] as Row[] },
  );
  if (!supabase) return <p>{NEEDS_DB}</p>;
  const stockTotal = d.items.reduce((s, i) => s + i.stock, 0);

  return (
    <>
      <PageHeader title={readOnly ? "Dashboard" : "Treasury Dashboard"} description="Kas bersama tim dan stok perlengkapan. Saldo pribadi member disimpan terpisah." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <section className="card p-6 sm:p-8">
        <p className="text-sm text-muted">Saldo kas bersama</p>
        <p className="mt-1 font-display text-5xl font-bold text-accent sm:text-6xl">{loading ? "…" : <AnimatedNumber value={d.balance} />}</p>
        {!readOnly && (
          <div className="mt-6 flex flex-wrap gap-2">
            {canDeposit && <Link href="/treasury?aksi=setoran" className="btn btn-primary"><PlusCircle className="size-4" /> Tambah Setoran</Link>}
            {canWash && <Link href="/treasury#setoran" className="btn btn-ghost"><Banknote className="size-4" /> Konfirmasi Pencucian</Link>}
            {canBuy && <Link href="/treasury#alat" className="btn btn-ghost"><Wrench className="size-4" /> Pembelian Alat</Link>}
          </div>
        )}
      </section>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Link href="/treasury#setoran" className="card p-5 transition-colors hover:border-muted/60">
          <p className="text-sm text-muted">Setoran belum dicuci</p>
          <p className="num mt-1 font-display text-2xl font-bold">{rupiah(sum(d.pending, "gross"))}</p>
          <p className="text-xs text-muted">{d.pending.length} transaksi menunggu konfirmasi</p>
        </Link>
        <div className="card p-5">
          <p className="text-sm text-muted">Total pengeluaran (pembelian alat)</p>
          <p className="num mt-1 font-display text-2xl font-bold text-danger">{rupiah(d.spent)}</p>
        </div>
        <Link href="/permintaan" className="card p-5 transition-colors hover:border-muted/60">
          <p className="flex items-center gap-2 text-sm text-muted"><Inbox className="size-4" /> Permintaan barang menunggu</p>
          <p className={`num mt-1 font-display text-2xl font-bold ${d.requests.length ? "text-warn" : ""}`}>{d.requests.length}</p>
          <p className="text-xs text-muted">{canDecide ? "Buka untuk menyetujui / menolak" : "Menunggu Bendahara"}</p>
        </Link>
      </div>

      {!readOnly && <BalanceSummary />}

      <div className="mb-3 mt-8 flex items-baseline justify-between">
        <h2 className="font-display text-xl font-semibold">Stok perlengkapan <span className="num text-base font-normal text-muted">({stockTotal} pcs)</span></h2>
        <Link href="/inventory" className="text-sm text-accent underline-offset-2 hover:underline">Kelola stok</Link>
      </div>
      <StockGrid items={d.items} />
    </>
  );
}

export function OwnerStrip() {
  return (
    <>
      <OwnerCards />
      <div className="-mt-2 mb-6"><BalanceSummary /></div>
    </>
  );
}

function OwnerCards() {
  const { data: d } = useLoad(
    async () => {
      const [led, inv, req] = await Promise.all([supabase!.from("t_ledger").select(), loadInventory(), supabase!.from("inventory_requests").select().eq("status", "pending")]);
      return { balance: sum((led.data ?? []) as Row[], "amount"), stock: inv.reduce((s, i) => s + i.stock, 0), pending: (req.data ?? []).length };
    },
    { balance: 0, stock: 0, pending: 0 },
  );
  if (!supabase) return null;
  return (
    <div className="mb-6 grid gap-3 sm:grid-cols-3">
      <Link href="/treasury" className="card flex items-center gap-3 p-4 transition-colors hover:border-muted/60">
        <Wallet className="size-5 text-accent" />
        <div><p className="text-xs text-muted">Saldo kas bersama</p><p className="num font-semibold">{rupiah(d.balance)}</p></div>
      </Link>
      <Link href="/permintaan" className="card flex items-center gap-3 p-4 transition-colors hover:border-muted/60">
        <Inbox className="size-5 text-warn" />
        <div><p className="text-xs text-muted">Permintaan barang menunggu</p><p className="num font-semibold">{d.pending}</p></div>
      </Link>
      <Link href="/inventory" className="card flex items-center gap-3 p-4 transition-colors hover:border-muted/60">
        <Package className="size-5 text-accent" />
        <div><p className="text-xs text-muted">Total stok perlengkapan</p><p className="num font-semibold">{d.stock} pcs</p></div>
      </Link>
    </div>
  );
}

export function MemberDashboard() {
  const { toast } = useFeedback();
  const { data: d, loading, reload } = useLoad(
    async () => {
      const [acc, hist, notes, inv, reqs] = await Promise.all([
        supabase!.from("personal_balance_accounts").select().maybeSingle(),
        supabase!.rpc("my_heist_history"),
        supabase!.from("notifications").select().order("created_at", { ascending: false }).limit(6),
        loadInventory(),
        supabase!.from("inventory_requests").select().eq("status", "pending"),
      ]);
      return {
        balance: Math.max(0, Number((acc.data as Row | null)?.balance ?? 0) - Number((acc.data as Row | null)?.reserved ?? 0)),
        history: ((hist.data ?? []) as Row[]).slice(0, 4),
        notes: (notes.data ?? []) as Row[],
        items: inv,
        pending: (reqs.data ?? []).length,
      };
    },
    { balance: 0, history: [] as Row[], notes: [] as Row[], items: [] as InvItem[], pending: 0 },
  );
  if (!supabase) return <p>{NEEDS_DB}</p>;
  const unread = d.notes.filter((n) => !n.read).length;

  return (
    <>
      <PageHeader title="My Dashboard" description="Saldo pribadi, heist yang kamu ikuti, dan perlengkapan yang bisa diminta." />
      <section className="card p-6 sm:p-8">
        <p className="flex items-center gap-2 text-sm text-muted"><PiggyBank className="size-4" /> Saldo pribadi tersedia</p>
        <p className="mt-1 font-display text-5xl font-bold text-accent sm:text-6xl">{loading ? "…" : <AnimatedNumber value={d.balance} />}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/saldo#request" className="btn btn-primary"><ArrowDownToLine className="size-4" /> Request Withdrawal</Link>
          <Link href="/saldo" className="btn btn-ghost">Lihat riwayat saldo</Link>
          <Link href="/inventory" className="btn btn-ghost"><Package className="size-4" /> Request barang</Link>
        </div>
      </section>

      {d.notes.length > 0 && (
        <section className="card mt-5 p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><Bell className="size-4" /> Notifikasi {unread > 0 && <Badge tone="warn">{unread} baru</Badge>}</h2>
            {unread > 0 && (
              <button className="text-sm text-accent underline-offset-2 hover:underline" onClick={async () => { const { error } = await supabase!.rpc("notif_read_all"); if (error) toast(error.message, "error"); await reload(); }}>
                Tandai dibaca
              </button>
            )}
          </div>
          <ul className="mt-3 grid gap-2">
            {d.notes.map((n) => (
              <li key={n.id} className={`text-sm ${n.read ? "text-muted" : "font-medium"}`}>
                {n.text} <span className="text-xs text-muted">· {formatDateTime(n.created_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mb-3 mt-8 flex items-baseline justify-between">
        <h2 className="font-display text-xl font-semibold">Heist terakhir yang kamu ikuti</h2>
        <Link href="/riwayat" className="text-sm text-accent underline-offset-2 hover:underline">Semua</Link>
      </div>
      {d.history.length === 0 ? (
        <EmptyState icon={Banknote} title="Belum ada heist" text="Heist yang kamu ikuti dan sudah dihubungkan ke akunmu oleh Sekretaris akan muncul di sini." />
      ) : (
        <ul className="card divide-y divide-line">
          {d.history.map((h) => (
            <li key={h.heist_id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
              <span><span className="font-medium">{h.title || "Heist"}</span> <span className="text-muted">· {heistTypeLabel(h.heist_type as HeistType) ?? ""} · {formatDateTime(h.happened_at)}</span></span>
              <span className="num text-accent">{Number(h.allocation) > 0 ? `+${rupiah(Number(h.allocation))} saldo` : "tanpa alokasi saldo"}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mb-3 mt-8 flex items-baseline justify-between">
        <h2 className="font-display text-xl font-semibold">Perlengkapan yang bisa diminta</h2>
        <Link href="/permintaan" className="text-sm text-accent underline-offset-2 hover:underline">{d.pending > 0 ? `${d.pending} permintaan menunggu` : "Permintaan saya"}</Link>
      </div>
      <StockGrid items={d.items} cta="pcs, klik untuk request" />
    </>
  );
}
