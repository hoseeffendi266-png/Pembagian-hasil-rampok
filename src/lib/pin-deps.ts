import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { sha256Hex } from "./pin-hash";
import type { Deps } from "./pin-server";

/**
 * Menyusun Deps nyata dari env server. null = belum dikonfigurasi.
 * SUPABASE_SERVICE_ROLE_KEY dan PIN_PEPPER hanya ada di server (bukan NEXT_PUBLIC_), jangan pernah dikirim ke browser.
 */
export function realDeps(): Deps | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const pepper = process.env.PIN_PEPPER;
  if (!url || !anon || !service || !pepper || pepper.length < 24) return null;
  const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const admin = createClient(url, service, opts);
  const anonClient = () => createClient(url, anon, opts);
  return {
    pepper,
    rpc: async (fn, args) => {
      const r = await admin.rpc(fn, args);
      return { data: r.data, error: r.error ? { message: r.error.message } : null };
    },
    createUser: async ({ email, name }) => {
      const r = await admin.auth.admin.createUser({
        email,
        password: randomBytes(24).toString("base64url"), // tidak pernah dipakai: login hanya lewat PIN
        email_confirm: true,
        user_metadata: { name },
        app_metadata: { pin_registration: true }, // hanya service role yang bisa mengisi ini
      });
      return r.error || !r.data.user ? { error: r.error?.message ?? "gagal membuat akun" } : { id: r.data.user.id };
    },
    deleteUser: async (id) => {
      await admin.auth.admin.deleteUser(id);
    },
    mintSession: async (userId) => {
      const u = await admin.auth.admin.getUserById(userId);
      const email = u.data.user?.email;
      if (!email) return null;
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
      const token = link.data?.properties?.hashed_token;
      if (!token) return null;
      const v = await anonClient().auth.verifyOtp({ token_hash: token, type: "magiclink" });
      const s = v.data.session;
      return s ? { access_token: s.access_token, refresh_token: s.refresh_token } : null;
    },
    verifyLegacyCode: async (raw) => {
      const code = raw.trim().toLowerCase();
      const r = await anonClient().auth.signInWithPassword({ email: `${sha256Hex(code)}@gmail.com`, password: code });
      if (r.error || !r.data.session) return null;
      await admin.auth.admin.signOut(r.data.session.access_token, "local").catch(() => undefined); // buang sesi sementara
      return r.data.user?.id ?? null;
    },
    randomId: () => randomBytes(16).toString("hex"),
  };
}

export function clientIp(h: Headers): string | null {
  const xff = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xff || h.get("x-real-ip") || null;
}
