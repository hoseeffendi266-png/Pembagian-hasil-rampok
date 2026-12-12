"use client";

import { ArrowRight, RotateCcw, UserRoundCheck } from "lucide-react";
import Link from "next/link";
import { useFeedback } from "@/components/feedback";
import { HeistTypePicker } from "@/components/heist-type";
import { Callout, MoneyInput, PageHeader } from "@/components/ui";
import { LootInput } from "@/components/loot";
import { useStore } from "@/lib/store";

export default function NewHeistPage() {
  const { draft, dirty, isSaved, hasContent, setTitle, setGross, newHeist } = useStore();
  const { confirm, toast } = useFeedback();

  const start = async (keep: boolean) => {
    if (hasContent && dirty) {
      const yes = await confirm({
        title: "Mulai rampokan baru?",
        message: "Rampokan aktif belum disimpan ke riwayat. Jika dilanjutkan, data yang belum disimpan akan hilang.",
        confirmLabel: "Mulai baru",
        danger: true,
      });
      if (!yes) return;
    }
    newHeist(keep);
    toast(keep ? "Rampokan baru dimulai dengan peserta yang sama." : "Rampokan baru dimulai.");
  };

  return (
    <>
      <PageHeader title="Buat Rampokan Baru" description="Pilih jenis heist, beri judul, lalu masukkan total uang kotor. Peserta dan alat diatur di halaman masing-masing; semua angka dihitung otomatis." />

      {isSaved && (
        <div className="mb-5">
          <Callout tone="info">Anda sedang mengedit rampokan yang sudah ada di riwayat. Klik &ldquo;Simpan perubahan&rdquo; di Dashboard atau Hasil Pembagian untuk memperbarui.</Callout>
        </div>
      )}

      <div className="mb-5">
        <HeistTypePicker />
      </div>

      <div className="mb-5">
        <fieldset disabled={!draft.type} className="min-w-0 disabled:opacity-50">
          <LootInput />
        </fieldset>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <section className="card p-6 lg:col-span-3">
          <fieldset disabled={!draft.type} className="grid min-w-0 gap-5 disabled:opacity-50">
            <legend className="sr-only">Data rampokan</legend>
            <div>
              <label htmlFor="title" className="label">
                Judul rampokan
              </label>
              <input id="title" className="field" maxLength={80} placeholder="mis. Fleeca Bank Selasa malam" value={draft.title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label htmlFor="gross" className="label">
                Total hasil rampokan (uang kotor)
              </label>
              <MoneyInput id="gross" value={draft.gross} onChange={setGross} placeholder="0" className="text-lg" />
              <p className="mt-2 text-sm text-muted">
                Masukkan nominal uang kotor apa adanya. Tidak ada potongan; penggantian alat dikurangkan nanti di hasil pembagian.
              </p>
            </div>
          </fieldset>
          {!draft.type && <p className="mt-4 text-sm text-warn">Pilih jenis heist di atas untuk mengisi judul dan total hasil rampokan.</p>}
          <div className="mt-7 flex flex-wrap gap-2 border-t border-line pt-5">
            <Link
              href="/peserta"
              className={`btn btn-primary ${draft.type ? "" : "pointer-events-none opacity-40"}`}
              aria-disabled={!draft.type}
              tabIndex={draft.type ? undefined : -1}
              onClick={(e) => {
                if (!draft.type) e.preventDefault();
              }}
            >
              Lanjut ke peserta <ArrowRight className="size-4" />
            </Link>
            <Link href="/" className="btn btn-ghost">
              Lihat dashboard
            </Link>
          </div>
        </section>

        <section className="card p-6 lg:col-span-2">
          <h2 className="font-display text-lg font-semibold">Mulai dari awal</h2>
          <p className="mt-1 text-sm text-muted">Kosongkan rampokan aktif. Riwayat yang sudah tersimpan tidak terhapus.</p>
          <div className="mt-5 grid gap-2">
            <button className="btn btn-ghost justify-start" onClick={() => start(false)}>
              <RotateCcw className="size-4" /> Perhitungan kosong
            </button>
            <button className="btn btn-ghost justify-start" disabled={draft.participants.length === 0} onClick={() => start(true)}>
              <UserRoundCheck className="size-4" /> Peserta yang sama ({draft.participants.length})
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
