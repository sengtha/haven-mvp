-- ============================================================================
-- Haven — Supabase schema
-- The server is UNTRUSTED. Every health payload is ciphertext; the only
-- plaintext is metadata (who, when, record type) and public keys.
-- Run this in the Supabase SQL editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- profiles : extends auth.users, holds public keys + zk-vault envelopes
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id                        uuid primary key references auth.users (id) on delete cascade,
  email                     text,
  role                      text not null default 'patient' check (role in ('patient', 'doctor')),
  display_name              text,
  identity_public_key       text,                       -- base64 X25519 public key (sharable)
  identity_private_key_enc  jsonb,                       -- {cipher, iv} encrypted under the vault master key
  is_verified               boolean not null default false,  -- doctor vetting flag
  -- zk-vault-react envelopes (server only ever sees ciphertext / salts):
  vault_envelope_pin        text,
  vault_pin_salt            text,
  vault_envelope_passkey    text,
  passkey_id                text,
  created_at                timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- grants : the ACCESS layer. Expiry is enforced here, not by cryptography.
-- ----------------------------------------------------------------------------
create table if not exists public.grants (
  id          uuid primary key default gen_random_uuid(),
  grantor_id  uuid not null references public.profiles (id) on delete cascade,
  grantee_id  uuid not null references public.profiles (id) on delete cascade,
  expires_at  timestamptz not null,
  status      text not null default 'active' check (status in ('active', 'revoked')),
  created_at  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- records : encrypted health entries (daily) and treatment notes (write-back)
-- ----------------------------------------------------------------------------
create table if not exists public.records (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references public.profiles (id) on delete cascade,
  author_id    uuid not null references public.profiles (id),
  record_type  text not null default 'daily' check (record_type in ('daily', 'treatment')),
  cipher       text not null,   -- base64 secretbox ciphertext (payload)
  nonce        text not null,   -- base64 nonce
  created_at   timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- record_keys : per-record symmetric key, sealed to each recipient's pubkey
-- grant_id null  => the owner's own copy.  grant_id set => a shared copy.
-- ----------------------------------------------------------------------------
create table if not exists public.record_keys (
  id            uuid primary key default gen_random_uuid(),
  record_id     uuid not null references public.records (id) on delete cascade,
  recipient_id  uuid not null references public.profiles (id) on delete cascade,
  grant_id      uuid references public.grants (id) on delete cascade,
  wrapped_key   text not null,   -- base64 crypto_box_seal(record_key, recipient_pubkey)
  created_at    timestamptz not null default now(),
  unique (record_id, recipient_id)
);

create index if not exists idx_records_owner   on public.records (owner_id);
create index if not exists idx_recordkeys_rcpt on public.record_keys (recipient_id);
create index if not exists idx_grants_grantee  on public.grants (grantee_id);

-- ============================================================================
-- Row Level Security
-- ============================================================================
alter table public.profiles    enable row level security;
alter table public.grants      enable row level security;
alter table public.records     enable row level security;
alter table public.record_keys enable row level security;

-- profiles -------------------------------------------------------------------
-- Public keys + display names are meant to be discoverable. (In production,
-- expose only non-sensitive columns through a view to avoid leaking email.)
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (auth.role() = 'authenticated');

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update using (id = auth.uid());

-- grants ---------------------------------------------------------------------
drop policy if exists grants_select on public.grants;
create policy grants_select on public.grants
  for select using (grantor_id = auth.uid() or grantee_id = auth.uid());

drop policy if exists grants_insert on public.grants;
create policy grants_insert on public.grants
  for insert with check (grantor_id = auth.uid());

drop policy if exists grants_update on public.grants;
create policy grants_update on public.grants
  for update using (grantor_id = auth.uid());

-- records --------------------------------------------------------------------
-- Read your own records, OR records shared with you under a LIVE grant.
drop policy if exists records_select on public.records;
create policy records_select on public.records
  for select using (
    owner_id = auth.uid()
    or author_id = auth.uid()
    or exists (
      select 1
      from public.record_keys rk
      join public.grants g on g.id = rk.grant_id
      where rk.record_id = records.id
        and rk.recipient_id = auth.uid()
        and g.status = 'active'
        and g.expires_at > now()
    )
  );

-- Insert your own record, OR (as a doctor) a treatment note for a patient who
-- currently grants you access.
drop policy if exists records_insert on public.records;
create policy records_insert on public.records
  for insert with check (
    author_id = auth.uid()
    and (
      owner_id = auth.uid()
      or exists (
        select 1 from public.grants g
        where g.grantee_id = auth.uid()
          and g.grantor_id = owner_id
          and g.status = 'active'
          and g.expires_at > now()
      )
    )
  );

-- record_keys ----------------------------------------------------------------
-- You can read a key addressed to you, and only while its grant is live.
drop policy if exists record_keys_select on public.record_keys;
create policy record_keys_select on public.record_keys
  for select using (
    recipient_id = auth.uid()
    and (
      grant_id is null
      or exists (
        select 1 from public.grants g
        where g.id = record_keys.grant_id
          and g.status = 'active'
          and g.expires_at > now()
      )
    )
  );

-- You can write keys for a record you own (your own copy + sharing out) or a
-- record you authored (doctor sealing the write-back to the patient).
drop policy if exists record_keys_insert on public.record_keys;
create policy record_keys_insert on public.record_keys
  for insert with check (
    exists (select 1 from public.records r where r.id = record_id and r.owner_id = auth.uid())
    or
    exists (select 1 from public.records r where r.id = record_id and r.author_id = auth.uid())
  );

drop policy if exists record_keys_delete on public.record_keys;
create policy record_keys_delete on public.record_keys
  for delete using (
    exists (select 1 from public.records r where r.id = record_id and r.owner_id = auth.uid())
  );
