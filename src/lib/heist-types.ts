import type { HeistType, Result } from "./types";

export interface HeistTypeInfo {
  id: HeistType;
  label: string;
  /** Maksimal peserta untuk jenis heist ini. */
  max: number;
}

/** Ketentuan maksimal peserta per jenis heist (menggantikan batas lama 15 untuk semua heist). */
export const HEIST_TYPES: Record<HeistType, HeistTypeInfo> = {
  paleto: { id: "paleto", label: "Paleto", max: 8 },
  pacific: { id: "pacific", label: "Pacific", max: 10 },
  "maze-bank": { id: "maze-bank", label: "Maze Bank", max: 15 },
  casino: { id: "casino", label: "Casino", max: 15 },
};

export const HEIST_TYPE_LIST: HeistTypeInfo[] = [HEIST_TYPES.paleto, HEIST_TYPES.pacific, HEIST_TYPES["maze-bank"], HEIST_TYPES.casino];

/** Batas teratas dari semua jenis; hanya dipakai sebagai pagar pembersih data, bukan batas per rampokan. */
export const HARD_MAX_PARTICIPANTS = Math.max(...HEIST_TYPE_LIST.map((t) => t.max));

export function isHeistType(v: unknown): v is HeistType {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(HEIST_TYPES, v);
}

export function maxParticipantsOf(type: HeistType | null): number | null {
  return type ? HEIST_TYPES[type].max : null;
}

export function heistTypeLabel(type: HeistType | null): string | null {
  return type ? HEIST_TYPES[type].label : null;
}

/** Sisa slot peserta (null bila jenis belum dipilih). Tidak pernah negatif. */
export function slotsLeft(type: HeistType | null, count: number): number | null {
  const max = maxParticipantsOf(type);
  return max === null ? null : Math.max(0, max - count);
}

/** Boleh mengganti ke jenis ini? Tidak boleh bila peserta saat ini melebihi batasnya; peserta tidak pernah dihapus otomatis. */
export function checkTypeChange(participantCount: number, type: HeistType): Result {
  const info = HEIST_TYPES[type];
  if (participantCount > info.max) {
    const extra = participantCount - info.max;
    return {
      ok: false,
      error: `${info.label} hanya menampung ${info.max} peserta, sedangkan sekarang ada ${participantCount}. Kurangi ${extra} peserta terlebih dahulu di halaman Peserta.`,
    };
  }
  return { ok: true };
}

/** Boleh menambah satu peserta lagi? */
export function checkCanAddParticipant(type: HeistType | null, participantCount: number): Result {
  if (!type) return { ok: false, error: "Pilih jenis heist terlebih dahulu di halaman Rampokan Baru sebelum menambah peserta." };
  const info = HEIST_TYPES[type];
  if (participantCount >= info.max) {
    return {
      ok: false,
      error:
        participantCount > info.max
          ? `Peserta (${participantCount}) melebihi batas ${info.label} (${info.max} orang). Kurangi ${participantCount - info.max} peserta terlebih dahulu.`
          : `Batas maksimal peserta ${info.label} tercapai (${info.max}/${info.max}). Hapus satu peserta untuk menambah yang baru.`,
    };
  }
  return { ok: true };
}
