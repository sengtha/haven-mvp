// ============================================================================
// vault.ts — a minimal, standards-based stand-in for zk-vault-react's PIN
// envelope, so this scaffold runs end-to-end out of the box.
//
//   >> REPLACE THIS with the real library for production. <<
//   Copy `src/zk-vault/` + `src/components/` from
//   https://github.com/sengtha/zk-vault-react into this project. That gives you
//   the audited dual-envelope scheme (PIN *and* WebAuthn/passkey) plus the
//   drop-in Setup/Unlock/Settings UI. This file matches its documented API
//   (`encryptData` / `decryptData` / a `sessionKey`) so swapping is mechanical.
//
// What it does (PIN envelope, identical in shape to the real one):
//   1. master key  = random 256-bit AES-GCM key  (this is the `sessionKey`)
//   2. KEK         = PBKDF2(pin, salt)            (never stored)
//   3. envelope    = AES-GCM(masterKey, KEK)      (stored; ciphertext only)
//   Unlock derives the KEK from the PIN and unwraps the envelope in-browser.
//   The server only ever sees the envelope + salt.
// ============================================================================

const PBKDF2_ITERATIONS = 210_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (buf: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)));
const unb64 = (str: string): Uint8Array =>
  Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
// WebCrypto wants ArrayBuffer-backed views; coerce for TS lib strictness.
const bs = (u: Uint8Array): BufferSource => u as unknown as BufferSource;

export interface CipherBlob {
  cipher: string; // base64
  iv: string; // base64
}

async function deriveKEK(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: bs(salt), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"]
  );
}

export interface PinEnvelope {
  envelope: string; // base64 wrapped master key
  salt: string; // base64
}

// Called at vault setup: create the master key and wrap it under the PIN.
export async function createPinEnvelope(pin: string): Promise<{
  envelope: PinEnvelope;
  sessionKey: CryptoKey;
}> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const kek = await deriveKEK(pin, salt);
  const sessionKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const wrapped = await crypto.subtle.wrapKey("raw", sessionKey, kek, {
    name: "AES-GCM",
    iv: bs(iv),
  });
  const combined = new Uint8Array(iv.length + wrapped.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(wrapped), iv.length);
  return { envelope: { envelope: b64(combined), salt: b64(salt) }, sessionKey };
}

// Called at unlock: derive the KEK from the PIN and recover the master key.
export async function unlockVault(pin: string, env: PinEnvelope): Promise<CryptoKey> {
  const salt = unb64(env.salt);
  const combined = unb64(env.envelope);
  const iv = combined.slice(0, 12);
  const wrapped = combined.slice(12);
  const kek = await deriveKEK(pin, salt);
  return crypto.subtle.unwrapKey(
    "raw",
    bs(wrapped),
    kek,
    { name: "AES-GCM", iv: bs(iv) },
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
}

// zk-vault-react compatible payload helpers (used here to protect the identity
// private key under the master key).
export async function encryptData(data: unknown, sessionKey: CryptoKey): Promise<CipherBlob> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: bs(iv) },
    sessionKey,
    bs(enc.encode(JSON.stringify(data)))
  );
  return { cipher: b64(cipher), iv: b64(iv) };
}

export async function decryptData<T = unknown>(
  blob: CipherBlob,
  sessionKey: CryptoKey
): Promise<T> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bs(unb64(blob.iv)) },
    sessionKey,
    bs(unb64(blob.cipher))
  );
  return JSON.parse(dec.decode(plain)) as T;
}
