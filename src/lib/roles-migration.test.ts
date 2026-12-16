import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import { canOpenPath, type Role } from "./permissions";

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const sqlNoComments = (f: string) => read(`supabase/${f}`).replace(/--.*$/gm, "");
const sqlFiles = readdirSync(new URL("supabase/", root)).filter((f) => f.endsWith(".sql"));

function srcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(new URL(dir, root))) {
    const p = `${dir}${e}`;
    if (statSync(new URL(p, root)).isDirectory()) out.push(...srcFiles(`${p}/`));
    else if (/\.(ts|tsx)$/.test(e) && !e.endsWith(".test.ts")) out.push(p);
  }
  return out;
}
const stripJs = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("tidak ada role Secretary/Treasurer yang tersisa di kode aplikasi (di luar komentar)", () => {
  for (const f of srcFiles("src/")) {
    const code = stripJs(read(f));
    assert.ok(!/secretary|treasurer/i.test(code), `${f} masih menyebut secretary/treasurer`);
    assert.ok(!/Sekretaris|Bendahara/.test(code), `${f} masih menampilkan Sekretaris/Bendahara`);
  }
});

test("SQL: role lama hanya disebut di migrasi (roles.sql, admin.sql); tidak ada policy/fungsi yang memeriksa role lama", () => {
  for (const f of sqlFiles) {
    const code = sqlNoComments(f);
    const hits = [...code.matchAll(/'(secretary|treasurer)'/g)].length;
    if (f === "admin.sql" || f === "roles.sql") continue;
    assert.equal(hits, 0, `${f} masih memeriksa role lama`);
    assert.ok(!/Sekretaris|Bendahara/.test(code), `${f} masih memuat teks Sekretaris/Bendahara`);
  }
  // roles.sql: hanya satu pernyataan migrasi yang menyebut role lama
  const roles = sqlNoComments("roles.sql");
  assert.deepEqual([...roles.matchAll(/'(secretary|treasurer)'/g)].map((m) => m[1]), ["secretary", "treasurer"]);
  assert.match(roles, /update public\.profiles set role='admin' where role in\('secretary','treasurer'\)/);
  assert.match(roles, /check\(role in\('owner','admin','member','viewer'\)\)/);
  assert.match(sqlNoComments("schema.sql"), /role in\('owner','admin','member','viewer'\)/);
  assert.ok(!/one_secretary/.test(sqlNoComments("treasury.sql").replace(/drop index[^;]*;/g, "")), "indeks satu-sekretaris tidak boleh dibuat lagi");
});

test("admin.sql: migrasi aman, satu transaksi, tidak menghapus akun atau data", () => {
  const sql = sqlNoComments("admin.sql");
  assert.match(sql, /^\s*begin;/);
  assert.match(sql, /commit;\s*$/);
  assert.ok(!/\btruncate\b/i.test(sql));
  assert.ok(!/delete\s+from\s+(public\.)?(profiles|heists|personal_balance_ledger|personal_balance_accounts|t_ledger|t_deposits|t_purchases|inventory_stock_ledger|vault_\w+|withdrawal_\w+|weekly_\w+|task_requests|notifications)\b/i.test(sql), "tidak boleh menghapus data");
  assert.ok(!/\bauth\.\w+\s*(set|where)|(delete\s+from|update|insert\s+into)\s+auth\./i.test(sql), "tidak boleh mengubah auth.*");
  // satu-satunya UPDATE data akun: kolom role secretary/treasurer -> admin
  const updates = [...sql.matchAll(/update\s+(public\.)?(\w+)\s+set\s+([^;]*);/gi)].map((m) => `${m[2]}:${m[3].trim()}`);
  assert.deepEqual(updates.filter((u) => !/^heist_tasks:needs=p_needs|^inventory_items:returnable=p_on/.test(u)), ["profiles:role='admin' where role in('secretary','treasurer')"]);
  // pemeriksaan akhir wajib ada (rollback bila janggal)
  for (const k of ["Masih ada % akun dengan role lama", "Policy RLS masih membatasi role lama", "Fungsi masih memeriksa role lama", "Jumlah akun berubah", "Data heist/transaksi/saldo berubah"]) assert.ok(sql.includes(k), k);
  assert.ok(sql.includes("PERSONAL_BALANCE_CORRECT") && sql.includes("FULL_ACCESS"), "admin tidak boleh mewarisi koreksi saldo / FULL_ACCESS");
  assert.ok(sql.includes("TASK_MANAGE"));
});

test("fungsi kelola task memakai TASK_MANAGE (bukan hanya Owner) di tasks.sql dan admin.sql", () => {
  for (const f of ["tasks.sql", "admin.sql"]) {
    const sql = sqlNoComments(f);
    for (const fn of ["task_save", "item_returnable"]) {
      const at = sql.search(new RegExp(`function (public\\.)?${fn}\\(`));
      assert.ok(at >= 0, `${f}: ${fn} tidak ditemukan`);
      const body = sql.slice(at, sql.indexOf("end $$;", at));
      assert.ok(body.includes("has_perm('TASK_MANAGE')"), `${f}:${fn}`);
      assert.ok(!body.includes("FULL_ACCESS"), `${f}:${fn} masih khusus Owner`);
    }
  }
});

interface Nav { href: string; label: string }
function navs(): Record<string, Nav[]> {
  const src = read("src/components/app-shell.tsx");
  const out: Record<string, Nav[]> = {};
  for (const m of src.matchAll(/const (\w+)_NAV: NavItem\[\] = \[([\s\S]*?)\n\];/g)) {
    out[m[1]] = [...m[2].matchAll(/href: "([^"]+)", label: "([^"]+)"/g)].map((x) => ({ href: x[1], label: x[2] }));
  }
  return out;
}

test("menu: hanya OWNER, ADMIN, MEMBER (+ VIEWER lama); tidak ada menu Secretary/Treasurer", () => {
  const n = navs();
  assert.deepEqual(Object.keys(n).sort(), ["ADMIN", "MEMBER", "OWNER", "VIEWER"]);
  assert.match(read("src/components/app-shell.tsx"), /NAV_BY_ROLE: Record<Role, NavItem\[\]> = \{ owner: OWNER_NAV, admin: ADMIN_NAV, member: MEMBER_NAV, viewer: VIEWER_NAV \}/);
});

test("menu Admin memuat seluruh menu operasional gabungan dan bisa dibuka Admin", () => {
  const admin = navs().ADMIN;
  const labels = admin.map((x) => x.label);
  for (const need of ["Admin Dashboard", "Personal Balances", "Withdrawal Requests", "Manual Withdrawal", "Weekly Payout", "Treasury", "Equipment Inventory", "Task Management", "Task Requests", "Heist Vault", "Transaction History"]) {
    assert.ok(labels.includes(need), `menu Admin kehilangan ${need}`);
  }
  // Heist Management: buat heist, peserta, hasil/pembagian, checklist, alokasi, riwayat
  const hrefs = admin.map((x) => x.href);
  for (const h of ["/baru", "/peserta", "/hasil", "/hasil#loot", "/hasil#checklist", "/alokasi", "/riwayat", "/inventory", "/inventory/riwayat", "/permintaan", "/tasks", "/tasks#requests", "/vault", "/vault#riwayat", "/saldo", "/withdrawal", "/payout", "/transaksi", "/treasury"]) {
    assert.ok(hrefs.includes(h), `menu Admin kehilangan ${h}`);
  }
  // tidak ada menu mati: setiap item bisa dibuka role-nya
  for (const [name, role] of [["ADMIN", "admin"], ["OWNER", "owner"], ["MEMBER", "member"], ["VIEWER", "viewer"]] as [string, Role][]) {
    for (const it of navs()[name]) assert.ok(canOpenPath(role, it.href.split("#")[0]), `${name}: ${it.href} tidak bisa dibuka ${role}`);
  }
  // Admin tidak melihat menu khusus Owner
  for (const h of ["/akun", "/sistem", "/laporan", "/pengaturan"]) assert.ok(!hrefs.includes(h), `Admin tidak boleh punya menu ${h}`);
  // Owner punya User Management dan System Management
  const owner = navs().OWNER.map((x) => x.href);
  assert.ok(owner.includes("/akun") && owner.includes("/sistem") && owner.includes("/pengaturan"));
  // Member sederhana, tanpa menu operasional
  const member = navs().MEMBER.map((x) => x.href);
  for (const h of ["/treasury", "/hasil", "/withdrawal", "/payout", "/transaksi", "/akun", "/sistem"]) assert.ok(!member.includes(h), `Member tidak boleh punya menu ${h}`);
});

test("routing dashboard: Admin memakai dashboard operasional, Owner dan Member tetap punya sendiri", () => {
  const page = read("src/app/page.tsx");
  assert.match(page, /auth\?\.role === "owner" \|\| auth\?\.role === "admin"/);
  assert.match(page, /auth\?\.role === "member"\) return <MemberDashboard/);
  assert.match(read("src/app/akun/page.tsx"), /\["admin", "Admin"\], \["member", "Member"\]/);
});
