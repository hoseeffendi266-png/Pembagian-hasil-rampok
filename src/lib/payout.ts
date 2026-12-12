import type { Calculation } from "./calc";
import type { Heist, Participant } from "./types";

export type PayFilter = "all" | "paid" | "unpaid";

export const isPaid = (p: Pick<Participant, "paidAt">) => p.paidAt !== null;

export interface StaleAmount {
  participantId: string;
  name: string;
  /** Nominal saat ditandai sudah dibagikan. */
  paidAmount: number;
  /** Nominal terhitung sekarang. */
  currentTotal: number;
}

export interface PayoutSummary {
  total: number;
  paidCount: number;
  unpaidCount: number;
  /** Total uang (nominal terhitung saat ini) milik peserta yang sudah ditandai. */
  paidAmount: number;
  unpaidAmount: number;
  /** Persentase peserta yang sudah menerima uang (0 sampai 100). */
  percent: number;
  /** Peserta yang nominalnya berubah sejak ditandai sudah dibagikan. */
  stale: StaleAmount[];
}

/** Ringkasan status pembagian uang. Hanya membaca; tidak pernah mengubah nominal pembagian. */
export function summarizePayout(heist: Heist, calc: Calculation): PayoutSummary {
  const totals = new Map(calc.rows.map((r) => [r.participantId, r.total]));
  let paidCount = 0;
  let paidAmount = 0;
  let unpaidAmount = 0;
  const stale: StaleAmount[] = [];
  for (const p of heist.participants) {
    const current = totals.get(p.id) ?? 0;
    if (isPaid(p)) {
      paidCount++;
      paidAmount += current;
      if (calc.isValid && p.paidAmount !== null && p.paidAmount !== current) {
        stale.push({ participantId: p.id, name: p.name, paidAmount: p.paidAmount, currentTotal: current });
      }
    } else {
      unpaidAmount += current;
    }
  }
  const total = heist.participants.length;
  return {
    total,
    paidCount,
    unpaidCount: total - paidCount,
    paidAmount,
    unpaidAmount,
    percent: total === 0 ? 0 : (paidCount / total) * 100,
    stale,
  };
}

/**
 * Centang / batalkan centang untuk peserta tertentu. Murni: hanya mengubah paidAt/paidAmount,
 * tidak menyentuh data lain sehingga nominal pembagian tidak pernah berubah.
 * Peserta yang sudah ditandai tidak ditimpa waktunya bila ditandai lagi.
 */
export function setPaymentStatus(heist: Heist, participantIds: string[], paid: boolean, nowIso: string, totals: Map<string, number>): Heist {
  const target = new Set(participantIds);
  return {
    ...heist,
    participants: heist.participants.map((p) => {
      if (!target.has(p.id)) return p;
      if (!paid) return p.paidAt === null && p.paidAmount === null ? p : { ...p, paidAt: null, paidAmount: null };
      if (p.paidAt !== null) return p;
      return { ...p, paidAt: nowIso, paidAmount: totals.get(p.id) ?? 0 };
    }),
  };
}

export function matchesFilter(p: Pick<Participant, "paidAt">, filter: PayFilter): boolean {
  return filter === "all" || (filter === "paid" ? isPaid(p) : !isPaid(p));
}
