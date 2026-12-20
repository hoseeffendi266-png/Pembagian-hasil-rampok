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
  const [d, setD] = useState<{ people: Row[]; invites: Row[]; log: Row[]; pins: Row[]; tries: Row[] }>({ people: [], invites: [], log: [], pins: [], tries: [] });
  const [note, setNote] = useState("");
  const [days, setDays] = useState(7);
  const [msg, setMsg] = useState("");
  const [delId, setDelId] = useState<string | null>(null);
  const load = async () => {
    const [p, i, l, pn, tr] = await Promise.all([
      supabase!.from("profiles").select().order("created_at"),
      supabase!.from("invites").select().order("created_at", { ascending: false }),
      supabase!.from("audit_log").select().order("id", { ascending: false }).limit(50),
      supabase!.rpc("pin_admin_overview"), // kosong bila supabase/pin.sql belum dijalankan
      supabase!.rpc("login_attempts_recent", { p_limit: 30 }),
    ]);
    setD({ people: p.data ?? [], invites: i.data ?? [], log: l.data ?? [], pins: (pn.data as Row[]) ?? [], tries: (tr.data as Row[]) ?? [] });
  };
  useEffect(() => { if (auth?.role === "owner") void load(); }, [auth?.role]);
  if (auth?.role !== "owner") return <p>Khusus Owner.</p>;

  const save = async (p: Row, change: Row) => {
    const n = { ...p, ...change };
    const { error } = await supabase!.rpc("set_member", { p_id: p.id, p_name: n.name, p_role: n.role || null, p_status: n.status });
    setMsg(error?.message ?? "Akun diperbarui.");
    void load();
  };
  const remove = async (p: Row) => {
    const { error } = await supabase!.rpc("delete_member", { p_id: p.id });
    setDelId(null);
    setMsg(error?.message ?? `Akun ${p.name} dihapus permanen.`);
    void load();
  };
  const pinOf = (id: string) => d.pins.find((x) => x.user_id === id);
  const act = async (fn: string, p: Row, ok: string) => {
    const r = await supabase!.rpc(fn, { p_user: p.id });
    setMsg(r.error?.message ?? ok);
    void load();
  };
  const who = (id: string) => d.people.find((p) => p.id === id)?.name ?? id?.slice(0, 8) ?? "sistem";

  return (
    <>
      <PageHeader title="Manajemen Akun" />
      {msg && <p role="status" className="mb-3 break-all rounded-xl bg-panel2 p-3 text-sm">{msg}</p>}
      {d.people.some((p) => p.status === "pending") && (
        <section className="mb-6">
          <h2 className="mb-2 font-display text-xl font-semibold">Menunggu persetujuan</h2>
          <div className="grid gap-2">
            {d.people.filter((p) => p.status === "pending").map((p) => (
              <div key={p.id} className="card flex flex-wrap items-center justify-between gap-2 p-3">
                <span className="font-medium">{p.name} <span className="text-sm text-muted">· daftar {formatDateTime(p.created_at)}</span></span>
                <span className="flex flex-wrap gap-2">
                  <button className="btn btn-primary !px-3 !py-1.5" onClick={() => save(p, { role: "member", status: "active" })}>Setujui (Member)</button>
                  <button className="btn btn-ghost !px-3 !py-1.5" onClick={() => save(p, { role: "admin", status: "active" })}>Setujui (Admin)</button>
                  <button className="btn btn-ghost !px-3 !py-1.5" onClick={() => save(p, { status: "rejected" })}>Tolak</button>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      <h2 className="mb-2 font-display text-xl font-semibold">Semua akun</h2>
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
            {p.role !== "owner" && (
              <div className="flex flex-wrap items-center justify-end gap-2 text-sm sm:col-span-3">
                {delId === p.id ? (
                  <>
                    <span className="text-danger">Hapus {p.name} permanen? Tidak bisa dibatalkan.</span>
                    <button className="btn btn-primary !px-3 !py-1.5" onClick={() => remove(p)}>Ya, hapus</button>
                    <button className="btn btn-ghost !px-3 !py-1.5" onClick={() => setDelId(null)}>Batal</button>
                  </>
                ) : (
                  <button className="btn btn-ghost !px-3 !py-1.5 text-danger" onClick={() => setDelId(p.id)}>Hapus akun</button>
                )}
              </div>
            )}
            {d.pins.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-sm sm:col-span-3">
                <span className="text-muted">
                  PIN: {!pinOf(p.id)?.has_pin ? "belum diatur" : pinOf(p.id)?.locked_until && new Date(pinOf(p.id)?.locked_until) > new Date() ? `terkunci sampai ${formatDateTime(pinOf(p.id)?.locked_until)}` : "aktif"}
                  {pinOf(p.id)?.failed > 0 && ` · ${pinOf(p.id)?.failed} salah`}
                </span>
                <button className="btn btn-ghost !px-3 !py-1.5" onClick={async () => { const r = await supabase!.rpc("pin_issue_recovery", { p_user: p.id }); setMsg(r.error?.message ?? `Kode pemulihan PIN untuk ${p.name} (berlaku 24 jam, hanya tampil sekali): ${r.data}`); void load(); }}>Kode pemulihan</button>
                <button className="btn btn-ghost !px-3 !py-1.5" onClick={() => act("pin_unlock", p, `Kunci PIN ${p.name} dibuka.`)}>Buka kunci</button>
                <button className="btn btn-ghost !px-3 !py-1.5" onClick={() => act("revoke_sessions", p, `Semua sesi ${p.name} dicabut.`)}>Cabut sesi</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <h2 className="mb-2 mt-8 font-display text-xl font-semibold">Kode undangan (jalur pendaftaran lama)</h2>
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
      {d.tries.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 font-display text-xl font-semibold">Percobaan login terbaru</h2>
          <div className="card scroll-x">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="text-left text-muted"><tr>{["Waktu", "Akun", "Jenis", "Hasil", "IP", "Catatan"].map((h) => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{d.tries.map((t, i) => (
                <tr key={i} className="border-t border-line"><td className="p-2">{formatDateTime(t.at)}</td><td className="p-2">{t.name ?? "-"}</td><td className="p-2">{t.kind}</td>
                  <td className={`p-2 font-medium ${t.outcome === "ok" ? "text-emerald" : t.outcome === "fail" ? "text-danger" : "text-muted"}`}>{t.outcome}</td><td className="p-2 text-muted">{t.ip ?? "-"}</td><td className="p-2 text-muted">{t.note ?? ""}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
      <h2 className="mb-2 mt-8 font-display text-xl font-semibold">Riwayat aktivitas</h2>
      {d.log.map((l) => <p key={l.id} className="text-sm text-muted">{formatDateTime(l.at)}, {who(l.actor)}: {l.action}</p>)}
    </>
  );
}
