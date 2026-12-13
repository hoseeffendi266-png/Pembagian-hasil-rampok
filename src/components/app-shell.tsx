"use client";

import { Banknote, Clock3, History, LayoutDashboard, PlusCircle, Settings, ShieldCheck, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { heistTypeLabel, maxParticipantsOf } from "@/lib/heist-types";
import { StoreProvider, useStore } from "@/lib/store";
import { setCanUpload } from "@/lib/storage";
import { AuthGate, logout, useAuth } from "./auth";
import { FeedbackProvider } from "./feedback";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/baru", label: "Rampokan Baru", icon: PlusCircle },
  { href: "/peserta", label: "Peserta", icon: Users },
  { href: "/alat", label: "Pembelian Alat", icon: Wrench },
  { href: "/hasil", label: "Hasil Pembagian", icon: Banknote },
  { href: "/treasury", label: "Kas Heist", icon: Wallet },
  { href: "/riwayat", label: "Riwayat", icon: History },
  { href: "/pengaturan", label: "Harga Alat", icon: Settings },
];
const MOBILE_NAV = NAV.filter((n) => ["/", "/peserta", "/alat", "/hasil", "/treasury", "/riwayat"].includes(n.href));
const READ_ONLY = ["/riwayat", "/treasury"];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-xl bg-accent text-canvas">
        <ShieldCheck className="size-5" strokeWidth={2.4} />
      </span>
      <span className="font-display text-lg font-bold tracking-tight">Bagi Rampokan</span>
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

function AccountLinks() {
  const auth = useAuth()!;
  return (
    <div className="flex items-center gap-3 text-sm">
      {auth.role === "owner" && <Link href="/akun" className="text-accent">Akun</Link>}
      <button className="cursor-pointer text-muted hover:text-fg" onClick={logout}>Keluar</button>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { ready } = useStore();
  const auth = useAuth();
  const canWrite = !auth || auth.role === "owner" || auth.role === "secretary";
  const router = useRouter();
  const allowed = (href: string) => (href === "/pengaturan" ? !auth || auth.role === "owner" : canWrite || READ_ONLY.includes(href));
  const blocked = !canWrite && !path.startsWith("/riwayat") && path !== "/treasury" && path !== "/akun";
  useEffect(() => {
    if (blocked) router.replace("/riwayat");
  }, [blocked, router]);
  return (
    <div className="min-h-dvh lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 border-r border-line bg-panel p-5 lg:flex">
        <Brand />
        <nav className="flex flex-1 flex-col gap-1" aria-label="Menu utama">
          {NAV.filter((n) => allowed(n.href)).map(({ href, label, icon: Icon }) => {
            const active = isActive(path, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                  active ? "bg-accent/12 font-medium text-accent" : "text-muted hover:bg-panel2 hover:text-fg"
                }`}
              >
                <Icon className="size-[18px]" />
                {label}
              </Link>
            );
          })}
        </nav>
        {ready && canWrite && <ActiveHeistChip />}
        {auth && <AccountLinks />}
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur lg:hidden">
          <Brand />
          <div className="flex items-center gap-1">
            {auth && <AccountLinks />}
            <Link href="/baru" className="btn-icon" aria-label="Rampokan baru">
              <PlusCircle className="size-5" />
            </Link>
            <Link href="/pengaturan" className="btn-icon" aria-label="Pengaturan harga alat">
              <Settings className="size-5" />
            </Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 lg:px-10 lg:pb-16 lg:pt-10">
          {ready && !blocked ? <fieldset disabled={!canWrite && path !== "/akun" && path !== "/treasury"} className="min-w-0">{children}</fieldset> : <div className="grid h-64 place-items-center text-sm text-muted">Memuat data…</div>}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-line bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Menu utama">
        {MOBILE_NAV.filter((n) => allowed(n.href)).map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${active ? "text-accent" : "text-muted"}`}
            >
              <Icon className="size-5" />
              {label.replace("Pembelian ", "").replace("Hasil ", "")}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function Uploader() {
  const role = useAuth()?.role;
  setCanUpload(role === "owner" || role === "secretary");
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
