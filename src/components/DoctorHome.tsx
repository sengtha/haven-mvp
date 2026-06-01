import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabaseClient";
import { useVault } from "../context/VaultProvider";
import { listSharedWithMe, writeTreatment } from "../services/records";
import { RecordCard } from "./RecordCard";
import type { DecryptedRecord, Profile } from "../types";

export function DoctorHome({
  profile,
  onProfileChange,
}: {
  profile: Profile;
  onProfileChange: (p: Profile) => void;
}) {
  const { identity } = useVault();
  const [records, setRecords] = useState<DecryptedRecord[]>([]);
  const [patients, setPatients] = useState<Record<string, Profile>>({});
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState(profile.display_name ?? "");

  const refresh = useCallback(async () => {
    if (!identity) return;
    setLoading(true);
    const recs = await listSharedWithMe(profile.id, identity);
    setRecords(recs);
    const ownerIds = [...new Set(recs.map((r) => r.owner_id))];
    if (ownerIds.length) {
      const { data } = await supabase.from("profiles").select("*").in("id", ownerIds);
      const map: Record<string, Profile> = {};
      (data as Profile[])?.forEach((p) => (map[p.id] = p));
      setPatients(map);
    }
    setLoading(false);
  }, [identity, profile.id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function saveProfile(verify: boolean) {
    const updates: Partial<Profile> = { display_name: name || profile.email };
    if (verify) updates.is_verified = true;
    await supabase.from("profiles").update(updates).eq("id", profile.id);
    onProfileChange({ ...profile, ...updates } as Profile);
  }

  const byPatient = records.reduce<Record<string, DecryptedRecord[]>>((acc, r) => {
    (acc[r.owner_id] ||= []).push(r);
    return acc;
  }, {});

  return (
    <div className="stack">
      <div className="card stack">
        <h3>Provider profile</h3>
        <div className="row">
          <span className={"pill " + (profile.is_verified ? "" : "amber")}>
            {profile.is_verified ? "✓ verified — patients can find you" : "not yet verified"}
          </span>
        </div>
        <input placeholder="Display name (e.g. Dr. Sok Dara)" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="row">
          <button className="ghost tiny" onClick={() => saveProfile(false)}>
            Save name
          </button>
          {!profile.is_verified && (
            <button className="tiny" onClick={() => saveProfile(true)}>
              Publish as verified (demo)
            </button>
          )}
        </div>
        <p className="muted small">
          In production a real authority vets the licence before flagging a doctor verified.
          Verification is the trust anchor that stops patients sealing records to an impostor.
        </p>
      </div>

      <h2>Shared with you</h2>
      {loading ? (
        <div className="card">Decrypting shared records…</div>
      ) : Object.keys(byPatient).length === 0 ? (
        <div className="list-empty">
          No active shares. When a patient shares records with you, they appear here until the
          grant expires.
        </div>
      ) : (
        Object.entries(byPatient).map(([patientId, recs]) => (
          <PatientPanel
            key={patientId}
            patient={patients[patientId]}
            records={recs}
            onWritten={refresh}
            doctorId={profile.id}
          />
        ))
      )}
    </div>
  );
}

function PatientPanel({
  patient,
  records,
  doctorId,
  onWritten,
}: {
  patient?: Profile;
  records: DecryptedRecord[];
  doctorId: string;
  onWritten: () => void;
}) {
  const { identity } = useVault();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    if (!identity || !patient?.identity_public_key) {
      setErr("Patient public key unavailable.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await writeTreatment(
        doctorId,
        identity,
        { id: patient.id, identity_public_key: patient.identity_public_key },
        { title: title.trim() || "Treatment note", body: body.trim() }
      );
      setTitle("");
      setBody("");
      setOpen(false);
      onWritten();
    } catch (e: any) {
      setErr(e.message ?? "Could not write the note.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card stack">
      <div className="row between">
        <h3>{patient?.display_name || patient?.email || "Patient"}</h3>
        <button className="ghost tiny" onClick={() => setOpen((o) => !o)}>
          {open ? "Cancel" : "Write treatment note"}
        </button>
      </div>

      {open && (
        <div className="card tinted-coral stack">
          <input placeholder="Title (e.g. Diagnosis)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea placeholder="Assessment, prescription, follow-up…" value={body} onChange={(e) => setBody(e.target.value)} />
          {err && <div className="error">{err}</div>}
          <button disabled={busy} onClick={submit}>
            {busy ? "Encrypting to patient…" : "Send to patient's record"}
          </button>
        </div>
      )}

      {records.map((r) => (
        <RecordCard key={r.id} record={r} />
      ))}
    </div>
  );
}
