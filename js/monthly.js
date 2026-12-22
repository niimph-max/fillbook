/* ============================================================
   monthly.js — สรุปผลรายเดือน + "ทำตามแผนไหม" (ฟังก์ชันล้วน ไม่มี UI)
   ------------------------------------------------------------
   window.FBMonthly.months(trades)                → ['2026-12', …] ใหม่→เก่า
   window.FBMonthly.report(trades, 'YYYY-MM', o)  → ตัวเลขทั้งหมดของเดือนนั้น
     o = { plans (settings.plans), themeGroups (settings.checklist.themeGroups) }
   ตัวเลขทุกตัวคิดจากข้อมูลเทรดตรงๆ ไม่ผ่าน AI
   แผนของแต่ละไม้: จับคู่กับ settings.plans (ticker + วันหมดอายุ + strike)
   ถ้าไม่เจอ → อ่านจากบันทึกเปิดไม้ (openNote ที่หน้า "เช็คก่อนเทรด" ใส่ให้)
   ============================================================ */
(function () {
  var isOpt = function (t) { return (t.assetType || 'option') === 'option'; };
  var num = function (v) { return v == null || v === '' || isNaN(+v) ? null : +v; };

  function closedOpts(trades) {
    var T = window.TL;
    return (trades || []).filter(function (t) { return isOpt(t) && T.isRealized(t) && t.closeDate; });
  }
  function months(trades) {
    var s = {};
    closedOpts(trades).forEach(function (t) { s[t.closeDate.slice(0, 7)] = 1; });
    return Object.keys(s).sort().reverse();
  }

  function stats(list) {
    var net = 0, gw = 0, gl = 0, wins = 0, losses = 0, best = null, worst = null;
    list.forEach(function (t) {
      var pl = +t.pl || 0; net += pl;
      if (pl > 0) { gw += pl; wins++; } else if (pl < 0) { gl += -pl; losses++; }
      if (!best || pl > (+best.pl || 0)) best = t;
      if (!worst || pl < (+worst.pl || 0)) worst = t;
    });
    return { n: list.length, net: net, wins: wins, losses: losses, winRate: list.length ? wins / list.length : 0,
      avg: list.length ? net / list.length : 0, avgWin: wins ? gw / wins : 0, avgLoss: losses ? -gl / losses : 0,
      profitFactor: gl > 0 ? gw / gl : null, best: best, worst: worst };
  }
  function groupStats(list, keyFn) {
    var g = {};
    list.forEach(function (t) { var k = keyFn(t); (g[k] = g[k] || []).push(t); });
    return Object.keys(g).map(function (k) { var s = stats(g[k]); s.key = k; return s; })
      .sort(function (a, b) { return b.net - a.net; });
  }

  // ---- แผนของไม้นี้ --------------------------------------------------------
  function planFromNote(note) {
    if (!note) return null;
    var m, p = {}, hit = false;
    var grab = function (re, key) { m = note.match(re); if (m) { p[key] = +m[1]; hit = true; } };
    grab(/ปิดที่กำไร\s*([\d.]+)\s*%/, 'targetPct');
    grab(/เป้ากำไร\s*([\d.]+)\s*%/, 'targetPct');
    grab(/ตัดขาดทุน\s*([\d.]+)\s*×/, 'stopMult');
    grab(/stop เมื่อมูลค่า\s*≤\s*([\d.]+)\s*%/, 'stopValuePct');
    grab(/ปิดเมื่อเหลือ\s*(\d+)\s*DTE/, 'closeDte');
    grab(/ทบทวนเมื่อเหลือ\s*(\d+)\s*DTE/, 'reviewDte');
    m = note.match(/ฝ่ากฎแดง\s*\(([^)]*)\)/);
    if (m) { p.redRules = m[1].split(',').map(function (x) { return x.trim(); }).filter(Boolean); p.red = true; hit = true; }
    return hit ? p : null;
  }
  function planOf(t, plans) {
    var tk = String(t.ticker || '').toUpperCase();
    var cands = (plans || []).filter(function (x) {
      return String(x.ticker || '').toUpperCase() === tk && x.expiry === t.expiry &&
        (x.strike == null || t.strike == null || +x.strike === +t.strike) && (!x.strategy || x.strategy === t.strategy);
    });
    // เลือกแผนล่าสุดที่บันทึกไม่เกินวันเปิดไม้ (ถ้าไม่มี ใช้อันล่าสุด)
    var before = cands.filter(function (x) { return !x.at || !t.date || x.at <= t.date; });
    var sp = (before.length ? before : cands)[0];
    if (sp) {
      return { src: 'plan', targetPct: num(sp.targetPct), stopMult: num(sp.stopMult), stopValuePct: num(sp.stopValuePct),
        closeDte: num(sp.closeDte), reviewDte: num(sp.reviewDte),
        red: !!(sp.redRules && sp.redRules.length), redRules: sp.redRules || [], redReason: sp.redReason || '' };
    }
    var np = planFromNote(t.openNote);
    if (np) { np.src = 'note'; np.red = !!np.red; np.redRules = np.redRules || []; return np; }
    return null;
  }

  // ---- ผลจริงเทียบแผน ------------------------------------------------------
  // cls: target (ถึงเป้า) · early (ปิดก่อนเป้า แต่กำไร) · stop (ขาดทุนอยู่ในกรอบ) · over (ขาดทุนเกินแผน) · na (เทียบไม่ได้)
  var TOL = 5;   // ยอมให้คลาดได้ 5 จุด % (ราคา fill ไม่เป๊ะ)
  function judge(t, p) {
    var C = window.FBChecklist, T = window.TL;
    var type = C ? C.classify(t.strategy) : 'UNKNOWN';
    var e = num(t.entryPrice), x = num(t.exitPrice);
    var out = { type: type, cls: 'na', pct: null, late: false, dteAtClose: null };
    if (t.expiry && t.closeDate) out.dteAtClose = T.daysBetween(t.closeDate, t.expiry);
    var planDte = type === 'CREDIT' ? p.closeDte : p.reviewDte;
    if (planDte != null && out.dteAtClose != null && out.dteAtClose < planDte) out.late = true;
    if (e == null || x == null || !(Math.abs(e) > 0)) return out;
    e = Math.abs(e); x = Math.abs(x);
    if (type === 'CREDIT') {
      var cap = (e - x) / e * 100;                    // % ของพรีเมียมที่เก็บได้ (ลบ = ขาดทุน)
      out.pct = cap;
      if (cap > 0) out.cls = (p.targetPct != null && cap >= p.targetPct - TOL) ? 'target' : (p.targetPct != null ? 'early' : 'na');
      else if (p.stopMult != null) out.cls = (-cap / 100) <= p.stopMult * 1.1 ? 'stop' : 'over';
      else out.cls = 'na';
    } else if (type === 'LONG_OPTION' || type === 'DEBIT_SPREAD') {
      var gain = (x - e) / e * 100;                   // % กำไรเทียบเงินที่จ่าย
      out.pct = gain;
      var hitPct = gain;
      if (type === 'DEBIT_SPREAD') {
        var w = (t.strike != null && t.longStrike != null) ? Math.abs(t.strike - t.longStrike) : null;
        hitPct = (w != null && w - e > 0) ? (x - e) / (w - e) * 100 : null;   // % ของกำไรสูงสุด
      }
      if (gain > 0) out.cls = (p.targetPct != null && hitPct != null) ? (hitPct >= p.targetPct - TOL ? 'target' : 'early') : 'na';
      else if (p.stopValuePct != null) out.cls = (x / e * 100) >= p.stopValuePct - TOL - 5 ? 'stop' : 'over';
      else out.cls = 'na';
    }
    return out;
  }

  var CLS_LABEL = { target: 'ถึงเป้ากำไร', early: 'ปิดก่อนถึงเป้า', stop: 'ขาดทุนในกรอบที่ตั้งไว้', over: 'ขาดทุนเกินแผน', na: 'เทียบไม่ได้' };

  function report(trades, month, o) {
    o = o || {};
    var C = window.FBChecklist;
    var all = closedOpts(trades);
    var list = all.filter(function (t) { return t.closeDate.slice(0, 7) === month; })
      .sort(function (a, b) { return a.closeDate.localeCompare(b.closeDate); });
    var d = new Date(month + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1);
    var prevKey = d.toISOString().slice(0, 7);
    var prev = all.filter(function (t) { return t.closeDate.slice(0, 7) === prevKey; });
    var theme = function (t) { return (C && C.themeOf(t.ticker, o.themeGroups)) || 'ไม่อยู่ในธีม'; };

    var rows = list.map(function (t) {
      var p = planOf(t, o.plans);
      return { t: t, plan: p, j: p ? judge(t, p) : null };
    });
    var withPlan = rows.filter(function (r) { return r.plan; });
    var count = { target: 0, early: 0, stop: 0, over: 0, na: 0 };
    withPlan.forEach(function (r) { count[r.j.cls]++; });
    var judged = count.target + count.early + count.stop + count.over;
    var redRows = withPlan.filter(function (r) { return r.plan.red; });

    // ฝืนข้อแดง vs ไม่ฝืน — นับทุกเดือน (เดือนเดียวตัวอย่างน้อยเกิน)
    var allPlan = all.map(function (t) { return { t: t, plan: planOf(t, o.plans) }; }).filter(function (r) { return r.plan; });
    var redAll = stats(allPlan.filter(function (r) { return r.plan.red; }).map(function (r) { return r.t; }));
    var cleanAll = stats(allPlan.filter(function (r) { return !r.plan.red; }).map(function (r) { return r.t; }));

    var self = { 'ตามแผน': 0, 'ออกนอกแผน': 0, 'ไม่มีแผน': 0 }, pendingReview = 0, lessons = [];
    list.forEach(function (t) {
      if (!t.review) { pendingReview++; return; }
      if (t.review.plan && self[t.review.plan] != null) self[t.review.plan]++;
      if (t.review.lesson && t.review.lesson.trim()) lessons.push({ t: t, text: t.review.lesson.trim() });
    });

    return {
      month: month, prevKey: prevKey, n: list.length,
      kpi: stats(list), prev: prev.length ? stats(prev) : null,
      byStrategy: groupStats(list, function (t) { return t.strategy || '—'; }),
      byTheme: groupStats(list, theme),
      rows: rows,
      adherence: {
        withPlan: withPlan.length, noPlan: rows.length - withPlan.length, count: count, judged: judged,
        inPlan: count.target + count.stop,                       // ทำตามแผน = ถึงเป้า หรือ ตัดขาดทุนในกรอบ
        late: withPlan.filter(function (r) { return r.j.late; }),
        over: withPlan.filter(function (r) { return r.j.cls === 'over'; }),
        early: withPlan.filter(function (r) { return r.j.cls === 'early'; }),
        red: redRows,
      },
      redAll: redAll, cleanAll: cleanAll,
      self: self, pendingReview: pendingReview, lessons: lessons,
    };
  }

  window.FBMonthly = { months: months, report: report, planOf: planOf, planFromNote: planFromNote, judge: judge, stats: stats, CLS_LABEL: CLS_LABEL };
})();
