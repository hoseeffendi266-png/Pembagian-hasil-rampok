"use client";

import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}
interface Toast {
  id: number;
  text: string;
  tone: "ok" | "error" | "warn";
}
interface FeedbackApi {
  confirm(o: ConfirmOptions): Promise<boolean>;
  toast(text: string, tone?: "ok" | "error" | "warn"): void;
}

const Ctx = createContext<FeedbackApi | null>(null);
export const useFeedback = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("FeedbackProvider tidak ditemukan");
  return c;
};

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const confirm = useCallback(
    (o: ConfirmOptions) => new Promise<boolean>((resolve) => setDialog({ ...o, resolve })),
    [],
  );
  const toast = useCallback((text: string, tone: "ok" | "error" | "warn" = "ok") => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const close = (v: boolean) => {
    dialog?.resolve(v);
    setDialog(null);
  };

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (dialog.resolve(false), setDialog(null));
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog]);

  return (
    <Ctx.Provider value={{ confirm, toast }}>
      {children}
      {dialog && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={() => close(false)}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="dlg-title"
            className="pop w-full max-w-md rounded-2xl border border-line bg-panel p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${dialog.danger ? "bg-danger/15 text-danger" : "bg-accent/15 text-accent"}`}>
                <AlertTriangle className="size-5" />
              </span>
              <div>
                <h2 id="dlg-title" className="font-display text-lg font-semibold">
                  {dialog.title}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">{dialog.message}</p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button autoFocus className="btn btn-ghost" onClick={() => close(false)}>
                Batal
              </button>
              <button className={`btn ${dialog.danger ? "btn-danger" : "btn-primary"}`} onClick={() => close(true)}>
                {dialog.confirmLabel ?? "Lanjutkan"}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pop pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border border-line bg-panel2 px-4 py-2.5 text-sm shadow-xl"
          >
            {t.tone === "ok" ? <CheckCircle2 className="size-4 shrink-0 text-accent" /> : t.tone === "warn" ? <AlertTriangle className="size-4 shrink-0 text-warn" /> : <X className="size-4 shrink-0 text-danger" />}
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
