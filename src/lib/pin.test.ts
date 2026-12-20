import assert from "node:assert/strict";
import { test } from "node:test";
import { canContinue, isValidName, isValidPin, isWeakPin, normalizeRecoveryCode, pinReducer } from "./pin";
import { DUMMY_HASH, hashPin, sha256Hex, verifyPin } from "./pin-hash";

const PEPPER = "pepper-rahasia-untuk-uji-minimal-24-karakter";

test("keypad: maksimal 4 digit, hanya angka, backspace menghapus yang terakhir", () => {
  let s = "";
  for (const d of "12345678") s = pinReducer(s, { type: "digit", digit: d });
  assert.equal(s, "1234");
  assert.equal(pinReducer(s, { type: "digit", digit: "9" }), "1234");
  assert.equal(pinReducer("12", { type: "digit", digit: "a" }), "12");
  assert.equal(pinReducer("12", { type: "digit", digit: "55" }), "12");
  assert.equal(pinReducer("123", { type: "back" }), "12");
  assert.equal(pinReducer("", { type: "back" }), "");
  assert.equal(pinReducer("1234", { type: "clear" }), "");
});

test("Continue aktif hanya bila username dipilih dan PIN lengkap", () => {
  assert.equal(canContinue("", "1234"), false);
  assert.equal(canContinue("u1", "123"), false);
  assert.equal(canContinue("u1", "1234"), true);
  assert.equal(canContinue("u1", "1234", true), false);
});

test("format PIN: tepat 4 digit", () => {
  for (const ok of ["0000", "1234", "9876"]) assert.ok(isValidPin(ok));
  for (const bad of ["123", "12345", "12a4", "", " 123", 1234, null, undefined]) assert.ok(!isValidPin(bad));
});

test("PIN lemah ditolak", () => {
  for (const w of ["0000", "1111", "9999", "1234", "2345", "6789", "4321", "9876", "3210"]) assert.ok(isWeakPin(w), w);
  for (const s of ["1357", "2580", "1590", "4829", "7391", "0123".replace("0123", "0124")]) assert.ok(!isWeakPin(s), s);
});

test("nama dan kode pemulihan", () => {
  assert.ok(isValidName("Mario"));
  assert.ok(!isValidName("A") && !isValidName("x".repeat(41)) && !isValidName("<b>") && !isValidName("   "));
  assert.equal(normalizeRecoveryCode("AB12-cd34-EF56-7890"), "ab12cd34ef567890");
});

test("hash PIN: bukan polos, berbeda tiap salt, benar-salah terverifikasi", async () => {
  const h1 = await hashPin("4829", PEPPER);
  const h2 = await hashPin("4829", PEPPER);
  assert.notEqual(h1, h2, "salt acak");
  assert.ok(!h1.includes("4829"));
  assert.ok(h1.startsWith("s1$") && h1.split("$").length === 3);
  assert.equal(await verifyPin("4829", h1, PEPPER), true);
  assert.equal(await verifyPin("4828", h1, PEPPER), false);
  assert.equal(await verifyPin("4829", h1, PEPPER + "x"), false, "pepper berbeda = hash tidak cocok");
});

test("hash rusak atau tiruan tidak pernah lolos", async () => {
  for (const bad of [null, undefined, "", "x", "s1$a$b", "s2$AAAA$BBBB", "s1$hash$palsu", DUMMY_HASH]) assert.equal(await verifyPin("0000", bad as string, PEPPER), false);
});

test("sha256 kode pemulihan sama dengan sha256 di SQL (hex huruf kecil, 64 karakter)", () => {
  assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
