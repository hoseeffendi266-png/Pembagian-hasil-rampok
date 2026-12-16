"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { supabase } from "@/lib/supabase";

type Row = Record<string, any>;
// Tiga role utama. Viewer hanya akun baca-saja lama: ditampilkan bila akunnya memang viewer, tidak bisa diberikan lagi.
const ROLES = [["", "Belum ada role"], ["admin", "Admin"], ["member", "Member"]];
const VIEWER_LEGACY = ["viewer", "Viewer (akun lama, baca saja)"];
const STATUS = [["pending", "Menunggu"], ["active", "Aktif"], ["rejected", "Ditolak"], ["disabled", "Nonaktif"]];

export default function AccountsPage() {
  const auth = useAuth();
  const [d, setD] = useState<{ people: Row[]; invites: Row[]; log: Row[] }>({ people: [], invites: [], log: [] });
  const [note, setNote] = useState("");
  const [days, setDays] = useState(7);
  const [msg, setMsg] = useState("");
  const load = async () => {
    const [p, i, l] = await Promise.all([
      supabase!.from("profiles").select().order("created_at"),
      supabase!.from("invites").select().order("created_at", { ascending: false }),
      supabase!.from("audit_log").select().order("id", { ascending: false }).limit(50),
    ]);
    setD({ people: p.data ?? [], invites: i.data ?? [], log: l.data ?? [] });
  };
  useEffect(() => { if (auth?.role === "owner") void load(); }, [auth?.role]);
  if (auth?.role !== "owner") return <p>Khusus Owner.</p>;

  const save = async (p: Row, change: Row) => {
    const n = { ...p, ...change };
    const { error } = await supabase!.rpc("set_member", { p_id: p.id, p_name: n.name, p_role: n.role || null, p_status: n.status });
    setMsg(error?.message ?? "Akun diperbarui.");
    void load();
  };
  const who = (id: string) => d.people.find((p) => p.id === id)?.name ?? id?.slice(0, 8) ?? "sistem";

  return (
    <>
      <PageHeader title="Manajemen Akun" />
      {msg && <p role="status" className="mb-3 break-all rounded-xl bg-panel2 p-3 text-sm">{msg}</p>}
      <div className="grid gap-2">
        {d.people.map((p) => (
          <div key={p.id} className="card grid gap-2 p-3 sm:grid-cols-3">
            <input className="field" aria-label="Nama" disabled={p.role === "owner"} defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && save(p, { name: e.target.value })} />
            {p.role === "owner" ? <span>Owner</span> : (
              <>
                <select className="field" aria-label="Role" value={p.role ?? ""} onChange={(e) => save(p, { role: e.target.value })}>{(p.role === "viewer" ? [...ROLES, VIEWER_LEGACY] : ROLES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                <select className="field" aria-label="Status" value={p.status} onChange={(e) => save(p, { status: e.target.value })}>{STATUS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
              </>
            )}
          </div>
        ))}
      </div>
      <h2 className="mb-2 mt-8 font-display text-xl font-semibold">Kode undangan</h2>
      <div className="flex flex-wrap gap-2">
        <input className="field sm:!w-64" aria-label="Untuk siapa" placeholder="Untuk siapa" value={note} onChange={(e) => setNote(e.target.value)} />
        <input className="field !w-24" type="number" min={1} max={90} aria-label="Masa berlaku (hari)" value={days} onChange={(e) => setDays(Number(e.target.value))} />
        <button className="btn btn-primary" onClick={async () => { const r = await supabase!.rpc("create_invite", { p_note: note, p_days: days }); setMsg(r.error?.message ?? `Kode (hanya tampil sekali): ${r.data}`); void load(); }}>Buat kode</button>
      </div>
      {d.invites.map((i) => (
        <p key={i.id} className="mt-2 flex items-center justify-between gap-2 text-sm">
          <span>{i.note || "Tanpa catatan"}: {i.revoked ? "dicabut" : i.used_by ? `dipakai ${who(i.used_by)}` : `berlaku sampai ${formatDateTime(i.expires_at)}`}</span>
          {!i.revoked && !i.used_by && <button className="btn btn-ghost" onClick={async () => { await supabase!.rpc("revoke_invite", { p_id: i.id }); void load(); }}>Cabut</button>}
        </p>
      ))}
      <h2 className="mb-2 mt-8 font-display text-xl font-semibold">Riwayat aktivitas</h2>
      {d.log.map((l) => <p key={l.id} className="text-sm text-muted">{formatDateTime(l.at)}, {who(l.actor)}: {l.action}</p>)}
    </>
  );
}
