import { createInitialData } from "./defaults";
import { clearLocalOperational } from "./ops-reset";
import { sanitizeAppData, sanitizeHeist } from "./schema";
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

const EPOCH_KEY = KEY + ":epoch";
/** Penanda reset yang diikuti halaman ini: string = epoch reset terakhir, null = server belum pernah di-reset, undefined = tidak diketahui. */
let loadedEpoch: string | null | undefined;

/** undefined = tidak diketahui (tabel belum ada / jaringan): jangan bertindak apa pun. */
async function serverEpoch(): Promise<string | null | undefined> {
  try {
    const r = await supabase!.from("system_state").select("reset_epoch").maybeSingle();
    if (r.error) return undefined;
    return (r.data as { reset_epoch?: string | null } | null)?.reset_epoch ?? null;
  } catch {
    return undefined;
  }
}

/**
 * Buang salinan data operasional di perangkat ini (draf dan riwayat heist) dan catat reset yang sudah diikuti.
 * Tanpa ini, riwayat lama di localStorage akan terunggah lagi ke server dan "menghidupkan kembali" data yang sudah direset.
 * Harga alat dan persentase cuci (katalog) dipertahankan.
 */
export async function wipeLocalOperational(epoch: string): Promise<void> {
  try {
    const raw = window.localStorage.getItem(KEY);
    const cur = raw ? sanitizeAppData(JSON.parse(raw)) : null;
    window.localStorage.setItem(KEY, JSON.stringify(clearLocalOperational(cur ?? createInitialData())));
    window.localStorage.removeItem(KEY + ":pra-akun");
    window.localStorage.setItem(KEY + ":diunggah", "1");
    window.localStorage.setItem(EPOCH_KEY, epoch);
  } catch {
    /* penyimpanan diblokir: tidak ada salinan lokal yang perlu dibuang */
  }
  loadedEpoch = epoch;
}

/** true = aman melanjutkan unggahan. Bila Owner sudah reset sejak halaman ini dimuat, salinan lokal dibuang dan halaman dimuat ulang. */
async function epochGate(): Promise<boolean> {
  const e = await serverEpoch();
  if (!e) return true;
  if (loadedEpoch === undefined) {
    if (window.localStorage.getItem(EPOCH_KEY) === e) {
      loadedEpoch = e;
      return true;
    }
  } else if (e === loadedEpoch) return true;
  await wipeLocalOperational(e);
  window.alert("Data operasional sudah di-reset oleh Owner. Halaman dimuat ulang.");
  window.location.reload();
  return false;
}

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
    // Owner sudah reset sejak perangkat ini terakhir sinkron: buang salinan lama sebelum apa pun diunggah
    const epoch = await serverEpoch();
    loadedEpoch = epoch;
    if (epoch && window.localStorage.getItem(EPOCH_KEY) !== epoch) {
      await wipeLocalOperational(epoch);
      local = (await localStorageAdapter.load()) as AppData | null;
    }
    const { data, error } = await supabase!.from("heists").select("data");
    if (error) {
      window.alert("Gagal memuat data bersama. Perubahan hanya disimpan di perangkat ini.");
      return local;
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
      if (!(await epochGate())) return;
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
