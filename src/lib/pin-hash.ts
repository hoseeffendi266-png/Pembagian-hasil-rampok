import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";

/**
 * Hash PIN (khusus server). PIN dikunci dua lapis:
 *  1) HMAC-SHA256 dengan "pepper" rahasia (env server). Tanpa pepper, isi database saja tidak cukup untuk menebak PIN.
 *  2) scrypt dengan salt acak per akun (membuat tiap tebakan mahal).
 */
const N = 16384;
const KEYLEN = 32;

const scrypt = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scryptCb(pw, salt, KEYLEN, { N, r: 8, p: 1 }, (e, k) => (e ? reject(e) : resolve(k))));

const prehash = (pin: string, pepper: string) => createHmac("sha256", pepper).update(pin).digest("hex");

export async function hashPin(pin: string, pepper: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(prehash(pin, pepper), salt);
  return `s1$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPin(pin: string, stored: string | null | undefined, pepper: string): Promise<boolean> {
  const parts = (stored ?? "").split("$");
  if (parts.length !== 3 || parts[0] !== "s1") return false;
  try {
    const salt = Buffer.from(parts[1], "base64");
    const expected = Buffer.from(parts[2], "base64");
    if (salt.length !== 16 || expected.length !== KEYLEN) return false;
    const got = await scrypt(prehash(pin, pepper), salt);
    return timingSafeEqual(got, expected);
  } catch {
    return false;
  }
}

export const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");

/** Hash tiruan: dipakai agar waktu respons akun yang tidak ada mirip dengan akun yang ada. */
export const DUMMY_HASH = "s1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
