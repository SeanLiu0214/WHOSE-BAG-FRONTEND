begin;

create table if not exists whose_bag.member_shipping_addresses (
  member_id uuid primary key references whose_bag.members(id) on delete cascade,
  recipient jsonb not null check (jsonb_typeof(recipient)='object')
);

create table if not exists whose_bag.checkout_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  member_id uuid not null references whose_bag.members(id),
  attempt_id uuid not null,
  fingerprint text not null,
  snapshot jsonb not null check (jsonb_typeof(snapshot)='object'),
  atm jsonb check (jsonb_typeof(atm)='object'),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (member_id, attempt_id),
  check (paid_at is null or atm is not null)
);

create index if not exists checkout_orders_open_idx
  on whose_bag.checkout_orders (member_id, fingerprint, created_at desc) where atm is null and paid_at is null;

revoke all on whose_bag.member_shipping_addresses, whose_bag.checkout_orders from public;
grant select, insert, update (recipient) on whose_bag.member_shipping_addresses to whose_bag_member;
grant select, insert (order_number, member_id, attempt_id, fingerprint, snapshot), update (atm)
  on whose_bag.checkout_orders to whose_bag_member;

commit;
