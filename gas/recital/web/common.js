const STG = /[?&]test\b/i.test(location.search);
const API = window.API_URL || (STG ? 'https://ekgivuiyieecpwcvahaw.supabase.co/functions/v1/camp' : 'https://qpwetxotaremspjmskbs.supabase.co/functions/v1/camp') + '?app=recital';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = n => (+n || 0).toLocaleString('ko-KR') + '원';
const md = d => /^\d{4}-\d{2}-\d{2}/.test(d || '') ? (+d.slice(5, 7)) + '월 ' + (+d.slice(8, 10)) + '일' : '';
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
const closeDlg = () => { $('dlg').close(); $('dlg').innerHTML = ''; };

/* 당일 진행: 지금 순서 = 아직 완료하지 않은 첫 줄. 늦어진 분 = 마지막 완료 시각 - 지금 순서의 예정 시각 */
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
function dayNow(rows) { const i = rows.findIndex(r => !r.at), done = rows.filter(r => r.at), last = done.map(r => r.at).sort().pop(), c = rows[i]; return { i, cur: c, next: i < 0 ? null : rows.slice(i + 1).find(r => !r.at), done: done.length, late: c && c.t && last ? mins(last.slice(11, 16)) - mins(c.t) : 0 }; }
const lateTxt = n => Math.abs(n) > 180 ? '' : n > 0 ? `<span class="pill b">${n}분 늦음</span>` : n < 0 ? `<span class="pill ok">${-n}분 빠름</span>` : '<span class="pill ok">제시간</span>';
function dayHero(rows, can) { const w = dayNow(rows), c = w.cur; if (!rows.length) return ''; if (!c) return `<div class="now"><p>모든 순서가 끝났어요</p><b>${rows.length}개 완료</b></div>`;
  return `<div class="now"><p>지금 · ${rows.indexOf(c) + 1}/${rows.length} ${w.done ? lateTxt(w.late) : ''}</p><b>${esc(c.song)}</b><p>${[c.t && '예정 ' + c.t, c.place, c.lead].filter(Boolean).map(esc).join(' · ')}</p>${w.next ? `<p class="nx">다음 · ${esc([w.next.t, w.next.song, w.next.place].filter(Boolean).join(' · '))}</p>` : ''}${can ? `<button class="btn pri big" data-dn="${esc(c.id)}">완료</button>` : ''}</div>`; }
