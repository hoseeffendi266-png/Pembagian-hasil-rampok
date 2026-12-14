"use client";

import { HandCoins } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AllocationPanel } from "@/components/allocation";
import { EmptyState, PageHeader } from "@/components/ui";
import { NEEDS_DB } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";

export default function AllocationPage() {
  const { data } = useStore();
  const [sel, setSel] = useState("");
  if (!supabase) return <p>{NEEDS_DB}</p>;
  const list = [...data.history].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const heist = list.find((h) => h.id === sel) ?? list[0];
  return (
    <>
      <PageHeader title="Personal Balance Allocation" description="Pilih heist yang sudah tersimpan, lalu alokasikan saldo pribadi untuk peserta yang akunnya terhubung." />
      {!heist ? (
        <EmptyState icon={HandCoins} title="Belum ada heist tersimpan" text="Simpan rampokan ke riwayat terlebih dahulu." action={<Link href="/hasil" className="btn btn-primary">Ke hasil pembagian</Link>} />
      ) : (
        <>
          <label className="label" htmlFor="pick">Heist</label>
          <select id="pick" className="field max-w-md" value={heist.id} onChange={(e) => setSel(e.target.value)}>
            {list.map((h) => <option key={h.id} value={h.id}>{h.title || "Tanpa judul"} · {formatDateTime(h.createdAt)}</option>)}
          </select>
          <AllocationPanel key={heist.id} heist={heist} />
        </>
      )}
    </>
  );
}
