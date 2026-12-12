import type { AppData } from "./types";

/**
 * Lapisan penyimpanan. Seluruh aplikasi hanya bicara lewat interface ini,
 * jadi untuk sinkronisasi antarperangkat cukup membuat adapter baru
 * (mis. SupabaseAdapter dengan satu tabel `app_data(user_id, data jsonb)`)
 * dan mengganti `storage` di bawah.
 */
export interface StorageAdapter {
  load(): Promise<unknown | null>;
  save(data: AppData): Promise<void>;
}

const KEY = "bagi-rampokan:v1";

export const localStorageAdapter: StorageAdapter = {
  async load() {
    try {
      const raw = window.localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  async save(data) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* penyimpanan penuh / diblokir: abaikan, aplikasi tetap jalan di memori */
    }
  },
};

export const storage: StorageAdapter = localStorageAdapter;
