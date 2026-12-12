"use client";

import { DatabaseBackup, Download, Plus, RotateCcw, Save, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { useFeedback } from "@/components/feedback";
import { Callout, MoneyInput, PageHeader } from "@/components/ui";
import { grossForNet } from "@/lib/calc";
import { exportJson } from "@/lib/export";
import { rupiah } from "@/lib/format";
import { uid } from "@/lib/defaults";
import { useStore } from "@/lib/store";
import type { Tool } from "@/lib/types";

export default function SettingsPage() {
  const { data, saveSettings, resetTools, exportData, importData, resetAll } = useStore();
  const { confirm, toast } = useFeedback();
  const [tools, setTools] = useState<Tool[]>(() => data.settings.tools.map((t) => ({ ...t })));
  const [wash, setWash] = useState(String(data.settings.washPercent));
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const save = () => {
    const r = saveSettings({
      tools: tools.map((t) => ({ ...t, name: t.name.trim() })),
      washPercent: Number(wash.replace(",", ".")),
    });
    if (r.ok) {
      setError("");
      toast("Pengaturan disimpan.");
    } else setError(r.error);
  };

  const resetDefault = async () => {
    const yes = await confirm({ title: "Kembalikan harga default?", message: "Daftar alat kembali ke Thermit, Hack USB, Lockpick, Purple Key, dan Fleeca Key dengan harga awal.", confirmLabel: "Kembalikan" });
    if (yes) {
      resetTools();
      // sinkronkan form dengan default yang baru ditulis ke store
      setTools([
        { id: "thermit", name: "Thermit", price: 7500 },
        { id: "hack-usb", name: "Hack USB", price: 7500 },
        { id: "lockpick", name: "Lockpick", price: 3000 },
        { id: "purple-key", name: "Purple Key", price: 100000 },
        { id: "fleeca-key", name: "Fleeca Key", price: 75000 },
      ]);
      setError("");
      toast("Harga alat dikembalikan ke default.");
    }
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const raw: unknown = JSON.parse(await file.text());
      const yes = await confirm({
        title: "Impor backup?",
        message: "Semua data saat ini (rampokan aktif, riwayat, dan pengaturan) akan diganti dengan isi file backup.",
        confirmLabel: "Ganti dengan backup",
        danger: true,
      });
      if (!yes) return;
      const r = importData(raw);
      if (r.ok) {
        toast("Backup berhasil dipulihkan.");
        setTimeout(() => window.location.reload(), 600);
      } else toast(r.error, "error");
    } catch {
      toast("File tidak bisa dibaca sebagai JSON.", "error");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const wipe = async () => {
    const yes = await confirm({ title: "Hapus semua data?", message: "Rampokan aktif, riwayat, dan pengaturan akan dihapus dari perangkat ini. Tidak bisa dibatalkan.", confirmLabel: "Hapus semua", danger: true });
    if (yes) {
      resetAll();
      toast("Semua data dihapus.");
      setTimeout(() => window.location.reload(), 600);
    }
  };

  return (
    <>
      <PageHeader title="Pengaturan Harga Alat" description="Isi harga bersih (uang setelah dicuci). Uang kotor yang dibutuhkan dihitung otomatis. Rampokan yang sudah tercatat tetap memakai harga saat transaksi dibuat." />

      <section className="card p-6">
        <h2 className="font-display text-lg font-semibold">Daftar alat</h2>
        <p className="mt-1 text-sm text-muted">Harga bersih per alat, lalu uang kotor yang dibutuhkan agar setelah dicuci kembali tepat ke harga bersih (dibulatkan ke atas).</p>
        <ul className="mt-4 grid gap-3">
          {tools.map((t, i) => (
            <li key={t.id} className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[1fr_13rem_11rem_auto]">
              <input
                className="field"
                aria-label={`Nama alat ${i + 1}`}
                maxLength={40}
                placeholder="Nama alat"
                value={t.name}
                onChange={(e) => setTools((l) => l.map((x) => (x.id === t.id ? { ...x, name: e.target.value } : x)))}
              />
              <button className="btn-icon hover:text-danger sm:order-4" aria-label={`Hapus ${t.name || "alat"}`} onClick={() => setTools((l) => l.filter((x) => x.id !== t.id))}>
                <Trash2 className="size-4" />
              </button>
              <div className="col-span-2 sm:col-span-1">
                <MoneyInput ariaLabel={`Harga bersih ${t.name || "alat"}`} value={t.price} onChange={(v) => setTools((l) => l.map((x) => (x.id === t.id ? { ...x, price: v } : x)))} />
              </div>
              <p className="num col-span-2 px-1 text-sm text-muted sm:col-span-1">
                Uang kotor <span className="font-medium text-fg">{rupiah(grossForNet(t.price, Number(wash.replace(",", ".")) || 0))}</span>
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn btn-ghost" onClick={() => setTools((l) => [...l, { id: uid(), name: "", price: 0 }])}>
            <Plus className="size-4" /> Tambah alat
          </button>
          <button className="btn btn-ghost" onClick={resetDefault}>
            <RotateCcw className="size-4" /> Harga default
          </button>
        </div>

        <div className="mt-7 max-w-xs border-t border-line pt-6">
          <label htmlFor="wash" className="label">
            Potongan pencucian uang (%)
          </label>
          <input id="wash" className="field num" inputMode="decimal" value={wash} onChange={(e) => setWash(e.target.value)} />
          <p className="mt-2 text-sm text-muted">Hanya dipakai untuk mengubah harga bersih menjadi uang kotor: harga ÷ (1 − potongan). Tidak mengurangi total hasil rampokan.</p>
        </div>

        {error && (
          <div className="mt-5">
            <Callout tone="error">{error}</Callout>
          </div>
        )}
        <div className="mt-6">
          <button className="btn btn-primary" onClick={save}>
            <Save className="size-4" /> Simpan pengaturan
          </button>
        </div>
      </section>

      <section className="card mt-6 p-6">
        <div className="flex items-center gap-2">
          <DatabaseBackup className="size-5 text-muted" />
          <h2 className="font-display text-lg font-semibold">Backup data</h2>
        </div>
        <p className="mt-1 text-sm text-muted">Data tersimpan di browser perangkat ini. Unduh backup JSON secara berkala atau untuk memindahkan data ke perangkat lain.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            className="btn btn-ghost"
            onClick={() => {
              exportJson(exportData());
              toast("Backup diunduh.");
            }}
          >
            <Download className="size-4" /> Ekspor JSON
          </button>
          <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" /> Impor JSON
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onImport(e.target.files?.[0])} />
          <button className="btn btn-ghost ml-auto hover:text-danger" onClick={wipe}>
            <Trash2 className="size-4" /> Hapus semua data
          </button>
        </div>
      </section>
    </>
  );
}
