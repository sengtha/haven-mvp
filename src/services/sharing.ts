import { supabase } from "../supabaseClient";
import { wrapKeyFor, unwrapKey } from "../lib/crypto";
import type { Identity } from "../context/VaultProvider";
import type { Grant, Profile } from "../types";

// Patient shares a set of records with a doctor until `expiresAt`.
// Each record's key is unwrapped locally and re-sealed to the doctor's pubkey.
export async function shareRecords(
  meId: string,
  identity: Identity,
  doctor: Pick<Profile, "id" | "identity_public_key">,
  recordIds: string[],
  expiresAt: Date
): Promise<Grant> {
  if (!doctor.identity_public_key) throw new Error("Doctor has no public key yet.");

  const { data: grant, error } = await supabase
    .from("grants")
    .insert({
      grantor_id: meId,
      grantee_id: doctor.id,
      expires_at: expiresAt.toISOString(),
      status: "active",
    })
    .select()
    .single();
  if (error) throw error;

  // Pull my own wrapped keys for the selected records.
  const { data: myKeys, error: keyErr } = await supabase
    .from("record_keys")
    .select("record_id, wrapped_key")
    .eq("recipient_id", meId)
    .in("record_id", recordIds);
  if (keyErr) throw keyErr;

  const rows = (myKeys as { record_id: string; wrapped_key: string }[]).map((k) => {
    const recordKey = unwrapKey(k.wrapped_key, identity.publicKey, identity.privateKey);
    return {
      record_id: k.record_id,
      recipient_id: doctor.id,
      grant_id: grant.id,
      wrapped_key: wrapKeyFor(recordKey, doctor.identity_public_key as string),
    };
  });

  if (rows.length > 0) {
    // upsert so re-sharing a record under a new grant replaces the stale copy
    const { error: insErr } = await supabase
      .from("record_keys")
      .upsert(rows, { onConflict: "record_id,recipient_id" });
    if (insErr) throw insErr;
  }
  return grant as Grant;
}

export async function listMyGrants(meId: string): Promise<(Grant & { grantee: Profile })[]> {
  const { data, error } = await supabase
    .from("grants")
    .select("*, grantee:grantee_id(*)")
    .eq("grantor_id", meId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as (Grant & { grantee: Profile })[];
}

export async function revokeGrant(grantId: string) {
  const { error } = await supabase.from("grants").update({ status: "revoked" }).eq("id", grantId);
  if (error) throw error;
}
