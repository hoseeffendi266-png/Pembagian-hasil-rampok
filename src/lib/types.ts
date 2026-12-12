export interface Participant {
  id: string;
  name: string;
}

export interface Purchase {
  id: string;
  participantId: string;
  toolName: string;
  quantity: number;
  /** Harga satuan BERSIH saat transaksi dicatat (snapshot, tidak ikut berubah bila harga di pengaturan diubah). */
  unitPrice: number;
}

export interface Heist {
  id: string;
  title: string;
  /** Total uang kotor (Rupiah, bilangan bulat). */
  gross: number;
  /** Persentase pencucian; hanya dipakai untuk mengubah harga bersih alat menjadi uang kotor yang dibutuhkan. */
  washPercent: number;
  participants: Participant[];
  purchases: Purchase[];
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
