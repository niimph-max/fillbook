// ============================================================
// Edge Function `fillbook-ibkr` — ดึงเทรดจาก IBKR (Flex Web Service) มาเป็น "ร่าง" ให้เจ้าของกดยืนยัน
// ------------------------------------------------------------
// • ตัวเลขทุกตัวมาจาก IBKR ตรงๆ (ไม่ผ่าน AI) · จับขาเป็นกลยุทธ์ด้วยกฎตายตัว (เวลาส่งคำสั่งตรงกัน = ชุดเดียวกัน)
// • ไม่เขียนตาราง trades — เขียนลงตารางพัก ibkr_imports (status 'draft') แอปเป็นคนแปลงเป็นเทรดเมื่อกดยืนยัน
// Secrets (Supabase → Edge Functions → Secrets) — ห้ามใส่ค่าจริงในโค้ด:
//   IBKR_FLEX_TOKEN        Token ของ Flex Web Service (Client Portal → Flex Web Service)
//   IBKR_FLEX_QUERY_ID     Query ID ของ Activity Flex Query "Fillbook Sync"
//   IBKR_TOKEN_EXPIRES     วันหมดอายุของ token (YYYY-MM-DD) — ใช้เตือนล่วงหน้า (IBKR ไม่บอกผ่าน API)
//   IBKR_USER_ID           user id ใน Fillbook ที่เป็นเจ้าของบัญชี IBKR นี้
//   IBKR_SYNC_FROM         (ไม่บังคับ) ข้ามเทรดก่อนวันนี้ (YYYY-MM-DD) กันซ้ำกับไม้ที่บันทึกมือไว้แล้ว
//   FILLBOOK_CRON_SECRET   (ใช้ร่วมกับ fillbook-ai) รหัสลับที่ pg_cron ส่งมาใน header x-cron-secret
// • ต้องปิด "Verify JWT" ของฟังก์ชันนี้ (ไม่งั้น pg_cron โดน 401 ที่ gateway) — ฟังก์ชันตรวจสิทธิ์เอง
// • body: { action?: 'sync' | 'status' }
// ============================================================
import { createClient } from "npm:@supabase/supabase-js@2.117.3";

const FLEX_BASE = Deno.env.get("IBKR_FLEX_BASE") || "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService";
const WARN_DAYS = 14;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ---------- XML (Flex เป็น element แบนๆ ข้อมูลอยู่ใน attribute ทั้งหมด) ----------
type Attrs = Record<string, string>;
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function elements(xml: string, tag: string): Attrs[] {
  const out: Attrs[] = [];
  const re = new RegExp("<" + tag + "\\s([^>]*?)/?>", "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const a: Attrs = {};
    const ar = /([A-Za-z_][\w.-]*)="([^"]*)"/g;
    let x: RegExpExecArray | null;
    while ((x = ar.exec(m[1]))) a[x[1]] = decode(x[2]);
    out.push(a);
  }
  return out;
}
const textOf = (xml: string, tag: string) => {
  const m = xml.match(new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">"));
  return m ? decode(m[1].trim()) : "";
};

// ---------- Flex Web Service ----------
const FLEX_ERRORS: Record<string, string> = {
  "1012": "Token หมดอายุแล้ว — สร้าง token ใหม่ใน IBKR แล้วอัปเดต secret IBKR_FLEX_TOKEN + IBKR_TOKEN_EXPIRES",
  "1015": "Token ไม่ถูกต้อง — เช็ค secret IBKR_FLEX_TOKEN",
  "1014": "Query ID ไม่ถูกต้อง — เช็ค secret IBKR_FLEX_QUERY_ID",
  "1018": "เรียก IBKR ถี่เกินไป — รอสักครู่แล้วลองใหม่",
  "1020": "Query ID ไม่ถูกต้อง หรือ token ไม่มีสิทธิ์ใช้ query นี้",
};
const flexErr = (code: string, msg: string) => FLEX_ERRORS[code] || ("IBKR ตอบว่า: " + (msg || "ไม่ทราบสาเหตุ") + (code ? " (code " + code + ")" : ""));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function flexGet(path: string, params: Record<string, string>): Promise<string> {
  const u = FLEX_BASE + "/" + path + "?" + new URLSearchParams({ ...params, v: "3" });
  const res = await fetch(u, { headers: { "User-Agent": "Fillbook/1.0" } });
  if (!res.ok) throw new Error("IBKR ตอบ HTTP " + res.status);
  return await res.text();
}

async function fetchStatement(token: string, queryId: string): Promise<string> {
  const sent = await flexGet("SendRequest", { t: token, q: queryId });
  if (textOf(sent, "Status") !== "Success") throw new Error(flexErr(textOf(sent, "ErrorCode"), textOf(sent, "ErrorMessage")));
  const ref = textOf(sent, "ReferenceCode");
  // IBKR ต้องใช้เวลาสร้างรายงาน — ถามซ้ำได้ (code 1019 = กำลังสร้าง)
  for (let i = 0; i < 8; i++) {
    await sleep(i === 0 ? 3000 : 5000);
    const st = await flexGet("GetStatement", { t: token, q: ref });
    if (st.includes("<FlexQueryResponse")) return st;
    const code = textOf(st, "ErrorCode");
    if (code !== "1019" && code !== "1018") throw new Error(flexErr(code, textOf(st, "ErrorMessage")));
  }
  throw new Error("IBKR สร้างรายงานนานเกินไป — ลองกดซิงค์ใหม่อีกครั้ง");
}

// ---------- แปลงเป็นขา + จับกลุ่ม ----------
type Leg = {
  account: string; asset: "OPT" | "STK"; symbol: string; putCall: "P" | "C" | null; strike: number | null; expiry: string | null;
  side: 1 | -1; qty: number; price: number; commission: number; realizedPnl: number;
  openClose: "O" | "C"; date: string; time: string; orderTime: string; notes: string; tradeIds: string[];
};
const ymd = (s: string) => (s && s.length >= 8 ? s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8) : null);
const num = (s: string | undefined) => (s == null || s === "" ? 0 : Number(s));
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;

// รวมคำสั่งที่โดนแบ่ง fill หลายก้อน (ibOrderID เดียวกัน) เป็นขาเดียว · ราคาเฉลี่ยถ่วงตามจำนวน
export function legsFromTrades(rows: Attrs[]): Leg[] {
  const byOrder = new Map<string, Attrs[]>();
  for (const t of rows) {
    if (t.levelOfDetail && t.levelOfDetail !== "EXECUTION") continue;
    if (t.assetCategory !== "OPT" && t.assetCategory !== "STK") continue;
    const oc = (t.openCloseIndicator || "").includes("C") ? "C" : "O";
    const key = [t.accountId, t.ibOrderID || t.tradeID, t.conid, oc].join("|");
    if (!byOrder.has(key)) byOrder.set(key, []);
    byOrder.get(key)!.push(t);
  }
  const legs: Leg[] = [];
  for (const fills of byOrder.values()) {
    const f = fills[0];
    const qtySigned = fills.reduce((s, x) => s + num(x.quantity), 0);
    const qty = Math.abs(qtySigned);
    if (!qty) continue;
    const price = fills.reduce((s, x) => s + Math.abs(num(x.quantity)) * num(x.tradePrice), 0) / qty;
    const dt = f.dateTime || "";
    legs.push({
      account: f.accountId || "",
      asset: f.assetCategory as "OPT" | "STK",
      symbol: f.underlyingSymbol || f.symbol,
      putCall: f.assetCategory === "OPT" ? (f.putCall as "P" | "C") : null,
      strike: f.assetCategory === "OPT" ? num(f.strike) : null,
      expiry: f.assetCategory === "OPT" ? ymd(f.expiry) : null,
      side: qtySigned < 0 ? -1 : 1,
      qty, price: r4(price),
      commission: r2(fills.reduce((s, x) => s + num(x.ibCommission), 0)),
      realizedPnl: r2(fills.reduce((s, x) => s + num(x.fifoPnlRealized), 0)),
      openClose: (f.openCloseIndicator || "").includes("C") ? "C" : "O",
      date: ymd(f.tradeDate)!,
      time: dt.split(";")[1] || "",
      orderTime: f.orderTime || dt,
      notes: f.notes || "",
      tradeIds: fills.map((x) => x.tradeID).filter(Boolean).sort(),
    });
  }
  return legs;
}

// กลยุทธ์จากขาที่ส่งคำสั่งพร้อมกัน — คืนเป็น "ส่วน" (part) ละ 1 เทรดใน Fillbook
// strike = ขาขาย · longStrike = ขาซื้อ (ตามแบบฟอร์มในแอป)
type Part = { strategy: string | null; legs: Leg[]; combo?: string };
function daysTo(from: string, to: string | null) { return to ? Math.round((Date.parse(to) - Date.parse(from)) / 86400000) : 0; }
function single(l: Leg): string {
  if (l.putCall === "P") return l.side < 0 ? "Sell Put" : "Buy Put";
  if (l.side < 0) return "Sell Call";
  return daysTo(l.date, l.expiry) >= 270 ? "Buy Call (Leap)" : "Buy Call";
}
function pair(a: Leg, b: Leg): string | null {
  if (a.qty !== b.qty || a.side === b.side) return null;
  const sell = a.side < 0 ? a : b, buy = a.side < 0 ? b : a;
  if (sell.putCall !== buy.putCall) {
    // ขาย Put + ซื้อ Call strike/วันหมดอายุเดียวกัน = Synthetic Long
    return sell.putCall === "P" && sell.strike === buy.strike && sell.expiry === buy.expiry ? "Synthetic Long" : null;
  }
  if (sell.expiry !== buy.expiry) {
    if (!sell.expiry || !buy.expiry || sell.expiry > buy.expiry) return null; // ขาใกล้ต้องเป็นขาขาย
    return sell.strike === buy.strike ? "Calendar Spread" : "Diagonal Spread";
  }
  if (sell.strike === buy.strike) return null;
  if (sell.putCall === "P") return sell.strike! > buy.strike! ? "Bull Put Spread" : "Bear Put Spread";
  return sell.strike! < buy.strike! ? "Bear Call Spread" : "Bull Call Spread";
}
// ฝั่งปิด: ทิศขากลับด้านจากตอนเปิด (ปิดขาซื้อ = ขาย) → กลับทิศก่อนจับกลยุทธ์ แล้วคืนขาจริง
export function classify(legs: Leg[], closing = false): Part[] {
  if (!closing) return classifyOpen(legs);
  const flipped = legs.map((l) => ({ ...l, side: (l.side === 1 ? -1 : 1) as 1 | -1 }));
  return classifyOpen(flipped).map((p) => ({ ...p, legs: p.legs.map((l) => legs[flipped.indexOf(l)]) }));
}
function classifyOpen(legs: Leg[]): Part[] {
  if (legs.length === 1) return [{ strategy: legs[0].asset === "STK" ? null : single(legs[0]), legs }];
  if (legs.length === 2 && legs.every((l) => l.asset === "OPT")) {
    const s = pair(legs[0], legs[1]);
    if (s) return [{ strategy: s, legs }];
  }
  // Iron Condor / Iron Butterfly → แยกเป็นฝั่ง Put + ฝั่ง Call (2 เทรดใน Fillbook ผูกกลุ่มกันด้วย combo)
  if (legs.length === 4 && legs.every((l) => l.asset === "OPT")) {
    const puts = legs.filter((l) => l.putCall === "P"), calls = legs.filter((l) => l.putCall === "C");
    if (puts.length === 2 && calls.length === 2) {
      const sp = pair(puts[0], puts[1]), sc = pair(calls[0], calls[1]);
      if (sp && sc) {
        const combo = sp === "Bull Put Spread" && sc === "Bear Call Spread" ? "Iron Condor" : "4 ขา";
        return [{ strategy: sp, legs: puts, combo }, { strategy: sc, legs: calls, combo }];
      }
    }
  }
  // จับไม่ได้ → ส่งแยกทีละขา (กลยุทธ์ว่าง ให้เจ้าของเลือกเอง)
  return [{ strategy: null, legs }];
}

export type Draft = {
  group_key: string; kind: "open" | "close" | "expire" | "assign" | "exercise" | "stock" | "nlv";
  trade_date: string; symbol: string; strategy: string | null; payload: Record<string, unknown>;
};
// Query เดียวดึงได้หลายบัญชี (username เดียวกัน) → 1 <FlexStatement> ต่อบัญชี · ทุกแถวมี accountId
export function buildDrafts(xml: string, syncFrom?: string): { drafts: Draft[]; accounts: string[]; from: string; to: string } {
  const st = elements(xml, "FlexStatement")[0] || {};
  const legs = legsFromTrades(elements(xml, "Trade")).filter((l) => !syncFrom || l.date >= syncFrom);
  // ขาที่ส่งคำสั่งเวลาเดียวกัน ตัวเดียวกัน ฝั่งเปิด/ปิดเดียวกัน = ชุดเดียวกัน (combo order)
  const groups = new Map<string, Leg[]>();
  for (const l of legs) {
    const k = [l.account, l.symbol, l.orderTime, l.openClose, l.asset].join("|");
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(l);
  }
  const drafts: Draft[] = [];
  for (const g of groups.values()) {
    g.sort((a, b) => (a.putCall || "").localeCompare(b.putCall || "") || (a.strike || 0) - (b.strike || 0));
    const parts = g[0].asset === "STK" ? [{ strategy: null, legs: g } as Part] : classify(g, g[0].openClose === "C");
    parts.forEach((p, i) => {
      const n = p.legs.map((l) => l.notes).join(";");
      const kind: Draft["kind"] = g[0].asset === "STK" ? "stock"
        : /(^|;)Ep(;|$)/.test(n) ? "expire" : /(^|;)A(;|$)/.test(n) ? "assign" : /(^|;)Ex(;|$)/.test(n) ? "exercise"
        : g[0].openClose === "C" ? "close" : "open";
      drafts.push({
        group_key: p.legs.flatMap((l) => l.tradeIds).sort().join(",") || (g[0].orderTime + ":" + i),
        kind, trade_date: g[0].date, symbol: g[0].symbol,
        strategy: p.strategy, // ฝั่งปิด = กลยุทธ์ตอนเปิดที่คาดไว้ (แอปจับคู่กับไม้ในสมุดเอง)
        payload: {
          account: g[0].account,
          legs: p.legs, combo: p.combo || null, partOf: parts.length > 1 ? parts.length : null,
          commission: r2(p.legs.reduce((s, l) => s + l.commission, 0)),
          realizedPnl: r2(p.legs.reduce((s, l) => s + l.realizedPnl, 0)),
          orderTime: g[0].orderTime,
        },
      });
    });
  }
  drafts.sort((a, b) => String(a.payload.orderTime).localeCompare(String(b.payload.orderTime)));
  const accounts = elements(xml, "FlexStatement").map((x) => x.accountId).filter(Boolean);
  return { drafts, accounts, from: ymd(st.fromDate || "") || "", to: ymd(st.toDate || "") || "" };
}

// ---------- NLV รายวัน (หัวข้อ "Net Asset Value (NAV) in Base" → <EquitySummaryByReportDateInBase>) ----------
// วันที่ = reportDate (วันตลาดอเมริกา) · NLV = total · Realized ของวัน = ผลรวม fifoPnlRealized ของเทรดวันนั้น (ตัวเลข IBKR ตรงๆ)
// ไม่กรองด้วย IBKR_SYNC_FROM (ย้อนหลังได้ทั้งช่วงของ Flex Query) · เจ้าของกดนำเข้าเองในหน้า Daily NLV
export function buildNlv(xml: string): Draft[] {
  const realized = new Map<string, number>();
  for (const t of elements(xml, "Trade")) {
    const d = ymd(t.tradeDate || "");
    if (!d || t.fifoPnlRealized == null || t.fifoPnlRealized === "") continue;
    const k = (t.accountId || "") + "|" + d;
    realized.set(k, (realized.get(k) || 0) + num(t.fifoPnlRealized));
  }
  const out = new Map<string, Draft>();
  for (const e of elements(xml, "EquitySummaryByReportDateInBase")) {
    const d = ymd(e.reportDate || "");
    if (!d || e.total == null || e.total === "") continue;
    const acct = e.accountId || "";
    const rk = acct + "|" + d;
    const rz = realized.has(rk) ? r2(realized.get(rk)!) : null;
    out.set(rk, {
      group_key: "nlv:" + acct + ":" + d, kind: "nlv", trade_date: d, symbol: "NLV", strategy: null,
      payload: { account: acct, nlv: r2(num(e.total)), realized: rz && rz !== 0 ? rz : null, cash: e.cash != null && e.cash !== "" ? r2(num(e.cash)) : null },
    });
  }
  return [...out.values()].sort((a, b) => a.trade_date.localeCompare(b.trade_date));
}

// ---------- วันหมดอายุ token ----------
function tokenInfo() {
  const exp = (Deno.env.get("IBKR_TOKEN_EXPIRES") || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) return { token_expires: null, token_days_left: null };
  const today = new Date().toISOString().slice(0, 10);
  const days = Math.round((Date.parse(exp) - Date.parse(today)) / 86400000);
  return { token_expires: exp, token_days_left: days };
}

// ---------- ซิงค์ 1 รอบ → เขียน ibkr_imports + ibkr_sync_status ----------
// deno-lint-ignore no-explicit-any
async function runSync(admin: any, userId: string, source: "cron" | "manual") {
  const token = Deno.env.get("IBKR_FLEX_TOKEN") || "";
  const queryId = Deno.env.get("IBKR_FLEX_QUERY_ID") || "";
  const syncFrom = (Deno.env.get("IBKR_SYNC_FROM") || "").trim() || undefined;
  const tk = tokenInfo();
  const status: Record<string, unknown> = { user_id: userId, last_run_at: new Date().toISOString(), source, ...tk };
  try {
    if (!token || !queryId) throw new Error("ยังไม่ได้ตั้ง secret IBKR_FLEX_TOKEN / IBKR_FLEX_QUERY_ID");
    const xml = await fetchStatement(token, queryId);
    const { drafts, accounts, from, to } = buildDrafts(xml, syncFrom);
    const nlv = buildNlv(xml);
    let added = 0, nlvAdded = 0;
    if (nlv.length) {
      const { data, error } = await admin.from("ibkr_imports")
        .upsert(nlv.map((d) => ({ ...d, user_id: userId, status: "draft" })), { onConflict: "user_id,group_key", ignoreDuplicates: true }).select("id");
      if (error) throw new Error("บันทึก NLV ลงตาราง ibkr_imports ไม่ได้: " + (error.message || JSON.stringify(error)));
      nlvAdded = (data || []).length;
    }
    if (drafts.length) {
      const rows = drafts.map((d) => ({ ...d, user_id: userId, status: "draft" }));
      // ซ้ำ (group_key เดิม) = ข้าม ไม่ทับสถานะที่เจ้าของยืนยัน/ข้ามไปแล้ว
      const { data, error } = await admin.from("ibkr_imports")
        .upsert(rows, { onConflict: "user_id,group_key", ignoreDuplicates: true }).select("id");
      if (error) throw new Error("บันทึกตาราง ibkr_imports ไม่ได้: " + (error.message || JSON.stringify(error)));
      added = (data || []).length;
    }
    Object.assign(status, { ok: true, message: `${accounts.length} บัญชี · ช่วง ${from} – ${to} · พบ ${drafts.length} รายการ · ใหม่ ${added}` + (nlv.length ? ` · NLV ${nlv.length} วัน (ใหม่ ${nlvAdded})` : ` · ไม่พบ NLV (เพิ่มหัวข้อ NAV ใน Flex Query)`), added, found: drafts.length, period_from: from, period_to: to });
  } catch (e) {
    Object.assign(status, { ok: false, message: String((e as Error)?.message || e).slice(0, 500), added: 0 });
  }
  const { error } = await admin.from("ibkr_sync_status").upsert(status, { onConflict: "user_id" });
  if (error) console.error("[fillbook-ibkr] status:", JSON.stringify(error));
  return status;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "ใช้ได้เฉพาะ POST" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const owner = (Deno.env.get("IBKR_USER_ID") || "").trim();
  const cronSecret = Deno.env.get("FILLBOOK_CRON_SECRET") || "";
  const admin = createClient(url, service);

  let body: { action?: string } = {};
  try { body = await req.json(); } catch { /* body ว่าง = sync */ }

  // ---- pg_cron ----
  const cronHeader = req.headers.get("x-cron-secret") || "";
  if (cronHeader) {
    if (!cronSecret || cronHeader !== cronSecret) return json(401, { error: "cron secret ไม่ถูกต้อง" });
    if (!owner) return json(500, { error: "ยังไม่ได้ตั้ง secret IBKR_USER_ID" });
    return json(200, await runSync(admin, owner, "cron"));
  }

  // ---- เจ้าของกดเองในแอป ----
  const sbUser = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
  const { data: { user } } = await sbUser.auth.getUser();
  if (!user) return json(401, { error: "ต้องเข้าสู่ระบบก่อน" });
  if (!owner || user.id !== owner) return json(403, { error: "บัญชีนี้ยังไม่ได้เชื่อม IBKR" });
  if (body.action === "status") return json(200, tokenInfo());
  return json(200, await runSync(admin, user.id, "manual"));
});
