/* ============================================================
   ibkr.js — แปลง "ร่างเทรดจาก IBKR" (ตาราง ibkr_imports) เป็นค่าในฟอร์มบันทึกเทรด · window.FBIbkr
   ------------------------------------------------------------
   ฟังก์ชันล้วน (ไม่แตะ Store / Supabase) · ตัวเลขทุกตัวมาจาก IBKR ตรงๆ
   draft = แถวจาก ibkr_imports: { kind, trade_date, symbol, strategy, payload: { legs, commission, realizedPnl, combo } }
   leg   = { asset, symbol, putCall, strike, expiry, side (+1 ซื้อ / -1 ขาย), qty, price, commission, realizedPnl, openClose, notes }
   ฟอร์ม = รูปแบบเดียวกับ emptyTrade() ใน trades.jsx · strike = ขาขาย · longStrike = ขาซื้อ
   ============================================================ */
(function () {
  var TWO_STRIKES = ['Bull Put Spread', 'Bear Call Spread', 'Bull Call Spread', 'Bear Put Spread', 'Diagonal Spread'];
  var MULTI = TWO_STRIKES.concat(['Calendar Spread', 'Synthetic Long']);
  var KIND_LABEL = { open: 'เปิดใหม่', close: 'ปิด', expire: 'หมดอายุ', assign: 'โดน assign', exercise: 'ใช้สิทธิ์', stock: 'หุ้น' };

  function legs(d) { return (d && d.payload && d.payload.legs) || []; }
  function num(x) { return x == null || x === '' ? null : +x; }
  // ขาตอนเปิด: ฝั่งปิดทิศกลับด้าน (ปิดขาขาย = ซื้อคืน)
  function openSide(l) { return l.openClose === 'C' ? -l.side : l.side; }
  function sellLeg(ls) { return ls.filter(function (l) { return openSide(l) < 0; })[0]; }
  function buyLeg(ls) { return ls.filter(function (l) { return openSide(l) > 0; })[0]; }
  function signFor(strategy) {
    return window.TL && window.TL.defaultContractSign ? window.TL.defaultContractSign(strategy)
      : (/^Sell |Bull Put|Bear Call/.test(strategy) ? -1 : 1);
  }

  function legText(l) {
    if (l.asset === 'STK') return (l.side > 0 ? 'ซื้อ ' : 'ขาย ') + l.qty + ' หุ้น @' + l.price;
    return (l.side > 0 ? '+' : '−') + l.qty + ' ' + l.strike + (l.putCall === 'P' ? 'P' : 'C') + ' ' + (l.expiry || '') + ' @' + l.price;
  }

  // ---- ร่าง "เปิดใหม่" → ฟอร์มเทรดใหม่ ----
  function openForm(d, base) {
    var ls = legs(d), st = d.strategy;
    var f = Object.assign({}, base, {
      assetType: 'option', date: d.trade_date, ticker: d.symbol, strategy: st, status: 'Opened',
      feeOpen: num(d.payload.commission) || 0, feeClose: null, openNote: '', closeNote: '',
      closeDate: null, exitPrice: null, result: '',
    });
    if (ls.length === 1) {
      var l = ls[0];
      Object.assign(f, { strike: l.strike, expiry: l.expiry, entryPrice: l.price, qty: l.qty, side: l.side });
    } else {
      var s = sellLeg(ls), b = buyLeg(ls);
      Object.assign(f, { qty: s.qty, side: signFor(st), sellEntry: s.price, buyEntry: b.price, expiry: s.expiry });
      if (st === 'Calendar Spread') Object.assign(f, { strike: s.strike, longStrike: null, farExpiry: b.expiry });
      else if (st === 'Diagonal Spread') Object.assign(f, { strike: s.strike, longStrike: b.strike, farExpiry: b.expiry });
      else if (st === 'Synthetic Long') Object.assign(f, { strike: s.strike, longStrike: null });
      else Object.assign(f, { strike: s.strike, longStrike: b.strike });
    }
    if (d.payload.combo) f.openNote = 'ส่วนหนึ่งของ ' + d.payload.combo + ' (นำเข้าจาก IBKR)';
    return f;
  }

  // ---- ร่าง "ปิด / หมดอายุ / assign" → หาไม้ที่เปิดอยู่ในสมุดที่ตรงกัน ----
  function candidates(d, trades) {
    var ls = legs(d);
    if (!ls.length || ls[0].asset !== 'OPT') return [];
    var sym = String(d.symbol || '').toUpperCase();
    var open = (trades || []).filter(function (t) {
      return t && (t.assetType || 'option') === 'option' && t.status === 'Opened' && String(t.ticker || '').toUpperCase() === sym;
    });
    var out;
    if (ls.length === 1) {
      var l = ls[0], short = openSide(l) < 0;
      out = open.filter(function (t) {
        if (MULTI.indexOf(t.strategy) !== -1) return false;
        return t.expiry === l.expiry && +t.strike === +l.strike && ((t.contracts || 0) < 0) === short;
      });
    } else {
      var s = sellLeg(ls), b = buyLeg(ls);
      if (!s || !b) return [];
      out = open.filter(function (t) {
        if (MULTI.indexOf(t.strategy) === -1 || t.expiry !== s.expiry || +t.strike !== +s.strike) return false;
        if (TWO_STRIKES.indexOf(t.strategy) !== -1) return +t.longStrike === +b.strike;
        return true;
      });
    }
    // FIFO: ไม้เก่าสุดก่อน
    return out.sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });
  }

  // ฟอร์มปิดไม้ (ใช้ร่วมกับปุ่มปิดบางส่วนในฟอร์มเดิม: qtyClosed < qty = แยกไม้ให้เอง)
  function closeForm(d, tradeForm) {
    var ls = legs(d), qty = ls.length ? ls[0].qty : 0;
    var full = Math.abs(tradeForm.qty || 0);
    var pnl = num(d.payload.realizedPnl);
    var notes = { expire: 'หมดอายุ (IBKR)', assign: 'โดน assign (IBKR) — เช็คหุ้นที่ได้รับในหน้าหุ้น', exercise: 'ใช้สิทธิ์ (IBKR) — เช็คหุ้นในหน้าหุ้น' };
    var f = Object.assign({}, tradeForm, {
      status: 'Closed', closeDate: d.trade_date, qtyClosed: Math.min(qty, full) || full,
      feeClose: num(d.payload.commission) || 0,
      result: pnl == null ? (tradeForm.result || '') : (pnl >= 0 ? 'Win' : 'Loss'),
    });
    if (notes[d.kind]) f.closeNote = tradeForm.closeNote ? tradeForm.closeNote + ' · ' + notes[d.kind] : notes[d.kind];
    if (ls.length === 1) f.exitPrice = ls[0].price;
    else {
      var s = sellLeg(ls), b = buyLeg(ls);
      f.sellExit = s ? s.price : 0; f.buyExit = b ? b.price : 0;
    }
    return f;
  }

  // ร่างเปิดใหม่ที่อาจบันทึกมือไว้แล้ว (ตัว + วันที่ + วันหมดอายุ + strike ตรงกัน)
  function maybeDuplicate(d, trades) {
    if (d.kind !== 'open') return null;
    var ls = legs(d), sym = String(d.symbol || '').toUpperCase();
    var strikes = ls.map(function (l) { return +l.strike; });
    return (trades || []).filter(function (t) {
      return t && String(t.ticker || '').toUpperCase() === sym && t.date === d.trade_date && t.expiry === (ls[0] && ls[0].expiry)
        && (strikes.indexOf(+t.strike) !== -1 || strikes.indexOf(+t.longStrike) !== -1);
    })[0] || null;
  }

  window.FBIbkr = { KIND_LABEL: KIND_LABEL, legText: legText, openForm: openForm, candidates: candidates, closeForm: closeForm, maybeDuplicate: maybeDuplicate, sellLeg: sellLeg, buyLeg: buyLeg };
})();
