import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ROLE_PERMISSIONS, can, canOpenPath, type Role } from "./permissions";

test("tabel permission frontend sama persis dengan supabase/roles.sql + payout.sql", () => {
  const sql = readFileSync(new URL("../../supabase/roles.sql", import.meta.url), "utf8");
  const block = sql.slice(sql.indexOf("insert into public.role_permissions"), sql.indexOf("alter table public.role_permissions"));
  const fromSql: Record<string, string[]> = {};
  for (const m of block.matchAll(/\('(\w+)','([A-Z_]+)'\)/g)) (fromSql[m[1]] ??= []).push(m[2]);
  // payout.sql: migrasi tambahan (hapus + tambah izin); diterapkan berurutan setelah roles.sql
  const payout = readFileSync(new URL("../../supabase/payout.sql", import.meta.url), "utf8");
  const pb = payout.slice(payout.indexOf("-- PERMISSIONS-BEGIN"), payout.indexOf("-- PERMISSIONS-END"));
  for (const m of pb.matchAll(/delete from public\.role_permissions where role='(\w+)' and permission='([A-Z_]+)'/g)) {
    fromSql[m[1]] = (fromSql[m[1]] ?? []).filter((p) => p !== m[2]);
  }
  for (const m of pb.matchAll(/\('(\w+)','([A-Z_]+)'\)/g)) if (!(fromSql[m[1]] ??= []).includes(m[2])) fromSql[m[1]].push(m[2]);
  for (const role of Object.keys(ROLE_PERMISSIONS) as Role[]) {
    assert.deepEqual([...(fromSql[role] ?? [])].sort(), [...ROLE_PERMISSIONS[role]].sort(), `role ${role}`);
  }
  assert.deepEqual(Object.keys(fromSql).sort(), Object.keys(ROLE_PERMISSIONS).sort());
});

test("pembagian tanggung jawab sesuai ketentuan", () => {
  // sekretaris: heist ya, kas/stok tidak
  assert.ok(can("secretary", "HEIST_UPDATE") && can("secretary", "PERSONAL_BALANCE_ALLOCATION"));
  assert.ok(!can("secretary", "TREASURY_DEPOSIT_CREATE") && !can("secretary", "TREASURY_LAUNDER_CONFIRM") && !can("secretary", "INVENTORY_UPDATE"));
  // bendahara: kas/stok ya, heist tidak
  assert.ok(can("treasurer", "TREASURY_PURCHASE") && can("treasurer", "INVENTORY_REQUEST_APPROVE") && can("treasurer", "PERSONAL_BALANCE_READ"));
  // withdrawal & payout: Bendahara mengelola; Sekretaris hanya alokasi; Member hanya meminta; koreksi saldo khusus Owner
  for (const p of ["WITHDRAWAL_REVIEW", "WITHDRAWAL_APPROVE", "WITHDRAWAL_REJECT", "WITHDRAWAL_PAY", "WITHDRAWAL_MANUAL", "WEEKLY_PAYOUT_READ", "WEEKLY_PAYOUT_PAY"] as const) {
    assert.ok(can("treasurer", p), `treasurer ${p}`);
    assert.ok(can("owner", p), `owner ${p}`);
    assert.ok(!can("secretary", p), `secretary ${p}`);
    assert.ok(!can("member", p), `member ${p}`);
    assert.ok(!can("viewer", p), `viewer ${p}`);
  }
  assert.ok(can("member", "WITHDRAWAL_REQUEST_CREATE") && can("owner", "WITHDRAWAL_REQUEST_CREATE"));
  assert.ok(!can("treasurer", "WITHDRAWAL_REQUEST_CREATE") && !can("secretary", "WITHDRAWAL_REQUEST_CREATE") && !can("viewer", "WITHDRAWAL_REQUEST_CREATE"));
  assert.ok(can("owner", "PERSONAL_BALANCE_CORRECT") && !can("treasurer", "PERSONAL_BALANCE_CORRECT") && !can("secretary", "PERSONAL_BALANCE_CORRECT"));
  assert.ok(!can("secretary", "PERSONAL_BALANCE_READ") && can("secretary", "PERSONAL_BALANCE_ALLOCATION"));
  assert.ok(!can("treasurer", "HEIST_UPDATE") && !can("treasurer", "HEIST_CREATE") && !can("treasurer", "HEIST_DISTRIBUTION_UPDATE"));
  // member: hanya melihat + request
  assert.ok(can("member", "ITEM_REQUEST_CREATE") && can("member", "OWN_BALANCE_READ"));
  assert.ok(!can("member", "INVENTORY_UPDATE") && !can("member", "INVENTORY_REQUEST_APPROVE") && !can("member", "PERSONAL_BALANCE_READ"));
  // viewer: tidak bisa mengubah apa pun
  for (const p of ["HEIST_UPDATE", "TREASURY_PURCHASE", "INVENTORY_UPDATE", "ITEM_REQUEST_CREATE", "PERSONAL_BALANCE_CORRECT"] as const) assert.ok(!can("viewer", p), p);
  // owner: semua
  assert.ok(can("owner", "FULL_ACCESS") && can("owner", "TREASURY_CORRECT") && can("owner", "ITEM_REQUEST_CREATE"));
  assert.ok(!can(null, "OWN_PROFILE_READ"));
});

test("akses halaman per role", () => {
  assert.ok(canOpenPath("secretary", "/hasil") && canOpenPath("secretary", "/alokasi"));
  assert.ok(!canOpenPath("secretary", "/treasury") && !canOpenPath("secretary", "/inventory") && !canOpenPath("secretary", "/akun"));
  assert.ok(canOpenPath("treasurer", "/treasury") && canOpenPath("treasurer", "/inventory/riwayat") && canOpenPath("treasurer", "/saldo"));
  assert.ok(!canOpenPath("treasurer", "/hasil") && !canOpenPath("treasurer", "/baru") && !canOpenPath("treasurer", "/pengaturan"));
  assert.ok(canOpenPath("member", "/saldo") && canOpenPath("member", "/inventory") && canOpenPath("member", "/permintaan") && canOpenPath("member", "/riwayat"));
  assert.ok(!canOpenPath("member", "/treasury") && !canOpenPath("member", "/hasil") && !canOpenPath("member", "/inventory/riwayat") && !canOpenPath("member", "/akun"));
  // halaman withdrawal / payout / transaksi saldo
  for (const p of ["/withdrawal", "/payout", "/transaksi"]) {
    assert.ok(canOpenPath("treasurer", p) && canOpenPath("owner", p), `bendahara/owner ${p}`);
    assert.ok(!canOpenPath("secretary", p) && !canOpenPath("member", p) && !canOpenPath("viewer", p), `lainnya ${p}`);
  }
  assert.ok(canOpenPath("member", "/saldo") && canOpenPath("treasurer", "/saldo") && !canOpenPath("secretary", "/saldo"));
  assert.ok(canOpenPath("viewer", "/riwayat") && canOpenPath("viewer", "/treasury") && !canOpenPath("viewer", "/permintaan"));
  assert.ok(canOpenPath("owner", "/akun") && canOpenPath("owner", "/laporan") && canOpenPath("owner", "/inventory/riwayat"));
  // System Management (reset data operasional): khusus Owner
  assert.ok(canOpenPath("owner", "/sistem"));
  for (const r of ["secretary", "treasurer", "member", "viewer"] as const) assert.ok(!canOpenPath(r, "/sistem"), `${r} tidak boleh membuka /sistem`);
  assert.ok(!canOpenPath(null, "/sistem"));
});
