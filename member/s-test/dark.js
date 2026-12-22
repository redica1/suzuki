/* 다크모드 공통 고침 (2026-12-22 사용자 「다크모드 시각상태 전부 점검」)
 * 화면마다 #fff · #333 처럼 박아 둔 색이 다크모드에서 그대로 남아 흰 칸에 흰 글씨가 되던 것을 한곳에서 맞춤.
 *  · 스타일의 박힌 색을 변수로 바꿔, 다크일 때만 어두운 색 · 밝은 글씨로. 밝은 화면에서는 아무 일도 안 함
 *  · 종이(행사 책자 · 공문 · 명찰 미리보기)와 인쇄는 늘 흰 바탕 검은 글씨 그대로 → PAPER 에 적음
 *  · 새로 만든 화면도 저절로 맞음. 색을 다크에서도 그대로 두려면 그 요소에 data-dk="keep" */
(function () {
  var MQ = window.matchMedia && matchMedia('(prefers-color-scheme: dark)');
  if (!MQ || !window.CSS || !CSS.supports('color', 'var(--x)')) return;
  var PAPER = window.DK_PAPER || '.bls,.dkpaper';
  var forced = document.documentElement.getAttribute('data-theme');
  var VARS = {}, LIGHT = {}, OWN = {}, sheet = null, dirty = false, on = false;
  /* 색 정의가 아예 없는 화면(캠프포털 등)에 쓰는 어두운 색 */
  var DEF = { '--bg': '#0c1918', '--surface': '#132423', '--sunk': '#182e2d', '--line': '#24403e', '--ink': '#e4f2f1', '--muted': '#9fbcba', '--faint': '#7f9b99', '--accent': '#5fd4cf', '--accent-soft': '#163634', '--soft': '#163634', '--card': '#132423', '--band': '#0b4f4d' };

  function rgb(s) {
    s = String(s).trim(); var m;
    if (/^white$/i.test(s)) return [255, 255, 255, 1]; if (/^black$/i.test(s)) return [0, 0, 0, 1];
    if ((m = s.match(/^#([0-9a-f]{3,8})$/i))) { var h = m[1]; if (h.length < 5) h = h.replace(/./g, '$&$&'); return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }).concat(h.length === 8 ? parseInt(h.substr(6, 2), 16) / 255 : 1); }
    if ((m = s.match(/^rgba?\(([^)]+)\)$/i))) { var a = m[1].split(/[,\s\/]+/).filter(Boolean).map(parseFloat); return [a[0], a[1], a[2], a[3] == null ? 1 : a[3]]; }
    return null;
  }
  function lum(c) { var f = function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }
  function hsl(c) { var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n, l = (x + n) / 2, h = 0;
    if (d) h = x === r ? ((g - b) / d + 6) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: Math.round(h * 60), s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l: l, d: d }; }
  function out(h, s, l, a) { return 'hsl(' + h + ' ' + Math.round(s * 100) + '% ' + Math.round(l * 100) + '%' + (a < 1 ? ' / ' + a : '') + ')'; }
  function isBright(c) { return c[3] >= .5 && lum(c) > .42; }
  function mapBg(c) { var x = hsl(c); if (c[3] < 1) return out(170, .3, .1, c[3]);
    if (x.d < .035) return x.l > .985 ? 'var(--surface)' : 'var(--sunk)';
    return out(x.h, Math.min(.42, .22 + x.d * .5), .15 + Math.min(.1, x.d * .16), 1); }
  function mapTx(c) { var x = hsl(c); if (x.d < .1 || (x.d < .16 && x.l < .3)) return x.l < .3 ? 'var(--ink)' : 'var(--muted)';
    return out(x.h, Math.min(.68, Math.max(.45, x.s)), x.h > 200 && x.h < 290 ? .79 : .69, 1); }
  function mapLn(c) { var x = hsl(c); return x.d < .12 ? 'var(--line)' : out(x.h, .35, .34, 1); }
  /* 원래 색 → 변수 하나 (role: b 바탕 · t 글씨 · l 선) */
  function v(role, c, raw) { var id = '--dk' + role + '-' + c.slice(0, 3).map(function (n) { return ('0' + Math.round(n).toString(16)).slice(-2); }).join('') + (c[3] < 1 ? Math.round(c[3] * 100) : '');
    if (!VARS[id]) { VARS[id] = [raw, role === 'b' ? mapBg(c) : role === 't' ? mapTx(c) : mapLn(c)]; dirty = true; } return 'var(' + id + ')'; }

  var COL = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi, SIDES = ['top', 'right', 'bottom', 'left'];
  function fix(st, sel) {
    var pr = function (k) { return st.getPropertyPriority(k); }, set = function (k, x) { st.setProperty(k, x, pr(k)); };
    var bs = st.getPropertyValue('background-color'), sh = st.getPropertyValue('background'), b = rgb(bs), ts = st.getPropertyValue('color'), t = rgb(ts), kept = false;
    if (b && b[3] >= .5) {
      var h = hsl(b), solid = t && lum(b) < .72 && h.d > .3 && lum(t) < .3;   /* 노랑 · 주황 단추처럼 진한 바탕 + 검은 글씨는 그대로 */
      if (isBright(b) && !solid) set('background-color', v('b', b, bs)); else { kept = true; if (!t && !st.getPropertyValue('color') && lum(b) < .2 && b[3] > .9 && /bad|err|toast/i.test(sel || '')) set('color', '#fff'); }
    } else { var vm = (sh || bs).match(/^\s*var\((--[\w-]+)/), dv = vm && rgb(darkVal(vm[1]));   /* 바탕이 변수: 다크에서 밝아지는 색(청록 · 주황 단추 등) 위의 흰 글씨는 진한 글씨로 */
      if (dv && lum(dv) > .3 && t && lum(t) > .85 && sel && /(^|[\s,>])(header|\.hd|\.band)\s*$/.test(sel) && rgb(LIGHT[vm[1]] || '')) {   /* 화면 맨 위 띠: 밝은 청록 대신 짙은 색 + 흰 글씨 */
        var hc = hsl(rgb(LIGHT[vm[1]])), hid = '--dkh' + vm[1]; kept = true; if (!VARS[hid]) { VARS[hid] = ['var(' + vm[1] + ')', out(hc.h, Math.min(.7, hc.s), .2, 1)]; dirty = true; } set('background', 'var(' + hid + ')'); }
      else if (dv && lum(dv) > .3) { kept = true; if (t && lum(t) > .85) set('color', 'var(--dk-on)'); } }
    for (var q = 0, names = [].slice.call(st); q < names.length; q++) { var nm = names[q]; if (nm.slice(0, 2) !== '--' || nm.slice(0, 4) === '--dk') continue; var raw = st.getPropertyValue(nm).trim(), nc = rgb(raw);   /* .칸{--칸색:#…} 처럼 그 칸에만 쓰는 색 */
      if (nc && isBright(nc)) set(nm, v('b', nc, raw)); else if (nc && lum(nc) < .145) set(nm, v('t', nc, raw)); }
    var bi = st.getPropertyValue('background-image');
    if (bi && /gradient/.test(bi) && COL.test(bi)) { COL.lastIndex = 0; var n = bi.replace(COL, function (m) { var c = rgb(m); return c && isBright(c) ? v('b', c, m) : m; }); if (n !== bi) set('background-image', n); }
    COL.lastIndex = 0;
    if (t && !kept && t[3] >= .5 && lum(t) < .3) set('color', v('t', t, ts));
    SIDES.forEach(function (s) { var k = 'border-' + s + '-color', x = st.getPropertyValue(k), c = rgb(x); if (c && c[3] >= .5 && (lum(c) > .5 || lum(c) < .03)) set(k, v('l', c, x)); });
    ['fill', 'stroke'].forEach(function (k) { var x = st.getPropertyValue(k), c = rgb(x); if (c && c[3] >= .5 && lum(c) < .2) set(k, v('t', c, x)); });
  }
  function rules(L, top) {
    for (var i = 0; i < L.length; i++) { var r = L[i];
      if (r.type === 4) { var m = r.media.mediaText; if (/print|color-scheme/.test(m)) { if (top && /dark/.test(m)) own(r.cssRules); continue; } rules(r.cssRules, top); }
      else if (r.type === 12) rules(r.cssRules, top);
      else if (r.type === 1) {
        if (/data-theme/.test(r.selectorText)) { if (top && /data-theme="?'?dark/.test(r.selectorText)) own([r]); continue; }
        if (/:root|^html$/.test(r.selectorText)) { if (top) for (var j = 0; j < r.style.length; j++) { var k = r.style[j]; if (k.indexOf('--') === 0 && k.indexOf('--dk') !== 0) LIGHT[k] = r.style.getPropertyValue(k).trim(); } if (!top && !/^(:root|html)$/.test(r.selectorText.trim())) fix(r.style); continue; }
        if (!top) fix(r.style, r.selectorText); } } }
  function darkVal(n) { if (OWN[n]) return OWN[n]; if (LIGHT[n] && Object.keys(OWN).length) return /^--(bad|err|warn|ok|danger|accentD|tealD)$/.test(n) ? '#cccccc' : LIGHT[n]; if (DEF[n]) return DEF[n]; var c = rgb(LIGHT[n] || ''); return c ? (isBright(c) ? '#132423' : lum(c) < .3 ? '#cccccc' : LIGHT[n]) : /^--(tealD|accentD|teal|pri|brand)$/.test(n) ? '#5fd4cf' : ''; }
  function own(L) { for (var i = 0; i < L.length; i++) { var r = L[i]; if (r.type === 1 && /:root/.test(r.selectorText) && /^\S+$/.test(r.selectorText.trim())) for (var j = 0; j < r.style.length; j++) if (r.style[j].indexOf('--') === 0) OWN[r.style[j]] = r.style.getPropertyValue(r.style[j]).trim(); } }
  function sheets() { var N = []; [].forEach.call(document.styleSheets, function (s) { var n = s.ownerNode; if (!n || n.__dk || n === sheet) return; var L; try { L = s.cssRules; } catch (e) { return; } if (!L) return; n.__dk = 1; dirty = true; rules(L, true); N.push(L); }); N.forEach(function (L) { rules(L, false); }); }   /* 먼저 색 변수를 다 모으고(true), 그다음 박힌 색을 바꿈(false) */

  /* 태그에 바로 적은 색 (style="…") — 종이 안 · 고쳐 쓰는 글 안은 건드리지 않음 (저장되는 글이 바뀌지 않게) */
  var SKIP = PAPER + ',[contenteditable="true"],[data-dk="keep"]';
  function inl(root) { if (root.nodeType !== 1) return; var L = [].slice.call(root.querySelectorAll('[style*="#"],[style*="rgb"]')); if (root.hasAttribute('style')) L.push(root);
    L.forEach(function (e) { if (e.closest(SKIP)) return; fix(e.style); }); }

  function write() {
    if (!dirty) return; dirty = false;
    if (!sheet) { sheet = document.createElement('style'); sheet.id = 'dkCss'; sheet.__dk = 1; }
    var L = '', D = '', none = !Object.keys(OWN).length, k;
    for (k in VARS) { L += k + ':' + VARS[k][0] + ';'; D += k + ':' + VARS[k][1] + ';'; }
    var page = ''; for (k in LIGHT) page += k + ':' + LIGHT[k] + ';';
    if (!LIGHT['--card']) page += '--card:#fff;'; if (!LIGHT['--soft']) page += '--soft:initial;';
    if (none) for (k in LIGHT) { if (DEF[k]) { D += k + ':' + DEF[k] + ';'; continue; } var c = rgb(LIGHT[k]); if (!c) continue; if (isBright(c)) D += k + ':' + mapBg(c) + ';'; else if (lum(c) < .3) D += k + ':' + mapTx(c) + ';'; }
    else for (k in LIGHT) if (!OWN[k] && /^--(bad|err|warn|ok|danger|accentD|tealD)$/.test(k)) { var c2 = rgb(LIGHT[k]); if (c2 && lum(c2) < .3) D += k + ':' + mapTx(c2) + ';'; }
    ['--surface', '--sunk', '--ink', '--muted', '--line', '--card', '--soft', '--accent-soft', '--band', '--bg', '--faint', '--accent'].forEach(function (n) { if (!LIGHT[n] && !OWN[n]) D += n + ':' + (n === '--card' && (LIGHT['--surface'] || OWN['--surface']) ? 'var(--surface)' : DEF[n]) + ';'; });
    ['--tealD', '--accentD', '--teal', '--pri', '--brand'].forEach(function (n) { if (!LIGHT[n] && !OWN[n]) D += n + ':#5fd4cf;'; });
    L += '--dk-on:#fff;--dk-inv:#fff;'; D += '--dk-on:#062221;--dk-inv:#0c1918;color-scheme:dark;';
    var paper = page + L + 'color-scheme:light;';
    sheet.textContent = ':root{' + L + '}\n@media screen and (prefers-color-scheme:dark){:root:not([data-theme="light"]){' + D + '}\n:is(' + PAPER + '){' + paper + 'color:var(--ink,#111)}\n' +
      'body:not([data-dk="keep"]){background-color:var(--bg);color:var(--ink)}\n:where(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]),select,textarea){background-color:var(--surface);color:var(--ink);border-color:var(--line)}\n::placeholder{color:var(--faint,#7f9b99)}}\n@media print{:root,:root:not([data-theme]){' + paper + '}}';
    (document.head || document.documentElement).appendChild(sheet);
  }
  function all() { sheets(); if (document.body) inl(document.body); write(); }
  function start() { if (on || !MQ.matches || forced === 'light') return; on = true; all();
    new MutationObserver(function (M) { var css = false; M.forEach(function (m) { if (m.type === 'attributes') { var e = m.target; if (e.__dkA) { e.__dkA = 0; return; } var s = e.getAttribute('style') || ''; if (/#|rgb/.test(s) && !e.closest(SKIP)) { fix(e.style); if (e.getAttribute('style') !== s) e.__dkA = 1; } return; }
      [].forEach.call(m.addedNodes, function (n) { if (n.nodeType !== 1 || n === sheet) return; if (n.tagName === 'STYLE' || n.tagName === 'LINK') css = true; else inl(n); }); }); if (css) sheets(); write(); })
      .observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    document.addEventListener('DOMContentLoaded', all); }
  start(); if (MQ.addEventListener) MQ.addEventListener('change', start);
})();
