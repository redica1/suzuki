"""졸업연주 화면 만들기: python3 -I gas/recital/build.py <나올 폴더>
web/*.src.html 에 base.css · common.js · 화면별 조각 · 공통 표(gas/common/UiLib.html)를 넣어 index · admin · parent.html 로.
art.js · order.js · stage.js · stage3d.js · guide/*.png 는 그대로 main 의 recital/ 에 복사."""
import os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
read = lambda *p: open(os.path.join(here, *p), encoding='utf-8').read()
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for n in ('index', 'admin', 'parent'):
    t = read('web', n + '.src.html')
    for k, f in (('BASE', 'base.css'), ('COMMON', 'common.js'), ('TEACH2', 'teach2.js'), ('TEACH3', 'teach3.js'), ('ADMIN2CSS', 'admin2.css'), ('ADMIN2', 'admin2.js'), ('ADMIN3', 'admin3.js'), ('ADMIN4', 'admin4.js'), ('ADMIN5', 'admin5.js')):
        t = t.replace('/*' + k + '*/', read('web', f))
    t = t.replace('/*UILIB*/', re.sub(r'</?script>', '', read('..', 'common', 'UiLib.html')))
    open(os.path.join(out, n + '.html'), 'w', encoding='utf-8').write(t)
