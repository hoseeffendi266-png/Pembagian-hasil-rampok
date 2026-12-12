import { DEFAULT_SETTINGS, MAX_MONEY, MAX_PARTICIPANTS, MAX_QTY, createHeist, uid } from "./defaults";
import type { AppData, Heist, Settings } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};
const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
};
const iso = (v: unknown) => {
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

export function sanitizeSettings(raw: unknown): Settings {
  if (!isObj(raw)) return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  const tools = Array.isArray(raw.tools)
    ? raw.tools
        .filter(isObj)
        .map((t) => ({ id: str(t.id, 60) || uid(), name: str(t.name, 40), price: int(t.price, 0, MAX_MONEY, 0) }))
        .filter((t) => t.name)
        .slice(0, 60)
    : DEFAULT_SETTINGS.tools;
  return {
    tools,
    washPercent: num(raw.washPercent, 0, 99, DEFAULT_SETTINGS.washPercent),
  };
}

export function sanitizeHeist(raw: unknown): Heist | null {
  if (!isObj(raw)) return null;
  const seen = new Set<string>();
  const participants = (Array.isArray(raw.participants) ? raw.participants : [])
    .filter(isObj)
    .map((p) => ({ id: str(p.id, 60) || uid(), name: str(p.name, 40) }))
    .filter((p) => p.name && !seen.has(p.id) && seen.add(p.id))
    .slice(0, MAX_PARTICIPANTS);
  const ids = new Set(participants.map((p) => p.id));
  const purchases = (Array.isArray(raw.purchases) ? raw.purchases : [])
    .filter(isObj)
    .map((p) => ({
      id: str(p.id, 60) || uid(),
      participantId: str(p.participantId, 60),
      toolName: str(p.toolName, 40),
      quantity: int(p.quantity, 1, MAX_QTY, 1),
      unitPrice: int(p.unitPrice, 0, MAX_MONEY, 0),
    }))
    .filter((p) => p.toolName && ids.has(p.participantId));
  const createdAt = iso(raw.createdAt);
  return {
    id: str(raw.id, 60) || uid(),
    title: str(raw.title, 80),
    gross: int(raw.gross, 0, MAX_MONEY, 0),
    washPercent: num(raw.washPercent, 0, 99, DEFAULT_SETTINGS.washPercent),
    participants,
    purchases,
    createdAt,
    updatedAt: raw.updatedAt ? iso(raw.updatedAt) : createdAt,
  };
}

/** Validasi + bersihkan data dari localStorage atau file backup. Mengembalikan null bila bukan data aplikasi. */
export function sanitizeAppData(raw: unknown): AppData | null {
  if (!isObj(raw) || raw.version !== 1 || !isObj(raw.settings) || !Array.isArray(raw.history)) return null;
  const settings = sanitizeSettings(raw.settings);
  const draft = sanitizeHeist(raw.draft) ?? createHeist(settings);
  const seen = new Set<string>();
  const history: Heist[] = [];
  for (const h of raw.history) {
    const s = sanitizeHeist(h);
    if (s && !seen.has(s.id)) {
      seen.add(s.id);
      history.push(s);
    }
  }
  return { version: 1, settings, draft, history };
}
