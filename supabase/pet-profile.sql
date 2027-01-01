-- Full pet profile fields for the client medical record (/client-manage, /portal).
-- Idempotent; safe to run more than once.
alter table public.pets add column if not exists neutered text check (neutered in ('yes', 'no'));
alter table public.pets add column if not exists diet text;
alter table public.pets add column if not exists housing text;
alter table public.pets add column if not exists chronic_conditions text;
alter table public.pets add column if not exists current_medications text;
