import assert from "node:assert/strict";
import { test } from "node:test";
import {
  availableBalance, eligibleForPayout, isDuplicateSubmission, payoutRow, shiftWeek, summarizePayout, validateManualWithdrawal, validatePayoutAmount,
  validateWithdrawal, weekEnd, weekLabel, weekStartWIB, type PayoutRow,
} from "./balance";

test("saldo tersedia = saldo - cadangan, tidak pernah negatif", () => {
  assert.equal(availableBalance(500_000, 100_000), 400_000);
  assert.equal(availableBalance(500_000, 0), 500_000);
  assert.equal(availableBalance(100_000, 100_000), 0);
  assert.equal(availableBalance(0, 0), 0);
  assert.equal(availableBalance(50_000, 80_000), 0); // data tidak konsisten tidak menghasilkan angka minus
});

test("validasi request withdrawal", () => {
  const ok = { amount: 100_000, available: 500_000, category: "sewa_kendaraan" as const, note: "" };
  assert.equal(validateWithdrawal(ok), null);
  assert.match(validateWithdrawal({ ...ok, amount: 0 })!, /lebih besar dari nol/);
  assert.match(validateWithdrawal({ ...ok, amount: -1 })!, /lebih besar dari nol/);
  assert.match(validateWithdrawal({ ...ok, amount: NaN })!, /lebih besar dari nol/);
  assert.match(validateWithdrawal({ ...ok, amount: 500_001 })!, /melebihi saldo tersedia/);
  assert.equal(validateWithdrawal({ ...ok, amount: 500_000 }), null); // tepat sama dengan saldo tersedia boleh
  assert.match(validateWithdrawal({ ...ok, category: "" })!, /kategori/i);
  // kategori lainnya: alasan sendiri wajib
  assert.match(validateWithdrawal({ ...ok, category: "lainnya", note: "   " })!, /Alasan wajib/);
  assert.equal(validateWithdrawal({ ...ok, category: "lainnya", note: "Beli bensin" }), null);
  // kategori lain: keterangan tambahan opsional
  assert.equal(validateWithdrawal({ ...ok, category: "operasional", note: "" }), null);
});

test("validasi manual withdrawal & pembayaran mingguan", () => {
  const m = { userId: "u1", amount: 50_000, available: 200_000, reason: "Bayar sewa mobil", confirmed: true };
  assert.equal(validateManualWithdrawal(m), null);
  assert.match(validateManualWithdrawal({ ...m, userId: "" })!, /member/i);
  assert.match(validateManualWithdrawal({ ...m, reason: " " })!, /Alasan/);
  assert.match(validateManualWithdrawal({ ...m, confirmed: false })!, /Konfirmasi/);
  assert.match(validateManualWithdrawal({ ...m, amount: 200_001 })!, /melebihi/);
  assert.equal(validatePayoutAmount(150_000, 400_000), null);
  assert.equal(validatePayoutAmount(400_000, 400_000), null);
  assert.match(validatePayoutAmount(400_001, 400_000)!, /melebihi/);
  assert.match(validatePayoutAmount(0, 400_000)!, /lebih besar dari nol/);
});

test("periode mingguan memakai jam WIB (Senin-Minggu)", () => {
  assert.equal(weekStartWIB(new Date("2026-12-14T20:00:00Z")), "2026-12-14"); // Selasa 03.00 WIB
  assert.equal(weekStartWIB(new Date("2026-12-13T17:30:00Z")), "2026-12-14"); // Senin 00.30 WIB
  assert.equal(weekStartWIB(new Date("2026-12-13T16:59:00Z")), "2026-12-07"); // Minggu 23.59 WIB
  assert.equal(weekStartWIB(new Date("2026-12-15T05:00:00Z")), "2026-12-14");
  assert.equal(weekStartWIB(new Date("2027-01-02T10:00:00Z")), "2026-12-28"); // lintas tahun
  assert.equal(shiftWeek("2026-12-14", -1), "2026-12-07");
  assert.equal(shiftWeek("2026-12-28", 1), "2027-01-04");
  assert.equal(weekEnd("2026-12-14"), "2026-12-20");
  assert.equal(weekLabel("2026-12-14"), "14 - 20 Des 2026");
  assert.equal(weekLabel("2026-11-30"), "30 Nov - 6 Des 2026");
  assert.equal(weekLabel("2026-12-28"), "28 Des 2026 - 3 Jan 2027");
});

test("angka weekly payout sesuai contoh: Mario 500/100/400, Ziko 350/0/350, Vincent 250/50/200 (Paid)", () => {
  const mario = payoutRow({ balance: 400_000, withdrawn: 100_000, paid: 0, reserved: 0 });
  assert.deepEqual(mario, { total_saldo: 500_000, remaining: 400_000, ready: 400_000, status: "Pending" });
  const ziko = payoutRow({ balance: 350_000, withdrawn: 0, paid: 0, reserved: 0 });
  assert.deepEqual(ziko, { total_saldo: 350_000, remaining: 350_000, ready: 350_000, status: "Pending" });
  const vincent = payoutRow({ balance: 0, withdrawn: 50_000, paid: 200_000, reserved: 0 });
  assert.deepEqual(vincent, { total_saldo: 250_000, remaining: 0, ready: 200_000, status: "Paid" });
});

test("status pembayaran: Pending -> Partially Paid -> Paid; cadangan tidak ikut dibayar", () => {
  assert.equal(payoutRow({ balance: 400_000, withdrawn: 100_000, paid: 0, reserved: 0 }).status, "Pending");
  const partial = payoutRow({ balance: 250_000, withdrawn: 100_000, paid: 150_000, reserved: 0 });
  assert.deepEqual(partial, { total_saldo: 500_000, remaining: 250_000, ready: 400_000, status: "Partially Paid" });
  assert.equal(payoutRow({ balance: 0, withdrawn: 100_000, paid: 400_000, reserved: 0 }).status, "Paid");
  // saldo 200.000 dengan 200.000 dicadangkan: tidak ada yang bisa dibayar mingguan
  const reserved = payoutRow({ balance: 200_000, withdrawn: 0, paid: 150_000, reserved: 200_000 });
  assert.equal(reserved.remaining, 0);
  assert.equal(reserved.status, "Paid");
  const hold = payoutRow({ balance: 350_000, withdrawn: 0, paid: 0, reserved: 200_000 });
  assert.deepEqual(hold, { total_saldo: 350_000, remaining: 150_000, ready: 150_000, status: "Pending" });
});

test("ringkasan Weekly Payout", () => {
  const mk = (name: string, balance: number, withdrawn: number, paid: number, reserved: number): PayoutRow => ({ user_id: name, name, role: "member", ...payoutRow({ balance, withdrawn, paid, reserved }), withdrawn, paid, reserved });
  const rows = [mk("Mario", 400_000, 100_000, 0, 0), mk("Ziko", 350_000, 0, 0, 100_000), mk("Vincent", 0, 50_000, 200_000, 0), mk("Dina", 80_000, 0, 20_000, 0)];
  const s = summarizePayout(rows);
  assert.equal(s.membersWithBalance, 3); // Vincent sudah 0
  assert.equal(s.totalAvailable, 400_000 + 350_000 + 80_000); // seluruh saldo yang masih dipegang
  assert.equal(s.totalReserved, 100_000);
  assert.equal(s.totalReady, 400_000 + 250_000 + 80_000); // saldo - cadangan
  assert.equal(s.totalPaid, 220_000);
  assert.deepEqual([s.unpaid, s.partial, s.paid], [2, 1, 1]);
  assert.deepEqual(rows.filter(eligibleForPayout).map((r) => r.name), ["Mario", "Ziko", "Dina"]);
});

test("pengiriman ganda dikenali sebagai duplikat, bukan galat", () => {
  assert.ok(isDuplicateSubmission("Permintaan ini sudah pernah dikirim"));
  assert.ok(isDuplicateSubmission("Pembayaran ini sudah tercatat (tidak diproses dua kali)"));
  assert.ok(!isDuplicateSubmission("Nominal melebihi saldo tersedia (tersedia 0)"));
});
