"use client";

import { Check, Pencil, Plus, Trash2, UserRound, Users, Wrench, X } from "lucide-react";
import { useState } from "react";
import { useLoad, type Row } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { useFeedback } from "@/components/feedback";
import Link from "next/link";
import { Badge, Callout, EmptyState, PageHeader } from "@/components/ui";
import { HEIST_TYPES, slotsLeft } from "@/lib/heist-types";
import { useStore } from "@/lib/store";

export default function ParticipantsPage() {
  const { draft, addParticipant, renameParticipant, removeParticipant, setParticipantUser } = useStore();
  const { data: members } = useLoad(async () => ((await supabase!.rpc("member_directory")).data ?? []) as Row[], [] as Row[]);
  const [account, setAccount] = useState("");
  const free = (current?: string | null) => members.filter((m) => m.id === current || !draft.participants.some((p) => p.userId === m.id));
  const { confirm, toast } = useFeedback();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState("");

  const count = draft.participants.length;
  const info = draft.type ? HEIST_TYPES[draft.type] : null;
  const max = info?.max ?? null;
  const left = slotsLeft(draft.type, count);
  const noType = info === null;
  const over = max !== null && count > max;
  const full = max !== null && count >= max;
  const buyers = new Set(draft.purchases.map((p) => p.participantId));

  const add = () => {
    const r = addParticipant(name, account || null);
    if (r.ok) {
      setName("");
      setAccount("");
      setError("");
      if (info && count + 1 >= info.max) toast(`Batas maksimal peserta ${info.label} tercapai (${info.max}/${info.max}).`, "warn");
    } else {
      setError(r.error);
      if (full) toast(r.error, "warn");
    }
  };

  const saveEdit = () => {
    if (!editingId) return;
    const r = renameParticipant(editingId, editName);
    if (r.ok) {
      setEditingId(null);
      setEditError("");
    } else setEditError(r.error);
  };

  const remove = async (id: string, label: string) => {
    const owned = draft.purchases.filter((p) => p.participantId === id).length;
    const wasPaid = draft.participants.find((p) => p.id === id)?.paidAt != null;
    const yes = await confirm({
      title: `Hapus ${label}?`,
      message:
        (owned > 0 ? `${label} punya ${owned} catatan pembelian alat. Catatan itu ikut terhapus dan pembagian dihitung ulang.` : "Pembagian akan dihitung ulang otomatis tanpa peserta ini.") +
        (wasPaid ? ` ${label} sudah ditandai menerima uang; catatan itu ikut terhapus dan nominal peserta lain bisa berubah. Periksa checklist setelahnya.` : ""),
      confirmLabel: "Hapus",
      danger: true,
    });
    if (yes) {
      removeParticipant(id);
      toast(`${label} dihapus.`);
    }
  };

  return (
    <>
      <PageHeader title="Daftar Peserta" description="Semua peserta mendapat bagian hasil yang sama. Maksimal peserta mengikuti jenis heist yang dipilih." />

      {noType && (
        <div className="mb-5">
          <Callout tone="error">
            Jenis heist belum dipilih, jadi batas peserta belum ditetapkan.{" "}
            <Link href="/baru" className="underline">
              Pilih jenis heist
            </Link>{" "}
            terlebih dahulu sebelum menambah peserta.
          </Callout>
        </div>
      )}
      {over && info && (
        <div className="mb-5">
          <Callout tone="error">
            Peserta ({count}) melebihi batas {info.label} ({info.max} orang). Hapus {count - info.max} peserta, atau pilih jenis heist lain di{" "}
            <Link href="/baru" className="underline">
              Rampokan Baru
            </Link>
            . Pembagian belum dihitung sampai jumlah peserta sesuai.
          </Callout>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-5">
        <section className="card h-fit p-6 lg:col-span-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-lg font-semibold">Tambah peserta</h2>
            <span className={`num text-sm font-medium ${over ? "text-danger" : full ? "text-warn" : "text-muted"}`}>
              {count}/{max ?? "-"}
            </span>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-panel2" aria-hidden>
            <div className={`h-full rounded-full transition-[width] duration-300 ${over ? "bg-danger" : full ? "bg-warn" : "bg-accent"}`} style={{ width: `${max ? Math.min(100, (count / max) * 100) : 0}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted">{info ? `${info.label}: maksimal ${info.max} peserta, sisa slot ${left}.` : "Pilih jenis heist untuk menetapkan batas peserta."}</p>
          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <label htmlFor="pname" className="label">
              Nama peserta
            </label>
            <div className="flex gap-2">
              <input
                id="pname"
                className="field"
                placeholder="mis. Mario"
                maxLength={40}
                value={name}
                disabled={noType || full}
                aria-invalid={!!error}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
              />
              <button className="btn btn-primary shrink-0" type="submit" disabled={noType || full}>
                <Plus className="size-4" /> Tambah
              </button>
            </div>
            {members.length > 0 && (
              <div className="mt-3">
                <label htmlFor="pacc" className="label">Hubungkan ke akun member (opsional)</label>
                <select id="pacc" className="field" value={account} disabled={noType || full} onChange={(e) => { setAccount(e.target.value); const m = members.find((x) => x.id === e.target.value); if (m) setName(m.name); }}>
                  <option value="">Tanpa akun (tidak bisa menerima saldo pribadi)</option>
                  {free().map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
            )}
            {error && <p className="mt-2 text-sm text-danger">{error}</p>}
            {info && full && !over && <p className="mt-2 text-sm text-warn">Batas maksimal {info.max} peserta ({info.label}) tercapai. Hapus satu peserta untuk menambah yang baru.</p>}
          </form>
        </section>

        <section className="lg:col-span-3">
          {count === 0 ? (
            <EmptyState icon={Users} title="Belum ada peserta" text="Tambahkan nama peserta di sebelah kiri. Pembagian akan muncul otomatis begitu ada peserta." />
          ) : (
            <ul className="card divide-y divide-line overflow-hidden">
              {draft.participants.map((p, i) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="num w-6 text-sm text-muted">{i + 1}</span>
                  {editingId === p.id ? (
                    <div className="min-w-0 flex-1">
                      <input
                        autoFocus
                        className="field py-1.5"
                        aria-label={`Ubah nama ${p.name}`}
                        maxLength={40}
                        value={editName}
                        onChange={(e) => {
                          setEditName(e.target.value);
                          setEditError("");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveEdit();
                          if (e.key === "Escape") {
                            setEditingId(null);
                            setEditError("");
                          }
                        }}
                      />
                      {editError && <p className="mt-1 text-xs text-danger">{editError}</p>}
                    </div>
                  ) : (
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <UserRound className="size-4 shrink-0 text-muted" />
                      <span className="truncate font-medium">{p.name}</span>
                      {buyers.has(p.id) && (
                        <Badge>
                          <Wrench className="size-3" /> Beli alat
                        </Badge>
                      )}
                      {members.length > 0 && (
                        <select className="field ml-auto w-auto max-w-36 py-1 text-xs" aria-label={`Akun member untuk ${p.name}`} value={p.userId ?? ""} onChange={(e) => { const r = setParticipantUser(p.id, e.target.value || null); if (!r.ok) toast(r.error, "warn"); }}>
                          <option value="">Tanpa akun</option>
                          {free(p.userId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                      )}
                    </div>
                  )}
                  {editingId === p.id ? (
                    <>
                      <button className="btn-icon text-accent" aria-label="Simpan nama" onClick={saveEdit}>
                        <Check className="size-4" />
                      </button>
                      <button
                        className="btn-icon"
                        aria-label="Batal"
                        onClick={() => {
                          setEditingId(null);
                          setEditError("");
                        }}
                      >
                        <X className="size-4" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="btn-icon"
                        aria-label={`Ubah nama ${p.name}`}
                        onClick={() => {
                          setEditingId(p.id);
                          setEditName(p.name);
                          setEditError("");
                        }}
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button className="btn-icon hover:text-danger" aria-label={`Hapus ${p.name}`} onClick={() => remove(p.id, p.name)}>
                        <Trash2 className="size-4" />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
