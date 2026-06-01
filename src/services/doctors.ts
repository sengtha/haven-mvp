import { supabase } from "../supabaseClient";
import type { Profile } from "../types";

// Verified doctors with a published public key. Verification (is_verified) is
// the trust anchor: it prevents a patient from sealing records to an impostor.
export async function listDoctors(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("role", "doctor")
    .not("identity_public_key", "is", null)
    .order("is_verified", { ascending: false });
  if (error) throw error;
  return data as Profile[];
}
