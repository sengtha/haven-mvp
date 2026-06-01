import { useState } from "react";
import { supabase } from "../supabaseClient";

export function Auth() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMsg("Account created. If email confirmation is on, check your inbox, then sign in.");
        setMode("signin");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (e: any) {
      setErr(e.message ?? "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <div className="center-pane">
        <div className="card stack">
          <div className="brand">
            <div className="mark">H</div>
            <div>
              <h1 style={{ fontSize: "1.5rem" }}>Haven</h1>
              <span className="muted small">Your health record. Yours alone.</span>
            </div>
          </div>
          <p className="muted small">
            Records are encrypted on your device. Even we can't read them.
          </p>

          <div>
            <label>Email</label>
            <input
              type="email"
              value={email}
              autoComplete="email"
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label>Password</label>
            <input
              type="password"
              value={password}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {err && <div className="error">{err}</div>}
          {msg && <div className="small" style={{ color: "var(--teal)" }}>{msg}</div>}

          <button disabled={busy || !email || !password} onClick={submit}>
            {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}
          </button>

          <button
            className="ghost"
            onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
          >
            {mode === "signup" ? "I already have an account" : "Create a new account"}
          </button>
        </div>
      </div>
    </div>
  );
}
