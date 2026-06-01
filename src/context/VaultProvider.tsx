import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "../supabaseClient";
import {
  createPinEnvelope,
  unlockVault,
  encryptData,
  decryptData,
  type CipherBlob,
} from "../lib/vault";
import { initCrypto, generateIdentityKeypair } from "../lib/crypto";
import type { Profile } from "../types";

export interface Identity {
  publicKey: string;
  privateKey: string;
}

interface VaultContextValue {
  hasVault: boolean;
  isUnlocked: boolean;
  sessionKey: CryptoKey | null;
  identity: Identity | null;
  setupVault: (pin: string) => Promise<void>;
  unlock: (pin: string) => Promise<void>;
  lock: () => void;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export function useVault() {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error("useVault must be used inside <VaultProvider>");
  return ctx;
}

export function VaultProvider({
  profile,
  onProfileChange,
  children,
}: {
  profile: Profile;
  onProfileChange: (p: Profile) => void;
  children: ReactNode;
}) {
  const [sessionKey, setSessionKey] = useState<CryptoKey | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);

  const hasVault = !!profile.vault_envelope_pin && !!profile.vault_pin_salt;

  async function setupVault(pin: string) {
    await initCrypto();
    const { envelope, sessionKey: key } = await createPinEnvelope(pin);
    const id = generateIdentityKeypair();
    const privEnc = await encryptData(id.privateKey, key);

    const { error } = await supabase
      .from("profiles")
      .update({
        vault_envelope_pin: envelope.envelope,
        vault_pin_salt: envelope.salt,
        identity_public_key: id.publicKey,
        identity_private_key_enc: privEnc,
      })
      .eq("id", profile.id);
    if (error) throw error;

    onProfileChange({
      ...profile,
      vault_envelope_pin: envelope.envelope,
      vault_pin_salt: envelope.salt,
      identity_public_key: id.publicKey,
      identity_private_key_enc: privEnc,
    });
    setSessionKey(key);
    setIdentity(id);
  }

  async function unlock(pin: string) {
    await initCrypto();
    const key = await unlockVault(pin, {
      envelope: profile.vault_envelope_pin!,
      salt: profile.vault_pin_salt!,
    });
    // Recover the identity private key; throws if the PIN was wrong.
    const privateKey = await decryptData<string>(
      profile.identity_private_key_enc as CipherBlob,
      key
    );
    setSessionKey(key);
    setIdentity({ publicKey: profile.identity_public_key!, privateKey });
  }

  function lock() {
    setSessionKey(null);
    setIdentity(null);
  }

  const value = useMemo<VaultContextValue>(
    () => ({
      hasVault,
      isUnlocked: !!sessionKey && !!identity,
      sessionKey,
      identity,
      setupVault,
      unlock,
      lock,
    }),
    [hasVault, sessionKey, identity]
  );

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}
