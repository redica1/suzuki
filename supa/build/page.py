#!/usr/bin/env python3
"""앱스크립트 화면을 Supabase 서버를 부르는 보통 웹페이지로 만듦 (2026-11-30)

  python3 -I supa/build/page.py   → supa/pages/camp/*.html · supa/pages/member/*.html
     (한 파일이 주소에 ?test 가 있으면 STG 서버, 없으면 메인 서버를 부름 — 지금 공개 주소들과 같은 규칙)

  · google.script.run 을 똑같이 흉내 내는 작은 스크립트를 맨 앞에 붙임 (화면 코드는 그대로)
  · 템플릿 칸: include('X') 는 그 파일 내용, env 는 STG/메인 ENV
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
STG_API = 'https://ekgivuiyieecpwcvahaw.supabase.co/functions/v1/camp'
MAIN_API = 'https://qpwetxotaremspjmskbs.supabase.co/functions/v1/camp'
SITE = 'https://app.suzukimusickorea.org'

APPS = {
    'camp': {
        'dir': 'gas/camp', 'app': '',
        'pages': [('New', 'new.html'), ('Admin', 'admin.html'), ('Parent', 'parent.html'), ('Intl', 'intl.html'), ('Find', 'find.html'), ('Meal', 'meal.html'), ('Index', 'old.html')],
        'env': {
            'stg': {'stg': True, 'share': SITE + '/camp/new.html?test', 'as': '', 'mem': SITE + '/member/index.html?test'},
            'main': {'stg': False, 'share': SITE + '/camp/new.html', 'as': '', 'mem': SITE + '/member/index.html'},
        },
    },
    'member': {
        'dir': 'gas/member', 'app': 'member',
        'pages': [('Teacher', 'index.html'), ('Index', 'admin.html')],
        'env': {'stg': {}, 'main': {}},
    },
}

SHIM = r"""<script>
/* google.script.run 흉내 — 같은 함수 이름 · 같은 인자로 Supabase 서버를 부름 (2026-11-30)
 * 주소에 ?test 가 있으면 STG 서버, 없으면 메인 서버 (공개 주소 규칙과 같음) */
(function(){
  var T = /[?&]test\b/i.test(location.search);
  var API = (T ? %(stg)s : %(main)s) + %(app)s;
  window.__SUPA_STG = T;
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


def render(A, name):
    d = os.path.join(ROOT, A['dir'])
    src = open(os.path.join(d, name + '.html'), encoding='utf-8').read()
    src = re.sub(r"<\?!=\s*include\('(\w+)'\)\s*\?>", lambda m: open(os.path.join(d, m.group(1) + '.html'), encoding='utf-8').read(), src)
    if '<?!= env ?>' in src:
        js = lambda o: json.dumps(o, ensure_ascii=False).replace('/', '\\/')
        src = src.replace('<?!= env ?>', '(/[?&]test\\b/i.test(location.search)?' + js(A['env']['stg']) + ':' + js(A['env']['main']) + ')')
    if name == 'Index' and A['dir'] == 'gas/camp':   # 11-30 옛 접수 화면: 템플릿 값은 서버 oldBoot 에서 (페이지 열 때 한 번 · 동기)
        M = [('shareUrl', '__B.share'), ('loginPw', '__B.loginPw'), ('memberUrl', '__B.memberUrl'), ('newUi', 'false'), ('testNames', '__B.testNames'), ('testLogin', '__B.testLogin'), ('campJson', '__B.camp')]
        def tpl(m):
            for k, v in M:
                if k in m.group(1): return v
            raise SystemExit('Index: 모르는 템플릿 칸 ' + m.group(1)[:60])
        src = re.sub(r"<\?!=(?!\s*include)(.*?)\?>", tpl, src, flags=re.S)
        boot = ('<script>var __B=(function(){var T=/[?&]test\\b/i.test(location.search),U=(T?' + json.dumps(STG_API) + ':' + json.dumps(MAIN_API) + '),o={camp:null,loginPw:"",memberUrl:"",testLogin:"",testNames:""};'
                'try{var x=new XMLHttpRequest();x.open("POST",U,false);x.setRequestHeader("content-type","application/json");x.send(JSON.stringify({fn:"oldBoot",args:[]}));var r=JSON.parse(x.responseText);if(r&&r.ok&&r.r)o=r.r}catch(e){}'
                'o.share=location.origin+"/camp/"+(T?"?test":"");return o})();</script>')
        src = re.sub(r'(<head[^>]*>)', lambda m: m.group(1) + '\n' + boot, src, count=1, flags=re.I) if re.search(r'<head[^>]*>', src[:3000], re.I) else boot + src
    if '<?' in src:
        raise SystemExit(name + ': 남은 템플릿 칸이 있어요: ' + src[src.index('<?'):src.index('<?') + 60])
    shim = SHIM % {'stg': json.dumps(STG_API), 'main': json.dumps(MAIN_API), 'app': json.dumps('?app=' + A['app'] if A['app'] else '')}
    if re.search(r'<head[^>]*>', src[:3000], re.I):   # 이미 온전한 문서
        src = re.sub(r'(<head[^>]*>)', lambda m: m.group(1) + '\n' + shim, src, count=1, flags=re.I)
        return src.replace('<base target="_top">', '')
    return ('<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n' + shim + src + '\n</html>\n')


# 12-22 다크모드: 머리 스타일 바로 뒤에 dark.js (supa/build/dark.js). 종이 미리보기(책자 · 공문 · 명찰)는 흰색 그대로
DARK_PAPER = {'camp/admin.html': '.bls,.dp,.bk,.mt,.mpg,.ntsheet,.ptsheet,.pvwrap,#docPrintRoot,.dkpaper', 'member/admin.html': '.dp,#docPrintRoot'}


def dark(key, s):
    i = 0
    for m in re.finditer(r'<script[^>]*>.*?</script>|</style>|<body|</head>', s, re.S):
        if m[0] == '</style>': i = m.end()
        elif m[0] in ('<body', '</head>'): break
        elif i and len(m[0]) > 20000: break
    if not i: raise SystemExit(key + ': dark.js 넣을 자리를 못 찾았어요')
    p = DARK_PAPER.get(key)
    return s[:i] + (f'<script>window.DK_PAPER={p!r}</script>' if p else '') + '<script src="dark.js"></script>' + s[i:]


for key, A in APPS.items():
    outdir = os.path.join(ROOT, 'supa/pages', key)
    os.makedirs(outdir, exist_ok=True)
    for name, out in A['pages']:
        page = render(A, name)
        if out != 'old.html': page = dark(key + '/' + out, page)
        open(os.path.join(outdir, out), 'w', encoding='utf-8').write(page)
        print(key + '/' + out, len(page))
