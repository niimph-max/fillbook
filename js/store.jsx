/* ============================================================
   store.jsx — localStorage persistence (sellable build).
   ------------------------------------------------------------
   Single portfolio, local-only. Cloud sync is stubbed out
   (see the sb stub below) — wire a real per-user backend
   for production.
   ============================================================ */
(function () {
  // ---- plan / feature flag ----
  // Pro status is read per-user from profiles.is_pro (set manually in Supabase) and
  // controls the feature gates / badge / trade-limit — unchanged. Cloud sync, however,
  // is FREE for every signed-in account (see Store.enableCloud) and is NOT gated on Pro.
  window.IS_PRO = false;          // gated: flipped to true per-user from profiles.is_pro (set manually in Supabase)
  window.FREE_TRADE_LIMIT = 20;   // free-tier cap (enforced while IS_PRO is false)

  // Backend is LIVE when Supabase is configured (js/supabase-config.js) and a
  // user is signed in — see Store.enableCloud below. Until then we run on a
  // harmless no-op stub so every sync call is safe and data lives in
  // localStorage only (local mode).
  const _res = (data) => Promise.resolve({ data: data || [], error: null });
  const _q = {
    select() { return this; }, order() { return _res([]); },
    upsert() { return _res(null); }, insert() { return _res(null); }, delete() { return this; }, eq() { return _res(null); },
  };
  const stubSb = { from() { return _q; } };
  let sb = stubSb;          // swapped to the real client by Store.enableCloud()
  let cloudOn = false;

  // Real Supabase wrapper: mirrors the stub's chaining shape but talks to the
  // live client. Per-user rows are isolated by RLS; the composite primary key
  // (user_id + id/date) needs an explicit onConflict target for upserts.
  function cloudSb(client) {
    return {
      from(table) {
        const onConflict = table === 'daily_nlv' ? 'user_id,date' : 'user_id,id';
        const qb = client.from(table);
        return {
          select(cols) { return qb.select(cols); },
          upsert(rows) { return qb.upsert(rows, { onConflict }); },
          update(vals) { return qb.update(vals); },
          insert(rows) { return qb.insert(rows); },
          delete() { return qb.delete(); },
        };
      },
    };
  }

  const LOCAL_KEY = 'ozl_app_v1';   // sellable build — isolated key, never collides with personal app
  const OWNER_KEY = 'ozl_owner_uid'; // which signed-in user this browser's local cache belongs to (per-account isolation)
  const OLD_KEY   = '__ozl_none__';  // no legacy migration in sellable build

  const DEFAULT_PORTFOLIOS = [
    { id: 'p1', name: 'My Portfolio' },
  ];

  // ---- sync status ----
  let syncStatus = 'idle'; // idle | syncing | synced | error | offline
  const syncSubs = new Set();
  function setSyncStatus(s) { syncStatus = s; syncSubs.forEach(fn => fn(s)); }
  window.useSyncStatus = function () {
    const [s, setS] = React.useState(syncStatus);
    React.useEffect(() => { syncSubs.add(setS); return () => syncSubs.delete(setS); }, []);
    return s;
  };

  // ---- defaults ----
  function defaultStocks() {
    return [];
  }
  function emptySlice()  { return { trades: [], daily: [], leaps: [], stocks: [], positions: [], portfolio: { totalDeposit: 0, cash: 0 } }; }

  // ---- positions (lot ledger) migration ------------------------------------
  // Build the new stock lot-ledger from legacy snapshot `stocks` + legacy
  // stock `trades` (assetType==='stock'). Non-destructive: legacy arrays kept.
  function migratePositions(sl) {
    if (sl.posMigrated) return sl;
    const byTicker = {};
    let pid = (Date.now() % 1e7) * 10;
    const ensurePos = (ticker, name, currentPrice) => {
      const k = (ticker || '?').toUpperCase();
      if (!byTicker[k]) byTicker[k] = { id: ++pid, ticker: k, name: name || '', currentPrice: currentPrice != null ? currentPrice : null, lots: [] };
      else { if (name && !byTicker[k].name) byTicker[k].name = name; if (currentPrice != null) byTicker[k].currentPrice = currentPrice; }
      return byTicker[k];
    };
    (sl.stocks || []).forEach(s => {
      const shares = s.shares || 0; if (!shares) return;
      const basis = s.costBasis != null ? s.costBasis : (s.costPrice || 0) * shares;
      const price = shares ? basis / shares : (s.costPrice || 0);
      const p = ensurePos(s.ticker, s.note, s.currentPrice);
      p.lots.push({ id: ++pid, date: s.date || '2024-01-01', type: 'buy', shares, price: +price.toFixed(4), fee: 0, tag: 'เก็บของ', conf: 3, note: 'ย้ายจากหุ้นที่ถือเดิม' });
    });
    (sl.trades || []).filter(t => (t.assetType || 'option') === 'stock').forEach(t => {
      const shares = Math.abs(t.contracts || 0); if (!shares) return;
      const p = ensurePos(t.ticker, null, t.currentPrice);
      const feeOpen = Math.abs(t.feeOpen != null ? t.feeOpen : (t.fee || 0) / (t.closeDate ? 2 : 1));
      p.lots.push({ id: ++pid, date: t.date, type: 'buy', shares, price: t.entryPrice || 0, fee: +feeOpen.toFixed(2), tag: 'ซื้อเพิ่ม', conf: 3, note: t.openNote || 'ย้ายจากตารางเทรด' });
      if ((t.status === 'Closed' || t.status === 'Rolled') && t.exitPrice != null) {
        const feeClose = Math.abs(t.feeClose != null ? t.feeClose : (t.fee || 0) / 2);
        p.lots.push({ id: ++pid, date: t.closeDate || t.date, type: 'sell', shares, price: t.exitPrice, fee: +feeClose.toFixed(2), tag: t.result === 'Loss' ? 'ตัดขาดทุน' : 'ทำกำไร', conf: 3, note: t.closeNote || 'ย้ายจากตารางเทรด' });
      }
    });
    Object.values(byTicker).forEach(p => p.lots.sort((a, b) => (a.date || '').localeCompare(b.date || '')));
    sl.positions = Object.values(byTicker);
    sl.posMigrated = true;
    return sl;
  }
  function seedSlice() {
    const s = window.SEED || { trades: [], daily: [], leaps: [] };
    return {
      trades: s.trades.map(t => ({ ...t })),
      daily:  s.daily.map(d => ({ ...d })),
      leaps:  s.leaps.map(l => ({ ...l })),
      stocks: (s.stocks && s.stocks.length ? s.stocks : defaultStocks()),
      portfolio: s.portfolio || { totalDeposit: 0, cash: 0 },
    };
  }
  function ensureSlice(sl) {
    sl = sl || emptySlice();
    if (!sl.trades) sl.trades = [];
    if (!sl.daily)  sl.daily  = [];
    if (!sl.leaps)  sl.leaps  = [];
    if (!sl.stocks) sl.stocks = [];
    if (!sl.positions) sl.positions = [];
    if (!sl.portfolio) sl.portfolio = { totalDeposit: 0, cash: 0 };
    migratePositions(sl);
    return sl;
  }

  // ---- load root (with migration from otl_v1) ----
  function loadRoot() {
    try { const r = localStorage.getItem(LOCAL_KEY); if (r) { const root = JSON.parse(r); return normalizeRoot(root); } } catch {}
    // migrate single-portfolio data → p1
    let p1 = null;
    try { const old = localStorage.getItem(OLD_KEY); p1 = old ? JSON.parse(old) : null; } catch {}
    if (!p1) p1 = seedSlice();
    p1 = ensureSlice(p1);
    if (!p1.stocks.length) p1.stocks = defaultStocks();
    if (!p1.portfolio || (!p1.portfolio.totalDeposit && !p1.portfolio.cash)) p1.portfolio = p1.portfolio && p1.portfolio.totalDeposit ? p1.portfolio : { totalDeposit: 0, cash: 0 };
    return { current: 'p1', portfolios: DEFAULT_PORTFOLIOS.slice(), data: { p1 }, watchlist: [], settings: {} };
  }
  function normalizeRoot(root) {
    if (!root || !root.data) return loadRoot();
    root.portfolios = (root.portfolios && root.portfolios.length) ? root.portfolios : DEFAULT_PORTFOLIOS.slice();
    for (const p of root.portfolios) root.data[p.id] = ensureSlice(root.data[p.id]);
    if (!root.current || !root.data[root.current]) root.current = root.portfolios[0].id;
    if (!Array.isArray(root.watchlist)) root.watchlist = [];
    if (!root.settings || typeof root.settings !== 'object') root.settings = {};
    return root;
  }

  // ---- state ----
  let root  = loadRoot();
  let state = root.data[root.current];           // exposed: current portfolio's slice
  function curSlice() { return root.data[root.current]; }
  function setSlice(patch) {
    root = { ...root, data: { ...root.data, [root.current]: { ...root.data[root.current], ...patch } } };
    state = root.data[root.current];
  }
  function persist() { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(root)); } catch {} }
  persist();

  function computeNextId() {
    let max = 0;
    for (const pid in root.data) {
      const d = root.data[pid];
      (d.trades || []).forEach(t => { if (t.id > max) max = t.id; });
      (d.leaps  || []).forEach(l => { if (l.id > max) max = l.id; });
      (d.stocks || []).forEach(s => { if (s.id > max) max = s.id; });
      (d.positions || []).forEach(p => { if (p.id > max) max = p.id; (p.lots || []).forEach(l => { if (l.id > max) max = l.id; }); });
    }
    (root.watchlist || []).forEach(w => { if (w.id > max) max = w.id; });
    return max + 1;
  }
  let _id = computeNextId();
  const nextId = () => _id++;

  // ---- per-account isolation -------------------------------------------------
  // localStorage is shared by every account that signs in on the same browser.
  // To guarantee one account's data can never bleed into another's, we wipe the
  // local cache back to empty whenever we detect an account switch or a logout.
  function freshRoot() {
    return { current: 'p1', portfolios: DEFAULT_PORTFOLIOS.slice(), data: { p1: ensureSlice(emptySlice()) }, watchlist: [], settings: {} };
  }
  function resetLocalCache() {
    clearWatchBase(); watchDirty = false; clearTimeout(watchTimer);
    metaBase = {}; metaDirty.clear(); clearTimeout(metaTimer); try { localStorage.removeItem(META_BASE_KEY); } catch (e) {}
    pendingNew.clear(); failedWrites.clear(); lastSyncAt = 0; try { localStorage.removeItem(NEW_KEY); } catch (e) {}
    root = freshRoot();
    state = root.data[root.current];
    _id = computeNextId();
    notify();   // persists empty root + re-renders
  }

  const subs = new Set();
  function notify() { persist(); subs.forEach(fn => fn()); }

  // ---- Supabase helpers ----
  async function sbUpsert(table, rows) {
    if (!rows.length) return;
    const chunk = 100;
    for (let i = 0; i < rows.length; i += chunk) {
      const { error } = await sb.from(table).upsert(rows.slice(i, i + chunk));
      if (error) throw error;
    }
  }
  async function sbLoad(table, orderCol) {
    const { data, error } = await sb.from(table).select('data').order(orderCol);
    if (error) throw error;
    return data.map(r => r.data);
  }
  const nowISO = () => new Date().toISOString();
  // daily_nlv PK is `date`; keep p1 bare (backward compat), prefix others.
  function dailyKey(pid, date) { return pid === 'p1' ? date : pid + '__' + date; }
  function metaKey(pid) { return '__meta__' + pid; }
  const WATCH_KEY = '__watchlist__';   // global watchlist rides in daily_nlv (shared across portfolios)

  // ---- deletion tombstones -------------------------------------------------
  // A delete on one device was being resurrected by another device whose local
  // cache still held the row (cloudMerge re-uploads "local-only" rows). We record
  // deleted keys in settings.deleted (rides in the synced watchlist row) so the
  // deletion sticks on every device and the row is never re-added.
  function tombRoot() { root.settings = root.settings || {}; root.settings.deleted = root.settings.deleted || {}; return root.settings.deleted; }
  function addTomb(kind, key) { const m = tombRoot(); (m[kind] = m[kind] || {})[String(key)] = Date.now(); }
  function clearTomb(kind, key) { const m = (root.settings && root.settings.deleted) || {}; if (m[kind]) delete m[kind][String(key)]; }
  function isTomb(delMap, kind, key) { return !!(delMap && delMap[kind] && delMap[kind][String(key)]); }
  function unionDeleted(a, b) {
    const out = {};
    ['daily', 'trades', 'leaps'].forEach(k => { out[k] = { ...((a && a[k]) || {}), ...((b && b[k]) || {}) }; });
    return out;
  }

  // ---- การเขียนขึ้น cloud (ติดตามว่ามีค้าง/ล้มเหลวไหม — ใช้ตัดสินว่าดึงข้อมูลใหม่ได้หรือยัง) ----
  let pendingWrites = 0;            // กำลังส่งอยู่กี่รายการ
  let mutSeq = 0;                   // นับทุกครั้งที่เครื่องนี้แก้ข้อมูล (initSync ใช้เช็คว่ามีการแก้ระหว่างดึงไหม)
  const failedWrites = new Map();   // key → { seq, run } รายการที่ส่งไม่สำเร็จ รอลองใหม่
  const writeSeq = new Map();
  function track(key, run) {
    mutSeq++;
    const seq = (writeSeq.get(key) || 0) + 1; writeSeq.set(key, seq);
    pendingWrites++; setSyncStatus('syncing');
    return Promise.resolve().then(run).then(r => { if (r && r.error) throw r.error; if (writeSeq.get(key) === seq) failedWrites.delete(key); return true; })
      .catch(e => { console.error('Supabase write error:', e); if (writeSeq.get(key) === seq) failedWrites.set(key, { run }); return false; })
      .then(ok => { pendingWrites--; setSyncStatus(failedWrites.size ? 'error' : (pendingWrites ? 'syncing' : 'synced')); return ok; });
  }
  async function retryFailed() {
    const list = [...failedWrites.entries()];
    await Promise.all(list.map(([key, f]) => track(key, f.run)));
  }
  const rowKey = (table, row) => table + ':' + (row.id != null ? row.id : row.date);
  function sbSave(table, row) {
    // ไม้/leap ใหม่ที่ยังไม่ยืนยันว่าขึ้น cloud → ห้าม upsert ด้วย id นี้ (อาจชนกับของเครื่องอื่น) ให้ตัว insert ส่งข้อมูลล่าสุดเอง
    if ((table === 'trades' || table === 'leaps') && pendingNew.has(table + ':' + row.id)) { mutSeq++; pushNew(table, row.id); return; }
    track(rowKey(table, row), () => sb.from(table).upsert(row));
  }
  function sbDel(table, col, val) {
    track(table + ':' + val, () => sb.from(table).delete().eq(col, val));
  }

  // ---- ไม้/leap ใหม่: insert (ไม่ใช่ upsert) — id = max+1 ของเครื่องนี้ ถ้าเครื่องอื่นใช้ id นี้ไปแล้ว → ย้ายไป id ใหม่ ไม่ทับของเขา ----
  const NEW_KEY = 'ozl_pending_new';   // รายการที่ยังไม่ยืนยัน (เก็บข้ามการปิดแอป → initSync เช็ค id ชนให้)
  const pendingNew = new Map();        // 'trades:101' → { table, id, pid, busy, again, cancelled }
  try { (JSON.parse(localStorage.getItem(NEW_KEY) || '[]')).forEach(x => pendingNew.set(x.table + ':' + x.id, { table: x.table, id: x.id, pid: x.pid })); } catch (e) {}
  function saveNew() { try { localStorage.setItem(NEW_KEY, JSON.stringify([...pendingNew.values()].map(x => ({ table: x.table, id: x.id, pid: x.pid })))); } catch (e) {} }
  const findLocal = (table, pid, id) => ((root.data[pid] || {})[table] || []).find(r => r.id === id);
  function reIdLocal(table, pid, oldId, newId) {
    const d = root.data[pid]; if (!d) return;
    root = { ...root, data: { ...root.data, [pid]: { ...d, [table]: d[table].map(r => r.id === oldId ? { ...r, id: newId } : r) } } };
    state = curSlice();
  }
  function sbInsertNew(table, id, pid) {
    if (!cloudOn) { const r = findLocal(table, pid, id); if (r) sbSave(table, { id, data: { ...r, portfolioId: pid }, updated_at: nowISO() }); return; }
    pendingNew.set(table + ':' + id, { table, id, pid }); saveNew();
    pushNew(table, id);
  }
  function pushNew(table, id) {
    const ent = pendingNew.get(table + ':' + id); if (!ent) return;
    if (ent.busy) { ent.again = true; return; }
    ent.busy = true;
    track('new:' + table + ':' + ent.id, async () => {
      try {
        for (let attempt = 0; attempt < 40; attempt++) {
          const local = findLocal(table, ent.pid, ent.id);
          if (!local || ent.cancelled) { pendingNew.delete(table + ':' + ent.id); saveNew(); return {}; }
          const data = { ...local, portfolioId: ent.pid };
          const { error } = await sb.from(table).insert({ id: ent.id, data, updated_at: nowISO() });
          let mine = !error;
          if (error) {
            if (error.code !== '23505') return { error };
            // id นี้มีบน cloud แล้ว: ของเราเอง (ส่งสำเร็จแต่ไม่ได้รับคำตอบ) หรือของเครื่องอื่น?
            const { data: ex, error: e2 } = await sb.from(table).select('data').eq('id', ent.id).maybeSingle();
            if (e2) return { error: e2 };
            mine = !!ex && deepEq(stripPid(ex.data), stripPid(clone(data)));
          }
          if (mine) {
            const key = table + ':' + ent.id;
            pendingNew.delete(key); saveNew();
            const now = findLocal(table, ent.pid, ent.id);
            if (ent.cancelled || !now) { sbDel(table, 'id', ent.id); }                       // ถูกลบระหว่างส่ง
            else if (!deepEq(now, local)) { sbSave(table, { id: ent.id, data: { ...now, portfolioId: ent.pid }, updated_at: nowISO() }); }   // ถูกแก้ระหว่างส่ง
            return {};
          }
          // ชนกับของเครื่องอื่น → ย้ายของเราไป id ถัดไป แล้วลองใหม่
          const oldKey = table + ':' + ent.id, newId = nextId();
          reIdLocal(table, ent.pid, ent.id, newId);
          pendingNew.delete(oldKey); ent.id = newId; pendingNew.set(table + ':' + newId, ent); saveNew();
          notify();
        }
        return { error: new Error('หา id ว่างไม่ได้') };
      } finally { ent.busy = false; }
    }).then(() => { if (ent.again && pendingNew.has(table + ':' + ent.id)) { ent.again = false; pushNew(table, ent.id); } });
  }
  // ลบไม้ที่ยังไม่ยืนยัน: ห้ามลบ/ใส่ tombstone ด้วย id นี้บน cloud (อาจเป็นของเครื่องอื่น) → คืน true = จัดการแล้ว
  function cancelNew(table, id) {
    const ent = pendingNew.get(table + ':' + id); if (!ent) return false;
    ent.cancelled = true; mutSeq++;
    if (!ent.busy) { pendingNew.delete(table + ':' + id); saveNew(); failedWrites.delete('new:' + table + ':' + id); }
    return true;
  }
  // portfolio meta + stocks ride in the daily_nlv table as a reserved __meta__<pid> row so they sync across devices
  // ก้อนข้อมูลพอร์ต (__meta__<pid>: ชื่อ + เงินสด/เงินตั้งต้น + หุ้นที่ถือ) — รวมก่อนเขียนแบบเดียวกับ __watchlist__
  const META_BASE_KEY = 'ozl_meta_base';
  let metaBase = {};                       // pid → ก้อนล่าสุดที่เห็นบน cloud
  try { metaBase = JSON.parse(localStorage.getItem(META_BASE_KEY) || '{}') || {}; } catch (e) { metaBase = {}; }
  function setMetaBase(pid, m) { metaBase[pid] = clone(m); try { localStorage.setItem(META_BASE_KEY, JSON.stringify(metaBase)); } catch (e) {} }
  function localMeta(pid) {
    const d = root.data[pid] || {};
    return { name: (root.portfolios.find(p => p.id === pid) || {}).name, portfolio: d.portfolio, stocks: d.stocks, positions: d.positions };
  }
  // b = base, m = เครื่องนี้, t = cloud · ช่องไหน cloud ไม่มี (แถวเก่า) → ใช้ของเครื่องนี้
  function mergeMeta(b, m, t) {
    b = b || {};
    return {
      name: t.name === undefined ? m.name : merge3(b.name, m.name, t.name),
      portfolio: t.portfolio === undefined ? m.portfolio : merge3(b.portfolio, m.portfolio, t.portfolio),
      stocks: !Array.isArray(t.stocks) ? m.stocks : mergeItems(b.stocks, m.stocks, t.stocks),
      positions: !Array.isArray(t.positions) ? m.positions : mergeItems(b.positions, m.positions, t.positions),
    };
  }
  function applyMeta(pid, mm) {
    const d = root.data[pid]; if (!d) return;
    const cur = localMeta(pid);
    if (deepEq(cur, mm)) return;
    root = { ...root,
      portfolios: root.portfolios.map(p => (p.id === pid && mm.name) ? { ...p, name: mm.name } : p),
      data: { ...root.data, [pid]: { ...d, portfolio: mm.portfolio || d.portfolio, stocks: mm.stocks || d.stocks, positions: mm.positions || d.positions } } };
    state = curSlice();
    notify();
  }
  const metaDirty = new Set(); let metaBusy = false, metaTimer = null;
  function sbSaveMeta(pid) {
    if (!root.data[pid]) return;
    metaDirty.add(pid); mutSeq++;
    if (!cloudOn) return;
    clearTimeout(metaTimer);
    metaTimer = setTimeout(flushMeta, 300);
  }
  async function flushMeta() {
    if (!cloudOn || !metaDirty.size) return;
    if (metaBusy) { clearTimeout(metaTimer); metaTimer = setTimeout(flushMeta, 300); return; }
    metaBusy = true; setSyncStatus('syncing');
    let failed = false;
    for (const pid of [...metaDirty]) {
      metaDirty.delete(pid);
      try {
        if (!root.data[pid]) continue;
        const key = metaKey(pid);
        const pack = mm => ({ data: { __meta: true, portfolioId: pid, name: mm.name, portfolio: mm.portfolio, stocks: mm.stocks, positions: mm.positions }, updated_at: nowISO() });
        let done = false;
        for (let attempt = 0; attempt < 4 && !done; attempt++) {
          const { data: row, error } = await sb.from('daily_nlv').select('data,updated_at').eq('date', key).maybeSingle();
          if (error) throw error;
          const their = row && row.data && row.data.__meta ? row.data : null;
          // ---- ห้ามมี await ในช่วงนี้ ----
          let mm = localMeta(pid);
          if (their && metaBase[pid]) { mm = mergeMeta(metaBase[pid], mm, their); applyMeta(pid, mm); }
          if (their) setMetaBase(pid, their);
          const out = clone(mm);
          if (row) {
            let q = sb.from('daily_nlv').update(pack(out)).eq('date', key);
            q = row.updated_at == null ? q.is('updated_at', null) : q.eq('updated_at', row.updated_at);
            const { data: hit, error: e2 } = await q.select('date');
            if (e2) throw e2;
            if (!hit || !hit.length) continue;
          } else {
            const { error: e2 } = await sb.from('daily_nlv').upsert({ date: key, ...pack(out) });
            if (e2) throw e2;
          }
          setMetaBase(pid, out);
          done = true;
        }
        if (!done) {
          const out = clone(localMeta(pid));
          const { error: e3 } = await sb.from('daily_nlv').upsert({ date: key, ...pack(out) });
          if (e3) throw e3;
          setMetaBase(pid, out);
        }
      } catch (e) {
        console.error('Supabase portfolio write error:', e);
        metaDirty.add(pid); failed = true;
      }
    }
    metaBusy = false;
    setSyncStatus(failed || failedWrites.size ? 'error' : (pendingWrites ? 'syncing' : 'synced'));
    if (metaDirty.size && cloudOn && navigator.onLine !== false) { clearTimeout(metaTimer); metaTimer = setTimeout(flushMeta, failed ? 15000 : 300); }
  }
  try { window.addEventListener('online', () => { if (metaDirty.size) flushMeta(); }); } catch (e) {}
  // global watchlist (shared, not per-portfolio)
  // ---- merge-before-write ของแถว __watchlist__ (Watchlist + settings ทั้งก้อน) ----
  // เดิม: ส่งทั้งก้อนทับ → เครื่องที่เปิดค้าง (ข้อมูลเก่า) ทับของที่อีกเครื่องเพิ่งแก้
  // ใหม่: จำ "base" = ก้อนล่าสุดที่เห็นบน cloud · ก่อนเขียนดึงก้อนปัจจุบัน (theirs) มารวม 3 ทาง
  //   ส่วนที่เครื่องนี้ไม่ได้แก้ (mine == base) → ใช้ของ cloud · ส่วนที่แก้ → ใช้ของเครื่องนี้
  //   object ซ้อน (valuations, tickerNotes, checklist, deleted …) รวมทีละ key · array = ชิ้นเดียว
  const BASE_KEY = 'ozl_watch_base';       // base ล่าสุด (ไว้รวมของที่แก้ตอนออฟไลน์หลังเปิดแอปใหม่)
  const BACKUP_KEY = 'ozl_watch_backups';  // สำเนาก้อน cloud ก่อนเขียนทับ 5 ชุดล่าสุด (ห่างกัน ≥10 นาที)
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  function deepEq(a, b) {
    if (a === b) return true;
    if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!deepEq(a[i], b[i])) return false; return true; }
    const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
    if (ka.length !== kb.length) return false;
    for (const k of ka) if (!deepEq(a[k], b[k])) return false;
    return true;
  }
  function merge3(b, m, t) {
    if (deepEq(m, b)) return t;          // เครื่องนี้ไม่ได้แก้ → ของ cloud (รวมกรณี cloud ลบ)
    if (deepEq(t, b)) return m;          // cloud ไม่เปลี่ยน → ของเครื่องนี้
    if (isObj(m) && isObj(t)) {
      const bb = isObj(b) ? b : {}, out = {};
      new Set([...Object.keys(t), ...Object.keys(m)]).forEach(k => { const v = merge3(bb[k], m[k], t[k]); if (v !== undefined) out[k] = v; });
      return out;
    }
    return m;                            // แก้ชิ้นเดียวกันทั้งคู่ → เครื่องที่บันทึกทีหลังชนะ
  }
  const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const byId = arr => { const o = {}; (arr || []).forEach(w => { if (w && w.id != null) o['i' + w.id] = w; }); return o; };
  // รวม Watchlist ทีละรายการ (ตาม id) · สองเครื่องเพิ่มรายการใหม่ได้ id ชนกัน → ของเครื่องนี้ย้ายไป id ใหม่
  function mergeItems(bArr, mArr, tArr) {
    const b = byId(bArr), t = byId(tArr);
    let max = _id - 1; (tArr || []).concat(mArr || []).forEach(w => { if (w && w.id > max) max = w.id; });
    const mFixed = (mArr || []).map(w => (w && !b['i' + w.id] && t['i' + w.id] && !deepEq(w, t['i' + w.id])) ? { ...w, id: ++max } : w);
    if (max >= _id) _id = max + 1;
    const merged = merge3(b, byId(mFixed), t) || {};
    const seen = new Set(), out = [];
    (tArr || []).concat(mFixed).forEach(w => { const k = w && 'i' + w.id; if (k && merged[k] && !seen.has(k)) { seen.add(k); out.push(merged[k]); } });
    return out;
  }
  let watchBase = null;                    // { items, settings } — null = ยังไม่รู้ (ใช้พฤติกรรมเดิม)
  try { const r = localStorage.getItem(BASE_KEY); if (r) watchBase = JSON.parse(r); } catch (e) {}
  function setWatchBase(items, settings) {
    watchBase = { items: clone(items || []), settings: clone(settings || {}) };
    try { localStorage.setItem(BASE_KEY, JSON.stringify(watchBase)); } catch (e) {}
  }
  function clearWatchBase() { watchBase = null; try { localStorage.removeItem(BASE_KEY); localStorage.removeItem(BACKUP_KEY); } catch (e) {} }
  function backupWatch(data) {
    try {
      const list = JSON.parse(localStorage.getItem(BACKUP_KEY) || '[]');
      if (list.length && Date.now() - list[0].at < 6e5) return;
      list.unshift({ at: Date.now(), data });
      localStorage.setItem(BACKUP_KEY, JSON.stringify(list.slice(0, 5)));
    } catch (e) { try { localStorage.removeItem(BACKUP_KEY); } catch (e2) {} }
  }
  let watchTimer = null, watchBusy = false, watchDirty = false;
  function sbSaveWatchlist() {
    watchDirty = true; mutSeq++;
    if (!cloudOn) return;
    clearTimeout(watchTimer);
    watchTimer = setTimeout(flushWatch, 300);
  }
  async function flushWatch() {
    if (!cloudOn || !watchDirty) return;
    if (watchBusy) { clearTimeout(watchTimer); watchTimer = setTimeout(flushWatch, 300); return; }
    watchBusy = true; watchDirty = false;
    setSyncStatus('syncing');
    try {
      // เขียนแบบมีเงื่อนไข (updated_at ต้องยังเท่ากับตอนที่อ่าน) — ถ้าอีกเครื่องเขียนแทรก → อ่านใหม่ รวมใหม่ (สูงสุด 4 รอบ)
      let done = false;
      for (let attempt = 0; attempt < 4 && !done; attempt++) {
        const { data: row, error } = await sb.from('daily_nlv').select('data,updated_at').eq('date', WATCH_KEY).maybeSingle();
        if (error) throw error;
        const their = row && row.data && row.data.__watchlist ? row.data : null;
        // ---- ช่วงนี้ห้ามมี await: รวมแล้วอัปเดต root ทันที กันของที่ผู้ใช้เพิ่งพิมพ์หาย ----
        let items = root.watchlist || [], settings = root.settings || {};
        if (their && watchBase) {
          const tItems = Array.isArray(their.items) ? their.items : [], tSet = their.settings || {};
          items = mergeItems(watchBase.items, items, tItems);
          settings = merge3(watchBase.settings, settings, tSet) || {};
          if (!deepEq(items, root.watchlist) || !deepEq(settings, root.settings)) { root = { ...root, watchlist: items, settings }; notify(); }
          setWatchBase(tItems, tSet);
          if (!deepEq({ items: tItems, settings: tSet }, { items, settings })) backupWatch(their);
        }
        const out = { items: clone(items), settings: clone(settings) };
        const rec = { data: { __watchlist: true, items: out.items, settings: out.settings }, updated_at: nowISO() };
        if (row) {
          let q = sb.from('daily_nlv').update(rec).eq('date', WATCH_KEY);
          q = row.updated_at == null ? q.is('updated_at', null) : q.eq('updated_at', row.updated_at);
          const { data: hit, error: e2 } = await q.select('date');
          if (e2) throw e2;
          if (!hit || !hit.length) continue;          // มีคนเขียนแทรก → วนอ่านใหม่
        } else {
          const { error: e2 } = await sb.from('daily_nlv').upsert({ date: WATCH_KEY, ...rec });
          if (e2) throw e2;
        }
        setWatchBase(out.items, out.settings);
        done = true;
      }
      if (!done) {
        // เขียนแบบมีเงื่อนไขไม่ผ่าน 4 รอบ (ไม่ควรเกิด) → เขียนตรงเหมือนเดิม ดีกว่าไม่บันทึกเลย (ข้อมูลรวมกับ cloud ล่าสุดแล้ว)
        const { error: e3 } = await sb.from('daily_nlv').upsert({ date: WATCH_KEY, data: { __watchlist: true, items: clone(root.watchlist || []), settings: clone(root.settings || {}) }, updated_at: nowISO() });
        if (e3) throw e3;
        setWatchBase(root.watchlist, root.settings);
      }
      setSyncStatus('synced');
    } catch (e) {
      console.error('Supabase settings write error:', e);
      watchDirty = true;                   // ยังไม่ขึ้น cloud → ลองใหม่ตอนบันทึกครั้งถัดไป / เน็ตกลับมา
      setSyncStatus('error');
    } finally {
      watchBusy = false;
      if (watchDirty && cloudOn && navigator.onLine !== false) { clearTimeout(watchTimer); watchTimer = setTimeout(flushWatch, 15000); }
    }
  }
  try { window.addEventListener('online', () => { if (watchDirty) flushWatch(); }); } catch (e) {}

  // ---- initial sync from Supabase ----
  async function uploadAll() {
    const tr = [], dl = [], lp = [];
    for (const pid in root.data) {
      const d = root.data[pid];
      (d.trades || []).forEach(t => tr.push({ id: t.id, data: { ...t, portfolioId: pid }, updated_at: nowISO() }));
      (d.daily  || []).forEach(x => dl.push({ date: dailyKey(pid, x.date), data: { ...x, portfolioId: pid }, updated_at: nowISO() }));
      (d.leaps  || []).forEach(l => lp.push({ id: l.id, data: { ...l, portfolioId: pid }, updated_at: nowISO() }));
      dl.push({ date: metaKey(pid), data: { __meta: true, portfolioId: pid, name: (root.portfolios.find(p => p.id === pid) || {}).name, portfolio: d.portfolio, stocks: d.stocks, positions: d.positions }, updated_at: nowISO() });
    }
    dl.push({ date: WATCH_KEY, data: { __watchlist: true, items: root.watchlist || [], settings: root.settings || {} }, updated_at: nowISO() });
    await Promise.all([ sbUpsert('trades', tr), sbUpsert('daily_nlv', dl), sbUpsert('leaps', lp) ]);
    setWatchBase(root.watchlist, root.settings); watchDirty = false;
    Object.keys(root.data).forEach(pid => setMetaBase(pid, localMeta(pid))); metaDirty.clear();
  }

  let syncBusy = false, lastSyncAt = 0;
  async function initSync() {
    if (syncBusy) return;
    syncBusy = true;
    try {
      // ถ้าเครื่องนี้แก้ข้อมูลระหว่างที่กำลังดึง → ผลที่ดึงมาเก่ากว่าของในเครื่อง ทิ้งแล้วดึงใหม่ (สูงสุด 3 รอบ)
      for (let i = 0; i < 3; i++) { if (await initSyncOnce() !== 'stale') break; await waitIdle(4000); }
    } finally { syncBusy = false; }
  }
  // รอให้การเขียนที่ค้างส่งเสร็จ (สูงสุด ms) → true = ว่างแล้ว
  async function waitIdle(ms) {
    const t0 = Date.now();
    while (pendingWrites > 0 || watchBusy || watchDirty || metaBusy || metaDirty.size) {
      if (Date.now() - t0 > ms) return false;
      await new Promise(r => setTimeout(r, 150));
    }
    return true;
  }
  // สลับกลับมาที่แอป / เน็ตกลับ → ดึงข้อมูลล่าสุด (ถ้าห่างจากครั้งก่อนเกิน 1 นาที และไม่มีของค้างส่ง)
  const REFRESH_MS = 60000;
  async function refreshIfStale() {
    try {
      if (!cloudOn || syncBusy || document.visibilityState !== 'visible' || navigator.onLine === false) return;
      if (failedWrites.size) await retryFailed();
      if (watchDirty && !watchBusy) flushWatch();
      if (metaDirty.size && !metaBusy) flushMeta();
      pendingNew.forEach(e => { if (!e.busy) pushNew(e.table, e.id); });
      if (Date.now() - lastSyncAt < (window.OZL_REFRESH_MS != null ? window.OZL_REFRESH_MS : REFRESH_MS)) return;
      if (!(await waitIdle(6000)) || failedWrites.size || pendingNew.size) return;   // ยังมีของในเครื่องที่ไม่ขึ้น cloud → ไม่ดึงทับ
      await initSync();
    } catch (e) { console.error('refresh failed', e); }
  }
  try {
    document.addEventListener('visibilitychange', refreshIfStale);
    window.addEventListener('focus', refreshIfStale);
    window.addEventListener('online', refreshIfStale);
  } catch (e) {}
  async function initSyncOnce() {
    setSyncStatus('syncing');
    try {
      const seq0 = mutSeq;
      const [trades, daily, leaps] = await Promise.all([
        sbLoad('trades', 'id'),
        sbLoad('daily_nlv', 'date'),
        sbLoad('leaps', 'id'),
      ]);
      if (mutSeq !== seq0 || pendingWrites > 0) { setSyncStatus(pendingWrites ? 'syncing' : 'synced'); return 'stale'; }
      const cloudEmpty = !trades.length && !daily.length && !leaps.length;
      if (cloudEmpty) {
        await uploadAll();
        pendingNew.clear(); saveNew();
        lastSyncAt = Date.now();
        setSyncStatus('synced');
        return;
      }
      // ไม้/leap ใหม่ที่ยังไม่ยืนยัน (เช่น เพิ่มตอนออฟไลน์แล้วปิดแอป) แต่ cloud มี id นี้เป็นของเครื่องอื่น → ย้ายของเราไป id ใหม่ก่อนรวม
      if (pendingNew.size) {
        const cloudBy = { trades: new Map(trades.map(t => [t.id, t])), leaps: new Map(leaps.map(l => [l.id, l])) };
        let maxId = _id - 1; trades.concat(leaps).forEach(r => { if (typeof r.id === 'number' && r.id > maxId) maxId = r.id; });
        [...pendingNew.values()].forEach(ent => {
          const key = ent.table + ':' + ent.id, local = findLocal(ent.table, ent.pid, ent.id), c = cloudBy[ent.table].get(ent.id);
          if (!local) { pendingNew.delete(key); return; }
          if (!c) return;                                                             // cloud ยังไม่มี → mergeKeep จะส่งขึ้นให้
          if (deepEq(stripPid(c), clone(local))) { pendingNew.delete(key); return; }  // ของเราเอง ขึ้นไปแล้ว
          const newId = ++maxId; reIdLocal(ent.table, ent.pid, ent.id, newId);
          pendingNew.delete(key); pendingNew.set(ent.table + ':' + newId, { ...ent, id: newId });
        });
        _id = Math.max(_id, maxId + 1); saveNew();
      }
      // partition cloud rows by portfolioId (legacy rows → p1); meta rows carry portfolio+stocks
      const byPid = {};
      const metaByPid = {};
      let cloudWatch = null;
      let cloudSettings = null;
      const bucket = (pid) => byPid[pid] || (byPid[pid] = { trades: [], daily: [], leaps: [] });
      const cloudDailyKeys = new Set(), cloudTradeIds = new Set(), cloudLeapIds = new Set();
      trades.forEach(t => { cloudTradeIds.add(String(t.id)); bucket(t.portfolioId || 'p1').trades.push(stripPid(t)); });
      daily .forEach(d => {
        if (d && d.__watchlist) { cloudWatch = Array.isArray(d.items) ? d.items : []; if (d.settings) cloudSettings = d.settings; return; }
        if (d && d.__meta) { metaByPid[d.portfolioId || 'p1'] = d; return; }
        cloudDailyKeys.add(dailyKey(d.portfolioId || 'p1', d.date));
        bucket(d.portfolioId || 'p1').daily.push(stripPid(d));
      });
      leaps .forEach(l => { cloudLeapIds.add(String(l.id)); bucket(l.portfolioId || 'p1').leaps .push(stripPid(l)); });

      const ids = new Set([...root.portfolios.map(p => p.id), ...Object.keys(byPid)]);
      const newData = { ...root.data };
      // deletion tombstones: union of what this device knows + what the cloud carries
      // มี base (เครื่องนี้เคยซิงก์แล้ว) → รวม 3 ทาง: ของที่แก้ค้างในเครื่อง (เช่น ตอนออฟไลน์) ไม่หาย และไม่ทับของเครื่องอื่น
      const useBase = !!watchBase && (cloudWatch != null || cloudSettings != null);
      const mergedSettings = useBase ? (merge3(watchBase.settings, root.settings || {}, cloudSettings || {}) || {}) : null;
      const mergedWatch = useBase ? mergeItems(watchBase.items, root.watchlist || [], cloudWatch || []) : null;
      const delMap = useBase ? unionDeleted(mergedSettings.deleted, null) : unionDeleted(root.settings && root.settings.deleted, cloudSettings && cloudSettings.deleted);
      const tombKey = (kind, pid, r) => kind === 'daily' ? dailyKey(pid, r.date) : String(r.id);
      // local rows the cloud doesn't have yet — kept (never overwritten) and re-uploaded below so nothing is lost
      const localOnly = { trades: [], daily: [], leaps: [] };
      const mergeKeep = (cloudArr, localArr, key, kind, pid) => {
        const dead = r => isTomb(delMap, kind, tombKey(kind, pid, r));
        const cloudLive = (cloudArr || []).filter(r => r && !dead(r));
        const have = new Set(cloudLive.map(r => r[key]));
        const extras = (localArr || []).filter(r => r && r[key] != null && !have.has(r[key]) && !dead(r));
        extras.forEach(row => localOnly[kind].push({ pid, row }));
        return [...cloudLive, ...extras];
      };
      const metaResave = [];
      ids.forEach(pid => {
        const existing = ensureSlice(root.data[pid] ? { ...root.data[pid] } : null);
        const b = byPid[pid] || { trades: [], daily: [], leaps: [] };
        // ก้อนข้อมูลพอร์ต: มี base → รวม 3 ทาง (ของที่แก้ค้างในเครื่องไม่หาย ไม่ทับของเครื่องอื่น) · ไม่มี base → cloud ชนะ (เดิม)
        const cloudMeta = metaByPid[pid];
        if (cloudMeta && metaBase[pid] && root.data[pid]) {
          const mm = mergeMeta(metaBase[pid], localMeta(pid), cloudMeta);
          metaByPid[pid] = { ...cloudMeta, ...mm };
          if (!deepEq(mm, { name: cloudMeta.name, portfolio: cloudMeta.portfolio, stocks: cloudMeta.stocks, positions: cloudMeta.positions })) metaResave.push(pid);
        }
        if (cloudMeta) setMetaBase(pid, cloudMeta);
        const meta = metaByPid[pid];
        newData[pid] = ensureSlice({
          trades: mergeKeep(b.trades, existing.trades, 'id', 'trades', pid),
          daily:  mergeKeep(b.daily, existing.daily, 'date', 'daily', pid).filter(d => d && d.date).sort((a, b2) => a.date.localeCompare(b2.date)),
          leaps:  mergeKeep(b.leaps, existing.leaps, 'id', 'leaps', pid),
          stocks: (meta && meta.stocks) ? meta.stocks : (existing.stocks.length ? existing.stocks : (pid === 'p1' ? defaultStocks() : [])),
          positions: (meta && meta.positions) ? meta.positions : (existing.posMigrated ? existing.positions : []),
          posMigrated: !!(meta && meta.positions) || !!existing.posMigrated,
          portfolio: (meta && meta.portfolio) ? meta.portfolio
            : ((existing.portfolio && (existing.portfolio.totalDeposit || existing.portfolio.cash))
            ? existing.portfolio
            : (pid === 'p1' ? { totalDeposit: 67000, cash: 38900 } : { totalDeposit: 0, cash: 0 })),
        });
      });
      // make sure any newly-seen pid is registered in the portfolio list
      const metaName = (pid) => { const m = metaByPid[pid]; return (m && m.name) ? m.name : null; };
      const known = new Set(root.portfolios.map(p => p.id));
      const extraPortfolios = [...ids].filter(pid => !known.has(pid)).map(pid => ({ id: pid, name: metaName(pid) || pid }));
      // cloud meta now carries the portfolio name → it wins, so names match on every device
      const mergedPortfolios = [...root.portfolios.map(p => ({ ...p, name: metaName(p.id) || p.name })), ...extraPortfolios];

      root = { ...root, data: newData, portfolios: mergedPortfolios,
        watchlist: useBase ? mergedWatch : (cloudWatch != null ? cloudWatch : (root.watchlist || [])),
        settings: useBase ? { ...mergedSettings, deleted: delMap } : { ...(root.settings || {}), ...(cloudSettings || {}), deleted: delMap } };
      if (cloudWatch != null || cloudSettings != null) {
        setWatchBase(cloudWatch || [], cloudSettings || {});
        // เครื่องนี้มีของที่ cloud ยังไม่มี → ส่งขึ้น (ผ่านตัวรวมเดิม)
        if (!deepEq({ i: root.watchlist, s: root.settings }, { i: cloudWatch || [], s: cloudSettings || {} })) sbSaveWatchlist();
      }
      if (!root.data[root.current]) root.current = root.portfolios[0].id;
      // one-time rename: Dad&Mom → Baan Singthong Fund (cloud meta carries the name, so push it up too)
      root.portfolios.filter(p => /^\s*dad\s*&?\s*mom\s*$/i.test(p.name || '')).forEach(p => {
        root = { ...root, portfolios: root.portfolios.map(x => x.id === p.id ? { ...x, name: 'Baan Singthong Fund' } : x) };
        sbSaveMeta(p.id);
      });
      state = curSlice();
      _id = computeNextId();
      // seed real portfolio names up to the cloud when the cloud meta has none yet
      // (first sync after this update — whichever device already knows the names publishes them)
      try {
        const GENERIC = new Set(['My Portfolio']);
        const seed = [];
        root.portfolios.forEach(p => {
          const meaningful = p.name && p.name !== p.id && !GENERIC.has(p.name);
          if (!metaName(p.id) && meaningful) {
            const d = root.data[p.id];
            seed.push({ date: metaKey(p.id), data: { __meta: true, portfolioId: p.id, name: p.name, portfolio: d.portfolio, stocks: d.stocks, positions: d.positions }, updated_at: nowISO() });
          }
        });
        if (seed.length) await sbUpsert('daily_nlv', seed);
      } catch (e) { console.error('seed portfolio names failed', e); }
      let reupOk = true;
      // re-upload any local-only rows so they persist on the cloud (prevents loss when logging in on a device that had unsynced local data)
      try {
        const upTr = localOnly.trades.map(({ pid, row }) => ({ id: row.id, data: { ...row, portfolioId: pid }, updated_at: nowISO() }));
        const upDl = localOnly.daily.map(({ pid, row }) => ({ date: dailyKey(pid, row.date), data: { ...row, portfolioId: pid }, updated_at: nowISO() }));
        const upLp = localOnly.leaps.map(({ pid, row }) => ({ id: row.id, data: { ...row, portfolioId: pid }, updated_at: nowISO() }));
        const ups = [];
        if (upTr.length) ups.push(sbUpsert('trades', upTr));
        if (upDl.length) ups.push(sbUpsert('daily_nlv', upDl));
        if (upLp.length) ups.push(sbUpsert('leaps', upLp));
        if (ups.length) await Promise.all(ups);
      } catch (e) { console.error('re-upload local-only rows failed', e); reupOk = false; }
      // purge any tombstoned rows still lingering in the cloud (a stale device may have re-uploaded them)
      try {
        Object.keys((delMap.daily) || {}).forEach(k => { if (cloudDailyKeys.has(k)) sbDel('daily_nlv', 'date', k); });
        Object.keys((delMap.trades) || {}).forEach(k => { if (cloudTradeIds.has(k)) sbDel('trades', 'id', /^\d+$/.test(k) ? +k : k); });
        Object.keys((delMap.leaps) || {}).forEach(k => { if (cloudLeapIds.has(k)) sbDel('leaps', 'id', /^\d+$/.test(k) ? +k : k); });
      } catch (e) { console.error('tombstone purge failed', e); }
      metaResave.forEach(pid => sbSaveMeta(pid));
      if (reupOk) { pendingNew.clear(); saveNew(); }   // ของในเครื่องที่ cloud ไม่มี ถูกส่งขึ้นแล้วด้านบน
      lastSyncAt = Date.now();
      notify();
      setSyncStatus(failedWrites.size ? 'error' : 'synced');
    } catch (e) {
      console.error('Supabase sync error:', e);
      setSyncStatus('error');
    }
  }
  function stripPid(o) { if (o && o.portfolioId !== undefined) { const { portfolioId, ...rest } = o; return rest; } return o; }

  // ---- Store API (operates on the CURRENT portfolio) ----
  const Store = {
    get() { return state; },
    getSyncStatus() { return syncStatus; },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    __notifyLang() { subs.forEach(fn => fn()); },

    // ---- portfolios ----
    getPortfolios() { return root.portfolios; },
    getCurrentPortfolio() { return root.current; },
    switchPortfolio(pid) {
      if (!root.data[pid] || pid === root.current) return;
      root = { ...root, current: pid };
      state = curSlice();
      notify();
    },
    renamePortfolio(pid, name) {
      root = { ...root, portfolios: root.portfolios.map(p => p.id === pid ? { ...p, name } : p) };
      notify(); sbSaveMeta(pid);
    },

    // ---- watchlist (GLOBAL — shared across all portfolios, synced) ----
    getWatchlist() { return root.watchlist || []; },
    addWatch(item) {
      const w = { id: nextId(), createdAt: nowISO(), ...item };
      root = { ...root, watchlist: [...(root.watchlist || []), w] };
      notify(); sbSaveWatchlist();
      return w;
    },
    updateWatch(id, patch) {
      root = { ...root, watchlist: (root.watchlist || []).map(w => w.id === id ? { ...w, ...patch } : w) };
      notify(); sbSaveWatchlist();
    },
    deleteWatch(id) {
      root = { ...root, watchlist: (root.watchlist || []).filter(w => w.id !== id) };
      notify(); sbSaveWatchlist();
    },

    // ---- global settings (shared, synced) ----
    getSettings() { return root.settings || {}; },
    setSettings(patch) {
      root = { ...root, settings: { ...(root.settings || {}), ...patch } };
      notify(); sbSaveWatchlist();
    },

    // ---- per-ticker fundamental notes (free text, keyed by SYMBOL, synced via settings) ----
    getTickerNote(sym) {
      const k = String(sym || '').toUpperCase().trim();
      const m = (root.settings && root.settings.tickerNotes) || {};
      if (m[k] != null) return m[k];
      // seed from an existing watchlist note for the same ticker (first match)
      const w = (root.watchlist || []).find(x => String(x.ticker || '').toUpperCase().trim() === k && x.note && x.note.trim());
      return w ? w.note : '';
    },
    setTickerNote(sym, text) {
      const k = String(sym || '').toUpperCase().trim();
      if (!k) return;
      const m = { ...((root.settings && root.settings.tickerNotes) || {}) };
      if (text && text.trim()) m[k] = text; else delete m[k];
      root = { ...root, settings: { ...(root.settings || {}), tickerNotes: m } };
      notify(); sbSaveWatchlist();
    },

    // ---- มูลค่าที่เหมาะสมต่อ ticker (กรอกจาก Qualtrim · ซิงก์ผ่าน settings.valuations) ----
    getValuation(sym) { return window.FBValue ? window.FBValue.get(root.settings, sym) : null; },
    getValuations() { return (root.settings && root.settings.valuations) || {}; },
    setValuation(sym, v) {
      const k = String(sym || '').toUpperCase().trim();
      if (!k) return;
      const m = { ...((root.settings && root.settings.valuations) || {}) };
      const c = v && window.FBValue ? window.FBValue.clean(v) : null;
      if (c) m[k] = c; else delete m[k];
      root = { ...root, settings: { ...(root.settings || {}), valuations: m } };
      notify(); sbSaveWatchlist();
    },

    // ---- trades ----
    addTrade(t) {
      const trade = { id: nextId(), ...t, portfolioId: root.current };
      clearTomb('trades', trade.id);
      setSlice({ trades: [trade, ...curSlice().trades] });
      notify();
      sbInsertNew('trades', trade.id, root.current);
      return trade;
    },
    updateTrade(id, patch) {
      setSlice({ trades: curSlice().trades.map(t => t.id === id ? { ...t, ...patch } : t) });
      notify();
      const updated = curSlice().trades.find(t => t.id === id);
      if (updated) sbSave('trades', { id: updated.id, data: { ...updated, portfolioId: root.current }, updated_at: nowISO() });
    },
    deleteTrade(id) {
      setSlice({ trades: curSlice().trades.filter(t => t.id !== id) });
      if (cancelNew('trades', id)) { notify(); return; }
      addTomb('trades', id);
      notify();
      sbDel('trades', 'id', id);
      sbSaveWatchlist();
    },

    // ---- daily NLV ----
    upsertDaily(rec) {
      const slice = curSlice();
      const exists = slice.daily.find(d => d.date === rec.date);
      let portfolio = slice.portfolio;
      // reconcile totalDeposit by the change in this record's deposit.
      // handles add, edit to a new amount, AND clearing the deposit to 0/blank.
      const hasDepField = Object.prototype.hasOwnProperty.call(rec, 'deposit');
      const oldDep = exists ? (exists.deposit || 0) : 0;
      // if the patch doesn't carry a deposit field at all, keep the old value untouched
      const newDep = hasDepField ? (rec.deposit || 0) : oldDep;
      const depDelta = newDep - oldDep;
      if (depDelta !== 0) {
        portfolio = { ...portfolio, totalDeposit: Math.max(0, (portfolio.totalDeposit || 0) + depDelta) };
      }
      let daily = exists ? slice.daily.map(d => d.date === rec.date ? { ...d, ...rec } : d) : [...slice.daily, rec];
      daily = daily.filter(d => d && d.date);
      daily.sort((a, b) => a.date.localeCompare(b.date));
      setSlice({ daily, portfolio });
      const wasTombed = isTomb(root.settings && root.settings.deleted, 'daily', dailyKey(root.current, rec.date));
      if (wasTombed) clearTomb('daily', dailyKey(root.current, rec.date));
      notify();
      sbSave('daily_nlv', { date: dailyKey(root.current, rec.date), data: { ...rec, portfolioId: root.current }, updated_at: nowISO() });
      if (wasTombed) sbSaveWatchlist();
      if (portfolio !== slice.portfolio) sbSaveMeta(root.current);
    },
    // นำเข้า NLV จาก IBKR ทีละหลายวัน ลงพอร์ตไหนก็ได้ (ไม่ต้องสลับพอร์ต)
    // recs = [{date, nlv, realized}] · แทนเฉพาะฟิลด์ที่ส่งมา (โน้ต/ฝาก-ถอนเดิมอยู่ครบ · ไม่แตะ totalDeposit)
    upsertDailyFor(pid, recs) {
      if (!root.data[pid] || !recs || !recs.length) return 0;
      const slice = root.data[pid];
      const byDate = new Map((slice.daily || []).map(d => [d.date, d]));
      let tombCleared = false;
      const saved = [];
      for (const r of recs) {
        if (!r || !r.date) continue;
        const merged = { ...(byDate.get(r.date) || {}), ...r };
        byDate.set(r.date, merged);
        saved.push(merged);
        const key = dailyKey(pid, r.date);
        if (isTomb(root.settings && root.settings.deleted, 'daily', key)) { clearTomb('daily', key); tombCleared = true; }
      }
      const daily = [...byDate.values()].filter(d => d && d.date).sort((a, b) => a.date.localeCompare(b.date));
      root = { ...root, data: { ...root.data, [pid]: { ...slice, daily } } };
      if (pid === root.current) state = root.data[pid];
      notify();
      saved.forEach(rec => sbSave('daily_nlv', { date: dailyKey(pid, rec.date), data: { ...rec, portfolioId: pid }, updated_at: nowISO() }));
      if (tombCleared) sbSaveWatchlist();
      return saved.length;
    },
    deleteDaily(date) {
      const slice = curSlice();
      const rec = slice.daily.find(d => d.date === date);
      let portfolio = slice.portfolio;
      // a deleted record's deposit must be removed from totalDeposit too
      if (rec && rec.deposit) {
        portfolio = { ...portfolio, totalDeposit: Math.max(0, (portfolio.totalDeposit || 0) - rec.deposit) };
      }
      setSlice({ daily: slice.daily.filter(d => d.date !== date), portfolio });
      addTomb('daily', dailyKey(root.current, date));
      notify();
      sbDel('daily_nlv', 'date', dailyKey(root.current, date));
      sbSaveWatchlist();   // persist the tombstone (settings) to the cloud
      if (portfolio !== slice.portfolio) sbSaveMeta(root.current);
    },

    // ---- leaps ----
    addLeap(l) {
      const leap = { id: nextId(), ...l, portfolioId: root.current };
      setSlice({ leaps: [...curSlice().leaps, leap] });
      notify();
      sbInsertNew('leaps', leap.id, root.current);
      return leap;
    },
    updateLeap(id, patch) {
      setSlice({ leaps: curSlice().leaps.map(l => l.id === id ? { ...l, ...patch } : l) });
      notify();
      const updated = curSlice().leaps.find(l => l.id === id);
      if (updated) sbSave('leaps', { id: updated.id, data: { ...updated, portfolioId: root.current }, updated_at: nowISO() });
    },
    deleteLeap(id) {
      setSlice({ leaps: curSlice().leaps.filter(l => l.id !== id) });
      if (cancelNew('leaps', id)) { notify(); return; }
      addTomb('leaps', id);
      notify();
      sbDel('leaps', 'id', id);
      sbSaveWatchlist();
    },

    // ---- stocks (local per-portfolio) ----
    addStock(s) {
      const stock = { id: nextId(), ...s };
      setSlice({ stocks: [...curSlice().stocks, stock] });
      notify(); sbSaveMeta(root.current); return stock;
    },
    updateStock(id, patch) {
      setSlice({ stocks: curSlice().stocks.map(s => s.id === id ? { ...s, ...patch } : s) });
      notify(); sbSaveMeta(root.current);
    },
    deleteStock(id) {
      setSlice({ stocks: curSlice().stocks.filter(s => s.id !== id) });
      notify(); sbSaveMeta(root.current);
    },

    // ---- positions (stock lot ledger; synced via meta row) ----
    addPosition(p) {
      const pos = { id: nextId(), lots: [], ...p };
      setSlice({ positions: [...(curSlice().positions || []), pos] });
      notify(); sbSaveMeta(root.current); return pos;
    },
    updatePosition(id, patch) {
      setSlice({ positions: (curSlice().positions || []).map(p => p.id === id ? { ...p, ...patch } : p) });
      notify(); sbSaveMeta(root.current);
    },
    deletePosition(id) {
      setSlice({ positions: (curSlice().positions || []).filter(p => p.id !== id) });
      notify(); sbSaveMeta(root.current);
    },
    addLot(posId, lot) {
      const l = { id: nextId(), ...lot };
      setSlice({ positions: (curSlice().positions || []).map(p => p.id === posId ? { ...p, lots: [...(p.lots || []), l] } : p) });
      notify(); sbSaveMeta(root.current); return l;
    },
    updateLot(posId, lotId, patch) {
      setSlice({ positions: (curSlice().positions || []).map(p => p.id === posId ? { ...p, lots: (p.lots || []).map(l => l.id === lotId ? { ...l, ...patch } : l) } : p) });
      notify(); sbSaveMeta(root.current);
    },
    deleteLot(posId, lotId) {
      setSlice({ positions: (curSlice().positions || []).map(p => p.id === posId ? { ...p, lots: (p.lots || []).filter(l => l.id !== lotId) } : p) });
      notify(); sbSaveMeta(root.current);
    },
    // ---- dividends (per-position log; record-only, no P/L impact; synced via meta) ----
    addDividend(posId, div) {
      const dv = { id: nextId(), ...div };
      setSlice({ positions: (curSlice().positions || []).map(p => p.id === posId ? { ...p, dividends: [...(p.dividends || []), dv] } : p) });
      notify(); sbSaveMeta(root.current); return dv;
    },
    updateDividend(posId, divId, patch) {
      setSlice({ positions: (curSlice().positions || []).map(p => p.id === posId ? { ...p, dividends: (p.dividends || []).map(d => d.id === divId ? { ...d, ...patch } : d) } : p) });
      notify(); sbSaveMeta(root.current);
    },
    deleteDividend(posId, divId) {
      setSlice({ positions: (curSlice().positions || []).map(p => p.id === posId ? { ...p, dividends: (p.dividends || []).filter(d => d.id !== divId) } : p) });
      notify(); sbSaveMeta(root.current);
    },

    updatePortfolio(patch) {
      setSlice({ portfolio: { ...curSlice().portfolio, ...patch } });
      notify(); sbSaveMeta(root.current);
    },

    resetToSeed() {
      const fresh = root.current === 'p1' ? seedSlice() : emptySlice();
      setSlice(fresh);
      _id = computeNextId();
      notify();
    },
    // full multi-portfolio snapshot — every portfolio + watchlist + settings
    exportAll() {
      return { __full: true, version: 2, exportedAt: nowISO(), current: root.current,
        portfolios: root.portfolios, data: root.data, watchlist: root.watchlist || [], settings: root.settings || {} };
    },

    importState(obj) {
      const pushCloud = () => { if (cloudOn) { try { uploadAll().then(() => setSyncStatus('synced')).catch(() => {}); } catch (e) {} } };

      // ---- full multi-portfolio file → restore/merge EVERY portfolio ----
      if (obj && (obj.__full || (obj.portfolios && obj.data))) {
        const incoming = obj.data || {};
        const mergeRows = (existing, inc, key) => {
          const map = new Map();
          (existing || []).forEach(r => { if (r && r[key] != null) map.set(r[key], r); });
          (inc || []).forEach(r => { if (r && r[key] != null) map.set(r[key], r); }); // incoming wins on conflict
          return [...map.values()];
        };
        const newData = { ...root.data };
        Object.keys(incoming).forEach(pid => {
          const inc = ensureSlice(incoming[pid]);
          const ex  = root.data[pid] ? ensureSlice({ ...root.data[pid] }) : null;
          if (!ex) { newData[pid] = inc; return; }
          newData[pid] = ensureSlice({
            trades: mergeRows(ex.trades, inc.trades, 'id'),
            daily:  mergeRows(ex.daily, inc.daily, 'date').filter(d => d && d.date).sort((a, b) => a.date.localeCompare(b.date)),
            leaps:  mergeRows(ex.leaps, inc.leaps, 'id'),
            stocks: (inc.stocks && inc.stocks.length) ? inc.stocks : ex.stocks,
            positions: inc.posMigrated ? inc.positions : ex.positions,
            posMigrated: inc.posMigrated || ex.posMigrated,
            portfolio: (inc.portfolio && (inc.portfolio.totalDeposit || inc.portfolio.cash)) ? inc.portfolio : ex.portfolio,
          });
        });
        const known = new Map(root.portfolios.map(p => [p.id, p]));
        (obj.portfolios || []).forEach(p => { if (p && p.id) known.set(p.id, { id: p.id, name: p.name || p.id }); });
        Object.keys(newData).forEach(pid => { if (!known.has(pid)) known.set(pid, { id: pid, name: pid }); });
        root = { ...root, data: newData, portfolios: [...known.values()] };
        if (Array.isArray(obj.watchlist)) root = { ...root, watchlist: obj.watchlist };
        if (obj.settings && typeof obj.settings === 'object') root = { ...root, settings: { ...(root.settings || {}), ...obj.settings } };
        if (!root.data[root.current]) root.current = root.portfolios[0].id;
        state = curSlice();
        _id = computeNextId();
        notify(); pushCloud();
        return;
      }

      // ---- legacy single-portfolio file → import into the current portfolio ----
      const sl = ensureSlice({
        trades: obj.trades || [],
        daily:  obj.daily || [],
        leaps:  obj.leaps || [],
        stocks: obj.stocks || (root.current === 'p1' ? defaultStocks() : []),
        positions: obj.positions || [],
        posMigrated: Array.isArray(obj.positions),
        portfolio: obj.portfolio || { totalDeposit: 0, cash: 0 },
      });
      setSlice(sl);
      if (Array.isArray(obj.watchlist)) root = { ...root, watchlist: obj.watchlist };
      if (obj.settings && typeof obj.settings === 'object') root = { ...root, settings: { ...(root.settings || {}), ...obj.settings } };
      _id = computeNextId();
      notify(); pushCloud();
    },

    async pullFromCloud() { await initSync(); },

    // ---- cloud on/off (called by the auth bootstrap once a session exists) ----
    isCloud() { return cloudOn; },
    enableCloud(client) {
      if (cloudOn) return;
      // Cloud sync is FREE for everyone signed in. Pro status is still read to drive
      // the feature gates / badge / trade-limit, but it does NOT gate sync anymore.
      try {
        client.auth.getUser().then(({ data }) => {
          const u = data && data.user; if (!u) { setSyncStatus('idle'); return; }
          // --- per-account isolation guard ---
          // localStorage is shared across accounts in the same browser. Treat the
          // local cache as trustworthy ONLY when it is explicitly stamped with THIS
          // user's id. If the stamp is missing (legacy/contaminated install) OR
          // belongs to a different user, wipe it BEFORE syncing so it can never
          // merge into — or upload into — this account. The account's real data is
          // pulled fresh from its own cloud by initSync right after.
          let _owner = null;
          try { _owner = localStorage.getItem(OWNER_KEY); } catch (e) {}
          if (_owner !== u.id) resetLocalCache();
          try { localStorage.setItem(OWNER_KEY, u.id); } catch (e) {}
          // ensure a profile row exists (insert-if-missing; never clobbers is_pro)
          client.from('profiles').upsert({ id: u.id, email: u.email || null }, { onConflict: 'id', ignoreDuplicates: true }).then(() => {});
          // turn on cloud sync for everyone (free), regardless of plan
          sb = cloudSb(client);
          cloudOn = true;
          setSyncStatus('syncing');
          initSync();              // pull + merge (uploads local data on first sync if cloud empty)
          // resolve plan for feature gates / badge only (does not affect sync)
          client.from('profiles').select('is_pro, plan, expires_at').eq('id', u.id).maybeSingle().then(({ data: p }) => {
            const active = !!(p && p.is_pro && (!p.expires_at || new Date(p.expires_at) > new Date()));
            window.IS_PRO = active;
            window.OZL_PLAN = active ? (p && p.plan ? p.plan : 'pro') : 'free';
            notify();
          }).catch(() => { notify(); });
          notify();
        }).catch(() => { setSyncStatus('idle'); });
      } catch (e) { setSyncStatus('idle'); }
    },
    disableCloud() {
      sb = stubSb;
      cloudOn = false;
      window.IS_PRO = false;
      window.OZL_PLAN = 'free';
      // clear the local cache on logout so the next account (or an anonymous
      // session) in this same browser never inherits the previous user's data.
      try { localStorage.removeItem(OWNER_KEY); } catch (e) {}
      resetLocalCache();
      setSyncStatus('idle');
    },
  };

  function useStore() {
    const [, force] = React.useReducer(x => x + 1, 0);
    React.useEffect(() => Store.subscribe(force), []);
    return state;
  }
  // re-renders on portfolio switch / rename too
  function usePortfolios() {
    const [, force] = React.useReducer(x => x + 1, 0);
    React.useEffect(() => Store.subscribe(force), []);
    return { list: root.portfolios, current: root.current };
  }
  // global watchlist hook
  function useWatchlist() {
    const [, force] = React.useReducer(x => x + 1, 0);
    React.useEffect(() => Store.subscribe(force), []);
    return root.watchlist || [];
  }
  function useSettings() {
    const [, force] = React.useReducer(x => x + 1, 0);
    React.useEffect(() => Store.subscribe(force), []);
    return root.settings || {};
  }

  // เงินลงทุนรวม = เงินตั้งต้น + ฝาก − ถอน (รวมจากช่องฝาก/ถอนในตาราง Daily NLV ทุกครั้ง · ธ.ค. 2026)
  // startCapital ยังไม่ตั้ง = อนุมานจากยอดเดิม (totalDeposit − ฝากถอนสุทธิ) → ตัวเลขเท่าเดิมจนกว่าจะตั้งในตั้งค่าบัญชี
  window.investedOf = function (portfolio, daily) {
    const pf = portfolio || {};
    let dep = 0, wd = 0, n = 0;
    (daily || []).forEach(d => { const v = d && +d.deposit; if (v) { n++; if (v > 0) dep += v; else wd += -v; } });
    const legacy = pf.totalDeposit != null ? +pf.totalDeposit || 0 : (pf.baseDeposit != null ? +pf.baseDeposit || 0 : 0);
    const hasStart = pf.startCapital != null && isFinite(+pf.startCapital);
    const start = hasStart ? +pf.startCapital : legacy - (dep - wd);
    return { start, dep, wd, n, hasStart, total: start + dep - wd };
  };
  window.Store = Store;
  window.useStore = useStore;
  window.usePortfolios = usePortfolios;
  window.useWatchlist = useWatchlist;
  window.useSettings = useSettings;

  // ---- bootstrap: turn on cloud sync when signed in, else stay local ----
  function cloudBootstrap() {
    if (!window.OZLAuth) { return; }   // local mode — no backend configured
    window.OZLAuth.getSession().then(({ data }) => {
      if (data && data.session) Store.enableCloud(window.sbClient);
    }).catch((e) => console.error('session check failed', e));
    // react to login/logout that happens while the app is open
    window.OZLAuth.onChange((evt, session) => {
      if (session && !cloudOn) Store.enableCloud(window.sbClient);
      if (!session && cloudOn) Store.disableCloud();
    });
  }
  setTimeout(cloudBootstrap, 300);
})();
