"""졸업연주 화면 만들기: python3 -I gas/recital/build.py <나올 폴더> [<이미 올라간 폴더>]
두 번째 폴더(메인 = main 가지 recital/, STG = recital/s-test/)를 꼭 줄 것. 안 주면 관리자가 고친 공유 미리보기가 처음 값으로 돌아감.
web/*.src.html 에 base.css · common.js · 화면별 조각 · 공통 표(gas/common/UiLib.html)를 넣어 index · admin · parent.html 로.
art.js · order.js · stage.js · stage3d.js · gm.html(공문 보기, gm.py 로 만듦) · guide/*.png 는 그대로 같이 복사.
올리는 곳: 새로 만든 화면은 main 가지 recital/s-test/ (STG, ?test). 확인 뒤 메인은 s-test 의 파일을 recital/ 로 복사. 두 곳의 파일은 같고, 화면 맨 위 스크립트가 주소에 맞는 폴더로 보냄."""
import os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
read = lambda *p: open(os.path.join(here, *p), encoding='utf-8').read()
out = sys.argv[1]
keep = sys.argv[2] if len(sys.argv) > 2 else ''   # 이미 올라간 폴더: 관리자가 「공유 미리보기」에서 고친 <!--OG--> 묶음을 이어받음
OG = re.compile(r'<!--OG-->.*?<!--/OG-->', re.S)
os.makedirs(out, exist_ok=True)
for n in ('index', 'admin', 'parent'):
    t = read('web', n + '.src.html')
    for k, f in (('BASE', 'base.css'), ('COMMON', 'common.js'), ('TEACH2', 'teach2.js'), ('TEACH3', 'teach3.js'), ('ADMIN2CSS', 'admin2.css'), ('ADMIN2', 'admin2.js'), ('ADMIN3', 'admin3.js'), ('ADMIN4', 'admin4.js'), ('ADMIN5', 'admin5.js'), ('ADMIN6', 'admin6.js'), ('ADMIN7', 'admin7.js'), ('ADMIN8', 'admin8.js'), ('ADMIN9CSS', 'admin9.css'), ('ADMIN9', 'admin9.js'), ('TEACH4', 'teach4.js')):
        t = t.replace('/*' + k + '*/', read('web', f))
    t = t.replace('/*UILIB*/', re.sub(r'</?script>', '', read('..', 'common', 'UiLib.html')))
    p = os.path.join(keep, n + '.html') if keep else ''
    m = OG.search(open(p, encoding='utf-8').read()) if p and os.path.exists(p) else None
    if m: t = OG.sub(lambda _: m.group(0), t, count=1)
    open(os.path.join(out, n + '.html'), 'w', encoding='utf-8').write(t)
