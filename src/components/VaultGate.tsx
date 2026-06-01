import { useState, type ReactNode } from "react";
import { useVault } from "../context/VaultProvider";

function PinField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <div>
      <label>{label}</label>
      <input
        className="pin-input"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={6}
        value={value}
        placeholder="••••••"
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
      />
    </div>
  );
}

function VaultSetup() {
  const { setupVault } = useVault();
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    if (pin.length !== 6) return setErr("Choose a 6-digit PIN.");
    if (pin !== confirm) return setErr("PINs don't match.");
    setBusy(true);
    setErr(null);
    try {
      await setupVault(pin);
    } catch (e: any) {
      setErr(e.message ?? "Could not create your vault.");
      setBusy(false);
    }
  }

  return (
    <div className="center-pane">
      <div className="card stack">
        <h2>Create your vault</h2>
        <p className="muted small">
          Your PIN unlocks an encryption key that never leaves this device. Keep it safe —
          there is no password reset, and no one (not even Haven) can recover your records
          without it.
        </p>
        <PinField label="Choose a 6-digit PIN" value={pin} onChange={setPin} />
        <PinField label="Confirm PIN" value={confirm} onChange={setConfirm} />
        {err && <div className="error">{err}</div>}
        <button disabled={busy} onClick={go}>
          {busy ? "Securing…" : "Create vault"}
        </button>
      </div>
    </div>
  );
}

function VaultUnlock() {
  const { unlock } = useVault();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setErr(null);
    try {
      await unlock(pin);
    } catch {
      setErr("Wrong PIN. Try again.");
      setPin("");
      setBusy(false);
    }
  }

  return (
    <div className="center-pane">
      <div className="card stack">
        <h2>Unlock your vault</h2>
        <p className="muted small">Enter your PIN to decrypt your records on this device.</p>
        <PinField label="PIN" value={pin} onChange={setPin} />
        {err && <div className="error">{err}</div>}
        <button disabled={busy || pin.length !== 6} onClick={go}>
          {busy ? "Unlocking…" : "Unlock"}
        </button>
      </div>
    </div>
  );
}

export function VaultGate({ children }: { children: ReactNode }) {
  const { hasVault, isUnlocked } = useVault();
  if (!hasVault) return <VaultSetup />;
  if (!isUnlocked) return <VaultUnlock />;
  return <>{children}</>;
}
