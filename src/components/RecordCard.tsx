import type { DecryptedRecord } from "../types";

function fmt(ts: string) {
  return new Date(ts).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function RecordCard({
  record,
  selectable,
  selected,
  onToggle,
}: {
  record: DecryptedRecord;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: (id: string) => void;
}) {
  const isTreatment = record.record_type === "treatment";
  return (
    <div className={"card " + (isTreatment ? "tinted-coral" : "")}>
      <div className="row between">
        <div className="row">
          {selectable && (
            <input
              type="checkbox"
              style={{ width: "auto" }}
              checked={!!selected}
              onChange={() => onToggle?.(record.id)}
            />
          )}
          <h3>{record.payload.title || (isTreatment ? "Treatment note" : "Daily entry")}</h3>
        </div>
        <span className={"pill " + (isTreatment ? "coral" : "")}>
          {isTreatment ? "from doctor" : "daily"}
        </span>
      </div>
      <p style={{ margin: "0.5rem 0 0" }}>{record.payload.body}</p>
      {record.payload.vitals && record.payload.vitals.length > 0 && (
        <div className="vitals">
          {record.payload.vitals.map((v, i) => (
            <span key={i}>
              {v.key}: <strong>{v.value}</strong>
            </span>
          ))}
        </div>
      )}
      <div className="record-meta" style={{ marginTop: "0.6rem" }}>
        <span>{fmt(record.created_at)}</span>
      </div>
    </div>
  );
}
