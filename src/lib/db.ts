import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export interface InvItem {
  name: string;
  price: number;
  stock: number;
  total_in: number;
  total_out: number;
}

export type Row = Record<string, any>;

export function toolImage(name: string): string {
  return `/images/tools/${name.toLowerCase().trim().replace(/\s+/g, "-")}.svg`;
}

/** Stok bersama + harga (harga tetap dari katalog kas, satu sumber). */
export async function loadInventory(): Promise<InvItem[]> {
  const [i, t] = await Promise.all([supabase!.from("inventory_items").select(), supabase!.from("t_items").select()]);
  if (i.error) throw new Error(i.error.message);
  const price = new Map<string, number>((t.data ?? []).map((r: Row) => [r.name as string, Number(r.price)]));
  return (i.data as Row[])
    .map((r) => ({ name: r.name as string, price: price.get(r.name) ?? 0, stock: Number(r.stock), total_in: Number(r.total_in), total_out: Number(r.total_out) }))
    .sort((a, b) => a.price - b.price);
}

/** Muat data dari Supabase; `reload()` untuk memuat ulang setelah aksi. Aman bila Supabase tidak diatur. */
export function useLoad<T>(fn: () => Promise<T>, initial: T): { data: T; loading: boolean; error: string; reload: () => Promise<void> } {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(!!supabase);
  const [error, setError] = useState("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(async () => {
    if (!supabase) return;
    try {
      setData(await fn());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void run();
  }, [run]);
  return { data, loading, error, reload: run };
}

export const NEEDS_DB = "Halaman ini memerlukan Supabase. Ikuti supabase/SETUP.md.";
