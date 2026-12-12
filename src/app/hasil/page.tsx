"use client";

import { PlusCircle } from "lucide-react";
import Link from "next/link";
import { Breakdown, ExportButtons, FlowBar, PurchaseTable, ResultTable, SaveButton } from "@/components/result-parts";
import { AnimatedNumber, IssueList, PageHeader } from "@/components/ui";
import { useStore } from "@/lib/store";

export default function ResultPage() {
  const { draft, calc } = useStore();
  return (
    <>
      <PageHeader
        title="Hasil Pembagian"
        description={<>{draft.title ? <span className="font-medium text-fg">{draft.title}</span> : "Rampokan tanpa judul"}. Semua langkah dihitung terbuka agar bisa diperiksa bersama.</>}
        actions={
          <>
            <ExportButtons heist={draft} calc={calc} />
            <SaveButton />
          </>
        }
      />

      <IssueList calc={calc} />

      <section className="card mb-8 flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted">Bagian hasil per orang</p>
            <p className="mt-1 font-display text-4xl font-bold text-accent sm:text-5xl">
              {calc.isValid ? <AnimatedNumber value={calc.baseShare} /> : <span className="text-muted">-</span>}
            </p>
          </div>
          <Link href="/baru" className="btn btn-ghost">
            <PlusCircle className="size-4" /> Rampokan baru
          </Link>
        </div>
        <FlowBar calc={calc} />
      </section>

      <h2 className="mb-3 font-display text-xl font-semibold">Tabel pembagian</h2>
      <ResultTable calc={calc} />

      {calc.purchaseLines.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Rincian pembelian alat</h2>
          <PurchaseTable calc={calc} />
        </>
      )}

      <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Langkah perhitungan</h2>
      <Breakdown heist={draft} calc={calc} />
    </>
  );
}
