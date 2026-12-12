import { HARD_MAX_PARTICIPANTS } from "./heist-types";
import type { AppData, Heist, Settings } from "./types";

export const MAX_MONEY = 1_000_000_000_000;
export const MAX_QTY = 999;

export const DEFAULT_SETTINGS: Settings = {
  washPercent: 25,
  tools: [
    { id: "thermit", name: "Thermit", price: 7500 },
    { id: "hack-usb", name: "Hack USB", price: 7500 },
    { id: "lockpick", name: "Lockpick", price: 3000 },
    { id: "purple-key", name: "Purple Key", price: 100000 },
    { id: "fleeca-key", name: "Fleeca Key", price: 75000 },
  ],
};

export function uid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/** Rampokan baru selalu belum punya jenis heist dan semua peserta berstatus belum dibagikan. */
export function createHeist(settings: Settings, participantNames: string[] = []): Heist {
  const now = new Date().toISOString();
  return {
    id: uid(),
    title: "",
    type: null,
    maxParticipants: null,
    gross: 0,
    washPercent: settings.washPercent,
    participants: participantNames.slice(0, HARD_MAX_PARTICIPANTS).map((name) => ({ id: uid(), name, paidAt: null, paidAmount: null })),
    purchases: [],
    result: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function createInitialData(): AppData {
  const settings: Settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  return { version: 1, settings, draft: createHeist(settings), history: [] };
}
