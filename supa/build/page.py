#!/usr/bin/env python3
"""앱스크립트 화면(gas/camp/New.html)을 Supabase 서버를 부르는 보통 웹페이지로 만듦 (2026-11-30)

  python3 -I supa/build/page.py stg   → supa/pages/camp-new-stg.html
  python3 -I supa/build/page.py main  → supa/pages/camp-new.html

  · google.script.run 을 똑같이 흉내 내는 작은 스크립트를 맨 앞에 붙임 (화면 코드는 그대로)
  · 템플릿 칸 <?!= env ?> 은 ENV JSON 으로 채움
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TARGET = sys.argv[1] if len(sys.argv) > 1 else 'stg'
CFG = {
    'stg': {
        'api': 'https://ekgivuiyieecpwcvahaw.supabase.co/functions/v1/camp',
        'env': {'stg': True, 'share': 'https://app.suzukimusickorea.org/camp/new.html?test', 'as': '', 'mem': 'https://app.suzukimusickorea.org/member/index.html?test'},
        'out': 'camp-new-stg.html', 'dir': 'gas/camp', 'pages': [('New', 'camp-new-stg.html'), ('Admin', 'camp-admin-stg.html')],
    },
    'member-stg': {
        'api': 'https://ekgivuiyieecpwcvahaw.supabase.co/functions/v1/camp?app=member',
        'env': {},
        'dir': 'gas/member', 'pages': [('Teacher', 'member-stg.html'), ('Index', 'member-admin-stg.html')],
    },
}[TARGET]

SHIM = r"""<script>
/* google.script.run 흉내 — 같은 함수 이름 · 같은 인자로 Supabase 서버를 부름 (2026-11-30) */
(function(){
  var API = %(api)s;
  function call(fn, args, ok, bad, uo, tries){
    var body = JSON.stringify({ fn: fn, args: Array.prototype.slice.call(args).map(function(a){ return a === undefined ? null : a; }) });
    fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body })
      .then(function(r){ return r.json().catch(function(){ return { ok: false, e: { message: '서버 응답을 읽지 못했어요 (' + r.status + ')' } }; }).then(function(j){ j = j || {}; j.__st = r.status; return j; }); })
      .then(function(j){
        /* 서버가 잠깐 바빠서(5xx · 연결 모자람) 처리 못 했으면 조금 쉬었다 다시 — 접수는 reqId 로 두 번 안 들어감 */
        var busy = j && !j.ok && (j.__st >= 500 || j.code === 'WORKER_RESOURCE_LIMIT' || /BUSY|connection|too many clients/i.test((j.e && j.e.message) || j.message || ''));
        if (busy && (tries || 0) < 4) { setTimeout(function(){ call(fn, args, ok, bad, uo, (tries || 0) + 1); }, 500 + Math.random() * 1000 * ((tries || 0) + 1)); return; }
        if (j && j.ok) { if (ok) ok(j.r, uo); return; }
        var e = new Error((j && j.e && j.e.message) || (j && j.message) || '서버 오류'); e.name = 'ScriptError';
        if (bad) bad(e, uo); else console.error(e);
      })
      .catch(function(x){
        if ((tries || 0) < 2) { setTimeout(function(){ call(fn, args, ok, bad, uo, (tries || 0) + 1); }, 800 * ((tries || 0) + 1)); return; }
        var e = new Error('인터넷 연결을 확인해 주세요. (' + (x && x.message || x) + ')'); e.name = 'NetworkError';
        if (bad) bad(e, uo); else console.error(e);
      });
  }
  function runner(ok, bad, uo){
    return new Proxy({}, { get: function(t, name){
      if (name === 'withSuccessHandler') return function(f){ return runner(f, bad, uo); };
      if (name === 'withFailureHandler') return function(f){ return runner(ok, f, uo); };
      if (name === 'withUserObject') return function(o){ return runner(ok, bad, o); };
      if (typeof name !== 'string') return undefined;
      return function(){ call(name, arguments, ok, bad, uo); };
    }});
  }
  var q = {}; location.search.replace(/^\?/, '').split('&').forEach(function(p){ if (!p) return; var i = p.indexOf('='); q[decodeURIComponent(i < 0 ? p : p.slice(0, i))] = i < 0 ? '' : decodeURIComponent(p.slice(i + 1)); });
  window.google = window.google || {};
  window.google.script = {
    run: runner(null, null, undefined),
    history: { push: function(s, p, h){ try { history.pushState(s || null, '', h ? '#' + h : location.hash); } catch (e) {} }, replace: function(s, p, h){ try { history.replaceState(s || null, '', h ? '#' + h : location.hash); } catch (e) {} },
      setChangeHandler: function(f){ window.addEventListener('popstate', function(ev){ f({ state: ev.state, location: { parameter: q, hash: location.hash.slice(1) } }); }); } },
    url: { getLocation: function(f){ f({ parameter: q, parameters: Object.keys(q).reduce(function(o, k){ o[k] = [q[k]]; return o; }, {}), hash: location.hash.slice(1) }); } },
    host: { close: function(){}, setHeight: function(){}, setWidth: function(){}, editor: { focus: function(){} } }
  };
})();
</script>
"""

import re
def render(name, env):
    src = open(os.path.join(ROOT, CFG['dir'], name + '.html'), encoding='utf-8').read()
    src = re.sub(r"<\?!=\s*include\('(\w+)'\)\s*\?>", lambda m: open(os.path.join(ROOT, CFG['dir'], m.group(1) + '.html'), encoding='utf-8').read(), src)
    if '<?!= env ?>' in src:
        src = src.replace('<?!= env ?>', json.dumps(env, ensure_ascii=False).replace('/', '\\/'))
    if '<?' in src:
        raise SystemExit(name + ': 남은 템플릿 칸이 있어요: ' + src[src.index('<?'):src.index('<?') + 60])
    shim = SHIM % {'api': json.dumps(CFG['api'])}
    if re.search(r'<head[^>]*>', src[:2000], re.I):   # 이미 온전한 문서 (Admin)
        src = re.sub(r'(<head[^>]*>)', lambda m: m.group(1) + '\n' + shim, src, count=1, flags=re.I)
        return src.replace('<base target="_top">', '')
    return ('<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n' + shim + src + '\n</html>\n')

os.makedirs(os.path.join(ROOT, 'supa/pages'), exist_ok=True)
for name, out in CFG['pages']:
    page = render(name, CFG['env'])
    path = os.path.join(ROOT, 'supa/pages', out)
    open(path, 'w', encoding='utf-8').write(page)
    print(path, len(page))
