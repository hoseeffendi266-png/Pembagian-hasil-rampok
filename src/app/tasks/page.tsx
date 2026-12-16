"use client";

import { useState } from "react";
import { useCan } from "@/components/auth";
import { useFeedback } from "@/components/feedback";
import { Badge, PageHeader } from "@/components/ui";
import { NEEDS_DB, useLoad, type Row } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { supabase } from "@/lib/supabase";

const LABEL: Record<string, string> = { pending: "Pending Approval", approved: "Approved", rejected: "Rejected", cancelled: "Cancelled", issued: "Items Issued", returning: "Menunggu verifikasi kembali", completed: "Completed" };
const list = (n: Row) => Object.entries(n).map(([k, q]) => `${q} ${k}`);

async function load() {
  const [t, r, i] = await Promise.all([
    supabase!.from("heist_tasks").select().order("sort"),
    supabase!.from("task_requests").select().order("created_at", { ascending: false }).limit(200),
    supabase!.from("inventory_items").select().order("name"),
  ]);
  if (t.error || r.error || i.error) throw new Error("Gagal memuat. Pastikan supabase/tasks.sql sudah dijalankan.");
  return { tasks: t.data as Row[], reqs: r.data as Row[], items: i.data as Row[] };
}

export default function TasksPage() {
  const member = useCan("ITEM_REQUEST_CREATE");
  const boss = useCan("INVENTORY_REQUEST_APPROVE");
  const manage = useCan("TASK_MANAGE");
  const { toast } = useFeedback();
  const { data, error, reload } = useLoad(load, { tasks: [] as Row[], reqs: [] as Row[], items: [] as Row[] });
  const [open, setOpen] = useState("");
  const [text, setText] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  if (!supabase) return <p>{NEEDS_DB}</p>;

  const stock = (k: string): number => data.items.find((i) => i.name === k)?.stock ?? 0;
  const rpc = async (fn: string, args: Row, ok: string) => {
    setBusy(true);
    const { error: e } = await supabase!.rpc(fn, args);
    setBusy(false);
    toast(e ? e.message : ok, e ? "error" : "ok");
    if (!e) { setOpen(""); setText(""); }
    await reload();
  };
  const step = (id: string, p_action: string, p_reason: string | null = null) => rpc("task_step", { p_id: id, p_action, p_reason }, "Status diperbarui.");
  const Needs = ({ needs }: { needs: Row }) => (
    <ul className="grid gap-1 text-sm">
      {Object.entries(needs).map(([k, q]) => (
        <li key={k} className="flex justify-between gap-3"><span>{q} × {k}</span><span className={stock(k) < q ? "text-danger" : "text-muted"}>stok {stock(k)}</span></li>
      ))}
    </ul>
  );
  const reqs = data.reqs.filter((r) => !filter || r.status === filter);
  const count = (s: string) => data.reqs.filter((r) => r.status === s).length;
  const issued = data.reqs.filter((r) => ["approved", "issued", "returning", "completed"].includes(r.status));

  return (
    <>
      <PageHeader title={manage ? "Task Management" : "Available Tasks"} description={manage ? "Kelola daftar task dan perlengkapannya, periksa ketersediaan stok, lalu setujui atau tolak request." : "Pilih task, lalu ajukan perlengkapannya. Stok baru berkurang setelah Admin menyetujui."} />
      {error && <p className="mb-4 text-sm text-danger">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.tasks.map((t) => (
          <article key={t.name} className="card flex flex-col gap-3 p-5">
            <div className="flex gap-2">
              {Object.keys(t.needs).map((k) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={k} src={`/images/tools/${k.toLowerCase().replace(/\s+/g, "-")}.svg`} alt="" className="size-10" />
              ))}
            </div>
            <h2 className="font-display text-xl font-semibold">{t.name}</h2>
            <Needs needs={t.needs} />
            {member && (open === t.name ? (
              <div className="grid gap-2">
                <p className="text-sm">Ajukan perlengkapan {t.name}?</p>
                <input className="field" placeholder="Catatan (opsional)" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
                <button className="btn btn-primary" disabled={busy} onClick={() => rpc("task_request", { p_id: crypto.randomUUID(), p_task: t.name, p_note: text }, "Request terkirim ke Admin.")}>Ajukan Request ke Admin</button>
                <button className="btn btn-ghost" onClick={() => setOpen("")}>Batal</button>
              </div>
            ) : <button className="btn btn-primary mt-auto" onClick={() => { setOpen(t.name); setText(""); }}>Ambil Task</button>)}
            {manage && (open === "edit:" + t.name ? (
              <div className="grid gap-2">
                <textarea className="field" rows={5} aria-label="Satu barang per baris: jumlah nama" value={text} onChange={(e) => setText(e.target.value)} />
                <button className="btn btn-ghost" disabled={busy} onClick={() => rpc("task_save", { p_task: t.name, p_needs: Object.fromEntries(text.trim().split("\n").map((l) => { const [q, ...n] = l.trim().split(" "); return [n.join(" "), Number(q)]; })) }, "Perlengkapan disimpan.")}>Simpan perlengkapan</button>
              </div>
            ) : <button className="text-sm text-accent" onClick={() => { setOpen("edit:" + t.name); setText(list(t.needs).join("\n")); }}>Edit perlengkapan</button>)}
          </article>
        ))}
      </div>

      {(member || boss) && (
        <section id="requests" className="mt-8 grid gap-3">
          <h2 className="font-display text-xl font-semibold">{boss ? "Task Requests" : "My Tasks"}</h2>
          {boss && <p className="text-sm text-muted">Total {data.reqs.length}, pending {count("pending")}, disetujui {issued.length}, ditolak {count("rejected")}, barang keluar {issued.reduce((s, r) => s + Object.values(r.needs as Record<string, number>).reduce((a, b) => a + b, 0), 0)} pcs</p>}
          <select className="field w-60" aria-label="Filter status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Semua</option>
            {Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {reqs.length === 0 && <p className="text-sm text-muted">Belum ada request.</p>}
          {reqs.map((r) => (
            <div key={r.id} className="card grid gap-2 p-5">
              <div className="flex flex-wrap justify-between gap-2"><b>{r.user_name}: {r.task}</b><Badge>{LABEL[r.status]}</Badge></div>
              <p className="text-sm text-muted">{formatDateTime(r.created_at)}{r.decided_by_name && `, diproses ${r.decided_by_name} ${formatDateTime(r.decided_at)}`}</p>
              {r.status === "pending" ? <Needs needs={r.needs} /> : <p className="text-sm">{list(r.needs).join(", ")}</p>}
              {r.note && <p className="text-sm">Catatan: {r.note}</p>}
              {r.reason && <p className="text-sm text-danger">Alasan ditolak: {r.reason}</p>}
              {list(r.loan).length > 0 && r.status !== "completed" && <p className="text-sm text-warn">Harus dikembalikan: {list(r.loan).join(", ")}</p>}
              <div className="flex flex-wrap gap-2">
                {boss && r.status === "pending" && <>
                  <button className="btn btn-primary" disabled={busy} onClick={() => step(r.id, "approve")}>Approve</button>
                  <button className="btn btn-danger" disabled={busy} onClick={() => (open === r.id ? step(r.id, "reject", text) : (setOpen(r.id), setText("")))}>Reject</button>
                  {open === r.id && <input className="field" autoFocus placeholder="Alasan penolakan, lalu tekan Reject lagi" value={text} onChange={(e) => setText(e.target.value)} />}
                </>}
                {boss && r.status === "approved" && <button className="btn btn-primary" disabled={busy} onClick={() => step(r.id, "issue")}>Serahkan barang</button>}
                {boss && (r.status === "returning" || (r.status === "issued" && list(r.loan).length === 0)) && <button className="btn btn-primary" disabled={busy} onClick={() => step(r.id, "complete")}>{r.status === "returning" ? "Verifikasi pengembalian" : "Selesaikan"}</button>}
                {member && r.status === "pending" && <button className="btn btn-ghost" disabled={busy} onClick={() => step(r.id, "cancel")}>Batalkan</button>}
                {member && r.status === "issued" && list(r.loan).length > 0 && <button className="btn btn-primary" disabled={busy} onClick={() => step(r.id, "return")}>Kembalikan barang</button>}
              </div>
            </div>
          ))}
        </section>
      )}

      {manage && (
        <section className="card mt-8 grid gap-2 p-5">
          <h2 className="font-display text-lg font-semibold">Barang yang harus dikembalikan</h2>
          {data.items.map((i) => (
            <label key={i.name} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={i.returnable} disabled={busy} onChange={(e) => rpc("item_returnable", { p_item: i.name, p_on: e.target.checked }, "Tipe barang disimpan.")} />{i.name}</label>
          ))}
        </section>
      )}
    </>
  );
}
