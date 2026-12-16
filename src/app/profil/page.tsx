"use client";

import { LogOut } from "lucide-react";
import { logout, useAuth } from "@/components/auth";
import { MotionToggle } from "@/components/motion-toggle";
import { Badge, PageHeader } from "@/components/ui";
import { ROLE_LABEL, ROLE_PERMISSIONS, ROLE_SUMMARY } from "@/lib/permissions";

export default function ProfilePage() {
  const auth = useAuth();
  if (!auth) return <p className="text-sm text-muted">Mode lokal: tidak ada akun. Aplikasi berjalan sebagai pemilik perangkat ini.</p>;
  return (
    <>
      <PageHeader title="My Profile" />
      <section className="card max-w-xl p-6">
        <p className="text-sm text-muted">Nama</p>
        <p className="font-display text-2xl font-bold">{auth.name}</p>
        <p className="mt-4 text-sm text-muted">Role</p>
        <p className="font-medium">{ROLE_LABEL[auth.role]}</p>
        <p className="mt-1 text-sm text-muted">{ROLE_SUMMARY[auth.role]}</p>
        <p className="mt-4 text-sm text-muted">Izin akses</p>
        <div className="mt-1 flex flex-wrap gap-1.5">{ROLE_PERMISSIONS[auth.role].map((p) => <Badge key={p} tone="muted">{p}</Badge>)}</div>
        <p className="mt-5 text-sm text-muted">Tampilan</p>
        <div className="mt-1 max-w-xs rounded-xl bg-panel2 px-3 py-2"><MotionToggle className="!text-sm !text-fg" /></div>
        <p className="mt-1 text-xs text-muted">Mematikan animasi uang dan transisi di seluruh aplikasi.</p>
        <button className="btn btn-ghost mt-6" onClick={logout}><LogOut className="size-4" /> Keluar</button>
      </section>
    </>
  );
}
