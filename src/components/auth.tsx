"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";

import { can, type Permission, type Role } from "@/lib/permissions";
import { LoginScreen, LoginShell } from "./login-screen";
export type { Role };
type Me = { id: string; name: string; role: Role | null; status: string };
const Ctx = createContext<{ role: Role; name: string; id: string } | null>(null);
/** null = mode lokal */
export const useAuth = () => useContext(Ctx);
/** Boleh melakukan aksi ini? Mode lokal (tanpa Supabase) = pemilik perangkat, semua boleh. */
export function useCan(perm: Permission): boolean {
  const a = useContext(Ctx);
  return a ? can(a.role, perm) : true;
}
export const logout = async () => { await supabase?.auth.signOut(); location.href = "/"; };

export function AuthGate({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const load = async () => {
    const { data } = await supabase!.auth.getSession();
    if (!data.session) return setMe(null);
    const r = await supabase!.from("profiles").select("id,name,role,status").eq("id", data.session.user.id).single();
    setMe(r.data ?? null);
  };
  useEffect(() => { if (supabase) void load(); }, []);
  if (!supabase) return children;
  if (me?.status === "active" && me.role) return <Ctx.Provider value={{ role: me.role, name: me.name, id: me.id }}>{children}</Ctx.Provider>;
  if (me === undefined)
    return (
      <LoginShell>
        <p className="py-8 text-center text-sm text-[var(--lg-muted)]">Loading…</p>
      </LoginShell>
    );
  if (me) {
    // Sesi lama milik akun yang belum disetujui / sudah dinonaktifkan
    return (
      <LoginShell title={me.status === "pending" ? "PENDING" : "NO ACCESS"} subtitle={me.name}>
        <p className="text-center text-sm">{me.status === "pending" ? "Your account is waiting for Owner approval." : "Access for this account was declined or revoked."}</p>
        <button className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-[var(--lg-accent)] px-4 font-semibold text-[var(--lg-on-accent)]" onClick={load}>Check again</button>
        <button className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-[var(--lg-border)] px-4 text-sm font-medium" onClick={logout}>Log out</button>
      </LoginShell>
    );
  }
  return <LoginScreen onSuccess={load} />;
}
