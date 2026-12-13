-- fillbook_ai_chats — ประวัติแชทหน้า "ถาม AI" (ตามไปทุกเครื่อง)
-- แอปเขียนเองด้วย JWT ของคนที่ล็อกอิน · RLS: เจ้าของแถวอ่าน/เพิ่ม/แก้/ลบได้เฉพาะของตัวเอง
-- messages = [{ role: 'user'|'assistant', content, image? (data URL ภาพกราฟ), sources?, cost?, searches? }]
-- รันทีละคำสั่งใน SQL Editor (ตอนสร้างตาราง เลือก "Run and enable RLS")

create table public.fillbook_ai_chats (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '',
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create policy "owner manages own chats"
on public.fillbook_ai_chats
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
