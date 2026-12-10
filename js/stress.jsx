/* ============================================================
   stress.jsx — หน้า "จำลองหุ้นลง" (#stress) · อ่านอย่างเดียว ไม่แก้ข้อมูลเทรด
   ------------------------------------------------------------
   ถ้าหุ้น (ทั้งพอร์ต หรือเฉพาะธีม) ลง X% พร้อมกัน → ไม้ที่เปิดอยู่ + หุ้นที่ถือ เสียเท่าไร เทียบ NLV
   คำนวณด้วย FBStress (stress.js) · ราคาดึงจาก quote (ผ่าน window.useQuotePrices ใน valuation.jsx)
   Exports window.StressPage
   ============================================================ */
(function () {
  const { useState, useMemo } = React;
  const DROPS = [10, 20, 30, 40, 50];

  function StressPage() {
    const T = window.TL, ST = window.FBStress, C = window.FBChecklist;
    const state = window.useStore();
    const settings = window.useSettings();
    const CS = C.merge(settings.checklist);
    const [drop, setDrop] = useState(30);
    const [scope, setScope] = useState(() => (CS.themeGroups.AI_SEMI ? 'AI_SEMI' : 'ALL'));

    const trades = state.trades.filter(t => (t.assetType || 'option') === 'option' && t.status === 'Opened');
    const stocks = useMemo(() => {
      try { return (T.positionsSummary ? T.positionsSummary(state.positions).held : []).map(r => ({ ticker: r.ticker, shares: r.shares })); }
      catch (e) { return []; }
    }, [state.positions]);
    const syms = [...new Set([...trades.map(t => String(t.ticker || '').toUpperCase().trim()), ...stocks.map(s => String(s.ticker).toUpperCase().trim())].filter(Boolean))].sort();
    const prices = window.useQuotePrices ? window.useQuotePrices(syms, {}) : {};
    const loading = syms.some(s => prices[s] == null);

    const daily = state.daily.filter(d => d && d.date).sort((a, b) => a.date.localeCompare(b.date));
    const nlv = daily.length ? (daily[daily.length - 1].nlv || 0) : 0;
    const cash = (state.portfolio && state.portfolio.cash) || 0;

    const themeOf = s => C.themeOf(s, CS.themeGroups);
    const pick = scope === 'ALL' ? () => true : s => themeOf(s) === scope;
    const sc = ST.scenario(trades, stocks, prices, drop, pick);
    const total = sc.optChange + sc.stockChange;
    const pct = nlv ? total / nlv * 100 : null;
    const hitRows = sc.rows.filter(r => r.hit);
    const otherN = sc.rows.length - hitRows.length;
    const money = x => x == null ? '—' : T.fmtMoney(x);
    const signed = x => x == null ? '—' : (x >= 0 ? '+' : '') + T.fmtMoney(x);
    const tone = x => x == null ? undefined : x < 0 ? 'var(--neg-bright)' : x > 0 ? 'var(--pos-bright)' : undefined;
    const legTxt = r => r.kind === 'stock' ? r.shares + ' หุ้น'
      : (r.strategy || '') + ' ' + (r.strike != null ? r.strike : '') + (r.longStrike != null ? '/' + r.longStrike : '') + ' ×' + r.contracts + (r.expiry ? ' · ' + T.fmtDateShort(r.expiry) : '');

    return (
      <div className="content" data-ozl-skip>
        <div className="faint" style={{ fontSize: 12.5, marginBottom: 12, lineHeight: 1.6 }}>
          ถ้าหุ้นลงพร้อมกัน ไม้ที่เปิดอยู่ + หุ้นที่ถือ จะเสียเท่าไร — ใช้ดูว่า "วันที่แย่ที่สุด" ของพอร์ตหน้าตาเป็นยังไง ก่อนเปิดไม้เพิ่ม · หน้านี้อ่านอย่างเดียว ไม่แก้ข้อมูล
        </div>

        <div className="card card-pad stress-ctl">
          <div>
            <div className="faint" style={{ fontSize: 12, marginBottom: 6 }}>หุ้นลง</div>
            <div className="stress-chips">
              {DROPS.map(d => <button key={d} className={'btn btn-sm' + (drop === d ? ' btn-primary' : '')} onClick={() => setDrop(d)}>−{d}%</button>)}
            </div>
          </div>
          <div>
            <div className="faint" style={{ fontSize: 12, marginBottom: 6 }}>ลงเฉพาะ</div>
            <div className="stress-chips">
              <button className={'btn btn-sm' + (scope === 'ALL' ? ' btn-primary' : '')} onClick={() => setScope('ALL')}>ทุกตัว</button>
              {Object.keys(CS.themeGroups).map(g => <button key={g} className={'btn btn-sm' + (scope === g ? ' btn-primary' : '')} onClick={() => setScope(g)}>{g}</button>)}
            </div>
          </div>
        </div>

        <div className="val-kpis" style={{ marginTop: 14 }}>
          <div className="card card-pad">
            <div className="faint" style={{ fontSize: 12 }}>เสียเพิ่มจากวันนี้</div>
            <div className="num stress-kpi-v" style={{ fontSize: 22, fontWeight: 700, color: tone(total) }}>{signed(total)}</div>
            <div className="faint" style={{ fontSize: 11.5, marginTop: 3 }}>ออปชั่น {signed(sc.optChange)} · หุ้น {signed(sc.stockChange)}</div>
          </div>
          <div className="card card-pad">
            <div className="faint" style={{ fontSize: 12 }}>เทียบ NLV</div>
            <div className="num stress-kpi-v" style={{ fontSize: 22, fontWeight: 700, color: tone(total) }}>{pct == null ? '—' : pct.toFixed(1) + '%'}</div>
            <div className="faint" style={{ fontSize: 11.5, marginTop: 3 }}>NLV {money(nlv)}{nlv ? ' → ' + money(nlv + total) : ''}</div>
          </div>
          <div className="card card-pad">
            <div className="faint" style={{ fontSize: 12 }}>เงินสด</div>
            <div className="num stress-kpi-v" style={{ fontSize: 22, fontWeight: 700 }}>{money(cash)}</div>
            <div className="faint" style={{ fontSize: 11.5, marginTop: 3 }}>{nlv ? (cash / nlv * 100).toFixed(0) + '% ของ NLV' : 'ใส่ NLV ในหน้า Daily NLV'}{cash && total < 0 ? ' · พอจ่าย ' + (cash >= -total ? '✓' : '✗') : ''}</div>
          </div>
        </div>

        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-head val-head">
            <span style={{ fontWeight: 700 }}>ไม้ที่โดน ({hitRows.length})</span>
            <span className="faint" style={{ fontSize: 12 }}>{loading ? 'กำลังโหลดราคา…' : otherN ? otherN + ' รายการนอกกลุ่ม ราคาเท่าเดิม' : ''}</span>
          </div>
          {hitRows.length === 0 && <div className="faint" style={{ padding: '18px 16px', fontSize: 13 }}>ไม่มีไม้ที่เปิดอยู่หรือหุ้นที่ถือในกลุ่มนี้</div>}
          {hitRows.map((r, i) => (
            <div className="stress-row" key={r.kind + (r.id || r.ticker) + i}>
              <div className="stress-row-main">
                <span className="tkr" style={{ fontSize: 14, minWidth: 54 }}>{r.ticker}</span>
                <span className="faint stress-leg">{legTxt(r)}</span>
              </div>
              <div className="stress-row-nums num">
                <span className="faint">{r.now == null ? '…' : T.fmtNum ? T.fmtNum(r.now) : r.now.toFixed(2)} → {r.after == null ? '…' : r.after.toFixed(2)}</span>
                <span style={{ color: tone(r.change), fontWeight: 600 }}>{signed(r.change)}</span>
                {r.kind === 'option' && <span className="faint" title="กำไร/ขาดทุนรวม ณ หมดอายุ ถ้าราคาค้างระดับนี้">หมดอายุ {signed(r.plAfter)}</span>}
                {r.kind === 'option' && <span className="faint">เสียสูงสุด {r.maxLoss == null ? (r.strategy === 'Sell Call' ? 'ไม่จำกัด' : '—') : money(r.maxLoss)}</span>}
              </div>
            </div>
          ))}
        </div>

        {sc.unknown > 0 && <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>⚠️ {sc.unknown} รายการคำนวณไม่ได้ (ไม่มีราคา หรือเป็น Calendar/Diagonal) — ไม่นับในยอดรวม</div>}

        <div className="card card-pad" style={{ marginTop: 14, fontSize: 12.5, lineHeight: 1.75 }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>อ่านตัวเลขยังไง</div>
          <ul style={{ margin: 0, paddingLeft: 18 }} className="faint">
            <li><b>เสียเพิ่มจากวันนี้</b> = ผลต่างจากราคาปัจจุบัน ถ้าหุ้นลงแล้ว<b>ค้างอยู่ระดับนั้นจนหมดอายุ</b> (คิดจากมูลค่าที่แท้จริง)</li>
            <li>นี่คือ<b>ตัวเลขขั้นต่ำ</b> — ถ้าตัดขาดทุนก่อนหมดอายุ จะเสียมากกว่านี้ เพราะยังมี time value และ IV มักพุ่งตอนตลาดลง (ออปชั่นแพงขึ้น)</li>
            <li>วันที่หุ้นธีมเดียวกันลงพร้อมกัน จุดตัดขาดทุนหลายไม้จะโดนวันเดียว และราคาอาจ <b>gap</b> ข้ามจุดที่ตั้งไว้</li>
            <li>ไม้ที่เป็น <b>Spread</b> ขาดทุนไม่เกิน "เสียสูงสุด" ไม่ว่าราคาจะลงแค่ไหน · <b>Sell Put</b> เปล่า ลงยิ่งมากเสียยิ่งมาก</li>
            <li>NLV ใช้ค่าล่าสุดในหน้า Daily NLV · เงินสดแก้ได้ในหน้า "หุ้น"</li>
          </ul>
        </div>
      </div>
    );
  }

  Object.assign(window, { StressPage });
})();
