"use client";

import { Eye, FileText, History, Pencil, Search, Table2, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useFeedback } from "@/components/feedback";
import { useCan } from "@/components/auth";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { useLoad, type Row } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { calculate } from "@/lib/calc";
import { exportCsv, exportPdf } from "@/lib/export";
import { formatDateTime, percentId, rupiah } from "@/lib/format";
import { heistTypeLabel } from "@/lib/heist-types";
import { summarizePayout } from "@/lib/payout";
import { useStore } from "@/lib/store";
import type { Heist, HeistType as HeistTypeId } from "@/lib/types";

function PayoutProgress({ heist, calc }: { heist: Heist; calc: ReturnType<typeof calculate> }) {
  const s = summarizePayout(heist, calc);
  const done = s.paidCount === s.total;
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-xs text-muted">
        <span className={done ? "font-medium text-accent" : ""}>
          {done ? "Semua peserta sudah menerima uang" : `${s.paidCount} dari ${s.total} peserta sudah menerima uang`}
        </span>
        <span className="num">{percentId(s.percent)}</span>
      </div>
      <div
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-panel2"
        role="progressbar"
        aria-label={`Progress pembagian uang ${heist.title}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(s.percent)}
      >
        <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${s.percent}%` }} />
      </div>
    </div>
  );
}

function StaffHistory() {
  const { data, draft, dirty, hasContent, loadFromHistory, deleteHistory, clearHistory } = useStore();
  const { confirm, toast } = useFeedback();
  const router = useRouter();
  const [q, setQ] = useState("");

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...data.history]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .filter((h) => !needle || h.title.toLowerCase().includes(needle) || (heistTypeLabel(h.type) ?? "").toLowerCase().includes(needle) || h.participants.some((p) => p.name.toLowerCase().includes(needle)))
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
            <input className="field pl-10" placeholder="Cari judul, jenis heist, atau nama peserta" aria-label="Cari riwayat" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {items.length === 0 && <p className="text-sm text-muted">Tidak ada riwayat yang cocok dengan &ldquo;{q}&rdquo;.</p>}
          <ul className="grid gap-3">
            {items.map(({ h, c }) => (
              <li key={h.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-display text-lg font-semibold">{h.title}</h2>
                      {h.type ? <Badge>{heistTypeLabel(h.type)}</Badge> : <Badge tone="warn">Jenis belum dipilih</Badge>}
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
                        {c.participantCount}/{c.maxParticipants ?? "-"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Per orang</dt>
                      <dd className="num font-semibold text-accent">{c.isValid ? rupiah(c.baseShare) : "-"}</dd>
                    </div>
                  </dl>
                </div>
                {c.isValid && h.participants.length > 0 && <PayoutProgress heist={h} calc={c} />}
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

function MemberHistory() {
  const { data, loading, error } = useLoad(
    async () => {
      const r = await supabase!.rpc("my_heist_history");
      if (r.error) throw new Error(r.error.message);
      return r.data as Row[];
    },
    [] as Row[],
  );
  return (
    <>
      <PageHeader title="My Heist History" description="Heist yang pernah kamu ikuti: bagian uangmu, status pembagian, dan saldo pribadi yang kamu peroleh." />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      {loading ? <p className="text-sm text-muted">Memuat…</p> : data.length === 0 ? (
        <EmptyState icon={History} title="Belum ada heist" text="Heist muncul di sini setelah Sekretaris menghubungkan namamu ke akunmu." />
      ) : (
        <ul className="grid gap-3">
          {data.map((h) => (
            <li key={h.heist_id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h2 className="font-display text-lg font-semibold">{h.title || "Heist"}</h2><p className="text-sm text-muted">{heistTypeLabel(h.heist_type as HeistTypeId) ?? ""} · {formatDateTime(h.happened_at)}</p></div>
                {h.paid_at ? <Badge>Uang sudah dibagikan</Badge> : <Badge tone="muted">Uang belum dibagikan</Badge>}
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                <div><dt className="text-xs text-muted">Bagian uang heist</dt><dd className="num font-semibold">{h.total == null ? "-" : rupiah(Number(h.total))}</dd></div>
                <div><dt className="text-xs text-muted">Saldo pribadi dari heist ini</dt><dd className="num font-semibold text-accent">{Number(h.allocation) > 0 ? "+" + rupiah(Number(h.allocation)) : "Rp0"}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function HistoryPage() {
  const staff = useCan("HEIST_READ");
  return staff ? <StaffHistory /> : <MemberHistory />;
}
