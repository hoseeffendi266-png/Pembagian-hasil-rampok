import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ROLE_PERMISSIONS, can, canOpenPath, type Permission, type Role } from "./permissions";

const sqlFile = (f: string) => readFileSync(new URL(`../../supabase/${f}`, import.meta.url), "utf8");

test("tabel permission frontend sama persis dengan supabase/roles.sql + payout.sql", () => {
  const sql = sqlFile("roles.sql");
  const block = sql.slice(sql.indexOf("insert into public.role_permissions"), sql.indexOf("alter table public.role_permissions"));
  const fromSql: Record<string, string[]> = {};
  for (const m of block.matchAll(/\('(\w+)','([A-Z_]+)'\)/g)) (fromSql[m[1]] ??= []).push(m[2]);
  // payout.sql: migrasi tambahan (hapus + tambah izin); diterapkan berurutan setelah roles.sql
  const payout = sqlFile("payout.sql");
  const pb = payout.slice(payout.indexOf("-- PERMISSIONS-BEGIN"), payout.indexOf("-- PERMISSIONS-END"));
  for (const m of pb.matchAll(/delete from public\.role_permissions where role (?:='(\w+)'|in\(([^)]*)\)) and permission='([A-Z_]+)'/g)) {
    const roles = m[1] ? [m[1]] : m[2].split(",").map((r) => r.trim().replace(/'/g, ""));
    for (const r of roles) fromSql[r] = (fromSql[r] ?? []).filter((p) => p !== m[3]);
  }
  for (const m of pb.matchAll(/\('(\w+)','([A-Z_]+)'\)/g)) if (!(fromSql[m[1]] ??= []).includes(m[2])) fromSql[m[1]].push(m[2]);
  for (const role of Object.keys(ROLE_PERMISSIONS) as Role[]) {
    assert.deepEqual([...(fromSql[role] ?? [])].sort(), [...ROLE_PERMISSIONS[role]].sort(), `role ${role}`);
  }
  assert.deepEqual(Object.keys(fromSql).sort(), Object.keys(ROLE_PERMISSIONS).sort(), "tidak boleh ada role selain owner/admin/member/viewer di SQL");
});

test("migrasi admin.sql memberi admin daftar izin yang sama dengan frontend", () => {
  const sql = sqlFile("admin.sql");
  const block = sql.slice(sql.indexOf("-- ADMIN-PERMISSIONS-BEGIN"), sql.indexOf("-- ADMIN-PERMISSIONS-END"));
  const list = [...block.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
  assert.equal(new Set(list).size, list.length, "tidak boleh ada izin dobel");
  assert.deepEqual([...list].sort(), [...ROLE_PERMISSIONS.admin].sort());
});

test("hanya tiga role utama: owner, admin, member (+ viewer lama); Secretary dan Treasurer tidak ada lagi", () => {
  assert.deepEqual(Object.keys(ROLE_PERMISSIONS).sort(), ["admin", "member", "owner", "viewer"]);
  assert.ok(!("secretary" in ROLE_PERMISSIONS) && !("treasurer" in ROLE_PERMISSIONS));
});

test("Admin = gabungan seluruh hak Secretary dan Treasurer lama", () => {
  // daftar hak kedua role lama (dari versi sebelum penggabungan)
  const oldSecretary: Permission[] = ["HEIST_READ", "HEIST_CREATE", "HEIST_UPDATE", "HEIST_DELETE", "HEIST_DISTRIBUTION_UPDATE", "PERSONAL_BALANCE_ALLOCATION", "OWN_PROFILE_READ"];
  const oldTreasurer: Permission[] = [
    "TREASURY_READ", "TREASURY_DEPOSIT_CREATE", "TREASURY_LAUNDER_CONFIRM", "TREASURY_PURCHASE", "TREASURY_CORRECT",
    "INVENTORY_READ", "INVENTORY_UPDATE", "INVENTORY_REQUEST_APPROVE", "INVENTORY_REQUEST_REJECT",
    "PERSONAL_BALANCE_READ", "HEIST_READ", "OWN_PROFILE_READ",
    "WITHDRAWAL_REVIEW", "WITHDRAWAL_APPROVE", "WITHDRAWAL_REJECT", "WITHDRAWAL_PAY", "WITHDRAWAL_MANUAL", "WEEKLY_PAYOUT_READ", "WEEKLY_PAYOUT_PAY",
  ];
  for (const p of [...oldSecretary, ...oldTreasurer]) assert.ok(can("admin", p), `admin kehilangan ${p}`);
  // yang baru: kelola task. Selebihnya tidak ada tambahan.
  assert.deepEqual([...ROLE_PERMISSIONS.admin].sort(), [...new Set([...oldSecretary, ...oldTreasurer, "TASK_MANAGE"])].sort());
});

test("Admin mengelola seluruh operasional, tetapi bukan Owner", () => {
  const ops: Permission[] = [
    // heist
    "HEIST_CREATE", "HEIST_UPDATE", "HEIST_DELETE", "HEIST_DISTRIBUTION_UPDATE",
    // personal balance + withdrawal + payout
    "PERSONAL_BALANCE_ALLOCATION", "PERSONAL_BALANCE_READ", "WITHDRAWAL_REVIEW", "WITHDRAWAL_APPROVE", "WITHDRAWAL_REJECT", "WITHDRAWAL_PAY", "WITHDRAWAL_MANUAL", "WEEKLY_PAYOUT_READ", "WEEKLY_PAYOUT_PAY",
    // treasury
    "TREASURY_READ", "TREASURY_DEPOSIT_CREATE", "TREASURY_LAUNDER_CONFIRM", "TREASURY_PURCHASE",
    // inventory, vault (vault memakai TREASURY_PURCHASE di database), task
    "INVENTORY_READ", "INVENTORY_UPDATE", "INVENTORY_REQUEST_APPROVE", "INVENTORY_REQUEST_REJECT", "TASK_MANAGE",
  ];
  for (const p of ops) assert.ok(can("admin", p), `admin ${p}`);
  // bukan Owner
  assert.ok(!can("admin", "FULL_ACCESS"), "admin tidak boleh FULL_ACCESS");
  assert.ok(!can("admin", "PERSONAL_BALANCE_CORRECT"), "koreksi saldo (Adjustment) tetap khusus Owner");
  // hak khusus member
  assert.ok(!can("admin", "WITHDRAWAL_REQUEST_CREATE") && !can("admin", "ITEM_REQUEST_CREATE"));
});

test("Owner memiliki semuanya; Member hanya hak sendiri; Viewer baca saja", () => {
  assert.ok(can("owner", "FULL_ACCESS") && can("owner", "TASK_MANAGE") && can("owner", "PERSONAL_BALANCE_CORRECT") && can("owner", "WITHDRAWAL_REQUEST_CREATE"));
  assert.ok(can("member", "OWN_BALANCE_READ") && can("member", "OWN_HISTORY_READ") && can("member", "INVENTORY_READ") && can("member", "ITEM_REQUEST_CREATE") && can("member", "OWN_REQUEST_READ") && can("member", "WITHDRAWAL_REQUEST_CREATE"));
  const forbiddenForMember: Permission[] = [
    "HEIST_CREATE", "HEIST_UPDATE", "HEIST_DELETE", "HEIST_DISTRIBUTION_UPDATE", "PERSONAL_BALANCE_ALLOCATION", "PERSONAL_BALANCE_READ", "PERSONAL_BALANCE_CORRECT",
    "TREASURY_READ", "TREASURY_DEPOSIT_CREATE", "TREASURY_LAUNDER_CONFIRM", "TREASURY_PURCHASE", "TREASURY_CORRECT",
    "INVENTORY_UPDATE", "INVENTORY_REQUEST_APPROVE", "INVENTORY_REQUEST_REJECT", "WITHDRAWAL_APPROVE", "WITHDRAWAL_REJECT", "WITHDRAWAL_PAY", "WITHDRAWAL_MANUAL",
    "WEEKLY_PAYOUT_PAY", "TASK_MANAGE", "FULL_ACCESS",
  ];
  for (const p of forbiddenForMember) assert.ok(!can("member", p), `member tidak boleh ${p}`);
  for (const p of ["HEIST_UPDATE", "TREASURY_PURCHASE", "INVENTORY_UPDATE", "ITEM_REQUEST_CREATE", "PERSONAL_BALANCE_CORRECT", "TASK_MANAGE", "WITHDRAWAL_PAY"] as const) assert.ok(!can("viewer", p), p);
  assert.ok(!can(null, "OWN_PROFILE_READ"));
});

test("akses halaman per role", () => {
  const adminPages = ["/", "/baru", "/peserta", "/alat", "/hasil", "/alokasi", "/riwayat", "/treasury", "/inventory", "/inventory/riwayat", "/permintaan", "/tasks", "/vault", "/saldo", "/withdrawal", "/payout", "/transaksi", "/profil"];
  for (const p of adminPages) assert.ok(canOpenPath("admin", p), `admin ${p}`);
  for (const p of ["/akun", "/pengaturan", "/laporan", "/sistem"]) {
    assert.ok(canOpenPath("owner", p), `owner ${p}`);
    assert.ok(!canOpenPath("admin", p), `admin tidak boleh ${p}`);
    assert.ok(!canOpenPath("member", p) && !canOpenPath("viewer", p) && !canOpenPath(null, p), `lainnya ${p}`);
  }
  for (const p of adminPages) assert.ok(canOpenPath("owner", p), `owner ${p}`);
  // member
  assert.ok(canOpenPath("member", "/saldo") && canOpenPath("member", "/inventory") && canOpenPath("member", "/permintaan") && canOpenPath("member", "/riwayat") && canOpenPath("member", "/tasks"));
  for (const p of ["/treasury", "/hasil", "/baru", "/peserta", "/alokasi", "/inventory/riwayat", "/withdrawal", "/payout", "/transaksi"]) assert.ok(!canOpenPath("member", p), `member tidak boleh ${p}`);
  // viewer (akun lama)
  assert.ok(canOpenPath("viewer", "/riwayat") && canOpenPath("viewer", "/treasury") && !canOpenPath("viewer", "/permintaan") && !canOpenPath("viewer", "/withdrawal"));
});
