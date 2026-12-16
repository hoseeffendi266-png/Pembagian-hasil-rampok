"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";

import { can, type Permission, type Role } from "@/lib/permissions";
import { MoneyRain } from "./money-rain";
import { MotionToggle } from "./motion-toggle";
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

function explain(code = "", message = "") {
  const known: Record<string, string> = {
    email_provider_disabled: "Provider Email di Supabase masih mati (Authentication > Sign In / Providers).",
    signup_disabled: "Pendaftaran di Supabase masih dimatikan (Allow new users to sign up).",
    over_request_rate_limit: "Terlalu banyak percobaan. Tunggu beberapa menit.",
    over_email_send_rate_limit: "Matikan Confirm email di Supabase, lalu tunggu sebelum mencoba lagi.",
    unexpected_failure: "Kode tidak valid, sudah dipakai, kedaluwarsa, atau dicabut.",
  };
  return `${known[code] ?? "Gagal mendaftar: " + message} (${code || "tanpa kode"})`;
}

async function enter(name: string, raw: string) {
  const code = raw.trim().toLowerCase();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code))), (b) => b.toString(16).padStart(2, "0")).join("");
  const cred = { email: `${hash}@gmail.com`, password: code };
  const login = await supabase!.auth.signInWithPassword(cred);
  if (!login.error) return "";
  if (!name.trim()) return "Kode belum terdaftar. Isi nama untuk mendaftar.";
  const reg = await supabase!.auth.signUp({ ...cred, options: { data: { name } } });
  return reg.error ? explain(reg.error.code, reg.error.message) : "";
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const load = async () => {
    const { data } = await supabase!.auth.getSession();
    if (!data.session) return setMe(null);
    const r = await supabase!.from("profiles").select("id,name,role,status").eq("id", data.session.user.id).single();
    setMe(r.data ?? null);
  };
  useEffect(() => { if (supabase) void load(); }, []);
  if (!supabase) return children;
  if (me?.status === "active" && me.role) return <Ctx.Provider value={{ role: me.role, name: me.name, id: me.id }}>{children}</Ctx.Provider>;
  return (
    <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden p-5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/vault-door.webp" alt="" width={1080} height={590} fetchPriority="high" decoding="async" className="absolute inset-0 -z-20 size-full object-cover opacity-50" />
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(11,11,13,0.25),#0b0b0d_78%)]" />
      <MoneyRain count={12} />
      <div className="relative z-10 grid w-full max-w-sm gap-5">
        <section className="glass rounded-3xl p-7">
          <div className="mb-6 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/logo.svg" alt="" width={44} height={44} className="size-11 rounded-xl" />
            <div className="leading-tight">
              <h1 className="font-display text-2xl font-bold">Bagi Rampokan</h1>
              <p className="text-[10px] tracking-[0.2em] text-accent/80">UNDERGROUND HEIST MANAGEMENT</p>
            </div>
          </div>
          <div className="gold-rule mb-6" />
          {me === undefined ? <p className="text-muted">Memuat…</p> : me ? (
            <div className="grid gap-3">
              <p>{me.status === "pending" ? `Halo ${me.name}, akunmu menunggu persetujuan Owner.` : "Akses akun ini ditolak atau dicabut."}</p>
              <button className="btn btn-primary" onClick={load}>Cek lagi</button>
              <button className="btn btn-ghost" onClick={logout}>Keluar</button>
            </div>
          ) : (
            <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); setMsg("Memeriksa…"); const err = await enter(name, code); setMsg(err); if (!err) await load(); }}>
              <label className="label !mb-0">Nama (untuk pendaftaran)<input className="field mt-1.5" maxLength={40} autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label className="label !mb-0">Kode akses<input className="field mt-1.5" type="password" required autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)} /></label>
              <button className="btn btn-primary mt-1">Masuk atau daftar</button>
              <p className="text-xs leading-relaxed text-muted">Simpan kodemu dan jangan dibagikan. Kode ini dipakai untuk masuk lagi.</p>
              {msg && <p role="status" className="text-sm text-warn">{msg}</p>}
            </form>
          )}
        </section>
        <div className="flex items-center justify-between gap-4 px-2">
          <div className="flex gap-2" aria-hidden="true">
            {["keycard", "cash-stack", "safe"].map((n) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={n} src={`/images/art/${n}.svg`} alt="" width={36} height={36} loading="lazy" className="size-9 opacity-70" />
            ))}
          </div>
          <MotionToggle className="!w-auto gap-2" />
        </div>
      </div>
    </main>
  );
}
