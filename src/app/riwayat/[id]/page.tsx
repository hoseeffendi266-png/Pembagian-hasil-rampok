"use client";

import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo } from "react";
import { useFeedback } from "@/components/feedback";
import { PayoutSummary, PayoutTable } from "@/components/payout-panel";
import { Breakdown, ExportButtons, PurchaseTable } from "@/components/result-parts";
import { Badge, EmptyState, IssueList, PageHeader } from "@/components/ui";
import { calculate } from "@/lib/calc";
import { formatDateTime } from "@/lib/format";
import { heistTypeLabel } from "@/lib/heist-types";
import { LootPanel } from "@/components/loot";
import { useStore } from "@/lib/store";

export default function HistoryDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data, draft, dirty, hasContent, loadFromHistory, deleteHistory } = useStore();
  const { confirm, toast } = useFeedback();

  const heist = data.history.find((h) => h.id === params.id);
  const calc = useMemo(() => (heist ? calculate(heist) : null), [heist]);

  if (!heist || !calc) {
    return (
      <EmptyState
        icon={ArrowLeft}
        title="Riwayat tidak ditemukan"
        text="Rampokan ini mungkin sudah dihapus."
        action={
          <Link href="/riwayat" className="btn btn-primary">
            Kembali ke riwayat
          </Link>
        }
      />
    );
  }

  const edit = async () => {
    if (draft.id !== heist.id && hasContent && dirty) {
      const yes = await confirm({
        title: "Ganti rampokan aktif?",
        message: "Rampokan aktif belum disimpan. Membuka rampokan ini akan menimpanya.",
        confirmLabel: "Buka untuk diedit",
        danger: true,
      });
      if (!yes) return;
    }
    loadFromHistory(heist.id);
    toast(`Mengedit: ${heist.title}`);
    router.push("/baru");
  };

  const del = async () => {
    const yes = await confirm({ title: "Hapus dari riwayat?", message: `"${heist.title}" akan dihapus permanen.`, confirmLabel: "Hapus", danger: true });
    if (yes) {
      deleteHistory(heist.id);
      toast("Riwayat dihapus.");
      router.push("/riwayat");
    }
  };

  return (
    <>
      <Link href="/riwayat" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Riwayat
      </Link>
      <PageHeader
        title={heist.title}
        description={
          <>
            {heist.type ? <Badge>{heistTypeLabel(heist.type)}</Badge> : <Badge tone="warn">Jenis belum dipilih</Badge>}{" "}
            <span className="num">
              {calc.participantCount}/{calc.maxParticipants ?? "-"} peserta · disimpan {formatDateTime(heist.updatedAt)} · dibuat {formatDateTime(heist.createdAt)}
            </span>
          </>
        }
        actions={
          <>
            <ExportButtons heist={heist} calc={calc} />
            <button className="btn btn-ghost" onClick={edit}>
              <Pencil className="size-4" /> Edit
            </button>
            <button className="btn btn-ghost hover:text-danger" aria-label="Hapus" onClick={del}>
              <Trash2 className="size-4" />
            </button>
          </>
        }
      />
      <IssueList calc={calc} />
      <PayoutSummary heist={heist} calc={calc} />
      <h2 className="mb-3 font-display text-xl font-semibold">Tabel pembagian</h2>
      <PayoutTable heist={heist} calc={calc} />
      <LootPanel heist={heist} />
      {calc.purchaseLines.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Pembelian alat</h2>
          <PurchaseTable calc={calc} />
        </>
      )}
      <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Langkah perhitungan</h2>
      <Breakdown heist={heist} calc={calc} />
    </>
  );
}
