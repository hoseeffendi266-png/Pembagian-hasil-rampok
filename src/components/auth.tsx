"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";

import { can, type Permission, type Role } from "@/lib/permissions";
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
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-3 p-5">
      <h1 className="font-display text-3xl font-bold">Bagi Rampokan</h1>
      {me === undefined ? <p className="text-muted">Memuat…</p> : me ? (
        <>
          <p>{me.status === "pending" ? `Halo ${me.name}, akunmu menunggu persetujuan Owner.` : "Akses akun ini ditolak atau dicabut."}</p>
          <button className="btn btn-primary" onClick={load}>Cek lagi</button>
          <button className="btn btn-ghost" onClick={logout}>Keluar</button>
        </>
      ) : (
        <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); setMsg("Memeriksa…"); const err = await enter(name, code); setMsg(err); if (!err) await load(); }}>
          <label className="label">Nama (untuk pendaftaran)<input className="field" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="label">Kode akses<input className="field" type="password" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <button className="btn btn-primary">Masuk atau daftar</button>
          <p className="text-sm text-muted">Simpan kodemu dan jangan dibagikan. Kode ini dipakai untuk masuk lagi.</p>
          {msg && <p role="status" className="text-sm text-warn">{msg}</p>}
        </form>
      )}
    </main>
  );
}
