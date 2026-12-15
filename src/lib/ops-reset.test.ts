import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { createHeist, createInitialData } from "./defaults";
import {
  BACKUP_MAX_AGE_MS,
  RESET_PHRASE,
  backupFileName,
  backupRowCount,
  canReset,
  clearLocalOperational,
  groupByArea,
  isBackupFresh,
  isResetPhrase,
  isValidBackup,
  rowsToDelete,
  toDelete,
  toKeep,
  type OpsTable,
} from "./ops-reset";

const SQL_DIR = new URL("../../supabase/", import.meta.url);
const sqlFiles = readdirSync(SQL_DIR).filter((f) => f.endsWith(".sql"));
const read = (f: string) => readFileSync(new URL(f, SQL_DIR), "utf8");
const strip = (s: string) => s.replace(/--.*$/gm, "");
const resetSql = read("reset.sql");
const resetCode = strip(resetSql);

interface Reg { ord: number; tbl: string; cls: string }
function registry(): Reg[] {
  const out: Reg[] = [];
  for (const m of resetCode.matchAll(/\(\s*(\d+)\s*,\s*'[^']*'\s*,\s*'(\w+)'\s*,\s*'[^']*'\s*,\s*'(reset|zero|keep)'\s*\)/g)) out.push({ ord: Number(m[1]), tbl: m[2], cls: m[3] });
  return out;
}

/** Semua `create table` di supabase/*.sql beserta tabel yang direferensikan foreign key-nya. */
function schemaTables(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of sqlFiles) {
    const sql = strip(read(f));
    for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?(\w+)\s*\(/gi)) {
      let depth = 1;
      let i = (m.index ?? 0) + m[0].length;
      const start = i;
      while (i < sql.length && depth > 0) {
        if (sql[i] === "(") depth++;
        else if (sql[i] === ")") depth--;
        i++;
      }
      const block = sql.slice(start, i);
      const refs = [...block.matchAll(/references\s+(?:public\.)?(\w+)/gi)].map((r) => r[1]);
      out.set(m[1], [...(out.get(m[1]) ?? []), ...refs]);
    }
  }
  return out;
}

test("setiap tabel di schema database terdaftar di ops_registry() (tidak ada yang lolos dari reset)", () => {
  const reg = new Set(registry().map((r) => r.tbl));
  const tables = [...schemaTables().keys()];
  assert.ok(tables.length >= 25, `hanya ${tables.length} tabel terbaca`);
  const missing = tables.filter((t) => !reg.has(t));
  assert.deepEqual(missing, [], `tabel belum diklasifikasikan: ${missing.join(", ")}`);
  const ghost = [...reg].filter((t) => !tables.includes(t));
  assert.deepEqual(ghost, [], `ada di registry tetapi tidak ada tabelnya: ${ghost.join(", ")}`);
});

test("akun, role, izin, katalog, pengaturan, dan audit berstatus keep (tidak pernah dihapus)", () => {
  const cls = new Map(registry().map((r) => [r.tbl, r.cls]));
  for (const t of ["profiles", "invites", "role_permissions", "t_items", "t_config", "heist_tasks", "vault_items", "system_state", "ops_reset_backups", "audit_log", "personal_balance_audit_logs"]) {
    assert.equal(cls.get(t), "keep", t);
  }
  for (const t of [
    "heists", "heist_participants", "personal_balance_ledger", "personal_balance_accounts", "withdrawal_requests", "withdrawal_payments", "weekly_payouts", "weekly_payout_details",
    "t_deposits", "t_purchases", "t_ledger", "inventory_stock_ledger", "inventory_requests", "vault_transactions", "vault_receipts", "vault_adjustments", "task_requests", "notifications",
  ]) assert.equal(cls.get(t), "reset", t);
  assert.equal(cls.get("inventory_items"), "zero");
});

test("urutan penghapusan aman untuk foreign key: anak selalu sebelum induknya", () => {
  const reg = registry();
  const ord = new Map(reg.filter((r) => r.cls !== "keep").map((r) => [r.tbl, r.ord]));
  assert.equal(new Set(reg.map((r) => r.ord)).size, reg.length, "ord harus unik");
  let checked = 0;
  for (const [tbl, refs] of schemaTables()) {
    if (!ord.has(tbl)) continue;
    for (const parent of refs) {
      if (parent === tbl || !ord.has(parent)) continue; // induk yang dipertahankan tidak dihapus
      assert.ok(ord.get(tbl)! < ord.get(parent)!, `${tbl} (anak) harus dihapus sebelum ${parent} (induk)`);
      checked++;
    }
  }
  assert.ok(checked >= 6, "relasi anak-induk harus benar-benar terbaca");
});

test("reset.sql tidak menyentuh akun/role/katalog dan tidak memakai TRUNCATE", () => {
  assert.ok(!/\btruncate\b/i.test(resetCode), "tidak boleh TRUNCATE");
  assert.ok(!/\bcascade\b/i.test(resetCode), "tidak boleh CASCADE");
  const protectedTables = "profiles|invites|role_permissions|t_items|t_config|heist_tasks|vault_items|audit_log|personal_balance_audit_logs|ops_reset_backups";
  assert.ok(!new RegExp(`\\b(delete\\s+from|update|insert\\s+into)\\s+(public\\.)?(${protectedTables})\\b`, "i").test(resetCode.replace(/insert\s+into\s+(audit_log|personal_balance_audit_logs|ops_reset_backups)/gi, "")), "tabel yang dipertahankan tidak boleh ditulis kecuali audit/backup");
  assert.ok(!/\b(delete\s+from|update|insert\s+into|drop\s+table|alter\s+table)\s+auth\./i.test(resetCode), "auth.* tidak boleh diubah");
  assert.ok(!/\bdrop\s+table\b/i.test(resetCode));
});

test("reset tidak berjalan otomatis saat file SQL dieksekusi (hanya definisi fungsi)", () => {
  assert.ok(!/^\s*select\s+(public\.)?ops_reset\s*\(/im.test(resetCode), "tidak boleh memanggil ops_reset di tingkat atas");
  assert.ok(!/^\s*perform\s+(public\.)?ops_reset\s*\(/im.test(resetCode));
  for (const f of sqlFiles.filter((x) => x !== "reset.sql")) {
    assert.ok(!/ops_reset\s*\(\s*'/i.test(strip(read(f))), `${f} tidak boleh memanggil ops_reset`);
  }
});

test("reset hanya untuk Owner, wajib frasa, satu transaksi dengan backup, verifikasi, dan audit", () => {
  const body = resetCode.slice(resetCode.indexOf("function public.ops_reset(p_confirm text)"));
  assert.ok(body.includes("perform ops_guard()"), "wajib cek Owner");
  assert.ok(/my_role\(\) is distinct from 'owner'/.test(resetCode));
  const phrase = /p_confirm is distinct from '([^']+)'/.exec(body)?.[1];
  assert.equal(phrase, RESET_PHRASE, "frasa di SQL harus sama dengan di UI");
  const order = ["ops_guard", "insert into ops_reset_backups", "delete from public.%I", "data operasional masih tersisa", "fp_after<>fp_before", "insert into audit_log"].map((k) => body.indexOf(k));
  assert.ok(order.every((i) => i >= 0), "langkah reset lengkap");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "urutan: guard -> backup -> hapus -> verifikasi -> audit");
  assert.ok(body.includes("lock table"), "tulis baru diblokir selama reset");
  assert.ok(body.includes("where true"), "DELETE memakai WHERE (kompatibel pg_safeupdate Supabase)");
  assert.ok(!/delete\s+from\s+public\.%I\s*['"]/.test(body), "DELETE tanpa WHERE tidak boleh ada");
  assert.ok(body.includes("ops_unclassified"), "menolak bila ada tabel yang belum diklasifikasikan");
  for (const g of ["ops_preview()", "ops_export()", "ops_reset(text)"]) assert.ok(resetCode.includes(`public.${g}`), g);
  assert.ok(/grant execute on function public\.ops_preview\(\), public\.ops_export\(\), public\.ops_reset\(text\) to authenticated/.test(resetCode));
});

test("payout.sql: pengecualian trigger anti-hapus hanya untuk DELETE dari ops_reset, UPDATE/TRUNCATE tetap ditolak", () => {
  const p = strip(read("payout.sql"));
  const active = /function public\.ops_reset_active\(\)[\s\S]*?\$\$;/.exec(p)?.[0] ?? "";
  assert.ok(active.includes("app.ops_reset") && /current_user not in \('authenticated','anon'/.test(active), "penanda harus dicek bersama role pemanggil");
  const imm = /function public\.pb_immutable\(\)[\s\S]*?end \$\$;/.exec(p)?.[0] ?? "";
  assert.ok(/tg_op='DELETE' and public\.ops_reset_active\(\)/.test(imm), "pb_immutable: bypass hanya DELETE");
  assert.ok(!/tg_op='UPDATE'|tg_op='TRUNCATE'/.test(imm.split("raise exception")[0]), "UPDATE/TRUNCATE tidak boleh dikecualikan");
  const guard = /function public\.wd_guard\(\)[\s\S]*?end \$\$;/.exec(p)?.[0] ?? "";
  assert.ok(/tg_op='DELETE' and public\.ops_reset_active\(\)/.test(guard), "wd_guard: bypass hanya DELETE");
  // penanda dipasang/dilepas hanya oleh ops_reset
  for (const f of sqlFiles.filter((x) => x !== "reset.sql")) assert.ok(!/set_config\(\s*'app\.ops_reset'/.test(strip(read(f))), `${f} tidak boleh memasang penanda reset`);
  assert.equal((resetCode.match(/set_config\('app\.ops_reset', 'on', true\)/g) ?? []).length, 1);
  assert.equal((resetCode.match(/set_config\('app\.ops_reset', 'off', true\)/g) ?? []).length, 1);
});

test("frasa konfirmasi harus persis RESET DATA", () => {
  assert.equal(RESET_PHRASE, "RESET DATA");
  assert.ok(isResetPhrase("RESET DATA") && isResetPhrase("  RESET DATA  "));
  for (const bad of ["", "reset data", "Reset Data", "RESET", "RESETDATA", "RESET  DATA", "RESET DATA!", "DATA RESET"]) assert.ok(!isResetPhrase(bad), bad);
});

test("backup wajib segar sebelum tombol reset aktif", () => {
  const t0 = 1_000_000;
  assert.ok(isBackupFresh(t0, t0) && isBackupFresh(t0, t0 + BACKUP_MAX_AGE_MS));
  assert.ok(!isBackupFresh(t0, t0 + BACKUP_MAX_AGE_MS + 1) && !isBackupFresh(null, t0) && !isBackupFresh(t0 + 5, t0));
  const ok = { backupAtMs: t0, nowMs: t0 + 1000, phrase: RESET_PHRASE, busy: false, unclassified: [] as string[], loaded: true };
  assert.ok(canReset(ok));
  assert.ok(!canReset({ ...ok, backupAtMs: null }), "tanpa backup");
  assert.ok(!canReset({ ...ok, nowMs: t0 + BACKUP_MAX_AGE_MS + 1 }), "backup basi");
  assert.ok(!canReset({ ...ok, phrase: "reset data" }), "frasa salah");
  assert.ok(!canReset({ ...ok, busy: true }), "sedang diproses");
  assert.ok(!canReset({ ...ok, unclassified: ["tabel_baru"] }), "ada tabel belum diklasifikasikan");
  assert.ok(!canReset({ ...ok, loaded: false }), "pratinjau belum dimuat");
});

const sample: OpsTable[] = [
  { area: "Heist", table: "heists", label: "Riwayat", class: "reset", rows: 3 },
  { area: "Heist", table: "heist_participants", label: "Peserta", class: "reset", rows: 5 },
  { area: "Equipment Inventory", table: "inventory_items", label: "Stok", class: "zero", rows: 14 },
  { area: "Akun dan keamanan", table: "profiles", label: "Akun", class: "keep", rows: 8 },
];
test("ringkasan pratinjau: yang dihapus vs dipertahankan", () => {
  assert.deepEqual(toDelete(sample).map((t) => t.table), ["heists", "heist_participants", "inventory_items"]);
  assert.deepEqual(toKeep(sample).map((t) => t.table), ["profiles"]);
  assert.equal(rowsToDelete(sample), 8, "baris tabel zero (katalog) tidak dihitung sebagai dihapus");
  assert.deepEqual(groupByArea(toDelete(sample)).map((g) => [g.area, g.tables.length]), [["Heist", 2], ["Equipment Inventory", 1]]);
});

test("validasi file backup", () => {
  const good = { format: "bagi-rampokan-ops-backup", version: 1, created_at: "2026-12-15T00:00:00Z", tables: { heists: [{ id: "a" }], notifications: [] } };
  assert.ok(isValidBackup(good));
  assert.equal(backupRowCount(good), 1);
  for (const bad of [null, {}, "x", { ...good, format: "lain" }, { ...good, version: 2 }, { ...good, tables: { heists: "bukan array" } }, { ...good, tables: null }]) assert.ok(!isValidBackup(bad));
  assert.match(backupFileName("20261215-0900"), /^bagi-rampokan-backup-sebelum-reset-20261215-0900\.json$/);
});

test("membersihkan salinan lokal: riwayat dan draf dibuang, harga alat dan persentase cuci dipertahankan", () => {
  const d = createInitialData();
  d.settings.washPercent = 30;
  d.settings.tools[0].price = 9999;
  d.history = [createHeist(d.settings, ["A", "B"]), createHeist(d.settings, ["C"])];
  d.draft = createHeist(d.settings, ["A", "B", "C"]);
  d.draft.gross = 123456;
  const c = clearLocalOperational(d);
  assert.equal(c.history.length, 0);
  assert.equal(c.draft.participants.length, 0);
  assert.equal(c.draft.gross, 0);
  assert.notEqual(c.draft.id, d.draft.id);
  assert.equal(c.settings.washPercent, 30);
  assert.equal(c.settings.tools[0].price, 9999);
  assert.equal(c.draft.washPercent, 30, "draf baru memakai persentase cuci yang dipertahankan");
});
