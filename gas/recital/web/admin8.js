/* ---------- 관리자: 공문 불러오기 · 인쇄 명단 · 팜플릿 (admin8.js, 12-25) ---------- */
/* 공문: 회원관리 「공문」에서 만든 것을 골라 불러와 보기만 함. 그리기 = gm.html (회원관리와 같은 모양) */
let GML = null, GMA = false, GMD = null;
const gmUrl = () => location.pathname.replace(/[^/]*$/, '') + 'gm.html';
async function gmLoad(s) { try { if (!GML) GML = (await call('aGmList', TOK)).list; if (s.gm && (!GMD || GMD.id !== s.gm.id)) { const r = await call('aGmGet', TOK, s.gm.id); GMD = { id: s.gm.id, doc: r.doc, imgs: r.imgs }; } } catch (e) { GML = GML || []; if (s.gm && (!GMD || GMD.id !== s.gm.id)) GMD = { id: s.gm.id, err: e.message }; toast(e.message); } if (T === 'gm') render(); }
addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.gmReady && GMD && GMD.doc) e.source.postMessage({ gm: GMD.doc, imgs: GMD.imgs }, location.origin); });
function vGmr(s) { if (!GML || (s.gm && (!GMD || GMD.id !== s.gm.id))) { gmLoad(s); return '<div class="panel"><p class="hint">불러오는 중이에요.</p></div>'; }
  const my = x => /^졸업연주/.test(x['구분']) || /졸업\s*연주/.test(x['행사'] + x['제목']), L = GMA ? GML : GML.filter(my), d = s.gm && GMD.doc;
  return `${s.gm ? `<div class="panel"><div class="spread"><h3>${esc(d ? d['제목'] : s.gm.t)}</h3><span class="row">${d ? `<span class="pill ${d['상태'] === '발행' ? 'ok' : 'w'}">${esc(d['문서번호'] || d['상태'])}</span><button class="btn pri" data-act="gmWin">인쇄 · PDF</button>` : ''}<button class="btn red" data-act="gmX">빼기</button></span></div>${d ? `<iframe class="gmf" src="${gmUrl()}" title="공문"></iframe>` : `<p>${esc(GMD.err)}</p>`}</div>` : ''}
<div class="spread"><div class="row city"><button class="btn sm ${GMA ? '' : 'on'}" data-gma="0">졸업연주 공문</button><button class="btn sm ${GMA ? 'on' : ''}" data-gma="1">모든 공문</button></div><button class="btn sm" data-act="gmRe">다시 불러오기</button></div>
${L.length ? tbl(['문서번호', '제목', '구분', '시행일', '상태', ''], L.map(x => `<tr><td>${esc(x['문서번호'] || '-')}</td><td class="l"><b>${esc(x['제목'])}</b></td><td>${esc(x['구분'])}</td><td>${esc(x['시행일'] || '-')}</td><td><span class="pill ${x['상태'] === '발행' ? 'ok' : 'w'}">${esc(x['상태'])}</span></td><td>${s.gm && s.gm.id === x['공문ID'] ? '<span class="pill ok">불러옴</span>' : `<button class="btn sm" data-gms="${esc(x['공문ID'])}">불러오기</button>`}</td></tr>`).join('')) : none('회원관리에 졸업연주 공문이 아직 없어요.')}`; }

/* 명단 붙여 넣기: 엑셀에서 학원 · 이름 · 악기 · 졸업 권 · 클래스 */
const RH = [['a', /학원|교실/], ['n', /이름|성명|학생/], ['i', /악기/], ['b', /권|졸업|구분/], ['c', /클래스|선생|교사|지도/]];
const rosBtn = s => `<button class="btn" data-act="ros">명단 넣기${s.pr.L.length ? ' · ' + s.pr.L.length + '명' : ''}</button>`;
const rosTxt = L => ['학원\t이름\t악기\t졸업 권\t클래스', ...L.map(x => [x.a, x.n, x.i, x.t === '졸업' ? x.b.join(', ') : x.t, x.c].join('\t'))].join('\n');
function rosInst(v) { v = v.replace(/[\s.]/g, '').toLowerCase(); return D.meta.insts.find(i => { const e = IE[i]; return v && (i === v || e[0].toLowerCase() === v || e[1].replace('.', '').toLowerCase() === v); }) || v; }
/* 「3권」 「3」 「1,2권」 「작은별」 「연구반」 → 권 · 「단순참가」 「참가」 「도움연주」 「리듬치기」 → 구분 */
function rosBook(v) { const t = v.replace(/\s/g, ''); if (/도움/.test(t)) return ['도움연주', []]; if (/리듬/.test(t)) return ['리듬치기', []]; if (/참가/.test(t)) return ['단순참가', []];
  const b = []; if (/작은별|twinkle/i.test(t)) b.push('작은별'); if (/연구반/.test(t)) b.push('연구반'); (t.replace(/작은별|연구반/g, '').match(/\d+/g) || []).forEach(n => b.push(+n + '권')); return ['졸업', b]; }
function rosParse(txt) { const R = txt.replace(/\r/g, '').split('\n').map(l => l.split('\t').map(x => x.trim())).filter(r => r.some(Boolean)); if (!R.length) return []; let ix = { a: 0, n: 1, i: 2, b: 3, c: 4 };
  if (R[0].some(x => /^(이름|성명|학생 ?이름|학생명)$/.test(x))) { ix = {}; R[0].forEach((h, j) => { const f = RH.find(([k, re]) => ix[k] == null && re.test(h)); if (f) ix[f[0]] = j; }); R.shift(); }
  let last = ''; return R.map((r, j) => { const g = k => ix[k] == null ? '' : r[ix[k]] || '', [t, b] = rosBook(g('b')), no = b.filter(x => !D.meta.books.includes(x)), a = g('a') || last, bad = m => { throw new Error(`${j + 1}번째 줄${g('n') ? '(' + g('n') + ')' : ''}: ${m}`); }; last = a; const i = rosInst(g('i'));
    if (!a) bad('학원을 넣어 주세요.'); if (!g('n')) bad('이름을 넣어 주세요.'); if (!D.meta.insts.includes(i)) bad('악기를 확인해 주세요.'); if (no.length || (t === '졸업' && !b.length)) bad('졸업 권을 확인해 주세요.'); return { a, n: g('n'), i, t, b, c: g('c').replace(/\s*클래스$/, '') }; }); }

/* 팜플릿: 표지 · 인사말 · 연주 순서 · 참가자 명단 · 안내 */
const PMS = [['c', '표지'], ['g', '인사말'], ['p', '연주 순서'], ['l', '참가자 명단'], ['n', '안내']];
let PM = null;
const pmOf = s => PM && PM.sid === s.id ? PM : (PM = Object.assign({ sid: s.id, t: s.name || s.city + ' 졸업연주회', s: '한국스즈키음악협회', g: '', n: '' }, s.pr.pam, { off: (s.pr.pam.off || []).slice() }));
function pamAll(s) { const p = pmOf(s), on = k => !p.off.includes(k), cue = ((s.show || {}).cue || []), no = { n: 0 }, d = String(s.date || '').split('-');
  return `<div class="pms">${on('c') ? `<section class="pmc"><img src="${ART.logo}" alt=""><div class="s">${esc(p.s)}</div><h2>${esc(p.t)}</h2><p>${s.date ? `${d[0]}년 ${dtm(s)}<br>` : ''}${esc(s.venue)}</p></section>` : ''}${on('g') && p.g ? `<section class="pmt"><h3>인사말</h3><div class="b">${esc(p.g)}</div></section>` : ''}${on('p') && cue.length ? `<section class="pmt"><h3>연주 순서</h3><ol class="pmp">${cue.map(c => c.k === '곡' ? `<li><span>${++no.n}</span><span>${esc(c.t)}${c.en ? `<small>${esc(c.en)}</small>` : ''}</span></li>` : /쉬는|휴식|인사말|시상/.test(c.t) ? `<li class="br">${esc(c.t.split(' · ')[0])}</li>` : '').join('')}</ol></section>` : ''}${on('l') && prS(s).length ? `<section>${pamHtml(s)}</section>` : ''}${on('n') && p.n ? `<section class="pmt"><h3>안내</h3><div class="b">${esc(p.n)}</div></section>` : ''}</div>`; }
function vPam(s) { const p = pmOf(s);
  return `<div class="pmw"><form class="panel" id="fPam"><div class="row">${PMS.map(([k, l]) => `<label class="row"><input type="checkbox" name="on_${k}" ${p.off.includes(k) ? '' : 'checked'}> ${l}</label>`).join('')}</div><label class="f">제목<input name="t" maxlength="60" value="${esc(p.t)}"></label><label class="f">제목 위 글<input name="s" maxlength="80" value="${esc(p.s)}"></label><label class="f">인사말<textarea name="g" rows="7" maxlength="3000">${esc(p.g)}</textarea></label><label class="f">안내<textarea name="n" rows="5" maxlength="3000">${esc(p.n)}</textarea></label>
<div class="row">${rosBtn(s)}<button type="button" class="btn" data-t="ord">공연 순서</button></div><div class="save"><button class="btn">저장</button><button type="button" class="btn pri" data-act="pam">인쇄</button></div></form><div id="pmV">${pamAll(s)}</div></div>`; }
function pmRead(f) { const p = PM; ['t', 's', 'g', 'n'].forEach(k => p[k] = f.elements[k].value); p.off = PMS.map(x => x[0]).filter(k => !f.elements['on_' + k].checked); }
document.addEventListener('input', e => { const f = e.target.form; if (f && f.id === 'fPam' && PM) { pmRead(f); $('pmV').innerHTML = pamAll(cur()); } });
/** 이 파일의 단추. 처리했으면 true */
async function act8(d) { const a = d.act, s = D && cur(); if (d.s || a === 'pj' || a === 're') { GML = GMD = null; PM = null; }
  if (d.gma) { GMA = d.gma === '1'; render(); return true; }
  if (a === 'gmRe') { GML = GMD = null; render(); return true; }
  if (d.gms) { GMD = null; took(await call('aGmSet', TOK, SID, d.gms)); render(); scrollTo(0, 0); return true; }
  if (a === 'gmX') { took(await call('aGmSet', TOK, SID, '')); GMD = null; render(); return true; }
  if (a === 'gmWin') { window.open(gmUrl(), '_blank'); return true; }
  if (a === 'ros') { pop(`<form id="fRos"><h3>명단 넣기</h3><label class="f">엑셀에서 복사해 붙여 넣기 (학원 · 이름 · 악기 · 졸업 권 · 클래스)<textarea name="x" rows="16" spellcheck="false">${esc(rosTxt(s.pr.L))}</textarea></label><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="close">닫기</button><button class="btn pri">저장</button></div></form>`); return true; }
  return false; }
document.addEventListener('submit', run(async e => { const f = e.target;
  if (f.id === 'fRos') { const L = rosParse(f.elements.x.value); took(await call('aPrSave', TOK, SID, { rev: cur().pr.rev, L })); closeDlg(); render(); return toast(L.length + '명을 저장했어요'); }
  if (f.id === 'fPam') { pmRead(f); const { t, s, g, n, off } = PM; took(await call('aPrSave', TOK, SID, { rev: cur().pr.rev, pam: { t, s, g, n, off } })); PM = null; render(); return toast('저장했어요'); } }));
