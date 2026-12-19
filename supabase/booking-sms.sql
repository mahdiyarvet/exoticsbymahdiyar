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

-- ---------------------------------------------------------------------
-- Retry limit + Telegram alert.
-- Some numbers can never receive the SMS (e.g. they blocked advertising messages). Each booking is
-- handed to the sender script at most 3 times; if it is still unsent on a later call, the vet gets
-- one Telegram alert. Counting happens here, so the script on the host needs no change.
-- ---------------------------------------------------------------------
alter table public.booking_appointments add column if not exists sms_attempts int not null default 0;
alter table public.booking_appointments add column if not exists sms_alerted_at timestamptz;

create or replace function public.booking_sms_pending(p_secret text)
returns table (
  id bigint, phone text, owner_name text,
  clinic_name text, clinic_address text, appt_jalali text, appt_time text
)
language plpgsql
security definer
set search_path = public, private
as $$
#variable_conflict use_column
declare
  v_token text;
  v_chat  text;
  r       record;
begin
  if p_secret is null or p_secret is distinct from (select value from private.booking_settings where key = 'sms_poll_secret') then
    raise exception 'forbidden';
  end if;

  -- alert about bookings whose 3 attempts have all failed (never blocks sending)
  begin
    select value into v_token from private.booking_settings where key = 'telegram_bot_token';
    select value into v_chat  from private.booking_settings where key = 'telegram_chat_id';
    if v_token is not null and v_chat is not null then
      for r in
        update public.booking_appointments a set sms_alerted_at = now()
        where a.status = 'confirmed' and a.sms_sent_at is null and a.sms_alerted_at is null
          and a.sms_attempts >= 3
        returning a.owner_name, a.phone, a.appt_date, a.start_time
      loop
        perform net.http_post(
          url     := 'https://api.telegram.org/bot' || v_token || '/sendMessage',
          body    := jsonb_build_object('chat_id', v_chat, 'text',
                       E'⚠️ پیامک نوبت ارسال نشد\n'
                       || 'نام: ' || r.owner_name || E'\n'
                       || 'موبایل: ' || r.phone || E'\n'
                       || 'زمان: ' || translate(private.booking_jalali(r.appt_date) || ' — ساعت ' || to_char(r.start_time, 'HH24:MI'), '0123456789', '۰۱۲۳۴۵۶۷۸۹') || E'\n'
                       || E'احتمالاً پیامک تبلیغاتی را بسته است. خودتان خبر دهید.\n'
                       || 'اگر این هشدار برای چند نفر آمد، اعتبار ملی پیامک را بررسی کنید.'),
          headers := '{"Content-Type": "application/json"}'::jsonb
        );
      end loop;
    end if;
  exception when others then
    null;
  end;

  return query
    with handed as (
      update public.booking_appointments a set sms_attempts = a.sms_attempts + 1
      where a.id in (
        select b.id from public.booking_appointments b
        where b.status = 'confirmed'
          and b.sms_sent_at is null
          and b.sms_attempts < 3
          and b.created_at > now() - interval '2 days'
          and (b.appt_date + b.start_time) >= (now() at time zone 'Asia/Tehran')
        order by b.created_at
        limit 20
      )
      returning a.id, a.phone, a.owner_name, a.clinic_id, a.appt_date, a.start_time, a.created_at
    )
    select h.id, h.phone, h.owner_name, c.name, c.address,
           private.booking_jalali(h.appt_date), to_char(h.start_time, 'HH24:MI')
    from handed h
    join public.booking_clinics c on c.id = h.clinic_id
    order by h.created_at;
end;
$$;
