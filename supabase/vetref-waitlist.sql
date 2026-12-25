-- =====================================================================
-- VetRef launch list (temporary): people who want an SMS when VetRef is ready.
-- Run AFTER supabase/booking.sql (uses booking_norm_phone and is_admin). Safe to re-run.
-- Visitors can only add themselves through vetref_join(); only the admin can read the list.
-- =====================================================================

create table if not exists public.vetref_waitlist (
  id          bigint generated always as identity primary key,
  full_name   text not null,
  phone       text not null unique,
  email       text,
  created_at  timestamptz not null default now(),
  notified_at timestamptz            -- set when the "VetRef is ready" SMS has been sent
);

alter table public.vetref_waitlist enable row level security;
revoke all on public.vetref_waitlist from public, anon, authenticated;
grant select, delete on public.vetref_waitlist to authenticated;

drop policy if exists vetref_waitlist_admin_read on public.vetref_waitlist;
create policy vetref_waitlist_admin_read on public.vetref_waitlist
  for select to authenticated using (public.is_admin());
drop policy if exists vetref_waitlist_admin_delete on public.vetref_waitlist;
create policy vetref_waitlist_admin_delete on public.vetref_waitlist
  for delete to authenticated using (public.is_admin());

-- Same answer for a new and an already registered number, so nobody can probe who is on the list.
create or replace function public.vetref_join(p_name text, p_phone text, p_email text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := public.booking_norm_phone(p_phone);
  v_name  text := btrim(coalesce(p_name, ''));
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if v_phone ~ '^00989[0-9]{9}$' then v_phone := '0' || substr(v_phone, 5); end if;
  if v_phone ~ '^9[0-9]{9}$' then v_phone := '0' || v_phone; end if;

  if length(v_name) < 2 or length(v_name) > 80 then raise exception 'invalid_name'; end if;
  if v_phone !~ '^09[0-9]{9}$' then raise exception 'invalid_phone'; end if;
  if v_email is not null and (length(v_email) > 120 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'invalid_email';
  end if;

  -- flood guard
  if (select count(*) from public.vetref_waitlist where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'too_many';
  end if;

  insert into public.vetref_waitlist (full_name, phone, email)
  values (v_name, v_phone, v_email)
  on conflict (phone) do update
    set full_name = excluded.full_name,
        email     = coalesce(excluded.email, vetref_waitlist.email);
  return true;
end;
$$;

revoke all on function public.vetref_join(text, text, text) from public;
grant execute on function public.vetref_join(text, text, text) to anon, authenticated;
