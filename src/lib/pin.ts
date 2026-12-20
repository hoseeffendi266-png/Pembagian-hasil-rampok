/** Aturan PIN yang dipakai bersama oleh tampilan (keypad) dan server. Tidak ada rahasia di sini. */
export const PIN_LENGTH = 4;
export const MAX_ATTEMPTS = 5;

export const isValidPin = (pin: unknown): pin is string => typeof pin === "string" && /^\d{4}$/.test(pin);

/** PIN 4 digit hanya punya 10.000 kemungkinan; tolak yang paling mudah ditebak: 0000, 1111, 1234, 4321, 6789. */
export function isWeakPin(pin: string): boolean {
  if (!isValidPin(pin)) return true;
  const d = [...pin].map(Number);
  if (d.every((x) => x === d[0])) return true;
  const step = d[1] - d[0];
  return (step === 1 || step === -1) && d.every((x, i) => i === 0 || x - d[i - 1] === step);
}

export type PinAction = { type: "digit"; digit: string } | { type: "back" } | { type: "clear" };

/** Keadaan keypad: string digit, maksimal 4, hanya angka. */
export function pinReducer(state: string, action: PinAction): string {
  if (action.type === "clear") return "";
  if (action.type === "back") return state.slice(0, -1);
  if (!/^\d$/.test(action.digit) || state.length >= PIN_LENGTH) return state;
  return state + action.digit;
}

export const canContinue = (userId: string, pin: string, busy = false) => !!userId && isValidPin(pin) && !busy;

export const normalizeName = (name: string) => name.replace(/\s+/g, " ").trim();
export const isValidName = (name: string) => {
  const n = normalizeName(name);
  return n.length >= 2 && n.length <= 40 && !/[\u0000-\u001f<>]/.test(n);
};

/** Kode pemulihan: huruf besar/kecil dan tanda hubung diabaikan. */
export const normalizeRecoveryCode = (s: string) => s.toLowerCase().replace(/[^0-9a-f]/g, "");

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MESSAGES = {
  incorrect: "Incorrect PIN. Please try again.",
  pending: "Your account is waiting for Owner approval.",
  inactive: "This account is not active. Please contact the Owner.",
  noPin: "No PIN has been set for this account yet.",
  weak: "That PIN is too easy to guess. Avoid repeated digits and sequences such as 1111 or 1234.",
  badPin: "The PIN must be exactly 4 digits.",
  badName: "Enter a name of 2 to 40 characters.",
  nameTaken: "That name is already registered.",
  badProof: "The access code or recovery code is incorrect.",
  generic: "Something went wrong. Please try again.",
  notConfigured: "The login server is not configured yet. Please contact the Owner.",
} as const;
