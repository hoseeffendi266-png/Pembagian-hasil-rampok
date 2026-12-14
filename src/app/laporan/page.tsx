"use client";

import { PageHeader } from "@/components/ui";
import { NEEDS_DB, loadInventory, useLoad, type Row } from "@/lib/db";
import { rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";

const sum = (rows: Row[], k: string) => rows.reduce((s, r) => s + Number(r[k]), 0);

export default function ReportsPage() {
  const { data: store } = useStore();
  const { data: d, loading, error } = useLoad(
    async () => {
      const q = (t: string) => supabase!.from(t).select();
      const [led, dep, buy, acc, req, inv] = await Promise.all([q("t_ledger"), q("t_deposits"), q("t_purchases"), q("personal_balance_accounts"), q("inventory_requests"), loadInventory()]);
      if (led.error || dep.error) throw new Error("Gagal memuat laporan.");
      return { led: led.data as Row[], dep: dep.data as Row[], buy: buy.data as Row[], acc: (acc.data ?? []) as Row[], req: (req.data ?? []) as Row[], inv };
    },
    { led: [] as Row[], dep: [] as Row[], buy: [] as Row[], acc: [] as Row[], req: [] as Row[], inv: [] as Awaited<ReturnType<typeof loadInventory>> },
  );
  if (!supabase) return <p>{NEEDS_DB}</p>;
  const washed = d.dep.filter((x) => x.status === "washed");
  const groups: [string, [string, string | number][]][] = [
    ["Heist", [["Heist tersimpan", store.history.length], ["Total uang kotor (semua heist)", rupiah(store.history.reduce((s, h) => s + h.gross, 0))], ["Total peserta (kehadiran)", store.history.reduce((s, h) => s + h.participants.length, 0)]]],
    ["Kas bersama", [["Saldo kas", rupiah(sum(d.led, "amount"))], ["Setoran sudah dicuci (kotor)", rupiah(sum(washed, "gross"))], ["Setoran belum dicuci", d.dep.filter((x) => x.status === "pending").length], ["Pembelian alat", rupiah(sum(d.buy.filter((x) => !x.void), "total"))]]],
    ["Inventory", [["Total stok", d.inv.reduce((s, i) => s + i.stock, 0)], ["Total barang masuk", d.inv.reduce((s, i) => s + i.total_in, 0)], ["Total barang keluar", d.inv.reduce((s, i) => s + i.total_out, 0)], ["Permintaan menunggu", d.req.filter((r) => r.status === "pending").length], ["Disetujui / ditolak", `${d.req.filter((r) => r.status === "approved").length} / ${d.req.filter((r) => r.status === "rejected").length}`]]],
    ["Saldo pribadi", [["Akun bersaldo", d.acc.filter((a) => Number(a.balance) > 0).length], ["Total seluruh saldo pribadi", rupiah(sum(d.acc, "balance"))]]],
  ];
  return (
    <>
      <PageHeader title="Reports" description="Ringkasan seluruh modul. Kas bersama dan saldo pribadi dihitung terpisah." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map(([title, rows]) => (
          <section key={title} className="card p-5">
            <h2 className="font-display text-lg font-semibold">{title}</h2>
            <dl className="mt-3 grid gap-2">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-line/60 pb-2 text-sm last:border-0"><dt className="text-muted">{k}</dt><dd className="num font-medium">{loading ? "…" : v}</dd></div>)}</dl>
          </section>
        ))}
      </div>
    </>
  );
}
