/* ============================================================
   ibkr.jsx — หน้า "นำเข้า IBKR" (#ibkr) + แถบเตือน token ใกล้หมดอายุ
   ------------------------------------------------------------
   • ร่างเทรดมาจากตาราง ibkr_imports (Edge Function `fillbook-ibkr` ดึงจาก IBKR Flex ทุกเช้า / กดซิงค์เอง)
   • กด "ตรวจแล้วบันทึก" → เปิดฟอร์มบันทึกเทรดเดิม (หน้า Options) พร้อมค่าจาก IBKR → กดบันทึกเอง = ยืนยัน
   • ไม่มีอะไรเข้าสมุดเองอัตโนมัติ · แปลงข้อมูลด้วย FBIbkr (ibkr.js)
   Exports window.IBKRPage, window.IBKRTokenBanner, window.FBIbkrConfirm, window.IBKRNlvImport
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


  // ---- กล่อง "NLV จาก IBKR" ในหน้า Daily NLV ----
  // แถว kind='nlv' ใน ibkr_imports (ฟังก์ชันดึงจากหัวข้อ NAV ของ Flex) → กดนำเข้าครั้งเดียวลงทุกพอร์ตที่จับคู่บัญชีไว้
  // แทนเฉพาะ NLV + Realized · โน้ต/ฝาก-ถอนเดิมอยู่ครบ · วันที่ = วันตลาดอเมริกา
  function IBKRNlvImport() {
    const T = window.TL;
    const settings = window.useSettings();
    const pf = window.usePortfolios();
    window.useStore();   // รีเรนเดอร์เมื่อข้อมูลพอร์ตเปลี่ยน
    const [rows, setRows] = useState(null);
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState(false);
    const [done, setDone] = useState('');
    const [pick, setPick] = useState({});
    const load = useCallback(() => {
      if (!sb()) return;
      sb().from('ibkr_imports').select('id,trade_date,payload').eq('kind', 'nlv').eq('status', 'draft')
        .order('trade_date', { ascending: true }).limit(1000)
        .then(({ data, error }) => setRows(error ? [] : (data || []).filter(r => !handled.has(r.id))), () => setRows([]));
    }, []);
    useEffect(load, [load]);
    if (!rows || (!rows.length && !done)) return null;

    const acctMap = settings.ibkrAccounts || {};
    const list = pf.list || [];
    const pfName = pid => (list.find(p => p.id === pid) || {}).name || pid;
    let all = {}; try { all = window.Store.exportAll().data || {}; } catch (e) {}
    const existing = (pid, date) => (((all[pid] || {}).daily) || []).find(d => d.date === date);
    const items = rows.map(r => {
      const acct = (r.payload && r.payload.account) || '';
      const pid = acctMap[acct] && list.some(p => p.id === acctMap[acct]) ? acctMap[acct] : null;
      const nlv = r.payload && r.payload.nlv, realized = r.payload ? r.payload.realized : null;
      const old = pid ? existing(pid, r.trade_date) : null;
      const same = old && Math.abs((old.nlv || 0) - nlv) < 0.005 && (old.realized == null ? realized == null : realized != null && Math.abs(old.realized - realized) < 0.005);
      return { r, acct, pid, nlv, realized, old, same };
    });
    const ready = items.filter(x => x.pid);
    const unmapped = [...new Set(items.filter(x => !x.pid).map(x => x.acct))];
    const byPid = {};
    ready.forEach(x => { (byPid[x.pid] = byPid[x.pid] || []).push(x); });
    const changed = ready.filter(x => x.old && !x.same).length;
    const fresh = ready.filter(x => !x.old).length;

    const mark = async (ids, status) => {
      ids.forEach(id => handled.add(id));
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await sb().from('ibkr_imports').update({ status, updated_at: new Date().toISOString() }).in('id', ids.slice(i, i + 200));
        if (error) console.error('[ibkr] nlv status', error);
      }
    };
    const importAll = async () => {
      if (!ready.length) return;
      setBusy(true);
      const msgs = [];
      Object.keys(byPid).forEach(pid => {
        const n = window.Store.upsertDailyFor(pid, byPid[pid].map(x => ({ date: x.r.trade_date, nlv: x.nlv, realized: x.realized })));
        msgs.push(pfName(pid) + ' ' + n + ' วัน');
      });
      await mark(ready.map(x => x.r.id), 'confirmed');
      setRows(rs => rs.filter(r => !handled.has(r.id)));
      setDone('นำเข้าแล้ว: ' + msgs.join(' · '));
      setBusy(false);
    };
    const skipAll = async () => {
      if (!confirm('ข้าม NLV จาก IBKR ' + ready.length + ' วันนี้? (จะไม่ขึ้นมาให้นำเข้าอีก)')) return;
      setBusy(true);
      await mark(ready.map(x => x.r.id), 'dismissed');
      setRows(rs => rs.filter(r => !handled.has(r.id)));
      setBusy(false);
    };

    if (!rows.length) return <div className="card card-pad ibkr-nlv" style={{ marginBottom: 18 }}><span style={{ color: 'var(--pos-bright)' }}>✓</span> {done}</div>;
    return (
      <div className="card card-pad ibkr-nlv" style={{ marginBottom: 18 }}>
        <div className="ibkr-nlv-head">
          <window.Icon name="download" size={16} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{ready.length ? 'NLV จาก IBKR รอเข้าสมุด ' + ready.length + ' วัน' : 'NLV จาก IBKR รอจับคู่บัญชีกับพอร์ต'}</div>
            <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>
              {Object.keys(byPid).map(pid => pfName(pid) + ' ' + byPid[pid].length + ' วัน').join(' · ')}
              {ready.length > 0 && <> · ใหม่ {fresh} · ค่าต่างจากที่กรอกไว้ {changed}</>}
            </div>
          </div>
        </div>
        {unmapped.length > 0 && (
          <div className="ibkr-note warn" style={{ color: 'inherit' }}>
            <div style={{ color: 'var(--warn)' }}>บัญชี IBKR นี้ยังไม่ได้จับคู่กับพอร์ต — เลือกพอร์ตครั้งเดียว (ดู NLV ล่าสุดเทียบกับพอร์ตได้)</div>
            {unmapped.map(a => {
              const its = items.filter(x => x.acct === a);
              const last = its[its.length - 1];
              return (
                <div key={a} className="ibkr-map-row">
                  <b className="num">{a || '(ไม่มีเลขบัญชี)'}</b>
                  <span className="faint" style={{ fontSize: 12 }}>{its.length} วัน{last ? ' · NLV ' + T.fmtDate(last.r.trade_date) + ' = ' + T.fmtMoney(last.nlv) : ''}</span>
                  <select className="input" value={pick[a] || ''} onChange={e => setPick(m => ({ ...m, [a]: e.target.value }))}>
                    <option value="">— เลือกพอร์ต —</option>
                    {list.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button className="btn btn-primary btn-sm" disabled={!pick[a] || !a} onClick={() => window.Store.setSettings({ ibkrAccounts: { ...acctMap, [a]: pick[a] } })}>บันทึก</button>
                </div>
              );
            })}
          </div>
        )}
        {ready.length > 0 && <>
          <div className="faint" style={{ fontSize: 12, marginTop: 8, lineHeight: 1.6 }}>แทนเฉพาะ NLV และ Realized ของวันนั้น · โน้ตและเงินฝาก/ถอนที่กรอกไว้อยู่ครบ</div>
          <div className="ibkr-actions" style={{ flexWrap: 'wrap' }}>
            <button className="btn btn-primary" disabled={busy} onClick={importAll}><window.Icon name="check" size={15} />{busy ? 'กำลังบันทึก…' : 'นำเข้าทั้งหมด'}</button>
            <button className="btn" disabled={busy} onClick={() => setOpen(v => !v)}>{open ? 'ซ่อนรายละเอียด' : 'ดูรายละเอียด'}</button>
            <button className="btn btn-ghost" disabled={busy} onClick={skipAll}>ข้าม</button>
          </div>
          {open && Object.keys(byPid).map(pid => (
            <div key={pid} style={{ marginTop: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{pfName(pid)}</div>
              <div className="tbl-wrap" style={{ maxHeight: 280, overflowY: 'auto' }}>
                <table className="tbl ibkr-nlv-tbl">
                  <thead><tr><th>วันที่</th><th className="r">NLV IBKR</th><th className="r">Realized</th><th className="r">ที่กรอกไว้</th></tr></thead>
                  <tbody>
                    {byPid[pid].slice().reverse().map(x => (
                      <tr key={x.r.id}>
                        <td className="num muted">{T.fmtDate(x.r.trade_date)}</td>
                        <td className="r num" style={{ fontWeight: 600 }}>{T.fmtMoney(x.nlv)}</td>
                        <td className="r">{x.realized != null ? <window.PL value={x.realized} /> : <span className="faint">—</span>}</td>
                        <td className="r num">{!x.old ? <span className="faint">ใหม่</span>
                          : x.same ? <span className="faint">ตรงกัน</span>
                          : <span style={{ color: 'var(--warn)' }}>{T.fmtMoney(x.old.nlv)}{x.old.realized != null ? ' · ' + T.fmtMoney(x.old.realized) : ''}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>}
      </div>
    );
  }
  window.IBKRNlvImport = IBKRNlvImport;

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
      sb().from('ibkr_imports').select('*').eq('status', 'draft').neq('kind', 'nlv').order('trade_date', { ascending: true }).order('id', { ascending: true })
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
          ร่างเทรดที่ดึงจาก IBKR อัตโนมัติวันละ 2 รอบ (14:00 และ 20:00 น. อ.–ส. — IBKR รวมเทรดของคืนก่อนเสร็จหลังเที่ยงคืนเวลาอเมริกา) — ตัวเลขมาจาก IBKR ตรงๆ · ยังไม่เข้าสมุดจนกว่าจะกด "ตรวจแล้วบันทึก" แล้วกดบันทึกในฟอร์ม · ไม้ใหม่เข้าพอร์ตที่เลือกอยู่ตอนนี้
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
