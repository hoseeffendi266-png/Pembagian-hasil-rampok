"use client";

import { Pencil, Plus, Settings, Trash2, Users, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useFeedback } from "@/components/feedback";
import { PurchaseTable } from "@/components/result-parts";
import { AnimatedNumber, EmptyState, MoneyInput, PageHeader } from "@/components/ui";
import { MAX_QTY } from "@/lib/defaults";
import { rupiah } from "@/lib/format";
import { grossForNet } from "@/lib/calc";
import { useStore } from "@/lib/store";

export default function PurchasesPage() {
  const { draft, calc, data, addPurchase, updatePurchase, removePurchase } = useStore();
  const { toast } = useFeedback();
  const tools = data.settings.tools;

  const [buyerId, setBuyerId] = useState("");
  const [toolName, setToolName] = useState("");
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const qtyNum = Math.max(0, Math.floor(Number(qty) || 0));
  const total = price * qtyNum;
  const unitGross = grossForNet(price, draft.washPercent);
  const reimb = unitGross * qtyNum;

  const toolOptions = useMemo(() => {
    const names = tools.map((t) => t.name);
    return toolName && !names.includes(toolName) ? [...names, toolName] : names;
  }, [tools, toolName]);

  const pickTool = (name: string) => {
    setToolName(name);
    const t = tools.find((x) => x.name === name);
    if (t) setPrice(t.price);
    setError("");
  };

  const reset = () => {
    setEditingId(null);
    setToolName("");
    setQty("1");
    setPrice(0);
    setError("");
  };

  const submit = () => {
    const input = { participantId: buyerId, toolName, quantity: qtyNum, unitPrice: price };
    const r = editingId ? updatePurchase(editingId, input) : addPurchase(input);
    if (!r.ok) return setError(r.error);
    toast(editingId ? "Pembelian diperbarui." : "Pembelian dicatat.");
    // pembeli tetap dipilih agar mudah mencatat beberapa alat berturut-turut
    reset();
  };

  if (draft.participants.length === 0) {
    return (
      <>
        <PageHeader title="Pembelian Alat" />
        <EmptyState
          icon={Users}
          title="Tambahkan peserta dulu"
          text="Pembelian alat dicatat atas nama peserta, jadi daftar peserta harus terisi lebih dulu."
          action={
            <Link href="/peserta" className="btn btn-primary">
              Ke daftar peserta
            </Link>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Pembelian Alat"
        description="Harga alat adalah harga uang bersih. Pembeli diganti dengan uang kotor yang, setelah dicuci, tepat kembali ke harga bersih. Satu peserta boleh membeli banyak jenis alat, dan satu jenis alat boleh dibeli beberapa peserta."
      />

      <section className="card p-6">
        <h2 className="font-display text-lg font-semibold">{editingId ? "Ubah pembelian" : "Catat pembelian"}</h2>
        <form
          className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-12"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="lg:col-span-3">
            <label htmlFor="buyer" className="label">
              Pembeli
            </label>
            <select id="buyer" className="field" value={buyerId} onChange={(e) => (setBuyerId(e.target.value), setError(""))}>
              <option value="">Pilih peserta</option>
              {draft.participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3">
            <label htmlFor="tool" className="label">
              Jenis alat
            </label>
            <select id="tool" className="field" value={toolName} onChange={(e) => pickTool(e.target.value)}>
              <option value="">Pilih alat</option>
              {toolOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="qty" className="label">
              Jumlah
            </label>
            <input id="qty" className="field num" type="number" min={1} max={MAX_QTY} step={1} inputMode="numeric" value={qty} onChange={(e) => (setQty(e.target.value), setError(""))} />
          </div>
          <div className="lg:col-span-4">
            <label htmlFor="price" className="label">
              Harga satuan (bersih)
            </label>
            <MoneyInput id="price" value={price} onChange={(v) => (setPrice(v), setError(""))} />
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl bg-panel2 px-4 py-3 text-sm sm:col-span-2 lg:col-span-12">
            <span className="text-muted">
              Total harga bersih <span className="num ml-1 font-medium text-fg">{rupiah(total)}</span>
            </span>
            <span className="text-muted">
              Uang kotor per alat <span className="num ml-1 font-medium text-fg">{rupiah(unitGross)}</span>
            </span>
            <span className="text-muted">
              Penggantian diterima pembeli <AnimatedNumber value={reimb} className="ml-1 font-semibold text-accent" />
            </span>
          </div>

          {error && <p className="text-sm text-danger sm:col-span-2 lg:col-span-12">{error}</p>}
          <div className="flex gap-2 sm:col-span-2 lg:col-span-12">
            <button className="btn btn-primary" type="submit">
              <Plus className="size-4" /> {editingId ? "Simpan perubahan" : "Tambah pembelian"}
            </button>
            {editingId && (
              <button className="btn btn-ghost" type="button" onClick={reset}>
                <X className="size-4" /> Batal
              </button>
            )}
          </div>
        </form>
        {tools.length === 0 && (
          <p className="mt-4 text-sm text-warn">
            Belum ada alat di pengaturan.{" "}
            <Link className="underline" href="/pengaturan">
              Tambah alat
            </Link>
          </p>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 font-display text-xl font-semibold">Transaksi pembelian</h2>
        {calc.purchaseLines.length === 0 ? (
          <EmptyState
            icon={Wrench}
            title="Belum ada pembelian"
            text="Jika tidak ada yang membeli alat, lewati langkah ini. Hasil dibagi rata tanpa penggantian."
            action={
              <Link href="/pengaturan" className="btn btn-ghost">
                <Settings className="size-4" /> Atur harga alat
              </Link>
            }
          />
        ) : (
          <PurchaseTable
            calc={calc}
            actions={(id) => {
              const line = draft.purchases.find((p) => p.id === id);
              return (
                <div className="flex justify-end">
                  <button
                    className="btn-icon"
                    aria-label="Ubah pembelian"
                    onClick={() => {
                      if (!line) return;
                      setEditingId(id);
                      setBuyerId(line.participantId);
                      setToolName(line.toolName);
                      setQty(String(line.quantity));
                      setPrice(line.unitPrice);
                      setError("");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    <Pencil className="size-4" />
                  </button>
                  <button
                    className="btn-icon hover:text-danger"
                    aria-label="Hapus pembelian"
                    onClick={() => {
                      removePurchase(id);
                      if (editingId === id) reset();
                      toast("Pembelian dihapus.");
                    }}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              );
            }}
          />
        )}
      </section>
    </>
  );
}
