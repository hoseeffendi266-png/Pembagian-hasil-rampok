import { createHeist, createInitialData } from "./defaults";
import { sanitizeHeist } from "./schema";
import { supabase } from "./supabase";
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

let prev: Map<string, string> | null = null;
let queue = Promise.resolve();
let canUpload = false;
export const setCanUpload = (v: boolean) => (canUpload = v);
/** Tunggu sampai perubahan terakhir selesai dikirim ke server (dipakai sebelum memanggil fungsi yang membaca data heist di server). */
export const flushUploads = () => queue;

/** Riwayat heist dibagi lewat Supabase; draf dan harga alat tetap di perangkat. Hak tulis ditegakkan RLS. */
const sharedAdapter: StorageAdapter = {
  async load() {
    let local = (await localStorageAdapter.load()) as AppData | null;
    const { data, error } = await supabase!.from("heists").select("data");
    if (error) {
      window.alert("Gagal memuat data bersama. Perubahan hanya disimpan di perangkat ini.");
      return local;
    }
    // Setelah Owner mereset data, draf dan riwayat lokal di perangkat ini ikut dibersihkan SEKALI
    // (harga alat dan pengaturan tetap). Tanpa ini, riwayat lama di perangkat bisa terunggah lagi.
    const st = await supabase!.from("app_state").select("reset_epoch").maybeSingle();
    const serverEpoch = Number((st.data as { reset_epoch?: number } | null)?.reset_epoch ?? 0);
    const localEpoch = Number(window.localStorage.getItem(KEY + ":epoch") ?? 0);
    if (serverEpoch > localEpoch) {
      if (local) local = { ...local, draft: createHeist(local.settings), history: [] };
      window.localStorage.setItem(KEY + ":diunggah", "1");
      window.localStorage.setItem(KEY + ":epoch", String(serverEpoch));
    }
    if (local && !window.localStorage.getItem(KEY + ":pra-akun")) window.localStorage.setItem(KEY + ":pra-akun", JSON.stringify(local));
    const remote = data.map((r) => sanitizeHeist(r.data)).filter((h) => h !== null);
    prev = new Map(remote.map((h) => [h.id, JSON.stringify(h)]));
    // riwayat lama di perangkat ini diunggah sekali
    const old = window.localStorage.getItem(KEY + ":diunggah") ? [] : (local?.history ?? []).filter((h) => !prev!.has(h.id));
    return { ...(local ?? createInitialData()), history: [...remote, ...old].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
  },
  async save(data) {
    await localStorageAdapter.save(data);
    queue = queue.then(async () => {
      if (!prev || !canUpload) return;
      const changed = data.history.filter((h) => prev!.get(h.id) !== JSON.stringify(h));
      const removed = [...prev.keys()].filter((id) => !data.history.some((h) => h.id === id));
      if (!changed.length && !removed.length) return;
      const a = changed.length ? await supabase!.from("heists").upsert(changed.map((h) => ({ id: h.id, data: h }))) : null;
      const b = removed.length ? await supabase!.from("heists").delete().in("id", removed) : null;
      if (a?.error || b?.error) return window.alert("Perubahan tidak tersimpan ke server. Muat ulang halaman.");
      changed.forEach((h) => prev!.set(h.id, JSON.stringify(h)));
      removed.forEach((id) => prev!.delete(id));
      window.localStorage.setItem(KEY + ":diunggah", "1");
    });
  },
};

export const storage: StorageAdapter = supabase ? sharedAdapter : localStorageAdapter;
