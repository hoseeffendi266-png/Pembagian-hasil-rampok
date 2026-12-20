import { NextResponse } from "next/server";
import { clientIp, realDeps } from "./pin-deps";
import { MESSAGES } from "./pin";
import type { Deps, Out } from "./pin-server";

const NO_STORE = { "Cache-Control": "no-store" };

/** Pembungkus tipis route API: cek asal permintaan, konfigurasi, dan ukuran isi. Logikanya ada di pin-server.ts. */
export async function handle(req: Request, run: (d: Deps, body: Record<string, unknown>, ip: string | null) => Promise<Out>, opts: { post: boolean }) {
  const origin = req.headers.get("origin");
  if (opts.post && origin && new URL(origin).host !== req.headers.get("host")) {
    return NextResponse.json({ ok: false, error: "origin", message: MESSAGES.generic }, { status: 403, headers: NO_STORE });
  }
  const d = realDeps();
  if (!d) return NextResponse.json({ ok: false, error: "not_configured", message: MESSAGES.notConfigured }, { status: 503, headers: NO_STORE });
  let body: Record<string, unknown> = {};
  if (opts.post) {
    const text = await req.text();
    if (text.length > 2048) return NextResponse.json({ ok: false, error: "invalid", message: MESSAGES.generic }, { status: 413, headers: NO_STORE });
    try {
      const parsed: unknown = JSON.parse(text || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ ok: false, error: "invalid", message: MESSAGES.generic }, { status: 400, headers: NO_STORE });
    }
  }
  try {
    const r = await run(d, body, clientIp(req.headers));
    return NextResponse.json(r.body, { status: r.status, headers: NO_STORE });
  } catch (e) {
    console.error("[pin] route error:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, error: "server", message: MESSAGES.generic }, { status: 500, headers: NO_STORE });
  }
}
