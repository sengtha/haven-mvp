import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useVault } from "../context/VaultProvider";
import { listDoctors } from "../services/doctors";
import { shareRecords } from "../services/sharing";
import type { Grant, Profile } from "../types";

const DURATIONS = [
  { label: "1 hour", ms: 60 * 60 * 1000 },
  { label: "24 hours", ms: 24 * 60 * 60 * 1000 },
  { label: "7 days", ms: 7 * 24 * 60 * 60 * 1000 },
];

export function ShareDialog({
  meId,
  recordIds,
  onClose,
}: {
  meId: string;
  recordIds: string[];
  onClose: () => void;
}) {
  const { identity } = useVault();
  const [doctors, setDoctors] = useState<Profile[]>([]);
  const [doctorId, setDoctorId] = useState("");
  const [durIdx, setDurIdx] = useState(1);
  const [busy, setBusy] = useState(false);
  const [grant, setGrant] = useState<Grant | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    listDoctors().then(setDoctors).catch((e) => setErr(e.message));
  }, []);

  async function go() {
    const doctor = doctors.find((d) => d.id === doctorId);
    if (!doctor || !identity) return;
    setBusy(true);
    setErr(null);
    try {
      const expires = new Date(Date.now() + DURATIONS[durIdx].ms);
      const g = await shareRecords(meId, identity, doctor, recordIds, expires);
      setGrant(g);
    } catch (e: any) {
      setErr(e.message ?? "Could not create the share.");
    } finally {
      setBusy(false);
    }
  }

  // The QR encodes a pointer to the grant. The doctor's app already pulls the
  // (encrypted) records via RLS; scanning is the in-clinic handshake.
  const qrValue = grant
    ? JSON.stringify({ t: "haven.grant", grant: grant.id, by: meId })
    : "";

  return (
    <div className="card tinted-teal stack">
      {!grant ? (
        <>
          <div className="row between">
            <h3>Share {recordIds.length} record(s)</h3>
            <button className="ghost tiny" onClick={onClose}>
              Close
            </button>
          </div>
          <div>
            <label>Choose a verified doctor</label>
            <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">Select…</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.display_name || d.email} {d.is_verified ? "✓ verified" : "(unverified)"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Access expires after</label>
            <div className="tabs">
              {DURATIONS.map((d, i) => (
                <button
                  key={d.label}
                  className={i === durIdx ? "active" : ""}
                  onClick={() => setDurIdx(i)}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
          {err && <div className="error">{err}</div>}
          <button disabled={busy || !doctorId} onClick={go}>
            {busy ? "Sealing keys…" : "Create secure share"}
          </button>
          <p className="muted small">
            The doctor can read these records until the timer expires, then access is cut off
            automatically. Anything they already viewed can't be un-seen — expiry blocks future
            access only.
          </p>
        </>
      ) : (
        <>
          <div className="row between">
            <h3>Share ready</h3>
            <button className="ghost tiny" onClick={onClose}>
              Done
            </button>
          </div>
          <div className="qr-wrap">
            <QRCodeSVG value={qrValue} size={180} />
          </div>
          <p className="muted small">
            Show this to your doctor to confirm the handshake, or it's already waiting in their
            Haven app. Expires {new Date(grant.expires_at).toLocaleString()}.
          </p>
        </>
      )}
    </div>
  );
}
