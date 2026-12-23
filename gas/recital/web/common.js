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
async function call(name, ...args) {
  busy(1);
  try {
    for (let k = 0; ; k++) {
      let j; try { j = await (await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fn: 'api', args: [name, args] }) })).json(); } catch (e) { throw new Error('연결이 끊겼어요. 인터넷을 확인하고 다시 눌러 주세요.'); }
      if (j.ok && j.r && j.r.ok) return j.r;
      const m = (j.r && j.r.msg) || (j.e && j.e.message) || '잠시 문제가 생겼어요.';
      if (/BUSY/.test(m) && k < 3) { await new Promise(r => setTimeout(r, 1500 + Math.random() * 2000)); continue; }
      if (/^LOGIN/.test(m)) { onLogout(); throw new Error(m.replace(/^LOGIN\s*/, '')); }
      throw new Error(m);
    }
  } finally { busy(-1); }
}
const run = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };
function pop(html) { const d = $('dlg'); d.innerHTML = html; if (!d.open) d.showModal(); return d; }
const closeDlg = () => { $('dlg').close(); $('dlg').innerHTML = ''; };
