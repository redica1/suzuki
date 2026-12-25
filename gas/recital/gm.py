"""공문 보기 화면(web/gm.html) 만들기: python3 -I gas/recital/gm.py <회원관리 관리자 화면 member/s/admin.html> gas/recital/web/gm.html
공문은 회원관리에서만 만들고 발행함. 졸업연주는 불러와서 보기 · 인쇄만. 그리는 함수(gm*)와 공통 도구(DocLib)를 회원관리 화면에서 그대로 떼어 옴 → 회원관리 공문 모양이 바뀌면 이 파일을 다시 돌릴 것."""
import re, sys
t = open(sys.argv[1], encoding='utf-8').read()
def fn(n):
    i = t.index('function ' + n + '('); j = re.compile(r'\n(?=(?:function |var |/\*|const |let |document\.|window\.|UI\.))').search(t, i).start(); return t[i:j]
def var(n):
    i = t.index('var ' + n + '='); return t[i:t.index('\n', i)]
lib = open(sys.argv[1].rsplit('/', 1)[0] + '/admin.html', encoding='utf-8').read()
a = t.index('/* 공문 편집 라이브러리'); b = t.index('</script>', a); lib = t[a:b]
css = '\n'.join(m for m in re.findall(r'<style[^>]*>(.*?)</style>', t[:t.index('/* 공문 편집 라이브러리')], re.S) if '.dp{' in m or '.dp ' in m)
js = '\n'.join([var('GM_VALS'), var('GM_MG'), var('GM_HD')] + [fn(n) for n in ('gmPt', 'gmMd', 'gmHs', 'gmLw', 'gmFileT', 'gmMg', 'gmFmt', 'gmHtml', 'gmHtml0', 'gmTitle', 'gmHd')])
logo = re.search(r"LOGO='(data:image/[^']+)'", t).group(1)   # 회원관리 앱 로고 = 공문 위 로고(L1)
js += "\nUI.DOCIMG.L1='" + logo + "';"
open(sys.argv[2], 'w', encoding='utf-8').write('''<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>공문</title>
<!-- 졸업연주 · 공문 보기 (만드는 법: gas/recital/gm.py). 자료는 연 화면(admin.html)이 postMessage 로 보냄 -->
<style>''' + css + '''</style>
<style>html,body{margin:0;background:#dfe4e6!important;overflow:auto!important;height:auto!important}.page{width:210mm;margin:14px auto 40px;background:#fff;box-shadow:0 2px 16px rgba(0,0,0,.22)}.tb{position:sticky;top:0;z-index:5;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;padding:10px;background:#8a2140;color:#fff;font:15px "Noto Sans KR",sans-serif}.tb button{font:inherit;font-weight:700;padding:6px 16px;border:0;border-radius:8px;background:#fff;color:#8a2140;cursor:pointer}.in .tb{display:none}
@media print{.tb{display:none!important}html,body{background:#fff!important}.page{box-shadow:none;margin:0;zoom:1!important}.dp{min-height:0!important;padding-top:0!important;padding-bottom:0!important}}</style></head>
<body><div class="tb"><b id="ti"></b><button onclick="print()">PDF 받기 (인쇄)</button><button id="jp">JPG 받기</button></div><div class="page" id="pg"></div>
<script>var esc=function(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})},UI=window.UI={},GM_CC=null,GM_V={},toast=function(){},gmCampOf=function(){return null},gcFeeTable=function(){return ''},gcVals=function(){return {}};</script>
<script>''' + lib + '''</script>
<script>''' + js + '''
var inn=window.parent!==window,host=inn?window.parent:window.opener,pg=document.getElementById('pg');if(inn)document.documentElement.className='in';
function fitw(){pg.style.zoom=Math.min(1,(innerWidth-8)/(pg.offsetWidth||794)*(+pg.style.zoom||1))}
addEventListener('message',function(e){if(e.origin!==location.origin||!e.data||!e.data.gm)return;var d=e.data.gm,c=d['내용']||{},M=gmMg(d),h;UI.docImgLoad(e.data.imgs||[]);
  var l=document.createElement('link');l.rel='stylesheet';l.href=UI.docFontUrl;document.head.appendChild(l);
  if(c.html){var s=document.createElement('style');s.textContent=c.css||'';document.head.appendChild(s);h=UI.docImgFill(c.html)}else h=gmHtml(d);
  var p=document.createElement('style');p.textContent='@page{size:A4;margin:'+M.t+'mm 0 '+M.b+'mm}';document.head.appendChild(p);pg.innerHTML=h;var T=gmFileT(d['제목']);document.title=T;document.getElementById('ti').textContent=T;
  var P=297-M.t-M.b,f=function(o){var dp=pg.querySelector('.dp'),z=dp&&dp.querySelector('.fitc');if(dp&&UI.docFoot)UI.docFoot(dp,o,P,P,z&&parseFloat(z.style.zoom)||1)},go=function(){pg.style.zoom=1;f(M.t);fitw()};
  (document.fonts&&document.fonts.ready||Promise.resolve()).then(go);addEventListener('beforeprint',function(){f(0)});addEventListener('afterprint',go);
  document.getElementById('jp').onclick=function(){var b=this,x=b.textContent;b.disabled=true;b.textContent='그림 만드는 중…';UI.docJpg(pg.querySelector('.dp').outerHTML,{t:M.t,b:M.b,l:M.l,r:M.r,name:T}).catch(function(e){alert(e.message)}).then(function(){b.disabled=false;b.textContent=x})}});
if(host)host.postMessage({gmReady:1},location.origin);</script></body></html>
''')
