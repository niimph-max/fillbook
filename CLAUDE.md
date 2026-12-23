# CLAUDE.md — Fillbook (อ่านก่อนเริ่มทุกครั้ง)

> ## 🛑 เช็กก่อนว่าอยู่ถูกโปรแกรม (ทำก่อนแก้ไฟล์ทุกครั้ง)
> repo นี้คือ **Fillbook (ข่าว/ความรู้ออปชั่น + บันทึกเทรด)** เท่านั้น
>
> เจ้าของมีหลายโปรแกรมและมักสั่งงานจากมือถือ บางครั้งพิมพ์ผิดแชต ถ้าคำสั่งเป็นงานของโปรแกรมอื่น
> **ให้หยุด ห้ามแก้หรือสร้างไฟล์** แล้วบอกสั้นๆ ว่าแชตนี้เป็นของ Fillbook และต้องเปิดแชตใหม่ในกลุ่มไหน:
> - LionFlow → `lionflow-source`
> - Vela → `where-to-next`
> - Doolaekan → `doolaekan`
> - เว็บสิงห์ทองทรัค → `singthongtruck-web`
> - แอป cash flow → `CashflowStt`
>
> - ถ้าไม่แน่ใจว่าหมายถึงโปรแกรมไหน ให้ถามก่อน 1 คำถาม อย่าเดา
> - แค่เอ่ยชื่อโปรแกรมอื่นเพื่อเปรียบเทียบ เชื่อมข้อมูล หรือใส่ในเนื้อหา ไม่นับว่าผิดแชต ทำต่อได้
> - ถ้าเจ้าของยืนยันว่าให้ทำที่นี่ ให้ทำตาม

## 🔄 ดึงโค้ดล่าสุดก่อนเริ่มแก้ทุกครั้ง (ทำเอง ไม่ต้องรอเจ้าของสั่ง)

เจ้าของสั่งงานสลับกันระหว่างมือถือ (cloud) กับคอม โค้ดในเครื่องจึงอาจเก่ากว่า GitHub โดยที่เจ้าของไม่รู้

1. `git fetch origin` แล้ว `git status -sb`
2. อยู่บน `main` · ไม่มีงานค้าง · ตามหลัง → `git pull --ff-only`
3. อยู่บน branch อื่นที่ตามหลัง `origin/main` → รวม `origin/main` เข้ามาก่อนแก้
4. มีไฟล์แก้ค้าง · pull แบบ ff-only ไม่ได้ · หรือ fetch ไม่ได้ → **หยุด แล้วบอกเจ้าของเป็นภาษาง่ายๆ ว่าติดอะไร** ห้าม reset / stash / force / ลบงานค้างเอง
5. ถ้าดึงของใหม่มา บอกสั้นๆ หนึ่งบรรทัดว่าอัปเดตแล้ว

> ไฟล์นี้สำหรับ **Claude Code** ที่ทำงานบน repo `niimph-max/fillbook`
> ⚠️ repo นี้ **public** และ GitHub Pages เสิร์ฟทุกไฟล์ (รวมไฟล์นี้) → **ห้ามใส่ความลับ / key / อีเมล / UID ใดๆ ในไฟล์นี้**

---

## 0. Fillbook คืออะไร (ณ ต.ค. 2026)

เว็บ **fillbookapp.com** มี 2 ส่วน:

1. **หน้าเว็บสาธารณะ = ศูนย์รวมข่าว + ความรู้ออปชั่น ภาษาไทย** (ส่วนหลัก)
   - **Market Digest** — สรุปตลาด Options อเมริกาประจำวัน ระบบหลังบ้านส่งเข้า Supabase อัตโนมัติทุกเช้าวันทำการ
   - **บทความความรู้ออปชั่น** (blog)
2. **แอป (`app.html`) = สมุดบันทึกการเทรดส่วนตัวของเจ้าของ** (หน้ารอง)
   - ปิดรับสมัครแล้ว (ทั้งในหน้าเว็บ และใน Supabase Auth) — ใช้คนเดียว
   - แผนอนาคต: ทำแอปเวอร์ชันใหม่ให้คนอื่นโหลด แบบกระชับกว่านี้ (ยังไม่เริ่ม)

## 1. กติกาการทำงานกับเจ้าของ (สำคัญ)

- **ภาษาไทยอย่างเดียว** — ระบบแปลอังกฤษ (i18n) ลบออกแล้ว ธ.ค. 2026 · `window.OZL_LANG` = `'th'` เสมอ · `window.OZL_CCY` (สกุลเงินเริ่มต้นเมื่อพอร์ตยังไม่ตั้ง) ตั้งใน `app.html` · โค้ดเก่าบางจุดยังเช็ค `window.t` / `OZL_LANG === 'en'` / `data-ozl-skip` (ไม่ทำงานแล้ว ไม่ต้องตามลบ)
- **ตอบเจ้าของเป็นภาษาไทย** ศัพท์เทคนิคให้อธิบายง่ายๆ
- **Merge เองได้** — งานที่ทดสอบผ่านแล้ว: เปิด PR → merge เข้า `main` → รอ GitHub Pages deploy เสร็จ → แจ้งเจ้าของให้กด Ctrl+F5
  - **ยกเว้น** งานใหญ่/เสี่ยง (แตะ login, RLS, ข้อมูลเทรด, เปลี่ยนวิธีเก็บข้อมูล) → **ถามก่อนลงมือ**
- **บทความ: ห้ามขึ้นเว็บก่อนเจ้าของอนุมัติ** — ส่งภาพตัวอย่าง (คอม + มือถือ) ให้ดูก่อน แก้วนจนพอใจ รอคำว่า "เอาขึ้นได้" / "ขึ้นได้" แล้วค่อย merge
  - ใช้ถ้อยคำของเจ้าของตามที่ส่งมา ถ้าเห็นจุดควรปรับ (เช่น คำว่า "เมื่อวาน" ในบทความถาวร) ให้ **เสนอ** ไม่ใช่แก้เอง
- SQL ที่ให้เจ้าของรัน: **ทีละคำสั่ง** รอผลก่อนส่งอันถัดไป
- ไม่ใช้ลิงก์ไปเพจ Facebook แล้ว (เจ้าของไม่ได้ใช้) — แต่ **ปุ่มแชร์บทความไป Facebook ให้มีอยู่**

## 2. Stack / โครงสร้าง

- HTML + JS ธรรมดา **ไม่มี build step ไม่มี npm** · deploy = push เข้า `main` → GitHub Pages (CNAME `fillbookapp.com`)
- โดเมน `fillbookapp.com` ซื้อผ่าน **Netlify** (ราว มิ.ย. 2026) — ต่ออายุ + จัดการ DNS ที่ Netlify (Domains) · เว็บเสิร์ฟจาก GitHub Pages · ห้ามลบ DNS record ที่ชี้ไป GitHub Pages
- **ไลบรารีจาก CDN ทุกตัวล็อกเวอร์ชัน + `integrity` (SRI)** จาก unpkg: React 18.3.1 (**production.min**), Babel, html2canvas 1.4.1, supabase-js 2.121.0 (app/login/onboarding/admin) · จะอัปเกรด: ติดตั้งเวอร์ชันนั้นจาก npm → `openssl dgst -sha384 -binary <ไฟล์> | base64` → แก้ทั้ง URL + hash + รายการ `CDN` ใน `sw.js` (ไฟล์ใน npm = ไฟล์ที่ unpkg เสิร์ฟ) · hash ผิด = ไลบรารีไม่โหลด แอปพัง → ทดสอบด้วย Playwright ก่อนเสมอ
- แอปใช้ React 18 UMD + Babel standalone (JSX แปลงในเบราว์เซอร์) — แต่ละ `<script type="text/babel">` แยก scope → แชร์ของผ่าน `Object.assign(window, {...})`
- Supabase: config ที่ `js/supabase-config.js` (มีแค่ URL + **anon key** ซึ่งเปิดเผยได้โดยออกแบบ ตัวกันจริงคือ RLS) · **ห้าม commit service key**
- **แก้ JS/CSS แล้วต้องขยับ `CACHE_VERSION` ใน `sw.js`** (ตอนนี้ `fillbook-v88`) ไม่งั้นมือถือ/แอปที่ติดตั้งไว้จะใช้ไฟล์เก่า

```
index.html        หน้าแรก (ข่าว + ความรู้) — ไทยล้วน ไม่โหลด i18n
digest.html       Market Digest สาธารณะ: ไม่มี ?id = รายการ (จัดกลุ่มตามเดือน) · ?id=<id> = หน้าอ่าน
blog.html         รวมบทความ (+ JSON-LD รายการบทความ)
blog/*.html       บทความ 1 ไฟล์ต่อ 1 เรื่อง (style อยู่ในไฟล์)
hub.css           สไตล์หน้าเว็บสาธารณะ (index, digest)
md.css            สไตล์เนื้อหา Markdown — ใช้ร่วมทั้งแอปและหน้าเว็บ
js/digest-core.js แกน Market Digest (JS ธรรมดา): ดึงข้อมูล + แคช + ตัวแปลง Markdown → window.FBDigest
js/hub.js         ตัวช่วยหน้าเว็บสาธารณะ (nav, แถวรายการ digest)
app.html          แอปส่วนตัว (ต้องล็อกอิน) · js/app.jsx = shell/เมนู/route · styles.css = สไตล์แอป
(js/digest.jsx    ลบแล้ว ธ.ค. 2026 — แอปไม่มีหน้า Market Digest · digest-core.js ยังโหลดในแอปเพื่อใช้ FBDigest.md ในหน้า ถาม AI)
login.html        เข้าสู่ระบบ · onboarding.html = ปิดแล้ว เหลือแค่หน้า redirect ไป login (ลิงก์เก่า)
(ลบแล้ว ธ.ค. 2026: upgrade.html · admin.html · guide.html · ไฟล์ preview · screens.js · js/i18n*.js)
```

## 3. Market Digest

ตาราง Supabase (คอลัมน์เหมือนกัน: `id, digest_date, title, trading_day, content_md, created_at`)

| ตาราง | ใครอ่านได้ | แสดงที่ไหน |
|---|---|---|
| `daily_digests` | ทุกคน (RLS public read) | หน้าเว็บสาธารณะ (ในแอปเอาออกแล้ว ธ.ค. 2026) |
| `private_digests` | **เฉพาะบัญชีเจ้าของ** (RLS `auth.uid()` = เจ้าของ) | ⚠️ **เลิกใช้แล้ว (ธ.ค. 2026)** — หลังบ้านไม่เขียน แอปไม่อ่าน · ข้อมูลเก่ายังอยู่ในตาราง (ไม่ได้ลบ) |

- หลังบ้านเขียนด้วย service key (ไม่มี policy เขียน) → ฉบับใหม่เข้าตารางเมื่อไหร่ ขึ้นเว็บเองทันที ไม่ต้อง deploy
- **หลังบ้าน = repo ส่วนตัว `options-digest`** (GitHub Actions `options-digest.yml` → claude-code-action อ่าน `prompt.md`) · แก้เนื้อหา/รูปแบบสรุปเช้าที่ `prompt.md` ใน repo นั้น (ไม่ใช่ repo นี้) · **เขียนฉบับเดียวเข้า `daily_digests`** (ธ.ค. 2026 เลิกฉบับส่วนตัว + เลิกดึงพอร์ตจาก Fillbook)
- เรียงตาม `digest_date` ใหม่→เก่า · ย่อหน้าแรกของ `content_md` ใช้เป็นข้อความย่อบนหน้าแรก
- ~~ฉบับส่วนตัว~~ **ปิดแล้ว ธ.ค. 2026** — โค้ดใน digest-core.js ยังอยู่แต่ไม่ทำงาน (ไม่มีหน้าไหนตั้ง `window.FB_DIGEST_PRIVATE`) · เดิม: เปิดเฉพาะหน้าที่ตั้ง `window.FB_DIGEST_PRIVATE = true` ก่อนโหลด `digest-core.js` (= `app.html` เท่านั้น) → query `private_digests` ด้วย JWT ของคนที่ล็อกอิน · วันไหนมีฉบับส่วนตัว แสดงแทนพร้อมป้าย 🔒 "ฉบับส่วนตัว" · error/ว่าง = ใช้ฉบับสาธารณะ
  - ฉบับส่วนตัว **ไม่เก็บลง localStorage** (กันหลุดหลัง logout)
  - id ฉบับส่วนตัวที่ไม่มีฉบับสาธารณะวันเดียวกัน = `p.<id>`
- ตัวแปลง Markdown (`FBDigest.md`) เขียนเอง: escape HTML ก่อนเสมอ (กัน XSS) · ลิงก์รับเฉพาะ http/https/mailto · รองรับหัวข้อ, bullet ซ้อน, ลำดับเลข, blockquote, ตาราง GFM (คอลัมน์ชิดขวา `---:` = ตัวเลขไม่ตัดบรรทัด, ค่า `+`/`-` ใส่สีให้), code, hr · **ไม่รองรับรูปภาพ** · ห้ามใช้ regex lookbehind (Safari iOS เก่าพัง)
- **รายการ** โหลด 120 ฉบับล่าสุด (`PAGE1`) · ปุ่ม "โหลดฉบับเก่ากว่า" ท้ายรายการ = `FBDigest.loadMore()` ทีละ 60 (`offset` = `S.pubCount`, ฉบับสาธารณะเท่านั้น, ไม่ลงแคช) · หมดแล้วขึ้น "แสดงครบทุกฉบับแล้ว"
- **ค้นหาย้อนหลัง** (หน้า `digest.html` รายการ, ธ.ค. 2026): ช่องค้นหา → `FBDigest.search(q)` ยิง REST `daily_digests` ตรง (`and=(or(title.ilike,content_md.ilike),…)` หลายคำ = ต้องครบทุกคำ · ตัด `* % , ( ) " \` ออก) → ค้นได้ **ทุกฉบับ** ไม่จำกัดแค่ 120 ฉบับในรายการ · ผลสูงสุด 60 ฉบับ (`SEARCH_LIMIT`) · `FBDigest.snippet` = ข้อความรอบคำ + `<mark>` (escape ก่อน) · ค้นเฉพาะฉบับสาธารณะ · URL `digest.html?q=` (ย้อนกลับจากหน้าอ่านผลยังอยู่) · ช่องค้นหาสร้างครั้งเดียว (`buildListShell`) ห้ามให้ re-render ทับ ไม่งั้นพิมพ์แล้วหลุดโฟกัส
- ข้อความ "ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน" ใส่ท้ายทุกฉบับโดยหน้าเว็บ
- หน้าอ่าน `digest.html?id=` มีแถบแชร์แบบเดียวกับบทความ (ลิงก์แชร์ = `https://fillbookapp.com/digest.html?id=<id>` ตัดพารามิเตอร์อื่นทิ้ง) · ภาพตัวอย่างตอนแชร์ Facebook เป็นหัวเรื่องรวมของหน้า (og tag ตายตัว เพราะ Facebook ไม่รัน JS)

## 4. บทความ (blog)

- 1 เรื่อง = 1 ไฟล์ `blog/<slug>.html` ใช้แม่แบบเดียวกัน (copy จากบทความล่าสุด) ประกอบด้วย: meta + og + JSON-LD, ป้ายหมวด + วันที่, เนื้อหา, กล่อง Take-away, **แถบแชร์ Facebook · X · Threads · คัดลอกลิงก์**, ข้อความ disclaimer, การ์ดชวนอ่าน Market Digest, ปุ่มอ่านต่อ
- เพิ่มบทความใหม่ต้องแก้ด้วย: การ์ดใน `blog.html` (+ JSON-LD `blogPost`) · ส่วน "เข้าใจออปชั่นให้ลึกขึ้น" ใน `index.html` (แสดง 2 เรื่องล่าสุด) · `sitemap.xml`
- ป้ายหมวด: `tip` (เขียว) · `concept` (น้ำเงิน) · `mindset` (ม่วง) · `ibkr` (ชมพู)
- บทความที่มี: `hedge-portfolio` (ตัดสินใจ Hedge พอร์ตออปชั่นยังไง ไม่ให้เสียค่าประกันฟรี, concept, 21 ธ.ค. 2026) · `opra-cme-cbot` (OPRA, CME, CBOT คืออะไร, concept, 19 ธ.ค. 2026) · `fearless-trading` (ความกลัว และความมั่นใจในการเทรดออปชั่น, 9 ต.ค. 2026) · `iv-crush` · `premium-not-free`

## 5. แอป (app.html)

- ล็อกอินด้วย Supabase · ข้อมูลเทรดซิงก์ตาราง `trades`, `daily_nlv` (ต่อ user) · **ระบบ Pro/อัปเกรดเลิกแล้ว (ธ.ค. 2026)**: `window.IS_PRO = true` เสมอ ไม่อ่าน `profiles.is_pro` แล้ว (ตาราง `profiles` ยังอยู่ แอปยัง upsert แถวตอนล็อกอิน) · ไม่มีเพดานจำนวนเทรด · `n.pro` / `pro-badge` ใน `NAV` ไม่มีผลแล้ว
- **ซิงก์ก้อนการตั้งค่า (แถว `__watchlist__` ใน `daily_nlv` = Watchlist + `settings` ทั้งหมด) — รวมก่อนเขียน (ธ.ค. 2026, store.jsx `flushWatch`)**: `sbSaveWatchlist()` ไม่ส่งทั้งก้อนทับแล้ว → หน่วง 300ms → อ่านแถวล่าสุด → `merge3(base, ของเครื่องนี้, ของ cloud)` (ส่วนที่เครื่องนี้ไม่ได้แก้ใช้ของ cloud · object ซ้อนรวมทีละ key · array เช่น `plans` = ชิ้นเดียว · Watchlist รวมทีละ id, id ชนกัน = ย้ายของเครื่องนี้ไป id ใหม่) → เขียนแบบมีเงื่อนไข `updated_at` เท่าตอนอ่าน (ถูกแทรก = อ่านใหม่ ≤4 รอบ แล้วค่อย upsert ตรง) · `base` เก็บใน localStorage `ozl_watch_base` (ของที่แก้ตอนออฟไลน์รวมตอน `initSync` / event `online`) · สำเนาก้อน cloud ก่อนถูกแก้ 5 ชุดใน `ozl_watch_backups` (ห่าง ≥10 นาที) · ล้างทั้งคู่ตอน logout/สลับบัญชี · **call site เดิมไม่ต้องแก้** (เรียก `Store.setSettings` ตามปกติ)
- **ก้อนข้อมูลพอร์ต `__meta__<pid>` (ชื่อ + `portfolio` เงินสด/เงินตั้งต้น + `stocks` + `positions`) รวมก่อนเขียนแบบเดียวกัน** (`sbSaveMeta` → `flushMeta`, base ต่อพอร์ตใน localStorage `ozl_meta_base`): `portfolio` รวมทีละช่อง · `stocks`/`positions` รวมทีละ id (lots ในแต่ละ position = ชิ้นเดียว) · ช่องที่แถว cloud ไม่มี = ใช้ของเครื่องนี้ · `initSync` รวม 3 ทางเมื่อมี base (เดิม cloud ชนะ)
- **ดึงข้อมูลใหม่เมื่อสลับกลับมา (store.jsx `refreshIfStale`)**: event `visibilitychange` / `focus` / `online` → ถ้าห่างจากซิงก์ครั้งก่อน > 60 วิ (`REFRESH_MS`, ทดสอบ override ด้วย `window.OZL_REFRESH_MS`) → ลองส่งของที่ค้าง/ล้มเหลวก่อน → รอว่าง → `initSync()` · **ไม่ดึงถ้ายังมีของในเครื่องที่ไม่ขึ้น cloud** (`failedWrites` / `pendingNew`) · `initSyncOnce` ทิ้งผลแล้วดึงใหม่ถ้าเครื่องนี้แก้ข้อมูลระหว่างดึง (`mutSeq`) · การเขียนทุกครั้งผ่าน `track()` (นับ `pendingWrites`, เก็บรายการที่ล้มเหลวไว้ลองใหม่)
- **เทรด/leap ใหม่ใช้ insert ไม่ใช่ upsert (`sbInsertNew` → `pushNew`)**: id = max+1 ของเครื่องนั้น จึงชนกับเครื่องอื่นได้ → ถ้า insert เจอ `23505` และแถวบน cloud ไม่ใช่ของเรา → ย้ายของเราไป id ถัดไป (`reIdLocal`) แล้วลองใหม่ · ระหว่างยังไม่ยืนยัน (`pendingNew`, เก็บ localStorage `ozl_pending_new`) การแก้/ลบไม้นั้นห้าม upsert/delete/tombstone ด้วย id เดิม (`sbSave` โยนให้ `pushNew`, `cancelNew`) · `initSync` เช็ค id ชนของ `pendingNew` ก่อนรวม · ผลข้างเคียง: `ibkr_imports.trade_id` อาจชี้ id เก่าในกรณีชน (ข้อมูลประกอบเท่านั้น)
- ทดสอบซิงก์ 2 เครื่อง: Playwright 2 context + ฐานข้อมูลจำลองร่วมกัน (GET/POST/PATCH มี `updated_at`) เคส: แก้คนละส่วน · มูลค่าคนละตัว · ลบแล้วไม่กลับ · Watchlist id ชน · ออฟไลน์→online · ออฟไลน์→เปิดใหม่ · เทรด/NLV เหมือนเดิม · สลับกลับมาเห็นของใหม่ · เลขเทรดชน (ออนไลน์/ออฟไลน์/เปิดใหม่) · เพิ่มแล้วแก้/ลบทันที (mock ต้องตอบ 409 `23505` เมื่อ POST ไม่มี `on_conflict` แล้ว id ซ้ำ)
- เมนูซ้ายบนคอม: คลิกโลโก้ = กลับหน้าแรก · มือถือ: ปุ่ม `‹ [โลโก้]` ที่แถบบน = กลับหน้าแรก
- แถบบนบนมือถือ (≤900px) เป็น 2 แถว (ชื่อหน้า / พอร์ต·ออก·กระดิ่ง·NLV) — ระวังอย่าให้กว้างเกินจอ (เคยล้นจนหน้าเลื่อนซ้ายขวา)
- Watchlist / Partner Fund จำกัดบางบัญชี (ดู `app.jsx`)
- เมนู **Weekly ซ่อนไว้** (ธ.ค. 2026 เจ้าของไม่ค่อยได้ใช้ — คอมเมนต์ใน `NAV` ของ `app.jsx`) · หน้ายังเปิดได้ที่ `#weekly`
- เมนูแบ่ง 4 กลุ่ม (ธ.ค. 2026): 📊 ภาพรวม · 📝 บันทึกเทรด · 🔍 ก่อนเทรด · 📰 ข่าว & ความรู้ — ใส่ `group:` ในแต่ละรายการของ `NAV` + ลำดับใน `NAV_ORDER` (app.jsx) · **แถบล่างมือถือ = 4 กลุ่ม** (`NAV_GROUPS` มี tab/icon) กดแล้วแผ่นเด้งขึ้นให้เลือกหน้าย่อยของกลุ่มนั้น · ลิงก์ส่วนตัวอยู่ในกลุ่มข่าว & ความรู้ · เมนูใหม่ต้องใส่ group + เพิ่มใน NAV_ORDER
- **เงินลงทุนรวม** (Dashboard/ภาพรวมบัญชี) = `window.investedOf(portfolio, daily)` (store.jsx) = `portfolio.startCapital` (เงินตั้งต้น ตั้งใน "ตั้งค่าบัญชี") + ฝาก − ถอน รวมจากช่อง `deposit` ของตาราง Daily NLV **คำนวณใหม่ทุกครั้ง** (ธ.ค. 2026 — เดิมเป็นยอดสะสม `totalDeposit` ที่คลาดได้) · ยังไม่ตั้ง startCapital = อนุมานจาก totalDeposit เดิม · `totalDeposit` ยังอัปเดตไว้เพื่อเข้ากันกับของเก่า
- ลิงก์ส่วนตัวในเมนู (เปิดแท็บใหม่) ดึงจากตาราง Supabase `private_links` (`label, sub, url, sort` · RLS เฉพาะเจ้าของแถว) — **ห้ามใส่ URL ในโค้ด** (repo public · เนื้อหาบางลิงก์มีลิขสิทธิ์) · แสดงท้ายเมนูซ้าย + ในเมนู "อื่นๆ" บนมือถือ

## 5.0 เช็คก่อนเทรด (plan.jsx + js/checklist.js)

- กฎแยกตามประเภทเทรด (spec v1.0): `CREDIT` (Sell Put/Call, Bull Put, Bear Call) = **กฎเดิมทุกข้อ ห้ามเปลี่ยนผล** · `DEBIT_SPREAD` (Bull Call, Bear Put) · `LONG_OPTION` (Buy Call/Put/Leap, badge LEAP เมื่อ DTE ≥ 270) · อื่นๆ = `UNKNOWN` (กฎกลางอย่างเดียว)
- กฎกลางใหม่ทุกประเภท: กระจุกตัวรายธีม (รวมออปชั่นที่เปิด + หุ้นที่ถือ) · เปิดธีมเดิมซ้ำ "24 ชม." (= วันนี้/เมื่อวาน เพราะเทรดเก็บแค่วันที่) · กลุ่มธีมแก้ได้ในหน้านั้น
- threshold ของ debit/long/ธีม อยู่ใน `settings.checklist` (merge กับ `FBChecklist.DEFAULTS`) · CREDIT ใช้ `planRiskPct / planTickerPct / planMinIVR` เดิม
- ข้อมูลตลาด (ราคาหุ้น ดึงจาก `quote` อัตโนมัติ · bid/ask/IVR/IV perc/delta) **กรอกเอง** — ว่าง = "ไม่มีข้อมูล" · ราคา limit ว่าง = ใช้ mid
- sev `note` (ฟ้า) = ข้อมูล ไม่นับใน "x/y ผ่าน" · ปุ่มยืนยัน: แผนออกต้องครบ + มีข้อแดงต้องพิมพ์เหตุผล → แผนเก็บใน `settings.plans` (type, type_override, thesis, invalidation, earnPlan, redReason, checks) · "เปิดเป็นเทรด" ใส่แผนทั้งหมดลง openNote
- กล่อง **"โน้ตการเทรด"** ใต้การ์ด "ไม้ที่กำลังจะเปิด" (`PlanNotes` ใน plan.jsx): เจ้าของพิมพ์กฎ/บทเรียนเอง เก็บ `settings.planNotes` (Markdown แสดงผ่าน `FBDigest.md`) · **ห้ามใส่เนื้อหาโน้ตในโค้ด** (มีอีเมลเจ้าของ · repo public)
- โน้ตเดียวกันโผล่ใน**ฟอร์มเทรดออปชั่นตอนสถานะ Closed/Rolled** (`CloseNotes` ใน trades.jsx — กล่องพับได้ อ่านอย่างเดียว เหนือ "วันที่ปิด" · โน้ตว่าง = ไม่แสดง · ไม่แสดงกับหุ้น)
- ทดสอบ: TC1–TC4 ใน spec ผ่าน · TC3 (CSP) แถวเดิมเหมือนเดิมทุกข้อ (เพิ่มแค่ 2 แถวธีม)

## 5.0.1 มูลค่าหุ้น (valuation.js + valuation.jsx)

- เจ้าของคำนวณมูลค่าใน **Qualtrim** (สมัครสมาชิกอยู่) แล้วกรอกแค่ผล 3 กรณี: แย่ / กลาง / ดี (bear/base/bull ต่อหุ้น) + วันที่ประเมิน + โน้ตสมมติฐาน · **แอปไม่คำนวณ DCF เอง**
- เก็บใน `settings.valuations[SYMBOL] = { bear, base, bull, date, note, asm }` (`asm` = สมมติฐานต่อกรณี `{bear:{g,pe},…}` %โต/ปี + P/E — เก็บไว้ดูเฉยๆ ไม่ใช้คำนวณ · `ret` = ผลตอบแทนที่ต้องการตอนประเมิน) · ผลตอบแทนที่ต้องการตัวเดียวทั้งกระดาน `settings.valuationReturn` (ค่าเริ่มต้น 15%, ช่องบนสุดของหน้า) — ถ้าตัวไหนคิดไว้ไม่ตรงค่าปัจจุบัน จะขึ้นสีเหลือง "ควรคำนวณใหม่" (ซิงก์ผ่านแถว `__watchlist__` เหมือน settings อื่น) · `Store.getValuation / setValuation`
- กล่องความรู้ท้ายหน้า (`ValuationGuide` ใน valuation.jsx) — เจ้าของเพิ่มเคสจริงไปเรื่อยๆ: หัวข้อ "เลือก EPS / FCF ตั้งต้น (สรุปจากเคสจริง)" ใส่เคสใหม่เป็น `<dt>`/`<dd>` พร้อมชื่อหุ้น + เดือนปี
- กล่อง `ElliottGuide` (valuation.jsx, export window) "🌊 วิธีอ่าน Elliott Wave" (ขึ้น 5 ลง 3 · นิสัยคลื่น + Fibonacci · กฎเหล็ก 3 ข้อ · ขั้นตอน · เคส CLS ธ.ค. 2026 · ใช้กับออปชั่น) — แสดงใต้ ValuationGuide + ในหน้าถาม AI ตอนแชทว่าง
- `js/valuation.js` = ฟังก์ชันล้วน `window.FBValue` (zone ราคาเทียบมูลค่า, stale > 100 วัน, `checkRow`) · `js/valuation.jsx` = หน้า `#value` "มูลค่าหุ้น" (รายการหุ้นที่ประเมิน + Watchlist/ที่ถือ/ออปชั่นที่เปิด ที่ยังไม่ประเมิน) · แท็บ "มูลค่า" ในหน้าต่างหุ้น (tickerchart) · ป้ายใน Watchlist
- เช็คก่อนเทรด: แถว "มูลค่าหุ้น (จาก Qualtrim)" เป็น sev `note` เสมอ (ไม่นับผ่าน/ไม่ผ่าน ไม่เปลี่ยนผลกฎ CREDIT) · Sell Put/Bull Put เทียบ strike ขาขายกับมูลค่า · Sell Call/Bear Call เทียบกับกรณีดี · ประเภทอื่นเทียบราคาหุ้น

## 5.0.2 จำลองหุ้นลง (stress.js + stress.jsx)

- หน้า `#stress` "จำลองหุ้นลง" — **อ่านอย่างเดียว** ไม่แก้ข้อมูลเทรด · เลือก −10…−50% + ลงทั้งพอร์ต หรือเฉพาะธีม (`settings.checklist.themeGroups`)
- `FBStress.scenario` คิด P/L ณ หมดอายุ (intrinsic) ของไม้ออปชั่นที่เปิด + หุ้นที่ถือ → "เสียเพิ่มจากวันนี้" เทียบ NLV ล่าสุด + เงินสด (`state.portfolio.cash`) · เป็นตัวเลข**ขั้นต่ำ** (ไม่รวม time value / IV พุ่ง) · strike = ขาขาย, longStrike = ขาซื้อ · Calendar/Diagonal คำนวณไม่ได้
- เจ้าของ**ไม่รับ assign เน้นตัดขาดทุน** → หน้านี้เน้นขาดทุน ไม่ใช่เงินรับหุ้น · ราคาใช้ `window.useQuotePrices` (export จาก valuation.jsx)
- แถว "กระจุกตัวรายธีม" ในเช็คก่อนเทรดแสดงเงินสด (% ของ NLV) ประกอบ — ไม่เปลี่ยนผลผ่าน/ไม่ผ่าน (NLV รวมเงินสดอยู่แล้ว)

## 5.0.3 นำเข้าเทรดจาก IBKR (ibkr.js + ibkr.jsx + Edge Function `fillbook-ibkr`)

- แผนงาน (ธ.ค. 2026): ① ตั้ง Flex Query ✅ → ② import + จับขาเป็นกลยุทธ์ ✅ (ยังไม่มี AI ร่างเหตุผล/ติด tag) → ③ ต่อเข้าแชท AI → ④ สรุปผลรายเดือน (P&L/win rate คิดด้วย SQL, AI แค่เขียนสรุป · AI ห้ามแนะนำซื้อขาย)
- **2 บัญชี IBKR (username เดียวกัน) → token เดียว + Query เดียว เลือกทั้ง 2 บัญชีในช่อง Accounts** · คู่กับพอร์ต Fillbook "Me" และ "Baansingthong" · ร่างเก็บ `payload.account` · จับคู่บัญชี↔พอร์ตในหน้า #ibkr เก็บใน `settings.ibkrAccounts` (ไม่ใส่เลขบัญชีในโค้ด) · หน้าแสดงเฉพาะร่างของพอร์ตที่เลือกอยู่ + ลิงก์สลับพอร์ต
- IBKR: Activity Flex Query ชื่อ "Fillbook Sync" (XML · Trades=Execution · Open Positions · Option Exercises/Assignments/Expirations · Realized & Unrealized Performance) · ดึงผ่าน Flex Web Service (`SendRequest` → `GetStatement`, code 1019 = รอ)
- Secrets ของ `fillbook-ibkr`: `IBKR_FLEX_TOKEN` · `IBKR_FLEX_QUERY_ID` · `IBKR_TOKEN_EXPIRES` (YYYY-MM-DD — IBKR ไม่บอกผ่าน API, ใช้เตือน ≤14 วัน) · `IBKR_USER_ID` (เจ้าของ) · `IBKR_SYNC_FROM` (ไม่บังคับ: ข้ามเทรดก่อนวันนี้) · ใช้ `FILLBOOK_CRON_SECRET` ร่วม · ต้องปิด "Verify JWT" · **ห้ามใส่ token/query id/เลขบัญชีในโค้ด** (repo public)
- ตัวเลขทุกตัวจาก IBKR ตรงๆ ไม่ผ่าน AI · fill หลายก้อน (ibOrderID เดียวกัน) รวมเป็นขาเดียว · ขาที่ `orderTime` ตรงกัน = combo เดียวกัน → จับกลยุทธ์ด้วยกฎ (ฝั่งปิดกลับทิศก่อนจับ) · Iron Condor = แยก Bull Put + Bear Call · หมดอายุ (`notes` Ep) / assign (A) / exercise (Ex)
- เก็บในตารางพัก `ibkr_imports` (`supabase/ibkr_imports.sql`, status draft/confirmed/dismissed, กันซ้ำด้วย `group_key` = tradeID) + `ibkr_sync_status` — **ฟังก์ชันไม่เขียนตาราง `trades`** (กันชนระบบซิงก์ local-first) · pg_cron `fillbook-ibkr-sync` `0 7,13 * * 2-6` (**14:00 + 20:00 ไทย** อ.–ส.) — ตั้งแล้ว 13 ธ.ค. 2026 · 15 ธ.ค. เปลี่ยนจาก 08:00 (`0 1`) เพราะ 08:00 ไทย = 20:00 ET IBKR ยังไม่รวมเทรดของวันนั้น (Flex ยังจบที่วันทำการก่อนหน้า) (jobid 2, สร้างโดยคัดลอกคำสั่งจาก `fillbook-premarket` ด้วย `replace()` เพื่อไม่ต้องเห็นค่า cron secret) · secrets ใส่ครบแล้ว (`IBKR_SYNC_FROM` = 2026-12-10, token หมด 2027-11-14)
- หน้า `#ibkr` "นำเข้า IBKR" (เมนูต่อจากบันทึกบทเรียน): ปุ่มซิงค์ · การ์ดร่าง · ปิดไม้ = จับคู่ไม้ Opened ในสมุด (ตัว/strike/วันหมดอายุ, FIFO, เลือกเองได้) · "ตรวจแล้วบันทึก" → `window.OZL_IMPORT` → เปิดฟอร์มเดิมในหน้า Options (ปิดบางส่วนแยกไม้ให้เอง) → กดบันทึก = `confirmed` + กลับหน้า #ibkr · รายการหุ้นให้บันทึกในหน้าหุ้นเอง · แถบเตือนบนสุด (`IBKRTokenBanner`): token ≤14 วัน / ซิงค์พัง / ไม่ได้ซิงค์ ≥5 วัน
- **NLV รายวัน (ธ.ค. 2026):** Flex Query ต้องมีหัวข้อ "Net Asset Value (NAV) in Base" → `<EquitySummaryByReportDateInBase>` (`reportDate`, `total`, `cash`) · ฟังก์ชัน `buildNlv` เก็บเป็นแถว `kind='nlv'` ใน `ibkr_imports` (`group_key` = `nlv:<บัญชี>:<วันที่>`, payload `{account, nlv, realized, cash}`) · Realized ของวัน = ผลรวม `fifoPnlRealized` ของเทรดวันนั้น (0 = null) · ไม่กรองด้วย `IBKR_SYNC_FROM` · วันที่ = **วันตลาดอเมริกา** (เจ้าของกรอกแบบนี้อยู่แล้ว) · หน้า #ibkr ไม่แสดงแถว nlv · กล่อง `IBKRNlvImport` บนสุดของหน้า Daily NLV: กด "นำเข้าทั้งหมด" ครั้งเดียวลงทุกพอร์ตตาม `settings.ibkrAccounts` (`Store.upsertDailyFor(pid, recs)`) → **แทนเฉพาะ NLV + Realized** (โน้ต/ฝาก-ถอนเดิมอยู่ · ไม่แตะ totalDeposit) → status confirmed · "ข้าม" = dismissed
- ทดสอบ: ไฟล์ตัวอย่างจริง 30 วัน (39 executions → 24 ร่าง จับกลยุทธ์ถูกหมด) · **ห้าม commit ไฟล์ XML จริง** (มีเลขบัญชี)

## 5.0.4 สรุปผลรายเดือน + "ทำตามแผนไหม" (monthly.js + journal.jsx `MonthReport`)

- อยู่ในหน้า `#journal` แท็บ "สรุปรายเดือน" (เลือกเดือนด้วยปุ่ม · ตาราง "เทียบทุกเดือน" เดิมอยู่ท้าย) · **ตัวเลขทุกตัวคิดจากข้อมูลเทรดตรงๆ ไม่ผ่าน AI** (ขั้น ④ ของแผน IBKR — ส่วน AI เขียนสรุปยังไม่ทำ)
- `window.FBMonthly.report(trades, 'YYYY-MM', { plans, themeGroups })` (ฟังก์ชันล้วน) นับ**ไม้ออปชั่นที่ปิดในเดือนนั้น** (ตาม `closeDate`): KPI (net, win rate, กำไร/ขาดทุนเฉลี่ย, profit factor, เทียบเดือนก่อน) · แยกตามกลยุทธ์/ธีม · บทเรียนจากรีวิว
- **แผนของแต่ละไม้** (`planOf`): จับคู่ `settings.plans` (ticker + expiry + strike + strategy) → ไม่เจอ = อ่านจาก `openNote` ด้วย regex ตามรูปแบบที่ `planNote()` ใน trades.jsx เขียน (**ถ้าแก้ข้อความใน `planNote` ต้องแก้ `planFromNote` ใน monthly.js ด้วย**) · ไม้ที่นำเข้าจาก IBKR โดยไม่ผ่านเช็คก่อนเทรด = "ไม่มีแผน"
- **ตัดสิน** (`judge`): CREDIT → % พรีเมียมที่เก็บได้ `(entry−exit)/entry` · ถึงเป้า = ≥ เป้า −5 จุด · ขาดทุนในกรอบ = ขาดทุน ≤ `stopMult` × พรีเมียมที่รับ (+10%) · LONG_OPTION → % กำไรเทียบที่จ่าย · DEBIT_SPREAD → % ของกำไรสูงสุด (กว้าง − ที่จ่าย) · stop ของ debit/long = มูลค่าเหลือ ≥ `stopValuePct` −10 จุด · "ถือเลยกำหนด" = DTE ตอนปิด < `closeDte` (CREDIT) / `reviewDte` · "ตามแผน" = ถึงเป้า + ขาดทุนในกรอบ
- ฝืนข้อแดง vs ไม่ฝืน เทียบ**ทุกเดือนรวมกัน** (เดือนเดียวตัวอย่างน้อย)

## 5.1 AI (กลุ่ม fillbook — ใช้ร่วมกับแอปอื่นของเจ้าของได้)

- แอปเรียก **Edge Function `fillbook-ai`** เท่านั้น (`supabase/functions/fillbook-ai/index.ts` — วางใน Supabase Dashboard เอง) · **ห้ามใส่ API key ในโค้ด**
- Secrets: `FILLBOOK_AI_KEY` (key จาก Claude Console ชื่อ "fillbook") · `FILLBOOK_AI_USERS` (user id ที่ใช้ได้ คั่น ,) · `FILLBOOK_AI_DAILY_LIMIT` (30) · `FILLBOOK_AI_MINUTE_LIMIT` (3) · `FILLBOOK_AI_MAX_SEARCHES` (5 ครั้งต่อคำถาม, เพดาน 10)
- ตาราง `fillbook_ai_usage` (`supabase/fillbook_ai_usage.sql`): function เขียนด้วย service key · RLS ให้เจ้าของแถวอ่านได้ · คอลัมน์ `app` แยกแอปในกลุ่ม · rate limit นับต่อ user ทุกแอปรวมกัน
- โมเดลเลือกได้ต่องานผ่าน Secrets `FILLBOOK_REVIEW_MODEL` / `FILLBOOK_ASK_MODEL` / `FILLBOOK_BRIEF_MODEL` (รับแค่ `claude-opus-5-5` · `claude-sonnet-5-5` · `claude-haiku-5-5` — ชื่อผิด = ใช้ค่าเริ่มต้น) · ค่าเริ่มต้น: รีวิว/ถาม = Opus 5.5 · สรุป 19:00 = **Sonnet 5.5** · Haiku ใช้ `web_search_20250305` · effort medium, `fallbacks: "default"` · ตอบภาษาไทยเสมอ
- ค่าใช้จ่ายจริง (พ.ย. 2026): สรุป 19:00 บน Opus + ค้น 8 ครั้ง ≈ **$0.99/ครั้ง** (แพงเพราะผลค้นเว็บนับเป็น input) → เปลี่ยนเป็น Sonnet + ค้น 5 ครั้ง · ถาม AI ≈ $0.24 · รีวิว ≈ $0.07 · ดูยอด: `select date_trunc('month',created_at), kind, count(*), sum(cost_usd) from fillbook_ai_usage group by 1,2`
- API error / เครดิตหมด / refusal / ช้าเกิน 90 วิ → แอปแสดง **"ฟีเจอร์ AI ใช้ไม่ได้ชั่วคราว"** (ไม่ค้าง)
- ฟีเจอร์: ✅ รีวิวไม้ที่ปิด (`kind:'review'` → ในหน้ารีวิวของ `journal.jsx`) · ✅ หน้า "ถาม AI" (`kind:'ask'`, เมนู `ai` → `AIChatPage`): ถาม-ตอบออปชั่น + ข่าวหุ้น ใช้ `web_search_20260209` (`max_uses` = FILLBOOK_AI_MAX_SEARCHES, $0.01/ครั้ง) เฉพาะเมื่อจำเป็น · ส่งประวัติแชทสูงสุด 12 ข้อความ · **แนบภาพกราฟได้** (ปุ่มรูปภาพ / วาง Ctrl+V → ย่อเป็น JPEG ≤1568px ในเครื่อง · `m.image={media_type,data}` · ≤2 ภาพ/แชท) · **ทุกคำถามส่ง `context.valuations` + `context.portfolio`** (ไม้ออปชั่นที่เปิด + หุ้นที่ถือ + NLV/เงินสด ทุกพอร์ต จาก `portfolioContext()` ใน ai.jsx · ฟังก์ชันรับ ≤20k ตัวอักษร) → AI พูดถึงไม้ที่ถืออยู่จริง (หัวข้อ "ไม้ที่ถืออยู่ในหุ้นนี้" ในคำตอบนับคลื่น) ไม่ต้องถาม strike ซ้ำ → AI นับคลื่น Elliott + เป้า Fibonacci + ราคาที่หลุดแล้วนับผิด (รูปแบบอยู่ใน `ASK_SYSTEM`) · **ประวัติแชทเก็บในตาราง `fillbook_ai_chats`** (`supabase/fillbook_ai_chats.sql`, แอปเขียนเองด้วย JWT, RLS เจ้าของแถวทำได้ทุกอย่าง · 1 แถว/แชท `messages` jsonb รวมภาพ data URL) → ตามไปทุกเครื่อง · บันทึกหลัง AI ตอบ · เข้าหน้าครั้งแรกต่อการโหลดแอป = เปิดแชทล่าสุดต่อให้ · รายการ "แชทก่อนหน้า" 30 อันล่าสุด (ลบได้ · เปลี่ยนชื่อได้ด้วยปุ่มดินสอ — บันทึกครั้งแรกตั้งชื่อจากคำถามแรก ครั้งต่อไปไม่ส่ง title จึงไม่ทับชื่อที่ตั้งเอง) แสดงตอนแชทว่าง · **แชทที่ไม่ได้คุยต่อเกิน 60 วัน (`updated_at`) ลบอัตโนมัติ** ตอนเปิดหน้าถาม AI ครั้งแรกต่อการโหลดแอป (`CHAT_EXPIRE_DAYS`) · ไม่ลง localStorage · ตารางไม่มี = ใช้ได้แต่ไม่บันทึก · ✅ **เตรียมเทรดคืนนี้** (`kind:'premarket'`): pg_cron `0 12 * * 1-5` (= 19:00 น. ไทย) → POST ฟังก์ชันพร้อม header `x-cron-secret` (= secret `FILLBOOK_CRON_SECRET`) → ฟังก์ชันข้ามวันหยุด NYSE เอง (รายการ `US_HOLIDAYS` ถึงสิ้นปี 2028) · ทำเบื้องหลัง (`EdgeRuntime.waitUntil`) ตอบ 202 · อ่านไม้ที่เปิด + Watchlist + หุ้นที่ถือ จากตาราง `trades`/`daily_nlv` ด้วย service key · ค้นเว็บ `FILLBOOK_BRIEF_SEARCHES` (5) ครั้ง · เก็บตาราง `fillbook_briefs` (`supabase/fillbook_briefs.sql`, 1 แถว/วัน, RLS อ่านเฉพาะเจ้าของ) · แสดง `BriefCard` บน Dashboard (ตารางไม่มี = ซ่อน) + ปุ่มสร้างเอง · ~~คลังสรุปเย็น (แท็บในหน้า Market Digest ของแอป)~~ เอาออกพร้อมหน้า Market Digest ในแอป (#62) — ข้อมูลเก่ายังอยู่ในตาราง `fillbook_briefs` · ⏳ สรุปรายสัปดาห์
- แก้ `supabase/functions/fillbook-ai/index.ts` แล้ว **เจ้าของต้องวางโค้ดใหม่ใน Supabase เอง** (Edge Functions → fillbook-ai → Code → Deploy)
- ฟังก์ชัน `fillbook-ai` ต้อง **ปิด "Verify JWT"** (ตั้งแล้ว พ.ย. 2026) — ไม่งั้น pg_cron ที่ส่ง anon key โดน 401 `UNAUTHORIZED_INVALID_JWT_FORMAT` ที่ด่าน gateway · ฟังก์ชันตรวจสิทธิ์เองครบ (JWT ผู้ใช้ + `FILLBOOK_AI_USERS` หรือ `x-cron-secret`) · cron job ชื่อ `fillbook-premarket` (jobid 1) — **ปิดชั่วคราว 10 ธ.ค. 2026** (`select cron.alter_job(1, active := false)`) เพราะ Sonnet ค้นแค่ ~3 ครั้งแล้วตอบ "ไม่พบข้อมูล" (วันที่ input ~26k tokens = ว่าง) · เปิดคืน: `active := true` · การ์ดบน Dashboard ซ่อนแล้ว (คอมเมนต์ใน `dashboard.jsx` — เปิดคืนต้องใส่กลับ) · ถ้าจะกลับมาใช้: เสนอ Sonnet + prompt บังคับค้นซ้ำ + Opus สำรองเมื่อตารางว่าง หรือ Opus ล้วน (~$1/วัน) · เช็คผลยิง: `select status_code, content from net._http_response order by created desc`
- ทดสอบ function ในเครื่อง: `deno` จาก npm (scratchpad) + mock server แทน Supabase/Claude (`ANTHROPIC_BASE_URL`) · ระวัง `pkill -f` จะฆ่า shell ตัวเอง

## 6. ทดสอบในเครื่อง Claude (cloud session)

- เครือข่าย session **บล็อก** unpkg / jsdelivr / html2canvas / Google Fonts / Supabase / fillbookapp.com → เปิดเว็บจริงเองไม่ได้ ต้องให้เจ้าของเช็ค
- วิธีที่ใช้: `python3 -m http.server` + Playwright (Chromium ติดตั้งไว้แล้ว) · ใช้ IP ของเครื่อง (`hostname -I`) แทน localhost · ติดตั้ง react/react-dom/@babel/standalone/@supabase/supabase-js/html2canvas จาก npm (registry ใช้ได้) ไว้ใน scratchpad แล้วใช้ `page.route()` ส่งไฟล์แทน CDN · mock `/rest/v1/...` ด้วยข้อมูลจำลอง · หลอกล็อกอินด้วย localStorage `sb-<ref>-auth-token`
- เช็คทุกครั้ง: ไม่มี JS error · มือถือ 390px `document.documentElement.scrollWidth` ต้อง = 390 (ไม่ล้นจอ)
- เช็ค deploy ผ่าน GitHub Actions run "pages build and deployment" (ใช้เวลา ~30 วินาที)

## 7. ประวัติสำคัญ (PR บน GitHub)

| PR | เรื่อง |
|---|---|
| #1 | Market Digest ในแอป · หน้าแรกใหม่เป็นข่าว+ความรู้ · digest.html · ปิดทางสมัครในหน้าเว็บ |
| #2–#3 | ฉบับส่วนตัว `private_digests` → สุดท้ายให้แสดงเฉพาะในแอป |
| #4 | โลโก้ในแอปลิงก์กลับหน้าแรก |
| #5 | เอาลิงก์เพจ Facebook ออกทั้งหมด |
| #6 | แก้แถบบนแอปมือถือล้นจอ |
| #7 | ปุ่มกลับหน้าแรกบนมือถือ |
| #8–#10 | บทความ "ความกลัว และความมั่นใจในการเทรดออปชั่น" + ปุ่มแชร์ Facebook กลับมา |
| #12 | ลิงก์ส่วนตัวในเมนูแอป (`private_links`) |
| #13 | เอาปุ่ม "ส่ง Feedback" ออกจากเมนูแอป |
| #14–#15 | ย้าย Market Digest ไปอยู่ท้ายเมนูแอป ก่อน "บทเรียน Option Alpha" |
| #16 | AI รีวิวเทรด (Edge Function `fillbook-ai` + ตาราง `fillbook_ai_usage`) |
| #17 | หน้า "ถาม AI" — ถาม-ตอบออปชั่น + ข่าวหุ้น (ค้นเว็บ) |
| #18 | ค้นเว็บได้ 5 ครั้ง/คำถาม (ปรับได้ด้วย `FILLBOOK_AI_MAX_SEARCHES`) + สั่งให้ค้นอย่างคุ้ม
| #19 | ปุ่มแชร์ Facebook · X · Threads · คัดลอกลิงก์ ในหน้าอ่าน Market Digest สาธารณะ |
| #73 | เอาตัวเลขเงินเก่าที่ฝังเป็นค่าเริ่มต้นของพอร์ตออก (เป็น 0) |
| #72 | โน้ตการเทรดโผล่ในฟอร์มตอนปิดไม้ออปชั่น (อ่านก่อนปิด) |
| #71 | ลบของเก่า: ระบบ Pro/หน้าอัปเกรด · คำแปลอังกฤษ · หน้าสมัคร (เหลือ redirect) · admin.html · guide.html · ไฟล์ preview |
| #70 | สรุปผลรายเดือน + "ทำตามแผนไหม" ในหน้าบันทึกบทเรียน (ผลจริงเทียบแผนที่ตั้งตอนเข้า · ฝืนข้อแดง · แยกกลยุทธ์/ธีม) |
| #69 | ข้อมูลพอร์ต (เงินสด · เงินตั้งต้น · หุ้นที่ถือ) รวมก่อนเขียน — 2 เครื่องไม่ทับกัน (ครบ 3 ขั้นของงานซิงก์) |
| #68 | CLAUDE.md: แก้เลข PR |
| #67 | ดึงข้อมูลล่าสุดเองเมื่อสลับกลับมาที่แอป + กันเลขเทรดซ้ำระหว่าง 2 เครื่อง (insert + ย้าย id) + ลองส่งใหม่เมื่อเขียนไม่สำเร็จ |
| #65 | ซิงก์การตั้งค่า + Watchlist แบบรวมก่อนเขียน (2 เครื่องไม่ทับกัน) + เก็บของที่แก้ตอนออฟไลน์ + สำเนาสำรองในเครื่อง |
| #64 | ล็อกเวอร์ชัน + SRI ให้ supabase-js / html2canvas · React เปลี่ยนเป็นรุ่น production (เปิดแอปเร็วขึ้น) · sw.js เพิ่มไฟล์หน้าหุ้นส่วน · วันหยุด NYSE ปี 2028 (ใน `fillbook-ai` — มีผลเมื่อวางโค้ดใหม่) |
| #63 | กล่อง "โน้ตการเทรด" (กฎที่ใช้ร่วมกัน + บทเรียน) ในหน้าเช็คก่อนเทรด แก้ได้ในแอป เก็บใน settings |
| #62 | เอาหน้า Market Digest ออกจากแอป (เมนู · การ์ดบน Dashboard · ฉบับส่วนตัว 🔒) — อ่านที่หน้าเว็บสาธารณะแทน · หลังบ้าน `options-digest` เลิกเขียน `private_digests` |
| #61 | CLAUDE.md: บันทึกส่วน "🌏 บอนด์ · น้ำมัน · ทอง · ไทย" ในสรุปเช้า (แก้ที่ repo `options-digest` PR #1) |
| #60 | ปุ่ม "โหลดฉบับเก่ากว่า" ท้ายรายการ Market Digest สาธารณะ (ทีละ 60 ฉบับ) |
| #59 | ค้นหาสรุปตลาดย้อนหลังในหน้า Market Digest สาธารณะ (ชื่อเรื่อง + เนื้อหา ทุกฉบับ · ไฮไลต์คำ · `?q=`) |
| #58 | บทความ "ตัดสินใจ Hedge พอร์ตออปชั่นยังไง ไม่ให้เสียค่าประกันฟรี" (ตารางบนมือถือเปลี่ยนเป็นการ์ด `.tbl.stack`) |
| #57 | เงินลงทุนรวมคำนวณจาก เงินตั้งต้น + ฝาก − ถอน ในตาราง Daily NLV ทุกครั้ง (แสดงที่มาใต้ตัวเลข) |
| #56 | บทความ "OPRA, CME, CBOT คืออะไร" (market data ออปชั่นหุ้น vs futures, CBOT ≠ Cboe) |
| #55 | จัดเมนูแอปเป็น 4 กลุ่ม (ภาพรวม / บันทึกเทรด / ก่อนเทรด / ข่าว & ความรู้) คอม = หัวกลุ่มในเมนูซ้าย · มือถือ = แถบล่าง 4 กลุ่ม กดแล้วเลือกหน้าย่อย |
| #54 | เวลาซิงค์ IBKR อัตโนมัติ 08:00 → 14:00 + 20:00 น. ไทย (ข้อความในหน้า #ibkr + SQL) |
| #53 | ซ่อนเมนู Weekly (หน้ายังเปิดได้ที่ #weekly) |
| #52 | ถาม AI: เปลี่ยนชื่อแชทในรายการแชทก่อนหน้าได้ |
| #51 | กล่อง NLV จาก IBKR: จับคู่บัญชีที่ยังไม่ผูกพอร์ตได้ในกล่องเลย (บัญชีที่ไม่มีเทรดจะไม่โผล่ให้ผูกในหน้า #ibkr) |
| #50 | นำเข้า NLV รายวัน + Realized จาก IBKR ลงหน้า Daily NLV (ทั้ง 2 พอร์ต กดปุ่มเดียว) — ต้องวางโค้ด `fillbook-ibkr` ใหม่ + เพิ่มหัวข้อ NAV ใน Flex Query |
| #49 | ถาม AI: ลบแชทที่ไม่ได้คุยต่อเกิน 60 วันอัตโนมัติ (ประหยัดพื้นที่ Supabase) |
| #48 | ถาม AI: ประวัติแชทเก็บใน Supabase (`fillbook_ai_chats`) ตามไปทุกเครื่อง + รายการแชทก่อนหน้า |
| #47 | ถาม AI เห็นพอร์ตที่ถืออยู่ทุกพอร์ต (ส่ง `context.portfolio` ทุกคำถาม) — ต้องวางโค้ด `fillbook-ai` ใหม่ |
| #45 | นำเข้า IBKR รองรับ 2 บัญชี (Me / Baansingthong) จับคู่บัญชี↔พอร์ต |
| #44 | นำเข้าเทรดจาก IBKR (Flex Web Service → `fillbook-ibkr` → `ibkr_imports` → หน้า #ibkr ยืนยันผ่านฟอร์มเดิม) + เตือน token |
| #43 | กล่องความรู้ "วิธีอ่าน Elliott Wave" (หน้ามูลค่าหุ้น + หน้าถาม AI) |
| #42 | แนบภาพกราฟในหน้า "ถาม AI" → AI นับคลื่น Elliott + เป้า Fibonacci + เทียบมูลค่าหุ้น (ต้องวางโค้ด `fillbook-ai` ใหม่) |
| #40–#41 | ปิดสรุปเย็น 19:00 ชั่วคราว + ซ่อนการ์ดบน Dashboard |
| #39 | หน้า "จำลองหุ้นลง" (stress test อ่านอย่างเดียว) + แถวกระจุกตัวรายธีมแสดงเงินสด |
| #38 | กล่องความรู้: กฎ "TTM เป็นค่าเริ่มต้น / NTM เฉพาะเมื่อ TTM เพี้ยน" + เคสหุ้นการเงิน (MS) |
| #37 | หัวข้อ "เลือก EPS / FCF ตั้งต้น (สรุปจากเคสจริง)" ในกล่องความรู้ (เพิ่มเคสได้เรื่อยๆ) |
| #36 | หัวข้อ "ตัวเลขขัดกัน + เมื่อไหร่ใช้แท็บ EPS แทน Cash Flow" ในกล่องความรู้หน้ามูลค่าหุ้น |
| #35 | หัวข้อ "ทำไมบางหุ้น P/E สูง / โตแรงแต่ P/E ต่ำ" (PEG, value trap) ในกล่องความรู้หน้ามูลค่าหุ้น |
| #34 | ช่อง "ผลตอบแทนที่ต้องการ" (desired return) บนสุดของหน้ามูลค่าหุ้น ใช้ทั้งกระดาน |
| #33 | หัวข้อ "อ่านตัวเลขใน Qualtrim Insights" + "เช็คหลังงบออก" ในกล่องความรู้หน้ามูลค่าหุ้น |
| #32 | กล่องความรู้ FCF / FCF Yield / ข้อควรระวัง (พับได้) ท้ายหน้ามูลค่าหุ้น |
| #31 | ช่อง %โต/ปี + P/E ใต้มูลค่าแต่ละกรณี (หน้ามูลค่าหุ้น) |
| #30 | ช่องค้นหา (+ เพิ่มหุ้นใหม่) ในหน้ามูลค่าหุ้น |
| #29 | หน้า "มูลค่าหุ้น" — กรอกมูลค่าแย่/กลาง/ดี จาก Qualtrim · เทียบราคา · แถวในเช็คก่อนเทรด · ป้ายใน Watchlist |
| #28 | สรุปเช้า (repo `options-digest`) ดึงพอร์ตจริงจาก Fillbook |
| #27 | หน้า Market Digest ในแอปแบ่งแท็บ ☀️ สรุปเช้า / 🌙 สรุปเย็น (คลังสรุป 19:00 ย้อนหลังทั้งหมด) |
| #26 | เลือกรุ่น Claude ต่องานได้ผ่าน Secrets · สรุป 19:00 ใช้ Sonnet 5.5 + ค้น 5 ครั้ง (ลดจาก ~$1/วัน) |
| #24 | สรุป "เตรียมเทรดคืนนี้" 19:00 น. จ.–ศ. (pg_cron → fillbook-ai → `fillbook_briefs` → การ์ดบน Dashboard) |
| #23 | หน้าหุ้นส่วนโชว์ error จริง (เคยฟ้องผิดว่าไม่มีตาราง — สาเหตุจริงคือล็อกอินหมดอายุ) |
| #21 | เช็คก่อนเทรดแยกกฎตามประเภทเทรด (CREDIT / DEBIT_SPREAD / LONG_OPTION) + กระจุกตัวรายธีม + ยืนยันเทรด |
| #20 | กลยุทธ์ใหม่ "Bull Call Spread" (debit vertical: ขาขาย Call สูง / ขาซื้อ Call ต่ำ) · แก้ prefill จากหน้าเช็คก่อนเทรดให้ Bear Call ได้ขาซื้อสูงกว่า |

- ผู้สมัครเก่า (ต.ค. 2026): คนนอก 3 คน สมัครแล้วไม่ได้ใช้ · บัญชีทดสอบลบแล้ว · Supabase ปิด "Allow new users to sign up" แล้ว
- ถ้าจะเปิดรับสมัครอีก: เปิดใน Supabase Auth + ต้องทำหน้าสมัครใหม่ (หน้าเดิมลบแล้ว — ดูได้จาก git history ก่อน PR #71)
