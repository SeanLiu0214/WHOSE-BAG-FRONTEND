begin;
create schema if not exists whose_bag;
revoke all on schema whose_bag from public;
create table if not exists whose_bag.members (
  id uuid primary key default gen_random_uuid(),
  clerk_user_id text not null unique,
  name text not null check (char_length(name) between 1 and 50),
  email text not null,
  phone text,
  gender text check (gender in ('female','male','other','undisclosed')),
  birthday date,
  registration_source text not null check (registration_source in ('email','google','line')),
  providers text[] not null default '{}',
  email_verified boolean not null,
  phone_verified boolean not null default false,
  terms_version text not null,
  privacy_version text not null,
  terms_accepted_at timestamptz not null default now(),
  privacy_accepted_at timestamptz not null default now(),
  marketing_opt_in boolean not null default false,
  registered_at timestamptz not null default now(),
  last_login_at timestamptz,
  status text not null default 'active' check (status in ('active','suspended','closed'))
);
create unique index if not exists members_email_unique on whose_bag.members (lower(email));
revoke all on whose_bag.members from public;
commit;
