/* =====================================================================
 * 스즈키 캠프 — 요청 한 번 실행기 (Deno Edge Function · 로컬 node 시험 둘 다에서 씀)
 *
 *  run({ code, activeId, fn, args, db })
 *   · db = { loadIndex(ids), loadSheets(keys), loadProps(), loadCache(keys), commit(changes, opt), locked(cb) }
 *   · Code.js 를 그대로 실행. 모자란 탭 · 캐시 · 바깥 GET 은 Need 로 알려 오면 읽어 와서 처음부터 다시
 *   · 잠금(LockService)이 필요하면 locked 모드로 처음부터 다시 (DB 잠금 안에서 새로 읽음)
 *   · 저장할 때 다른 요청이 먼저 같은 탭을 바꿨으면(rev 다름) locked 모드로 다시
 * ===================================================================== */
(function (root) {
  'use strict';
  const GAS_NAMES = ['Date', 'SpreadsheetApp', 'LockService', 'CacheService', 'PropertiesService', 'Utilities', 'MailApp', 'GmailApp', 'UrlFetchApp', 'Logger', 'console', 'Session', 'ScriptApp', 'DriveApp', 'HtmlService', 'ContentService', 'DocumentApp', 'Drive', 'Sheets'];
  const factories = new Map();   // 코드 해시 → 컴파일한 함수

  function compile(code, tag) {
    if (factories.has(tag)) return factories.get(tag);
    /* 맨 끝에 이름으로 함수를 꺼내는 문을 붙임 (밑줄로 끝나는 함수는 바깥에서 못 부름 = 앱스크립트와 같음) */
    const body = code + '\n;return function __pick(n){ if(!/^[A-Za-z$][\\w$]*$/.test(n)) return undefined; try { return eval(n); } catch (e) { return undefined; } };';
    const f = new Function(...GAS_NAMES, body);
    factories.set(tag, f); return f;
  }

  const learned = new Map();     // 함수 이름 → 지난번에 읽은 탭 · 캐시 (다음엔 한 번에 미리 읽음)

  async function run(o) {
    const { db, activeId } = o, GasEmu = root.GasEmu;
    const fac = compile(o.code, o.codeTag || 'x');
    const tag = o.tag || o.fn;
    const store = { sheets: new Map(), index: new Map(), props: new Map(), cache: new Map(), cacheMiss: new Set(), fetches: new Map(), names: new Map() };
    let locked = false, tries = 0, conflictRetries = 0;
    const t0 = Date.now(), stat = { restarts: 0, loads: 0, locked: false };

    async function preload(api) {
      store.props = await api.loadProps();
      if (!learned.has(tag) && api.loadLearned) { const o = await api.loadLearned(tag); if (o) learned.set(tag, { sheets: new Set(o.sheets || []), index: new Set(o.index || []), cache: new Set(o.cache || []), saved: (o.sheets || []).length + (o.index || []).length + (o.cache || []).length }); }
      const L = learned.get(tag);
      const ids = new Set([activeId]); if (L) L.index.forEach(x => ids.add(x));
      const idx = await api.loadIndex([...ids]); idx.forEach((v, k) => store.index.set(k, v));
      if (L && L.sheets.size) { const got = await api.loadSheets([...L.sheets].filter(k => { const ss = k.split('\u0000')[0], names = store.index.get(ss); return names && names.indexOf(k.split('\u0000')[1]) >= 0; })); got.forEach((v, k) => store.sheets.set(k, v)); }
      const ck = new Set(['campCfgJ', 'setMemoJ', 'songsJ', 'songsM', 'progsJ']); if (L) L.cache.forEach(k => ck.add(k));
      const cg = await api.loadCache([...ck]); ck.forEach(k => { if (cg.has(k)) store.cache.set(k, cg.get(k)); else store.cacheMiss.add(k); });
    }
    function remember(kind, key) {
      if (!learned.has(tag)) learned.set(tag, { sheets: new Set(), index: new Set(), cache: new Set() });
      const L = learned.get(tag);
      if (kind === 'sheet') L.sheets.add(key); else if (kind === 'index') L.index.add(key);
      else if (kind === 'cache' && !/^(tok_|adm_|fk_|pt_|intl_)/.test(key)) L.cache.add(key);
    }
    async function fill(api, need) {
      stat.loads++;
      if (need.kind === 'sheet') {
        /* 한 번에 그 스프레드시트의 아직 안 읽은 탭을 모두 읽음 → 다시 실행 횟수(=CPU)를 줄임 (Edge Function CPU 2초 제한) */
        const ss = need.key.split('\u0000')[0], names = store.index.get(ss) || [];
        const keys = [need.key].concat(names.map(n => ss + '\u0000' + n).filter(k => k !== need.key && !store.sheets.has(k)));
        const got = await api.loadSheets(keys); if (!got.has(need.key)) { throw new Error('탭을 읽지 못했어요: ' + need.key.split('\u0000')[1]); }
        got.forEach((v, k) => store.sheets.set(k, v));
      }
      else if (need.kind === 'index') { const idx = await api.loadIndex([need.key]); store.index.set(need.key, idx.has(need.key) ? idx.get(need.key) : null); }
      else if (need.kind === 'cache') { const cg = await api.loadCache([need.key]); if (cg.has(need.key)) store.cache.set(need.key, cg.get(need.key)); else store.cacheMiss.add(need.key); }
      else if (need.kind === 'mailstat') { store.mailStat = await api.mailStat(); }   /* 12-01 오늘 보낸 메일 수 */
      else if (need.kind === 'fetch') { let code = 0, text = ''; try { const r = await fetch(need.key); code = r.status; text = await r.text(); } catch (e) { code = 0; text = String(e && e.message || e); } store.fetches.set('GET ' + need.key, { code, text }); }
      else if (need.kind === 'fetchp') { const q = JSON.parse(need.key); let code = 0, text = ''; try { const r = await fetch(q.url, { method: 'POST', headers: { 'content-type': q.ct }, body: q.p, redirect: 'follow' }); code = r.status; text = await r.text(); } catch (e) { code = 0; text = String(e && e.message || e); } store.fetches.set('POST ' + q.url + '\u0000' + q.p, { code, text }); }   /* 12-03 파일 저장 다리 */
      remember(need.kind, need.key);
    }

    async function attempt(api) {
      for (;;) {
        if (++tries > 60) throw new Error('너무 여러 번 다시 실행했어요 (' + tag + ')');
        const env = GasEmu.makeEnv(store, { activeId, locked, selfUrl: o.selfUrl, ownerEmail: o.ownerEmail, fetchHook: o.fetchHook });
        let result, error = null;
        try {
          const pick = fac(...GAS_NAMES.map(n => env.globals[n]));
          if (o.before) o.before(pick, env);
          const f = pick(o.fn);
          if (typeof f !== 'function' || /_$/.test(o.fn)) throw new Error('Script function not found: ' + o.fn);
          result = f.apply(null, JSON.parse(JSON.stringify(o.args || [])));
          if (o.after) result = o.after(result, pick, env);
        } catch (e) {
          if (!(e instanceof GasEmu.Need)) error = e;
        }
        /* 모자란 것이 있었으면 (코드가 try/catch 로 삼켰어도) 채우고 처음부터 다시 */
        if (env.needs.length) {
          stat.restarts++;
          if (env.needs.some(n => n.kind === 'lock') && !locked) return { relock: true };
          const seen = new Set();
          for (const n of env.needs) { if (n.kind === 'lock') continue; const k = n.kind + '|' + n.key; if (seen.has(k)) continue; seen.add(k); await fill(api, n); }
          continue;
        }
        /* 오류가 나도 앱스크립트처럼 그때까지 쓴 건 남음 (예: 기록 탭). 다만 Need 가 아닌 진짜 오류만 */
        const ch = GasEmu.changes(env);
        const cm = await api.commit(ch, { locked });
        if (cm && cm.conflict) return { conflict: true };
        return { result, error, env, ch };
      }
    }

    let out;
    for (;;) {
      if (!locked) {
        await preload(db);
        out = await attempt(db);
        if (out.relock || out.conflict) { locked = true; stat.locked = true; if (out.conflict) conflictRetries++; store.sheets.clear(); store.index.clear(); store.cache.clear(); store.cacheMiss.clear(); continue; }
        break;
      } else {
        out = await db.locked(async tx => { await preload(tx); return attempt(tx); });
        if (out.conflict && conflictRetries++ < 3) { store.sheets.clear(); store.index.clear(); store.cache.clear(); store.cacheMiss.clear(); continue; }
        break;
      }
    }
    stat.ms = Date.now() - t0;
    { const L = learned.get(tag); if (L && db.saveLearned) { const n = L.sheets.size + L.index.size + L.cache.size; if (n !== L.saved) { L.saved = n; db.saveLearned(tag, { sheets: [...L.sheets], index: [...L.index], cache: [...L.cache] }).catch(() => { }); } } }
    return { result: out.result, error: out.error, after: out.env ? out.env.after : null, stat };
  }

  root.SuzukiRunner = { run, compile };
})(globalThis);
