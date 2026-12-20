import { DUMMY_HASH, hashPin, sha256Hex, verifyPin } from "./pin-hash";
import { MESSAGES, UUID_RE, isValidName, isValidPin, isWeakPin, normalizeName, normalizeRecoveryCode } from "./pin";

/**
 * Logika login/registrasi PIN. Tidak bergantung pada Next.js: semua akses database dan Supabase Auth lewat `Deps`,
 * jadi bisa diuji penuh tanpa jaringan. Route API hanya membungkus fungsi-fungsi ini.
 */
export interface Session {
  access_token: string;
  refresh_token: string;
}
export interface Deps {
  /** Pepper rahasia untuk hash PIN (env server, jangan pernah dikirim ke browser). */
  pepper: string;
  /** Memanggil fungsi SQL dengan service role. */
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: any; error: { message: string } | null }>;
  createUser: (input: { email: string; name: string }) => Promise<{ id: string } | { error: string }>;
  deleteUser: (id: string) => Promise<void>;
  /** Membuat sesi Supabase untuk akun yang SUDAH terbukti benar. */
  mintSession: (userId: string) => Promise<Session | null>;
  /** Memeriksa kode akses lama (login lama). Mengembalikan id akun bila benar. */
  verifyLegacyCode: (code: string) => Promise<string | null>;
  randomId: () => string;
}
export interface Out {
  status: number;
  body: Record<string, unknown>;
}
const out = (status: number, body: Record<string, unknown>): Out => ({ status, body });
const fail = (status: number, error: string, message: string, extra: Record<string, unknown> = {}) => out(status, { ok: false, error, message, ...extra });

/** Penolakan dari pin_attempt_begin, diterjemahkan ke respons. Tidak pernah memuat PIN/hash. */
function denied(b: any): Out {
  switch (b?.reason) {
    case "locked":
      return fail(423, "locked", `Too many attempts. Try again in ${Math.max(1, Math.ceil((b.retry_after ?? 60) / 60))} minute(s).`, { retryAfter: b.retry_after ?? 60 });
    case "ip_limited":
      return fail(429, "ip_limited", "Too many attempts from this network. Please wait and try again.", { retryAfter: b.retry_after ?? 900 });
    case "pending":
      return fail(403, "pending", MESSAGES.pending);
    case "inactive":
      return fail(403, "inactive", MESSAGES.inactive);
    case "no_pin":
      return fail(409, "no_pin", MESSAGES.noPin);
    default:
      return fail(401, "incorrect", MESSAGES.incorrect);
  }
}

export async function listUsers(d: Deps): Promise<Out> {
  const r = await d.rpc("pin_users_public", {});
  if (r.error || !Array.isArray(r.data)) return fail(500, "server", MESSAGES.generic);
  return out(200, { ok: true, users: r.data.map((u: any) => ({ id: u.id, name: u.name, hasPin: !!u.has_pin })) });
}

export async function login(d: Deps, input: { userId?: unknown; pin?: unknown }, ip: string | null): Promise<Out> {
  const { userId, pin } = input;
  if (typeof userId !== "string" || !UUID_RE.test(userId) || !isValidPin(pin)) return fail(400, "invalid", MESSAGES.badPin);
  // 1) Satu kesempatan dihabiskan DULU (atomik di database), baru PIN diperiksa.
  const b = await d.rpc("pin_attempt_begin", { p_user: userId, p_ip: ip, p_kind: "login" });
  if (b.error || !b.data) return fail(500, "server", MESSAGES.generic);
  if (!b.data.allowed) {
    if (b.data.reason === "unknown") await verifyPin(pin, DUMMY_HASH, d.pepper); // samakan waktu respons
    return denied(b.data);
  }
  const ok = await verifyPin(pin, b.data.hash, d.pepper);
  await d.rpc("pin_attempt_finish", { p_attempt: b.data.attempt_id, p_user: userId, p_ok: ok });
  if (!ok) return fail(401, "incorrect", MESSAGES.incorrect, { attemptsLeft: b.data.attempts_left });
  const session = await d.mintSession(userId);
  if (!session) return fail(500, "session", MESSAGES.generic);
  return out(200, { ok: true, session });
}

export async function register(d: Deps, input: { name?: unknown; pin?: unknown }, ip: string | null): Promise<Out> {
  const name = typeof input.name === "string" ? normalizeName(input.name) : "";
  if (!isValidName(name)) return fail(400, "bad_name", MESSAGES.badName);
  if (!isValidPin(input.pin)) return fail(400, "bad_pin", MESSAGES.badPin);
  if (isWeakPin(input.pin)) return fail(400, "weak_pin", MESSAGES.weak);
  const gate = await d.rpc("pin_register_check", { p_ip: ip });
  if (gate.error || !gate.data) {
    console.error("[pin] register: pin_register_check gagal:", gate.error?.message ?? "tanpa data");
    return fail(500, "server", MESSAGES.generic);
  }
  if (!gate.data.allowed) return fail(429, gate.data.reason ?? "limited", "Registration is temporarily unavailable. Please try again later.");
  const taken = await d.rpc("pin_name_taken", { p_name: name });
  if (taken.error) {
    console.error("[pin] register: pin_name_taken gagal:", taken.error.message);
    return fail(500, "server", MESSAGES.generic);
  }
  if (taken.data === true) return fail(409, "name_taken", MESSAGES.nameTaken);
  // Akun lahir PENDING tanpa role (trigger database). Pengguna tidak bisa menentukan role sendiri.
  const email = `pin${d.randomId()}@gmail.com`;
  const ticket = await d.rpc("pin_reg_ticket", { p_email: email });
  if (ticket.error) {
    console.error("[pin] register: pin_reg_ticket gagal (jalankan supabase/register-fix.sql):", ticket.error.message);
    return fail(500, "server", MESSAGES.generic);
  }
  const created = await d.createUser({ email, name });
  if ("error" in created) {
    console.error("[pin] register: createUser gagal:", created.error);
    return fail(500, "server", MESSAGES.generic);
  }
  const hash = await hashPin(input.pin, d.pepper);
  const saved = await d.rpc("pin_set", { p_user: created.id, p_hash: hash, p_method: "registrasi" });
  if (saved.error) {
    console.error("[pin] register: pin_set gagal:", saved.error.message);
    await d.deleteUser(created.id); // jangan tinggalkan akun tanpa PIN
    return fail(500, "server", MESSAGES.generic);
  }
  return out(200, { ok: true, status: "pending", message: "Account created. Waiting for Owner approval." });
}

/** PIN pertama untuk akun lama (kode akses lama) atau PIN baru lewat kode pemulihan dari Owner. */
export async function setupPin(d: Deps, input: { userId?: unknown; proof?: unknown; pin?: unknown }, ip: string | null): Promise<Out> {
  const { userId, proof, pin } = input;
  if (typeof userId !== "string" || !UUID_RE.test(userId) || typeof proof !== "string" || !proof.trim() || proof.length > 128) return fail(400, "invalid", MESSAGES.badProof);
  if (!isValidPin(pin)) return fail(400, "bad_pin", MESSAGES.badPin);
  if (isWeakPin(pin)) return fail(400, "weak_pin", MESSAGES.weak);
  const b = await d.rpc("pin_attempt_begin", { p_user: userId, p_ip: ip, p_kind: "setup" });
  if (b.error || !b.data) return fail(500, "server", MESSAGES.generic);
  if (!b.data.allowed) return b.data.reason === "unknown" ? fail(401, "bad_proof", MESSAGES.badProof) : denied(b.data);

  const prof = await d.rpc("pin_profile", { p_user: userId });
  const hasPin = !!(Array.isArray(prof.data) ? prof.data[0] : prof.data)?.has_pin;
  let method: "recovery" | "legacy" | null = null;
  const rec = normalizeRecoveryCode(proof);
  if (rec.length === 16) {
    const r = await d.rpc("pin_use_recovery", { p_user: userId, p_code_hash: sha256Hex(rec) });
    if (r.data === true) method = "recovery";
  }
  // Kode akses lama hanya berlaku untuk akun yang belum punya PIN (migrasi). Setelah itu hanya kode pemulihan.
  if (!method && !hasPin && (await d.verifyLegacyCode(proof)) === userId) method = "legacy";

  await d.rpc("pin_attempt_finish", { p_attempt: b.data.attempt_id, p_user: userId, p_ok: !!method });
  if (!method) return fail(401, "bad_proof", MESSAGES.badProof, { attemptsLeft: b.data.attempts_left });
  const hash = await hashPin(pin, d.pepper);
  const saved = await d.rpc("pin_set", { p_user: userId, p_hash: hash, p_method: method });
  if (saved.error) return fail(500, "server", MESSAGES.generic);
  const session = await d.mintSession(userId);
  if (!session) return fail(500, "session", MESSAGES.generic);
  return out(200, { ok: true, session });
}
