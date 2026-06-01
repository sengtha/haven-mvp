import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabaseClient";
import { VaultProvider } from "./context/VaultProvider";
import { Auth } from "./components/Auth";
import { VaultGate } from "./components/VaultGate";
import { PatientHome } from "./components/PatientHome";
import { DoctorHome } from "./components/DoctorHome";
import type { Profile } from "./types";

function Brand() {
  return (
    <div className="brand">
      <div className="mark">H</div>
      <div>
        <strong>Haven</strong>
        <small>encrypted health records</small>
      </div>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setProfile(null);
      setLoading(false);
      return;
    }
    (async () => {
      setLoading(true);
      // Ensure a profile row exists, then load it.
      await supabase
        .from("profiles")
        .upsert(
          { id: session.user.id, email: session.user.email },
          { onConflict: "id", ignoreDuplicates: true }
        );
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .single();
      setProfile(data as Profile);
      setLoading(false);
    })();
  }, [session]);

  async function setRole(role: "patient" | "doctor") {
    if (!profile) return;
    await supabase.from("profiles").update({ role }).eq("id", profile.id);
    setProfile({ ...profile, role });
  }

  if (!session) return <Auth />;

  return (
    <div className="app">
      <div className="topbar">
        <Brand />
        <div className="row">
          <span className="pill gray">{profile?.role ?? "…"}</span>
          <button className="ghost tiny" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        </div>
      </div>

      {loading || !profile ? (
        <div className="card">Loading your account…</div>
      ) : (
        <VaultProvider profile={profile} onProfileChange={setProfile}>
          <VaultGate>
            {profile.role === "doctor" ? (
              <DoctorHome profile={profile} onProfileChange={setProfile} />
            ) : (
              <PatientHome profile={profile} setRole={setRole} />
            )}
          </VaultGate>
        </VaultProvider>
      )}
    </div>
  );
}
