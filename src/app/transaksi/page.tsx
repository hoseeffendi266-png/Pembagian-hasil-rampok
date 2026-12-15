"use client";

import { Receipt } from "lucide-react";
import { useState } from "react";
import { EmptyState, PageHeader } from "@/components/ui";
import { HISTORY_FILTERS, LEDGER_KIND_LABEL } from "@/lib/balance";
import { NEEDS_DB, useLoad, type Row } from "@/lib/db";
import { formatDateTime, rupiah } from "@/lib/format";
import { supabase } from "@/lib/supabase";

/** Seluruh transaksi saldo pribadi semua member + audit log. Kas bersama (Treasury) punya riwayat sendiri di halaman Treasury. */
export default function TransactionHistoryPage() {
  const { data, loading, error } = useLoad(
    async () => {
      const [led, dir, aud] = await Promise.all([
        supabase!.from("personal_balance_ledger").select().order("at", { ascending: false }).order("id", { ascending: false }).limit(1000),
        supabase!.rpc("member_directory"),
        supabase!.from("personal_balance_audit_logs").select().order("at", { ascending: false }).limit(300),
      ]);
      if (led.error) throw new Error("Gagal memuat transaksi.");
      return { led: led.data as Row[], names: new Map(((dir.data ?? []) as Row[]).map((m) => [m.id as string, m.name as string])), audit: (aud.data ?? []) as Row[] };
    },
    { led: [] as Row[], names: new Map<string, string>(), audit: [] as Row[] },
  );
  const [tab, setTab] = useState<"saldo" | "audit">("saldo");
  const [member, setMember] = useState("");
  const [kind, setKind] = useState("");
  if (!supabase) return <p>{NEEDS_DB}</p>;

  const rows = data.led.filter((r) => (!member || r.user_id === member) && (!kind || LEDGER_KIND_LABEL[r.kind] === kind));
  const members = [...data.names.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const audit = data.audit.filter((a) => !member || a.user_id === member);

  return (
    <>
      <PageHeader title="Transaction History" description="Seluruh transaksi Personal Balance. Riwayat keuangan tidak pernah dihapus atau diubah; koreksi dicatat sebagai transaksi baru beserta alasannya. Riwayat kas bersama ada di halaman Treasury." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-2" role="tablist">
          {([["saldo", "Transaksi saldo"], ["audit", "Audit log"]] as const).map(([v, l]) => (
            <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={`rounded-full border px-3 py-1 text-xs ${tab === v ? "border-accent bg-accent/12 text-accent" : "border-line text-muted hover:text-fg"}`}>{l}</button>
          ))}
        </div>
        <select aria-label="Filter member" className="field w-auto py-1.5 text-xs" value={member} onChange={(e) => setMember(e.target.value)}>
          <option value="">Semua member</option>
          {members.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        {tab === "saldo" && (
          <select aria-label="Filter jenis" className="field w-auto py-1.5 text-xs" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">Semua jenis</option>
            {HISTORY_FILTERS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        )}
      </div>
      {loading ? <p className="text-sm text-muted">Memuat…</p> : tab === "saldo" ? (
        rows.length === 0 ? <EmptyState icon={Receipt} title="Tidak ada transaksi" text="Belum ada transaksi saldo yang cocok dengan filter." /> : (
          <div className="card scroll-x">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="text-left text-muted"><tr>{["Tanggal", "Member", "Jenis", "Heist", "Alasan", "Masuk", "Keluar", "Dicatat oleh"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id} className="border-t border-line">
                    <td className="p-3">{formatDateTime(l.at)}</td><td className="p-3 font-medium">{data.names.get(l.user_id) ?? "-"}</td>
                    <td className="p-3">{LEDGER_KIND_LABEL[l.kind] ?? l.kind}</td><td className="p-3 text-muted">{l.heist_title ?? "-"}</td>
                    <td className="max-w-64 truncate p-3 text-muted" title={l.note}>{l.note ?? ""}</td>
                    <td className="num p-3 font-medium text-accent">{Number(l.amount) > 0 ? `+${rupiah(Number(l.amount))}` : ""}</td>
                    <td className="num p-3 font-medium text-danger">{Number(l.amount) < 0 ? `-${rupiah(-Number(l.amount))}` : ""}</td>
                    <td className="p-3 text-muted">{l.actor_name ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : audit.length === 0 ? <EmptyState icon={Receipt} title="Belum ada audit log" text="Setiap approve, reject, pembayaran, withdrawal manual, dan koreksi tercatat di sini." /> : (
        <div className="card scroll-x">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="text-left text-muted"><tr>{["Waktu", "Pelaku", "Aksi", "Member", "Nominal", "Alasan"].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.id} className="border-t border-line">
                  <td className="p-3">{formatDateTime(a.at)}</td><td className="p-3">{a.actor_name ?? "-"}</td><td className="p-3 font-medium">{a.action}</td>
                  <td className="p-3">{data.names.get(a.user_id) ?? "-"}</td><td className="num p-3">{a.amount == null ? "" : rupiah(Number(a.amount))}</td>
                  <td className="max-w-64 truncate p-3 text-muted" title={a.reason}>{a.reason ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
