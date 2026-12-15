import { createHeist } from "./defaults";
import type { AppData } from "./types";

/** Frasa yang harus diketik Owner. Harus sama dengan literal di supabase/reset.sql (dicek oleh ops-reset.test.ts). */
export const RESET_PHRASE = "RESET DATA";
/** Backup yang lebih tua dari ini dianggap basi: Owner diminta membuat backup baru sebelum reset. */
export const BACKUP_MAX_AGE_MS = 30 * 60 * 1000;

export type TableClass = "reset" | "zero" | "keep";

export interface OpsTable {
  area: string;
  table: string;
  label: string;
  class: TableClass;
  rows: number;
}

export interface OpsPreview {
  tables: OpsTable[];
  /** Tabel database yang belum diklasifikasikan. Bila ada, reset ditolak database. */
  unclassified: string[];
  summary: { kas: number; saldo_member: number; saldo_dicadangkan: number; stok_inventory: number; vault: Record<string, number> };
  auth_users: number;
  last_reset: { reset_epoch: string | null; last_reset_at: string | null; last_reset_by: string | null } | null;
}

export interface OpsResetResult {
  backup_id: string;
  epoch: string;
  deleted: Record<string, number>;
  preserved: Record<string, number>;
  auth_users: number;
}

export function isResetPhrase(input: string): boolean {
  return input.trim() === RESET_PHRASE;
}

export function isBackupFresh(backupAtMs: number | null, nowMs: number): boolean {
  return backupAtMs !== null && nowMs >= backupAtMs && nowMs - backupAtMs <= BACKUP_MAX_AGE_MS;
}

/** Tombol RESET boleh aktif hanya bila semua syarat terpenuhi. Database tetap memeriksa ulang (peran Owner + frasa). */
export function canReset(s: { backupAtMs: number | null; nowMs: number; phrase: string; busy: boolean; unclassified: string[]; loaded: boolean }): boolean {
  return s.loaded && !s.busy && s.unclassified.length === 0 && isBackupFresh(s.backupAtMs, s.nowMs) && isResetPhrase(s.phrase);
}

export function toDelete(tables: OpsTable[]): OpsTable[] {
  return tables.filter((t) => t.class === "reset" || t.class === "zero");
}
export function toKeep(tables: OpsTable[]): OpsTable[] {
  return tables.filter((t) => t.class === "keep");
}
/** Jumlah baris yang akan dihapus (tabel "zero" tidak dihitung: barisnya tetap, hanya stoknya jadi 0). */
export function rowsToDelete(tables: OpsTable[]): number {
  return tables.filter((t) => t.class === "reset").reduce((s, t) => s + t.rows, 0);
}

export function groupByArea(tables: OpsTable[]): { area: string; tables: OpsTable[] }[] {
  const out: { area: string; tables: OpsTable[] }[] = [];
  for (const t of tables) {
    const g = out.find((x) => x.area === t.area);
    if (g) g.tables.push(t);
    else out.push({ area: t.area, tables: [t] });
  }
  return out;
}

export function backupFileName(stamp: string): string {
  return `bagi-rampokan-backup-sebelum-reset-${stamp}.json`;
}

/** Backup yang diunduh harus berisi data nyata dari database (bukan respons kosong/galat). */
export function isValidBackup(b: unknown): b is { format: string; version: number; created_at: string; tables: Record<string, unknown[]> } {
  if (!b || typeof b !== "object") return false;
  const o = b as Record<string, unknown>;
  if (o.format !== "bagi-rampokan-ops-backup" || o.version !== 1) return false;
  if (typeof o.created_at !== "string" || !o.tables || typeof o.tables !== "object") return false;
  return Object.values(o.tables as Record<string, unknown>).every(Array.isArray);
}

export function backupRowCount(b: { tables: Record<string, unknown[]> }): number {
  return Object.values(b.tables).reduce((s, rows) => s + rows.length, 0);
}

/**
 * Data operasional di perangkat (draf dan riwayat heist). Pengaturan harga alat dan persentase cuci
 * adalah katalog dan dipertahankan. Dipakai saat server melaporkan reset baru.
 */
export function clearLocalOperational(data: AppData): AppData {
  return { ...data, draft: createHeist(data.settings), history: [] };
}
