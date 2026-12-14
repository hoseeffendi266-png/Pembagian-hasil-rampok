"use client";

import { PlusCircle } from "lucide-react";
import Link from "next/link";
import { PayoutSummary, PayoutTable } from "@/components/payout-panel";
import { Breakdown, ExportButtons, FlowBar, PurchaseTable, SaveButton } from "@/components/result-parts";
import { AnimatedNumber, Badge, IssueList, PageHeader } from "@/components/ui";
import { heistTypeLabel } from "@/lib/heist-types";
import { LootPanel } from "@/components/loot";
import { TreasuryReminder } from "@/components/treasury-reminder";
import { AllocationPanel } from "@/components/allocation";
import { useStore } from "@/lib/store";

export default function ResultPage() {
  const { draft, calc, isSaved, dirty } = useStore();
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

      {isSaved && <TreasuryReminder heist={draft} />}
      <IssueList calc={calc} />

      <PayoutSummary heist={draft} calc={calc} />

      <section className="card mb-8 flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted">Bagian hasil per orang</p>
            <p className="mt-1 font-display text-4xl font-bold text-accent sm:text-5xl">
              {calc.isValid ? <AnimatedNumber value={calc.baseShare} /> : <span className="text-muted">-</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {draft.type && (
              <Badge>
                {heistTypeLabel(draft.type)} · {calc.participantCount}/{calc.maxParticipants} peserta
              </Badge>
            )}
            <Link href="/baru" className="btn btn-ghost">
              <PlusCircle className="size-4" /> Rampokan baru
            </Link>
          </div>
        </div>
        <FlowBar calc={calc} />
      </section>

      <h2 className="mb-1 font-display text-xl font-semibold">Tabel pembagian</h2>
      <p className="mb-3 text-sm text-muted">
        Centang peserta yang sudah menerima uangnya. Checklist hanya mencatat status dan tidak mengubah nominal.
        {!isSaved && " Status tersimpan otomatis di perangkat ini; klik “Simpan ke riwayat” agar rampokan tercatat di Riwayat."}
      </p>
      <div id="checklist" className="scroll-mt-20">
        <PayoutTable heist={draft} calc={calc} />
      </div>

      <div id="alokasi-saldo" className="scroll-mt-20">
        <AllocationPanel key={draft.id} heist={draft} unsaved={!isSaved || dirty} />
      </div>

      <div id="loot" className="scroll-mt-20">
        <LootPanel heist={draft} />
      </div>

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
