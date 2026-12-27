/* 졸업장 · 참가증 PDF (인쇄소용, 2026-12-27): 화면에 그린 졸업장(.a4)의 글자 자리를 그대로 재서 A4 PDF 로.
   글자는 고운바탕 윤곽선(도형) · 검정 1도(K100)라 인쇄소에 글꼴이 없어도 깨지지 않음. 글꼴 cert.woff = Gowun Batang (SIL OFL) */
window.certPdf = (() => {
  const MM = 72 / 25.4, W = 210 * MM, H = 297 * MM, PX = 2100, K = W / PX, enc = new TextEncoder();
  let font = null;
  async function load() {
    if (font) return;
    if (!window.opentype) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'opentype.js?v=1.3.4'; s.onload = ok; s.onerror = () => no(new Error('PDF 도구를 불러오지 못했어요. 다시 눌러 주세요.')); document.head.append(s); });
    const r = await fetch('cert.woff?v=2'); if (!r.ok) throw new Error('졸업장 글꼴을 불러오지 못했어요. 다시 눌러 주세요.');
    const b = await r.arrayBuffer(), f = new FontFace('CertPdf', b.slice(0)); await f.load(); document.fonts.add(f); font = window.opentype.parse(b);
  }
  const zip = async u => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const n = v => String(+v.toFixed(3));
  /* 글자 하나의 윤곽선 (글꼴 단위, 2차 곡선은 3차로) */
  function outline(g) {
    let o = '', x = 0, y = 0;
    for (const c of g.path.commands) {
      if (c.type === 'M') o += `${n(c.x)} ${n(c.y)} m\n`; else if (c.type === 'L') o += `${n(c.x)} ${n(c.y)} l\n`;
      else if (c.type === 'Q') o += [x + 2 / 3 * (c.x1 - x), y + 2 / 3 * (c.y1 - y), c.x + 2 / 3 * (c.x1 - c.x), c.y + 2 / 3 * (c.y1 - c.y), c.x, c.y].map(n).join(' ') + ' c\n';
      else if (c.type === 'C') o += [c.x1, c.y1, c.x2, c.y2, c.x, c.y].map(n).join(' ') + ' c\n'; else o += 'h\n';
      if (c.type !== 'Z') { x = c.x; y = c.y; }
    }
    return o + 'f';
  }
  return async function (pages, step) {
    await load();
    const parts = [], off = []; let size = 0, last = 2;
    const put = u => { u = typeof u === 'string' ? enc.encode(u) : u; parts.push(u); size += u.length; };
    const obj = (id, dict, data) => { off[id] = size; put(`${id} 0 obj\n`); if (data) { put(`<<${dict}/Length ${data.length}>>\nstream\n`); put(data); put('\nendstream'); } else put(dict); put('\nendobj\n'); };
    put(new Uint8Array([37, 80, 68, 70, 45, 49, 46, 53, 10, 37, 226, 227, 207, 211, 10]));
    const res = ++last, G = new Map(), I = new Map(), kids = [], asc = font.ascender / (font.ascender - font.descender);
    /* 글꼴에 없는 글자(한자 · ○ 등): 이 컴퓨터 글꼴로 크게 그린 그림으로 (바탕 투명) */
    const pic = async (ch, id) => { const c = document.createElement('canvas'), z = 600; c.width = c.height = z; const x = c.getContext('2d'); x.font = `400px 'Gowun Batang','Batang','AppleMyungjo',serif`; x.fillText(ch, 0, 450); const d = x.getImageData(0, 0, z, z).data, a = new Uint8Array(z * z); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; const m = ++last, im = ++last;
      obj(m, `/Type/XObject/Subtype/Image/Width ${z}/Height ${z}/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode`, await zip(a)); obj(im, `/Type/XObject/Subtype/Image/Width ${z}/Height ${z}/ColorSpace/DeviceGray/BitsPerComponent 8/SMask ${m} 0 R/Filter/FlateDecode`, await zip(new Uint8Array(z * z)));
      obj(id, `/Type/XObject/Subtype/Form/BBox[-1000 -1000 3000 2000]/Resources<</XObject<</P ${im} 0 R>>>>`, enc.encode('q 1500 0 0 1500 0 -375 cm /P Do Q')); };
    const box = document.createElement('div'); box.setAttribute('aria-hidden', 'true'); box.style.cssText = `position:fixed;left:-9999px;top:0;width:${PX}px;visibility:hidden;pointer-events:none`;
    const css = document.createElement('style'); css.textContent = ".certpdf .a4{border:0;letter-spacing:normal;font-kerning:none}.certpdf .a4,.certpdf .a4 h2,.certpdf .a4 h3{font-family:'CertPdf'!important}"; box.className = 'certpdf';
    document.head.append(css); document.body.append(box);
    try {
      for (let i = 0; i < pages.length; i++) {
        box.innerHTML = pages[i]; const a4 = box.firstElementChild, R = a4.getBoundingClientRect(); let s = '';
        for (const im of a4.querySelectorAll('img')) {
          await im.decode(); const op = +getComputedStyle(im).opacity, key = im.src.length + '|' + im.src.slice(-60) + op, r = im.getBoundingClientRect();
          if (!I.has(key)) { const c = document.createElement('canvas'), w = c.width = im.naturalWidth, h = c.height = im.naturalHeight, x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.globalAlpha = op; x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, w, h).data, u = new Uint8Array(w * h * 3); for (let p = 0, q = 0; p < d.length; p += 4) { u[q++] = d[p]; u[q++] = d[p + 1]; u[q++] = d[p + 2]; } const id = ++last; I.set(key, id); obj(id, `/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/FlateDecode`, await zip(u)); }
          s += `q ${n(r.width * K)} 0 0 ${n(r.height * K)} ${n((r.left - R.left) * K)} ${n(H - (r.bottom - R.top) * K)} cm /I${I.get(key)} Do Q\n`;
        }
        s += '0 g\n';
        const tw = document.createTreeWalker(a4, NodeFilter.SHOW_TEXT), rg = document.createRange();
        for (let t; t = tw.nextNode();) {
          if (t.parentElement.closest('.sl')) continue; const fs = parseFloat(getComputedStyle(t.parentElement).fontSize), k = n(fs * K / font.unitsPerEm); let at = 0;
          for (const ch of t.data) {
            const p = at; at += ch.length; if (/\s/.test(ch)) continue;
            rg.setStart(t, p); rg.setEnd(t, at); const r = rg.getClientRects()[0]; if (!r) continue;
            if (!G.has(ch)) { const g = font.charToGlyph(ch); const id = ++last; G.set(ch, id); if (!g.index) await pic(ch, id); else obj(id, `/Type/XObject/Subtype/Form/BBox[-1000 -1000 3000 2000]/Filter/FlateDecode`, await zip(enc.encode(outline(g)))); }
            s += `q ${k} 0 0 ${k} ${n((r.left - R.left) * K)} ${n(H - (r.top - R.top + r.height * asc) * K)} cm /G${G.get(ch)} Do Q\n`;
          }
        }
        const c = ++last, pg = ++last; obj(c, '/Filter/FlateDecode', await zip(enc.encode(s))); obj(pg, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${n(W)} ${n(H)}]/TrimBox[0 0 ${n(W)} ${n(H)}]/Resources ${res} 0 R/Contents ${c} 0 R>>`); kids.push(pg);
        if (i % 10 === 9) { if (step) step(i + 1); await new Promise(r => setTimeout(r)); }
      }
    } finally { box.remove(); css.remove(); }
    obj(res, `<</XObject<<${[...G.values()].map(i => `/G${i} ${i} 0 R`).join('')}${[...I.values()].map(i => `/I${i} ${i} 0 R`).join('')}>>>>`);
    obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${kids.length}/Kids[${kids.map(i => i + ' 0 R').join(' ')}]>>`);
    const x = size; put(`xref\n0 ${last + 1}\n0000000000 65535 f \n`); for (let i = 1; i <= last; i++) put(String(off[i]).padStart(10, '0') + ' 00000 n \n'); put(`trailer\n<</Size ${last + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  };
})();
