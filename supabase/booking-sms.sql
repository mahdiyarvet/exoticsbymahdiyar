-- =====================================================================
-- Patient SMS after an in-person booking (sent from an Iran-based host).
-- Run AFTER supabase/booking.sql and booking-notify.sql. Safe to re-run.
--
-- Melipayamak blocks connections from outside Iran, so the database cannot send the SMS itself.
-- Instead a small script on an Iranian host (cron, every minute) calls booking_sms_pending() to get
-- new confirmed bookings, sends the SMS, then calls booking_sms_mark() for each one.
-- Both functions need a shared secret stored in private.booking_settings ('sms_poll_secret'),
-- which is NOT in this repo. Create it once with:
--   insert into private.booking_settings (key, value) values ('sms_poll_secret', '<long random string>')
--   on conflict (key) do update set value = excluded.value;
-- =====================================================================

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'booking_appointments' and column_name = 'sms_sent_at'
  ) then
    alter table public.booking_appointments add column sms_sent_at timestamptz;
    -- bookings that exist right now are never texted automatically
    update public.booking_appointments set sms_sent_at = now();
  end if;
end $$;

create or replace function public.booking_sms_pending(p_secret text)
returns table (
  id bigint, phone text, owner_name text,
  clinic_name text, clinic_address text, appt_jalali text, appt_time text
)
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if p_secret is null or p_secret is distinct from (select value from private.booking_settings where key = 'sms_poll_secret') then
    raise exception 'forbidden';
  end if;
  return query
    select a.id, a.phone, a.owner_name, c.name, c.address,
           private.booking_jalali(a.appt_date), to_char(a.start_time, 'HH24:MI')
    from public.booking_appointments a
    join public.booking_clinics c on c.id = a.clinic_id
    where a.status = 'confirmed'
      and a.sms_sent_at is null
      and a.created_at > now() - interval '2 days'
      and (a.appt_date + a.start_time) >= (now() at time zone 'Asia/Tehran')
    order by a.created_at
    limit 20;
end;
$$;

create or replace function public.booking_sms_mark(p_secret text, p_id bigint)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if p_secret is null or p_secret is distinct from (select value from private.booking_settings where key = 'sms_poll_secret') then
    raise exception 'forbidden';
  end if;
  update public.booking_appointments set sms_sent_at = now() where id = p_id and sms_sent_at is null;
end;
$$;

revoke all on function public.booking_sms_pending(text) from public;
revoke all on function public.booking_sms_mark(text, bigint) from public;
grant execute on function public.booking_sms_pending(text) to anon, authenticated;
grant execute on function public.booking_sms_mark(text, bigint) to anon, authenticated;
