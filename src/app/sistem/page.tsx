"use client";

import { Download, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useFeedback } from "@/components/feedback";
import { Callout, PageHeader } from "@/components/ui";
import { NEEDS_DB, useLoad, type Row } from "@/lib/db";
import { download } from "@/lib/export";
import { fileStamp } from "@/lib/format";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";

const LABEL: Record<string, string> = {
  heists: "Riwayat heist, hasil, pembagian uang & item, checklist pembayaran & penyerahan",
  heist_participants: "Peserta heist yang terhubung ke akun",
  personal_balance_accounts: "Saldo pribadi seluruh member (kembali Rp0)",
  personal_balance_ledger: "Alokasi saldo dan koreksi saldo lama",
  t_ledger: "Buku kas Treasury (saldo kembali Rp0)",
  t_deposits: "Setoran dirty money dan pencucian lama",
  t_purchases: "Riwayat pembelian perlengkapan",
  inventory_stock_ledger: "Riwayat barang masuk dan keluar",
  inventory_requests: "Permintaan pengambilan barang dan riwayat approval",
  notifications: "Notifikasi member",
  inventory_items: "Stok perlengkapan (katalog tetap ada, stok dan total jadi 0)",
  profiles: "Akun, nama, dan role pengguna",
  invites: "Kode undangan",
  role_permissions: "Pengaturan permission",
  t_items: "Katalog perlengkapan dan harganya",
  t_config: "Biaya pencucian uang",
  app_state: "Penanda reset",
  reset_registry: "Daftar tabel reset",
  audit_log: "Jejak audit (dipertahankan, reset ini ikut dicatat)",
};

interface Preview {
  tables: { table: string; action: "delete" | "zero" | "keep"; note: string | null; exists: boolean; rows: number | null }[];
  unclassified: string[];
  accounts: { total: number; by_role: Record<string, number> };
  epoch: number;
}
interface Report {
  ok: boolean;
  epoch: number;
  accounts: number;
  report: { table: string; sebelum?: number; sesudah?: number; status: string }[];
}

export default function SystemPage() {
  const { confirm, toast } = useFeedback();
  const { data: pv, loading, error, reload } = useLoad<Preview | null>(async () => {
    const r = await supabase!.rpc("reset_preview");
    if (r.error) throw new Error(r.error.message);
    return r.data as Preview;
  }, null);
  const [backedUp, setBackedUp] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState("");
  const [done, setDone] = useState<{ result: Report; verified: boolean } | null>(null);

  if (!supabase) return <p>{NEEDS_DB}</p>;
  const toReset = pv?.tables.filter((t) => t.action !== "keep") ?? [];
  const keep = pv?.tables.filter((t) => t.action === "keep") ?? [];
  const blocked = !!pv && pv.unclassified.length > 0;
  const rowsTotal = toReset.reduce((s, t) => s + (t.rows ?? 0), 0);
  const ready = backedUp && typed === "RESET DATA" && !blocked && !busy;

  const backup = async () => {
    const { data, error: e } = await supabase!.rpc("reset_export");
    if (e) return toast(e.message, "error");
    download(`backup-sebelum-reset-${fileStamp()}.json`, JSON.stringify(data, null, 2), "application/json");
    setBackedUp(true);
    toast("Backup diunduh. Simpan file ini di tempat aman.");
  };

  const run = async () => {
    const yes = await confirm({
      title: "Konfirmasi terakhir",
      message: `${rowsTotal} baris/nilai data operasional akan dihapus permanen dan tidak bisa dikembalikan (kecuali dari file backup). Seluruh akun dan role tetap ada. Lanjutkan reset?`,
      confirmLabel: "Ya, reset sekarang",
      danger: true,
    });
    if (!yes) return;
    setBusy(true);
    setFail("");
    const { data, error: e } = await supabase!.rpc("reset_operational_data", { p_confirm: typed });
    if (e) {
      // transaksi dibatalkan database: tidak ada data yang berubah. Catat kegagalannya.
      setFail(e.message);
      await supabase!.rpc("reset_log_failure", { p_error: e.message });
      setBusy(false);
      return toast("Reset dibatalkan. Tidak ada data yang berubah.", "error");
    }
    // verifikasi ulang langsung dari database, bukan hanya dari jawaban fungsi
    const after = await supabase!.rpc("reset_preview");
    const p2 = after.data as Preview | null;
    const verified = !!p2 && !after.error && p2.tables.filter((t) => t.action !== "keep" && t.exists).every((t) => (t.rows ?? 0) === 0);
    setDone({ result: data as Report, verified });
    setBusy(false);
    setTyped("");
    await reload();
  };

  return (
    <>
      <PageHeader title="System Management" description="Khusus Owner. Mengosongkan seluruh data operasional untuk mulai dari awal. Akun, role, katalog, dan pengaturan tidak disentuh." />

      {error && <div className="mb-4"><Callout tone="error">{error}. Pastikan supabase/reset.sql sudah dijalankan.</Callout></div>}
      {blocked && (
        <div className="mb-4">
          <Callout tone="error">Reset dikunci: tabel <b>{pv!.unclassified.join(", ")}</b> belum diklasifikasikan di <code>reset_registry</code>. Daftarkan sebagai delete, zero, atau keep (lihat supabase/SETUP.md), lalu muat ulang halaman ini.</Callout>
        </div>
      )}

      {done && (
        <section className="card mb-6 border-emerald/40 p-6" role="status">
          {done.verified ? (
            <>
              <p className="flex items-center gap-2 font-display text-xl font-semibold text-emerald"><ShieldCheck className="size-5" /> Data operasional berhasil direset. Seluruh akun dan role pengguna tetap aman.</p>
              <p className="mt-1 text-sm text-muted">Sudah diverifikasi ulang dari database: semua tabel operasional kosong, {done.result.accounts} akun dipertahankan.</p>
            </>
          ) : (
            <Callout tone="error">Reset selesai, tetapi verifikasi ulang menemukan data yang masih tersisa. Periksa daftar di bawah dan jalankan lagi bila perlu.</Callout>
          )}
          <div className="scroll-x mt-4">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="text-left text-muted"><tr>{["Tabel", "Sebelum", "Sesudah", "Status"].map((h) => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{done.result.report.map((r) => (
                <tr key={r.table} className="border-t border-line"><td className="p-2">{r.table}</td><td className="num p-2">{r.sebelum ?? "-"}</td><td className="num p-2">{r.sesudah ?? "-"}</td><td className="p-2 text-emerald">{r.status}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <button className="btn btn-primary mt-4" onClick={() => window.location.reload()}><RefreshCw className="size-4" /> Muat ulang aplikasi</button>
        </section>
      )}
      {fail && <div className="mb-4"><Callout tone="error">Reset gagal dan dibatalkan sepenuhnya (tidak ada data yang berubah): {fail}</Callout></div>}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-display text-lg font-semibold text-danger">Akan direset</h2>
          <ul className="mt-3 grid gap-2 text-sm">
            {loading ? <li className="text-muted">Memuat…</li> : toReset.map((t) => (
              <li key={t.table} className="flex items-start justify-between gap-3 border-b border-line/60 pb-2 last:border-0">
                <span>{LABEL[t.table] ?? t.note ?? t.table}{!t.exists && <span className="ml-1 text-xs text-muted">(tabel belum ada)</span>}</span>
                <span className="num shrink-0 font-medium">{t.rows ?? "-"}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card p-5">
          <h2 className="font-display text-lg font-semibold text-emerald">Dipertahankan</h2>
          <p className="mt-2 rounded-xl bg-panel2 px-3 py-2 text-sm">
            <b className="num">{pv?.accounts.total ?? "…"}</b> akun tetap bisa login dengan kode yang sama.{" "}
            <span className="text-muted">{pv && Object.entries(pv.accounts.by_role).map(([r, n]) => `${ROLE_LABEL[r as Role] ?? r}: ${n}`).join(" · ")}</span>
          </p>
          <ul className="mt-3 grid gap-2 text-sm">
            {keep.map((t) => <li key={t.table} className="flex justify-between gap-3 border-b border-line/60 pb-2 last:border-0"><span>{LABEL[t.table] ?? t.note ?? t.table}</span><span className="num text-muted">{t.rows ?? "-"}</span></li>)}
          </ul>
          <p className="mt-3 text-xs text-muted">Daftar item loot dan gambarnya, jenis heist, serta katalog task adalah bagian aplikasi/katalog dan tidak disentuh.</p>
        </section>
      </div>

      <section className="card mt-4 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold"><TriangleAlert className="size-5 text-danger" /> Reset data operasional</h2>
        <ol className="mt-4 grid gap-5">
          <li>
            <p className="font-medium">1. Unduh backup</p>
            <p className="text-sm text-muted">Berisi seluruh data yang akan dihapus (JSON). Tombol reset terkunci sampai backup diunduh.</p>
            <button className="btn btn-ghost mt-2" onClick={backup}><Download className="size-4" /> {backedUp ? "Unduh ulang backup" : "Unduh backup JSON"}</button>
            {backedUp && <span className="ml-3 text-sm text-emerald">Backup sudah diunduh</span>}
          </li>
          <li>
            <label htmlFor="cf" className="font-medium">2. Ketik <code className="rounded bg-panel2 px-1.5 py-0.5">RESET DATA</code> untuk melanjutkan</label>
            <input id="cf" className="field mt-2 max-w-xs" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="RESET DATA" />
          </li>
          <li>
            <p className="mb-2 font-medium">3. Jalankan</p>
            <button className="btn btn-danger" disabled={!ready} onClick={run}>{busy ? "Mereset…" : "RESET ALL OPERATIONAL DATA"}</button>
            <p className="mt-2 text-xs text-muted">Reset berjalan dalam satu transaksi database. Bila ada kegagalan, semuanya dibatalkan. Tidak pernah berjalan otomatis saat deploy atau saat aplikasi dibuka.</p>
          </li>
        </ol>
      </section>
    </>
  );
}
