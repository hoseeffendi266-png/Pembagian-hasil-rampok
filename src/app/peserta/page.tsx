"use client";

import { Check, Pencil, Plus, Trash2, UserRound, Users, Wrench, X } from "lucide-react";
import { useState } from "react";
import { useFeedback } from "@/components/feedback";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { MAX_PARTICIPANTS } from "@/lib/defaults";
import { useStore } from "@/lib/store";

export default function ParticipantsPage() {
  const { draft, addParticipant, renameParticipant, removeParticipant } = useStore();
  const { confirm, toast } = useFeedback();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState("");

  const count = draft.participants.length;
  const full = count >= MAX_PARTICIPANTS;
  const buyers = new Set(draft.purchases.map((p) => p.participantId));

  const add = () => {
    const r = addParticipant(name);
    if (r.ok) {
      setName("");
      setError("");
    } else setError(r.error);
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
    const yes = await confirm({
      title: `Hapus ${label}?`,
      message: owned > 0 ? `${label} punya ${owned} catatan pembelian alat. Catatan itu ikut terhapus dan pembagian dihitung ulang.` : "Pembagian akan dihitung ulang otomatis tanpa peserta ini.",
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
      <PageHeader title="Daftar Peserta" description="Semua peserta mendapat bagian hasil yang sama. Maksimal 15 orang per rampokan." />

      <div className="grid gap-5 lg:grid-cols-5">
        <section className="card h-fit p-6 lg:col-span-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-lg font-semibold">Tambah peserta</h2>
            <span className={`num text-sm font-medium ${full ? "text-warn" : "text-muted"}`}>
              {count}/{MAX_PARTICIPANTS}
            </span>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-panel2" aria-hidden>
            <div className={`h-full rounded-full transition-[width] duration-300 ${full ? "bg-warn" : "bg-accent"}`} style={{ width: `${(count / MAX_PARTICIPANTS) * 100}%` }} />
          </div>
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
                disabled={full}
                aria-invalid={!!error}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
              />
              <button className="btn btn-primary shrink-0" type="submit" disabled={full}>
                <Plus className="size-4" /> Tambah
              </button>
            </div>
            {error && <p className="mt-2 text-sm text-danger">{error}</p>}
            {full && <p className="mt-2 text-sm text-warn">Batas {MAX_PARTICIPANTS} peserta tercapai. Hapus satu peserta untuk menambah yang baru.</p>}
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
