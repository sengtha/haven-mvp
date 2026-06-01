import { supabase } from "../supabaseClient";
import {
  generateRecordKey,
  encryptPayload,
  decryptPayload,
  wrapKeyFor,
  unwrapKey,
} from "../lib/crypto";
import type { Identity } from "../context/VaultProvider";
import type { DecryptedRecord, HealthRecord, RecordPayload } from "../types";

interface KeyRow {
  record_id: string;
  wrapped_key: string;
}

// Fetch records + my wrapped keys, then unwrap + decrypt each payload locally.
async function hydrate(
  records: HealthRecord[],
  meId: string,
  identity: Identity
): Promise<DecryptedRecord[]> {
  if (records.length === 0) return [];
  const ids = records.map((r) => r.id);
  const { data: keys, error } = await supabase
    .from("record_keys")
    .select("record_id, wrapped_key")
    .eq("recipient_id", meId)
    .in("record_id", ids);
  if (error) throw error;

  const keyByRecord = new Map<string, string>();
  (keys as KeyRow[]).forEach((k) => keyByRecord.set(k.record_id, k.wrapped_key));

  const out: DecryptedRecord[] = [];
  for (const r of records) {
    const wrapped = keyByRecord.get(r.id);
    if (!wrapped) continue; // no key addressed to me (or grant expired)
    try {
      const recordKey = unwrapKey(wrapped, identity.publicKey, identity.privateKey);
      const payload = decryptPayload<RecordPayload>(
        { cipher: (r as any).cipher, nonce: (r as any).nonce },
        recordKey
      );
      out.push({ ...r, payload, authoredByMe: r.author_id === meId });
    } catch {
      // undecryptable (corrupt / not really ours) — skip rather than crash
    }
  }
  return out;
}

// --- patient: create a daily entry -----------------------------------------
export async function createDailyRecord(
  meId: string,
  identity: Identity,
  payload: RecordPayload
) {
  const recordKey = generateRecordKey();
  const { cipher, nonce } = encryptPayload(payload, recordKey);

  const { data: rec, error } = await supabase
    .from("records")
    .insert({ owner_id: meId, author_id: meId, record_type: "daily", cipher, nonce })
    .select()
    .single();
  if (error) throw error;

  const wrapped = wrapKeyFor(recordKey, identity.publicKey);
  const { error: keyErr } = await supabase
    .from("record_keys")
    .insert({ record_id: rec.id, recipient_id: meId, grant_id: null, wrapped_key: wrapped });
  if (keyErr) throw keyErr;
  return rec.id as string;
}

// --- patient: list my own records (daily + treatment notes written to me) ---
export async function listMyRecords(meId: string, identity: Identity) {
  const { data, error } = await supabase
    .from("records")
    .select("*")
    .eq("owner_id", meId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return hydrate(data as HealthRecord[], meId, identity);
}

// --- doctor: list records patients have shared with me ----------------------
export async function listSharedWithMe(meId: string, identity: Identity) {
  // RLS only returns rows under a live grant; filter out my own authored copies.
  const { data, error } = await supabase
    .from("records")
    .select("*")
    .neq("owner_id", meId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const decrypted = await hydrate(data as HealthRecord[], meId, identity);
  return decrypted.filter((r) => !r.authoredByMe);
}

// --- doctor: write a treatment note back to a patient -----------------------
export async function writeTreatment(
  meId: string,
  identity: Identity,
  patient: { id: string; identity_public_key: string },
  payload: RecordPayload
) {
  const recordKey = generateRecordKey();
  const { cipher, nonce } = encryptPayload(payload, recordKey);

  const { data: rec, error } = await supabase
    .from("records")
    .insert({
      owner_id: patient.id,
      author_id: meId,
      record_type: "treatment",
      cipher,
      nonce,
    })
    .select()
    .single();
  if (error) throw error;

  // Seal the key to the patient (so they can read it) and to myself (a copy).
  const rows = [
    {
      record_id: rec.id,
      recipient_id: patient.id,
      grant_id: null,
      wrapped_key: wrapKeyFor(recordKey, patient.identity_public_key),
    },
    {
      record_id: rec.id,
      recipient_id: meId,
      grant_id: null,
      wrapped_key: wrapKeyFor(recordKey, identity.publicKey),
    },
  ];
  const { error: keyErr } = await supabase.from("record_keys").insert(rows);
  if (keyErr) throw keyErr;
  return rec.id as string;
}
