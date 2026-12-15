-- ibkr_imports — ร่างเทรดที่ดึงจาก IBKR (Edge Function `fillbook-ibkr` เขียนด้วย service key)
-- 1 แถว = 1 เทรดใน Fillbook (combo หลายขาที่จับเป็นกลยุทธ์แล้ว) · group_key = tradeID ของ IBKR กันซ้ำ
-- status: draft (รอยืนยัน) → confirmed (กดบันทึกเข้าสมุดแล้ว) / dismissed (ข้าม)
-- เจ้าของอ่าน + เปลี่ยน status ของตัวเองได้ · สร้างแถวได้เฉพาะฟังก์ชัน
-- รันทีละคำสั่งใน SQL Editor (ตอนสร้างตาราง เลือก "Run and enable RLS")

create table public.ibkr_imports (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  group_key text not null,
  kind text not null,
  trade_date date not null,
  symbol text not null,
  strategy text,
  payload jsonb not null,
  status text not null default 'draft' check (status in ('draft', 'confirmed', 'dismissed')),
  trade_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, group_key)
);

create policy "owner reads own imports"
on public.ibkr_imports
for select
to authenticated
using (auth.uid() = user_id);

create policy "owner updates own imports"
on public.ibkr_imports
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- สถานะการซิงค์ล่าสุด + วันหมดอายุ token (1 แถวต่อ user)
create table public.ibkr_sync_status (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_run_at timestamptz,
  source text,
  ok boolean,
  message text,
  added int,
  found int,
  period_from date,
  period_to date,
  token_expires date,
  token_days_left int
);

create policy "owner reads own sync status"
on public.ibkr_sync_status
for select
to authenticated
using (auth.uid() = user_id);

-- ตัวตั้งเวลา 14:00 + 20:00 น. ไทย (= 07:00, 13:00 UTC) อังคาร–เสาร์ (= หลัง IBKR รวมเทรดของ จ.–ศ. เสร็จ)
-- (เดิม 08:00 ไทย = 20:00 ET ยังเร็วไป IBKR ยังไม่รวมเทรดวันนั้น · เปลี่ยน ธ.ค. 2026: select cron.alter_job(2, schedule := '0 7,13 * * 2-6'))
-- <ANON_KEY> = anon key ใน js/supabase-config.js · <CRON_SECRET> = ค่าเดียวกับ secret FILLBOOK_CRON_SECRET
-- select cron.schedule('fillbook-ibkr-sync', '0 7,13 * * 2-6', $$
--   select net.http_post(
--     url := 'https://<project-ref>.supabase.co/functions/v1/fillbook-ibkr',
--     headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer <ANON_KEY>', 'x-cron-secret', '<CRON_SECRET>'),
--     body := '{"action":"sync"}'::jsonb,
--     timeout_milliseconds := 60000);
-- $$);
