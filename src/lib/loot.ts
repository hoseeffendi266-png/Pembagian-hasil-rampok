export const ITEMS = [
  { id: "gold-bar", name: "Gold Bar" },
  { id: "painting", name: "Painting" },
  { id: "diamonds-box", name: "Diamonds Box" },
  { id: "dirty-money", name: "Dirty Money" },
  { id: "special-metal", name: "Special Metal" },
] as const;
export type ItemId = (typeof ITEMS)[number]["id"];
export type Qty = Partial<Record<ItemId, number>>;
export type PerPerson = Record<string, Qty>;
export interface Loot {
  counts: Qty;
  /** null = otomatis (rata) */
  manual: PerPerson | null;
  /** sisa yang diberikan ke peserta tertentu (mode otomatis) */
  extra: PerPerson;
  /** jumlah yang sudah diserahkan; centang berlaku hanya bila sama dengan jatah sekarang */
  given: PerPerson;
  /** daftar peserta saat pembagian manual/sisa terakhir diatur */
  roster: string[];
}
export const MAX_LOOT = 1_000_000;
export const emptyLoot = (): Loot => ({ counts: {}, manual: null, extra: {}, given: {}, roster: [] });
export const clampQty = (v: unknown) => Math.min(MAX_LOOT, Math.max(0, Math.floor(Number(v)) || 0));

/** Jaminan: jumlah seluruh jatah + sisa = jumlah loot. */
export function allocate(loot: Loot, ids: string[]) {
  const alloc: Record<string, Record<ItemId, number>> = Object.fromEntries(ids.map((id) => [id, {} as Record<ItemId, number>]));
  const rest = {} as Record<ItemId, number>;
  let short = false;
  for (const { id: item } of ITEMS) {
    let left = loot.counts[item] ?? 0;
    const base = loot.manual || !ids.length ? 0 : Math.floor(left / ids.length);
    left -= base * ids.length;
    for (const p of ids) {
      const want = (loot.manual ?? loot.extra)[p]?.[item] ?? 0;
      const got = Math.min(want, left);
      if (got < want) short = true;
      left -= got;
      alloc[p][item] = base + got;
    }
    rest[item] = left;
  }
  return { alloc, rest, short };
}

export function sanitizeLoot(raw: unknown): Loot {
  const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
  const qty = (v: unknown): Qty => Object.fromEntries(ITEMS.map((i) => [i.id, clampQty(obj(v)[i.id])]).filter(([, n]) => n));
  const per = (v: unknown): PerPerson => Object.fromEntries(Object.entries(obj(v)).map(([k, q]) => [k, qty(q)]));
  const r = obj(raw);
  return {
    counts: qty(r.counts),
    manual: r.manual ? per(r.manual) : null,
    extra: per(r.extra),
    given: per(r.given),
    roster: Array.isArray(r.roster) ? r.roster.filter((x): x is string => typeof x === "string") : [],
  };
}
