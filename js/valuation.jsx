/* ============================================================
   valuation.jsx — หน้า "มูลค่าหุ้น" + ตัวกรอก + ป้าย
   ------------------------------------------------------------
   วิเคราะห์/คำนวณมูลค่าใน Qualtrim แล้วกรอกแค่ผล (แย่ / กลาง / ดี) ที่นี่
   แอปเทียบกับราคาปัจจุบันให้ + ใช้ในเช็คก่อนเทรด (FBValue.checkRow) + ป้ายใน Watchlist
   ข้อมูล: settings.valuations (ผ่าน Store.setValuation · ซิงก์ขึ้นคลาวด์กับ settings)
   Exports window.ValuationPage, ValuationEditor, ValuationChip, ValuationPanel, ElliottGuide
   ============================================================ */
(function () {
  const { useState, useEffect, useMemo } = React;
  const { Icon, Field, NumInput } = window;

  const QUALTRIM_URL = sym => `https://www.qualtrim.com/app/insights/${encodeURIComponent(sym)}`;
  const TONE = { good: 'var(--pos-bright)', ok: 'var(--text-dim)', bad: 'var(--neg-bright)' };
  const TONE_BG = { good: 'rgba(55,198,132,.13)', ok: 'var(--bg-elev-2, rgba(127,127,127,.12))', bad: 'rgba(229,72,77,.13)' };
  const today = () => new Date().toISOString().slice(0, 10);

  // ---- ราคาล่าสุด (แคชในหน่วยความจำ 5 นาที กันยิง quote ซ้ำ) ----
  const priceCache = {};
  function usePrices(symbols, known) {
    const [, bump] = useState(0);
    const key = symbols.join(',');
    useEffect(() => {
      if (!window.fetchQuote) return;
      let dead = false;
      const need = symbols.filter(s => known[s] == null && !(priceCache[s] && Date.now() - priceCache[s].t < 300000));
      (async () => {
        for (let i = 0; i < need.length && !dead; i += 4) {
          await Promise.all(need.slice(i, i + 4).map(s => window.fetchQuote(s).then(q => {
            if (q && q.c != null) priceCache[s] = { p: +q.c, t: Date.now() };
          }, () => {})));
          if (!dead) bump(x => x + 1);
        }
      })();
      return () => { dead = true; };
    }, [key]);
    const out = {};
    symbols.forEach(s => { out[s] = known[s] != null ? known[s] : (priceCache[s] ? priceCache[s].p : null); });
    return out;
  }

  // ---- ป้ายเล็ก (Watchlist / หน้าอื่น) ----
  function ValuationChip({ symbol, price, settings }) {
    const all = window.useSettings();   // เรียก hook เสมอ (ลำดับ hook คงที่)
    const S = settings || all;
    const V = window.FBValue;
    const v = V && V.get(S, symbol);
    if (!v) return null;
    const z = V.zone(v, price);
    const old = V.stale(v);
    const tone = z ? z.tone : 'ok';
    const txt = z ? z.short + (z.gapPct != null ? ' ' + (z.gapPct >= 0 ? '-' : '+') + Math.abs(z.gapPct).toFixed(0) + '%' : '') : 'มูลค่า ' + V.fmt(v.base);
    return (
      <span title={'มูลค่า ' + V.rangeText(v) + (old ? ' · ควรอัปเดต' : '')}
        style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 20, whiteSpace: 'nowrap', background: TONE_BG[tone], color: TONE[tone] }}>
        {txt}{old ? ' · เก่า' : ''}
      </span>
    );
  }

  // ---- ตัวกรอกมูลค่า 1 หุ้น ----
  function ValuationEditor({ symbol, onDone, compact }) {
    const V = window.FBValue;
    const settings = window.useSettings();
    const cur = window.Store.getValuation(symbol);
    const [v, setV] = useState(() => cur || { bear: null, base: null, bull: null, date: today(), note: '' });
    const [ok, setOk] = useState(false);
    useEffect(() => { setV(window.Store.getValuation(symbol) || { bear: null, base: null, bull: null, date: today(), note: '' }); setOk(false); }, [symbol]);
    const set = (k, x) => { setV(s => ({ ...s, [k]: x })); setOk(false); };
    const problem = V.orderProblem(V.clean(v));
    const empty = !V.clean(v);
    const save = () => {
      window.Store.setValuation(symbol, { ...v, date: v.date || today(), ret: V.desiredReturn(settings) });
      setOk(true);
      if (onDone) onDone();
    };
    const remove = () => { window.Store.setValuation(symbol, null); if (onDone) onDone(); };
    // สมมติฐานต่อกรณี (%โต · P/E) เก็บใน v.asm[k]
    const asm = (k, f) => (v.asm && v.asm[k] && v.asm[k][f] != null ? v.asm[k][f] : null);
    const setAsm = (k, f, x) => { setV(s => ({ ...s, asm: { ...(s.asm || {}), [k]: { ...((s.asm || {})[k] || {}), [f]: x } } })); setOk(false); };
    // เรียกเป็นฟังก์ชัน (ไม่ใช่ component) → input ไม่ถูกสร้างใหม่ตอนพิมพ์
    const caseCol = (k, label, hint) => (
      <div className="val-case">
        <Field label={label} hint={hint}><NumInput value={v[k]} onChange={x => set(k, x)} placeholder="0.00" /></Field>
        <div className="val-asm">
          <Field label="%โต/ปี"><NumInput value={asm(k, 'g')} onChange={x => setAsm(k, 'g', x)} placeholder="%" /></Field>
          <Field label="P/E"><NumInput value={asm(k, 'pe')} onChange={x => setAsm(k, 'pe', x)} placeholder="เท่า" /></Field>
        </div>
      </div>
    );
    return (
      <div data-ozl-skip>
        <div className="val-grid">
          {caseCol('bear', 'กรณีแย่', 'Bear')}
          {caseCol('base', 'กรณีกลาง', 'Base')}
          {caseCol('bull', 'กรณีดี', 'Bull')}
          <Field label="วันที่ประเมิน"><input className="input" type="date" value={v.date || ''} onChange={e => set('date', e.target.value)} /></Field>
        </div>
        <Field label="โน้ต" hint="สมมติฐานอื่นๆ / เหตุผล">
          <textarea className="input" rows={compact ? 2 : 3} value={v.note || ''} onChange={e => set('note', e.target.value)}
            placeholder="เช่น ใช้แท็บ Cash Flow · ผลตอบแทนที่ต้องการ 15% · กรณีแย่ = ดีมานด์ AI ชะลอ" style={{ resize: 'vertical', width: '100%' }} />
        </Field>
        {problem && <div style={{ fontSize: 12, color: 'var(--warn, #d8a229)', marginTop: 6 }}>⚠️ {problem} — เช็คตัวเลขอีกที</div>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
          <button className="btn btn-primary btn-sm" onClick={save} disabled={empty}><Icon name="check" size={14} />บันทึก</button>
          <a className="btn btn-ghost btn-sm" href={QUALTRIM_URL(symbol)} target="_blank" rel="noopener noreferrer"><Icon name="arrow" size={14} />เปิด {symbol} ใน Qualtrim</a>
          {cur && <button className="btn btn-ghost btn-sm" onClick={remove} style={{ color: 'var(--neg-bright)' }}><Icon name="trash" size={14} />ลบ</button>}
          {onDone && <button className="btn btn-ghost btn-sm" onClick={onDone}>ปิด</button>}
          {ok && !onDone && <span className="faint" style={{ fontSize: 12 }}>บันทึกแล้ว ✓</span>}
        </div>
      </div>
    );
  }

  // ---- แถบสรุปราคาเทียบมูลค่า (ใช้ทั้งในหน้า + แท็บในหน้าต่างหุ้น) ----
  function RangeBar({ v, price }) {
    const V = window.FBValue;
    const pts = [v.bear, v.base, v.bull, price].filter(x => x != null);
    if (pts.length < 2) return null;
    const lo = Math.min(...pts) * 0.92, hi = Math.max(...pts) * 1.08;
    const pos = x => ((x - lo) / (hi - lo) * 100) + '%';
    const z = V.zone(v, price);
    return (
      <div className="val-bar" aria-hidden="true">
        {v.bear != null && v.bull != null && <div className="val-bar-range" style={{ left: pos(v.bear), width: `calc(${pos(v.bull)} - ${pos(v.bear)})` }} />}
        {[['bear', 'แย่'], ['base', 'กลาง'], ['bull', 'ดี']].map(([k, l]) => v[k] != null && (
          <div key={k} className="val-bar-tick" style={{ left: pos(v[k]) }}><span>{l} {V.fmt(v[k])}</span></div>
        ))}
        {price != null && <div className="val-bar-price" style={{ left: pos(price), background: z ? TONE[z.tone] : 'var(--text)' }} title={'ราคา ' + V.fmt(price)} />}
      </div>
    );
  }

  // ---- สรุปสมมติฐาน 3 กรณี (ถ้ามี) ----
  function AsmLine({ v }) {
    const V = window.FBValue;
    const settings = window.useSettings();
    const cur = V.desiredReturn(settings);
    const parts = [['bear', 'แย่'], ['base', 'กลาง'], ['bull', 'ดี']].map(([k, l]) => [l, V.asmText(v, k)]).filter(p => p[1]);
    if (!parts.length && v.ret == null) return null;
    const diff = v.ret != null && v.ret !== cur;
    return (
      <div className="faint val-asm-line">
        {parts.map(([l, t]) => <span key={l}><b>{l}</b> {t}</span>)}
        {v.ret != null && <span style={diff ? { color: 'var(--warn, #d8a229)' } : null}><b>ผลตอบแทนที่ต้องการ</b> {V.fmt(v.ret)}%{diff ? ' (ตอนนี้ตั้งไว้ ' + V.fmt(cur) + '% — ควรคำนวณใหม่)' : ''}</span>}
      </div>
    );
  }

  // ---- แท็บ "มูลค่า" ในหน้าต่างหุ้น (tickerchart) ----
  function ValuationPanel({ symbol }) {
    const settings = window.useSettings();
    const V = window.FBValue;
    const v = V.get(settings, symbol);
    const prices = usePrices([symbol], {});
    const price = prices[symbol];
    const z = v && V.zone(v, price);
    return (
      <div className="tc-news">
        <div className="tc-news-scroll" style={{ padding: 16 }}>
          {v && (
            <div className="card card-pad" style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700 }}>ราคา {price != null ? V.fmt(price) : '…'}</span>
                {z && <ValuationChip symbol={symbol} price={price} settings={settings} />}
                {z && <span className="faint" style={{ fontSize: 12 }}>{z.label}</span>}
              </div>
              <RangeBar v={v} price={price} />
              <AsmLine v={v} />
            </div>
          )}
          <ValuationEditor symbol={symbol} compact />
          <div className="faint" style={{ fontSize: 11.5, marginTop: 12, lineHeight: 1.6 }}>
            คำนวณมูลค่าใน Qualtrim (DCF / fair value) แล้วกรอกผล 3 กรณีที่นี่ — แอปจะเทียบกับราคาให้ และโชว์ในหน้าเช็คก่อนเทรด + Watchlist
          </div>
        </div>
      </div>
    );
  }

  // ---- ความรู้: วิธีอ่าน Elliott Wave (พับ/กางได้) — ใช้ในหน้ามูลค่าหุ้น + หน้าถาม AI ----
  function ElliottGuide({ style }) {
    return (
      <div className="card val-guide" style={{ marginTop: 14, ...(style || {}) }}>
        <div className="card-head val-head"><span style={{ fontWeight: 700 }}>🌊 ความรู้: วิธีอ่าน Elliott Wave</span></div>

        <details>
          <summary>1. แนวคิดหลัก: ขึ้น 5 ลง 3</summary>
          <p>ราคาไม่ได้ขึ้นเป็นเส้นตรง แต่ขึ้นเป็น<b>จังหวะซ้ำๆ ตามอารมณ์ของคนในตลาด</b> (โลภ → กลัว → โลภ)</p>
          <ul>
            <li><b>ขาหลัก (Impulse)</b> = 5 คลื่น 1–2–3–4–5 ไปทางเดียวกับแนวโน้มใหญ่</li>
            <li><b>ขาพัก (Correction)</b> = 3 คลื่น A–B–C สวนแนวโน้ม</li>
          </ul>
          <p>ครบ 1 รอบ = 8 คลื่น แล้วเริ่มรอบใหม่ · <b>ทุกคลื่นซ้อนอยู่ในคลื่นที่ใหญ่กว่า</b> คลื่น 1 บนกราฟ Week อาจมีคลื่นย่อย 1–5 อยู่ข้างในบนกราฟ Day</p>
        </details>

        <details>
          <summary>2. นิสัยของแต่ละคลื่น (ขาขึ้น)</summary>
          <dl className="val-terms">
            <dt>คลื่น 1</dt><dd>เริ่มขึ้นเงียบๆ คนส่วนใหญ่ยังคิดว่าเป็นแค่การเด้ง · ปริมาณซื้อขายเริ่มเพิ่ม</dd>
            <dt>คลื่น 2</dt><dd>ย่อลงแรง คนกลัวว่าจะลงต่อ · มักย่อ <b>50–61.8%</b> ของคลื่น 1</dd>
            <dt>คลื่น 3</dt><dd>ขึ้นแรงและยาวที่สุด ข่าวดีออก คนเริ่มตามซื้อ · ปริมาณซื้อขายสูงสุด · มักยาว <b>161.8%</b> ของคลื่น 1</dd>
            <dt>คลื่น 4</dt><dd>พักตัวแบบน่าเบื่อ แกว่งออกข้าง · มักย่อ <b>23.6–38.2%</b> ของคลื่น 3</dd>
            <dt>คลื่น 5</dt><dd>ขึ้นรอบสุดท้าย คนรายย่อยแห่ซื้อ · ราคาทำจุดสูงใหม่ แต่ <b>RSI/MACD ไม่ทำจุดสูงตาม</b> (divergence)</dd>
            <dt>คลื่น A</dt><dd>ลงครั้งแรก คนคิดว่าแค่ย่อ</dd>
            <dt>คลื่น B</dt><dd>เด้งหลอก คนคิดว่าขาขึ้นกลับมา · มักเด้ง 50–78.6% ของคลื่น A</dd>
            <dt>คลื่น C</dt><dd>ลงรอบสุดท้าย แรงและน่ากลัว · มักยาว <b>100%</b> หรือ <b>161.8%</b> ของคลื่น A</dd>
          </dl>
        </details>

        <details>
          <summary>3. กฎเหล็ก 3 ข้อ (ผิดข้อเดียว = นับผิด)</summary>
          <ul>
            <li><b>คลื่น 2 ห้ามลงต่ำกว่าจุดเริ่มต้นของคลื่น 1</b></li>
            <li><b>คลื่น 3 ห้ามเป็นคลื่นที่สั้นที่สุด</b> ในบรรดาคลื่น 1, 3, 5</li>
            <li><b>คลื่น 4 ห้ามลงไปซ้อนเขตราคาของคลื่น 1</b> (ห้ามต่ำกว่ายอดคลื่น 1)</li>
          </ul>
          <p>กฎเหล่านี้มีประโยชน์ที่สุดสำหรับนักเทรด เพราะให้ราคาที่ชัดเจนว่า <b>"ถ้าหลุดตรงนี้ แปลว่าเราคิดผิด"</b> → ใช้เป็นจุดตัดขาดทุนได้ทันที</p>
        </details>

        <details>
          <summary>4. ขั้นตอนอ่านกราฟจริง</summary>
          <ul>
            <li><b>เริ่มจากกราฟ Week</b> ดูภาพใหญ่ก่อน แล้วค่อยลงไปกราฟ Day</li>
            <li><b>หาจุดยอดและจุดต่ำที่ชัดที่สุด</b> ไม่ต้องสนใจการแกว่งเล็กๆ</li>
            <li><b>ถามว่าตอนนี้เป็นขาหลักหรือขาพัก</b> — ขึ้นแรง ยาว พักสั้น = ขาหลัก (1–5) · ลง–ขึ้น–ลง = ขาพัก (A–B–C)</li>
            <li><b>ลองนับ แล้วเช็คกฎเหล็ก 3 ข้อ</b> ผิดข้อใด ให้นับใหม่</li>
            <li><b>คำนวณเป้าด้วย Fibonacci</b> ตามข้อ 2</li>
            <li><b>หาจุดที่ถ้าหลุดแปลว่านับผิด</b> → ใช้เป็นจุดตัดขาดทุน</li>
            <li><b>เตรียมแบบนับสำรองไว้ 1 แบบเสมอ</b></li>
          </ul>
          <p>นับเองไม่มั่นใจ → แนบภาพกราฟในหน้า "ถาม AI" ให้ช่วยนับได้</p>
        </details>

        <details>
          <summary>5. ตัวอย่าง: CLS กราฟ Week (ธ.ค. 2026)</summary>
          <ul>
            <li><b>ขาหลัก:</b> ~20 (ปี 2023) → <b>474</b> (พ.ค. 2026)</li>
            <li><b>ขาพัก A–B–C:</b> A 474 → ~285 · B เด้งกลับ ~390 (ไม่ถึงยอดเดิม = เด้งหลอก) · C ลงมา ~182</li>
            <li><b>เป้าคลื่น C:</b> C = A → 390 − 189 ≈ <b>200</b> ราคาลงมาถึงแถวนั้นพอดี และซ้อนกับการย่อ 61.8% ของขาขึ้นทั้งหมด (~193)</li>
            <li><b>สัปดาห์ 7–11 ธ.ค.:</b> แท่งค้อน ลงไป ~182 แล้วปิด 204 = สัญญาณแรกว่า C อาจจบแล้ว</li>
            <li><b>จุดที่ถ้าหลุดแปลว่านับผิด:</b> ปิดสัปดาห์ต่ำกว่า <b>~175</b> → C ยังไม่จบ</li>
          </ul>
          <p className="faint">ตัวเลขอ่านจากภาพกราฟโดยประมาณ ใส่ไว้ให้เห็นวิธีคิด</p>
        </details>

        <details>
          <summary>6. ใช้กับการเทรดออปชั่น</summary>
          <dl className="val-terms">
            <dt>ปลายคลื่น 2 หรือปลายคลื่น C (ใกล้กลับตัวขึ้น)</dt><dd>Bull Put ตั้งขาขาย<b>ใต้</b>จุดที่ถ้าหลุดแปลว่านับผิด · ขาขายต้องอยู่ที่หรือต่ำกว่าจุดตัดขาดทุนเสมอ</dd>
            <dt>ต้นคลื่น 3 (ขึ้นแรงที่สุด)</dt><dd>Bull Call Spread / Buy Call</dd>
            <dt>คลื่น 4 (พักออกข้าง)</dt><dd>ขายพรีเมียมแบบมีกรอบ</dd>
            <dt>ปลายคลื่น 5 (มี divergence)</dt><dd>ระวังการเปิดฝั่งขึ้นเพิ่ม / Bear Call</dd>
            <dt>คลื่น A หรือ B (ทิศทางยังไม่ชัด)</dt><dd>รอ หรือเปิดไม้เล็กๆ</dd>
          </dl>
          <p>ใส่จุดที่ถ้าหลุดแปลว่านับผิดไว้ในช่อง "แผนออก" ของหน้าเช็คก่อนเทรด · ระวังวันประกาศงบ ราคาอาจกระโดดข้ามจุดตัดขาดทุนในคืนเดียว</p>
        </details>

        <details>
          <summary>⚠️ ข้อควรระวัง</summary>
          <ul>
            <li><b>การนับเป็นการตีความ</b> สองคนดูกราฟเดียวกันอาจนับไม่ตรงกัน</li>
            <li><b>ชัดที่สุดเมื่อมองย้อนหลัง</b> ตอนอยู่กลางคลื่นบอกได้ยากว่าอยู่คลื่นไหน</li>
            <li><b>อย่าบิดการนับให้ตรงกับสิ่งที่อยากเห็น</b> ละเมิดกฎเหล็ก = ยอมรับว่านับผิด</li>
            <li><b>ใช้ร่วมกับเครื่องมืออื่นเสมอ</b> เส้น 200 วัน · RSI/MACD · มูลค่าหุ้นจาก Qualtrim</li>
          </ul>
          <p><b>สรุปสั้นที่สุด:</b> ขึ้น 5 ลง 3 · คลื่น 3 แรงสุด · C มักยาวเท่า A · กฎเหล็ก 3 ข้อคือจุดตัดขาดทุน</p>
        </details>
      </div>
    );
  }

  // ---- ความรู้: อ่านค่าจาก Qualtrim (พับ/กางได้ ท้ายหน้า) ----
  function ValuationGuide() {
    return (
      <div className="card val-guide" style={{ marginTop: 14 }}>
        <div className="card-head val-head"><span style={{ fontWeight: 700 }}>📘 ความรู้: FCF และการกรอกใน Qualtrim</span></div>

        <details open>
          <summary>FCF กับ FCF/Share คืออะไร</summary>
          <p><b>FCF (Free Cash Flow)</b> = เงินสดที่บริษัทหาได้จริง หลังหักเงินลงทุนในโรงงานและอุปกรณ์ (capex) แล้ว เป็นเงินที่เหลือไว้ปันผล ซื้อหุ้นคืน หรือเก็บไว้</p>
          <p><b>FCF/Share</b> = FCF ÷ จำนวนหุ้น → บอกว่าหุ้น 1 หุ้นที่เราถือ "สร้างเงินสด" ได้ปีละเท่าไร</p>
        </details>

        <details>
          <summary>FCF/Share Growth Rate (อัตราโตของ FCF ต่อหุ้น)</summary>
          <ul>
            <li>ช่องที่<b>เราใส่เอง</b> ว่าคาดว่า FCF ต่อหุ้นจะโตปีละกี่ % ใน 5 ปีข้างหน้า</li>
            <li>ตัวอย่าง: FCF/หุ้นวันนี้ $6 ใส่ 15% → ปีที่ 5 ≈ $6 × 1.15⁵ ≈ <b>$12.07</b></li>
            <li>เป็นตัวเลขที่ส่งผลกับมูลค่า<b>มากที่สุด</b> — ใส่สูงไปนิดเดียว มูลค่าพุ่งทันที</li>
          </ul>
        </details>

        <details>
          <summary>FCF Yield และ P/FCF</summary>
          <ul>
            <li><b>FCF Yield</b> = FCF ต่อหุ้น ÷ ราคาหุ้น เหมือน "ดอกเบี้ยเงินสด" ที่ได้จากการถือหุ้น</li>
            <li>ตัวอย่าง: $6 ÷ ราคา $130 ≈ <b>4.6%</b> = จ่าย $100 บริษัทหาเงินสดได้ราว $4.6 ต่อปีให้</li>
            <li><b>ยิ่ง yield สูง หุ้นยิ่งถูก</b> (ได้เงินสดมากต่อราคาที่จ่าย)</li>
            <li>กลับเป็นตัวคูณได้: <b>P/FCF = 1 ÷ yield</b> → 4% = 25 เท่า · 5% = 20 เท่า · 3% ≈ 33 เท่า</li>
          </ul>
        </details>

        <details>
          <summary>ใน DCF Calculator ช่อง FCF Yield ใช้ยังไง</summary>
          <ul>
            <li>ตัวเลข FCF Yield <b>ในกล่อง Current Cash Flow</b> = ค่าปัจจุบัน ไว้ดูเฉยๆ</li>
            <li>ช่อง <b>FCF Yield ที่ต้องกรอกเอง</b> = yield ที่คิดว่าหุ้นจะเทรดในอีก 5 ปี (ตัวคูณปลายทาง)
              <ul>
                <li>หุ้นคุณภาพดีที่ยังโต: ราว <b>3–5%</b> (≈ 33–20 เท่า)</li>
                <li>หุ้นโตช้า / หุ้นวัฏจักร: ราว <b>5–8%</b> (≈ 20–12 เท่า)</li>
                <li>ใส่ yield <b>สูง</b> = ระวัง (มูลค่าต่ำ) · ใส่ yield <b>ต่ำ</b> = มองดี (มูลค่าสูง)</li>
              </ul>
            </li>
            <li>คิดเป็น "เท่า" ง่ายกว่า → เปิดสวิตช์ <b>Use FCF Multiple</b> แล้วใส่ตัวคูณแทน (ช่อง P/E ในหน้านี้ใส่ตัวคูณนี้ได้เลย)</li>
          </ul>
        </details>

        <details>
          <summary>เลือก EPS / FCF ตั้งต้น (สรุปจากเคสจริง)</summary>
          <p>ตัวเลขตั้งต้นสำคัญพอๆ กับ %โต — เป็นฐานที่ทุกอย่างคูณต่อ · ฐานผิด 25% มูลค่าทุกกรณีผิด 25% ตาม</p>
          <dl className="val-terms">
            <dt>กฎหลัก: ใช้ TTM เป็นค่าเริ่มต้น</dt>
            <dd><b>TTM</b> = กำไร/FCF ที่<b>เกิดขึ้นจริงแล้ว</b> 4 ไตรมาสล่าสุด · <b>NTM</b> = ตัวเลขที่นักวิเคราะห์<b>คาด</b> 12 เดือนข้างหน้า (มักมองดีเกิน)</dd>
            <dd><b>NTM มีการโตของปีหน้ารวมอยู่แล้ว</b> → ใช้ NTM แล้วใส่โตอีก 5 ปี = นับการโตราว 6 ปี มูลค่าสูงเกินจริง · ถ้าจำเป็นต้องใช้ NTM ให้<b>ลด %โตลง</b></dd>
            <dd>เปลี่ยนไปใช้ NTM <b>เฉพาะเมื่อ TTM เชื่อไม่ได้</b> (ถูกดัน/กดด้วยรายการพิเศษ)</dd>

            <dd><b>"แพง" ในหน้านี้ = ซื้อตอนนี้ได้ผลตอบแทนต่ำกว่าเกณฑ์ที่ตั้งไว้</b> ไม่ใช่ราคาตลาดผิด — ตลาดส่วนใหญ่พอใจผลตอบแทนราว 8–10%/ปี จึงยอมจ่ายสูงกว่ามูลค่าที่เราคิดด้วย 15% ได้เสมอ</dd>

            <dt>เช็คเร็วก่อนกรอกทุกครั้ง</dt>
            <dd>ราคา ÷ P/E TTM = EPS TTM · ราคา ÷ P/E NTM = EPS NTM</dd>
            <dd>ต่างกัน<b>ไม่ถึง ~20%</b> → ใช้ TTM ได้เลย · <b>เกิน ~20%</b> → ดูว่าเพราะอะไร (โตเร็ว หรือ รายการพิเศษ) ตามหัวข้อด้านล่าง</dd>

            <dt>ตัวเลขปกติ ไม่ขัดกัน</dt>
            <dd>ใช้ <b>FCF/หุ้น TTM</b> (ถ้า SBC Impact สูง ใช้ตัวหลังหัก SBC) · เคส: NVDA (ธ.ค. 2026)</dd>

            <dt>โตเร็วมาก P/E TTM สูงกว่า NTM มาก</dt>
            <dd>TTM ไม่ได้ผิด แค่บริษัทโตเร็ว → ใช้ <b>TTM</b> + %โตสูงช่วงแรก หรือใช้ NTM แต่<b>ลด %โต</b> · ระวังว่าอาจเป็นช่วงพีค อย่าใส่ %โตสูงต่อเนื่อง 5 ปี · เคส: ANET (P/E TTM 51 / NTM 32.6 · ธ.ค. 2026)</dd>

            <dt>Profit Margin สูงกว่า Operating Margin · หรือ P/E TTM ต่ำกว่า NTM ทั้งที่รายได้โต</dt>
            <dd>EPS TTM ถูกดันจากกำไรพิเศษ → TTM เชื่อไม่ได้ ใช้ <b>EPS NTM</b> · เคส: GOOGL (EPS TTM ~19 → ใช้ NTM 14.6 มูลค่าลดลง ~25% · ธ.ค. 2026)</dd>

            <dt>FCF ถูก capex กด · SBC Adj. FCF ติดลบ</dt>
            <dd>ใช้ <b>แท็บ Earnings (EPS)</b> แทนแท็บ Cash Flow · เคส: GOOGL (FCF Yield 0.58%, SBC Impact −154%)</dd>

            <dt>หุ้นการเงิน (ธนาคาร / โบรกเกอร์ / ประกัน)</dt>
            <dd><b>FCF ใช้ไม่ได้</b> — งบเงินสดปนเงินลูกค้า/สินทรัพย์ที่ใช้เทรด แกว่งเป็นแสนล้าน (ติดลบได้โดยไม่ได้แปลว่าแย่) · <b>Cash / Debt / EV to EBITDA ใช้ไม่ได้</b> ด้วยเหตุผลเดียวกัน</dd>
            <dd>ใช้ <b>แท็บ EPS (TTM)</b> + ดู <b>P/B</b> และ ROE ประกอบ · ปกติของกลุ่ม: โต 5–10%/ปี · P/E 10–15 · P/B 1–2.5 · ปันผล 2–4% + ซื้อหุ้นคืน</dd>
            <dd>DCF Calculator <b>ไม่นับปันผล</b> → หุ้นโตช้าปันผลสูงดูแพงกว่าจริงเล็กน้อย · ผลตอบแทนคร่าวๆ ≈ %โต + ปันผล + ซื้อหุ้นคืน (มัก 10–12%) → <b>เกณฑ์ 15% ผ่านยาก</b> มักผ่านเฉพาะช่วงตลาดตกแรง</dd>
            <dd>เคส: MS (EPS TTM ~12.68 · TTM/NTM ต่างกันแค่ ~7% → ใช้ TTM · FCF Yield −22% ใช้ไม่ได้ · ราคา 168 สูงกว่ามูลค่ากรณีดี ~152 ที่ 15% = <b>ซื้อตอนนี้ได้ไม่ถึง 15%/ปี</b> ไม่ได้แปลว่าตลาดตั้งราคาผิด · ธ.ค. 2026)</dd>

            <dt>หุ้นวัฏจักรช่วงพีค</dt>
            <dd>ใช้ <b>EPS เฉลี่ยหลายปี</b> หรือใส่ %โตต่ำ/ติดลบในกรณีแย่</dd>

            <dt>จดในโน้ตทุกครั้ง</dt>
            <dd>ใช้แท็บไหน + ตัวเลขตั้งต้นเท่าไร + TTM หรือ NTM + เหตุผล (เช่น "แท็บ EPS · EPS NTM 14.6 เพราะ TTM มีกำไรพิเศษ") → หลังงบออกจะรู้ว่าต้องอัปเดตตัวไหน</dd>
          </dl>
        </details>

        <details>
          <summary>ตัวอย่างคิดครบ 1 รอบ</summary>
          <p>FCF/หุ้น $6 โตปีละ 15% → ปีที่ 5 ≈ $12.07 · × 25 เท่า (yield 4%) = ราคาปีที่ 5 ≈ <b>$302</b><br />
            อยากได้ผลตอบแทน 15%/ปี → ราคาที่ควรซื้อวันนี้ ≈ $302 ÷ 1.15⁵ ≈ <b>$150</b></p>
          <p className="faint">ตัวเลขในตัวอย่างใส่ให้เห็นวิธีคิดเท่านั้น ไม่ใช่ค่าแนะนำ</p>
        </details>

        <details>
          <summary>ตั้ง 3 กรณี (แย่ / กลาง / ดี) ยังไงดี</summary>
          <ul>
            <li><b>กลาง</b>: ใกล้ค่าที่นักวิเคราะห์คาด หรือการเติบโตย้อนหลัง 3–5 ปี (ปรับลงถ้าบริษัทใหญ่ขึ้นมากแล้ว)</li>
            <li><b>แย่</b>: โตช้าลงชัดเจน <u>และ</u> ตัวคูณหดลงพร้อมกัน (ตลาดมักลงโทษทั้งสองอย่างพร้อมกัน)</li>
            <li><b>ดี</b>: ทุกอย่างเป็นไปตามที่หวัง — อย่าใช้เป็นเหตุผลหลักในการซื้อ</li>
            <li>ใช้ <b>%ผลตอบแทนที่ต้องการ</b> เท่ากันทุกกรณีและทุกหุ้น จะได้เทียบกันได้</li>
          </ul>
        </details>

        <details>
          <summary>อ่านตัวเลขในหน้า Insights ของ Qualtrim</summary>
          <p className="faint">ตัวเลขแต่ละกลุ่มในหน้า Insights หมายถึงอะไร และใช้ยังไง</p>
          <dl className="val-terms">
            <dt>Valuation · ราคาแพง/ถูก</dt>
            <dd><b>Market Cap</b> = มูลค่าบริษัททั้งหมด (ราคา × จำนวนหุ้น)</dd>
            <dd><b>PE (TTM | NTM | ปี)</b> = ราคา ÷ กำไรต่อหุ้น · <b>TTM</b> = กำไร 4 ไตรมาสที่ผ่านมา · <b>NTM</b> = กำไรที่นักวิเคราะห์คาดใน 12 เดือนข้างหน้า → ถ้า NTM ต่ำกว่า TTM มาก แปลว่าตลาดคาดว่ากำไรยังโตแรง</dd>
            <dd><b>Price to Sales</b> = ราคา ÷ ยอดขายต่อหุ้น · ใช้กับบริษัทที่ยังไม่มีกำไร</dd>
            <dd><b>EV to EBITDA</b> = มูลค่ากิจการ (รวมหนี้ หักเงินสด) ÷ กำไรก่อนดอกเบี้ย ภาษี ค่าเสื่อม · เทียบบริษัทที่หนี้ต่างกันได้ยุติธรรมกว่า P/E</dd>
            <dd><b>Price to Book</b> = ราคา ÷ มูลค่าทางบัญชี · ใช้กับธนาคาร/ประกันมากกว่าหุ้นเทค</dd>

            <dt>Cash Flow · เงินสดจริง</dt>
            <dd><b>Free Cash Flow Yield</b> = FCF ต่อหุ้น ÷ ราคา (ยิ่งสูงยิ่งถูก)</dd>
            <dd><b>SBC Adj. FCF Yield</b> = FCF Yield หลังหักค่าจ้างที่จ่ายเป็นหุ้น (SBC) แล้ว → ตัวเลขที่ "ตรงไปตรงมา" กว่า</dd>
            <dd><b>SBC Impact</b> = SBC ทำให้ FCF ลดลงกี่ % · ราว −5% ถือว่าน้อย · เกิน −20% ต้องระวัง FCF ดูดีเกินจริง</dd>

            <dt>Margins &amp; Growth · ทำกำไรเก่งแค่ไหน โตเร็วแค่ไหน</dt>
            <dd><b>Profit Margin</b> = กำไรสุทธิ ÷ ยอดขาย · <b>Operating Margin</b> = กำไรจากธุรกิจหลัก ÷ ยอดขาย → สูง = มีอำนาจตั้งราคา · ดูว่าหดลงไหมทุกงบ</dd>
            <dd><b>Quarterly Earnings (YoY)</b> = EPS ไตรมาสล่าสุดโตกี่ % เทียบไตรมาสเดียวกันปีก่อน</dd>
            <dd><b>Quarterly Revenue (YoY)</b> = รายได้ไตรมาสล่าสุดโตกี่ % เทียบไตรมาสเดียวกันปีก่อน · กำไรโตเร็วกว่ารายได้ = margin ดีขึ้น</dd>

            <dt>Balance · ฐานะการเงิน</dt>
            <dd><b>Cash / Debt / Net</b> = เงินสด / หนี้ / เงินสดสุทธิ (เงินสด − หนี้) · Net เป็นบวก = เงินสดมากกว่าหนี้ ทนช่วงแย่ได้ดี</dd>

            <dt>Dividend · ปันผล</dt>
            <dd><b>Dividend Yield</b> = ปันผลต่อปี ÷ ราคา · <b>Payout Ratio</b> = จ่ายปันผลกี่ % ของกำไร (ต่ำ = เหลือไว้ลงทุน/ซื้อหุ้นคืน)</dd>

            <dt>Earnings · วันประกาศงบ</dt>
            <dd>วันประกาศงบครั้งถัดไป → IV ออปชั่นมักสูงก่อนงบ · หลังงบกลับมาอัปเดตมูลค่าในหน้านี้</dd>
          </dl>
        </details>

        <details>
          <summary>เช็คหลังงบออก (ทุกไตรมาส)</summary>
          <ul>
            <li><b>ไม่ต้องหาร 4</b>: ตัวเลขโตในงบ/ข่าว (เช่น Qualtrim "Quarterly Earnings (YoY)") เทียบกับ<b>ไตรมาสเดียวกันของปีก่อน</b> อยู่แล้ว → เทียบกับเป้าโต/ปีได้ตรงๆ
              <ul>
                <li>ตั้งเป้าโต 20%/ปี → EPS ไตรมาสนี้ YoY ควรโตราว 20%</li>
                <li>ไม่แนะนำเทียบกับไตรมาสก่อนหน้า (QoQ) เพราะหลายธุรกิจมีฤดูกาล</li>
              </ul>
            </li>
            <li><b>1. EPS / รายได้ โต YoY</b> ใกล้เป้าในกรณีกลางไหม</li>
            <li><b>2. ดูแบบ TTM</b> (รวม 4 ไตรมาสล่าสุด) ประกอบ — กรองความแกว่งของไตรมาสเดียว · FCF รายไตรมาสแกว่งแรง ดู TTM เสมอ</li>
            <li><b>3. ดูแนวโน้ม 2–3 ไตรมาส</b> ไม่ตัดสินจากไตรมาสเดียว
              <ul>
                <li>ต่ำกว่าเป้า 1 ไตรมาส = จับตา</li>
                <li>ต่ำกว่าเป้าติดกัน 2–3 ไตรมาส หรือโตชะลอต่อเนื่อง (เช่น 100% → 60% → 30%) = ลด %โตกรณีกลาง แล้วกรอกมูลค่าใหม่</li>
              </ul>
            </li>
            <li><b>4. Guidance</b> (ประมาณการไตรมาส/ปีหน้าที่บริษัทให้) — ราคามักขยับตาม guidance มากกว่าตัวเลขที่เพิ่งประกาศ</li>
            <li><b>5. Margin + SBC + จำนวนหุ้น</b>: อัตรากำไรหดไหม · SBC Impact สูงขึ้นไหม · จำนวนหุ้นเพิ่มไหม</li>
            <li><b>6. อัปเดตในหน้านี้</b>: ปรับ %โต / P/E ถ้าจำเป็น แล้วกด "บันทึก" (วันที่ประเมินจะใหม่ → เลิกเตือน "เก่า")</li>
            <li><b>อย่าเอาโตไตรมาสเดียวไปใส่เป็นโต 5 ปี</b> — งบที่โต 100% มักเป็นช่วงพีค พอฐานใหญ่ขึ้นการโตจะชะลอเอง (base effect)</li>
            <li>ช่วงประกาศงบ IV ออปชั่นสูงแล้วร่วงหลังงบ (IV crush) — ถ้าจะเปิดไม้ก่อนงบ ดูเช็คก่อนเทรดประกอบ</li>
          </ul>
        </details>

        <details>
          <summary>ทำไมบางหุ้น P/E สูงมาก แต่บางหุ้นโตแรงกลับ P/E ต่ำ</summary>
          <p>ตลาดไม่ได้ให้ราคาตาม "โตเท่าไรวันนี้" แต่ให้ตาม <b>"เชื่อว่าการโตจะอยู่ได้นานแค่ไหน และแน่นอนแค่ไหน"</b></p>
          <dl className="val-terms">
            <dt>หุ้นที่ตลาดยอมจ่ายแพง (P/E สูง)</dt>
            <dd><b>โตต่อเนื่อง + คาดเดาได้</b>: รายได้ซ้ำทุกปี สัญญายาว ซอฟต์แวร์/บริการ</dd>
            <dd><b>คุณภาพสูง</b>: margin สูง ใช้ capex น้อย กำไรกลายเป็นเงินสดจริงเกือบหมด</dd>
            <dd><b>งบแข็ง</b>: เงินสดมากกว่าหนี้ ทนช่วงแย่ได้</dd>
            <dd>ดู <b>TTM เทียบ NTM</b>: P/E TTM ÷ NTM = กำไรที่คาดว่าจะโตใน 12 เดือน (เช่น 51 ÷ 32.6 ≈ โต 56%)</dd>

            <dt>หุ้นที่โตแรง แต่ตลาดไม่ให้ราคา (P/E ต่ำ)</dt>
            <dd><b>มองว่าเป็นพีควัฏจักร</b>: ลูกค้าเร่งสั่งของช่วงนี้ สั่งครบแล้วยอดอาจหาย (ชิป, หน่วยความจำ, วัตถุดิบ)</dd>
            <dd><b>ลูกค้ากระจุก</b>: รายได้ส่วนใหญ่มาจากไม่กี่ราย</dd>
            <dd><b>คู่แข่ง/ลูกค้าทำเอง</b>: margin สูงตอนนี้อาจหด</dd>
            <dd><b>การเมือง/กฎหมาย</b>: ข้อห้ามส่งออก ค่าปรับ ภาษี</dd>
            <dd><b>คุณภาพกำไรต่ำ</b>: กำไรโตแต่ FCF ไม่โต · ออกหุ้นเพิ่มจนต่อหุ้นไม่โตจริง</dd>
            <dd><b>ทั้งกลุ่มไม่เป็นที่นิยม</b>: ตัวดีก็โดนลากลงไปด้วย</dd>

            <dt>เครื่องมือช่วยเทียบ</dt>
            <dd><b>PEG = P/E ÷ %โตต่อปี</b> · ราว 1 = สมเหตุสมผลกับการโต · ต่ำกว่า 1 = ถูกเมื่อเทียบการโต · เกิน 2 = แพงแม้คิดการโตแล้ว (ใช้คู่กับความมั่นใจว่าการโตจะอยู่นาน)</dd>
            <dd><b>FCF Yield ต่ำมาก</b> (เช่น 2% ≈ 50 เท่า) = ตลาดจ่ายล่วงหน้าไปแล้ว → ลองคิดย้อนใน DCF Calculator ว่า "ต้องโตปีละกี่ % ถึงจะได้ผลตอบแทนที่ต้องการที่ราคานี้" ถ้าคำตอบคือ 30%+ ต่อเนื่อง 5 ปี = คาดหวังสูงมาก</dd>
            <dd><b>บริษัทโตเร็ว FCF มักตามกำไรไม่ทัน</b> (เงินจมในสต็อก/ลูกหนี้) → เช็คหลังงบว่า FCF TTM เริ่มตามทันไหม</dd>

            <dt>โอกาส หรือ กับดัก</dt>
            <dd><b>P/E สูง</b>: ราคารวมความคาดหวังแล้ว งบ "ดีตามคาด" อาจไม่พอ · ถ้าโตชะลอโดนสองต่อ (กำไรลด + ตัวคูณหด)</dd>
            <dd><b>P/E ต่ำแต่โตแรง</b>: ถ้าตลาดกลัวเกินจริง = ได้สองต่อ (กำไรโต + ตัวคูณขยาย) · ถ้าตลาดคิดถูก = <b>value trap</b> P/E ที่ดูถูกจะกลายเป็นแพงทันทีเมื่อกำไรลด</dd>
            <dd>ก่อนตัดสิน ถามตัวเองว่า <b>"ตลาดกลัวอะไรอยู่"</b> (ดู Qualtrim Brief / Transcript)</dd>

            <dt>ใส่ในหน้านี้ยังไง</dt>
            <dd><b>อย่าใช้ P/E ปัจจุบันที่สูงมากเป็นตัวคูณปลายทาง</b> — 5 ปีข้างหน้าการโตชะลอ ตัวคูณมักหดตาม</dd>
            <dd><b>กรณีแย่</b> ใส่สิ่งที่ตลาดกลัว: %โตต่ำ (หุ้นวัฏจักรติดลบได้) + P/E ต่ำ · <b>กรณีดี</b> = การโตอยู่นานกว่าที่ตลาดคิด</dd>
            <dd><b>Sell Put</b>: หุ้นตัวคูณต่ำอยู่แล้วมีส่วนเผื่อในราคา ความเสี่ยงตัวคูณหดน้อยกว่า · หุ้นตัวคูณสูงเหวี่ยงแรงช่วงงบ เลือก strike ห่างพอ</dd>
          </dl>
        </details>

        <details>
          <summary>ตัวเลขขัดกัน + เมื่อไหร่ใช้แท็บ EPS แทน Cash Flow</summary>
          <p>บางครั้งตัวเลขในหน้า Insights ดูแย่ (เช่น กำไรโตติดลบ) ทั้งที่ธุรกิจยังดี เพราะมี<b>รายการพิเศษ</b>ปนอยู่ — ต้องแยกให้ออกก่อนใส่ตัวเลข</p>
          <dl className="val-terms">
            <dt>สัญญาณว่ามีรายการพิเศษปน</dt>
            <dd><b>รายได้โต แต่ EPS ติดลบ</b> (เช่น รายได้ +25% แต่ EPS −24%) → ไตรมาสเดียวกันปีก่อนอาจมีกำไรพิเศษก้อนใหญ่</dd>
            <dd><b>Profit Margin สูงกว่า Operating Margin</b> → ปกติกำไรสุทธิต้องต่ำกว่า (ยังต้องหักภาษี) ถ้าสูงกว่า = มีกำไรนอกธุรกิจหลัก เช่น กำไรทางบัญชีจากหุ้นบริษัทอื่นที่ถือไว้</dd>
            <dd><b>P/E TTM ต่ำกว่า NTM</b> → นักวิเคราะห์คาดว่ากำไรจะ<b>ลดลง</b> · ถ้ารายได้ยังโต มักแปลว่ากำไรที่ผ่านมาถูกดันด้วยรายการพิเศษ</dd>
            <dd>ยืนยัน: ดูกราฟ <b>Operating Income</b> (กำไรจากธุรกิจหลัก) แทน EPS · หรือค้นใน Transcript คำว่า "gains on equity securities" / "one-time"</dd>

            <dt>เมื่อไหร่ FCF ใช้ประเมินไม่ได้ (ช่วงนี้)</dt>
            <dd><b>Capex สูงผิดปกติ</b> (เช่น สร้าง data center AI) → FCF Yield ต่ำมาก ไม่ได้แปลว่าธุรกิจแย่ แต่เงินถูกใช้ลงทุนหมด</dd>
            <dd><b>SBC Adj. FCF ติดลบ</b> หรือ <b>SBC Impact เกิน −100%</b> = SBC มากกว่า FCF ที่เหลือทั้งหมด</dd>
            <dd>กรณีแบบนี้ใส่อะไรในแท็บ Cash Flow มูลค่าก็จะออกมาต่ำผิดปกติ</dd>

            <dt>ใช้แท็บ Earnings (EPS) แทน</dt>
            <dd>ใช้ <b>EPS ที่คาดการณ์ (NTM)</b> หรือ EPS ที่ตัดรายการพิเศษแล้ว — ไม่ใช้ EPS TTM ที่ถูกดัน/กดจากรายการพิเศษ</dd>
            <dd>ใช้ %โตตาม <b>รายได้ หรือ Operating Income</b> ไม่ใช่ตาม EPS ที่แกว่ง</dd>
            <dd>จดในโน้ตว่า "ใช้แท็บ EPS เพราะ FCF ถูก capex กด" จะได้จำได้ตอนกลับมาอัปเดต</dd>
            <dd>ดูว่า capex จะลดลงเมื่อไหร่ — ถ้าลด FCF จะกลับมาสูงมาก (บริษัทที่เงินสดสุทธิเป็นบวกรอได้สบาย) · ถ้าลงทุนแล้วไม่ได้ผล margin จะหด</dd>
          </dl>
        </details>

        <details>
          <summary>⚠️ ข้อควรระวัง</summary>
          <ul>
            <li><b>สมมติฐานโตสูงเกินจริง</b>: โต 20%+ ต่อเนื่อง 5 ปีทำได้ยากมาก โดยเฉพาะบริษัทขนาดใหญ่ — ถ้าใส่สูง ให้กรณีแย่ต่ำลงตาม</li>
            <li><b>ค่าหุ้นพนักงาน (SBC)</b>: FCF ไม่หักค่าจ้างที่จ่ายเป็นหุ้น บริษัทเทคบางตัว FCF ดูดีเกินจริง → ดูว่าจำนวนหุ้นเพิ่มขึ้นทุกปีหรือเปล่า</li>
            <li><b>จำนวนหุ้น</b>: บริษัทที่ซื้อหุ้นคืน FCF/หุ้นโตเร็วกว่า FCF รวม · บริษัทที่ออกหุ้นเพิ่ม กลับกัน</li>
            <li><b>FCF ปีเดียวแกว่งได้</b>: ปีที่ลงทุน capex หนักๆ FCF จะต่ำผิดปกติ → ดูย้อนหลังหลายปีประกอบ</li>
            <li><b>หุ้นวัฏจักร</b> (ชิป, พลังงาน, วัตถุดิบ): FCF ช่วงพีคสูงเกินจริง อย่าเอาจุดพีคมาคูณโต</li>
            <li><b>บริษัทที่ FCF ติดลบ / ยังไม่มีกำไร</b>: วิธีนี้ใช้ไม่ได้ ต้องใช้วิธีอื่น (เช่น ดูจากยอดขาย)</li>
            <li><b>อัปเดตหลังงบทุกไตรมาส</b>: หน้านี้จะเตือนเมื่อประเมินไว้เกิน 100 วัน</li>
            <li>มูลค่าคือ<b>ช่วง</b> ไม่ใช่ตัวเลขเดียว — ซื้อเมื่อราคาต่ำกว่ามูลค่ากลางพอสมควร (เผื่อความผิดพลาด) จะปลอดภัยกว่า</li>
          </ul>
        </details>

        <details>
          <summary>ใช้กับการเทรดออปชั่นยังไง</summary>
          <ul>
            <li><b>Sell Put</b>: เลือก strike ที่ถ้าโดน assign แล้ว "ยินดีได้หุ้น" — ใกล้หรือต่ำกว่ามูลค่ากรณีกลาง/แย่ (หน้าเช็คก่อนเทรดเทียบให้อัตโนมัติ)</li>
            <li><b>Sell Call / Covered Call</b>: strike เหนือมูลค่ากรณีดี = ต้องข่าวดีมากราคาถึงจะวิ่งถึง</li>
            <li>มูลค่าบอก "ราคาสมเหตุสมผล" ไม่ได้บอก "จังหวะ" — ราคาอาจต่ำกว่ามูลค่าไปอีกนาน</li>
          </ul>
        </details>
      </div>
    );
  }

  // ---- หน้า "มูลค่าหุ้น" ----
  function ValuationPage() {
    const T = window.TL;
    const V = window.FBValue;
    const state = window.useStore();
    const settings = window.useSettings();
    const wl = window.useWatchlist ? window.useWatchlist() : [];
    const vals = settings.valuations || {};
    const [edit, setEdit] = useState(null);
    const [q, setQ] = useState('');   // ช่องค้นหา (ใช้เพิ่มหุ้นใหม่ได้ด้วย)
    // ผลตอบแทนที่ต้องการ (ตัวเดียวใช้ทุกหุ้น) → settings.valuationReturn
    const ret = V.desiredReturn(settings);
    const [retDraft, setRetDraft] = useState(String(ret));
    useEffect(() => { setRetDraft(String(ret)); }, [ret]);
    const saveRet = () => {
      const x = parseFloat(retDraft);
      if (!(x > 0 && x <= 50)) { setRetDraft(String(ret)); return; }
      if (x !== ret) window.Store.setSettings({ valuationReturn: x });
    };

    // หุ้นที่เกี่ยวข้อง: ที่ประเมินแล้ว + Watchlist + หุ้นที่ถือ + ออปชั่นที่เปิดอยู่
    const { list, known } = useMemo(() => {
      const tags = {}, known = {};
      const tag = (s, t) => { s = String(s || '').toUpperCase().trim(); if (!s || /[^A-Z0-9.\-]/.test(s)) return; (tags[s] = tags[s] || new Set()).add(t); };
      Object.keys(vals).forEach(s => tag(s, ''));
      (wl || []).forEach(w => { tag(w.ticker, 'Watchlist'); if (w.currentPrice != null) known[String(w.ticker).toUpperCase().trim()] = +w.currentPrice; });
      try { (T.positionsSummary ? T.positionsSummary(state.positions).held : []).forEach(r => tag(r.ticker, 'ถือหุ้น')); } catch (e) { /* ignore */ }
      state.trades.filter(t => (t.assetType || 'option') === 'option' && t.status === 'Opened').forEach(t => tag(t.ticker, 'ออปชั่น'));
      return { list: Object.keys(tags).sort().map(s => ({ sym: s, tags: [...tags[s]].filter(Boolean) })), known };
    }, [state.trades, state.positions, wl, Object.keys(vals).join(',')]);

    const prices = usePrices(list.map(r => r.sym), known);
    const rows = list.map(r => {
      const v = V.get(settings, r.sym);
      return { ...r, v, price: prices[r.sym], z: v ? V.zone(v, prices[r.sym]) : null };
    });
    const qq = q.toUpperCase().trim();
    const hit = r => !qq || r.sym.includes(qq);
    const allValued = rows.filter(r => r.v);
    const valued = allValued.filter(hit).sort((a, b) => ((b.z && b.z.gapPct) ?? -1e9) - ((a.z && a.z.gapPct) ?? -1e9));
    const todo = rows.filter(r => !r.v && hit(r));
    const cheap = allValued.filter(r => r.z && r.z.tone === 'good').length;
    const oldN = allValued.filter(r => V.stale(r.v)).length;

    // พิมพ์ชื่อหุ้นที่ยังไม่มีในรายการ → เพิ่มใหม่ได้
    const canAdd = !!qq && !/[^A-Z0-9.\-]/.test(qq) && !rows.some(r => r.sym === qq) && edit !== qq;
    const addSym = s => { setEdit(s); setQ(''); };
    const onEnter = () => {
      const m = [...valued, ...todo];
      if (m.length === 1) setEdit(m[0].sym);
      else if (canAdd) addSym(qq);
    };

    const renderRow = r => (
      <div className="val-row" key={r.sym}>
        <div className="val-row-main" onClick={() => setEdit(edit === r.sym ? null : r.sym)}>
          <span className="tkr" style={{ fontSize: 14, minWidth: 58 }}>{r.sym}</span>
          <span className="num" style={{ fontWeight: 600, minWidth: 64 }}>{r.price != null ? V.fmt(r.price) : '…'}</span>
          {r.v ? (
            <>
              <span className="num faint val-row-range">{V.rangeText(r.v)}</span>
              <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <ValuationChip symbol={r.sym} price={r.price} settings={settings} />
              </span>
            </>
          ) : (
            <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              {r.tags.map(t => <span key={t} className="faint" style={{ fontSize: 11 }}>{t}</span>)}
              <span className="btn btn-ghost btn-sm" style={{ pointerEvents: 'none' }}><Icon name="plus" size={13} />กรอก</span>
            </span>
          )}
        </div>
        {edit === r.sym && (
          <div className="val-row-edit">
            {r.v && <RangeBar v={r.v} price={r.price} />}
            {r.v && <AsmLine v={r.v} />}
            {r.v && r.v.note && <div className="faint" style={{ fontSize: 12, margin: '4px 0 10px', whiteSpace: 'pre-wrap' }}>{r.v.note}</div>}
            <ValuationEditor symbol={r.sym} onDone={() => setEdit(null)} compact />
          </div>
        )}
      </div>
    );

    const extra = edit && !rows.some(r => r.sym === edit) ? edit : null;   // หุ้นที่เพิ่งพิมพ์เพิ่ม

    return (
      <div className="content" data-ozl-skip>
        <div className="faint" style={{ fontSize: 12.5, marginBottom: 12, lineHeight: 1.6 }}>
          คำนวณมูลค่าใน Qualtrim แล้วกรอกผล 3 กรณี (แย่ / กลาง / ดี) — แอปเทียบกับราคาให้ และโชว์ในเช็คก่อนเทรด + Watchlist
        </div>

        <div className="val-ret card">
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>ผลตอบแทนที่ต้องการ <span className="faint" style={{ fontWeight: 400, fontSize: 12 }}>Desired return</span></div>
            <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>ใส่ตัวเดียวกันในช่อง Desired Return ของ Qualtrim ทุกหุ้น จะได้เทียบกันได้</div>
          </div>
          <div className="val-ret-input">
            <input className="input num" type="number" step="0.5" min="1" max="50" value={retDraft}
              onChange={e => setRetDraft(e.target.value)} onBlur={saveRet} onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }} />
            <span>% ต่อปี</span>
          </div>
        </div>

        <div className="val-search">
          <Icon name="search" size={15} style={{ color: 'var(--text-faint)' }} />
          <input className="input" placeholder="ค้นหาหุ้น หรือพิมพ์ชื่อหุ้นใหม่เพื่อเพิ่ม" value={q} autoComplete="off" spellCheck={false}
            onChange={e => setQ(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') onEnter(); if (e.key === 'Escape') setQ(''); }} />
          {q && <button className="btn btn-ghost btn-sm" onClick={() => setQ('')} aria-label="ล้าง"><Icon name="close" size={13} /></button>}
          {canAdd && <button className="btn btn-sm" onClick={() => addSym(qq)}><Icon name="plus" size={13} />เพิ่ม {qq}</button>}
        </div>

        <div className="val-kpis">
          <div className="card card-pad"><div className="faint" style={{ fontSize: 12 }}>ประเมินแล้ว</div><div className="num" style={{ fontSize: 22, fontWeight: 700 }}>{valued.length}</div></div>
          <div className="card card-pad"><div className="faint" style={{ fontSize: 12 }}>ราคาต่ำกว่ามูลค่ากลาง</div><div className="num" style={{ fontSize: 22, fontWeight: 700, color: cheap ? 'var(--pos-bright)' : undefined }}>{cheap}</div></div>
          <div className="card card-pad"><div className="faint" style={{ fontSize: 12 }}>ควรอัปเดต (&gt;{V.STALE_DAYS} วัน)</div><div className="num" style={{ fontSize: 22, fontWeight: 700, color: oldN ? 'var(--warn, #d8a229)' : undefined }}>{oldN}</div></div>
        </div>

        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-head val-head">
            <span style={{ fontWeight: 700 }}>ที่ประเมินแล้ว</span>
            <span className="faint" style={{ fontSize: 12 }}>เรียงจากถูกที่สุด (ราคาต่ำกว่ามูลค่ากลางมากสุด)</span>
          </div>
          {extra && renderRow({ sym: extra, tags: [], v: null, price: null })}
          {valued.length ? valued.map(renderRow)
            : !extra && <div className="faint" style={{ padding: '18px 16px', fontSize: 13 }}>{qq ? 'ไม่พบ "' + qq + '" ในหุ้นที่ประเมินแล้ว' : 'ยังไม่มีหุ้นที่ประเมิน — กด "กรอก" ที่หุ้นด้านล่าง หรือพิมพ์ชื่อหุ้นในช่องค้นหาแล้วกดเพิ่ม'}</div>}
        </div>

        {todo.length > 0 && (
          <div className="card" style={{ marginTop: 14 }}>
            <div className="card-head val-head">
              <span style={{ fontWeight: 700 }}>ยังไม่ได้ประเมิน</span>
              <span className="faint" style={{ fontSize: 12, marginLeft: 8 }}>หุ้นใน Watchlist · ที่ถือ · ที่มีออปชั่นเปิดอยู่</span>
            </div>
            {todo.map(renderRow)}
          </div>
        )}

        <ValuationGuide />
        <ElliottGuide />

        <div className="faint" style={{ fontSize: 11.5, marginTop: 14, lineHeight: 1.7 }}>
          มูลค่าเป็นประมาณการจากสมมติฐานของเราเอง ไม่ใช่ราคาเป้าหมาย · ควรอัปเดตหลังบริษัทประกาศงบทุกไตรมาส · ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน
        </div>
      </div>
    );
  }

  Object.assign(window, { ValuationPage, ValuationEditor, ValuationChip, ValuationPanel, ElliottGuide, useQuotePrices: usePrices });
})();
