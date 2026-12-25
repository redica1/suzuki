const STG = /[?&]test\b/i.test(location.search);
const API = window.API_URL || (STG ? 'https://ekgivuiyieecpwcvahaw.supabase.co/functions/v1/camp' : 'https://qpwetxotaremspjmskbs.supabase.co/functions/v1/camp') + '?app=recital';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = n => (+n || 0).toLocaleString('ko-KR') + '원';
const md = d => /^\d{4}-\d{2}-\d{2}/.test(d || '') ? (+d.slice(5, 7)) + '월 ' + (+d.slice(8, 10)) + '일' : '';
/* 회원관리의 졸업연주 지역 묶음(「대구·부산·울산·경상」)에 회차 지역(「대구」)이 들어 있는지 */
const inCity = (g, city) => !g || !city || g === city || g.split(/[·,\s]+/).includes(city);
const dtm = s => mdw(s.date) + (s.date && s.time ? ' ' + (+s.time.slice(0, 2) < 12 ? '오전 ' : '오후 ') + (+s.time.slice(0, 2) % 12 || 12) + '시' + (s.time.slice(3) === '00' ? '' : ' ' + +s.time.slice(3) + '분') : '');
const mdw = d => md(d) ? md(d) + '(' + '일월화수목금토'[new Date(d.slice(0, 10) + 'T00:00:00Z').getUTCDay()] + ')' : '날짜 미정';
const store = (k, v) => { k = 'rc_' + (STG ? 't_' : '') + k; try { if (v === undefined) return sessionStorage.getItem(k); v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) { } return null; };
function toast(m) { const e = $('toast'); e.textContent = m; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => e.hidden = true, 3200); }
let busyN = 0; function busy(n) { busyN += n; $('busy').hidden = busyN < 1; }
/* 서버 부르기: 사람이 몰리면(BUSY) 잠깐 뒤 스스로 다시 */
let QUIET = false;
async function call(name, ...args) {
  const q = QUIET; QUIET = false; if (!q) busy(1);
  try {
    for (let k = 0; ; k++) {
      let j; try { j = await (await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fn: 'api', args: [name, args] }) })).json(); } catch (e) { throw new Error('연결이 끊겼어요. 인터넷을 확인하고 다시 눌러 주세요.'); }
      if (j.ok && j.r && j.r.ok) return j.r;
      const m = (j.r && j.r.msg) || (j.e && j.e.message) || '잠시 문제가 생겼어요.';
      if (/BUSY/.test(m) && k < 3) { await new Promise(r => setTimeout(r, 1500 + Math.random() * 2000)); continue; }
      if (/^LOGIN/.test(m)) { onLogout(); throw new Error(m.replace(/^LOGIN\s*/, '')); }
      throw new Error(m);
    }
  } finally { if (!q) busy(-1); }
}
const run = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };
function pop(html) { const d = $('dlg'); d.innerHTML = html; if (!d.open) d.showModal(); return d; }
/* 음원 듣기: 유튜브나 드라이브 파일을 창 안에서 (선생님 · 관리자 같이 씀) */
function audPop(x) { const src = x.key ? 'https://www.youtube-nocookie.com/embed/' + x.key : 'https://drive.google.com/file/d/' + x.fid + '/preview', url = x.url || 'https://drive.google.com/file/d/' + x.fid + '/view'; pop(`<div><h3>${esc(x.name)} · ${esc(x.so)}</h3><p class="hint">${esc([x.inst, x.bk.join(', '), x.mn + '분'].join(' · '))}</p><iframe src="${esc(src)}" title="${esc(x.so)}" allow="autoplay; encrypted-media; fullscreen" style="border:0;width:100%;height:240px;border-radius:9px"></iframe><div class="row" style="justify-content:flex-end"><a class="btn" style="text-decoration:none" href="${esc(url)}" target="_blank" rel="noopener">새 창에서 열기</a><button class="btn" data-act="close">닫기</button></div></div>`); }
const closeDlg = () => { $('dlg').close(); $('dlg').innerHTML = ''; };

/* 당일 진행: 지금 순서 = 아직 완료하지 않은 첫 줄. 늦어진 분 = 마지막 완료 시각 - 지금 순서의 예정 시각 */
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
function dayNow(rows) { const i = rows.findIndex(r => !r.at), done = rows.filter(r => r.at), last = done.map(r => r.at).sort().pop(), c = rows[i]; return { i, cur: c, next: i < 0 ? null : rows.slice(i + 1).find(r => !r.at), done: done.length, late: c && c.t && last ? mins(last.slice(11, 16)) - mins(c.t) : 0 }; }
const lateTxt = n => Math.abs(n) > 180 ? '' : n > 0 ? `<span class="pill b">${n}분 늦음</span>` : n < 0 ? `<span class="pill ok">${-n}분 빠름</span>` : '<span class="pill ok">제시간</span>';
function dayHero(rows, can) { const w = dayNow(rows), c = w.cur; if (!rows.length) return ''; if (!c) return `<div class="now"><p>모든 순서가 끝났어요</p><b>${rows.length}개 완료</b></div>`;
  return `<div class="now"><p>지금 · ${rows.indexOf(c) + 1}/${rows.length} ${w.done ? lateTxt(w.late) : ''}</p><b>${esc(c.song)}</b><p>${[c.t && '예정 ' + c.t, c.place, c.lead].filter(Boolean).map(esc).join(' · ')}</p>${w.next ? `<p class="nx">다음 · ${esc([w.next.t, w.next.song, w.next.place].filter(Boolean).join(' · '))}</p>` : ''}${can ? `<button class="btn pri big" data-dn="${esc(c.id)}">완료</button>` : ''}</div>`; }

/* 곡 이름 맞추기: 큐시트 · 모이는 시간표의 글과 신청의 입장곡(「1권_고섹 가보트」)을 띄어쓰기 · 기호 없이 비교 */
const nkey = v => String(v || '').toLowerCase().replace(/바하/g, '바흐').replace(/쵸/g, '초').replace(/섹/g, '세크').replace(/[^0-9a-z가-힣]/g, '');
const sameSong = (row, inst, song, rowInst) => { const s = nkey(String(song || '').split('_').pop()), r = nkey(row); return !!s && !!r && (!rowInst || rowInst === inst) && (r.includes(s) || String(row).split(/[>\n/]/).map(x => nkey(x.replace(/^\s*\d+권(\s*졸업)?/, ''))).some(x => x.length > 2 && s.includes(x))); };
/** 이 학생이 모일 시간표 줄. 텔레만 O · X 로 나뉜 줄은 신청한 텔레만 파트로 고름 */
function gatherOf(p, G) { const L = (G || []).filter(g => String(g.song).split(/[\n/]/).some(x => sameSong(x, p.inst, p.song, g.inst))); if (L.length < 2) return L[0] || null; const T = !!(p.ens || {})['텔레만'], tz = g => /텔레만\s*[0oO○⭕]/u.test(g.song) ? true : /텔레만\s*[xX×❌]/u.test(g.song) ? false : null; const bk = String(p.song).split('_')[0]; return L.find(g => tz(g) === T) || L.find(g => bk && nkey(g.song).startsWith(nkey(bk))) || L[0]; }
const HI = (d => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + v + '</svg>'])))({
  medal: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 7 5-3 5 3-1.5-7"/><circle cx="12" cy="9" r="2"/>', cup: '<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H3v1a4 4 0 0 0 4 4M17 6h4v1a4 4 0 0 1-4 4M12 15v4M8 21h8M9.5 19h5"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', add: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M19 8v6M16 11h6"/>', list: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>', team: '<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M2.5 19a5.5 5.5 0 0 1 11 0M13.5 19a4.5 4.5 0 0 1 8 0"/>', music: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>', fold: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5 12 16l2.5-2.5"/>', mega: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>', tick: '<path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 6v12"/>', map: '<path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13M15 6.5v13"/>', ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16 9.5"/>', print: '<path d="M7 8V3h10v5M7 17H4V9h16v8h-3"/><path d="M7 14h10v7H7z"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>', set: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>' });
const GUIDE = { stage: '무대 위 동선', back: '백스테이지 동선', hall: '홀 전체 동선', room: '분장실 · 팀별 미팅 장소', stu: '학생 복장', dress: '교사 복장' };

/* 글 속 주소를 눌러서 열리는 링크로 */
const linkT = t => String(t || '').split(/(https?:\/\/[^\s<>"']+)/).map((x, i) => i % 2 ? `<a href="${esc(x)}" target="_blank" rel="noopener" style="overflow-wrap:anywhere">${esc(x)}</a>` : esc(x)).join('');
const fileRows = L => (L || []).length ? `<div class="fl9">${L.map(f => `<div class="spread"><span>${/\.(mp3|m4a|wav)$/i.test(f.name) ? '<span class="pill ok">음원</span>' : /\.pdf$/i.test(f.name) ? '<span class="pill">PDF</span>' : '<span class="pill">그림</span>'} ${esc(f.name)}</span><a class="btn sm" style="text-decoration:none" href="https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view" target="_blank" rel="noopener">열기</a></div>`).join('')}</div>` : '';
/* 취소하는 날별 환불 금액 (캠프와 같은 표). tot = 청구, play = 그 가운데 참가비, paid = 낸 돈 */
function refTbl(s, tot, play, paid, now) { const R = (s.refund || []).slice().sort((a, b) => a.until < b.until ? -1 : 1), amt = r => won(Math.max(0, (paid || tot) - (tot - Math.round(play * r / 100)))); if (!R.length || !tot) return ''; const c = R.findIndex(r => now <= r.until), L = [...R.map(r => [md(r.until) + '까지', +r.rate]), ['그 뒤', 0]], k = c < 0 ? R.length : c;
  return `<div class="rf9"><p><b>오늘 취소하면 환불 ${amt(L[k][1])}</b></p>${L.map(([w, r], i) => `<div class="${i === k ? 'on' : ''}"><span>${w}${i === k ? ' <span class="pill ok">오늘</span>' : ''}</span><span>${r}%</span><b class="num">${amt(r)}</b></div>`).join('')}</div>`; }

