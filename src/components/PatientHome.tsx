import { useCallback, useEffect, useState } from "react";
import { useVault } from "../context/VaultProvider";
import { createDailyRecord, listMyRecords } from "../services/records";
import { listMyGrants, revokeGrant } from "../services/sharing";
import { RecordCard } from "./RecordCard";
import { ShareDialog } from "./ShareDialog";
import type { DecryptedRecord, Grant, Profile } from "../types";

export function PatientHome({
  profile,
  setRole,
}: {
  profile: Profile;
  setRole: (r: "patient" | "doctor") => void;
}) {
  const { identity } = useVault();
  const [tab, setTab] = useState<"records" | "shares">("records");
  const [records, setRecords] = useState<DecryptedRecord[]>([]);
  const [grants, setGrants] = useState<(Grant & { grantee: Profile })[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [sharing, setSharing] = useState(false);

  // new-record form
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [bp, setBp] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!identity) return;
    setLoading(true);
    const [recs, grs] = await Promise.all([
      listMyRecords(profile.id, identity),
      listMyGrants(profile.id),
    ]);
    setRecords(recs);
    setGrants(grs);
    setLoading(false);
  }, [identity, profile.id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function addRecord() {
    if (!identity || !title.trim()) return;
    setBusy(true);
    try {
      await createDailyRecord(profile.id, identity, {
        title: title.trim(),
        body: body.trim(),
        vitals: bp.trim() ? [{ key: "BP", value: bp.trim() }] : [],
      });
      setTitle("");
      setBody("");
      setBp("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  return (
    <div className="stack">
      <div className="tabs">
        <button className={tab === "records" ? "active" : ""} onClick={() => setTab("records")}>
          My records
        </button>
        <button className={tab === "shares" ? "active" : ""} onClick={() => setTab("shares")}>
          Shared access ({grants.filter((g) => g.status === "active").length})
        </button>
      </div>

      {tab === "records" && (
        <>
          <div className="card stack">
            <h3>New entry</h3>
            <input placeholder="Title (e.g. Morning check-up)" value={title} onChange={(e) => setTitle(e.target.value)} />
            <textarea placeholder="How are you feeling? Symptoms, notes…" value={body} onChange={(e) => setBody(e.target.value)} />
            <input placeholder="Blood pressure (optional, e.g. 120/80)" value={bp} onChange={(e) => setBp(e.target.value)} />
            <button disabled={busy || !title.trim()} onClick={addRecord}>
              {busy ? "Encrypting…" : "Save encrypted entry"}
            </button>
          </div>

          {selected.length > 0 && !sharing && (
            <div className="row between card tinted-teal">
              <span>{selected.length} selected</span>
              <div className="row">
                <button className="ghost tiny" onClick={() => setSelected([])}>
                  Clear
                </button>
                <button className="tiny" onClick={() => setSharing(true)}>
                  Share with doctor
                </button>
              </div>
            </div>
          )}

          {sharing && (
            <ShareDialog
              meId={profile.id}
              recordIds={selected}
              onClose={() => {
                setSharing(false);
                setSelected([]);
                refresh();
              }}
            />
          )}

          {loading ? (
            <div className="card">Decrypting your records…</div>
          ) : records.length === 0 ? (
            <div className="list-empty">No records yet. Add your first entry above.</div>
          ) : (
            records.map((r) => (
              <RecordCard
                key={r.id}
                record={r}
                selectable={r.record_type === "daily"}
                selected={selected.includes(r.id)}
                onToggle={toggle}
              />
            ))
          )}
        </>
      )}

      {tab === "shares" && (
        <>
          {grants.length === 0 ? (
            <div className="list-empty">You haven't shared anything yet.</div>
          ) : (
            grants.map((g) => {
              const live = g.status === "active" && new Date(g.expires_at) > new Date();
              return (
                <div className="card row between" key={g.id}>
                  <div>
                    <strong>{g.grantee?.display_name || g.grantee?.email || "Doctor"}</strong>
                    <div className="small muted">
                      {live
                        ? `Active until ${new Date(g.expires_at).toLocaleString()}`
                        : g.status === "revoked"
                        ? "Revoked"
                        : "Expired"}
                    </div>
                  </div>
                  {live && (
                    <button
                      className="danger tiny"
                      onClick={async () => {
                        await revokeGrant(g.id);
                        refresh();
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              );
            })
          )}
        </>
      )}

      <div className="card row between">
        <span className="small muted">Are you a healthcare provider?</span>
        <button className="ghost tiny" onClick={() => setRole("doctor")}>
          Switch to doctor mode
        </button>
      </div>
    </div>
  );
}
