import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ROLE_PERMISSIONS, can, canOpenPath, type Role } from "./permissions";

test("tabel permission frontend sama persis dengan supabase/roles.sql", () => {
  const sql = readFileSync(new URL("../../supabase/roles.sql", import.meta.url), "utf8");
  const block = sql.slice(sql.indexOf("insert into public.role_permissions"), sql.indexOf("alter table public.role_permissions"));
  const fromSql: Record<string, string[]> = {};
  for (const m of block.matchAll(/\('(\w+)','([A-Z_]+)'\)/g)) (fromSql[m[1]] ??= []).push(m[2]);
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
  assert.ok(canOpenPath("viewer", "/riwayat") && canOpenPath("viewer", "/treasury") && !canOpenPath("viewer", "/permintaan"));
  assert.ok(canOpenPath("owner", "/akun") && canOpenPath("owner", "/laporan") && canOpenPath("owner", "/inventory/riwayat"));
});
