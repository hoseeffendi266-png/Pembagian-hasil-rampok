import assert from "node:assert/strict";
import { test } from "node:test";
import { calculate, grossForNet } from "./calc";
import type { Heist } from "./types";

function heist(over: Partial<Heist> = {}): Heist {
  return {
    id: "h1",
    title: "Tes",
    type: "casino",
    maxParticipants: 15,
    gross: 0,
    washPercent: 25,
    participants: [],
    purchases: [],
    result: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, paidAt: null, paidAmount: null }));

test("tabel konversi harga bersih -> uang kotor", () => {
  const table: [number, number][] = [
    [7500, 10000],
    [7500, 10000],
    [3000, 4000],
    [100000, 133334],
    [75000, 100000],
  ];
  for (const [net, gross] of table) assert.equal(grossForNet(net, 25), gross, `net=${net}`);
});

test("hasil cuci dari uang kotor pengganti tidak pernah kurang dari harga bersih", () => {
  for (const net of [1, 7, 999, 3000, 7500, 33333, 100000, 123457]) {
    const g = grossForNet(net, 25);
    assert.ok(g - Math.round(g * 0.25) >= net, `net=${net} gross=${g}`);
    assert.ok(g - 1 - Math.round((g - 1) * 0.25) < net + 1); // dan tidak berlebihan jauh
  }
});

test("contoh soal: Mario beli 2 Thermit -> penggantian Rp20.000", () => {
  const c = calculate(
    heist({
      gross: 1_000_000,
      participants: people(3),
      purchases: [{ id: "a", participantId: "p1", toolName: "Thermit", quantity: 2, unitPrice: 7500 }],
    }),
  );
  assert.equal(c.purchaseLines[0].totalPrice, 15000);
  assert.equal(c.purchaseLines[0].unitGross, 10000);
  assert.equal(c.purchaseLines[0].reimbursement, 20000);
  assert.equal(c.totalReimbursement, 20000);
  assert.equal(c.distributable, 980_000); // total hasil tidak dipotong cuci
  assert.equal(c.isBalanced, true);
  assert.equal(c.rows[0].reimbursement, 20000);
  assert.equal(c.rows[1].reimbursement, 0);
});

test("tanpa pembelian: seluruh total hasil dibagi rata", () => {
  const c = calculate(heist({ gross: 900_000, participants: people(3) }));
  assert.equal(c.distributable, 900_000);
  assert.deepEqual(c.rows.map((r) => r.share), [300_000, 300_000, 300_000]);
});

test("pembulatan: total bayar selalu sama dengan total hasil rampokan", () => {
  for (let n = 1; n <= 15; n++) {
    for (const gross of [1, 99, 1_000_003, 123_456_789]) {
      const c = calculate(
        heist({
          gross,
          participants: people(n),
          purchases: [
            { id: "x", participantId: "p1", toolName: "Lockpick", quantity: 3, unitPrice: 3000 },
            { id: "y", participantId: `p${n}`, toolName: "Purple Key", quantity: 1, unitPrice: 100000 },
          ],
        }),
      );
      if (c.isValid) {
        assert.equal(c.totalPaidOut, gross, `n=${n} gross=${gross}`);
        const shares = c.rows.map((r) => r.share);
        assert.ok(Math.max(...shares) - Math.min(...shares) <= 1);
      }
    }
  }
});

test("penggantian melebihi total hasil -> tidak valid, tanpa pembagian", () => {
  const c = calculate(
    heist({
      gross: 100_000,
      participants: people(3),
      purchases: [{ id: "k", participantId: "p1", toolName: "Purple Key", quantity: 1, unitPrice: 100_000 }],
    }),
  );
  assert.equal(c.distributable, -33_334);
  assert.equal(c.isValid, false);
  assert.ok(c.rows.every((r) => r.share === 0 && r.total === 0));
});

test("tanpa peserta -> tidak valid", () => {
  assert.equal(calculate(heist({ gross: 100_000 })).isValid, false);
});

test("pembelian milik peserta yang tidak terdaftar diabaikan", () => {
  const c = calculate(
    heist({
      gross: 1_000_000,
      participants: people(2),
      purchases: [{ id: "z", participantId: "hantu", toolName: "Thermit", quantity: 1, unitPrice: 7500 }],
    }),
  );
  assert.equal(c.totalReimbursement, 0);
  assert.equal(c.isBalanced, true);
});

test("batas peserta mengikuti jenis heist (Paleto 8, Pacific 10, Maze Bank 15, Casino 15)", () => {
  const limits: [Heist["type"], number][] = [
    ["paleto", 8],
    ["pacific", 10],
    ["maze-bank", 15],
    ["casino", 15],
  ];
  for (const [type, max] of limits) {
    const ok = calculate(heist({ type, gross: 1_000_000, participants: people(max) }));
    assert.equal(ok.isValid, true, `${type} ${max} peserta harus valid`);
    assert.equal(ok.maxParticipants, max);
    assert.equal(ok.slotsLeft, 0);
    const over = calculate(heist({ type, gross: 1_000_000, participants: people(max + 1) }));
    assert.equal(over.isValid, false, `${type} ${max + 1} peserta harus ditolak`);
    assert.ok(over.issues.some((i) => i.level === "error" && i.message.includes("melebihi batas")));
    assert.ok(over.rows.every((r) => r.total === 0));
  }
});

test("Paleto dengan 9 peserta tidak valid, dan tidak ada peserta yang dihapus otomatis", () => {
  const h = heist({ type: "paleto", gross: 900_000, participants: people(9) });
  const c = calculate(h);
  assert.equal(c.isValid, false);
  assert.equal(h.participants.length, 9);
  assert.equal(c.participantCount, 9);
});

test("sisa slot dihitung dari batas jenis heist", () => {
  assert.equal(calculate(heist({ type: "pacific", gross: 1, participants: people(4) })).slotsLeft, 6);
  assert.equal(calculate(heist({ type: "paleto", gross: 1, participants: people(3) })).slotsLeft, 5);
});

test("tanpa jenis heist -> tidak valid (jenis wajib dipilih sebelum perhitungan)", () => {
  const c = calculate(heist({ type: null, maxParticipants: null, gross: 1_000_000, participants: people(3) }));
  assert.equal(c.isValid, false);
  assert.equal(c.maxParticipants, null);
  assert.equal(c.slotsLeft, null);
  assert.ok(c.issues.some((i) => i.message.includes("Pilih jenis heist")));
});

test("status pembayaran tidak mengubah nominal pembagian", () => {
  const base = heist({ gross: 1_000_001, participants: people(4), purchases: [{ id: "a", participantId: "p2", toolName: "Thermit", quantity: 2, unitPrice: 7500 }] });
  const paid = heist({ ...base, participants: base.participants.map((p, i) => (i % 2 === 0 ? { ...p, paidAt: "2026-02-02T03:04:05.000Z", paidAmount: 1 } : p)) });
  const a = calculate(base);
  const b = calculate(paid);
  assert.deepEqual(b.rows, a.rows);
  assert.equal(b.totalPaidOut, a.totalPaidOut);
  assert.equal(b.baseShare, a.baseShare);
});
