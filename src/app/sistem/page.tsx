"use client";

import { CheckCircle2, Download, ShieldAlert, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { useFeedback } from "@/components/feedback";
import { Badge, Callout, PageHeader } from "@/components/ui";
import { NEEDS_DB, useLoad } from "@/lib/db";
import { fileStamp, formatDateTime, rupiah } from "@/lib/format";
import {
  RESET_PHRASE,
  backupFileName,
  backupRowCount,
  canReset,
  groupByArea,
  isBackupFresh,
  isResetPhrase,
  isValidBackup,
  rowsToDelete,
  toDelete,
  toKeep,
  type OpsPreview,
  type OpsResetResult,
} from "@/lib/ops-reset";
import { wipeLocalOperational } from "@/lib/storage";
import { supabase } from "@/lib/supabase";

const VAULT_LABEL: Record<string, string> = { "gold-bar": "Gold Bar", painting: "Painting", "diamonds-box": "Diamonds Box", "dirty-money": "Dirty Money", "special-metal": "Special Metal" };

function SystemManagement() {
  const { confirm, toast } = useFeedback();
  const { data: pv, loading, error, reload } = useLoad<OpsPreview | null>(async () => {
    const r = await supabase!.rpc("ops_preview");
    if (r.error) throw new Error(r.error.message);
    return r.data as OpsPreview;
  }, null);
  const [backup, setBackup] = useState<{ at: number; rows: number; file: string } | null>(null);
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState<"backup" | "reset" | null>(null);
  const [result, setResult] = useState<OpsResetResult | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const tables = pv?.tables ?? [];
  const unclassified = pv?.unclassified ?? [];
  const fresh = isBackupFresh(backup?.at ?? null, now);
  const ready = canReset({ backupAtMs: backup?.at ?? null, nowMs: now, phrase, busy: busy !== null, unclassified, loaded: !!pv });

  const makeBackup = async () => {
    setBusy("backup");
    const { data, error: e } = await supabase!.rpc("ops_export");
    setBusy(null);
    if (e) return toast(e.message, "error");
    if (!isValidBackup(data)) return toast("Backup tidak valid, reset tidak diizinkan. Coba lagi.", "error");
    const file = backupFileName(fileStamp());
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBackup({ at: Date.now(), rows: backupRowCount(data), file });
    toast(`Backup diunduh: ${file}`);
  };

  const doReset = async () => {
    if (!ready) return;
    const ok = await confirm({
      title: "Reset SEMUA data operasional?",
      message: `Ini menghapus ${rowsToDelete(tables)} baris data operasional (heist, saldo pribadi, kas, inventory, vault, task, notifikasi). Akun, role, katalog, dan harga tidak berubah. Salinan data disimpan otomatis di database, tetapi tindakan ini tidak punya tombol batal di aplikasi.`,
      confirmLabel: "Ya, reset sekarang",
      danger: true,
    });
    if (!ok) return;
    setBusy("reset");
    const { data, error: e } = await supabase!.rpc("ops_reset", { p_confirm: phrase.trim() });
    if (e) {
      setBusy(null);
      return toast(`Reset GAGAL dan dibatalkan (tidak ada data yang berubah): ${e.message}`, "error");
    }
    const res = data as OpsResetResult;
    await wipeLocalOperational(res.epoch); // salinan lokal di perangkat ini juga dibuang
    setResult(res);
    setPhrase("");
    setBackup(null);
    setBusy(null);
    toast("Reset selesai. Seluruh data operasional kosong.");
    await reload();
  };

  const missing = [!pv ? "data belum dimuat" : "", unclassified.length ? "ada tabel yang belum diklasifikasikan" : "", !fresh ? (backup ? "backup sudah lebih dari 30 menit, buat ulang" : "buat backup dulu") : "", !isResetPhrase(phrase) ? `ketik ${RESET_PHRASE}` : ""].filter(Boolean);
  const s = pv?.summary;

  return (
    <>
      <PageHeader title="System Management" description="Khusus Owner. Reset data operasional tanpa menghapus akun, role, katalog, task, harga, dan gambar." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      {unclassified.length > 0 && (
        <div className="mb-5">
          <Callout tone="error">Reset diblokir: tabel database berikut belum diklasifikasikan di <code>ops_registry()</code> (supabase/reset.sql): <b>{unclassified.join(", ")}</b>. Ini mencegah data tertinggal diam-diam.</Callout>
        </div>
      )}

      {result && (
        <section className="card mb-6 border-accent/40 p-5" aria-live="polite">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-accent"><CheckCircle2 className="size-5" /> Reset selesai</h2>
          <p className="mt-1 text-sm text-muted">Backup otomatis di database: <code className="break-all">{result.backup_id}</code>. Akun Supabase Authentication: <b className="num text-fg">{result.auth_users}</b> (tidak berubah).</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div><p className="mb-1 text-xs font-medium text-muted">Baris dihapus</p><ul className="text-sm">{Object.entries(result.deleted).map(([t, n]) => <li key={t} className="flex justify-between gap-3"><span>{t}</span><span className="num">{n}</span></li>)}</ul></div>
            <div><p className="mb-1 text-xs font-medium text-muted">Baris dipertahankan</p><ul className="text-sm">{Object.entries(result.preserved).map(([t, n]) => <li key={t} className="flex justify-between gap-3"><span>{t}</span><span className="num">{n}</span></li>)}</ul></div>
          </div>
          <button className="btn btn-ghost mt-4" onClick={() => location.assign("/")}>Muat ulang aplikasi</button>
        </section>
      )}

      {s && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="card p-4"><p className="text-xs text-muted">Saldo kas bersama</p><p className="num font-semibold">{rupiah(s.kas)}</p></div>
          <div className="card p-4"><p className="text-xs text-muted">Total saldo pribadi member</p><p className="num font-semibold">{rupiah(s.saldo_member)}</p></div>
          <div className="card p-4"><p className="text-xs text-muted">Total stok perlengkapan</p><p className="num font-semibold">{s.stok_inventory} pcs</p></div>
          <div className="card p-4"><p className="text-xs text-muted">Heist Vault</p><p className="text-sm">{Object.entries(s.vault).map(([k, v]) => `${VAULT_LABEL[k] ?? k}: ${k === "dirty-money" ? rupiah(v) : v}`).join(" · ") || "-"}</p></div>
        </div>
      )}

      <h2 className="mb-3 font-display text-xl font-semibold">Data yang akan dihapus {pv && <span className="num text-base font-normal text-muted">({rowsToDelete(tables)} baris)</span>}</h2>
      {loading ? <p className="text-sm text-muted">Memuat…</p> : (
        <div className="grid gap-3 md:grid-cols-2">
          {groupByArea(toDelete(tables)).map((g) => (
            <section key={g.area} className="card p-4">
              <h3 className="mb-2 font-medium">{g.area}</h3>
              <ul className="grid gap-1.5 text-sm">
                {g.tables.map((t) => (
                  <li key={t.table} className="flex items-start justify-between gap-3">
                    <span>{t.label} <span className="text-xs text-muted">({t.table})</span></span>
                    <span className="num shrink-0 font-medium">{t.class === "zero" ? `${t.rows} item → stok 0` : t.rows}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Data yang dipertahankan</h2>
      <section className="card p-4">
        <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
          <li className="flex justify-between gap-3"><span>Akun Supabase Authentication</span><span className="num font-medium">{pv?.auth_users ?? "-"}</span></li>
          {toKeep(tables).map((t) => <li key={t.table} className="flex justify-between gap-3"><span>{t.label} <span className="text-xs text-muted">({t.table})</span></span><span className="num font-medium">{t.rows}</span></li>)}
        </ul>
        <p className="mt-3 text-xs text-muted">Batas peserta tiap heist, katalog loot, dan gambar item ada di kode aplikasi dan tidak disentuh. Harga alat lokal dan persentase cuci di perangkat juga dipertahankan.</p>
      </section>

      <section className="card mt-8 border-danger/40 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-danger"><ShieldAlert className="size-5" /> RESET ALL OPERATIONAL DATA</h2>
        <ol className="mt-4 grid gap-5 text-sm">
          <li>
            <p className="font-medium">1. Buat backup</p>
            <p className="mt-1 text-muted">Mengunduh seluruh data yang akan dihapus ke file JSON. Berlaku 30 menit.</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button className="btn btn-ghost" disabled={busy !== null || !pv} onClick={makeBackup}><Download className="size-4" /> {busy === "backup" ? "Membuat backup…" : "Buat & unduh backup"}</button>
              {backup && <Badge tone={fresh ? "accent" : "warn"}>{fresh ? "Backup siap" : "Backup kedaluwarsa"} · {backup.rows} baris · {formatDateTime(new Date(backup.at).toISOString())}</Badge>}
            </div>
          </li>
          <li>
            <label htmlFor="reset-phrase" className="font-medium">2. Ketik <code className="rounded bg-panel2 px-1.5 py-0.5">{RESET_PHRASE}</code></label>
            <input id="reset-phrase" className="field mt-2 max-w-xs" autoComplete="off" spellCheck={false} placeholder={RESET_PHRASE} value={phrase} onChange={(e) => setPhrase(e.target.value)} />
          </li>
          <li>
            <p className="font-medium">3. Reset</p>
            <p className="mt-1 text-muted">Satu transaksi database: backup otomatis, hapus, verifikasi, audit log. Bila ada langkah yang gagal, semuanya dibatalkan.</p>
            <button className="btn btn-danger mt-2" disabled={!ready} onClick={doReset}><Trash2 className="size-4" /> {busy === "reset" ? "Mereset…" : "RESET ALL OPERATIONAL DATA"}</button>
            {!ready && missing.length > 0 && <p className="mt-2 text-xs text-muted">Belum bisa: {missing.join("; ")}.</p>}
          </li>
        </ol>
        {pv?.last_reset?.last_reset_at && <p className="mt-5 text-xs text-muted">Reset terakhir: {formatDateTime(pv.last_reset.last_reset_at)} oleh {pv.last_reset.last_reset_by ?? "-"}.</p>}
      </section>
    </>
  );
}

export default function SystemPage() {
  const auth = useAuth();
  if (!supabase) return <p>{NEEDS_DB}</p>;
  if (auth?.role !== "owner") return <p>Khusus Owner.</p>;
  return <SystemManagement />;
}
