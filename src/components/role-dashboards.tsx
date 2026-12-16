"use client";

import { Activity, ArrowDownToLine, Banknote, Bell, CalendarCheck, Inbox, Package, PiggyBank, PlusCircle, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth, useCan } from "@/components/auth";
import { AreaChart, Donut } from "@/components/charts";
import { useFeedback } from "@/components/feedback";
import { Stat } from "@/components/balance-parts";
import { Hero } from "@/components/hero";
import { AnimatedNumber, Badge, EmptyState, PageHeader } from "@/components/ui";
import { NEEDS_DB, loadInventory, toolImage, useLoad, type InvItem, type Row } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";
import { heistTypeLabel } from "@/lib/heist-types";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import type { HeistType } from "@/lib/types";

const sum = (rows: Row[], k: string) => rows.reduce((s, r) => s + Number(r[k]), 0);

/** Indikator status: titik berwarna + teks, tidak bergantung pada warna saja. */
export function Chip({ tone, children }: { tone: "ok" | "wait" | "bad" | "idle"; children: ReactNode }) {
  const dot = { ok: "bg-emerald", wait: "bg-accent", bad: "bg-danger", idle: "bg-muted/60" }[tone];
  const text = { ok: "text-emerald", wait: "text-accent", bad: "text-danger", idle: "text-muted" }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${text}`}>
      <span className={`size-1.5 rounded-full ${dot}`} />
      {children}
    </span>
  );
}

export function Kpi({ icon: Icon, label, value, hint, href }: { icon: LucideIcon; label: string; value: ReactNode; hint?: string; href?: string }) {
  const body = (
    <>
      <span className="grid size-9 place-items-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
        <Icon className="size-[18px]" />
      </span>
      <p className="mt-4 text-sm text-muted">{label}</p>
      <p className="num mt-0.5 text-xl font-semibold tracking-tight sm:text-2xl">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </>
  );
  const cls = "card block p-5 transition-colors";
  return href ? <Link href={href} className={`${cls} hover:border-accent/40`}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function SectionTitle({ children, href, link }: { children: ReactNode; href?: string; link?: string }) {
  return (
    <div className="mb-3 mt-9 flex items-baseline justify-between gap-3">
      <h2 className="font-display text-xl font-semibold">{children}</h2>
      {href && <Link href={href} className="text-sm text-accent underline-offset-2 hover:underline">{link}</Link>}
    </div>
  );
}

export function StockGrid({ items, href = "/inventory", cta }: { items: InvItem[]; href?: string; cta?: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((i) => (
        <Link key={i.name} href={href} className="card flex flex-col items-center gap-2 p-4 text-center transition-colors hover:border-accent/40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={toolImage(i.name)} alt="" width={56} height={56} loading="lazy" className="size-14" />
          <p className="text-sm font-medium">{i.name}</p>
          <p className={`num font-display text-2xl font-bold ${i.stock === 0 ? "text-danger" : "text-accent"}`}>{i.stock}</p>
          <p className="text-xs text-muted">{i.stock === 0 ? "Habis" : cta ?? "pcs tersedia"}</p>
        </Link>
      ))}
    </div>
  );
}

/** Ringkasan Personal Balance untuk Admin/Owner. Angka dari database; terpisah dari saldo kas bersama. */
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
const LEDGER_LABEL: Record<string, string> = { setor: "Setoran dicuci", beli: "Pembelian alat", "batal setoran": "Setoran dibatalkan", "batal beli": "Pembelian dibatalkan", koreksi: "Koreksi" };

export function TreasuryDashboard({ readOnly }: { readOnly?: boolean }) {
  const canDeposit = useCan("TREASURY_DEPOSIT_CREATE");
  const canWash = useCan("TREASURY_LAUNDER_CONFIRM");
  const canBuy = useCan("TREASURY_PURCHASE");
  const canDecide = useCan("INVENTORY_REQUEST_APPROVE");
  const { data: d, loading, error } = useLoad(
    async () => {
      const q = (t: string) => supabase!.from(t).select();
      const [led, dep, buy, inv, req] = await Promise.all([q("t_ledger").order("id", { ascending: false }), q("t_deposits"), q("t_purchases"), loadInventory(), q("inventory_requests")]);
      if (led.error || dep.error || buy.error) throw new Error("Gagal memuat data kas.");
      return {
        balance: sum(led.data as Row[], "amount"),
        recent: (led.data as Row[]).slice(0, 6),
        pending: (dep.data as Row[]).filter((x) => x.status === "pending"),
        spent: sum((buy.data as Row[]).filter((x) => !x.void), "total"),
        items: inv,
        requests: ((req.data ?? []) as Row[]).filter((x) => x.status === "pending"),
      };
    },
    { balance: 0, recent: [] as Row[], pending: [] as Row[], spent: 0, items: [] as InvItem[], requests: [] as Row[] },
  );
  if (!supabase) return <p>{NEEDS_DB}</p>;
  const stockTotal = d.items.reduce((s, i) => s + i.stock, 0);
  const pendingGross = sum(d.pending, "gross");

  return (
    <>
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <Hero image="money-stacks" art="/images/art/safe.svg">
        <div>
          <p className="text-sm text-muted">{readOnly ? "Dashboard · Saldo kas bersama" : "Treasury Dashboard · Saldo kas bersama"}</p>
          <p className="mt-1 font-display text-5xl font-bold text-accent sm:text-6xl">{loading ? "…" : <AnimatedNumber value={d.balance} />}</p>
          <p className="mt-2 text-sm text-muted">Saldo pribadi member disimpan terpisah dan tidak tercampur di sini.</p>
        </div>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {canDeposit && <Link href="/treasury?aksi=setoran" className="btn btn-primary"><PlusCircle className="size-4" /> Tambah Setoran</Link>}
            {canWash && <Link href="/treasury#setoran" className="btn btn-ghost"><Banknote className="size-4" /> Konfirmasi Pencucian</Link>}
            {canBuy && <Link href="/treasury#alat" className="btn btn-ghost"><Wrench className="size-4" /> Pembelian Alat</Link>}
          </div>
        )}
      </Hero>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Kpi icon={Banknote} label="Setoran belum dicuci" value={rupiah(pendingGross)} hint={`${d.pending.length} transaksi menunggu konfirmasi`} href="/treasury#setoran" />
        <Kpi icon={Wrench} label="Total pengeluaran alat" value={<span className="text-danger">{rupiah(d.spent)}</span>} hint="Pembelian perlengkapan" />
        <Kpi icon={Inbox} label="Permintaan barang menunggu" value={<span className={d.requests.length ? "text-accent" : ""}>{d.requests.length}</span>} hint={canDecide ? "Buka untuk menyetujui atau menolak" : "Menunggu Admin"} href="/permintaan" />
      </div>

      {!readOnly && <BalanceSummary />}

      <SectionTitle href="/treasury" link="Semua transaksi">Transaksi keuangan terbaru</SectionTitle>
      {d.recent.length === 0 ? (
        <EmptyState icon={Wallet} title="Belum ada transaksi" text="Setoran yang sudah dicuci dan pembelian alat muncul di sini." />
      ) : (
        <ul className="card divide-y divide-line">
          {d.recent.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
              <span>{LEDGER_LABEL[l.kind] ?? l.kind} <span className="text-xs text-muted">· {formatDateTime(l.at)}</span></span>
              <span className={`num font-medium ${Number(l.amount) < 0 ? "text-danger" : "text-emerald"}`}>{Number(l.amount) > 0 ? "+" : ""}{rupiah(Number(l.amount))}</span>
            </li>
          ))}
        </ul>
      )}

      <SectionTitle href="/inventory" link="Kelola stok">Stok perlengkapan <span className="num text-base font-normal text-muted">({stockTotal} pcs)</span></SectionTitle>
      <StockGrid items={d.items} />
    </>
  );
}

/** Ringkasan operasional untuk Owner dan Admin: dashboard Owner + Personal Balance. */
export function OperationsStrip() {
  return (
    <>
      <OwnerDashboard />
      <div className="-mt-2 mb-6"><BalanceSummary /></div>
    </>
  );
}

export function OwnerDashboard() {
  const { data: store } = useStore();
  const auth = useAuth();
  const { data: d, loading } = useLoad(
    async () => {
      const q = (t: string) => supabase!.from(t).select();
      const [led, dep, buy, acc, prof, inv, req, log] = await Promise.all([
        q("t_ledger"), q("t_deposits"), q("t_purchases"), q("personal_balance_accounts"), q("profiles"), loadInventory(), q("inventory_requests"),
        supabase!.from("audit_log").select().order("id", { ascending: false }).limit(8),
      ]);
      return {
        kas: sum((led.data ?? []) as Row[], "amount"),
        pendingGross: sum(((dep.data ?? []) as Row[]).filter((x) => x.status === "pending"), "gross"),
        spent: sum(((buy.data ?? []) as Row[]).filter((x) => !x.void), "total"),
        personal: sum((acc.data ?? []) as Row[], "balance"),
        members: ((prof.data ?? []) as Row[]).filter((p) => p.status === "active" && p.role).length,
        stock: inv.reduce((s, i) => s + i.stock, 0),
        pendingReq: ((req.data ?? []) as Row[]).filter((r) => r.status === "pending").length,
        log: (log.data ?? []) as Row[],
      };
    },
    { kas: 0, pendingGross: 0, spent: 0, personal: 0, members: 0, stock: 0, pendingReq: 0, log: [] as Row[] },
  );
  if (!supabase) return null;
  const recent = [...store.history].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-12);
  const v = (n: number, money = false) => (loading ? "…" : money ? rupiah(n) : n);

  return (
    <>
      <Hero art="/images/art/safe.svg">
        <div>
          <p className="text-sm text-accent/90">Selamat datang kembali</p>
          <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">{auth?.name ?? "Owner"}</h1>
          <p className="mt-2 max-w-md text-sm text-muted">Ringkasan seluruh operasi: heist, kas bersama, saldo anggota, dan stok perlengkapan.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/baru" className="btn btn-primary"><PlusCircle className="size-4" /> Rampokan baru</Link>
          <Link href="/treasury" className="btn btn-ghost"><Wallet className="size-4" /> Treasury</Link>
          <Link href="/permintaan" className="btn btn-ghost"><Inbox className="size-4" /> Item Requests</Link>
        </div>
      </Hero>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi icon={Banknote} label="Total heist" value={store.history.length} hint="Tersimpan di riwayat" href="/riwayat" />
        <Kpi icon={Users} label="Total member" value={v(d.members)} hint="Akun aktif" href="/akun" />
        <Kpi icon={PiggyBank} label="Total saldo pribadi" value={v(d.personal, true)} hint="Seluruh member" href="/saldo" />
        <Kpi icon={Wallet} label="Saldo Treasury" value={v(d.kas, true)} hint="Kas bersama" href="/treasury" />
        <Kpi icon={Package} label="Total stok perlengkapan" value={loading ? "…" : `${d.stock} pcs`} href="/inventory" />
        <Kpi icon={Inbox} label="Permintaan barang pending" value={<span className={d.pendingReq ? "text-accent" : ""}>{v(d.pendingReq)}</span>} href="/permintaan" />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-2">
          <h2 className="font-display text-lg font-semibold">Komposisi Treasury</h2>
          <div className="mt-4">
            <Donut centerLabel="Saldo kas" centerValue={loading ? "…" : rupiah(d.kas)} segments={[
              { label: "Saldo kas bersih", value: Math.max(0, d.kas), color: "#3aa981" },
              { label: "Setoran belum dicuci", value: d.pendingGross, color: "#d6b56d" },
              { label: "Pengeluaran alat", value: d.spent, color: "#6b6862" },
            ]} />
          </div>
        </section>
        <section className="card p-5 lg:col-span-3">
          <h2 className="font-display text-lg font-semibold">Uang kotor per heist</h2>
          <p className="mb-3 text-xs text-muted">{recent.length} heist terakhir</p>
          <AreaChart points={recent.map((h) => h.gross)} labels={recent.map((h) => formatDateTime(h.createdAt).split(",")[0])} />
        </section>
      </div>

      <SectionTitle href="/laporan" link="Laporan lengkap">Aktivitas terbaru</SectionTitle>
      {d.log.length === 0 ? (
        <EmptyState icon={Activity} title="Belum ada aktivitas" text="Aktivitas kas, stok, dan saldo tercatat di sini." />
      ) : (
        <ul className="card divide-y divide-line">
          {d.log.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-sm">
              <span><span className="text-muted">{l.actor_name ?? "sistem"}</span> · {l.action}</span>
              <span className="text-xs text-muted">{formatDateTime(l.at)}</span>
            </li>
          ))}
        </ul>
      )}
      <SectionTitle>Rampokan aktif</SectionTitle>
    </>
  );
}

export function MemberDashboard() {
  const { toast } = useFeedback();
  const auth = useAuth();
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
      <Hero image="money-stacks" art="/images/art/heist-bag.svg">
        <div>
          <p className="text-sm text-accent/90">Halo, {auth?.name ?? "Member"}</p>
          <p className="mt-3 flex items-center gap-2 text-sm text-muted"><PiggyBank className="size-4" /> Saldo pribadi</p>
          <p className="mt-1 font-display text-5xl font-bold text-accent sm:text-6xl">{loading ? "…" : <AnimatedNumber value={d.balance} />}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/inventory" className="btn btn-primary"><Package className="size-4" /> Request barang</Link>
          <Link href="/saldo#request" className="btn btn-ghost"><ArrowDownToLine className="size-4" /> Request Withdrawal</Link>
          <Link href="/saldo" className="btn btn-ghost">Riwayat saldo</Link>
          <Link href="/permintaan" className="btn btn-ghost"><Inbox className="size-4" /> {d.pending > 0 ? `${d.pending} permintaan menunggu` : "Permintaan saya"}</Link>
        </div>
      </Hero>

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

      <SectionTitle href="/riwayat" link="Semua">Heist terakhir yang kamu ikuti</SectionTitle>
      {d.history.length === 0 ? (
        <EmptyState icon={Banknote} title="Belum ada heist" text="Heist yang kamu ikuti dan sudah dihubungkan ke akunmu oleh Admin akan muncul di sini." />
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

      <SectionTitle href="/permintaan" link="Permintaan saya">Perlengkapan yang bisa diminta</SectionTitle>
      <StockGrid items={d.items} cta="pcs, klik untuk request" />
    </>
  );
}
