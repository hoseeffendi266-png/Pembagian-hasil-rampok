"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Heist } from "@/lib/types";
import { useAuth, useCan } from "./auth";

export function TreasuryReminder({ heist }: { heist: Heist }) {
  const auth = useAuth();
  const canDeposit = useCan("TREASURY_DEPOSIT_CREATE");
  const [show, setShow] = useState(false);
  const key = "kas-lewati:" + heist.id;
  useEffect(() => {
    setShow(false);
    if (!supabase || localStorage.getItem(key)) return;
    void supabase.from("t_deposits").select("id").eq("heist_id", heist.id).neq("status", "void").then((r) => setShow(r.data?.length === 0));
  }, [heist.id, key]);
  if (!show || !auth) return null;
  if (!canDeposit)
    return (
      <div className="card mb-5 flex flex-wrap items-center gap-2 p-4">
        <p className="text-sm">Belum ada setoran Treasury untuk heist ini. Beri tahu Bendahara agar mencatat setoran dirty money di Kas Heist.</p>
        <button className="btn btn-ghost" onClick={() => { localStorage.setItem(key, "1"); setShow(false); }}>Mengerti</button>
      </div>
    );
  return (
    <div className="card mb-5 flex flex-wrap items-center gap-2 p-4">
      <p className="w-full text-sm font-medium">Apakah ada uang yang disisihkan untuk Treasury?</p>
      <Link className="btn btn-primary" href={`/treasury?heist=${heist.id}&type=${heist.type}`}>Ya, catat setoran</Link>
      <button className="btn btn-ghost" onClick={() => setShow(false)}>Belum ada setoran</button>
      <button className="btn btn-ghost" onClick={() => { localStorage.setItem(key, "1"); setShow(false); }}>Lewati</button>
    </div>
  );
}
