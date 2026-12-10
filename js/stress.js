/* ============================================================
   stress.js — จำลอง "ถ้าหุ้นลง X% พร้อมกัน" (อ่านอย่างเดียว)
   ------------------------------------------------------------
   ฟังก์ชันล้วน ไม่แตะ DOM → ทดสอบด้วย node ได้
   P/L คิดแบบ "ราคาค้างอยู่ระดับนั้นจนหมดอายุ" (มูลค่าที่แท้จริง/intrinsic)
   → เป็นตัวเลขขั้นต่ำ: ถ้าตัดขาดทุนก่อนหมดอายุ จะเสียมากกว่านี้ (time value + IV พุ่งตอนตลาดลง)
   แปลงขาออปชั่นตามรูปแบบที่แอปเก็บ: strike = ขาขาย · longStrike = ขาซื้อ · entryPrice = พรีเมียมสุทธิ (บวก)
   Exports window.FBStress
   ============================================================ */
(function () {
  var CREDIT_SPREADS = { 'Bull Put Spread': 1, 'Bear Call Spread': 1 };
  var DEBIT_SPREADS = { 'Bull Call Spread': 1, 'Bear Put Spread': 1 };

  function num(v) { return v == null || v === '' || isNaN(+v) ? null : +v; }
  function intrinsic(isPut, k, s) { return isPut ? Math.max(0, k - s) : Math.max(0, s - k); }

  // กำไร/ขาดทุนต่อหุ้น ณ วันหมดอายุ ถ้าราคาหุ้น = s · null = คำนวณไม่ได้ (calendar/diagonal/ข้อมูลไม่ครบ)
  function perShareAtExpiry(t, s) {
    var k = num(t.strike), L = num(t.longStrike), p = num(t.entryPrice);
    if (k == null || p == null || s == null) return null;
    p = Math.abs(p);
    var st = t.strategy || '', isPut = /put/i.test(st);
    if (st === 'Sell Put' || st === 'Sell Call') return p - intrinsic(isPut, k, s);
    if (st === 'Buy Call' || st === 'Buy Call (Leap)' || st === 'Buy Put') return -p + intrinsic(isPut, k, s);
    if (CREDIT_SPREADS[st] || DEBIT_SPREADS[st]) {
      if (L == null) return null;
      var legs = -intrinsic(isPut, k, s) + intrinsic(isPut, L, s);   // ขาย strike · ซื้อ longStrike
      return (CREDIT_SPREADS[st] ? p : -p) + legs;
    }
    return null;
  }
  function plAtExpiry(t, s) {
    var x = perShareAtExpiry(t, s);
    return x == null ? null : x * 100 * Math.max(1, Math.abs(+t.contracts || 1));
  }
  // ขาดทุนสูงสุดตามโครงสร้าง (บวก = $) · null = ไม่จำกัด/ไม่รู้
  function maxLoss(t) {
    var p = Math.abs(num(t.entryPrice) || 0), k = num(t.strike), L = num(t.longStrike), c = Math.max(1, Math.abs(+t.contracts || 1));
    var st = t.strategy || '';
    if (st === 'Sell Call') return null;
    if (st === 'Sell Put') return k == null ? null : Math.max(0, k - p) * 100 * c;
    if (/^Buy /.test(st) || DEBIT_SPREADS[st]) return p * 100 * c;
    if (CREDIT_SPREADS[st]) return (k == null || L == null) ? null : Math.max(0, Math.abs(k - L) - p) * 100 * c;
    return null;
  }

  // trades: ไม้ออปชั่นที่เปิดอยู่ · stocks: [{ ticker, shares, avg }] · prices: { SYM: ราคาล่าสุด }
  // dropPct: 30 = ลง 30% · pick(ticker) → true ถ้าหุ้นตัวนี้ "ลง" (ตัวอื่นราคาเท่าเดิม)
  function scenario(trades, stocks, prices, dropPct, pick) {
    var f = 1 - (+dropPct || 0) / 100;
    pick = pick || function () { return true; };
    var rows = [];
    (trades || []).forEach(function (t) {
      var sym = String(t.ticker || '').toUpperCase().trim(), now = num(prices[sym]);
      var hit = pick(sym), after = now == null ? null : (hit ? now * f : now);
      var plNow = plAtExpiry(t, now), plAfter = plAtExpiry(t, after);
      rows.push({ kind: 'option', id: t.id, ticker: sym, strategy: t.strategy, strike: num(t.strike), longStrike: num(t.longStrike), expiry: t.expiry,
        contracts: Math.abs(+t.contracts || 1), hit: hit, now: now, after: after, plNow: plNow, plAfter: plAfter,
        change: plNow == null || plAfter == null ? null : plAfter - plNow, maxLoss: maxLoss(t) });
    });
    (stocks || []).forEach(function (r) {
      var sym = String(r.ticker || '').toUpperCase().trim(), now = num(prices[sym]), sh = +r.shares || 0;
      var hit = pick(sym), after = now == null ? null : (hit ? now * f : now);
      rows.push({ kind: 'stock', ticker: sym, strategy: 'หุ้น', shares: sh, hit: hit, now: now, after: after,
        plNow: null, plAfter: null, change: now == null ? null : (after - now) * sh, maxLoss: null });
    });
    var hitRows = rows.filter(function (r) { return r.hit; });
    var sum = function (arr, k) { return arr.reduce(function (s, r) { return s + (r[k] || 0); }, 0); };
    return {
      rows: rows,
      hitCount: hitRows.length,
      unknown: hitRows.filter(function (r) { return r.change == null; }).length,
      // ผลต่างจากวันนี้ (ลบ = เสียเพิ่ม) · ออปชั่นนับเฉพาะส่วนที่เปลี่ยนจากราคาปัจจุบัน
      optChange: sum(hitRows.filter(function (r) { return r.kind === 'option'; }), 'change'),
      stockChange: sum(hitRows.filter(function (r) { return r.kind === 'stock'; }), 'change'),
      // P/L รวมของออปชั่น ณ หมดอายุ (เทียบพรีเมียมตอนเปิด)
      optPlAfter: sum(hitRows.filter(function (r) { return r.kind === 'option'; }), 'plAfter'),
    };
  }

  window.FBStress = { perShareAtExpiry: perShareAtExpiry, plAtExpiry: plAtExpiry, maxLoss: maxLoss, scenario: scenario };
})();
