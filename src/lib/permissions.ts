/**
 * Role & permission. HARUS sama dengan tabel `role_permissions` di supabase/roles.sql
 * (dicek otomatis oleh permissions.test.ts). Frontend memakai ini untuk menu dan tombol;
 * penegakan sebenarnya ada di database (RLS + fungsi), jadi menyembunyikan tombol saja tidak cukup.
 */
/** Tiga role utama: owner, admin, member. `viewer` hanya akun baca-saja lama (tidak bisa diberikan lagi). */
export type Role = "owner" | "admin" | "member" | "viewer";

export type Permission =
  | "FULL_ACCESS"
  | "HEIST_READ" | "HEIST_CREATE" | "HEIST_UPDATE" | "HEIST_DELETE" | "HEIST_DISTRIBUTION_UPDATE"
  | "PERSONAL_BALANCE_ALLOCATION" | "PERSONAL_BALANCE_READ" | "PERSONAL_BALANCE_CORRECT"
  | "TREASURY_READ" | "TREASURY_DEPOSIT_CREATE" | "TREASURY_LAUNDER_CONFIRM" | "TREASURY_PURCHASE" | "TREASURY_CORRECT"
  | "INVENTORY_READ" | "INVENTORY_UPDATE" | "INVENTORY_REQUEST_APPROVE" | "INVENTORY_REQUEST_REJECT"
  | "OWN_PROFILE_READ" | "OWN_BALANCE_READ" | "OWN_HISTORY_READ" | "ITEM_REQUEST_CREATE" | "OWN_REQUEST_READ"
  | "WITHDRAWAL_REQUEST_CREATE" | "WITHDRAWAL_REVIEW" | "WITHDRAWAL_APPROVE" | "WITHDRAWAL_REJECT" | "WITHDRAWAL_PAY" | "WITHDRAWAL_MANUAL"
  | "WEEKLY_PAYOUT_READ" | "WEEKLY_PAYOUT_PAY"
  | "TASK_MANAGE";

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: ["FULL_ACCESS"],
  // Admin = gabungan seluruh hak Secretary dan Treasurer lama (+ TASK_MANAGE). Tidak punya FULL_ACCESS dan tidak bisa
  // mengoreksi saldo pribadi (Adjustment khusus Owner). Hanya Owner yang dapat memberi atau mencabut role Admin.
  admin: [
    "HEIST_READ", "HEIST_CREATE", "HEIST_UPDATE", "HEIST_DELETE", "HEIST_DISTRIBUTION_UPDATE", "PERSONAL_BALANCE_ALLOCATION", "OWN_PROFILE_READ",
    "TREASURY_READ", "TREASURY_DEPOSIT_CREATE", "TREASURY_LAUNDER_CONFIRM", "TREASURY_PURCHASE", "TREASURY_CORRECT",
    "INVENTORY_READ", "INVENTORY_UPDATE", "INVENTORY_REQUEST_APPROVE", "INVENTORY_REQUEST_REJECT",
    "PERSONAL_BALANCE_READ",
    "WITHDRAWAL_REVIEW", "WITHDRAWAL_APPROVE", "WITHDRAWAL_REJECT", "WITHDRAWAL_PAY", "WITHDRAWAL_MANUAL", "WEEKLY_PAYOUT_READ", "WEEKLY_PAYOUT_PAY",
    "TASK_MANAGE",
  ],
  member: ["OWN_PROFILE_READ", "OWN_BALANCE_READ", "OWN_HISTORY_READ", "INVENTORY_READ", "ITEM_REQUEST_CREATE", "OWN_REQUEST_READ", "WITHDRAWAL_REQUEST_CREATE"],
  viewer: ["OWN_PROFILE_READ", "HEIST_READ", "TREASURY_READ", "INVENTORY_READ"],
};

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  viewer: "Viewer (baca saja)",
};

export const ROLE_SUMMARY: Record<Role, string> = {
  owner: "Akses penuh ke seluruh modul.",
  admin: "Mengelola seluruh operasional: heist, saldo pribadi dan withdrawal, kas, inventory, task, dan Heist Vault.",
  member: "Melihat saldo pribadi, mengajukan withdrawal, riwayat keuangan dan heist sendiri, stok, dan mengajukan permintaan barang.",
  viewer: "Hanya melihat riwayat, kas, dan stok.",
};

export function can(role: Role | null | undefined, perm: Permission): boolean {
  if (!role) return false;
  const list = ROLE_PERMISSIONS[role];
  return list.includes("FULL_ACCESS") || list.includes(perm);
}

/** Halaman mana yang boleh dibuka oleh role tertentu. */
export function canOpenPath(role: Role | null, path: string): boolean {
  const c = (p: Permission) => can(role, p);
  if (path === "/" || path.startsWith("/profil")) return true;
  if (["/baru", "/peserta", "/alat", "/hasil"].some((p) => path === p)) return c("HEIST_UPDATE");
  if (path.startsWith("/alokasi")) return c("PERSONAL_BALANCE_ALLOCATION");
  if (path.startsWith("/riwayat")) return c("HEIST_READ") || c("OWN_HISTORY_READ");
  if (path.startsWith("/treasury")) return c("TREASURY_READ");
  if (path.startsWith("/inventory/riwayat")) return c("INVENTORY_UPDATE");
  if (path.startsWith("/inventory")) return c("INVENTORY_READ");
  if (path.startsWith("/permintaan")) return c("OWN_REQUEST_READ") || c("INVENTORY_REQUEST_APPROVE");
  if (path.startsWith("/withdrawal")) return c("WITHDRAWAL_REVIEW");
  if (path.startsWith("/payout")) return c("WEEKLY_PAYOUT_READ");
  if (path.startsWith("/transaksi")) return c("PERSONAL_BALANCE_READ");
  if (path.startsWith("/saldo")) return c("OWN_BALANCE_READ") || c("PERSONAL_BALANCE_READ");
  if (["/akun", "/pengaturan", "/laporan", "/sistem"].some((p) => path.startsWith(p))) return c("FULL_ACCESS");
  return true;
}
