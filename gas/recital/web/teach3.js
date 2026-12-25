/* ---------- 선생님 화면: 먼저 받는 접수 — 뱃지 추가 구매 · 트로피 · 음원 (teach3.js, 12-25) ---------- */
let RS = '', RB = null, RT = null, RA = null;
const RK = { rb: ['bd', '뱃지 추가 구매', 'medal', '뱃지'], rt: ['tr', '트로피 신청', 'cup', '트로피'], ra: ['au', '음원 내기', 'music', '음원'] };
const rAud = sid => H.aud.filter(x => x.sid === sid && x.aid === AC), rTro = sid => H.tro.filter(x => x.sid === sid && x.aid === AC), rM = sid => H.mine.find(m => m.sid === sid && m.aid === AC), rBuy = sid => (rM(sid) || {}).buy;
const rHas = (s, v) => v === 'rb' ? !!rBuy(s.id) : v === 'rt' ? !!rTro(s.id).length : !!rAud(s.id).length;
/* 보이는 접수: 켜져 있거나 이미 낸 것이 있는 것 */
const rKinds = s => Object.keys(RK).filter(v => (rFor(s) && s.rcv[RK[v][0]].on) || rHas(s, v));
const rFor = s => s.rcvFor.includes(AC), rOk = (s, k) => rFor(s) && s.rcvOn[k];
const rSess = () => H.sess.filter(s => rKinds(s).length);
const rCur = () => { const L = rSess(); return L.find(s => s.id === RS) || L[0]; };
/* 참가 신청이 아직 없을 때는 이 세 가지만 보여 줌 */
const rOnly = () => rSess().length > 0 && !canSess(acOf()).some(s => s.open) && !H.mine.some(m => m.aid === AC && m.apps.length);
const rPill = (s, v) => { const k = RK[v][0], c = s.rcv[k]; return rOk(s, k) ? `<span class="pill ok">${!c.end ? '마감일 미정' : c.end < H.now ? '접수 중' : md(c.end) + '까지'}</span>` : `<span class="pill">${c.on && c.end ? '마감' : '닫힘'}</span>`; };
const rCnt = q => H.meta.books.reduce((n, b) => n + (+(q || {})[b] || 0), 0);
const rSt = s => `<span class="pill ${s === '확인' ? 'ok' : s === '다시 내기' || s === '대상 아님' ? 'b' : 'w'}">${s}</span>`;
const rName = s => s.name || s.city + ' 졸업연주', rWhen = s => s.date ? dtm(s) + (s.venue ? ' · ' + s.venue : '') : '날짜와 장소는 정해지면 보여요';
function rHome() { return rSess().map(s => { const A = rAud(s.id), re = A.filter(x => x.st === '다시 내기').length, B = rBuy(s.id), T = rTro(s.id);
  const tx = { rb: B ? [rCnt(B.q) && rCnt(B.q) + '개', B.set && '교사용 세트 ' + B.set, !rCnt(B.q) && !B.set && '교환'].filter(Boolean).join(' · ') + ' 신청함' : '아직 신청 안 함', rt: T.length ? T.length + '명 신청함' : '아직 신청 안 함', ra: A.length ? new Set(A.map(x => x.name + x.inst)).size + '명 · ' + A.length + '개 냄' : '아직 안 냄' };
  return `<div class="panel" style="gap:2px"><h2>${esc(rName(s))}</h2><p class="hint">${esc(rWhen(s))}</p>${s.ask ? `<p class="hint">문의 ${esc(s.ask)}</p>` : ''}</div>${re ? `<button class="note b rre" data-rv="ra|${esc(s.id)}"><b>다시 내 주세요</b> · 음원 ${re}개</button>` : ''}${rKinds(s).map(v => `<button class="rgo" data-rv="${v}|${esc(s.id)}">${HI[RK[v][2]]}<span><b>${RK[v][1]}</b><span class="hint">${tx[v]}</span></span>${rPill(s, v)}</button>`).join('')}`; }).join(''); }
const rHead = (s, v) => `<div class="spread"><h2>${RK[v][1]}</h2>${rPill(s, v)}</div>${acBar()}${rSess().length > 1 ? `<div class="row">${rSess().map(x => `<button class="btn sm ${x === s ? 'pri' : ''}" data-rv="${v}|${esc(x.id)}">${esc(rName(x))}</button>`).join('')}</div>` : `<p class="hint">${esc(rName(s))} · ${esc(acOf().name)}</p>`}`;
const rNone = '<div class="panel"><p>지금 받고 있는 접수가 없어요.</p></div>';

/* 뱃지: 학원마다 한 건, 마감 전까지 고침 */
/* 돈 보낼 계좌: 뱃지 계좌를 따로 정했으면 나눠서 보임 (비우면 참가비 계좌로) */
const acL = b => { const p = b.play + b.ticket > 0; return !b.badge || !H.acctB || H.acctB === H.acct ? [['입금 계좌', H.acct]] : [...(p ? [['참가비 계좌', H.acct]] : []), ['뱃지 계좌', H.acctB, p ? b.badge : 0]]; };
const acP = (b, end) => acL(b).map(([l, v, n]) => `<p class="hint">${l} ${esc(v || '안내 예정')}${n ? ' · ' + won(n) : ''}${end ? ' · ' + mdw(end) + '까지' : ''}</p>`).join('');
const rbKey = s => AC + '|' + s.id;
function rbOf(s) { if (!RB || RB.key !== rbKey(s)) { const b = rBuy(s.id) || { q: {}, set: 0, memo: '' }; RB = { key: rbKey(s), q: Object.assign({}, b.q), set: +b.set || 0, memo: b.memo || '' }; } return RB; }
const rbAmt = (s, b) => rCnt(b.q) * s.bdg.price + b.set * s.bdg.set;
const rbStep = (k, l, v, x) => `<div class="rst"><b>${l}${x || ''}</b><span class="rct"><button type="button" data-rq="${k}|-1" aria-label="${l} 줄이기">−</button><output class="${v ? '' : 'z'}">${v || 0}</output><button type="button" data-rq="${k}|1" aria-label="${l} 늘리기">＋</button></span></div>`;
function vRb() { const s = rCur(); if (!s) return rNone; const n = rbOf(s), old = rBuy(s.id), on = rOk(s, 'bd'), m = rM(s.id), P = m ? m.pays.filter(p => p.st !== '지움') : [], due = m ? m.bill.due : 0, miss = (rCnt(n.q) && !s.bdg.price) || (n.set && !s.bdg.set);
  return `${rHead(s, 'rb')}<div class="panel"><ul class="rule"><li>올해 졸업하는 뱃지는 졸업연주비에 들어 있어요.</li><li>작은별은 2023년까지 졸업한 학생만 살 수 있어요.</li><li>다른 권은 잃어버렸을 때만 살 수 있어요.</li></ul>
<div class="rbq">${H.meta.books.map(b => rbStep(b, b, +n.q[b] || 0)).join('')}</div>${rbStep('@set', '교사용 12개 세트', n.set, ' <span class="hint">액자 없음</span>')}
<label class="f">교환할 뱃지 · 남길 말<textarea data-rm="1" rows="2" maxlength="300" placeholder="작년에 잘못 받은 뱃지가 있으면 적어 주세요">${esc(n.memo)}</textarea></label>
<div class="sum"><div><span>뱃지 ${rCnt(n.q)}개${s.bdg.price ? ` <span class="hint">한 개 ${won(s.bdg.price)}</span>` : ''}</span><span class="num">${s.bdg.price ? won(rCnt(n.q) * s.bdg.price) : '금액 미정'}</span></div>${n.set ? `<div><span>교사용 세트 ${n.set}</span><span class="num">${s.bdg.set ? won(n.set * s.bdg.set) : '금액 미정'}</span></div>` : ''}<div class="t"><span>합계</span><span class="num">${miss ? '금액 미정' : won(rbAmt(s, n))}</span></div></div>
<button class="btn pri" data-act="rbSave" ${on ? '' : 'disabled'}>${old ? '고친 내용 저장' : '신청하기'}</button></div>
${due || P.length ? `<div class="panel"><div class="spread"><h3>입금</h3>${due > 0 ? '<span class="pill w">입금 전</span>' : due < 0 ? '<span class="pill w">더 낸 금액 있음</span>' : P.some(p => p.st === '신고') ? '<span class="pill w">확인 중</span>' : '<span class="pill ok">입금 확인</span>'}</div>
${P.length ? `<div class="lst">${P.map(p => `<div><span>${md(p.date)} · ${esc(p.name)} <span class="pill ${p.st === '확인' ? 'ok' : p.st === '반려' ? 'b' : 'w'}">${p.st === '신고' ? '확인 중' : p.st}</span></span><span class="row"><span class="num">${won(p.amt)}</span>${p.st === '신고' ? `<button class="btn sm" data-pd="${esc(p.id)}">지우기</button>` : ''}</span></div>`).join('')}</div>` : ''}
${due > 0 ? `<p><b class="num">${won(due)}</b> · 선생님 이름으로 입금</p>${acP(m.bill)}<button class="btn" data-act="rbPay">입금했어요</button>` : due < 0 ? `<p class="hint">${won(-due)}을 더 내셨어요. 협회에 문의해 주세요.</p>` : ''}</div>` : ''}<p class="hint">뱃지는 졸업연주회장에서 드려요. 오지 못하면 다음 협회 행사 때 드려요.</p>`; }

const rKid = (n, w) => `<div><label class="f"><span>학생 이름<b class="req">*</b></span><input data-rf="${w}|name" value="${esc(n.name)}" maxlength="20" autocomplete="off"></label></div><div class="f"><span>악기<b class="req">*</b></span><div class="bks" role="group" aria-label="악기">${instsOf(rCur()).map(x => `<button type="button" class="${x === n.inst ? 'on' : ''}" aria-pressed="${x === n.inst}" data-rin="${w}|${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
/* 파일 고르는 칸: 고른 파일 이름이 칸 안에 보임 (12-25 사용자) */
const rMb = f => (f.size / 1048576).toFixed(1) + 'MB';
const rPick = (at, L, aud) => `<span class="rpk ${L.length ? 'on' : ''}"><span class="g">${L.length > 1 ? `${L.length}장 골랐어요<small>${L.map(f => esc(f.name)).join(' · ')}</small>` : L.length ? `${esc(L[0].name)}<small>${aud ? rMb(L[0]) : '1장'}</small>` : `<span class="hint">${aud ? '아직 고르지 않았어요' : '여러 장을 한꺼번에 골라도 돼요'}</span>`}</span><span class="btn sm" aria-hidden="true">${L.length ? '바꾸기' : aud ? '파일 고르기' : '사진 고르기'}</span><input type="file" ${at}></span>`;
/* 파일을 보내는 동안 「잠시만요」 대신 보이는 안내. 시간은 STG에서 잰 값(9.7MB 29초)으로 어림 */
async function rUp(tt, sec, fn) { const b = $('busy'), old = b.innerHTML; b.innerHTML = `<div class="rup"><b>${tt}</b><div class="rpg"><i></i></div><p class="hint">${sec}초쯤 걸려요. 끝날 때까지 이 창을 닫지 마세요.</p></div>`; busy(1); try { return await fn(); } finally { busy(-1); b.innerHTML = old; } }
/* 트로피 */
const rt0 = () => ({ name: '', inst: '', F: [] });
function vRt() { const s = rCur(); if (!s) return rNone; const n = RT || (RT = rt0()), L = rTro(s.id), y = +(s.date || H.now).slice(0, 4);
  return `${rHead(s, 'rt')}${L.length ? `<div class="panel"><h3>신청한 학생 ${L.length}명</h3><div class="lst">${L.map(x => `<div><span><b>${esc(x.name)}</b> <span class="hint">${esc(x.inst)}</span><small>사진 ${x.ph.length}장</small></span><span class="row">${rSt(x.st)}${x.st === '확인' ? '' : `<button class="btn sm red" data-rtd="${esc(x.id)}">빼기</button>`}</span></div>`).join('')}</div></div>` : ''}
<div class="panel"><h3>학생 넣기</h3><ul class="rule"><li>1~10권 졸업장을 모두 받은 학생이 받아요.</li><li>바이올린은 2027년부터 멘델스존까지 졸업해야 해요.</li></ul>${rKid(n, 't')}
<label class="f"><span>지금까지 받은 졸업장 사진<b class="req">*</b></span>${rPick('id="rtF" accept="image/*,application/pdf" multiple', n.F)}</label>${H.acctT ? `<p class="hint">트로피 계좌 ${esc(H.acctT)}</p>` : ''}<button class="btn pri" data-act="rtSend" ${rOk(s, 'tr') ? '' : 'disabled'}>신청하기</button></div>`; }
/* 음원 */
const ra1 = () => ({ bk: [], so: '', mn: '', k: 'u', url: '', f: null }), ra0 = () => ({ name: '', inst: '', it: [ra1()] });
function vRa() { const s = rCur(); if (!s) return rNone; const n = RA || (RA = ra0()), L = rAud(s.id), G = [...new Set(L.map(x => x.name + '|' + x.inst))];
  return `${rHead(s, 'ra')}${L.length ? `<div class="panel"><h3>낸 음원 ${L.length}개</h3>${G.map(g => { const M = L.filter(x => x.name + '|' + x.inst === g); return `<div><b>${esc(M[0].name)}</b> <span class="hint">${esc(M[0].inst)}</span><div class="lst">${M.map(x => `<div class="rau"><span class="g">${esc(x.bk.join(' · '))} <b>${esc(x.so)}</b><small>${x.mn}분 · ${x.fid ? '파일 · ' + esc(x.file) : '유튜브'}</small>${x.st === '다시 내기' ? `<small class="req">${esc(x.why)}</small>` : ''}</span><span class="row">${rSt(x.st)}<button class="btn sm" data-rah="${esc(x.id)}">듣기</button>${x.st === '확인' ? '' : `<button class="btn sm red" data-rad="${esc(x.id)}">지우기</button>`}</span></div>`).join('')}</div></div>`; }).join('')}</div>` : ''}
<div class="panel"><h3>학생 음원 넣기</h3>${rKid(n, 'a')}
${n.it.map((x, i) => `<div class="rit"><div class="spread"><b>음원 ${i + 1}</b>${n.it.length > 1 ? `<button class="btn sm red" data-rax="${i}">빼기</button>` : ''}</div><div class="f"><span>졸업하는 권<b class="req">*</b> <span class="hint">한 음원에 여러 권이면 모두 눌러요</span></span><div class="bks">${H.meta.books.map(b => `<button type="button" class="${x.bk.includes(b) ? 'on' : ''}" aria-pressed="${x.bk.includes(b)}" data-rab="${i}|${b}">${b}</button>`).join('')}</div></div>
<div class="pair" style="grid-template-columns:minmax(0,1fr) 104px"><label class="f"><span>곡명<b class="req">*</b></span><input data-ri="${i}|so" value="${esc(x.so)}" maxlength="120"></label><label class="f"><span>시간(분)<b class="req">*</b></span><input data-ri="${i}|mn" inputmode="numeric" maxlength="2" value="${esc(x.mn)}"></label></div>
<div class="rtwo" role="group" aria-label="내는 방법"><button type="button" data-rak="${i}|u" aria-pressed="${x.k === 'u'}">유튜브 주소</button><button type="button" data-rak="${i}|f" aria-pressed="${x.k === 'f'}">파일 올리기</button></div>
${x.k === 'u' ? `<label class="f">유튜브 「일부 공개」 주소<input data-ri="${i}|url" inputmode="url" value="${esc(x.url)}" placeholder="https:&#47;&#47;youtu.be/…"></label>` : `<label class="f">mp3 · m4a · wav, 10MB까지${rPick(`data-raf="${i}" accept=".mp3,.m4a,.wav"`, x.f ? [x.f] : [], 1)}</label>`}</div>`).join('')}
<button class="btn" data-act="raAdd">＋ 이 학생 음원 하나 더</button><button class="btn pri" data-act="raSend" ${rOk(s, 'au') ? '' : 'disabled'}>음원 내기</button></div>`; }
const rYt = u => /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\/\S+$/i.test(u);
const rB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('파일을 읽지 못했어요. 다시 골라 주세요.')); r.readAsDataURL(f); });
const kidOk = n => { if (n.name.replace(/\s/g, '').length < 2 || !n.inst) throw new Error('학생 이름과 악기를 넣어 주세요.'); };
async function raSend() { const s = rCur(), n = RA, many = n.it.length > 1; kidOk(n);
  n.it.forEach((x, i) => { const w = many ? `음원 ${i + 1}: ` : ''; if (!x.bk.length) throw new Error(w + '졸업하는 권을 골라 주세요.'); if (!x.so.trim()) throw new Error(w + '곡명을 넣어 주세요.'); if (!(+x.mn >= 1 && +x.mn <= 60)) throw new Error(w + '시간을 1~60분으로 넣어 주세요.'); if (x.k === 'u' && !rYt(x.url.trim())) throw new Error(w + '유튜브 주소를 넣어 주세요.'); if (x.k === 'f' && !x.f) throw new Error(w + '파일을 골라 주세요.'); });
  /* 하나씩 보냄: 중간에 멈추면 보낸 것은 빼고 남은 것만 화면에 남음 */
  const all = n.it.length; let ok = 0; try { while (n.it.length) { const x = n.it[0], send = async () => took(await call('audAdd', TOK, s.id, AC, Object.assign({ name: n.name, inst: n.inst, bk: x.bk, so: x.so, mn: x.mn }, x.k === 'u' ? { url: x.url } : { file: x.f.name, b64: await rB64(x.f) }))); if (x.k === 'u') await send(); else await rUp('음원을 올리는 중이에요' + (many ? ` (${ok + 1}/${all})` : ''), Math.max(1, Math.ceil(x.f.size / 3500000)) * 10, send); n.it.shift(); ok++; } } catch (e) { if (H) render(); throw new Error((ok ? ok + '개는 냈어요. ' : '') + e.message); }
  RA = null; render(); scrollTo(0, 0); toast(`음원 ${ok}개를 냈어요`); }
async function rtSend() { const s = rCur(), n = RT; kidOk(n); if (!n.F.length) throw new Error('졸업장 사진을 올려 주세요.'); await rUp('사진을 올리는 중이에요', 10, async () => { const files = []; for (const f of n.F) files.push(await shrink(f)); took(await call('troAdd', TOK, s.id, AC, { name: n.name, inst: n.inst, files })); }); RT = null; render(); scrollTo(0, 0); toast('트로피를 신청했어요'); }

/** 이 파일의 단추들. 처리했으면 true */
async function actR(d) { const a = d.act, s = H && rCur(), keep = () => { const y = scrollY; render(); scrollTo(0, y); return true; };
  if (d.rv) { const [v, sid] = d.rv.split('|'); if (sid) RS = sid; go(v); return true; }
  if (d.rin) { const [w, v] = d.rin.split('|'); (w === 'a' ? RA : RT).inst = v; keep(); const e = document.querySelector(`[data-rin="${w}|${v}"]`); if (e) e.focus({ preventScroll: true }); return true; }
  if (d.rq) { const [k, v] = d.rq.split('|'), n = rbOf(s), f = x => Math.min(k === '@set' ? 50 : 200, Math.max(0, (+x || 0) + +v)); if (k === '@set') n.set = f(n.set); else n.q[k] = f(n.q[k]); const y = document.activeElement && document.activeElement.dataset.rq; keep(); if (y) { const e = document.querySelector(`[data-rq="${y}"]`); if (e) e.focus({ preventScroll: true }); } return true; }
  if (a === 'rbSave') { const n = rbOf(s); took(await call('badgeSave', TOK, s.id, AC, { q: n.q, set: n.set, memo: n.memo })); RB = null; keep(); toast('저장했어요'); return true; }
  if (a === 'rbPay') { took(await call('payReport', TOK, s.id, AC, { date: H.now, name: H.me.name, amt: rM(s.id).bill.due })); keep(); toast('입금 신고를 했어요'); return true; }
  if (d.rtd) { if (!confirm('이 트로피 신청을 뺄까요?')) return true; took(await call('troDel', TOK, d.rtd)); return keep(); }
  if (a === 'rtSend') { await rtSend(); return true; }
  if (d.rab) { const [i, b] = d.rab.split('|'), x = RA.it[i]; x.bk = H.meta.books.filter(q => x.bk.includes(q) !== (q === b)); return keep(); }
  if (d.rak) { const [i, k] = d.rak.split('|'); RA.it[i].k = k; return keep(); }
  if (d.rax) { RA.it.splice(+d.rax, 1); return keep(); }
  if (a === 'raAdd') { RA.it.push(ra1()); return keep(); }
  if (a === 'raSend') { await raSend(); return true; }
  if (d.rad) { if (!confirm('이 음원을 지울까요?')) return true; took(await call('audDel', TOK, d.rad)); return keep(); }
  if (d.rah) { audPop(H.aud.find(x => x.id === d.rah)); return true; }
  return false; }
document.addEventListener('input', e => { const el = e.target, d = el.dataset; if (d.rm) RB.memo = el.value; if (d.rf) { const [w, k] = d.rf.split('|'); (w === 't' ? RT : RA)[k] = el.value; } if (d.ri) { const [i, k] = d.ri.split('|'); if (k === 'mn') el.value = el.value.replace(/\D/g, ''); RA.it[i][k] = el.value; } });
document.addEventListener('change', run(async e => { const el = e.target, y = scrollY; if (el.id === 'rtF') { RT.F = [...el.files].slice(0, 10); render(); scrollTo(0, y); }
  if (el.dataset.raf) { const f = el.files[0]; if (!f) return; if (!/\.(mp3|m4a|wav)$/i.test(f.name)) { el.value = ''; throw new Error('mp3 · m4a · wav 파일만 올릴 수 있어요.'); } if (f.size > 10485760) { el.value = ''; throw new Error('10MB 아래로 올리거나 유튜브 주소로 내 주세요.'); } RA.it[el.dataset.raf].f = f; render(); scrollTo(0, y); } }));
