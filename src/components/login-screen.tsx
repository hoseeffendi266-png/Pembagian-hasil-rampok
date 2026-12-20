"use client";

import { ArrowLeft, Moon, ShieldCheck, Sun } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Keypad, PinDots, usePinInput } from "@/components/pin-keypad";
import { MESSAGES, canContinue, isValidName, isValidPin, isWeakPin, normalizeName } from "@/lib/pin";
import { supabase } from "@/lib/supabase";

type User = { id: string; name: string; hasPin: boolean };
type View = "login" | "setup" | "register" | "registered";
type Reply = { ok?: boolean; message?: string; error?: string; session?: { access_token: string; refresh_token: string }; users?: User[] };

async function api(path: string, body?: unknown): Promise<{ status: number; data: Reply }> {
  try {
    const res = await fetch(path, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, data: (await res.json().catch(() => ({}))) as Reply };
  } catch {
    return { status: 0, data: { message: "Cannot reach the server. Check your connection." } };
  }
}

/* ---------- tema terang/gelap ---------- */
const THEME_KEY = "rampokan:login-theme";
function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.loginTheme === "dark"), []);
  const set = (d: boolean) => {
    setDark(d);
    if (d) document.documentElement.dataset.loginTheme = "dark";
    else delete document.documentElement.dataset.loginTheme;
    try {
      localStorage.setItem(THEME_KEY, d ? "dark" : "light");
    } catch {
      /* penyimpanan diblokir: tema hanya berlaku di sesi ini */
    }
  };
  const btn = (on: boolean) => `inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors ${on ? "bg-[var(--lg-accent)] text-[var(--lg-on-accent)]" : "text-[var(--lg-muted)] hover:text-[var(--lg-text)]"}`;
  return (
    <div className="mx-auto flex w-fit gap-1 rounded-full border border-[var(--lg-border)] bg-[var(--lg-card)] p-1" role="group" aria-label="Tema tampilan">
      <button type="button" className={btn(!dark)} aria-pressed={!dark} onClick={() => set(false)}>
        <Sun className="size-4" aria-hidden="true" /> Light Mode
      </button>
      <button type="button" className={btn(dark)} aria-pressed={dark} onClick={() => set(true)}>
        <Moon className="size-4" aria-hidden="true" /> Dark Mode
      </button>
    </div>
  );
}

/** Kartu putih + header ungu. Nama dan logo aplikasi dipertahankan. */
export function LoginShell({ children, title = "WELCOME BACK", subtitle = "Choose your name, then enter your PIN." }: { children: ReactNode; title?: string; subtitle?: string }) {
  return (
    <main className="login-root grid min-h-dvh place-items-center overflow-x-hidden p-4">
      <div className="grid w-full max-w-[24rem] gap-5">
        <section className="overflow-hidden rounded-[1.75rem] bg-[var(--lg-card)] shadow-[0_30px_60px_-30px_rgba(60,30,160,0.45)]">
          <header className="bg-gradient-to-br from-[var(--lg-head1)] to-[var(--lg-head2)] px-6 pb-7 pt-5 text-center text-white max-[380px]:pb-5 [@media(max-height:700px)]:pb-5">
            <div className="flex items-center justify-center gap-2 text-sm font-semibold tracking-wide opacity-95">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/logo.svg" alt="" width={24} height={24} className="size-6 rounded-md" />
              Bagi Rampokan
            </div>
            <span className="mx-auto mt-4 grid size-14 place-items-center rounded-full bg-white/20 ring-1 ring-white/40 [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:size-11">
              <ShieldCheck className="size-7" aria-hidden="true" />
            </span>
            <h1 className="mt-3 text-xl font-bold tracking-[0.12em]">{title}</h1>
            <p className="mt-1 text-sm text-white/85">{subtitle}</p>
          </header>
          <div className="grid gap-4 p-6 max-[380px]:p-4">{children}</div>
        </section>
        <ThemeToggle />
      </div>
    </main>
  );
}

const fieldCls = "w-full rounded-xl border border-[var(--lg-border)] bg-[var(--lg-field)] px-3.5 py-3 text-sm text-[var(--lg-text)] outline-none transition-colors placeholder:text-[var(--lg-muted)] focus:border-[var(--lg-accent)] focus:ring-2 focus:ring-[var(--lg-accent)]/25";
const labelCls = "mb-1.5 block text-sm font-medium text-[var(--lg-muted)]";
const primary = "inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--lg-accent)] px-4 text-base font-semibold text-[var(--lg-on-accent)] transition-colors hover:bg-[var(--lg-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40";
const ghost = "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--lg-border)] px-4 text-sm font-medium text-[var(--lg-text)] transition-colors hover:bg-[var(--lg-key)] disabled:opacity-40";
const link = "cursor-pointer text-sm font-medium text-[var(--lg-accent)] underline-offset-2 hover:underline";

function ErrorLine({ text }: { text: string }) {
  return (
    <p role="alert" className="min-h-5 text-center text-sm font-medium text-[var(--lg-danger)]">
      {text}
    </p>
  );
}

/** Membuat PIN baru: ketik, lalu konfirmasi. Dipakai registrasi dan pengaturan PIN pertama. */
function useNewPin(active: boolean) {
  const [step, setStep] = useState<"create" | "confirm">("create");
  const [first, setFirst] = useState("");
  const [err, setErr] = useState("");
  const [shake, setShake] = useState(0);
  const { pin, dispatch } = usePinInput(active);
  const next = (): { done: true; pin: string } | { done: false } => {
    if (step === "create") {
      if (!isValidPin(pin)) return { done: false };
      if (isWeakPin(pin)) {
        setErr(MESSAGES.weak);
        setShake((n) => n + 1);
        dispatch({ type: "clear" });
        return { done: false };
      }
      setFirst(pin);
      setStep("confirm");
      setErr("");
      dispatch({ type: "clear" });
      return { done: false };
    }
    if (pin !== first) {
      setErr("The PINs do not match. Please start again.");
      setShake((n) => n + 1);
      setStep("create");
      setFirst("");
      dispatch({ type: "clear" });
      return { done: false };
    }
    return { done: true, pin };
  };
  const reset = () => {
    setStep("create");
    setFirst("");
    setErr("");
    dispatch({ type: "clear" });
  };
  return { step, pin, dispatch, err, setErr, shake, next, reset };
}

export function LoginScreen({ onSuccess }: { onSuccess: () => void | Promise<void> }) {
  const [view, setView] = useState<View>("login");
  const [users, setUsers] = useState<User[] | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [userId, setUserId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const [proof, setProof] = useState("");
  const [name, setName] = useState("");

  const loadUsers = useCallback(async () => {
    const r = await api("/api/auth/users");
    if (r.data.ok && r.data.users) {
      setUsers(r.data.users);
      setLoadErr("");
    } else {
      setUsers([]);
      setLoadErr(r.data.message ?? MESSAGES.generic);
    }
  }, []);
  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const user = users?.find((u) => u.id === userId);
  const loginActive = view === "login" && !!user?.hasPin && !busy;
  const submitLogin = useRef<() => void>(() => undefined);
  const login = usePinInput(loginActive, () => submitLogin.current());
  const creating = useNewPin(view === "setup" || view === "register");

  const finishWithSession = async (s: NonNullable<Reply["session"]>) => {
    const { error: e } = await supabase!.auth.setSession(s);
    if (e) return setError(MESSAGES.generic);
    await onSuccess();
  };

  const doLogin = async () => {
    if (!canContinue(userId, login.pin, busy)) return;
    setBusy(true);
    setError("");
    const r = await api("/api/auth/login", { userId, pin: login.pin });
    if (r.data.ok && r.data.session) {
      login.dispatch({ type: "clear" });
      await finishWithSession(r.data.session);
    } else {
      setError(r.data.message ?? MESSAGES.generic);
      setShake((n) => n + 1);
      login.dispatch({ type: "clear" });
      if (r.data.error === "no_pin") void loadUsers();
    }
    setBusy(false);
  };
  submitLogin.current = doLogin;

  const goto = (v: View) => {
    setView(v);
    setError("");
    setProof("");
    creating.reset();
    login.dispatch({ type: "clear" });
  };

  const doSetup = async () => {
    const n = creating.next();
    if (!n.done) return;
    setBusy(true);
    setError("");
    const r = await api("/api/auth/setup", { userId, proof, pin: n.pin });
    if (r.data.ok && r.data.session) {
      creating.reset();
      await finishWithSession(r.data.session);
    } else {
      setError(r.data.message ?? MESSAGES.generic);
      creating.reset();
    }
    setBusy(false);
  };

  const doRegister = async () => {
    const n = creating.next();
    if (!n.done) return;
    setBusy(true);
    setError("");
    const r = await api("/api/auth/register", { name: normalizeName(name), pin: n.pin });
    if (r.data.ok) {
      creating.reset();
      setView("registered");
      void loadUsers();
    } else {
      setError(r.data.message ?? MESSAGES.generic);
      creating.reset();
    }
    setBusy(false);
  };

  const select = (
    <div>
      <label htmlFor="username" className={labelCls}>
        Select Username
      </label>
      <select id="username" className={fieldCls} value={userId} disabled={busy || users === null} onChange={(e) => { setUserId(e.target.value); setError(""); login.dispatch({ type: "clear" }); }}>
        <option value="">{users === null ? "Loading…" : "Choose your name"}</option>
        {users?.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
            {u.hasPin ? "" : "  (set PIN first)"}
          </option>
        ))}
      </select>
    </div>
  );

  /* ---------- registrasi berhasil ---------- */
  if (view === "registered")
    return (
      <LoginShell title="ALL SET" subtitle="Your account was created.">
        <p className="text-center text-sm text-[var(--lg-text)]">Waiting for Owner approval. You can log in after the Owner approves your account and assigns a role.</p>
        <button className={primary} onClick={() => goto("login")}>
          Back to login
        </button>
      </LoginShell>
    );

  /* ---------- registrasi / atur PIN pertama ---------- */
  if (view === "register" || view === "setup") {
    const isReg = view === "register";
    const ready = isReg ? isValidName(name) : !!userId && !!proof.trim();
    const pinReady = isValidPin(creating.pin);
    const submit = isReg ? doRegister : doSetup;
    return (
      <LoginShell title={isReg ? "CREATE ACCOUNT" : "SET YOUR PIN"} subtitle={isReg ? "Enter your name and create a 4-digit PIN." : "Verify it is you, then create a new PIN."}>
        {isReg ? (
          <div>
            <label htmlFor="reg-name" className={labelCls}>
              Your name
            </label>
            <input id="reg-name" className={fieldCls} maxLength={40} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mario" />
          </div>
        ) : (
          <>
            {select}
            <div>
              <label htmlFor="proof" className={labelCls}>
                Access code or recovery code
              </label>
              <input id="proof" type="password" className={fieldCls} autoComplete="off" maxLength={128} value={proof} onChange={(e) => setProof(e.target.value)} />
              <p className="mt-1.5 text-xs text-[var(--lg-muted)]">Use your old access code, or the recovery code the Owner gave you.</p>
            </div>
          </>
        )}
        <p className="text-center text-sm font-medium text-[var(--lg-text)]">{creating.step === "create" ? "Create a 4-digit PIN" : "Confirm your PIN"}</p>
        <PinDots key={creating.shake} length={creating.pin.length} error={!!creating.err || !!error} />
        <Keypad onDigit={(d) => creating.dispatch({ type: "digit", digit: d })} onBack={() => creating.dispatch({ type: "back" })} disabled={busy} />
        <ErrorLine text={creating.err || error} />
        <button className={primary} disabled={!ready || !pinReady || busy} onClick={submit}>
          {busy ? "Please wait…" : creating.step === "create" ? "Continue" : isReg ? "Create account" : "Save PIN and log in"}
        </button>
        {creating.step === "confirm" && (
          <button className={link} onClick={creating.reset}>
            Start over
          </button>
        )}
        <button className={`${ghost} gap-1.5`} onClick={() => goto("login")}>
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to login
        </button>
      </LoginShell>
    );
  }

  /* ---------- login ---------- */
  return (
    <LoginShell>
      {select}
      {loadErr && <p role="alert" className="text-center text-sm text-[var(--lg-danger)]">{loadErr}</p>}
      {user && !user.hasPin ? (
        <div className="grid gap-3 rounded-xl bg-[var(--lg-key)] p-4 text-center text-sm text-[var(--lg-text)]">
          <p>{user.name}, you have not set a PIN yet.</p>
          <button className={primary} onClick={() => goto("setup")}>
            Set my PIN
          </button>
        </div>
      ) : (
        <>
          <PinDots key={shake} length={login.pin.length} error={!!error} />
          <Keypad onDigit={(d) => login.dispatch({ type: "digit", digit: d })} onBack={() => login.dispatch({ type: "back" })} disabled={busy || !userId} />
          <ErrorLine text={error} />
          <button className={primary} disabled={!canContinue(userId, login.pin, busy)} onClick={doLogin}>
            {busy ? "Checking…" : "Continue"}
          </button>
        </>
      )}
      <div className="flex items-center justify-between gap-3">
        <button className={link} onClick={() => goto("register")}>
          Register
        </button>
        <button className={link} onClick={() => goto("setup")}>
          Forgot PIN?
        </button>
      </div>
    </LoginShell>
  );
}
