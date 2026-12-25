/* ---------- 관리자: 공유 미리보기(OG) — 카톡에 주소를 보낼 때 나오는 제목 · 설명 · 그림 (admin6.js, 12-25) ----------
 * 화면 파일(index · parent.html)의 <!--OG--> 묶음을 이 브라우저에서 깃허브에 바로 고침. 토큰은 /og/ 점검 페이지와 같은 localStorage 「ghTok」 (서버로 보내지 않음)
 * build.py 는 이미 올라간 파일의 <!--OG--> 묶음을 그대로 이어받음 → 화면을 다시 올려도 여기서 고친 것이 남음 */
const OGR = 'https://api.github.com/repos/redica1/suzuki', OGD = 'recital/' + (STG ? 's-test/' : ''), OGH = 'https://app.suzukimusickorea.org/', OGP = [['index', '선생님 신청'], ['parent', '학부모 신청']];
let OGK = 'index', OG = null, OGT = false;
const ogTok = () => { try { return localStorage.getItem('ghTok') || ''; } catch (e) { return ''; } };
const ogUrl = () => OGH + OGD + (OGK === 'index' ? '' : OGK + '.html') + (STG ? '?test' : '');
const ogGetM = (h, k) => { const m = new DOMParser().parseFromString(h, 'text/html').querySelector(`meta[property="${k}"]`); return m ? m.content : ''; };
function ogSetM(h, k, v, name) { const t = `<meta ${name ? 'name' : 'property'}="${k}" content="${esc(v).replace(/\r?\n/g, '&#10;')}">`, re = new RegExp(`<meta ${name ? 'name' : 'property'}="${k}" content="[^"]*">`); return re.test(h) ? h.replace(re, () => t) : h.replace('<!--/OG-->', () => t + '\n<!--/OG-->'); }
async function ogGh(m, path, body) {
  const r = await fetch(OGR + path + (m === 'GET' && path ? '?ref=main&t=' + Date.now() : ''), { method: m, cache: 'no-store', headers: { Authorization: 'Bearer ' + ogTok(), Accept: 'application/vnd.github+json' }, body: body ? JSON.stringify(body) : undefined });
  if (m === 'GET' && r.status === 404) return null; const j = await r.json(); if (!r.ok) throw new Error(r.status === 401 ? '깃허브 토큰이 맞지 않아요.' : r.status === 403 ? '깃허브 토큰에 쓰기 권한이 없어요.' : r.status === 409 ? '그 사이 파일이 바뀌었어요. 다시 저장해 주세요.' : '깃허브에 저장하지 못했어요. (' + r.status + ')'); return j; }
const ogB64 = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 32768) o += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(o); };
const ogTxt = t => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), c => c.charCodeAt(0)));
/* 파일 읽기: 1MB 가 넘으면 내용이 비어 오므로 blob 으로 */
async function ogFile(path) { const f = await ogGh('GET', '/contents/' + path); if (!f) throw new Error('화면 파일을 찾지 못했어요.'); return { sha: f.sha, h: ogTxt(f.content || (await ogGh('GET', '/git/blobs/' + f.sha)).content) }; }
async function ogLoad() { const k = OGK; try { const h = await (await fetch(location.pathname.replace(/[^/]*$/, '') + k + '.html?t=' + Date.now(), { cache: 'no-store' })).text(); if (k !== OGK) return; OG = { t: ogGetM(h, 'og:title'), d: ogGetM(h, 'og:description'), i: ogGetM(h, 'og:image'), n: '' }; } catch (e) { OG = { t: '', d: '', i: '', n: '' }; } if (T === 'og') render(); }
const ogImg = f => new Promise((ok, no) => { const u = URL.createObjectURL(f), m = new Image(); m.onerror = () => no(new Error('그림을 읽지 못했어요.')); m.onload = () => { const w = Math.min(1200, m.naturalWidth), c = document.createElement('canvas'); c.width = w; c.height = Math.round(m.naturalHeight * w / m.naturalWidth); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(m, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .9)); }; m.src = u; });
const ogCard = () => `<div class="ogc"><div class="im" style="${OG.n || OG.i ? `background-image:url('${esc(OG.n || OG.i)}')` : ''}"></div><div class="tx"><b>${esc(OG.t)}</b><span>${esc(OG.d)}</span><small>app.suzukimusickorea.org</small></div></div>`;
function vOg() { if (!OG) { ogLoad(); return '<div class="panel"><p class="hint">불러오는 중이에요.</p></div>'; } const k = ogTok();
  return `<div class="row city">${OGP.map(([v, l]) => `<button type="button" class="btn ${v === OGK ? 'on' : ''}" aria-pressed="${v === OGK}" data-ogk="${v}">${l}</button>`).join('')}</div>
${!k || OGT ? `<form class="panel" id="fOgT"><h3>깃허브 토큰</h3><div class="row"><input type="password" name="tok" autocomplete="off" placeholder="github_pat_…" aria-label="깃허브 토큰" style="flex:1;min-width:200px" required><button class="btn pri">연결</button><a class="btn" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">토큰 만들기</a></div></form>` : ''}
<form class="panel" id="fOg"><div class="ogw"><div class="ogf"><label class="f">제목<input name="t" maxlength="60" value="${esc(OG.t)}" required></label><label class="f">설명<textarea name="d" rows="2" maxlength="120">${esc(OG.d)}</textarea></label><label class="f">그림 (1200×630)<input type="file" id="ogF" accept="image/png,image/jpeg"></label></div><div id="ogV">${ogCard()}</div></div>
<div class="row"><button type="button" class="btn sm" data-act="ogCp">주소 복사</button><a class="btn sm" href="https://developers.kakao.com/tool/debugger/sharing" target="_blank" rel="noopener">카카오 캐시 초기화</a>${k ? '<button type="button" class="btn sm" data-act="ogTk">토큰 바꾸기</button>' : ''}</div>
<div class="save"><button class="btn pri" ${k ? '' : 'disabled'}>저장</button></div></form>`; }
async function ogSave() { const pg = OGD + OGK + '.html', nm = OGP.find(x => x[0] === OGK)[1], by = ' — 졸업연주 관리자 화면'; let img = OG.i;
  if (OG.n) { const p = OGD + 'og-' + OGK + '.jpg', o = await ogGh('GET', '/contents/' + p); await ogGh('PUT', '/contents/' + p, { message: '졸업연주 공유 그림 바꿈 (' + nm + ')' + by, content: OG.n.split(',')[1], sha: o ? o.sha : undefined, branch: 'main' }); img = OGH + p + '?v=' + Date.now().toString(36); }
  const f = await ogFile(pg); if (!f.h.includes('<!--/OG-->')) throw new Error('화면 파일에 공유 미리보기 자리가 없어요.');
  let h = ogSetM(f.h, 'og:title', OG.t); h = ogSetM(h, 'og:description', OG.d); h = ogSetM(h, 'description', OG.d, true); if (img) h = ogSetM(h, 'og:image', img);
  if (h !== f.h) await ogGh('PUT', '/contents/' + pg, { message: '졸업연주 공유 미리보기 바꿈 (' + nm + ')' + by, content: ogB64(h), sha: f.sha, branch: 'main' }); OG.i = OG.n || img; OG.n = ''; }
/** 이 파일의 단추. 처리했으면 true */
async function act6(d) { if (d.ogk) { OGK = d.ogk; OG = null; render(); return true; } if (d.t === 'og') { OG = null; OGT = false; } if (d.act === 'ogTk') { OGT = true; render(); return true; }
  if (d.act === 'ogCp') { await navigator.clipboard.writeText(ogUrl()); toast('주소를 복사했어요'); return true; } return false; }
document.addEventListener('input', e => { const f = e.target.form; if (!f || f.id !== 'fOg' || !OG) return; if (e.target.name === 't') OG.t = e.target.value; if (e.target.name === 'd') OG.d = e.target.value; $('ogV').innerHTML = ogCard(); });
document.addEventListener('change', run(async e => { if (e.target.id !== 'ogF' || !e.target.files[0]) return; OG.n = await ogImg(e.target.files[0]); $('ogV').innerHTML = ogCard(); }));
document.addEventListener('submit', run(async e => { const f = e.target;
  if (f.id === 'fOgT') { const v = f.elements.tok.value.trim(), old = ogTok(); localStorage.setItem('ghTok', v); try { const j = await ogGh('GET', ''); if (j && j.permissions && !j.permissions.push) throw new Error('깃허브 토큰에 쓰기 권한이 없어요.'); if (!j) throw new Error('이 토큰으로 저장소를 열 수 없어요.'); } catch (x) { old ? localStorage.setItem('ghTok', old) : localStorage.removeItem('ghTok'); throw x; } OGT = false; render(); return toast('연결했어요'); }
  if (f.id === 'fOg') { busy(1); try { await ogSave(); } finally { busy(-1); } render(); toast('저장했어요 · 1~2분 뒤 바뀌어요'); } }));
