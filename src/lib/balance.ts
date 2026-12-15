/**
 * Logika murni untuk Personal Balance: withdrawal dan weekly payout.
 * Aturan yang sama ditegakkan di database (supabase/payout.sql); file ini dipakai tampilan untuk
 * validasi awal, label, dan perhitungan periode, serta diuji oleh balance.test.ts.
 * Saldo pribadi TIDAK PERNAH digabung dengan kas bersama (Treasury).
 */

export const WITHDRAWAL_CATEGORIES = [
  { value: "sewa_kendaraan", label: "Sewa kendaraan untuk heist" },
  { value: "perlengkapan", label: "Kebutuhan perlengkapan heist" },
  { value: "operasional", label: "Keperluan operasional" },
  { value: "lainnya", label: "Keperluan lainnya (tulis alasan sendiri)" },
] as const;
export type WithdrawalCategory = (typeof WITHDRAWAL_CATEGORIES)[number]["value"];

export type WithdrawalStatus = "pending" | "approved" | "rejected" | "paid";
export const WITHDRAWAL_STATUS_LABEL: Record<WithdrawalStatus, string> = { pending: "Pending", approved: "Approved", rejected: "Rejected", paid: "Paid" };

/** Jenis baris ledger -> kategori transaksi yang tampil ke pengguna. */
export const LEDGER_KIND_LABEL: Record<string, string> = {
  alokasi: "Heist Allocation",
  "koreksi alokasi": "Heist Allocation",
  penarikan: "Withdrawal",
  "payout mingguan": "Weekly Payout",
  koreksi: "Adjustment",
};
export const HISTORY_FILTERS = ["Heist Allocation", "Withdrawal", "Weekly Payout", "Adjustment"] as const;

/** Saldo tersedia = saldo - cadangan withdrawal yang sudah disetujui. Tidak pernah negatif. */
export function availableBalance(balance: number, reserved: number): number {
  return Math.max(0, balance - reserved);
}

export interface WithdrawalInput {
  amount: number;
  available: number;
  category: WithdrawalCategory | "";
  note: string;
}

/** Validasi form Request Withdrawal. Pesan sama dengan yang dilempar database. null = valid. */
export function validateWithdrawal(i: WithdrawalInput): string | null {
  if (!Number.isFinite(i.amount) || i.amount <= 0) return "Nominal harus lebih besar dari nol";
  if (i.amount > i.available) return `Nominal melebihi saldo tersedia (tersedia ${i.available})`;
  if (!i.category) return "Pilih kategori alasan penarikan";
  if (i.category === "lainnya" && i.note.trim() === "") return "Alasan wajib diisi (tulis alasanmu di keterangan)";
  return null;
}

/** Validasi Manual Withdrawal oleh Bendahara. */
export function validateManualWithdrawal(i: { userId: string; amount: number; available: number; reason: string; confirmed: boolean }): string | null {
  if (!i.userId) return "Pilih member";
  if (!Number.isFinite(i.amount) || i.amount <= 0) return "Nominal harus lebih besar dari nol";
  if (i.amount > i.available) return `Nominal melebihi saldo tersedia (tersedia ${i.available})`;
  if (i.reason.trim() === "") return "Alasan penarikan wajib diisi";
  if (!i.confirmed) return "Konfirmasi bahwa uang sudah benar-benar diserahkan wajib dicentang";
  return null;
}

/** Validasi satu pembayaran mingguan (nominal sebagian atau penuh). */
export function validatePayoutAmount(amount: number, remaining: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return "Nominal harus lebih besar dari nol";
  if (amount > remaining) return `Nominal melebihi saldo tersedia (tersedia ${remaining})`;
  return null;
}

// ----------------------------------------------------------------------------------------------
// Periode mingguan: Senin 00.00 sampai Minggu 24.00 WIB (UTC+7, Indonesia tanpa DST)
// ----------------------------------------------------------------------------------------------
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parseISODate = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`Tanggal tidak valid: ${s}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
};

/** Tanggal Senin (YYYY-MM-DD) dari minggu yang memuat waktu `at`, menurut jam WIB. */
export function weekStartWIB(at: Date = new Date()): string {
  const local = new Date(at.getTime() + WIB_OFFSET_MS);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  return iso(new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - sinceMonday)));
}

export function shiftWeek(weekStart: string, weeks: number): string {
  const d = parseISODate(weekStart);
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  return iso(d);
}

export function weekEnd(weekStart: string): string {
  const d = parseISODate(weekStart);
  d.setUTCDate(d.getUTCDate() + 6);
  return iso(d);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** "14 - 20 Des 2026" atau "28 Des 2026 - 3 Jan 2027". */
export function weekLabel(weekStart: string): string {
  const a = parseISODate(weekStart);
  const b = parseISODate(weekEnd(weekStart));
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  const sameMonth = sameYear && a.getUTCMonth() === b.getUTCMonth();
  const left = `${a.getUTCDate()}${sameMonth ? "" : ` ${MONTHS[a.getUTCMonth()]}`}${sameYear ? "" : ` ${a.getUTCFullYear()}`}`;
  return `${left} - ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}

// ----------------------------------------------------------------------------------------------
// Angka weekly payout per member (cermin wp_rows di payout.sql)
// ----------------------------------------------------------------------------------------------
export type PayoutStatus = "Pending" | "Partially Paid" | "Paid";

export interface PayoutRow {
  user_id: string;
  name: string;
  role: string;
  /** saldo pada batas periode + withdrawal minggu itu + pembayaran mingguan minggu itu */
  total_saldo: number;
  /** withdrawal yang sudah dibayar pada periode */
  withdrawn: number;
  /** pembayaran mingguan yang sudah diberikan pada periode */
  paid: number;
  /** withdrawal APPROVED yang masih dicadangkan */
  reserved: number;
  /** sisa yang masih bisa dibayarkan = saldo - cadangan */
  remaining: number;
  /** saldo siap dibayar = sisa + yang sudah dibayar */
  ready: number;
  status: PayoutStatus;
}

export function payoutRow(i: { balance: number; withdrawn: number; paid: number; reserved: number }): Pick<PayoutRow, "total_saldo" | "remaining" | "ready" | "status"> {
  const remaining = Math.max(0, i.balance - i.reserved);
  const status: PayoutStatus = i.paid === 0 ? "Pending" : remaining > 0 ? "Partially Paid" : "Paid";
  return { total_saldo: i.balance + i.withdrawn + i.paid, remaining, ready: remaining + i.paid, status };
}

export const rowFromDb = (r: Record<string, unknown>): PayoutRow => ({
  user_id: String(r.user_id),
  name: String(r.name),
  role: String(r.role),
  total_saldo: Number(r.total_saldo),
  withdrawn: Number(r.withdrawn),
  paid: Number(r.paid),
  reserved: Number(r.reserved),
  remaining: Number(r.remaining),
  ready: Number(r.ready),
  status: r.status as PayoutStatus,
});

export interface PayoutSummary {
  membersWithBalance: number;
  totalAvailable: number;
  totalReserved: number;
  totalReady: number;
  totalPaid: number;
  unpaid: number;
  partial: number;
  paid: number;
}

export function summarizePayout(rows: PayoutRow[]): PayoutSummary {
  const s: PayoutSummary = { membersWithBalance: 0, totalAvailable: 0, totalReserved: 0, totalReady: 0, totalPaid: 0, unpaid: 0, partial: 0, paid: 0 };
  for (const r of rows) {
    if (r.remaining + r.reserved > 0) s.membersWithBalance++;
    s.totalAvailable += r.remaining + r.reserved; // seluruh saldo yang masih dipegang
    s.totalReserved += r.reserved;
    s.totalReady += r.remaining; // saldo tersedia - cadangan
    s.totalPaid += r.paid;
    if (r.status === "Pending") s.unpaid++;
    else if (r.status === "Partially Paid") s.partial++;
    else s.paid++;
  }
  return s;
}

/** Member yang memenuhi syarat dibayar: masih ada sisa. */
export const eligibleForPayout = (r: PayoutRow) => r.remaining > 0;

/** Pembulatan aman untuk nominal dari input pengguna. */
export const toRupiah = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0);

/** Pesan galat database -> pesan yang ramah. Duplikat berarti permintaan sebelumnya sudah masuk. */
export function isDuplicateSubmission(message: string): boolean {
  return /sudah pernah dikirim|sudah tercatat|tidak diproses dua kali/i.test(message);
}
