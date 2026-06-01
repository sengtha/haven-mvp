// ============================================================================
// crypto.ts — the sharing layer that zk-vault-react does NOT provide.
//
// Model:
//   - Each user has an X25519 identity keypair. The PRIVATE key is encrypted
//     under the vault master key (see vault.ts) and stored as ciphertext.
//   - Each record gets its own random symmetric key (the "record key").
//   - The record payload is encrypted with the record key (secretbox / XSalsa20-Poly1305).
//   - The record key is "wrapped" by SEALING it to a recipient's public key
//     (crypto_box_seal). Anyone can seal to a public key without the owner's
//     involvement — which is exactly what makes doctor write-back possible.
//   - To share/revoke, you add/remove sealed copies of the record key. The
//     payload itself is never re-encrypted.
// ============================================================================
import _sodium from "libsodium-wrappers";

let sodium: typeof _sodium | null = null;

export async function initCrypto() {
  if (!sodium) {
    await _sodium.ready;
    sodium = _sodium;
  }
  return sodium;
}

function s() {
  if (!sodium) throw new Error("Crypto not initialised — call initCrypto() first.");
  return sodium;
}

export interface Keypair {
  publicKey: string; // base64
  privateKey: string; // base64
}

export interface SealedPayload {
  cipher: string; // base64
  nonce: string; // base64
}

// --- identity keys ---------------------------------------------------------
export function generateIdentityKeypair(): Keypair {
  const kp = s().crypto_box_keypair();
  return {
    publicKey: s().to_base64(kp.publicKey),
    privateKey: s().to_base64(kp.privateKey),
  };
}

// --- per-record symmetric key ----------------------------------------------
export function generateRecordKey(): Uint8Array {
  return s().randombytes_buf(s().crypto_secretbox_KEYBYTES);
}

// --- payload encryption (record key) ---------------------------------------
export function encryptPayload(data: unknown, recordKey: Uint8Array): SealedPayload {
  const nonce = s().randombytes_buf(s().crypto_secretbox_NONCEBYTES);
  const message = s().from_string(JSON.stringify(data));
  const cipher = s().crypto_secretbox_easy(message, nonce, recordKey);
  return { cipher: s().to_base64(cipher), nonce: s().to_base64(nonce) };
}

export function decryptPayload<T = unknown>(payload: SealedPayload, recordKey: Uint8Array): T {
  const cipher = s().from_base64(payload.cipher);
  const nonce = s().from_base64(payload.nonce);
  const opened = s().crypto_secretbox_open_easy(cipher, nonce, recordKey);
  return JSON.parse(s().to_string(opened)) as T;
}

// --- key wrapping (sealed box to a recipient's public key) -----------------
export function wrapKeyFor(recordKey: Uint8Array, recipientPublicKey: string): string {
  const sealed = s().crypto_box_seal(recordKey, s().from_base64(recipientPublicKey));
  return s().to_base64(sealed);
}

export function unwrapKey(
  wrappedKey: string,
  recipientPublicKey: string,
  recipientPrivateKey: string
): Uint8Array {
  return s().crypto_box_seal_open(
    s().from_base64(wrappedKey),
    s().from_base64(recipientPublicKey),
    s().from_base64(recipientPrivateKey)
  );
}
