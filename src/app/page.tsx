"use client";

import { History, PlusCircle, Users } from "lucide-react";
import Link from "next/link";
import { rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import { PayoutSummary } from "@/components/payout-panel";
import { FlowBar, ResultTable, SaveButton } from "@/components/result-parts";
import { AnimatedNumber, Badge, IssueList, PageHeader } from "@/components/ui";
import { heistTypeLabel } from "@/lib/heist-types";
import { useAuth } from "@/components/auth";
import { MemberDashboard, OwnerDashboard, SecretaryQuickActions, TreasuryDashboard } from "@/components/role-dashboards";

function HeistDashboard() {
  const { draft, calc, data } = useStore();

  const ledger: { label: string; hint?: string; value: number; kind?: "count"; sign?: "-"; strong?: boolean }[] = [
    { label: "Total hasil rampokan", hint: "uang kotor", value: calc.gross },
    { label: "Jumlah peserta", hint: heistTypeLabel(draft.type) ?? undefined, value: calc.participantCount, kind: "count" },
    { label: "Total penggantian alat", hint: "uang kotor", value: calc.totalReimbursement, sign: "-" },
    { label: "Uang siap dibagikan", value: calc.distributable, strong: true },
    { label: "Bagian hasil per orang", value: calc.isValid ? calc.baseShare : 0 },
  ];

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          <>
            Rampokan aktif: <span className="font-medium text-fg">{draft.title || "belum diberi judul"}</span>
          </>
        }
        actions={
          <>
            <Link href="/baru" className="btn btn-ghost">
              <PlusCircle className="size-4" /> Rampokan baru
            </Link>
            <SaveButton />
          </>
        }
      />

      <IssueList calc={calc} hideInfo />

      <div className="grid gap-5 lg:grid-cols-5">
        <section className="card flex flex-col justify-between gap-8 p-6 sm:p-8 lg:col-span-3">
          <div>
            <p className="text-sm text-muted">Bagian hasil per orang</p>
            <p className="mt-2 font-display text-5xl font-bold tracking-tight text-accent sm:text-6xl">
              {calc.isValid ? <AnimatedNumber value={calc.baseShare} /> : <span className="text-muted">-</span>}
            </p>
            <p className="mt-3 flex items-center gap-2 text-sm text-muted">
              <Users className="size-4" />
              {draft.participants.length}/{calc.maxParticipants ?? "-"} peserta
              {calc.slotsLeft !== null && <span>· sisa slot {calc.slotsLeft}</span>}
              {calc.isValid && calc.remainder > 0 && <span>· sisa pembulatan {rupiah(calc.remainder)} dibagi Rp1</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {draft.type ? (
              <Badge>Jenis heist: {heistTypeLabel(draft.type)}</Badge>
            ) : (
              <Link href="/baru" className="btn btn-primary px-3 py-2">
                Pilih jenis heist
              </Link>
            )}
          </div>
          <FlowBar calc={calc} />
        </section>

        <section className="card p-6 lg:col-span-2">
          <h2 className="font-display text-lg font-semibold">Rincian perhitungan</h2>
          <dl className="mt-3">
            {ledger.map((r) => (
              <div key={r.label} className={`flex items-baseline justify-between gap-3 border-b border-line/70 py-2.5 last:border-0 ${r.strong ? "mt-1 border-t border-line pt-3.5" : ""}`}>
                <dt className={`text-sm ${r.strong ? "font-semibold" : "text-muted"}`}>
                  {r.label}
                  {r.hint && <span className="ml-1.5 text-xs text-muted/80">{r.hint}</span>}
                </dt>
                <dd className={`num ${r.strong ? "text-lg font-bold text-accent" : "font-medium"} ${r.value < 0 ? "text-danger" : ""}`}>
                  {r.kind === "count" ? (
                    <span>
                      {r.value}/{calc.maxParticipants ?? "-"}
                    </span>
                  ) : (
                    <>
                      {r.sign === "-" && r.value > 0 ? "-" : ""}
                      <AnimatedNumber value={r.value} />
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <div className="mt-8">
        <PayoutSummary heist={draft} calc={calc} compact />
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">Pembagian per peserta</h2>
          <Link href="/hasil" className="text-sm text-accent underline-offset-2 hover:underline">
            Lihat rincian lengkap
          </Link>
        </div>
        <ResultTable calc={calc} heist={draft} />
      </section>

      <section className="mt-8 flex flex-wrap items-center gap-3 rounded-2xl border border-line px-5 py-4 text-sm text-muted">
        <History className="size-4" />
        {data.history.length === 0 ? "Belum ada rampokan di riwayat." : `${data.history.length} rampokan tersimpan di riwayat.`}
        <Link href="/riwayat" className="ml-auto text-accent underline-offset-2 hover:underline">
          Buka riwayat
        </Link>
      </section>
    </>
  );
}

export default function DashboardPage() {
  const auth = useAuth();
  if (auth?.role === "treasurer" || auth?.role === "viewer") return <TreasuryDashboard readOnly={auth.role === "viewer"} />;
  if (auth?.role === "member") return <MemberDashboard />;
  return (
    <>
      {auth?.role === "owner" && <OwnerDashboard />}
      {auth?.role === "secretary" && <SecretaryQuickActions />}
      <HeistDashboard />
    </>
  );
}
