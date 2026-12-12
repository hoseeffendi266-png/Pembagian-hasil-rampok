import { HEIST_TYPES, maxParticipantsOf, slotsLeft } from "./heist-types";
import { rupiah } from "./format";
import type { Heist, HeistType } from "./types";

export interface PurchaseLine {
  id: string;
  participantId: string;
  buyerName: string;
  toolName: string;
  quantity: number;
  unitPrice: number;
  /** harga bersih × jumlah */
  totalPrice: number;
  /** uang kotor yang dibutuhkan untuk 1 alat (harga bersih ÷ (1 − cuci), dibulatkan ke atas) */
  unitGross: number;
  /** total penggantian (uang kotor) yang diterima pembeli = unitGross × jumlah */
  reimbursement: number;
}

export interface ResultRow {
  participantId: string;
  name: string;
  /** bagian hasil rampokan (0 bila perhitungan tidak valid) */
  share: number;
  /** +Rp1 dari sisa pembulatan (0 atau 1) */
  roundingExtra: number;
  reimbursement: number;
  total: number;
  hasPurchases: boolean;
}

export interface Issue {
  level: "error" | "info";
  message: string;
}

export interface Calculation {
  heistType: HeistType | null;
  /** Batas peserta sesuai jenis heist (null bila jenis belum dipilih). */
  maxParticipants: number | null;
  /** Sisa slot peserta (null bila jenis belum dipilih). */
  slotsLeft: number | null;
  gross: number;
  washPercent: number;
  /** total harga bersih semua alat yang dibeli */
  toolCostNet: number;
  /** total penggantian alat dalam uang kotor */
  totalReimbursement: number;
  /** Total hasil rampokan − total penggantian alat (bisa negatif). */
  distributable: number;
  participantCount: number;
  baseShare: number;
  remainder: number;
  rows: ResultRow[];
  purchaseLines: PurchaseLine[];
  issues: Issue[];
  /** true bila pembagian valid (ada peserta & tidak negatif). */
  isValid: boolean;
  totalPaidOut: number;
  /** total bayar (bagian + penggantian) == total hasil rampokan */
  isBalanced: boolean;
  remainderRecipients: string[];
}

/**
 * Uang kotor yang dibutuhkan agar setelah dicuci (potong `washPercent`%) hasilnya
 * minimal sama dengan `net`: net ÷ (1 − washPercent/100), dibulatkan KE ATAS.
 * Memakai BigInt agar tidak ada galat desimal (mis. 100000 ÷ 0,75 = 133334).
 */
export function grossForNet(net: number, washPercent: number): number {
  const n = Math.max(0, Math.round(net));
  if (n === 0) return 0;
  const denom = 10000 - Math.round(washPercent * 100);
  if (denom <= 0 || denom >= 10000) return n; // tanpa potongan: uang kotor = uang bersih
  const d = BigInt(denom);
  return Number((BigInt(n) * 10000n + d - 1n) / d);
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Pilih penerima sisa pembulatan secara adil: urutan diacak secara deterministik
 * (berdasarkan id rampokan + id peserta) sehingga tidak selalu peserta teratas
 * yang mendapat tambahan, tetapi hasilnya tetap sama setiap dihitung ulang.
 */
export function pickRemainderRecipients(ids: string[], seed: string, count: number): string[] {
  return [...ids]
    .sort((a, b) => hash(seed + a) - hash(seed + b) || a.localeCompare(b))
    .slice(0, count);
}

export function calculate(heist: Heist): Calculation {
  const issues: Issue[] = [];
  const gross = Math.max(0, Math.round(heist.gross));

  const nameById = new Map(heist.participants.map((p) => [p.id, p.name]));
  const purchaseLines: PurchaseLine[] = [];
  let orphan = 0;
  for (const p of heist.purchases) {
    const buyerName = nameById.get(p.participantId);
    if (buyerName === undefined) {
      orphan++;
      continue;
    }
    const totalPrice = p.unitPrice * p.quantity;
    const unitGross = grossForNet(p.unitPrice, heist.washPercent);
    const reimbursement = unitGross * p.quantity;
    purchaseLines.push({
      id: p.id,
      participantId: p.participantId,
      buyerName,
      toolName: p.toolName,
      quantity: p.quantity,
      unitPrice: p.unitPrice,
      totalPrice,
      unitGross,
      reimbursement,
    });
  }
  if (orphan > 0) {
    issues.push({
      level: "info",
      message: `${orphan} pembelian diabaikan karena pembelinya tidak ada di daftar peserta.`,
    });
  }

  const toolCostNet = purchaseLines.reduce((s, l) => s + l.totalPrice, 0);
  const totalReimbursement = purchaseLines.reduce((s, l) => s + l.reimbursement, 0);
  const distributable = gross - totalReimbursement;
  const n = heist.participants.length;

  const max = maxParticipantsOf(heist.type);
  if (heist.type === null || max === null) {
    issues.push({ level: "error", message: "Pilih jenis heist terlebih dahulu di halaman Rampokan Baru. Pembagian baru dihitung setelah jenis heist dipilih." });
  } else if (n > max) {
    issues.push({
      level: "error",
      message: `Jumlah peserta (${n}) melebihi batas ${HEIST_TYPES[heist.type].label} (${max} orang). Kurangi ${n - max} peserta terlebih dahulu, atau pilih jenis heist lain.`,
    });
  }
  if (n === 0) {
    issues.push({ level: "error", message: "Belum ada peserta. Tambahkan minimal 1 peserta untuk membagi hasil." });
  }
  if (gross === 0) {
    issues.push({ level: "info", message: "Total hasil rampokan masih Rp0." });
  }
  if (distributable < 0) {
    issues.push({
      level: "error",
      message: `Total penggantian alat (${rupiah(totalReimbursement)}) lebih besar dari total hasil rampokan (${rupiah(gross)}), kurang ${rupiah(-distributable)}. Pembagian tidak dihitung. Periksa total hasil atau pembelian alat.`,
    });
  }

  const isValid = !issues.some((i) => i.level === "error");

  let baseShare = 0;
  let remainder = 0;
  let recipients: string[] = [];
  if (isValid) {
    baseShare = Math.floor(distributable / n);
    remainder = distributable - baseShare * n;
    recipients = pickRemainderRecipients(
      heist.participants.map((p) => p.id),
      heist.id,
      remainder,
    );
  }
  const recipientSet = new Set(recipients);

  const reimbById = new Map<string, number>();
  for (const l of purchaseLines) {
    reimbById.set(l.participantId, (reimbById.get(l.participantId) ?? 0) + l.reimbursement);
  }

  const rows: ResultRow[] = heist.participants.map((p) => {
    const extra = recipientSet.has(p.id) ? 1 : 0;
    const share = isValid ? baseShare + extra : 0;
    const reimbursement = reimbById.get(p.id) ?? 0;
    return {
      participantId: p.id,
      name: p.name,
      share,
      roundingExtra: extra,
      reimbursement,
      total: isValid ? share + reimbursement : 0,
      hasPurchases: reimbById.has(p.id),
    };
  });

  const totalPaidOut = isValid ? rows.reduce((s, r) => s + r.total, 0) : 0;

  return {
    heistType: heist.type,
    maxParticipants: max,
    slotsLeft: slotsLeft(heist.type, n),
    gross,
    washPercent: heist.washPercent,
    toolCostNet,
    totalReimbursement,
    distributable,
    participantCount: n,
    baseShare,
    remainder,
    rows,
    purchaseLines,
    issues,
    isValid,
    totalPaidOut,
    isBalanced: isValid && totalPaidOut === gross,
    remainderRecipients: recipients,
  };
}
