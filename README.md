# Haven — zero-knowledge health records (PWA)

A patient-controlled, end-to-end encrypted health record built with **Vite + React**, **Supabase** (untrusted store), and **libsodium**. Patients keep an encrypted daily journal, share selected records with a doctor for a limited time, and receive treatment notes written back into their record — all without the server ever seeing plaintext.

This scaffold builds and runs. It is a teaching/MVP foundation, not an audited production system — see **Security notes**.

## How it works

`zk-vault-react` solves the single-user vault (a master key, unlocked by PIN or passkey, that the server never sees). On top of it Haven adds a **public-key sharing layer** that the library doesn't provide:

- Every user has an **X25519 identity keypair**. The private key is encrypted under the vault master key and stored as ciphertext.
- Every record gets its own random **record key**; the payload is encrypted with it (`crypto_secretbox`).
- The record key is **sealed** (`crypto_box_seal`) to each authorized recipient's public key. Sharing = adding a sealed copy; revoking = removing it. The payload is never re-encrypted.
- **Expiry is enforced at the access layer** (Supabase Row Level Security on a `grants` table), not by cryptography. After `expires_at`, the server stops serving the ciphertext and the doctor's wrapped key. Anything already viewed cannot be clawed back — expiry blocks *future* access only.
- **Write-back** works because anyone can seal to a published public key: the doctor seals a treatment note to the patient's public key, and the patient unwraps it on next unlock.

```
src/lib/crypto.ts        sealed-box + secretbox helpers (the sharing layer)
src/lib/vault.ts         minimal PIN vault — REPLACE with real zk-vault-react
src/context/VaultProvider.tsx   holds the session key + identity in memory
src/services/            records, sharing, doctor directory
src/components/          auth, vault gate, patient & doctor screens
supabase/schema.sql      tables + RLS policies (the teeth behind expiry)
```

## Setup

1. **Create a Supabase project**, then run `supabase/schema.sql` in the SQL editor.
2. **Auth**: for quick local testing, disable "Confirm email" in Supabase Auth settings (or confirm via the inbox).
3. **Env**: copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. **Run**:
   ```bash
   npm install
   npm run dev
   ```
   WebCrypto/WebAuthn require a secure context, so use `localhost` or HTTPS.

## Try the full loop

1. Sign up as a patient, create a 6-digit PIN, add a couple of entries.
2. Open a second browser/profile, sign up as a second user, choose **Switch to doctor mode**, set a display name, and click **Publish as verified (demo)** so patients can find them.
3. Back as the patient: select records, **Share with doctor**, pick a duration. A QR confirms the handshake.
4. As the doctor: the shared records appear under **Shared with you**; **Write treatment note** back.
5. As the patient: the treatment note shows up in your timeline tagged "from doctor".
6. Revoke the grant (or let it expire) and confirm the doctor loses access.

## Swapping in the real vault

`src/lib/vault.ts` is a standards-based PIN envelope (PBKDF2 + AES-GCM) so the app runs out of the box, but it has no passkey support and isn't audited. For production, copy `src/zk-vault/` and `src/components/` from https://github.com/sengtha/zk-vault-react and wire its `encryptData` / `decryptData` / `sessionKey` (the API surface is the same) into `VaultProvider`. Its envelope columns already exist in the schema (`vault_envelope_pin`, `vault_pin_salt`, `vault_envelope_passkey`, `passkey_id`).

## Security notes (read before relying on this)

- **No recovery.** Lose the PIN (and passkey) and the data is unrecoverable, by design. For real health data, add an *opt-in* recovery path (printed recovery code or Shamir social recovery) and explain the trade-off to users.
- **Doctor identity is the trust anchor.** `is_verified` must be set by a real authority that checks credentials; otherwise a patient could seal records to an impostor's key. The demo self-verify button is for testing only.
- **Metadata is visible.** The server sees who shares with whom, when, and record sizes — even though contents are encrypted. Minimize and document this.
- **Profiles are world-readable to authenticated users** in this scaffold (so public keys are discoverable). In production expose only non-sensitive columns via a view to avoid leaking email.
- **Offline.** The PWA shell is cached for offline use; full offline-first record sync (IndexedDB outbox + background sync) is the natural next step and is not yet implemented.
