"use client";

import { HandCoins, Link2Off } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useCan } from "@/components/auth";
import { useFeedback } from "@/components/feedback";
import { Badge, Callout, MoneyInput } from "@/components/ui";
import { useLoad, type Row } from "@/lib/db";
import { rupiah } from "@/lib/format";
import { flushUploads } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import type { Heist } from "@/lib/types";

/**
 * Alokasi Saldo Pribadi Member. Terpisah total dari pembagian uang heist:
 * nominal di sini tidak mengubah total hasil, bagian peserta, atau kas bersama.
 */
export function AllocationPanel({ heist, unsaved }: { heist: Heist; unsaved?: boolean }) {
  const allowed = useCan("PERSONAL_BALANCE_ALLOCATION");
  const { toast } = useFeedback();
  const { data: existing, reload } = useLoad(async () => {
    const r = await supabase!.from("personal_balance_ledger").select("user_id,amount,kind").eq("heist_id", heist.id);
    const m: Record<string, number> = {};
    for (const l of (r.data ?? []) as Row[]) if (l.kind === "alokasi" || l.kind === "koreksi alokasi") m[l.user_id] = (m[l.user_id] ?? 0) + Number(l.amount);
    return m;
  }, {} as Record<string, number>);
  const [edited, setEdited] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  if (!supabase || !allowed) return null;

  const linked = heist.participants.filter((p) => p.userId);
  const value = (p: { id: string; userId?: string | null }) => edited[p.id] ?? existing[p.userId ?? ""] ?? 0;
  const total = linked.reduce((s, p) => s + value(p), 0);

  const confirm = async () => {
    setBusy(true);
    await flushUploads(); // pastikan daftar peserta terbaru sudah ada di server
    const items = linked.map((p) => ({ user_id: p.userId, amount: value(p) }));
    const { data, error } = await supabase!.rpc("pb_allocate", { p_heist: heist.id, p_items: items });
    setBusy(false);
    if (error) return toast(error.message, "error");
    toast(data === 0 ? "Tidak ada perubahan alokasi." : `${data} alokasi saldo pribadi dicatat.`);
    setEdited({});
    await reload();
  };

  return (
    <section className="card mt-8 p-5 sm:p-6" aria-label="Alokasi saldo pribadi member">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold"><HandCoins className="size-5 text-accent" /> Alokasi Saldo Pribadi Member</h2>
        <Badge tone="muted">Total {rupiah(total)}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted">
        Isi nominal untuk peserta yang mendapat saldo pribadi dari heist ini. Boleh Rp0 dan boleh berbeda tiap orang. Ini tidak mengubah total hasil, bagian peserta, atau kas bersama.
      </p>
      {unsaved && (
        <div className="mt-4">
          <Callout tone="info">Rampokan ini belum disimpan ke riwayat (atau ada perubahan baru). Simpan dulu agar daftar peserta tercatat di server, lalu konfirmasi alokasi.</Callout>
        </div>
      )}
      {heist.participants.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Belum ada peserta.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {heist.participants.map((p) => {
            const done = p.userId ? existing[p.userId] : undefined;
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-32 flex-1 font-medium">{p.name}</span>
                {p.userId ? (
                  <>
                    {done !== undefined && <span className="num text-xs text-muted">tercatat {rupiah(done)}</span>}
                    <div className="w-44"><MoneyInput ariaLabel={`Alokasi saldo ${p.name}`} value={value(p)} onChange={(v) => setEdited({ ...edited, [p.id]: v })} /></div>
                  </>
                ) : (
                  <span className="flex items-center gap-1.5 text-xs text-muted"><Link2Off className="size-3.5" /> Belum terhubung ke akun member. <Link href="/peserta" className="text-accent underline">Hubungkan</Link></span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-4">
        <button className="btn btn-primary" disabled={busy || unsaved || linked.length === 0} onClick={confirm}>Konfirmasi alokasi saldo</button>
      </div>
    </section>
  );
}
