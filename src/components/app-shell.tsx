"use client";

import { ArrowDownToLine, Banknote, BarChart3, CalendarCheck, Clock3, DatabaseZap, Gem, HandCoins, History, Inbox, LayoutDashboard, ListChecks, Package, PiggyBank, PlusCircle, Receipt, Settings, ShieldAlert, ShieldCheck, UserCog, UserRound, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { heistTypeLabel, maxParticipantsOf } from "@/lib/heist-types";
import { StoreProvider, useStore } from "@/lib/store";
import { setCanUpload } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { ROLE_LABEL, can, canOpenPath, type Role } from "@/lib/permissions";
import { AuthGate, logout, useAuth } from "./auth";
import { MotionToggle } from "./motion-toggle";
import { FeedbackProvider } from "./feedback";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** label pendek untuk menu bawah di HP */
  short?: string;
  /** hanya ada bila Supabase dipakai */
  needsDb?: boolean;
  /** judul kelompok menu (ditampilkan sekali di atas item pertama kelompok) */
  section?: string;
}

const OWNER_NAV: NavItem[] = [
  { href: "/", label: "Main Dashboard", short: "Dashboard", icon: LayoutDashboard },
  { href: "/baru", label: "Rampokan Baru", icon: PlusCircle, section: "Heist Management" },
  { href: "/peserta", label: "Peserta", icon: Users },
  { href: "/alat", label: "Pembelian Alat", short: "Alat", icon: Wrench },
  { href: "/hasil", label: "Hasil Pembagian", short: "Hasil", icon: Banknote },
  { href: "/alokasi", label: "Alokasi Saldo Pribadi", icon: HandCoins, needsDb: true },
  { href: "/riwayat", label: "Riwayat", icon: History },
  { href: "/treasury", label: "Treasury", short: "Kas", icon: Wallet, section: "Keuangan & Stok" },
  { href: "/vault", label: "Heist Vault", short: "Vault", icon: Gem, needsDb: true },
  { href: "/vault#riwayat", label: "Vault History", icon: History, needsDb: true },
  { href: "/inventory", label: "Inventory Management", short: "Inventory", icon: Package, needsDb: true },
  { href: "/tasks", label: "Tasks", icon: ListChecks, needsDb: true },
  { href: "/permintaan", label: "Item Requests", short: "Request", icon: Inbox, needsDb: true },
  { href: "/saldo", label: "Personal Balances", icon: PiggyBank, needsDb: true },
  { href: "/withdrawal", label: "Withdrawal Requests", short: "Withdraw", icon: ArrowDownToLine, needsDb: true },
  { href: "/withdrawal#manual", label: "Manual Withdrawal", icon: HandCoins, needsDb: true },
  { href: "/payout", label: "Weekly Payout", short: "Payout", icon: CalendarCheck, needsDb: true },
  { href: "/transaksi", label: "Transaction History", short: "Transaksi", icon: Receipt, needsDb: true },
  { href: "/akun", label: "User Management", icon: UserCog, needsDb: true, section: "Admin" },
  { href: "/sistem", label: "System Management", icon: ShieldAlert, needsDb: true },
  { href: "/laporan", label: "Reports", icon: BarChart3, needsDb: true },
  { href: "/sistem", label: "System Management", icon: DatabaseZap, needsDb: true },
  { href: "/pengaturan", label: "Settings (Harga Alat)", icon: Settings },
];
// Admin = gabungan menu Secretary dan Treasurer lama: satu dashboard untuk seluruh operasional
const ADMIN_NAV: NavItem[] = [
  { href: "/", label: "Admin Dashboard", short: "Dashboard", icon: LayoutDashboard },
  { href: "/baru", label: "Buat Heist", short: "Baru", icon: PlusCircle, section: "Heist Management" },
  { href: "/peserta", label: "Daftar Peserta", short: "Peserta", icon: Users },
  { href: "/alat", label: "Pembelian Alat", short: "Alat", icon: Wrench },
  { href: "/hasil", label: "Pembagian Uang", short: "Hasil", icon: Banknote },
  { href: "/hasil#loot", label: "Pembagian Loot", icon: Gem },
  { href: "/hasil#checklist", label: "Checklist Pembayaran", icon: ListChecks },
  { href: "/alokasi", label: "Personal Balance Allocation", icon: HandCoins },
  { href: "/riwayat", label: "Daftar & Riwayat Heist", short: "Riwayat", icon: History },
  { href: "/saldo", label: "Personal Balances", short: "Saldo", icon: PiggyBank, section: "Saldo pribadi member" },
  { href: "/withdrawal", label: "Withdrawal Requests", short: "Withdraw", icon: ArrowDownToLine },
  { href: "/withdrawal#manual", label: "Manual Withdrawal", icon: HandCoins },
  { href: "/payout", label: "Weekly Payout", short: "Payout", icon: CalendarCheck },
  { href: "/transaksi", label: "Transaction History", short: "Transaksi", icon: Receipt },
  { href: "/treasury", label: "Treasury", short: "Kas", icon: Wallet, section: "Treasury" },
  { href: "/inventory", label: "Equipment Inventory", short: "Stok", icon: Package, section: "Perlengkapan" },
  { href: "/permintaan", label: "Item Requests", short: "Request", icon: Inbox },
  { href: "/inventory/riwayat", label: "Inventory History", icon: History },
  { href: "/tasks", label: "Task Management", short: "Task", icon: ListChecks, needsDb: true, section: "Task" },
  { href: "/tasks#requests", label: "Task Requests", icon: Inbox, needsDb: true },
  { href: "/vault", label: "Heist Vault", short: "Vault", icon: Gem, needsDb: true, section: "Vault" },
  { href: "/vault#riwayat", label: "Vault History", icon: History, needsDb: true },
];
const MEMBER_NAV: NavItem[] = [
  { href: "/", label: "My Dashboard", short: "Home", icon: LayoutDashboard },
  { href: "/saldo", label: "My Balance", short: "Saldo", icon: PiggyBank },
  { href: "/saldo#riwayat", label: "My Financial History", icon: Receipt },
  { href: "/riwayat", label: "My Heist History", short: "Heist", icon: History },
  { href: "/vault", label: "Heist Vault", short: "Vault", icon: Gem, needsDb: true },
  { href: "/inventory", label: "Inventory", icon: Package },
  { href: "/tasks", label: "Tasks", icon: ListChecks, needsDb: true },
  { href: "/permintaan", label: "My Item Requests", short: "Request", icon: Inbox },
  { href: "/profil", label: "My Profile", short: "Profil", icon: UserRound },
];
const VIEWER_NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/riwayat", label: "Riwayat", icon: History },
  { href: "/treasury", label: "Kas Heist", short: "Kas", icon: Wallet },
  { href: "/vault", label: "Heist Vault", short: "Vault", icon: Gem, needsDb: true },
  { href: "/inventory", label: "Inventory", icon: Package },
  { href: "/profil", label: "Profil", icon: UserRound },
];
const NAV_BY_ROLE: Record<Role, NavItem[]> = { owner: OWNER_NAV, admin: ADMIN_NAV, member: MEMBER_NAV, viewer: VIEWER_NAV };
const MOBILE_BY_ROLE: Record<Role | "local", string[]> = {
  owner: ["/", "/hasil", "/treasury", "/inventory", "/riwayat"],
  admin: ["/", "/hasil", "/withdrawal", "/treasury", "/inventory"],
  member: ["/", "/saldo", "/riwayat", "/inventory", "/permintaan"],
  viewer: ["/", "/riwayat", "/treasury", "/inventory"],
  local: ["/", "/peserta", "/alat", "/hasil", "/treasury", "/riwayat"],
};

function isActive(path: string, hash: string, href: string) {
  const [rest, anchor] = href.split("#");
  const [p, query] = rest.split("?");
  if (query) return false;
  const onPath = p === "/" ? path === "/" : path === p || path.startsWith(p + "/");
  if (!onPath) return false;
  return anchor ? hash === "#" + anchor : hash === "";
}

function useHash(path: string) {
  const [hash, setHash] = useState("");
  useEffect(() => {
    const f = () => setHash(window.location.hash);
    f();
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, [path]);
  return hash;
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/logo.svg" alt="" width={36} height={36} className="size-9 rounded-xl" />
      <span className="leading-tight">
        <span className="block font-display text-lg font-bold tracking-tight">Bagi Rampokan</span>
        <span className="block text-[10px] tracking-[0.18em] text-accent/80">UNDERGROUND HEIST</span>
      </span>
    </Link>
  );
}

function ActiveHeistChip() {
  const { draft, dirty, isSaved } = useStore();
  const max = maxParticipantsOf(draft.type);
  return (
    <Link href="/baru" className="block rounded-xl border border-line bg-panel2 p-3 transition-colors hover:border-muted/60">
      <p className="text-xs text-muted">Rampokan aktif</p>
      <p className="mt-0.5 truncate text-sm font-medium">{draft.title || "Tanpa judul"}</p>
      <p className="mt-0.5 truncate text-xs text-muted">{heistTypeLabel(draft.type) ?? "Jenis heist belum dipilih"}</p>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
        <Users className="size-3.5" /> {draft.participants.length}/{max ?? "-"} peserta
        <span className="ml-auto flex items-center gap-1">
          <Clock3 className="size-3.5" />
          {dirty ? (isSaved ? "belum disimpan" : "draf") : "tersimpan"}
        </span>
      </p>
    </Link>
  );
}

function AccountLinks({ showAkun, compact }: { showAkun?: boolean; compact?: boolean }) {
  const auth = useAuth()!;
  const initial = (auth.name.trim()[0] ?? "?").toUpperCase();
  if (compact)
    return (
      <div className="flex items-center gap-3 text-sm">
        {showAkun && auth.role === "owner" && <Link href="/akun" className="text-accent">Akun</Link>}
        <Link href="/profil" className="text-muted hover:text-fg">Profil</Link>
        <button className="cursor-pointer text-muted hover:text-fg" onClick={logout}>Keluar</button>
      </div>
    );
  return (
    <div className="grid gap-3 border-t border-line pt-4">
      <Link href="/profil" className="flex items-center gap-3 rounded-xl p-1.5 transition-colors hover:bg-panel2">
        <span className="grid size-9 shrink-0 place-items-center rounded-full border border-accent/40 bg-accent/10 font-display font-bold text-accent">{initial}</span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm font-medium">{auth.name}</span>
          <span className="block truncate text-xs text-muted">{ROLE_LABEL[auth.role]}</span>
        </span>
      </Link>
      <div className="flex items-center justify-between gap-3 px-1.5">
        <MotionToggle className="!w-auto flex-1" />
        <button className="cursor-pointer text-xs text-muted hover:text-fg" onClick={logout}>Keluar</button>
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const hash = useHash(path);
  const { ready } = useStore();
  const auth = useAuth();
  const router = useRouter();
  const role: Role | null = auth?.role ?? null;
  const items = (role ? NAV_BY_ROLE[role] : OWNER_NAV.filter((n) => !n.needsDb)).filter((n) => !n.needsDb || supabase);
  const mobileHrefs = MOBILE_BY_ROLE[role ?? "local"];
  const mobileItems = mobileHrefs.map((h) => items.find((n) => n.href === h)).filter((n): n is NavItem => !!n);
  // di mode Supabase, halaman dibatasi sesuai permission role (database tetap menegakkan hak aksesnya sendiri)
  const blocked = !!auth && !canOpenPath(auth.role, path);
  const readOnlyHeist = !!auth && path.startsWith("/riwayat") && !can(auth.role, "HEIST_UPDATE");
  const showChip = !auth || can(auth.role, "HEIST_UPDATE");
  useEffect(() => {
    if (blocked) router.replace("/");
  }, [blocked, router]);
  return (
    <div className="min-h-dvh lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-5 overflow-y-auto border-r border-line bg-gradient-to-b from-panel to-canvas p-5 lg:flex">
        <Brand />
        <nav className="flex flex-1 flex-col gap-1" aria-label="Menu utama">
          {items.map(({ href, label, icon: Icon, section }) => {
            const active = isActive(path, hash, href);
            return (
              <div key={href} className="contents">
                {section && <p className="mt-4 px-3 text-[10px] font-medium tracking-[0.16em] text-accent/70">{section.toUpperCase()}</p>}
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors ${
                    active ? "bg-accent/10 font-medium text-accent before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-accent" : "text-muted hover:bg-panel2 hover:text-fg"
                  }`}
                >
                  <Icon className="size-[18px] shrink-0" />
                  {label}
                </Link>
              </div>
            );
          })}
        </nav>
        {ready && showChip && <ActiveHeistChip />}
        {auth && <AccountLinks />}
        {!auth && <MotionToggle className="border-t border-line pt-3" />}
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur lg:hidden">
          <Brand />
          <div className="flex items-center gap-1">
            {auth && <AccountLinks showAkun compact />}
            {showChip && (
              <Link href="/baru" className="btn-icon" aria-label="Rampokan baru">
                <PlusCircle className="size-5" />
              </Link>
            )}
            {(!auth || auth.role === "owner") && (
              <Link href="/pengaturan" className="btn-icon" aria-label="Pengaturan harga alat">
                <Settings className="size-5" />
              </Link>
            )}
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 lg:px-10 lg:pb-16 lg:pt-10">
          {ready && !blocked ? (
            <fieldset disabled={readOnlyHeist} className="min-w-0">
              {children}
            </fieldset>
          ) : (
            <div className="grid h-64 place-items-center text-sm text-muted">Memuat data…</div>
          )}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-line bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Menu utama">
        {mobileItems.map(({ href, label, short, icon: Icon }) => {
          const active = isActive(path, hash, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] transition-colors ${active ? "text-accent before:absolute before:inset-x-5 before:top-0 before:h-[2px] before:rounded-full before:bg-accent" : "text-muted"}`}
            >
              <Icon className="size-5" />
              {short ?? label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function Uploader() {
  const role = useAuth()?.role;
  setCanUpload(can(role, "HEIST_UPDATE"));
  return null;
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AuthGate>
      <Uploader />
      <StoreProvider>
        <FeedbackProvider>
          <Shell>{children}</Shell>
        </FeedbackProvider>
      </StoreProvider>
    </AuthGate>
  );
}
