/* ============================================================
   ai.jsx — ฟีเจอร์ AI (เรียกผ่าน Edge Function `fillbook-ai` เท่านั้น)
   ------------------------------------------------------------
   • API key อยู่ฝั่ง Supabase — ห้ามใส่ในไฟล์นี้ (repo public)
   • กลุ่ม fillbook: Edge Function `fillbook-ai` · ตาราง fillbook_ai_usage
   • AIReview: ปุ่ม "ให้ AI รีวิวเทรดนี้" ในหน้ารีวิวไม้ (journal.jsx)
     ส่งข้อมูลไม้ + กฎจากหน้า "เช็คก่อนเทรด" ไปให้ AI เทียบ
   • รีวิวที่เคยทำ ดึงจากตาราง fillbook_ai_usage (RLS เฉพาะเจ้าของ) ไม่เก็บลง localStorage
   • AIChatPage: หน้า "ถาม AI" — ถาม-ตอบออปชั่น + ข่าวหุ้น (AI ค้นเว็บเองเมื่อจำเป็น)
     ประวัติแชทอยู่ในหน่วยความจำเท่านั้น (ปิดแอป = หาย) ส่งย้อนหลังสูงสุด 12 ข้อความ
     แนบภาพกราฟได้ (ปุ่มรูปภาพ / วางภาพ Ctrl+V) → ย่อเป็น JPEG ในเครื่องก่อนส่ง · รวมไม่เกิน 2 ภาพต่อแชท
     ทุกคำถามส่งมูลค่าหุ้นที่ประเมินไว้ (settings.valuations) + พอร์ตที่ถืออยู่ทุกพอร์ต (portfolioContext) ไปด้วย
   • BriefCard: การ์ด "เตรียมเทรดคืนนี้" บน Dashboard (ตาราง fillbook_briefs · ฉบับใหม่ 19:00 น. จ.–ศ.)
   Exports window.AIReview, window.AIChatPage, window.BriefCard, window.FBAI
   ============================================================ */
(function () {
  const { useState, useEffect } = React;
  const { Icon } = window;

  const UNAVAILABLE = 'ฟีเจอร์ AI ใช้ไม่ได้ชั่วคราว';
  const TIMEOUT_MS = 90000;   // เกินนี้ = ถือว่าใช้ไม่ได้ ไม่ปล่อยให้ค้าง (แชทที่ค้นเว็บได้ใช้ 130 วิ)
  // ข้อความจากเซิร์ฟเวอร์ที่ให้แสดงตรงๆ (ที่เหลือ = ใช้ไม่ได้ชั่วคราว)
  const SHOW_AS_IS = [400, 401, 403, 429];

  async function call(kind, ref, payload, timeoutMs) {
    if (!window.sbClient) throw new Error('ต้องเข้าสู่ระบบก่อน');
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(UNAVAILABLE)), timeoutMs || TIMEOUT_MS); });
    try {
      const { data, error } = await Promise.race([
        window.sbClient.functions.invoke('fillbook-ai', { body: { app: 'fillbook', kind, ref, payload } }),
        timeout,
      ]);
      if (error) {
        let msg = UNAVAILABLE;
        try {
          const res = error.context;
          if (res && SHOW_AS_IS.includes(res.status)) { const j = await res.json(); if (j && j.error) msg = j.error; }
        } catch (e) {}
        throw new Error(msg);
      }
      if (!data || !data.text) throw new Error(UNAVAILABLE);
      return data;
    } catch (e) {
      throw new Error((e && e.message) || UNAVAILABLE);
    } finally { clearTimeout(timer); }
  }
  async function lastResult(kind, ref) {
    if (!window.sbClient) return null;
    const { data } = await window.sbClient.from('fillbook_ai_usage').select('output_text,cost_usd,created_at').eq('app', 'fillbook')
      .eq('kind', kind).eq('ref', String(ref)).order('created_at', { ascending: false }).limit(1);
    return data && data[0] ? { text: data[0].output_text, cost_usd: data[0].cost_usd, at: data[0].created_at } : null;
  }
  window.FBAI = { call, lastResult };

  // ---- ข้อมูลที่ส่งให้ AI: ไม้นี้ + กฎของเจ้าของ ----------------------------
  // กฎตามประเภทเทรด (debit spread / long option) จาก js/checklist.js · CREDIT ใช้กฎเดิมด้านล่าง
  function typedRules(t, settings) {
    const C = window.FBChecklist; if (!C) return null;
    return C.rulesSummary(C.classify(t.strategy), C.merge(settings.checklist));
  }
  function reviewPayload(t, state, settings) {
    const T = window.TL;
    const isSell = T.CREDIT_SPREADS.includes(t.strategy) || ['Sell Put', 'Sell Call'].includes(t.strategy);
    const daily = (state.daily || []).filter(d => d && d.date && d.date <= (t.date || '')).sort((a, b) => a.date.localeCompare(b.date));
    const nlv = daily.length ? daily[daily.length - 1].nlv : null;
    const risk = window.PlanRisk ? window.PlanRisk.riskOfTrade(t) : null;
    const plans = (Array.isArray(settings.plans) ? settings.plans : []).filter(p =>
      (p.ticker || '').toUpperCase() === (t.ticker || '').toUpperCase() && p.strategy === t.strategy &&
      t.date && p.at && Math.abs(T.daysBetween(p.at, t.date)) <= 5);
    const dte = T.dte(t), held = T.daysHeld(t), ann = T.annualizedROR(t);
    return {
      trade: {
        ticker: t.ticker, strategy: t.strategy, strike: t.strike, longStrike: t.longStrike, expiry: t.expiry, farExpiry: t.farExpiry,
        openDate: t.date, closeDate: t.closeDate, contracts: t.contracts, entryPrice: t.entryPrice, exitPrice: t.exitPrice,
        pl: t.pl, result: t.result, ror: t.ror, annualizedRor: ann, dteAtOpen: dte, daysHeld: held,
        openNote: t.openNote || null, closeNote: t.closeNote || null,
        capitalAtRisk: risk, nlvAtOpen: nlv, riskPctOfNlv: (risk != null && nlv) ? +(risk / nlv * 100).toFixed(2) : null,
      },
      ownerSelfReview: t.review || null,
      savedPlanBeforeOpen: plans.length ? plans[0] : null,
      ownerRules: typedRules(t, settings) || {
        maxRiskPctOfNlvPerTrade: settings.planRiskPct != null ? settings.planRiskPct : 15,
        maxRiskPctPerTicker: settings.planTickerPct != null ? settings.planTickerPct : 30,
        minIvRankToSell: settings.planMinIVR != null ? settings.planMinIVR : 30,
        dteRange: '14–75 วัน',
        noEarningsBeforeExpiry: true,
        noFomcCpiBeforeExpiryPreferred: true,
        minPremiumPerShareWhenSelling: isSell ? 0.25 : null,
        sellPutNeedsCashToCoverAssignment: t.strategy === 'Sell Put',
        nakedSellCallNotAllowed: true,
        exitPlanBeforeEntry: 'ต้องตั้งเป้ากำไร % · จุดตัดขาดทุน (× พรีเมียม) · ปิดเมื่อเหลือกี่ DTE ก่อนเปิดไม้',
      },
      notAvailable: ['IV Rank ตอนเปิด', 'วันประกาศงบ/FOMC ในช่วงนั้น', 'ความเสี่ยงรวมใน ticker เดียวกันตอนเปิด'],
    };
  }

  function AIReview({ trade }) {
    const state = window.useStore();
    const settings = window.useSettings();
    const [res, setRes] = useState(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');

    useEffect(() => {
      let alive = true; setRes(null); setErr('');
      lastResult('review', trade.id).then(r => { if (alive && r) setRes(r); }, () => {});
      return () => { alive = false; };
    }, [trade.id]);

    if (!window.OZLAuth) return null;
    const run = async () => {
      setBusy(true); setErr('');
      try { setRes(await call('review', trade.id, reviewPayload(trade, state, settings))); }
      catch (e) { setErr(e.message || String(e)); }
      setBusy(false);
    };
    const T = window.TL;
    const html = res && window.FBDigest ? window.FBDigest.md(res.text) : '';

    return (
      <div className="ai-box">
        <div className="ai-head">
          <span className="ai-badge">AI</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>รีวิวโดย AI</div>
            <div className="faint" style={{ fontSize: 11.5 }}>เทียบไม้นี้กับกฎในหน้า "เช็คก่อนเทรด"</div>
          </div>
          <button className="btn btn-sm" disabled={busy} onClick={run}>
            {busy ? 'กำลังวิเคราะห์…' : res ? 'รีวิวใหม่' : 'ให้ AI รีวิวเทรดนี้'}
          </button>
        </div>
        {busy && <div className="faint" style={{ fontSize: 12.5, marginTop: 10 }}>ใช้เวลาประมาณ 10–40 วินาที</div>}
        {err && <div className="ai-err">{err}</div>}
        {res && !busy && (
          <>
            <div className="md ai-md" data-ozl-skip="1" dangerouslySetInnerHTML={{ __html: html }} />
            <div className="faint" data-ozl-skip="1" style={{ fontSize: 11, marginTop: 8 }}>
              {res.at ? new Date(res.at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) + ' · ' : ''}{res.cost_usd != null ? 'ค่าใช้จ่าย ~$' + Number(res.cost_usd).toFixed(3) + ' · ' : ''}ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน
            </div>
          </>
        )}
      </div>
    );
  }

  window.AIReview = AIReview;

  // ---- หน้า "ถาม AI" -------------------------------------------------------
  // แชทปัจจุบันอยู่ระดับโมดูล (สลับหน้าแล้วกลับมายังอยู่) + บันทึกลงตาราง fillbook_ai_chats (ตามไปทุกเครื่อง)
  // ไม่ลง localStorage · ตารางไม่มี/บันทึกไม่ได้ = ใช้ได้เหมือนเดิมแต่ไม่เก็บประวัติ
  let chatStore = [];
  let chatId = null;          // id แถวใน fillbook_ai_chats ของแชทที่เปิดอยู่
  let chatHasRow = false;     // แชทนี้มีแถวในตารางแล้ว → บันทึกต่อไม่ส่ง title (ชื่อที่เปลี่ยนเองไม่ถูกทับ)
  let chatResumed = false;    // เปิดแชทล่าสุดให้อัตโนมัติแล้วหรือยัง (ครั้งแรกที่เข้าหน้าต่อการโหลดแอป)
  const CHAT_KEEP = 30;
  const CHAT_EXPIRE_DAYS = 60;  // แชทที่ไม่ได้คุยต่อเกิน 60 วัน ลบทิ้งอัตโนมัติ (ประหยัดพื้นที่ Supabase)
  let chatPurged = false;       // ลบแชทเก่าแล้วหรือยัง (ครั้งเดียวต่อการโหลดแอป)
  const newId = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  const chatsTbl = () => window.sbClient ? window.sbClient.from('fillbook_ai_chats') : null;
  async function saveChat(messages) {
    const t = chatsTbl(); if (!t) return false;
    const clean = messages.filter((m, i) => !m.error && !(m.role === 'user' && messages[i + 1] && messages[i + 1].error));
    if (!clean.length) return true;
    if (!chatId) chatId = newId();
    const first = clean.find(m => m.role === 'user');
    const row = { id: chatId, messages: clean, updated_at: new Date().toISOString() };
    if (!chatHasRow) row.title = ((first && first.image ? '📈 ' : '') + (first ? first.content : '')).slice(0, 80);
    const { error } = await t.upsert(row);
    if (error) { console.error('[ai] save chat', error); return false; }
    chatHasRow = true;
    return true;
  }
  async function listChats() {
    const t = chatsTbl(); if (!t) return [];
    const { data, error } = await t.select('id,title,updated_at').order('updated_at', { ascending: false }).limit(CHAT_KEEP);
    if (error) throw error;
    return data || [];
  }
  async function purgeOldChats() {
    if (chatPurged) return; chatPurged = true;
    const t = chatsTbl(); if (!t) return;
    const cutoff = new Date(Date.now() - CHAT_EXPIRE_DAYS * 86400000).toISOString();
    const { error } = await t.delete().lt('updated_at', cutoff);
    if (error) console.warn('[ai] purge old chats', error);
  }
  async function renameChat(id, title) {
    const t = chatsTbl(); if (!t) return false;
    const { error } = await t.update({ title: title.slice(0, 80) }).eq('id', id);
    if (error) { console.error('[ai] rename chat', error); return false; }
    return true;
  }
  async function loadChat(id) {
    const t = chatsTbl(); if (!t) return null;
    const { data, error } = await t.select('messages').eq('id', id).maybeSingle();
    if (error) throw error;
    return data && Array.isArray(data.messages) ? data.messages : null;
  }
  const fmtWhen = iso => { try { return new Date(iso).toLocaleString('th-TH-u-ca-gregory', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
  const SUGGEST = [
    'Theta คืออะไร ทำงานยังไงกับคนขายออปชั่น',
    'ทำไม IV ถึงลดลงหลังประกาศงบ',
    'Sell Put กับ Covered Call ต่างกันยังไง',
    'ข่าวล่าสุดของ NVDA มีอะไรบ้าง',
    'ตลาดหุ้นอเมริกาเมื่อวานเป็นยังไง',
  ];
  const CHART_Q = 'ช่วยอ่านกราฟนี้ + นับคลื่น Elliott ให้หน่อย';
  const MAX_IMAGES = 2;
  // ย่อภาพให้ด้านยาวไม่เกิน 1568px แล้วแปลงเป็น JPEG (ส่งเร็ว ประหยัด token) → data URL
  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) return reject(new Error('ไฟล์นี้ไม่ใช่รูปภาพ'));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('เปิดรูปนี้ไม่ได้')); };
      img.src = url;
    });
  }
  // มูลค่าหุ้นที่ประเมินไว้ (ย่อเหลือตัวเลขหลัก) ให้ AI เทียบกับกราฟ
  function valuationContext(settings) {
    const out = {};
    const vals = (settings && settings.valuations) || {};
    Object.keys(vals).slice(0, 60).forEach(sym => {
      const v = vals[sym] || {};
      out[sym] = { bear: v.bear, base: v.base, bull: v.bull, date: v.date };
    });
    return out;
  }
  // พอร์ตที่ถืออยู่ทุกพอร์ต (ไม้ออปชั่นที่เปิด + หุ้นที่ถือ + NLV/เงินสดล่าสุด) ให้ AI ใช้ประกอบคำตอบ · อ่านอย่างเดียว
  function portfolioContext() {
    const S = window.Store, T = window.TL;
    if (!S || !S.exportAll) return [];
    let dump; try { dump = S.exportAll(); } catch (e) { return []; }
    const names = {}; (dump.portfolios || []).forEach(p => { names[p.id] = p.name; });
    const num = x => (x == null || x === '' || isNaN(+x)) ? undefined : Math.round(+x * 100) / 100;
    return Object.keys(dump.data || {}).map(pid => {
      const d = dump.data[pid] || {};
      const options = (d.trades || []).filter(t => t && (t.assetType || 'option') === 'option' && t.status === 'Opened').slice(0, 80).map(t => ({
        ticker: t.ticker, strategy: t.strategy, strike: num(t.strike), longStrike: num(t.longStrike), expiry: t.expiry || undefined,
        farExpiry: t.farExpiry || undefined, contracts: t.contracts, entry: num(t.entryPrice), opened: t.date,
      }));
      let stocks = [];
      try { stocks = T.positionsSummary(d.positions || []).held.slice(0, 60).map(r => ({ ticker: r.ticker, shares: num(r.shares), avgCost: num(r.avg) })); } catch (e) {}
      const daily = (d.daily || []).filter(x => x && x.date && x.nlv != null).sort((a, b) => a.date.localeCompare(b.date));
      const last = daily[daily.length - 1];
      return { portfolio: names[pid] || pid, nlv: last ? num(last.nlv) : undefined, nlvDate: last ? last.date : undefined,
        cash: num(d.portfolio && d.portfolio.cash), options, stocks };
    }).filter(p => p.options.length || p.stocks.length);
  }
  const domainOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };

  function AIChatPage() {
    const [msgs, setMsgsRaw] = useState(chatStore);
    const setMsgs = v => { chatStore = typeof v === 'function' ? v(chatStore) : v; setMsgsRaw(chatStore); };
    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [img, setImg] = useState(null);       // data URL ของภาพที่จะแนบกับคำถามถัดไป
    const [imgErr, setImgErr] = useState('');
    const fileRef = React.useRef(null);
    const settings = window.useSettings ? window.useSettings() : null;
    const endRef = React.useRef(null);
    const [chats, setChats] = useState(null);     // รายการแชทก่อนหน้า (null = กำลังโหลด)
    const [saveErr, setSaveErr] = useState('');
    const refreshChats = () => listChats().then(setChats, e => { setChats([]); if (/relation|does not exist|schema cache/i.test((e && e.message) || '')) setSaveErr('ยังไม่ได้สร้างตาราง fillbook_ai_chats — แชทจะไม่ถูกบันทึก'); });
    useEffect(() => {
      // ลบแชทเก่าเกิน 60 วันก่อน (ครั้งแรกต่อการโหลดแอป) แล้วค่อยโหลดรายการ
      purgeOldChats().catch(() => {}).then(() => {
        refreshChats();
        // เข้าหน้านี้ครั้งแรกหลังเปิดแอป → เปิดแชทล่าสุดต่อให้
        if (!chatResumed && !chatStore.length) {
          chatResumed = true;
          listChats().then(list => list[0] && !chatStore.length && openChat(list[0].id), () => {});
        }
      });
    }, []);
    const openChat = async (id) => {
      try {
        const m = await loadChat(id);
        if (m) { chatId = id; chatHasRow = true; setMsgs(m); setImg(null); setImgErr(''); }
      } catch (e) { setSaveErr('เปิดแชทนี้ไม่ได้'); }
    };
    const delChat = async (id) => {
      if (!confirm('ลบแชทนี้?')) return;
      const t = chatsTbl(); if (!t) return;
      await t.delete().eq('id', id);
      if (chatId === id) { chatId = null; chatHasRow = false; setMsgs([]); }
      refreshChats();
    };
    const [editing, setEditing] = useState(null);   // { id, text } = กำลังเปลี่ยนชื่อแชท
    const saveRename = async () => {
      const e = editing; if (!e) return;
      const title = e.text.trim();
      setEditing(null);
      if (!title) return;
      setChats(cs => (cs || []).map(c => c.id === e.id ? { ...c, title } : c));
      if (!(await renameChat(e.id, title))) { setSaveErr('เปลี่ยนชื่อไม่สำเร็จ'); refreshChats(); }
    };
    const newChat = () => { chatId = null; chatHasRow = false; setMsgs([]); setImgErr(''); refreshChats(); };
    useEffect(() => { if (endRef.current) endRef.current.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [msgs.length, busy]);

    // ตัดคำถามที่ล้มเหลว (user + error ที่ตามมา) ออกจากประวัติ ให้สลับ user/assistant ถูกเสมอ
    const okMsgs = () => msgs.filter((m, i) => !m.error && !(m.role === 'user' && msgs[i + 1] && msgs[i + 1].error));
    const imagesUsed = okMsgs().filter(m => m.image).length;
    const pickImage = async (file) => {
      setImgErr('');
      if (imagesUsed >= MAX_IMAGES) { setImgErr('แชทนี้แนบภาพครบ ' + MAX_IMAGES + ' ภาพแล้ว กด "ใหม่" เพื่อเริ่มแชทใหม่ (แชทนี้ยังเก็บไว้)'); return; }
      try { setImg(await shrinkImage(file)); } catch (e) { setImgErr(e.message || 'เปิดรูปนี้ไม่ได้'); }
    };
    const onPaste = e => {
      const items = (e.clipboardData && e.clipboardData.items) || [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file' && /^image\//.test(items[i].type)) { e.preventDefault(); pickImage(items[i].getAsFile()); return; }
      }
    };

    const send = async (text) => {
      const q = String(text || '').trim() || (img ? CHART_Q : '');
      if (!q || busy) return;
      const ok = okMsgs();
      const next = [...ok, { role: 'user', content: q.slice(0, 2000), image: img || undefined }];
      setMsgs(next); setInput(''); setImg(null); setImgErr(''); setBusy(true);
      // ส่งย้อนหลังไม่เกิน 12 ข้อความ (เริ่มที่ user เสมอ) · ภาพส่งเป็น base64 แยกจากข้อความ
      let hist = next.map(m => {
        const h = { role: m.role, content: m.content };
        if (m.image) h.image = { media_type: 'image/jpeg', data: m.image.slice(m.image.indexOf(',') + 1) };
        return h;
      }).slice(-12);
      if (hist[0].role !== 'user') hist = hist.slice(1);
      const payload = { messages: hist };
      payload.context = { valuations: valuationContext(settings), portfolio: portfolioContext() };
      try {
        const r = await call('ask', null, payload, 150000);
        const done = [...next, { role: 'assistant', content: r.text, sources: r.sources || [], cost: r.cost_usd, searches: r.searches }];
        setMsgs(done);
        saveChat(done).then(okSave => setSaveErr(okSave ? '' : 'บันทึกแชทไม่สำเร็จ (คำตอบยังอยู่ในหน้านี้)'));
      } catch (e) {
        setMsgs(cur => [...cur, { role: 'assistant', error: true, content: (e && e.message) || UNAVAILABLE }]);
      }
      setBusy(false);
    };
    const onKey = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input); } };

    if (!window.OZLAuth) return <div className="content"><div className="card card-pad faint">ต้องเข้าสู่ระบบก่อนใช้ AI</div></div>;
    return (
      <div className="content aichat" data-ozl-skip="1">
        <div className="aichat-list">
          {!msgs.length && (
            <div className="aichat-empty">
              <span className="ai-badge" style={{ fontSize: 13, padding: '6px 10px' }}>AI</span>
              <div style={{ fontSize: 17, fontWeight: 700, marginTop: 12 }}>ถามเรื่องออปชั่น หรือข่าวหุ้นได้เลย</div>
              <div className="faint" style={{ fontSize: 13, marginTop: 4 }}>คำถามข่าว/ราคาล่าสุด AI จะค้นเว็บให้ พร้อมลิงก์แหล่งข่าว</div>
              <div className="aichat-sugs">{SUGGEST.map(s => <button key={s} className="jchip" onClick={() => send(s)}>{s}</button>)}</div>
              <div className="faint" style={{ fontSize: 12.5, marginTop: 16 }}>📈 แนบภาพกราฟจาก TradingView (ปุ่มรูปภาพข้างช่องพิมพ์ หรือวางภาพด้วย Ctrl+V) ให้ AI นับคลื่น Elliott + หาเป้าราคาได้</div>
              {!!(chats && chats.length) && (
                <div className="aichat-hist">
                  <div className="aichat-hist-h">แชทก่อนหน้า <span style={{ fontWeight: 400, opacity: .6, fontSize: '.85em' }}>· ไม่ได้คุยต่อเกิน {CHAT_EXPIRE_DAYS} วัน ลบอัตโนมัติ</span></div>
                  {chats.map(c => (
                    <div key={c.id} className="aichat-hist-row">
                      {editing && editing.id === c.id ? <>
                        <input className="input aichat-hist-input" autoFocus maxLength={80} value={editing.text}
                          onChange={e => setEditing({ id: c.id, text: e.target.value })}
                          onKeyDown={e => { if (e.key === 'Enter') saveRename(); else if (e.key === 'Escape') setEditing(null); }} />
                        <button className="btn btn-sm btn-primary" onClick={saveRename} title="บันทึกชื่อ" aria-label="บันทึกชื่อ"><Icon name="check" size={14} /></button>
                        <button className="btn btn-sm btn-ghost" onClick={() => setEditing(null)} title="ยกเลิก" aria-label="ยกเลิก">✕</button>
                      </> : <>
                      <button className="aichat-hist-open" onClick={() => openChat(c.id)}>
                        <span className="aichat-hist-t">{c.title || '(ไม่มีหัวข้อ)'}</span>
                        <span className="faint aichat-hist-d">{fmtWhen(c.updated_at)}</span>
                      </button>
                      <button className="btn btn-sm btn-ghost" onClick={() => setEditing({ id: c.id, text: c.title || '' })} title="เปลี่ยนชื่อ" aria-label="เปลี่ยนชื่อ"><Icon name="edit" size={14} /></button>
                      <button className="btn btn-sm btn-ghost" onClick={() => delChat(c.id)} title="ลบแชทนี้" aria-label="ลบแชทนี้"><Icon name="trash" size={14} /></button>
                      </>}
                    </div>
                  ))}
                </div>
              )}
              {window.ElliottGuide && <div style={{ textAlign: 'left', marginTop: 18 }}><window.ElliottGuide style={{ marginTop: 0 }} /></div>}
            </div>
          )}
          {msgs.map((m, i) => m.role === 'user' ? (
            <div key={i} className="aichat-q">
              {m.image && <img className="aichat-img" src={m.image} alt="กราฟที่แนบ" />}
              {m.content}
            </div>
          ) : m.error ? (
            <div key={i} className="aichat-a ai-err">{m.content}</div>
          ) : (
            <div key={i} className="aichat-a">
              <div className="md ai-md" data-ozl-skip="1" dangerouslySetInnerHTML={{ __html: window.FBDigest ? window.FBDigest.md(m.content) : '' }} />
              {!!(m.sources && m.sources.length) && (
                <div className="aichat-src" data-ozl-skip="1">
                  <div className="faint" style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>แหล่งข้อมูล</div>
                  {m.sources.map(s => (
                    <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.title}<span className="faint"> · {domainOf(s.url)}</span></a>
                  ))}
                </div>
              )}
              <div className="faint" data-ozl-skip="1" style={{ fontSize: 11, marginTop: 6 }}>
                {m.searches ? 'ค้นเว็บ ' + m.searches + ' ครั้ง · ' : ''}{m.cost != null ? '~$' + Number(m.cost).toFixed(3) : ''}
              </div>
            </div>
          ))}
          {busy && <div className="aichat-a faint" style={{ fontSize: 13 }}>กำลังคิด… (ถ้าต้องค้นข่าวหรืออ่านกราฟอาจใช้ถึง 1–2 นาที)</div>}
          <div ref={endRef} />
        </div>
        <div className="aichat-foot" data-ozl-skip="1">
        {img && (
          <div className="aichat-attach">
            <img src={img} alt="ภาพที่จะแนบ" />
            <span className="faint">แนบกราฟแล้ว · ถ้าไม่พิมพ์อะไร จะถามว่า "{CHART_Q}"</span>
            <button className="btn btn-sm btn-ghost" onClick={() => setImg(null)} title="เอาภาพออก" aria-label="เอาภาพออก"><Icon name="close" size={14} /></button>
          </div>
        )}
        {imgErr && <div className="ai-err" style={{ marginBottom: 8 }}>{imgErr}</div>}
        {saveErr && <div className="faint" style={{ fontSize: 12, marginBottom: 6 }}>⚠️ {saveErr}</div>}
        <div className="aichat-bar">
          <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
            onChange={e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) pickImage(f); }} />
          <button className="btn aichat-imgbtn" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()} title="แนบภาพกราฟ" aria-label="แนบภาพกราฟ"><Icon name="image" size={18} /></button>
          <textarea className="input" rows="1" value={input} placeholder={img ? 'พิมพ์เพิ่ม หรือกดส่งเลย' : 'พิมพ์คำถาม…'}
            onChange={e => setInput(e.target.value)} onKeyDown={onKey} onPaste={onPaste} disabled={busy} />
          <button className="btn btn-primary" disabled={busy || (!input.trim() && !img)} onClick={() => send(input)}>ส่ง</button>
          {!!msgs.length && <button className="btn" disabled={busy} onClick={newChat} title="เริ่มแชทใหม่ (แชทนี้ยังเก็บไว้ในแชทก่อนหน้า)">ใหม่</button>}
        </div>
        <div className="faint aichat-note">ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน · AI อาจผิดพลาดได้ ตรวจสอบจากแหล่งข้อมูลก่อนตัดสินใจ</div>
        </div>
      </div>
    );
  }
  window.AIChatPage = AIChatPage;

  // ---- การ์ด "เตรียมเทรดคืนนี้" (Dashboard) --------------------------------------
  // ฉบับใหม่มาทุก 19:00 น. ไทย จ.–ศ. (pg_cron → fillbook-ai kind:'premarket' → ตาราง fillbook_briefs)
  // ตารางยังไม่ได้สร้าง / ไม่ได้ล็อกอิน = ไม่แสดงการ์ด · ไม่เก็บลง localStorage
  const thDate = d => { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' }); } catch (e) { return d; } };
  const thTime = iso => { try { return new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }); } catch (e) { return ''; } };
  async function loadBriefs() {
    if (!window.sbClient) return { rows: null };
    const { data, error } = await window.sbClient.from('fillbook_briefs').select('brief_date,title,content_md,sources,cost_usd,created_at')
      .eq('app', 'fillbook').eq('kind', 'premarket').order('brief_date', { ascending: false }).limit(10);
    return error ? { rows: null, error } : { rows: data || [] };
  }

  function BriefCard() {
    const [rows, setRows] = useState(undefined);   // undefined = กำลังโหลด · null = ใช้ไม่ได้ (ซ่อน)
    const [idx, setIdx] = useState(0);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const reload = () => loadBriefs().then(r => setRows(r.rows), () => setRows(null));
    useEffect(() => { reload(); }, []);
    if (!window.OZLAuth || rows === null || rows === undefined) return null;

    const b = rows[idx];
    const isNew = b && (Date.now() - new Date(b.created_at).getTime()) < 14 * 3600e3;
    const generate = async () => {
      setBusy(true); setMsg('กำลังให้ AI สรุป… ประมาณ 1–3 นาที ปิดหน้านี้ได้ เสร็จแล้วจะขึ้นเอง');
      const started = Date.now();
      try {
        const { error } = await window.sbClient.functions.invoke('fillbook-ai', { body: { app: 'fillbook', kind: 'premarket' } });
        if (error) {
          let m = UNAVAILABLE;
          try { const res = error.context; if (res && SHOW_AS_IS.includes(res.status)) { const j = await res.json(); if (j && j.error) m = j.error; } } catch (e) {}
          throw new Error(m);
        }
        // รอผลในตาราง (เช็คทุก 10 วิ สูงสุด 5 นาที)
        for (let i = 0; i < 30; i++) {
          await new Promise(r => setTimeout(r, 10000));
          const r = await loadBriefs();
          if (r.rows && r.rows[0] && new Date(r.rows[0].created_at).getTime() >= started - 5000) {
            setRows(r.rows); setIdx(0); setOpen(true); setMsg(''); setBusy(false); return;
          }
        }
        throw new Error(UNAVAILABLE);
      } catch (e) { setMsg((e && e.message) || UNAVAILABLE); }
      setBusy(false);
    };

    return (
      <div className="card card-pad brief-card" data-ozl-skip="1">
        <div className="brief-head">
          <span className="ai-badge">AI</span>
          <div className="brief-tw">
            <div className="brief-title">เตรียมเทรดคืนนี้ {isNew && <span className="brief-new">ใหม่</span>}</div>
            <div className="faint" style={{ fontSize: 12 }}>
              {b ? thDate(b.brief_date) + ' · ' + thTime(b.created_at) + ' น.' : 'สรุปก่อนตลาดอเมริกาเปิด · ทุก 19:00 น. จ.–ศ.'}
            </div>
          </div>
          {rows.length > 1 && (
            <select className="select brief-sel" value={idx} onChange={e => { setIdx(+e.target.value); setOpen(true); }}>
              {rows.map((r, i) => <option key={r.brief_date} value={i}>{thDate(r.brief_date)}</option>)}
            </select>
          )}
          {b && <button className="btn btn-sm" onClick={() => setOpen(o => !o)}>{open ? 'ย่อ' : 'อ่าน'}</button>}
          {b && <button className="btn btn-ghost btn-sm" onClick={() => { location.hash = 'digest/evening'; }} title="สรุปเย็นทั้งหมดในหน้า Market Digest">ทั้งหมด</button>}
        </div>
        {!b && !busy && <div className="faint" style={{ fontSize: 13, marginTop: 10 }}>ยังไม่มีสรุป — ฉบับแรกจะมาเวลา 19:00 น. ของวันที่ตลาดเปิด หรือกดสร้างตอนนี้</div>}
        {b && open && (
          <>
            <div className="md ai-md" dangerouslySetInnerHTML={{ __html: window.FBDigest ? window.FBDigest.md(b.content_md) : '' }} />
            {!!(b.sources && b.sources.length) && (
              <div className="aichat-src">
                <div className="faint" style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>แหล่งข้อมูล</div>
                {b.sources.map(s => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.title}<span className="faint"> · {domainOf(s.url)}</span></a>)}
              </div>
            )}
            <div className="faint" style={{ fontSize: 11, marginTop: 8 }}>{b.cost_usd != null ? 'ค่าใช้จ่าย ~$' + Number(b.cost_usd).toFixed(3) + ' · ' : ''}ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน · AI อาจผิดพลาดได้</div>
          </>
        )}
        {msg && <div className={busy ? 'faint' : 'ai-err'} style={{ fontSize: 12.5, marginTop: 10 }}>{msg}</div>}
        {(!b || open) && (
          <button className="btn btn-sm" style={{ marginTop: 10 }} disabled={busy} onClick={generate}>
            {busy ? 'กำลังสร้าง…' : b ? 'สร้างฉบับใหม่ตอนนี้' : 'สร้างตอนนี้'}
          </button>
        )}
      </div>
    );
  }
  window.BriefCard = BriefCard;
})();
