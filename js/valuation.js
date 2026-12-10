/* ============================================================
   valuation.js — มูลค่าที่เหมาะสมของหุ้น (กรอกเองจาก Qualtrim)
   ------------------------------------------------------------
   ฟังก์ชันล้วน ไม่แตะ DOM → ทดสอบด้วย node ได้
   ข้อมูลอยู่ใน settings.valuations[SYMBOL] = { bear, base, bull, date, note, asm, ret }
     ret = ผลตอบแทนที่ต้องการ (%/ปี) ที่ใช้ตอนประเมินตัวนี้ (คัดจาก settings.valuationReturn ตอนบันทึก)
     bear/base/bull = มูลค่าต่อหุ้น กรณีแย่ / กลาง / ดี · date = วันที่ประเมิน (YYYY-MM-DD)
     asm = สมมติฐานต่อกรณี (ไม่บังคับ) { bear: { g, pe }, base: {...}, bull: {...} }
       g = %โตต่อปี (ติดลบได้) · pe = ตัวคูณ P/E (หรือ P/FCF) ที่ใช้ — เก็บไว้ดู แอปไม่คำนวณจากค่านี้
   ใช้โดย valuation.jsx (หน้า + ป้าย), plan.jsx (เช็คก่อนเทรด), watchlist.jsx
   Exports window.FBValue
   ============================================================ */
(function () {
  var STALE_DAYS = 100;   // เกิน ~1 ไตรมาส → ควรอัปเดตหลังงบออก

  function n(v) { return v == null || v === '' || isNaN(+v) || +v <= 0 ? null : +v; }
  function sym(s) { return String(s || '').toUpperCase().trim(); }

  function g(v) { return v == null || v === '' || isNaN(+v) ? null : +v; }   // %โต ติดลบได้
  var CASES = ['bear', 'base', 'bull'];
  var DEFAULT_RETURN = 15;   // ผลตอบแทนที่ต้องการ (%/ปี) ค่าเริ่มต้น
  function desiredReturn(settings) { var r = n(settings && settings.valuationReturn); return r == null ? DEFAULT_RETURN : r; }

  // สมมติฐานต่อกรณี · คืน null ถ้าว่างทั้งหมด
  function cleanAsm(a) {
    if (!a || typeof a !== 'object') return null;
    var out = {}, any = false;
    CASES.forEach(function (k) {
      var c = a[k] || {}, o = { g: g(c.g), pe: n(c.pe) };
      if (o.g != null || o.pe != null) { out[k] = o; any = true; }
    });
    return any ? out : null;
  }

  // ทำความสะอาดข้อมูล 1 ตัว · คืน null ถ้าไม่มีมูลค่าสักช่อง
  function clean(v) {
    if (!v || typeof v !== 'object') return null;
    var o = { bear: n(v.bear), base: n(v.base), bull: n(v.bull), date: v.date || null, note: v.note ? String(v.note) : '' };
    var a = cleanAsm(v.asm);
    if (a) o.asm = a;
    if (n(v.ret) != null) o.ret = n(v.ret);
    return (o.bear == null && o.base == null && o.bull == null) ? null : o;
  }

  // ข้อความสมมติฐาน 1 กรณี เช่น "โต 15% · P/E 25" ('' ถ้าไม่มี)
  function asmText(v, k) {
    var c = v && v.asm && v.asm[k];
    if (!c) return '';
    var p = [];
    if (c.g != null) p.push('โต ' + fmt(c.g) + '%');
    if (c.pe != null) p.push('P/E ' + fmt(c.pe));
    return p.join(' · ');
  }
  function get(settings, s) {
    var m = (settings && settings.valuations) || {};
    return clean(m[sym(s)]);
  }

  function daysSince(date, today) {
    if (!date) return null;
    var a = Date.parse(date + 'T00:00:00Z'), b = Date.parse((today || new Date().toISOString().slice(0, 10)) + 'T00:00:00Z');
    return isNaN(a) || isNaN(b) ? null : Math.round((b - a) / 86400000);
  }
  function stale(v, today) { var d = v && daysSince(v.date, today); return d != null && d > STALE_DAYS; }

  // ลำดับไม่ถูก (แย่ > กลาง > ดี) → เตือนตอนกรอก
  function orderProblem(v) {
    if (!v) return '';
    if (v.bear != null && v.base != null && v.bear > v.base) return 'มูลค่ากรณีแย่สูงกว่ากรณีกลาง';
    if (v.base != null && v.bull != null && v.base > v.bull) return 'มูลค่ากรณีกลางสูงกว่ากรณีดี';
    if (v.bear != null && v.bull != null && v.bear > v.bull) return 'มูลค่ากรณีแย่สูงกว่ากรณีดี';
    return '';
  }

  // ราคาเทียบมูลค่า → โซน · tone: good (ถูก) · ok (ในช่วง) · bad (แพง)
  function zone(v, price) {
    var p = n(price);
    if (!v || p == null) return null;
    var mid = v.base != null ? v.base : (v.bear != null && v.bull != null ? (v.bear + v.bull) / 2 : (v.bear != null ? v.bear : v.bull));
    var gap = mid ? (mid - p) / mid * 100 : null;   // + = ราคาต่ำกว่ามูลค่ากลาง (มีส่วนเผื่อ)
    var z;
    if (v.bear != null && p <= v.bear) z = { id: 'below_bear', label: 'ต่ำกว่ามูลค่ากรณีแย่', short: 'ถูกมาก', tone: 'good' };
    else if (v.base != null && p <= v.base) z = { id: 'below_base', label: 'ต่ำกว่ามูลค่ากลาง', short: 'ต่ำกว่ามูลค่า', tone: 'good' };
    else if (v.bull != null && p <= v.bull) z = { id: 'in_range', label: 'สูงกว่ามูลค่ากลาง แต่ยังไม่เกินกรณีดี', short: 'ในช่วงมูลค่า', tone: 'ok' };
    else if (v.bull != null) z = { id: 'above_bull', label: 'แพงกว่ามูลค่ากรณีดี', short: 'แพง', tone: 'bad' };
    else z = { id: 'above_base', label: 'สูงกว่ามูลค่ากลาง', short: 'สูงกว่ามูลค่า', tone: 'ok' };
    z.gapPct = gap;   // ส่วนเผื่อความปลอดภัย (margin of safety) เทียบมูลค่ากลาง
    return z;
  }

  function fmt(x) { return x == null ? '—' : (Math.round(x * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function rangeText(v) {
    if (!v) return '—';
    return ['แย่ ' + fmt(v.bear), 'กลาง ' + fmt(v.base), 'ดี ' + fmt(v.bull)].join(' · ');
  }

  // ---- แถวในหน้าเช็คก่อนเทรด (sev 'note' เสมอ = ข้อมูล ไม่นับผ่าน/ไม่ผ่าน ไม่เปลี่ยนผลกฎเดิม) ----
  // ctx: { strike, longStrike, spot, today }
  var BULL_SELL = { 'Sell Put': 1, 'Bull Put Spread': 1 };
  var BEAR_SELL = { 'Sell Call': 1, 'Bear Call Spread': 1 };
  var BULL_BUY = { 'Bull Call Spread': 1, 'Buy Call': 1, 'Buy Call (Leap)': 1 };
  var BEAR_BUY = { 'Bear Put Spread': 1, 'Buy Put': 1 };

  function checkRow(strategy, v, ctx) {
    ctx = ctx || {};
    var row = function (detail, value) { return { id: 'valuation', label: 'มูลค่าหุ้น (จาก Qualtrim)', sev: 'note', detail: detail, value: value }; };
    if (!v) return row('ยังไม่ได้กรอกมูลค่าของหุ้นตัวนี้ — กรอกได้ที่เมนู "มูลค่าหุ้น"', '—');
    var k = n(ctx.strike), spot = n(ctx.spot), d;
    var age = daysSince(v.date, ctx.today);
    var tail = stale(v, ctx.today) ? ' · ประเมินไว้ ' + age + ' วันก่อน ควรอัปเดตหลังงบ' : '';

    if (BULL_SELL[strategy]) {
      if (k == null) return row(rangeText(v) + ' — ใส่ strike ขาขายเพื่อเทียบ' + tail, 'กลาง ' + fmt(v.base));
      if (v.bear != null && k <= v.bear) d = 'strike ' + fmt(k) + ' ต่ำกว่ามูลค่ากรณีแย่ (' + fmt(v.bear) + ') — ถ้าโดน assign ได้หุ้นต่ำกว่ามูลค่าแม้กรณีแย่';
      else if (v.base != null && k <= v.base) d = 'strike ' + fmt(k) + ' ต่ำกว่ามูลค่ากลาง (' + fmt(v.base) + ') แต่สูงกว่ากรณีแย่ (' + fmt(v.bear) + ')';
      else d = 'strike ' + fmt(k) + ' สูงกว่ามูลค่ากลาง (' + fmt(v.base) + ') — ถ้าโดน assign ได้หุ้นแพงกว่ามูลค่าที่ประเมินไว้';
      var pk = v.base ? (k - v.base) / v.base * 100 : null;   // strike ห่างมูลค่ากลางกี่ %
      return row(d + tail, pk == null ? '—' : (pk >= 0 ? '+' : '-') + Math.abs(pk).toFixed(0) + '% vs กลาง');
    }
    if (BEAR_SELL[strategy]) {
      if (k == null) return row(rangeText(v) + ' — ใส่ strike ขาขายเพื่อเทียบ' + tail, 'ดี ' + fmt(v.bull));
      if (v.bull != null && k >= v.bull) d = 'strike ' + fmt(k) + ' สูงกว่ามูลค่ากรณีดี (' + fmt(v.bull) + ') — ราคาต้องขึ้นเกินมูลค่าที่ประเมินไว้ถึงจะเสียหาย';
      else d = 'strike ' + fmt(k) + ' ยังต่ำกว่ามูลค่ากรณีดี (' + fmt(v.bull) + ') — ถ้าข่าวดี ราคามีที่ให้วิ่งถึง strike';
      return row(d + tail, 'ดี ' + fmt(v.bull));
    }
    var z = zone(v, spot);
    if (!z) return row(rangeText(v) + ' — ใส่ราคาหุ้นเพื่อเทียบ' + tail, 'กลาง ' + fmt(v.base));
    var gapTxt = z.gapPct == null ? '' : (z.gapPct >= 0 ? 'ต่ำกว่ามูลค่ากลาง ' + z.gapPct.toFixed(0) + '%' : 'สูงกว่ามูลค่ากลาง ' + Math.abs(z.gapPct).toFixed(0) + '%');
    if (BULL_BUY[strategy]) d = 'ราคา ' + fmt(spot) + ' ' + z.label + (z.tone === 'bad' ? ' — ซื้อฝั่งขึ้นตอนราคาแพงกว่ามูลค่า' : '') + ' (' + rangeText(v) + ')';
    else if (BEAR_BUY[strategy]) d = 'ราคา ' + fmt(spot) + ' ' + z.label + (z.tone === 'good' ? ' — เล่นฝั่งลงตอนราคาต่ำกว่ามูลค่า' : '') + ' (' + rangeText(v) + ')';
    else d = 'ราคา ' + fmt(spot) + ' ' + z.label + ' (' + rangeText(v) + ')';
    return row(d + tail, gapTxt || z.short);
  }

  window.FBValue = {
    STALE_DAYS: STALE_DAYS, DEFAULT_RETURN: DEFAULT_RETURN, desiredReturn: desiredReturn, clean: clean, get: get, zone: zone, stale: stale, daysSince: daysSince,
    orderProblem: orderProblem, rangeText: rangeText, asmText: asmText, fmt: fmt, checkRow: checkRow,
  };
})();
