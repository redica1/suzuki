"""졸업연주 화면 만들기: python3 -I gas/recital/build.py <나올 폴더>
web/*.src.html 에 base.css · common.js · 공통 표(gas/common/UiLib.html)를 넣어 index.html · admin.html 로."""
import os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
read = lambda *p: open(os.path.join(here, *p), encoding='utf-8').read()
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for n in ('index', 'admin'):
    t = read('web', n + '.src.html').replace('/*BASE*/', read('web', 'base.css')).replace('/*COMMON*/', read('web', 'common.js'))
    t = t.replace('/*UILIB*/', re.sub(r'</?script>', '', read('..', 'common', 'UiLib.html')))
    open(os.path.join(out, n + '.html'), 'w', encoding='utf-8').write(t)
