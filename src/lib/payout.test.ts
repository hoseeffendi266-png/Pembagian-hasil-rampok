import assert from "node:assert/strict";
import { test } from "node:test";
import { calculate } from "./calc";
import { HEIST_TYPES, checkCanAddParticipant, checkTypeChange, slotsLeft } from "./heist-types";
import { matchesFilter, setPaymentStatus, summarizePayout } from "./payout";
import { percentId } from "./format";
import { sanitizeAppData, sanitizeHeist } from "./schema";
import { createInitialData } from "./defaults";
import type { Heist } from "./types";

const NOW = "2026-03-03T10:00:00.000Z";
const LATER = "2026-03-03T11:30:00.000Z";

function heist(n: number, over: Partial<Heist> = {}): Heist {
  return {
    id: "h1",
    title: "Tes",
    type: "paleto",
    maxParticipants: 8,
    gross: 1_200_000,
    washPercent: 25,
    participants: Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, paidAt: null, paidAmount: null })),
    purchases: [],
    result: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}
const totalsOf = (h: Heist) => new Map(calculate(h).rows.map((r) => [r.participantId, r.total]));

test("ketentuan batas peserta per jenis heist", () => {
  assert.deepEqual(
    Object.values(HEIST_TYPES).map((t) => [t.id, t.max]),
    [
      ["paleto", 8],
      ["pacific", 10],
      ["maze-bank", 15],
      ["casino", 15],
    ],
  );
});

test("menambah peserta: ditolak tanpa jenis, ditolak saat penuh, boleh bila masih ada slot", () => {
  assert.equal(checkCanAddParticipant(null, 0).ok, false);
  assert.equal(checkCanAddParticipant("paleto", 7).ok, true);
  assert.equal(checkCanAddParticipant("paleto", 8).ok, false);
  assert.equal(checkCanAddParticipant("pacific", 9).ok, true);
  assert.equal(checkCanAddParticipant("pacific", 10).ok, false);
  assert.equal(checkCanAddParticipant("casino", 14).ok, true);
  assert.equal(checkCanAddParticipant("casino", 15).ok, false);
});

test("mengganti jenis: ditolak bila peserta melebihi batas baru, tanpa menghapus peserta", () => {
  assert.equal(checkTypeChange(12, "paleto").ok, false);
  const r = checkTypeChange(12, "pacific");
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.error.includes("Kurangi 2 peserta"));
  assert.equal(checkTypeChange(12, "casino").ok, true);
  assert.equal(checkTypeChange(8, "paleto").ok, true);
});

test("sisa slot tidak pernah negatif", () => {
  assert.equal(slotsLeft("paleto", 3), 5);
  assert.equal(slotsLeft("paleto", 12), 0);
  assert.equal(slotsLeft(null, 3), null);
});

test("persentase gaya Indonesia", () => {
  assert.equal(percentId(62.5), "62,5%");
  assert.equal(percentId(100), "100%");
  assert.equal(percentId(0), "0%");
  assert.equal(percentId((1 / 3) * 100), "33,3%");
  assert.equal(percentId(120), "100%");
});

test("ringkasan: 5 dari 8 peserta sudah menerima uang = 62,5%", () => {
  let h = heist(8);
  const c0 = calculate(h);
  h = setPaymentStatus(h, ["p1", "p2", "p3", "p4", "p5"], true, NOW, totalsOf(h));
  const s = summarizePayout(h, calc(h));
  assert.equal(s.total, 8);
  assert.equal(s.paidCount, 5);
  assert.equal(s.unpaidCount, 3);
  assert.equal(s.percent, 62.5);
  assert.equal(percentId(s.percent), "62,5%");
  assert.equal(s.paidAmount + s.unpaidAmount, c0.totalPaidOut);
  assert.equal(s.paidAmount, 5 * 150_000);
  assert.equal(s.unpaidAmount, 3 * 150_000);
  assert.equal(s.stale.length, 0);
});

function calc(h: Heist) {
  return calculate(h);
}

test("mencentang menyimpan waktu, membatalkan menghapusnya, nominal pembagian tidak berubah", () => {
  const h0 = heist(4, { purchases: [{ id: "a", participantId: "p1", toolName: "Thermit", quantity: 1, unitPrice: 7500 }] });
  const before = calculate(h0);
  const h1 = setPaymentStatus(h0, ["p2"], true, NOW, totalsOf(h0));
  assert.equal(h1.participants[1].paidAt, NOW);
  assert.equal(h1.participants[1].paidAmount, before.rows[1].total);
  assert.equal(h1.participants[0].paidAt, null);
  assert.deepEqual(calculate(h1).rows, before.rows);
  const h2 = setPaymentStatus(h1, ["p2"], false, LATER, totalsOf(h1));
  assert.equal(h2.participants[1].paidAt, null);
  assert.equal(h2.participants[1].paidAmount, null);
  assert.deepEqual(calculate(h2).rows, before.rows);
});

test("menandai ulang peserta yang sudah ditandai tidak menimpa waktu pertama", () => {
  const h0 = heist(3);
  const h1 = setPaymentStatus(h0, ["p1"], true, NOW, totalsOf(h0));
  const h2 = setPaymentStatus(h1, ["p1", "p2"], true, LATER, totalsOf(h1));
  assert.equal(h2.participants[0].paidAt, NOW);
  assert.equal(h2.participants[1].paidAt, LATER);
});

test("checklist satu rampokan tidak tercampur dengan rampokan lain", () => {
  const a = heist(3, { id: "A" });
  const b = heist(3, { id: "B" });
  const a2 = setPaymentStatus(a, ["p1", "p2", "p3"], true, NOW, totalsOf(a));
  assert.equal(summarizePayout(a2, calculate(a2)).paidCount, 3);
  assert.equal(summarizePayout(b, calculate(b)).paidCount, 0);
  assert.ok(b.participants.every((p) => p.paidAt === null));
});

test("nominal berubah setelah ditandai -> terdeteksi sebagai perubahan nominal", () => {
  const h0 = heist(4);
  const h1 = setPaymentStatus(h0, ["p1"], true, NOW, totalsOf(h0));
  assert.equal(summarizePayout(h1, calculate(h1)).stale.length, 0);
  const h2 = { ...h1, gross: 1_000_000 }; // total hasil dikoreksi setelah p1 dicatat menerima
  const s = summarizePayout(h2, calculate(h2));
  assert.equal(s.stale.length, 1);
  assert.equal(s.stale[0].paidAmount, 300_000);
  assert.equal(s.stale[0].currentTotal, 250_000);
});

test("filter Semua / Sudah / Belum", () => {
  let h = heist(4);
  h = setPaymentStatus(h, ["p1", "p3"], true, NOW, totalsOf(h));
  assert.equal(h.participants.filter((p) => matchesFilter(p, "all")).length, 4);
  assert.deepEqual(h.participants.filter((p) => matchesFilter(p, "paid")).map((p) => p.id), ["p1", "p3"]);
  assert.deepEqual(h.participants.filter((p) => matchesFilter(p, "unpaid")).map((p) => p.id), ["p2", "p4"]);
});

test("data lama tanpa jenis heist / status: dibersihkan dengan nilai aman, tidak ada yang dihapus", () => {
  const legacy = {
    version: 1,
    settings: { tools: [], washPercent: 25 },
    draft: { id: "d", title: "Lama", gross: 100, washPercent: 25, participants: Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, name: `N${i}` })), purchases: [], createdAt: NOW, updatedAt: NOW },
    history: [],
  };
  const d = sanitizeAppData(legacy);
  assert.ok(d);
  assert.equal(d.draft.type, null);
  assert.equal(d.draft.maxParticipants, null);
  assert.equal(d.draft.participants.length, 12);
  assert.ok(d.draft.participants.every((p) => p.paidAt === null && p.paidAmount === null));
  assert.equal(d.draft.result, null);
});

test("sanitize: peserta melebihi batas jenis tidak dipotong diam-diam, tetapi perhitungan menolak", () => {
  const raw = { ...heist(9), type: "paleto", maxParticipants: 99 };
  const h = sanitizeHeist(raw);
  assert.ok(h);
  assert.equal(h.participants.length, 9);
  assert.equal(h.maxParticipants, 8); // batas selalu mengikuti jenis, bukan angka di file
  assert.equal(calculate(h).isValid, false);
});

test("sanitize: jenis tidak dikenal -> null; status & waktu bermasalah dibuang; status valid dipertahankan", () => {
  const raw = {
    ...heist(2),
    type: "bank-lain",
    participants: [
      { id: "a", name: "A", paidAt: NOW, paidAmount: 150000 },
      { id: "b", name: "B", paidAt: "bukan-tanggal", paidAmount: 5 },
    ],
  };
  const h = sanitizeHeist(raw);
  assert.ok(h);
  assert.equal(h.type, null);
  assert.equal(h.participants[0].paidAt, NOW);
  assert.equal(h.participants[0].paidAmount, 150000);
  assert.equal(h.participants[1].paidAt, null);
  assert.equal(h.participants[1].paidAmount, null);
});

test("backup ekspor -> impor mempertahankan jenis, status, waktu, dan arsip hasil", () => {
  const data = createInitialData();
  let h = heist(3, { type: "pacific", maxParticipants: 10 });
  h = setPaymentStatus(h, ["p1"], true, NOW, totalsOf(h));
  const c = calculate(h);
  h.result = { calculatedAt: NOW, totalReimbursement: c.totalReimbursement, distributable: c.distributable, baseShare: c.baseShare, rows: c.rows.map((r) => ({ participantId: r.participantId, name: r.name, share: r.share, reimbursement: r.reimbursement, total: r.total })) };
  data.history = [h];
  const back = sanitizeAppData(JSON.parse(JSON.stringify(data)));
  assert.ok(back);
  assert.equal(back.history[0].type, "pacific");
  assert.equal(back.history[0].maxParticipants, 10);
  assert.equal(back.history[0].participants[0].paidAt, NOW);
  assert.equal(back.history[0].participants[0].paidAmount, 400_000);
  assert.equal(back.history[0].result?.rows.length, 3);
  assert.equal(back.history[0].result?.baseShare, 400_000);
});
