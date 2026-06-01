import type { CipherBlob } from "./lib/vault";

export type Role = "patient" | "doctor";

export interface Profile {
  id: string;
  email: string | null;
  role: Role;
  display_name: string | null;
  identity_public_key: string | null;
  identity_private_key_enc: CipherBlob | null;
  is_verified: boolean;
  vault_envelope_pin: string | null;
  vault_pin_salt: string | null;
}

export type RecordType = "daily" | "treatment";

// The decrypted shape of a record payload (extend freely).
export interface RecordPayload {
  title: string;
  body: string;
  // daily entries may carry vitals; treatment notes carry diagnosis/plan
  vitals?: { key: string; value: string }[];
}

export interface HealthRecord {
  id: string;
  owner_id: string;
  author_id: string;
  record_type: RecordType;
  created_at: string;
}

// A record joined with its decrypted payload for display.
export interface DecryptedRecord extends HealthRecord {
  payload: RecordPayload;
  authoredByMe: boolean;
}

export interface Grant {
  id: string;
  grantor_id: string;
  grantee_id: string;
  expires_at: string;
  status: "active" | "revoked";
  created_at: string;
}
