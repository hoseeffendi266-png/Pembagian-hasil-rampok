export type HeistType = "paleto" | "pacific" | "maze-bank" | "casino";

export interface Participant {
  id: string;
  name: string;
  /** Akun member yang terhubung (opsional). Hanya peserta terhubung yang bisa menerima saldo pribadi. */
  userId?: string | null;
  /** Waktu (ISO) peserta ditandai sudah menerima uang. null = belum dibagikan. */
  paidAt: string | null;
  /** Nominal total diterima yang tercatat saat ditandai (untuk mendeteksi bila nominal berubah sesudahnya). */
  paidAmount: number | null;
}

export interface Purchase {
  id: string;
  participantId: string;
  toolName: string;
  quantity: number;
  /** Harga satuan BERSIH saat transaksi dicatat (snapshot, tidak ikut berubah bila harga di pengaturan diubah). */
  unitPrice: number;
}

/** Salinan hasil perhitungan saat rampokan disimpan ke riwayat (arsip; perhitungan tetap dihitung ulang dari data). */
export interface ResultSnapshotRow {
  participantId: string;
  name: string;
  share: number;
  reimbursement: number;
  total: number;
}

export interface ResultSnapshot {
  calculatedAt: string;
  totalReimbursement: number;
  distributable: number;
  baseShare: number;
  rows: ResultSnapshotRow[];
}

export interface Heist {
  /** opsional agar data lama tetap terbaca */
  loot?: import("./loot").Loot;
  id: string;
  title: string;
  /** Jenis heist. null = belum dipilih (perhitungan belum bisa dilakukan). */
  type: HeistType | null;
  /** Batas maksimal peserta sesuai jenis heist (salinan dari ketentuan saat jenis dipilih). */
  maxParticipants: number | null;
  /** Total uang kotor (Rupiah, bilangan bulat). */
  gross: number;
  /** Persentase pencucian; hanya dipakai untuk mengubah harga bersih alat menjadi uang kotor yang dibutuhkan. */
  washPercent: number;
  participants: Participant[];
  purchases: Purchase[];
  /** Hasil perhitungan saat terakhir disimpan ke riwayat. */
  result: ResultSnapshot | null;
  createdAt: string;
  updatedAt: string;
}

export interface Tool {
  id: string;
  name: string;
  /** Harga bersih (uang setelah dicuci). */
  price: number;
}

export interface Settings {
  tools: Tool[];
  washPercent: number;
}

export interface AppData {
  version: 1;
  settings: Settings;
  draft: Heist;
  history: Heist[];
}

export type Result = { ok: true } | { ok: false; error: string };
