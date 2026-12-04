-- Porudžbine iz kataloga prodavnica.
-- Pokrenuti u Supabase → SQL Editor (jednom). Skripta je idempotentna.

create table if not exists public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  order_number text not null unique,
  customer_name text not null,
  phone text not null,
  email text,
  address text not null,
  city text not null,
  postal_code text,
  note text,
  -- pouzece | prenos | kartica
  payment_method text not null default 'pouzece',
  -- Novo | U obradi | Poslato | Završeno | Otkazano
  status text not null default 'Novo',
  total integer not null default 0,
  currency text not null default 'RSD',
  items jsonb not null default '[]'::jsonb,
  stripe_session_id text,
  paid boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists shop_orders_site_created_idx
  on public.shop_orders (site_id, created_at desc);

-- Jedna Stripe sesija pripada jednoj porudžbini.
create unique index if not exists shop_orders_session_key
  on public.shop_orders (stripe_session_id)
  where stripe_session_id is not null;

-- Bez politika: upis ide preko /api/shop/order, čitanje i status preko istog
-- API-ja uz proveru vlasništva. Klijent nikad ne čita tabelu direktno.
alter table public.shop_orders enable row level security;
