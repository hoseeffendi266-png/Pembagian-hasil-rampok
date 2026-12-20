import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPin, sha256Hex } from "./pin-hash";
import { MESSAGES } from "./pin";
import { listUsers, login, register, setupPin, type Deps } from "./pin-server";

const PEPPER = "pepper-rahasia-untuk-uji-minimal-24-karakter";
const U = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
type P = { id: string; name: string; role: string | null; status: string; hash: string | null; failed: number; locked: boolean; lockRetry: number };

/** Database tiruan di memori yang meniru aturan fungsi SQL pin_*. */
async function world() {
  const profiles = new Map<string, P>();
  const add = (n: number, name: string, role: string | null, status: string, hash: string | null) => profiles.set(U(n), { id: U(n), name, role, status, hash, failed: 0, locked: false, lockRetry: 900 });
  add(1, "Owner", "owner", "active", await hashPin("4829", PEPPER));
  add(2, "Mario", "member", "active", await hashPin("7391", PEPPER));
  add(3, "Baru", null, "pending", await hashPin("2580", PEPPER));
  add(4, "Nonaktif", "member", "disabled", await hashPin("1357", PEPPER));
  add(5, "Lama", "member", "active", null); // akun lama belum punya PIN
  const recovery = new Map<string, { user: string; used: boolean }>();
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const state = { minted: [] as string[], created: [] as any[], deleted: [] as string[], registers: 0, failSet: false, legacy: new Map<string, string>([["kode-lama-mario-xyz", U(2)], ["kode-lama-lama-xyz", U(5)]]) };
  let attempt = 0;
  const rpc: Deps["rpc"] = async (fn, args) => {
    calls.push({ fn, args });
    const p = profiles.get(args.p_user as string);
    switch (fn) {
      case "pin_users_public":
        return { data: [...profiles.values()].filter((x) => x.status === "active" && x.role).map((x) => ({ id: x.id, name: x.name, has_pin: !!x.hash })), error: null };
      case "pin_profile":
        return { data: p ? [{ id: p.id, has_pin: !!p.hash, status: p.status }] : [], error: null };
      case "pin_attempt_begin": {
        if (!p) return { data: { allowed: false, reason: "unknown" }, error: null };
        if (p.status !== "active" || !p.role) return { data: { allowed: false, reason: p.status === "pending" ? "pending" : "inactive" }, error: null };
        if (p.locked) return { data: { allowed: false, reason: "locked", retry_after: p.lockRetry }, error: null };
        if (args.p_kind === "login" && !p.hash) return { data: { allowed: false, reason: "no_pin" }, error: null };
        p.failed += 1;
        if (p.failed >= 5) p.locked = true;
        return { data: { allowed: true, attempt_id: ++attempt, attempts_left: Math.max(5 - p.failed, 0), hash: args.p_kind === "login" ? p.hash : undefined }, error: null };
      }
      case "pin_attempt_finish":
        if (args.p_ok && p) { p.failed = 0; p.locked = false; }
        return { data: null, error: null };
      case "pin_set":
        if (state.failSet) return { data: null, error: { message: "boom" } };
        if (p) { p.hash = args.p_hash as string; p.failed = 0; p.locked = false; }
        return { data: null, error: null };
      case "pin_use_recovery": {
        const r = recovery.get(args.p_code_hash as string);
        if (r && r.user === args.p_user && !r.used) { r.used = true; return { data: true, error: null }; }
        return { data: false, error: null };
      }
      case "pin_register_check":
        state.registers += 1;
        return { data: state.registers > 5 ? { allowed: false, reason: "ip_limited" } : { allowed: true }, error: null };
      case "pin_reg_ticket":
        return { data: null, error: null };
      case "pin_name_taken":
        return { data: [...profiles.values()].some((x) => x.name.toLowerCase() === String(args.p_name).toLowerCase()), error: null };
    }
    return { data: null, error: { message: "fungsi tidak dikenal" } };
  };
  const deps: Deps = {
    pepper: PEPPER,
    rpc,
    createUser: async (i) => { state.created.push(i); const id = U(9); add(9, i.name, null, "pending", null); return { id }; },
    deleteUser: async (id) => { state.deleted.push(id); profiles.delete(id); },
    mintSession: async (id) => { state.minted.push(id); return { access_token: "at-" + id, refresh_token: "rt-" + id }; },
    verifyLegacyCode: async (c) => state.legacy.get(c.trim().toLowerCase()) ?? null,
    randomId: () => "abc123",
  };
  return { deps, profiles, calls, state, recovery };
}

const noSecrets = (o: unknown, ...bad: string[]) => { const t = JSON.stringify(o); for (const b of bad) assert.ok(!t.includes(b), `respons memuat "${b}"`); };

test("dropdown: hanya akun aktif, tanpa hash/PIN/role", async () => {
  const { deps } = await world();
  const r = await listUsers(deps);
  assert.equal(r.status, 200);
  const users = r.body.users as { id: string; name: string; hasPin: boolean }[];
  assert.deepEqual(users.map((u) => u.name).sort(), ["Lama", "Mario", "Owner"]);
  assert.deepEqual(Object.keys(users[0]).sort(), ["hasPin", "id", "name"]);
  assert.equal(users.find((u) => u.name === "Lama")!.hasPin, false);
  noSecrets(r.body, "s1$", "role", "pending", "disabled");
});

test("login benar: sesi dibuat; respons tidak memuat PIN atau hash", async () => {
  const { deps, state } = await world();
  const r = await login(deps, { userId: U(2), pin: "7391" }, "1.1.1.1");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.session, { access_token: `at-${U(2)}`, refresh_token: `rt-${U(2)}` });
  assert.deepEqual(state.minted, [U(2)]);
  noSecrets(r.body, "7391", "s1$");
});

test("PIN salah: pesan persis sesuai ketentuan, TIDAK ada sesi, PIN benar tidak terungkap", async () => {
  const { deps, state } = await world();
  const r = await login(deps, { userId: U(2), pin: "0000" }, "1.1.1.1");
  assert.equal(r.status, 401);
  assert.equal(r.body.message, "Incorrect PIN. Please try again.");
  assert.equal(r.body.session, undefined);
  assert.equal(state.minted.length, 0);
  noSecrets(r.body, "7391", "s1$");
});

test("5 PIN salah mengunci akun; PIN yang BENAR pun ditolak saat terkunci dan tidak diperiksa", async () => {
  const { deps, state, calls } = await world();
  for (let i = 0; i < 5; i++) assert.equal((await login(deps, { userId: U(2), pin: "0000" }, "1.1.1.1")).status, 401);
  const locked = await login(deps, { userId: U(2), pin: "7391" }, "1.1.1.1");
  assert.equal(locked.status, 423);
  assert.equal(locked.body.error, "locked");
  assert.ok(Number(locked.body.retryAfter) > 0);
  assert.equal(state.minted.length, 0, "tidak ada sesi walau PIN benar");
  assert.equal(calls.filter((c) => c.fn === "pin_attempt_finish").length, 5, "percobaan terkunci tidak diproses lagi");
});

test("PIN benar pada percobaan ke-5 masih sah dan membuka hitungan", async () => {
  const { deps, profiles } = await world();
  for (let i = 0; i < 4; i++) await login(deps, { userId: U(2), pin: "0000" }, null);
  const r = await login(deps, { userId: U(2), pin: "7391" }, null);
  assert.equal(r.status, 200);
  assert.equal(profiles.get(U(2))!.failed, 0);
  assert.equal(profiles.get(U(2))!.locked, false);
});

test("akun pending, nonaktif, belum punya PIN, tidak dikenal: tidak ada sesi", async () => {
  const { deps, state } = await world();
  const pend = await login(deps, { userId: U(3), pin: "2580" }, null);
  assert.deepEqual([pend.status, pend.body.error], [403, "pending"]);
  const off = await login(deps, { userId: U(4), pin: "1357" }, null);
  assert.deepEqual([off.status, off.body.error], [403, "inactive"]);
  const nopin = await login(deps, { userId: U(5), pin: "1357" }, null);
  assert.deepEqual([nopin.status, nopin.body.error], [409, "no_pin"]);
  const unk = await login(deps, { userId: "00000000-0000-0000-0000-00000000ffff", pin: "1357" }, null);
  assert.equal(unk.status, 401);
  assert.equal(state.minted.length, 0);
});

test("input tidak valid ditolak sebelum menyentuh database", async () => {
  const { deps, calls } = await world();
  for (const bad of [{ userId: "bukan-uuid", pin: "1234" }, { userId: U(2), pin: "12" }, { userId: U(2), pin: "12345" }, { userId: U(2), pin: 1234 }, {}, { userId: U(2) }]) {
    assert.equal((await login(deps, bad as never, null)).status, 400);
  }
  assert.equal(calls.length, 0);
});

test("kegagalan database tidak membocorkan detail dan tidak membuat sesi", async () => {
  const { deps, state } = await world();
  deps.rpc = async () => ({ data: null, error: { message: "relation user_pins SECRET detail" } });
  const r = await login(deps, { userId: U(2), pin: "7391" }, null);
  assert.equal(r.status, 500);
  noSecrets(r.body, "SECRET", "user_pins");
  assert.equal(state.minted.length, 0);
});

test("registrasi: akun dibuat PENDING tanpa role, PIN tersimpan sebagai hash", async () => {
  const { deps, calls, state } = await world();
  const r = await register(deps, { name: "  Ziko   Baru ", pin: "4829" }, "2.2.2.2");
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "pending");
  assert.equal(r.body.session, undefined, "pendaftar tidak langsung login");
  assert.equal(state.created[0].name, "Ziko Baru");
  assert.match(state.created[0].email, /^pinabc123@gmail\.com$/);
  const set = calls.find((c) => c.fn === "pin_set")!;
  assert.ok(String(set.args.p_hash).startsWith("s1$") && !String(set.args.p_hash).includes("4829"));
  assert.ok(!JSON.stringify(calls).includes('"role"') && !JSON.stringify(calls).includes("p_role"), "role tidak pernah dikirim");
  assert.equal(state.minted.length, 0);
});

test("registrasi: validasi nama dan PIN", async () => {
  const { deps } = await world();
  assert.equal((await register(deps, { name: "A", pin: "4829" }, null)).body.error, "bad_name");
  assert.equal((await register(deps, { name: "Nama Ok", pin: "123" }, null)).body.error, "bad_pin");
  assert.equal((await register(deps, { name: "Nama Ok", pin: "1111" }, null)).body.error, "weak_pin");
  assert.equal((await register(deps, { name: "Nama Ok", pin: "1234" }, null)).body.error, "weak_pin");
  assert.equal((await register(deps, { name: "mario", pin: "4829" }, null)).status, 409, "nama sama (tanpa beda huruf) ditolak");
  assert.equal((await register(deps, { name: "Baru", pin: "4829" }, null)).status, 409, "nama akun pending juga dihitung");
});

test("registrasi: batas per IP, dan akun dibersihkan bila PIN gagal disimpan", async () => {
  const w = await world();
  for (let i = 0; i < 5; i++) await register(w.deps, { name: `Orang ${i}x`, pin: "4829" }, "3.3.3.3");
  assert.equal((await register(w.deps, { name: "Orang enam", pin: "4829" }, "3.3.3.3")).status, 429);
  const w2 = await world();
  w2.state.failSet = true;
  const r = await register(w2.deps, { name: "Gagal Simpan", pin: "4829" }, null);
  assert.equal(r.status, 500);
  assert.deepEqual(w2.state.deleted, [U(9)], "akun tanpa PIN dihapus lagi");
});

test("PIN pertama akun lama: kode akses lama diterima, lalu masuk dengan PIN baru", async () => {
  const { deps, profiles, state } = await world();
  const r = await setupPin(deps, { userId: U(5), proof: "KODE-LAMA-LAMA-XYZ", pin: "4829" }, null);
  assert.equal(r.status, 200);
  assert.ok(r.body.session);
  assert.ok(profiles.get(U(5))!.hash!.startsWith("s1$"));
  assert.equal(profiles.get(U(5))!.role, "member", "role tidak berubah");
  assert.equal(state.minted.length, 1);
  noSecrets(r.body, "4829");
  assert.equal((await login(deps, { userId: U(5), pin: "4829" }, null)).status, 200);
});

test("kode akses lama milik ORANG LAIN tidak bisa dipakai", async () => {
  const { deps, state } = await world();
  const r = await setupPin(deps, { userId: U(5), proof: "kode-lama-mario-xyz", pin: "4829" }, null);
  assert.equal(r.status, 401);
  assert.equal(state.minted.length, 0);
});

test("akun yang SUDAH punya PIN tidak bisa diatur ulang dengan kode lama (hanya kode pemulihan)", async () => {
  const { deps, state, profiles } = await world();
  const before = profiles.get(U(2))!.hash;
  const r = await setupPin(deps, { userId: U(2), proof: "kode-lama-mario-xyz", pin: "4829" }, null);
  assert.equal(r.status, 401);
  assert.equal(profiles.get(U(2))!.hash, before);
  assert.equal(state.minted.length, 0);
});

test("kode pemulihan dari Owner: mengganti PIN, hanya sekali pakai", async () => {
  const { deps, recovery, profiles } = await world();
  const code = "a1b2-c3d4-e5f6-0789";
  recovery.set(sha256Hex("a1b2c3d4e5f60789"), { user: U(2), used: false });
  const ok = await setupPin(deps, { userId: U(2), proof: code.toUpperCase(), pin: "8264" }, null);
  assert.equal(ok.status, 200);
  assert.equal((await login(deps, { userId: U(2), pin: "8264" }, null)).status, 200);
  assert.equal((await login(deps, { userId: U(2), pin: "7391" }, null)).status, 401, "PIN lama tidak berlaku lagi");
  const again = await setupPin(deps, { userId: U(2), proof: code, pin: "9153" }, null);
  assert.equal(again.status, 401, "kode tidak bisa dipakai dua kali");
  assert.ok(profiles.get(U(2))!.hash);
});

test("kode pemulihan milik akun lain ditolak", async () => {
  const { deps, recovery } = await world();
  recovery.set(sha256Hex("a1b2c3d4e5f60789"), { user: U(1), used: false });
  assert.equal((await setupPin(deps, { userId: U(2), proof: "a1b2-c3d4-e5f6-0789", pin: "8264" }, null)).status, 401);
});

test("tebakan kode di jalur setup ikut dibatasi (5 kali lalu terkunci)", async () => {
  const { deps, state } = await world();
  for (let i = 0; i < 5; i++) assert.equal((await setupPin(deps, { userId: U(5), proof: `salah-${i}`, pin: "4829" }, null)).status, 401);
  const r = await setupPin(deps, { userId: U(5), proof: "kode-lama-lama-xyz", pin: "4829" }, null);
  assert.equal(r.status, 423, "walau kodenya benar, sudah terkunci");
  assert.equal(state.minted.length, 0);
});

test("setup: PIN lemah ditolak, akun pending/nonaktif ditolak", async () => {
  const { deps } = await world();
  assert.equal((await setupPin(deps, { userId: U(5), proof: "kode-lama-lama-xyz", pin: "1111" }, null)).body.error, "weak_pin");
  assert.equal((await setupPin(deps, { userId: U(3), proof: "apa-saja", pin: "4829" }, null)).status, 403);
  assert.equal((await setupPin(deps, { userId: U(4), proof: "apa-saja", pin: "4829" }, null)).status, 403);
});

test("pesan resmi tidak berubah", () => {
  assert.equal(MESSAGES.incorrect, "Incorrect PIN. Please try again.");
});
