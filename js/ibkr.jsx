/* ============================================================
   ibkr.jsx — หน้า "นำเข้า IBKR" (#ibkr) + แถบเตือน token ใกล้หมดอายุ
   ------------------------------------------------------------
   • ร่างเทรดมาจากตาราง ibkr_imports (Edge Function `fillbook-ibkr` ดึงจาก IBKR Flex ทุกเช้า / กดซิงค์เอง)
   • กด "ตรวจแล้วบันทึก" → เปิดฟอร์มบันทึกเทรดเดิม (หน้า Options) พร้อมค่าจาก IBKR → กดบันทึกเอง = ยืนยัน
   • ไม่มีอะไรเข้าสมุดเองอัตโนมัติ · แปลงข้อมูลด้วย FBIbkr (ibkr.js)
   Exports window.IBKRPage, window.IBKRTokenBanner, window.FBIbkrConfirm
   ============================================================ */
(function () {
  const { useState, useEffect, useCallback } = React;
  const WARN_DAYS = 14;

  const sb = () => window.sbClient;
  async function setStatus(id, status, tradeId) {
    if (!sb()) return;
    const patch = { status, updated_at: new Date().toISOString() };
    if (tradeId != null) patch.trade_id = tradeId;
    const { error } = await sb().from('ibkr_imports').update(patch).eq('id', id);
    if (error) console.error('[ibkr] update', error);
  }
  // จำ id ที่เพิ่งยืนยัน/ข้ามในเครื่อง — กันการ์ดเด้งกลับระหว่างรอ Supabase อัปเดต
  const handled = new Set();
  window.FBIbkrConfirm = (id, tradeId) => { handled.add(id); return setStatus(id, 'confirmed', tradeId); };

  // วันที่เหลือของ token คิดจากวันนี้ (ไม่ใช้ค่าตอนซิงค์ล่าสุด เผื่อซิงค์หยุดไป)
  const daysTo = ymd => { if (!ymd) return null; const t = new Date(); const today = Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()); return Math.round((Date.parse(ymd) - today) / 86400000); };
  function useSyncStatus() {
    const [st, setSt] = useState(null);
    const load = useCallback(() => {
      if (!sb()) return;
      sb().from('ibkr_sync_status').select('*').maybeSingle().then(({ data }) => setSt(data || null), () => {});
    }, []);
    useEffect(load, [load]);
    return [st, load];
  }

  // ---- แถบเตือนบนสุดของแอป: token ใกล้หมด / หมดแล้ว / ซิงค์ล่าสุดพัง ----
  function IBKRTokenBanner({ go }) {
    const [st] = useSyncStatus();
    if (!st) return null;
    const d = daysTo(st.token_expires);
    const idle = st.last_run_at ? Math.floor((Date.now() - Date.parse(st.last_run_at)) / 86400000) : null;
    let msg = null;
    if (d != null && d < 0) msg = 'Token IBKR หมดอายุแล้ว — ซิงค์เทรดอัตโนมัติหยุดทำงาน';
    else if (d != null && d <= WARN_DAYS) msg = 'Token IBKR จะหมดอายุในอีก ' + d + ' วัน (' + st.token_expires + ') — สร้างใหม่ก่อนหมด';
    else if (st.ok === false) msg = 'ซิงค์ IBKR ล่าสุดไม่สำเร็จ: ' + (st.message || '');
    else if (idle != null && idle >= 5) msg = 'ไม่ได้ซิงค์ IBKR มา ' + idle + ' วัน — เช็คตัวตั้งเวลา (pg_cron)';
    if (!msg) return null;
    return (
      <div className="ibkr-banner" onClick={() => go && go('ibkr')}>
        <window.Icon name="alert" size={15} /> <span>{msg}</span>
      </div>
    );
  }

  const fmtTime = iso => { try { return new Date(iso).toLocaleString('th-TH-u-ca-gregory', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };

  function DraftCard({ d, trades, onReview, onDismiss }) {
    const I = window.FBIbkr, T = window.TL;
    const ls = (d.payload && d.payload.legs) || [];
    const isOpen = d.kind === 'open', isStock = d.kind === 'stock';
    const cands = !isOpen && !isStock ? I.candidates(d, trades) : [];
    const [pick, setPick] = useState(null);   // null = ไม้เก่าสุด (FIFO) · สมุดอาจโหลดทีหลังการ์ด
    const dup = I.maybeDuplicate(d, trades);
    const pnl = d.payload && d.payload.realizedPnl;
    const target = cands.find(t => t.id === pick) || cands[0] || null;
    const qtyNow = ls.length ? ls[0].qty : 0;
    const tradeLbl = t => t.ticker + ' ' + t.strategy + ' ' + t.strike + (t.longStrike != null ? '/' + t.longStrike : '') + ' ×' + Math.abs(t.contracts || 0) + ' · เปิด ' + T.fmtDateShort(t.date);

    return (
      <div className="card card-pad ibkr-card">
        <div className="ibkr-head">
          <span className="faint num">{T.fmtDateShort(d.trade_date)}</span>
          <b>{d.symbol}</b>
          <span className={'ibkr-kind k-' + d.kind}>{I.KIND_LABEL[d.kind] || d.kind}</span>
          {d.strategy && <span className="ibkr-strat">{d.strategy}</span>}
          {d.payload && d.payload.combo && <span className="ibkr-strat">ส่วนหนึ่งของ {d.payload.combo}</span>}
        </div>
        <div className="ibkr-legs num">{ls.map((l, i) => <div key={i}>{I.legText(l)}</div>)}</div>
        <div className="ibkr-nums faint">
          ค่าคอม {T.fmtMoney(d.payload.commission || 0)}
          {!isOpen && pnl != null && <> · กำไร/ขาดทุนที่ IBKR คิด <span style={{ color: pnl < 0 ? 'var(--neg-bright)' : 'var(--pos-bright)' }}>{T.fmtMoney(pnl)}</span></>}
        </div>

        {isOpen && !d.strategy && <div className="ibkr-note">จับกลยุทธ์อัตโนมัติไม่ได้ — กดตรวจแล้วเลือกกลยุทธ์ในฟอร์มเอง</div>}
        {dup && <div className="ibkr-note warn">อาจบันทึกไว้แล้ว: {tradeLbl(dup)} — ถ้าใช่ กด "ข้าม"</div>}
        {isStock && <div className="ibkr-note">รายการหุ้น — บันทึกในหน้า "หุ้น" เอง แล้วกด "ข้าม"</div>}
        {!isOpen && !isStock && (cands.length ? (
          <div className="ibkr-match">
            <span className="faint">ปิดไม้:</span>
            {cands.length > 1
              ? <select className="input" value={target ? target.id : ''} onChange={e => setPick(+e.target.value)}>{cands.map(t => <option key={t.id} value={t.id}>{tradeLbl(t)}</option>)}</select>
              : <span>{tradeLbl(cands[0])}</span>}
            {target && qtyNow > Math.abs(target.contracts || 0) && <div className="ibkr-note warn">IBKR ปิด {qtyNow} สัญญา แต่ไม้นี้มี {Math.abs(target.contracts || 0)} — ส่วนที่เหลืออยู่ไม้อื่น</div>}
            {target && qtyNow < Math.abs(target.contracts || 0) && <div className="ibkr-note">ปิดบางส่วน {qtyNow} จาก {Math.abs(target.contracts || 0)} สัญญา — ฟอร์มจะแยกไม้ที่ยังเปิดให้เอง</div>}
          </div>
        ) : <div className="ibkr-note warn">ไม่พบไม้ที่เปิดอยู่ในสมุดที่ตรงกัน (ตัว/strike/วันหมดอายุ) — แก้ไม้ในหน้า Options เอง แล้วกด "ข้าม"</div>)}

        <div className="ibkr-actions">
          {(isOpen || target) && <button className="btn btn-primary btn-sm" onClick={() => onReview(d, target)}><window.Icon name="check" size={14} />ตรวจแล้วบันทึก</button>}
          <button className="btn btn-ghost btn-sm" onClick={() => onDismiss(d)}>ข้าม</button>
        </div>
      </div>
    );
  }

  function IBKRPage() {
    const state = window.useStore();
    const [rows, setRows] = useState(null);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const [st, loadSt] = useSyncStatus();

    const load = useCallback(() => {
      if (!sb()) { setErr('ต้องเข้าสู่ระบบก่อน'); setRows([]); return; }
      sb().from('ibkr_imports').select('*').eq('status', 'draft').order('trade_date', { ascending: true }).order('id', { ascending: true })
        .then(({ data, error }) => {
          if (error) { setErr(/relation|does not exist|schema cache/i.test(error.message || '') ? 'ยังไม่ได้สร้างตาราง ibkr_imports ใน Supabase' : (error.message || 'โหลดไม่ได้')); setRows([]); return; }
          setErr(''); setRows((data || []).filter(d => !handled.has(d.id)));
        }, e => { setErr(String(e)); setRows([]); });
    }, []);
    useEffect(load, [load]);

    const sync = async () => {
      setBusy(true);
      try {
        const { data, error } = await sb().functions.invoke('fillbook-ibkr', { body: { action: 'sync' } });
        if (error) {
          let m = error.message || 'ซิงค์ไม่ได้';
          try { const b = await error.context.json(); if (b && b.error) m = b.error; } catch (e) {}
          setErr(m);
        } else if (data && data.ok === false) setErr(data.message || 'ซิงค์ไม่สำเร็จ');
        else setErr('');
      } catch (e) { setErr(String(e && e.message || e)); }
      setBusy(false); load(); loadSt();
    };

    const review = (d, target) => {
      const I = window.FBIbkr;
      const form = target ? I.closeForm(d, window.tradeToForm(target)) : I.openForm(d, window.emptyTradeForm('option'));
      window.OZL_IMPORT = {
        form, tradeId: target ? target.id : null, importId: d.id,
        title: 'จาก IBKR · ' + d.symbol + ' · ' + (target ? 'ปิดไม้' : (d.strategy || 'ไม้ใหม่')),
      };
      location.hash = 'trades';
    };
    const dismiss = async d => { handled.add(d.id); setRows(r => r.filter(x => x.id !== d.id)); await setStatus(d.id, 'dismissed'); };
    // ---- หลายบัญชี IBKR (username เดียวกัน) → จับคู่บัญชีกับพอร์ตใน Fillbook · เก็บใน settings.ibkrAccounts ----
    const settings = window.useSettings();
    const pf = window.usePortfolios();
    const acctMap = settings.ibkrAccounts || {};
    const pfName = pid => ((pf.list || []).find(p => p.id === pid) || {}).name || pid;
    const acctOf = d => (d.payload && d.payload.account) || '';
    const allRows = rows || [];
    const accounts = [...new Set(allRows.map(acctOf).filter(Boolean))].sort();
    const unmapped = accounts.filter(a => !acctMap[a] || !(pf.list || []).some(p => p.id === acctMap[a]));
    const mine = allRows.filter(d => !acctOf(d) || acctMap[acctOf(d)] === pf.current);
    const elsewhere = {};   // pid → จำนวนร่างของพอร์ตอื่น
    allRows.forEach(d => { const pid = acctMap[acctOf(d)]; if (acctOf(d) && pid && pid !== pf.current && !unmapped.includes(acctOf(d))) elsewhere[pid] = (elsewhere[pid] || 0) + 1; });
    const [pickPf, setPickPf] = useState({});
    const [editMap, setEditMap] = useState(false);
    const saveMap = (acct, pid) => window.Store.setSettings({ ibkrAccounts: { ...acctMap, [acct]: pid } });
    const knownAccts = [...new Set([...accounts, ...Object.keys(acctMap)])].sort();
    const dupRows = mine.filter(d => window.FBIbkr.maybeDuplicate(d, state.trades));
    const dismissDups = async () => { for (const d of dupRows) await dismiss(d); };

    return (
      <div className="content" data-ozl-skip>
        <div className="faint" style={{ fontSize: 12.5, marginBottom: 12, lineHeight: 1.6 }}>
          ร่างเทรดที่ดึงจาก IBKR ทุกเช้า (08:00 น. อ.–ส.) — ตัวเลขมาจาก IBKR ตรงๆ · ยังไม่เข้าสมุดจนกว่าจะกด "ตรวจแล้วบันทึก" แล้วกดบันทึกในฟอร์ม · ไม้ใหม่เข้าพอร์ตที่เลือกอยู่ตอนนี้
        </div>

        <div className="card card-pad ibkr-top">
          <div style={{ flex: 1, minWidth: 0 }}>
            {st ? <>
              <div style={{ fontSize: 13 }}>ซิงค์ล่าสุด {fmtTime(st.last_run_at)} {st.source === 'cron' ? '(อัตโนมัติ)' : '(กดเอง)'} · <span style={{ color: st.ok ? 'var(--pos-bright)' : 'var(--neg-bright)' }}>{st.ok ? 'สำเร็จ' : 'ไม่สำเร็จ'}</span></div>
              <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>{st.message}</div>
              {st.token_expires && <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>Token หมดอายุ {st.token_expires} (อีก {daysTo(st.token_expires)} วัน)</div>}
            </> : <div className="faint" style={{ fontSize: 13 }}>ยังไม่เคยซิงค์</div>}
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={sync}><window.Icon name="reset" size={15} />{busy ? 'กำลังดึงจาก IBKR…' : 'ซิงค์จาก IBKR'}</button>
        </div>
        {err && <div className="ibkr-note warn" style={{ marginBottom: 12 }}>{err}</div>}

        {(unmapped.length > 0 || editMap) && (
          <div className="card card-pad ibkr-map">
            <div style={{ fontSize: 13.5, marginBottom: 8 }}>บัญชี IBKR นี้คู่กับพอร์ตไหนใน Fillbook? <span className="faint" style={{ fontSize: 12 }}>(ตั้งครั้งเดียว · ร่างจะเข้าพอร์ตที่เลือก)</span></div>
            {(editMap ? knownAccts : unmapped).map(a => (
              <div key={a} className="ibkr-map-row">
                <b className="num">{a}</b>
                <span className="faint" style={{ fontSize: 12 }}>{allRows.filter(d => acctOf(d) === a).length} ร่าง</span>
                <select className="input" value={pickPf[a] || acctMap[a] || ''} onChange={e => setPickPf(m => ({ ...m, [a]: e.target.value }))}>
                  <option value="">— เลือกพอร์ต —</option>
                  {(pf.list || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button className="btn btn-primary btn-sm" disabled={!(pickPf[a] || acctMap[a])} onClick={() => saveMap(a, pickPf[a] || acctMap[a])}>บันทึก</button>
              </div>
            ))}
            {editMap && <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => setEditMap(false)}>เสร็จ</button>}
          </div>
        )}
        {Object.keys(elsewhere).map(pid => (
          <div key={pid} className="ibkr-note" style={{ marginBottom: 10 }}>
            มีอีก {elsewhere[pid]} ร่างของพอร์ต <b>{pfName(pid)}</b> —{' '}
            <a href="#ibkr" onClick={e => { e.preventDefault(); window.Store.switchPortfolio(pid); }}>สลับไปพอร์ตนั้น</a>
          </div>
        ))}

        {rows == null ? <div className="faint">กำลังโหลด…</div>
          : !mine.length ? <div className="card card-pad faint" style={{ textAlign: 'center' }}>ไม่มีร่างรอยืนยันของพอร์ต {pfName(pf.current)}</div>
          : <>
            <div className="ibkr-bar">
              <span>พอร์ต {pfName(pf.current)} · รอยืนยัน {mine.length} รายการ{knownAccts.length > 0 && !editMap && <> · <a href="#ibkr" onClick={e => { e.preventDefault(); setEditMap(true); }}>เปลี่ยนบัญชี↔พอร์ต</a></>}</span>
              {dupRows.length > 0 && <button className="btn btn-ghost btn-sm" onClick={dismissDups}>ข้ามที่อาจบันทึกไว้แล้ว ({dupRows.length})</button>}
            </div>
            {mine.map(d => <DraftCard key={d.id} d={d} trades={state.trades} onReview={review} onDismiss={dismiss} />)}
          </>}
      </div>
    );
  }

  Object.assign(window, { IBKRPage, IBKRTokenBanner });
})();
