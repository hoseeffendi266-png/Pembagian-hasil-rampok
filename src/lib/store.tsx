"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { calculate, type Calculation } from "./calc";
import { DEFAULT_SETTINGS, MAX_MONEY, MAX_PARTICIPANTS, MAX_QTY, createHeist, createInitialData, uid } from "./defaults";
import { sanitizeAppData } from "./schema";
import { storage } from "./storage";
import type { AppData, Heist, Result, Settings, Tool } from "./types";

const ok: Result = { ok: true };
const fail = (error: string): Result => ({ ok: false, error });

function comparable(h: Heist) {
  const { updatedAt: _u, ...rest } = h;
  void _u;
  return JSON.stringify(rest);
}

export interface PurchaseInput {
  participantId: string;
  toolName: string;
  quantity: number;
  unitPrice: number;
}

interface Store {
  ready: boolean;
  data: AppData;
  draft: Heist;
  calc: Calculation;
  /** draft sudah pernah disimpan ke riwayat */
  isSaved: boolean;
  /** ada perubahan yang belum disimpan */
  dirty: boolean;
  /** draft berisi data (bukan rampokan kosong) */
  hasContent: boolean;

  setTitle(title: string): void;
  setGross(gross: number): void;
  addParticipant(name: string): Result;
  renameParticipant(id: string, name: string): Result;
  removeParticipant(id: string): void;
  addPurchase(input: PurchaseInput): Result;
  updatePurchase(id: string, input: PurchaseInput): Result;
  removePurchase(id: string): void;

  saveDraft(): string;
  newHeist(keepParticipants: boolean): void;
  loadFromHistory(id: string): void;
  deleteHistory(id: string): void;
  clearHistory(): void;

  saveSettings(settings: Settings): Result;
  resetTools(): void;
  exportData(): AppData;
  importData(raw: unknown): Result;
  resetAll(): void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore harus dipakai di dalam <StoreProvider>");
  return s;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => createInitialData());
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    let cancelled = false;
    storage.load().then((raw) => {
      if (cancelled) return;
      const clean = raw ? sanitizeAppData(raw) : null;
      if (clean) setData(clean);
      loaded.current = true;
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loaded.current) void storage.save(data);
  }, [data]);

  const touch = (h: Heist): Heist => ({ ...h, updatedAt: new Date().toISOString() });
  const mutateDraft = useCallback((fn: (d: Heist) => Heist) => {
    setData((prev) => ({ ...prev, draft: touch(fn(prev.draft)) }));
  }, []);

  const draft = data.draft;
  const calc = useMemo(() => calculate(draft), [draft]);
  const saved = data.history.find((h) => h.id === draft.id);
  const isSaved = !!saved;
  const dirty = !saved || comparable(saved) !== comparable(draft);
  const hasContent = draft.gross > 0 || draft.participants.length > 0 || draft.purchases.length > 0 || draft.title.trim() !== "";

  const store: Store = {
    ready,
    data,
    draft,
    calc,
    isSaved,
    dirty,
    hasContent,

    setTitle: (title) => mutateDraft((d) => ({ ...d, title: title.slice(0, 80) })),
    setGross: (gross) => mutateDraft((d) => ({ ...d, gross: Math.min(MAX_MONEY, Math.max(0, Math.round(gross) || 0)) })),

    addParticipant(name) {
      const n = name.trim().replace(/\s+/g, " ");
      if (!n) return fail("Nama peserta tidak boleh kosong.");
      if (n.length > 40) return fail("Nama peserta maksimal 40 karakter.");
      if (draft.participants.length >= MAX_PARTICIPANTS) return fail(`Maksimal ${MAX_PARTICIPANTS} peserta per rampokan.`);
      if (draft.participants.some((p) => p.name.toLowerCase() === n.toLowerCase())) return fail(`"${n}" sudah ada di daftar peserta.`);
      mutateDraft((d) => ({ ...d, participants: [...d.participants, { id: uid(), name: n }] }));
      return ok;
    },
    renameParticipant(id, name) {
      const n = name.trim().replace(/\s+/g, " ");
      if (!n) return fail("Nama peserta tidak boleh kosong.");
      if (n.length > 40) return fail("Nama peserta maksimal 40 karakter.");
      if (draft.participants.some((p) => p.id !== id && p.name.toLowerCase() === n.toLowerCase())) return fail(`"${n}" sudah ada di daftar peserta.`);
      mutateDraft((d) => ({ ...d, participants: d.participants.map((p) => (p.id === id ? { ...p, name: n } : p)) }));
      return ok;
    },
    removeParticipant(id) {
      mutateDraft((d) => ({
        ...d,
        participants: d.participants.filter((p) => p.id !== id),
        // penggantian alat hanya untuk peserta yang tercatat
        purchases: d.purchases.filter((p) => p.participantId !== id),
      }));
    },

    addPurchase(input) {
      const err = validatePurchase(input, draft);
      if (err) return fail(err);
      mutateDraft((d) => ({ ...d, purchases: [...d.purchases, { id: uid(), ...normalize(input) }] }));
      return ok;
    },
    updatePurchase(id, input) {
      const err = validatePurchase(input, draft);
      if (err) return fail(err);
      mutateDraft((d) => ({ ...d, purchases: d.purchases.map((p) => (p.id === id ? { id, ...normalize(input) } : p)) }));
      return ok;
    },
    removePurchase(id) {
      mutateDraft((d) => ({ ...d, purchases: d.purchases.filter((p) => p.id !== id) }));
    },

    saveDraft() {
      const now = new Date().toISOString();
      const title = draft.title.trim() || `Rampokan ${new Date().toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`;
      const toSave: Heist = { ...draft, title, updatedAt: now };
      setData((prev) => {
        const exists = prev.history.some((h) => h.id === toSave.id);
        return {
          ...prev,
          draft: toSave,
          history: exists ? prev.history.map((h) => (h.id === toSave.id ? toSave : h)) : [toSave, ...prev.history],
        };
      });
      return toSave.id;
    },
    newHeist(keepParticipants) {
      setData((prev) => ({
        ...prev,
        draft: createHeist(prev.settings, keepParticipants ? prev.draft.participants.map((p) => p.name) : []),
      }));
    },
    loadFromHistory(id) {
      setData((prev) => {
        const found = prev.history.find((h) => h.id === id);
        return found ? { ...prev, draft: JSON.parse(JSON.stringify(found)) as Heist } : prev;
      });
    },
    deleteHistory(id) {
      setData((prev) => {
        const history = prev.history.filter((h) => h.id !== id);
        // bila yang dihapus sedang dibuka sebagai draft, jadikan draft baru yang belum tersimpan
        const draft = prev.draft.id === id ? { ...prev.draft, id: uid() } : prev.draft;
        return { ...prev, history, draft };
      });
    },
    clearHistory() {
      setData((prev) => ({ ...prev, history: [], draft: prev.history.some((h) => h.id === prev.draft.id) ? { ...prev.draft, id: uid() } : prev.draft }));
    },

    saveSettings(settings) {
      const names = new Set<string>();
      for (const t of settings.tools) {
        const n = t.name.trim().toLowerCase();
        if (!n) return fail("Nama alat tidak boleh kosong.");
        if (names.has(n)) return fail(`Nama alat "${t.name}" dobel.`);
        names.add(n);
        if (!Number.isFinite(t.price) || t.price < 0) return fail(`Harga "${t.name}" tidak valid.`);
      }
      if (!(settings.washPercent >= 0 && settings.washPercent <= 99)) return fail("Potongan pencucian harus 0 sampai 99%.");
      setData((prev) => {
        // rampokan kosong ikut persentase baru; rampokan yang sudah berisi tetap memakai persentase saat dibuat
        const untouched = prev.draft.purchases.length === 0 && prev.draft.gross === 0 && !prev.history.some((h) => h.id === prev.draft.id);
        return {
          ...prev,
          settings,
          draft: untouched ? { ...prev.draft, washPercent: settings.washPercent } : prev.draft,
        };
      });
      return ok;
    },
    resetTools() {
      setData((prev) => ({ ...prev, settings: { ...prev.settings, tools: JSON.parse(JSON.stringify(DEFAULT_SETTINGS.tools)) as Tool[] } }));
    },
    exportData: () => data,
    importData(raw) {
      const clean = sanitizeAppData(raw);
      if (!clean) return fail("File bukan backup yang valid dari aplikasi ini.");
      setData(clean);
      return ok;
    },
    resetAll() {
      setData(createInitialData());
    },
  };

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

function normalize(i: PurchaseInput): PurchaseInput {
  return { participantId: i.participantId, toolName: i.toolName.trim(), quantity: Math.round(i.quantity), unitPrice: Math.round(i.unitPrice) };
}

function validatePurchase(i: PurchaseInput, draft: Heist): string | null {
  if (!draft.participants.some((p) => p.id === i.participantId)) return "Pilih peserta yang membeli alat.";
  if (!i.toolName.trim()) return "Pilih jenis alat.";
  if (!Number.isFinite(i.quantity) || i.quantity < 1 || i.quantity > MAX_QTY) return `Jumlah alat harus 1 sampai ${MAX_QTY}.`;
  if (!Number.isFinite(i.unitPrice) || i.unitPrice < 0 || i.unitPrice > MAX_MONEY) return "Harga satuan tidak valid.";
  return null;
}
