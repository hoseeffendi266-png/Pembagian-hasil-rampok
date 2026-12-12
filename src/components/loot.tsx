"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { ITEMS, MAX_LOOT, allocate, clampQty, emptyLoot, type ItemId, type Loot } from "@/lib/loot";
import { useStore } from "@/lib/store";
import type { Heist } from "@/lib/types";
import { useFeedback } from "./feedback";

const Img = ({ id, name }: { id: ItemId; name: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/images/heist-items/${id}.png`} alt={name} className="mx-auto h-24 w-full rounded-lg bg-canvas object-contain" />
);
const total = (q: Loot["counts"]) => ITEMS.reduce((s, i) => s + (q[i.id] ?? 0), 0);
const grid = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5";

export function LootInput() {
  const { draft, updateLoot } = useStore();
  const loot = draft.loot ?? emptyLoot();
  const set = (id: ItemId, v: number) => updateLoot(draft.id, (l) => ({ ...l, counts: { ...l.counts, [id]: clampQty(v) } }));
  return (
    <section className="card mt-5 p-5">
      <h2 className="font-display text-lg font-semibold">Loot Hasil Rampokan</h2>
      <p className="mb-4 text-sm text-muted">Total {total(loot.counts)} item. Dibagikan terpisah dari uang.</p>
      <div className={grid}>
        {ITEMS.map(({ id, name }) => {
          const n = loot.counts[id] ?? 0;
          return (
            <div key={id} className="min-w-0 rounded-xl bg-panel2 p-3 text-center">
              <Img id={id} name={name} />
              <p className="my-2 text-sm font-medium">{name}</p>
              <div className="flex items-center gap-1">
                <button className="btn-icon shrink-0" aria-label={`Kurangi ${name}`} disabled={!n} onClick={() => set(id, n - 1)}><Minus className="size-4" /></button>
                <input className="field num min-w-0 !px-1 text-center" inputMode="numeric" aria-label={`Jumlah ${name}`} value={n} onFocus={(e) => e.target.select()} onChange={(e) => set(id, Number(e.target.value.replace(/\D/g, "")))} />
                <button className="btn-icon shrink-0" aria-label={`Tambah ${name}`} disabled={n >= MAX_LOOT} onClick={() => set(id, n + 1)}><Plus className="size-4" /></button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function LootPanel({ heist }: { heist: Heist }) {
  const { updateLoot } = useStore();
  const { confirm } = useFeedback();
  const [to, setTo] = useState("");
  const loot = heist.loot ?? emptyLoot();
  if (!total(loot.counts)) return null;
  const people = heist.participants;
  const ids = people.map((p) => p.id);
  const { alloc, rest, short } = allocate(loot, ids);
  const update = (fn: (l: Loot) => Loot) => updateLoot(heist.id, fn);
  const roster = [...ids].sort().join();
  const custom = !!loot.manual || Object.values(loot.extra).some((q) => total(q) > 0);
  const isGiven = (p: string, i: ItemId) => alloc[p][i] > 0 && loot.given[p]?.[i] === alloc[p][i];
  const mine = people.filter((p) => total(alloc[p.id]) > 0);
  const done = mine.filter((p) => ITEMS.every((i) => !alloc[p.id][i.id] || isGiven(p.id, i.id))).length;
  const handed = people.reduce((s, p) => s + ITEMS.reduce((t, i) => t + (isGiven(p.id, i.id) ? alloc[p.id][i.id] : 0), 0), 0);
  const give = (p: string, items: ItemId[], on: boolean) =>
    update((l) => ({ ...l, given: { ...l.given, [p]: { ...l.given[p], ...Object.fromEntries(items.map((i) => [i, on ? alloc[p][i] : 0])) } } }));
  const reset = async () => {
    if (await confirm({ title: "Kembali ke pembagian otomatis?", message: "Pembagian manual dan penerima sisa akan dihapus.", confirmLabel: "Ya, otomatis", danger: true }))
      update((l) => ({ ...l, manual: null, extra: {}, roster: [] }));
  };
  const target = ids.includes(to) ? to : "";

  return (
    <section className="my-8">
      <h2 className="mb-3 font-display text-xl font-semibold">Loot hasil rampokan</h2>
      <div className={grid}>
        {ITEMS.map((i) => (
          <div key={i.id} className="card p-3 text-center">
            <Img {...i} />
            <p className="mt-2 text-sm text-muted">{i.name}</p>
            <p className="num text-2xl font-bold">{loot.counts[i.id] ?? 0}</p>
          </div>
        ))}
      </div>
      <p className="num my-4 text-sm">
        Terima semua item: <b>{done}</b> peserta. Belum: <b>{mine.length - done}</b>. Item diserahkan: <b>{handed}</b>. Belum diserahkan (termasuk sisa): <b>{total(loot.counts) - handed}</b>.
      </p>
      {custom && (loot.roster.join() !== roster || short) && (
        <p role="alert" className="mb-3 rounded-xl border border-warn/30 bg-warn/10 p-3 text-sm text-warn">
          Peserta atau jumlah loot berubah dan memengaruhi pembagian manual. Periksa jatah dan sisa item, atau kembali ke otomatis.
        </p>
      )}
      {!people.length ? (
        <p className="text-sm text-muted">Tambahkan peserta untuk membagikan item. Semua loot masih tersimpan sebagai sisa.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {!loot.manual && (
              <button className="btn btn-ghost" onClick={() => update((l) => ({ ...l, manual: structuredClone(alloc), extra: {}, roster: [...ids].sort() }))}>Atur manual</button>
            )}
            {custom && <button className="btn btn-ghost" onClick={reset}>Kembali ke otomatis</button>}
          </div>
          <p className="mb-2 text-sm text-muted">Centang kotak bila item sudah diserahkan. Checklist ini terpisah dari pembayaran uang.</p>
          <div className="card scroll-x">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted">
                  <th className="sticky left-0 bg-panel p-3 text-left">Peserta</th>
                  {ITEMS.map((i) => <th key={i.id} className="whitespace-nowrap p-3">{i.name}</th>)}
                  <th className="p-3">Penyerahan</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => {
                  const items = ITEMS.map((i) => i.id).filter((i) => alloc[p.id][i] > 0);
                  const all = items.length > 0 && items.every((i) => isGiven(p.id, i));
                  return (
                    <tr key={p.id} className="border-t border-line">
                      <th className="sticky left-0 bg-panel p-3 text-left font-medium">{p.name}</th>
                      {ITEMS.map((i) => (
                        <td key={i.id} className="p-2">
                          <div className="flex items-center justify-center gap-2">
                            {loot.manual ? (
                              <input type="number" min={0} className="field num !w-20" aria-label={`${p.name}: jatah ${i.name}`} value={alloc[p.id][i.id]}
                                onChange={(e) => {
                                  const n = Math.min(clampQty(e.target.value), alloc[p.id][i.id] + rest[i.id]);
                                  update((l) => ({ ...l, manual: { ...structuredClone(alloc), [p.id]: { ...alloc[p.id], [i.id]: n } }, roster: [...ids].sort() }));
                                }} />
                            ) : <span className="num">{alloc[p.id][i.id]}</span>}
                            <input type="checkbox" className="size-5 accent-accent" aria-label={`${p.name}: ${i.name} diserahkan`} disabled={!alloc[p.id][i.id]} checked={isGiven(p.id, i.id)} onChange={(e) => give(p.id, [i.id], e.target.checked)} />
                          </div>
                        </td>
                      ))}
                      <td className="p-2 text-center">
                        <button className="btn btn-ghost whitespace-nowrap" disabled={!items.length} onClick={() => give(p.id, items, !all)}>{all ? "Batalkan semua" : "Serahkan semua"}</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="card mt-4 p-4">
            <h3 className="font-semibold">Sisa item</h3>
            {!total(rest) ? <p className="text-sm text-muted">Tidak ada sisa.</p> : (
              <>
                <p className="mb-2 text-sm text-muted">{loot.manual ? "Ubah angka di tabel untuk membagikan sisa." : "Pilih penerima, atau biarkan tersimpan sebagai sisa."}</p>
                {!loot.manual && (
                  <select className="field mb-2 sm:!w-64" aria-label="Penerima sisa item" value={target} onChange={(e) => setTo(e.target.value)}>
                    <option value="">Pilih penerima</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {ITEMS.filter((i) => rest[i.id]).map((i) =>
                    loot.manual ? <span key={i.id} className="text-sm">{i.name}: {rest[i.id]}</span> : (
                      <button key={i.id} className="btn btn-ghost" disabled={!target}
                        onClick={() => update((l) => ({ ...l, extra: { ...l.extra, [target]: { ...l.extra[target], [i.id]: (l.extra[target]?.[i.id] ?? 0) + 1 } }, roster: [...ids].sort() }))}>
                        Beri 1 {i.name} (sisa {rest[i.id]})
                      </button>
                    ))}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
