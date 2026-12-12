"use client";

import { Eye, FileText, History, Pencil, Search, Table2, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useFeedback } from "@/components/feedback";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { calculate } from "@/lib/calc";
import { exportCsv, exportPdf } from "@/lib/export";
import { formatDateTime, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Heist } from "@/lib/types";

export default function HistoryPage() {
  const { data, draft, dirty, hasContent, loadFromHistory, deleteHistory, clearHistory } = useStore();
  const { confirm, toast } = useFeedback();
  const router = useRouter();
  const [q, setQ] = useState("");

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...data.history]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .filter((h) => !needle || h.title.toLowerCase().includes(needle) || h.participants.some((p) => p.name.toLowerCase().includes(needle)))
      .map((h) => ({ h, c: calculate(h) }));
  }, [data.history, q]);

  const edit = async (h: Heist) => {
    if (draft.id !== h.id && hasContent && dirty) {
      const yes = await confirm({
        title: "Ganti rampokan aktif?",
        message: "Rampokan aktif belum disimpan. Membuka rampokan dari riwayat akan menimpanya.",
        confirmLabel: "Buka untuk diedit",
        danger: true,
      });
      if (!yes) return;
    }
    loadFromHistory(h.id);
    toast(`Mengedit: ${h.title}`);
    router.push("/baru");
  };

  const del = async (h: Heist) => {
    const yes = await confirm({ title: "Hapus dari riwayat?", message: `"${h.title}" akan dihapus permanen.`, confirmLabel: "Hapus", danger: true });
    if (yes) {
      deleteHistory(h.id);
      toast("Riwayat dihapus.");
    }
  };

  const clearAll = async () => {
    const yes = await confirm({
      title: "Hapus semua riwayat?",
      message: `${data.history.length} rampokan akan dihapus permanen. Pertimbangkan ekspor backup JSON di Pengaturan dulu.`,
      confirmLabel: "Hapus semua",
      danger: true,
    });
    if (yes) {
      clearHistory();
      toast("Semua riwayat dihapus.");
    }
  };

  return (
    <>
      <PageHeader
        title="Riwayat Rampokan"
        description="Rampokan yang sudah disimpan. Buka detailnya, edit ulang, atau ekspor laporannya."
        actions={
          data.history.length > 0 && (
            <button className="btn btn-ghost hover:text-danger" onClick={clearAll}>
              <Trash2 className="size-4" /> Hapus semua
            </button>
          )
        }
      />

      {data.history.length === 0 ? (
        <EmptyState
          icon={History}
          title="Riwayat masih kosong"
          text="Setelah selesai menghitung, klik “Simpan ke riwayat” di Dashboard atau Hasil Pembagian."
          action={
            <Link href="/hasil" className="btn btn-primary">
              Ke hasil pembagian
            </Link>
          }
        />
      ) : (
        <>
          <div className="relative mb-5 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input className="field pl-10" placeholder="Cari judul atau nama peserta" aria-label="Cari riwayat" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {items.length === 0 && <p className="text-sm text-muted">Tidak ada riwayat yang cocok dengan &ldquo;{q}&rdquo;.</p>}
          <ul className="grid gap-3">
            {items.map(({ h, c }) => (
              <li key={h.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-display text-lg font-semibold">{h.title}</h2>
                      {draft.id === h.id && <Badge tone="warn">Sedang dibuka</Badge>}
                    </div>
                    <p className="mt-0.5 text-sm text-muted">{formatDateTime(h.updatedAt)}</p>
                  </div>
                  <dl className="flex flex-wrap gap-x-7 gap-y-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted">Uang kotor</dt>
                      <dd className="num font-medium">{rupiah(c.gross)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Peserta</dt>
                      <dd className="num flex items-center gap-1 font-medium">
                        <Users className="size-3.5 text-muted" />
                        {c.participantCount}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Per orang</dt>
                      <dd className="num font-semibold text-accent">{c.isValid ? rupiah(c.baseShare) : "-"}</dd>
                    </div>
                  </dl>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                  <Link href={`/riwayat/${h.id}`} className="btn btn-ghost px-3 py-2">
                    <Eye className="size-4" /> Detail
                  </Link>
                  <button className="btn btn-ghost px-3 py-2" onClick={() => edit(h)}>
                    <Pencil className="size-4" /> Edit
                  </button>
                  <button className="btn btn-ghost px-3 py-2" disabled={!c.isValid} onClick={() => exportCsv(h, c)}>
                    <Table2 className="size-4" /> CSV
                  </button>
                  <button
                    className="btn btn-ghost px-3 py-2"
                    disabled={!c.isValid}
                    onClick={() => exportPdf(h, c).catch(() => toast("Gagal membuat PDF.", "error"))}
                  >
                    <FileText className="size-4" /> PDF
                  </button>
                  <button className="btn btn-ghost ml-auto px-3 py-2 hover:text-danger" aria-label={`Hapus ${h.title}`} onClick={() => del(h)}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
