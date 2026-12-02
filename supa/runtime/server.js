/* =====================================================================
 * 스즈키 캠프 — Edge Function 안의 실제 처리 (index.ts 가 깃허브에서 받아 돌림) · 2026-11-30
 *
 *  POST {fn, args}                → google.script.run 과 같음 (Code.js 의 그 함수 실행)
 *  POST ?jf=1 (제이폼 웹훅)        → Code.js doPost
 *  POST ?op=put|take|dump|tick|… → 구글 「다리」 앱스크립트용 (gs.config sync_key 로 확인)
 * ===================================================================== */
function makeServer(ctx) {
  'use strict';
  const { sql, REPO } = ctx;
  const SEP = '\u0000';
  const files = new Map();   // ref+path → { at, text }
  const sheetMem = new Map(); // ss·탭 → { rows, sid, rev } (이 인스턴스가 마지막으로 읽은 것)

  async function gh(ref, path) {
    const pinned = /^[0-9a-f]{7,40}$/.test(ref), k = ref + ':' + path, f = files.get(k);
    if (f && (pinned || Date.now() - f.at < 30000)) return f.text;
    const r = await fetch(REPO + ref + '/' + path + (pinned ? '' : '?t=' + Date.now()));
    if (r.status !== 200) { if (f) return f.text; throw new Error(path + ' 를 못 받았어요 (' + r.status + ')'); }
    const text = await r.text(); files.set(k, { at: Date.now(), text }); return text;
  }
  let rtTag = '';
  /* 앱: camp (기본) · member. 앱마다 시트 ID · 코드 파일이 다름 (설정 키 앞에 「member.」) */
  const appCfg = (c, app) => app === 'camp' ? { active: c.active_ss, path: c.code_path || 'gas/camp/Code.js' } : { active: c[app + '.active_ss'], path: c[app + '.code_path'] };
  async function boot(c, app) {
    const rref = c.runtime_ref || 'supa', cref = c.code_ref || rref;
    const emu = await gh(rref, 'supa/runtime/gasemu.js'), run = await gh(rref, 'supa/runtime/runner.js');
    const tag = emu.length + ':' + run.length + ':' + hash(emu + run);
    if (tag !== rtTag) { (0, eval)(emu); (0, eval)(run); rtTag = tag; }
    const ac = appCfg(c, app); if (!ac.active || !ac.path) throw new Error(app + ' 앱 설정이 없어요.');
    const code = await gh(cref, ac.path);
    return { code, codeTag: cref + ':' + code.length + ':' + hash(code) };
  }
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

  /* ---------------- DB 어댑터 ---------------- */
  class Conflict extends Error { }
  function adapter(q, ns) {
    ns = ns || '';   /* 앱마다 속성 · 캐시 이름 앞에 붙임 (캠프는 없음) */
    const pending = [];
    return {
      pending,
      async loadIndex(ids) {
        const out = new Map(); if (!ids.length) return out;
        const r = await q`select ss, name from gs.sheet where ss = any(${ids}) order by ss, pos, name`;
        for (const x of r) { if (!out.has(x.ss)) out.set(x.ss, []); out.get(x.ss).push(x.name); }
        return out;
      },
      async loadSheets(keys) {
        /* rev 만 먼저 보고, 이 인스턴스가 같은 rev 를 기억하면 그대로 씀 (큰 명단 탭을 매번 안 읽게) */
        const out = new Map(); if (!keys.length) return out;
        const ss = keys.map(k => k.split(SEP)[0]), nm = keys.map(k => k.split(SEP)[1]);
        const revs = await q`select s.ss, s.name, s.rev from gs.sheet s join unnest(${ss}::text[], ${nm}::text[]) as k(ss, name) on s.ss = k.ss and s.name = k.name`;
        const want = [];
        for (const x of revs) { const k = x.ss + SEP + x.name, c = sheetMem.get(k); if (c && c.rev === Number(x.rev)) out.set(k, c); else want.push(k); }
        if (want.length) {
          const s2 = want.map(k => k.split(SEP)[0]), n2 = want.map(k => k.split(SEP)[1]);
          const r = await q`select s.ss, s.name, s.sid, s.rev, s.rows from gs.sheet s join unnest(${s2}::text[], ${n2}::text[]) as k(ss, name) on s.ss = k.ss and s.name = k.name`;
          for (const x of r) { const k = x.ss + SEP + x.name, v = { rows: Array.isArray(x.rows) ? x.rows : [], sid: Number(x.sid), rev: Number(x.rev) }; out.set(k, v); sheetMem.set(k, v); }
        }
        return out;
      },
      async loadLearned(tag) { const r = await q`select v from gs.prop where k = ${'__learn:' + tag}`; try { return r.length ? JSON.parse(r[0].v) : null; } catch (e) { return null; } },
      async saveLearned(tag, o) { await sql`insert into gs.prop (k, v) values (${'__learn:' + tag}, ${JSON.stringify(o)}) on conflict (k) do update set v = excluded.v, updated_at = now()`; },
      async loadProps() {
        const r = ns ? await q`select k, v from gs.prop where k like ${ns + '%'} or k in ('MAIL_RELAY_URL', 'MAIL_RELAY_KEY', 'DRIVE_RELAY_URL', 'DRIVE_RELAY_KEY')` : await q`select k, v from gs.prop where k not like '\_\_learn:%' and k !~ '^[a-z]+:'`;
        const m = new Map(); for (const x of r) m.set(ns && x.k.indexOf(ns) === 0 ? x.k.slice(ns.length) : x.k, x.v); return m; },
      /* 12-01 오늘(서울) 보낸 · 못 보낸 메일 수 — 캠프 · 회원관리가 같은 「협회 메일 보내기」 계정을 씀 */
      async mailStat() {
        const r = await q`select count(*) filter (where status = 'sent')::int as sent, count(*) filter (where status <> 'sent')::int as fail from gs.outbox where kind = 'mail' and sent_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')`;
        let limit = 1500; try { const l = await q`select v from gs.prop where k = 'MAIL_DAILY_LIMIT'`; if (l[0] && +String(l[0].v).replace(/\D/g, '') > 0) limit = +String(l[0].v).replace(/\D/g, ''); } catch (e) { }
        return { sent: (r[0] || {}).sent || 0, fail: (r[0] || {}).fail || 0, limit };
      },
      async loadCache(keys) {
        const m = new Map(); if (!keys.length) return m;
        const r = await q`select k, v, (extract(epoch from exp) * 1000)::bigint as e from gs.cache where k = any(${keys.map(k => ns + k)}) and exp > now()`;
        for (const x of r) m.set(x.k.slice(ns.length), { val: x.v, exp: Number(x.e) });
        return m;
      },
      async commit(ch, o) {
        const empty = !ch.sheets.length && !ch.deleted.length && !ch.props.length && !ch.cache.length && !(ch.appends || []).length;   /* 쓰는 게 없으면 읽기 확인도 필요 없음 */
        if (empty) return {};
        const done = [];
        const work = async t => {
          if (ch.reads && ch.reads.length && (ch.sheets.length || ch.deleted.length || ch.props.length)) {   /* 읽기만 한 탭도 그새 바뀌었으면 충돌 (잠금 없이 돌린 결과를 믿을 수 없음) */
            const ss = ch.reads.map(x => x.ss), nm = ch.reads.map(x => x.name);
            const r = await t`select s.ss, s.name, s.rev from gs.sheet s join unnest(${ss}::text[], ${nm}::text[]) as k(ss, name) on s.ss = k.ss and s.name = k.name for share of s`;
            const m = new Map(r.map(x => [x.ss + SEP + x.name, Number(x.rev)]));
            for (const x of ch.reads) if (m.get(x.ss + SEP + x.name) !== Number(x.rev)) throw new Conflict('read ' + x.name);
          }
          for (const s of ch.sheets) {
            if (s.isNew) {
              const r = await t`insert into gs.sheet (ss, name, sid, pos, rows, rev) values (${s.ss}, ${s.name}, ${s.sid}, (select coalesce(max(pos), 0) + 1 from gs.sheet where ss = ${s.ss}), ${t.json(s.rows)}, 1) on conflict do nothing returning rev`;
              if (!r.length) throw new Conflict('new ' + s.name);
            } else {
              const r = await t`update gs.sheet set rows = ${t.json(s.rows)}, rev = rev + 1, updated_at = now() where ss = ${s.ss} and name = ${s.name} and rev = ${s.rev} returning rev`;
              if (!r.length) throw new Conflict(s.name);
              done.push([s.ss + SEP + s.name, { rows: s.rows, sid: s.sid, rev: Number(r[0].rev) }]);
            }
          }
          for (const a of ch.appends || []) await t`update gs.sheet set rows = rows || ${t.json(a.rows)}, rev = rev + 1, updated_at = now() where ss = ${a.ss} and name = ${a.name}`;   /* 덧붙이기만: rev 확인 없이 끝에 붙임 */
          for (const d of ch.deleted) await t`delete from gs.sheet where ss = ${d.ss} and name = ${d.name}`;
          for (const p0 of ch.props) { const p = { k: (/^(MAIL|DRIVE)_RELAY_/.test(p0.k) ? '' : ns) + p0.k, v: p0.v }; if (p.v == null) await t`delete from gs.prop where k = ${p.k}`; else await t`insert into gs.prop (k, v) values (${p.k}, ${p.v}) on conflict (k) do update set v = excluded.v, updated_at = now()`; }
          for (const c0 of ch.cache) { const c = Object.assign({}, c0, { k: ns + c0.k }); if (c.v == null) await t`delete from gs.cache where k = ${c.k}`; else await t`insert into gs.cache (k, v, exp) values (${c.k}, ${c.v}, to_timestamp(${c.exp / 1000})) on conflict (k) do update set v = excluded.v, exp = excluded.exp`; }
        };
        try {
          if (o && o.locked) await work(q); else await sql.begin(work);
          if (o && o.locked) pending.push(...done); else done.forEach(([k, v]) => sheetMem.set(k, v));   /* 잠금 모드는 트랜잭션이 끝난 뒤에 기억 */
          return {};
        } catch (e) { if (e instanceof Conflict) return { conflict: true, what: e.message }; throw e; }
      },
      /* 잠금: 기다리는 동안 DB 연결을 붙잡지 않게 「잡아 보고 안 되면 잠깐 쉬었다 다시」 (풀러 연결 수가 적어서) */
      async locked(cb) {
        const BUSY = {}, t0 = Date.now();
        for (let k = 0; ; k++) {
          let a; const r = await sql.begin(async tx => { const g = await tx`select pg_try_advisory_xact_lock(70017001) as ok`; if (!g[0].ok) return BUSY; a = adapter(tx, ns); return cb(a); });
          if (r !== BUSY) { if (a) a.pending.forEach(([k2, v]) => sheetMem.set(k2, v)); return r; }
          if (Date.now() - t0 > 30000) throw new Error('BUSY');
          await new Promise(res => setTimeout(res, 20 + Math.random() * Math.min(200, 20 + k * 15)));
        }
      },
    };
  }
  const dbs = {}; const dbOf = app => dbs[app] || (dbs[app] = adapter(sql, app === 'camp' ? '' : app + ':'));

  /* ---------------- 실행 ---------------- */
  async function exec(c, fn, args, extra, app) {
    app = /^[a-z]+$/.test(app || '') ? app : 'camp';
    const b = await boot(c, app), ac = appCfg(c, app), db = dbOf(app);
    const t0 = Date.now();
    let out;
    try {
      /* DB 연결이 잠깐 모자라면(동시 접속이 몰릴 때) 조금 기다렸다 다시 — 저장 전 단계라 다시 해도 안전 */
      for (let k = 0; ; k++) {
        try { out = await globalThis.SuzukiRunner.run(Object.assign({ code: b.code, codeTag: b.codeTag, activeId: ac.active, fn, args, db, tag: app + ':' + fn, selfUrl: c.self_url || '' }, extra || {})); break; }
        catch (e) { const m = String(e && (e.code || '') + ' ' + (e.message || e)); if (k < 4 && /53300|connection slots|too many clients|ECONNRESET|CONNECTION_CLOSED|CONNECT_TIMEOUT|terminat/i.test(m)) { await new Promise(r => setTimeout(r, 300 + Math.random() * 700 * (k + 1))); continue; } throw e; }
      }
    } catch (e) {
      logRun(app + ':' + fn, Date.now() - t0, false, 0, false, String(e && e.stack || e));
      throw e;
    }
    const err = out.error;
    logRun(app + ':' + fn, out.stat.ms, !err, out.stat.restarts, out.stat.locked, err ? String(err && err.message || err).slice(0, 500) : '');
    if (out.after) await afterWork(out.after, ac.active);
    return out;
  }
  function logRun(fn, ms, ok, restarts, locked, err) { sql`insert into gs.runlog (fn, ms, ok, restarts, locked, err) values (${fn}, ${ms}, ${ok}, ${restarts}, ${locked}, ${err})`.catch(() => { }); }
  /* 저장이 끝난 뒤: 메일 · 바깥 POST 보내기
   *  · MailApp 으로 보낸 메일도 「협회 메일 보내기」(MAIL_RELAY_URL · KEY)로 보냄
   *  · 대신 보내기가 실패하면 그 앱 시트 「못 보낸 메일」에 남김 → 관리자 한눈에서 다시 보내기 (앱스크립트 때와 같은 자리) */
  async function afterWork(a, activeId) {
    if (!a.mails.length && !a.posts.length) return;
    const pr = await sql`select k, v from gs.prop where k in ('MAIL_RELAY_URL', 'MAIL_RELAY_KEY')`; const P = {}; pr.forEach(x => P[x.k] = String(x.v || '').trim());
    const fails = [];
    for (const m of a.mails) {
      const mail = { to: String(m.to || ''), subject: String(m.subject || '').slice(0, 250), body: String(m.body || m.htmlBody || ''), name: m.name || '한국스즈키음악협회' };
      let status = 'fail', note = '대신 보내기 설정 없음 (MAIL_RELAY_URL · KEY)';
      if (P.MAIL_RELAY_URL && P.MAIL_RELAY_KEY) {
        try { const r = await fetch(P.MAIL_RELAY_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: P.MAIL_RELAY_KEY, op: 'send', mail }), redirect: 'follow' }); const t = await r.text(); let o = {}; try { o = JSON.parse(t); } catch (e) { } if (o.ok) { status = 'sent'; note = ''; } else note = '대신 보내기: ' + (o.msg || r.status + ' ' + t.slice(0, 120)); }
        catch (e) { note = '대신 보내기: ' + String(e && e.message || e).slice(0, 200); }
      }
      await sql`insert into gs.outbox (kind, body, status, note, tries, sent_at) values ('mail', ${sql.json(mail)}, ${status}, ${note}, 1, now())`;
      if (status !== 'sent') fails.push({ mail, note });
    }
    for (const p of a.posts) {
      let status = 'sent', note = '';
      try { const o = p.o || {}; const r = await fetch(p.url, { method: String(o.method || 'post').toUpperCase(), headers: Object.assign({ 'content-type': o.contentType || 'application/x-www-form-urlencoded' }, o.headers || {}), body: typeof o.payload === 'string' ? o.payload : new URLSearchParams(o.payload || {}).toString(), redirect: 'follow' }); const t = await r.text(); note = r.status + ' ' + t.slice(0, 300); if (r.status >= 300) status = 'fail';
        if (P.MAIL_RELAY_URL && p.url === P.MAIL_RELAY_URL) { let j = {}; try { j = JSON.parse(t); } catch (e) { } if (!j.ok) status = 'fail'; } }
      catch (e) { status = 'fail'; note = String(e && e.message || e).slice(0, 300); }
      const body = Object.assign({}, p, { o: Object.assign({}, p.o, { payload: maskKey(p.o && p.o.payload) }) });
      await sql`insert into gs.outbox (kind, body, status, note, tries, sent_at) values ('post', ${sql.json(body)}, ${status}, ${note}, 1, now())`;
      if (status !== 'sent' && P.MAIL_RELAY_URL && p.url === P.MAIL_RELAY_URL) { let pl = {}; try { pl = JSON.parse(p.o.payload); } catch (e) { } if (pl.mail) fails.push({ mail: pl.mail, note: '대신 보내기: ' + note }); }
    }
    if (fails.length && activeId) {   /* 「못 보낸 메일」 탭이 있으면 끝에 붙임 (캠프 관리자 「다시 보내기」가 읽는 자리) */
      const at = new Date(Date.now() + 9 * 3600000).toISOString().replace('T', ' ').slice(0, 19);
      const rows = fails.map(f => [at, '메일', f.mail.to, f.mail.subject, f.mail.body, f.mail.name || '', String(f.note).slice(0, 300), '']);
      try { await sql`update gs.sheet set rows = rows || ${sql.json(rows)}, rev = rev + 1, updated_at = now() where ss = ${activeId} and name = '못 보낸 메일'`; } catch (e) { }
    }
  }
  const maskKey = s => typeof s === 'string' ? s.replace(/"key":"[^"]*"/, '"key":"***"') : s;

  /* ---------------- 구글 다리 ---------------- */
  async function bridge(op, p, c) {
    if (!c.sync_key || p.key !== c.sync_key) return { ok: false, msg: 'key' };
    if (op === 'put') {   // 구글 → 여기 (탭 통째로)
      const ss = String(p.ss || ''); if (!ss) return { ok: false, msg: 'ss' };
      let n = 0;
      await sql.begin(async t => {
        if (p.file != null) await t`insert into gs.file (ss, name) values (${ss}, ${String(p.file)}) on conflict (ss) do update set name = excluded.name, updated_at = now()`;
        for (const tab of p.tabs || []) {
          await t`insert into gs.sheet (ss, name, sid, pos, rows, rev, src) values (${ss}, ${tab.name}, ${tab.sid || 0}, ${tab.pos || 0}, ${t.json(tab.rows || [])}, 1, 'google')
                  on conflict (ss, name) do update set rows = excluded.rows, sid = excluded.sid, pos = excluded.pos, rev = gs.sheet.rev + 1, src = 'google', updated_at = now()`;
          n++;
        }
        if (p.only) await t`delete from gs.sheet where ss = ${ss} and not (name = any(${(p.tabs || []).map(x => x.name)}))`;
      });
      return { ok: true, n };
    }
    if (op === 'take') {  // 여기서 쌓인 줄을 구글로 가져가고 비움 (머리글은 남김)
      const ss = String(p.ss), name = String(p.name);
      return sql.begin(async t => {
        await t`select pg_advisory_xact_lock(70017001)`;
        const r = await t`select rows from gs.sheet where ss = ${ss} and name = ${name}`;
        if (!r.length) return { ok: true, rows: [] };
        const rows = r[0].rows || [];
        if (rows.length > 1) await t`update gs.sheet set rows = ${t.json(rows.slice(0, 1))}, rev = rev + 1, updated_at = now() where ss = ${ss} and name = ${name}`;
        return { ok: true, head: rows[0] || [], rows: rows.slice(1) };
      });
    }
    if (op === 'dump') {  // 여기 → 구글 (보기용 사본)
      const ss = String(p.ss);
      const r = p.names ? await sql`select name, sid, pos, rev, rows from gs.sheet where ss = ${ss} and name = any(${p.names}) order by pos` : await sql`select name, sid, pos, rev, rows from gs.sheet where ss = ${ss} order by pos`;
      return { ok: true, tabs: r.map(x => ({ name: x.name, sid: Number(x.sid), pos: x.pos, rev: Number(x.rev), rows: x.rows })) };
    }
    if (op === 'revs') { const r = await sql`select ss, name, rev, src from gs.sheet order by ss, pos`; return { ok: true, tabs: r }; }
    if (op === 'prop') {   // 스크립트 속성 넣기 (메일 대신 보내기 주소 · 키 등)
      const pre = p.app && p.app !== 'camp' ? p.app + ':' : '';
      for (const k0 of Object.keys(p.props || {})) { const v = p.props[k0], k = (/^(MAIL|DRIVE)_RELAY_/.test(k0) ? '' : pre) + k0; if (v == null || v === '') await sql`delete from gs.prop where k = ${k}`; else await sql`insert into gs.prop (k, v) values (${k}, ${String(v)}) on conflict (k) do update set v = excluded.v, updated_at = now()`; }
      return { ok: true };
    }
    if (op === 'tick') {   // 시간 트리거 대신 (예: memberSyncTick)
      const res = {};
      for (const fn of p.fns || []) { try { const o = await exec(c, fn, p.args || [], null, p.app); res[fn] = o.error ? { err: String(o.error.message || o.error) } : { ok: true, ms: o.stat.ms }; } catch (e) { res[fn] = { err: String(e.message || e) }; } }
      return { ok: true, res };
    }
    if (op === 'run') { const o = await exec(c, p.fn, p.args || [], null, p.app); return { ok: !o.error, r: o.result, e: o.error ? String(o.error.message || o.error) : '', stat: o.stat }; }
    if (op === 'log') { const r = await sql`select at, fn, ms, ok, restarts, locked, err from gs.runlog order by id desc limit ${Math.min(+p.n || 50, 500)}`; return { ok: true, rows: r }; }
    return { ok: false, msg: 'op' };
  }

  /* ---------------- HTTP ---------------- */
  const json = (o, st) => new Response(JSON.stringify(o, (k, v) => v === undefined ? null : v), { status: st || 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
  async function handle(req, c) {
    const url = new URL(req.url), q = Object.fromEntries(url.searchParams);
    if (req.method === 'GET') {
      if (q.ping) return json({ ok: true, at: new Date().toISOString(), runtime: c.runtime_ref || 'supa', code: c.code_ref || '' });
      if (q.page === 'songs' && !q.app) {   // 11-30 공개 곡 목록 camp/songs.html — 캠프 doGet 중 ?page=songs (JSON · 개인정보 없음) 만 엶
        const e = { parameter: { page: 'songs' }, parameters: { page: ['songs'] }, queryString: 'page=songs' };
        const o = await exec(c, 'doGet', [e], null, '');
        if (o.error) return json({ ok: false, msg: String(o.error.message || o.error) }, 500);
        const r = o.result; return new Response(r && r._text != null ? r._text : JSON.stringify(r), { headers: { 'content-type': (r && r._mime) || 'application/json', 'cache-control': 'public, max-age=60' } });
      }
      return json({ ok: true, msg: 'POST only' });
    }
    if (q.op) { let p = {}; try { p = await req.json(); } catch (e) { } return json(await bridge(q.op, p, c)); }
    if (q.jf || q.gas) {   // 제이폼 웹훅 · 앱스크립트 웹앱 POST 와 같은 입구 → Code.js doPost(e)
      const ct = req.headers.get('content-type') || '';
      const raw = await req.text();
      const param = Object.assign({}, q);
      if (/multipart\/form-data/.test(ct)) { try { const fd = await new Response(raw, { headers: { 'content-type': ct } }).formData(); for (const [k, v] of fd.entries()) if (typeof v === 'string') param[k] = v; } catch (e) { } }
      else if (/x-www-form-urlencoded/.test(ct)) { for (const [k, v] of new URLSearchParams(raw)) param[k] = v; }
      const parameters = {}; Object.keys(param).forEach(k => parameters[k] = [param[k]]);
      const e = { parameter: param, parameters, postData: { contents: raw, type: ct, length: raw.length }, contentLength: raw.length, queryString: url.search.slice(1) };
      const o = await exec(c, 'doPost', [e], null, q.app);
      if (o.error) return json({ ok: false, msg: String(o.error.message || o.error) }, 500);
      const r = o.result; return new Response(r && r._text != null ? r._text : JSON.stringify(r), { headers: { 'content-type': (r && r._mime) || 'application/json' } });
    }
    let body; try { body = await req.json(); } catch (e) { return json({ ok: false, e: { message: '요청을 읽지 못했어요.' } }, 400); }
    const fn = String(body.fn || ''), args = Array.isArray(body.args) ? body.args : [];
    if (!/^[A-Za-z][\w$]*$/.test(fn) || /_$/.test(fn) || /^(doGet|doPost|setup|setupTrigger)$/.test(fn)) return json({ ok: false, e: { message: 'Script function not found: ' + fn } });
    const o = await exec(c, fn, args, null, q.app || body.app);
    if (o.error) return json({ ok: false, e: { message: String(o.error && o.error.message || o.error) } });
    return json({ ok: true, r: o.result });
  }
  return { handle };
}
