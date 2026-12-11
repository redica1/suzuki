/* =====================================================================
 * 스즈키 캠프 — 구글 앱스크립트 흉내 (Supabase Edge Function 안에서 Code.js 를 그대로 돌림)
 * 2026-11-30
 *
 *  · 시트 = Postgres 표 gs_sheet (스프레드시트 ID · 탭 이름 · 2차원 값 JSON · rev)
 *  · 한 요청 = 한 번 실행. 코드가 아직 안 읽은 탭 · 캐시 키를 찾으면 Need 를 던지고,
 *    바깥(index.ts)이 그 탭을 읽어 와서 처음부터 다시 돌림 (쓰기는 모두 메모리에만 있다가 끝에 한꺼번에 저장)
 *  · LockService 잠금을 만나면 Need(lock) → 잠금을 잡고 처음부터 다시 돌림
 *  · 메일 · 외부 POST 는 저장이 끝난 뒤에 보냄 (실패해도 접수는 남음)
 * ===================================================================== */
(function (root) {
  'use strict';

  class Need extends Error {
    constructor(kind, key) { super('NEED ' + kind + ' ' + key); this.need = { kind, key }; }
  }

  /* ---------------- 작은 도구 ---------------- */
  const pad = (n, w) => String(n).padStart(w || 2, '0');
  const colName = c => { let s = ''; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
  const colNum = s => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n; };

  /* 값 저장 형식: 문자열 · 숫자 · 참거짓 그대로, 날짜는 {$d: ISO} */
  const enc = v => v instanceof Date ? { $d: v.toISOString() } : (v == null ? '' : v);
  const dec = v => (v && typeof v === 'object' && v.$d) ? new KDate(v.$d) : v;

  /* ---------------- 날짜 (Utilities.formatDate) ---------------- */
  const TZ_OFF = { 'Asia/Seoul': 540, 'GMT': 0, 'UTC': 0, 'Etc/GMT': 0, 'GMT+9': 540, 'GMT+09:00': 540 };
  function tzParts(d, tz) {
    const off = TZ_OFF[tz] != null ? TZ_OFF[tz] : 540;
    const t = new Date(d.getTime() + off * 60000);
    return { y: t.getUTCFullYear(), M: t.getUTCMonth() + 1, d: t.getUTCDate(), H: t.getUTCHours(), m: t.getUTCMinutes(), s: t.getUTCSeconds(), S: t.getUTCMilliseconds(), E: t.getUTCDay(), off };
  }
  function formatDate(d, tz, fmt) {
    if (!(d instanceof Date)) d = new Date(d);
    if (isNaN(d.getTime())) throw new Error('Utilities.formatDate: 날짜가 아니에요');
    const p = tzParts(d, tz);
    const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let out = '', i = 0;
    while (i < fmt.length) {
      const ch = fmt[i];
      if (ch === "'") { const j = fmt.indexOf("'", i + 1); out += fmt.slice(i + 1, j < 0 ? fmt.length : j); i = j < 0 ? fmt.length : j + 1; continue; }
      let n = 1; while (fmt[i + n] === ch) n++;
      const tok = ch.repeat(n);
      switch (ch) {
        case 'y': out += n === 2 ? pad(p.y % 100) : String(p.y); break;
        case 'M': out += n >= 3 ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][p.M - 1] : n >= 2 ? pad(p.M) : String(p.M); break;
        case 'd': out += n >= 2 ? pad(p.d) : String(p.d); break;
        case 'H': out += n >= 2 ? pad(p.H) : String(p.H); break;
        case 'h': { const h = p.H % 12 || 12; out += n >= 2 ? pad(h) : String(h); break; }
        case 'm': out += n >= 2 ? pad(p.m) : String(p.m); break;
        case 's': out += n >= 2 ? pad(p.s) : String(p.s); break;
        case 'S': out += pad(p.S, 3).slice(0, n); break;
        case 'E': out += DAYS[p.E]; break;
        case 'a': out += p.H < 12 ? 'AM' : 'PM'; break;
        case 'X': case 'Z': { const o = p.off, sg = o < 0 ? '-' : '+', a = Math.abs(o); out += sg + pad(Math.floor(a / 60)) + (ch === 'X' && n >= 3 ? ':' : '') + pad(a % 60); break; }
        default: out += tok;
      }
      i += n;
    }
    return out;
  }


  /* ---------------- 한국 시간 Date (서버 시간대가 UTC 여도 앱스크립트처럼 서울 시간으로) ---------------- */
  const KOFF = 9 * 3600000;
  const NoZone = s => !/(Z|[+-]\d{2}:?\d{2}|GMT|UTC)\s*$/i.test(s);
  class KDate extends Date {
    constructor(...a) {
      if (a.length === 0) super();
      else if (a.length === 1) {
        const v = a[0];
        if (typeof v === 'string') {
          const s = v.trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(s)) super(s);                       // 날짜만 = UTC (표준과 같음)
          else if (NoZone(s)) { const t = Date.parse(s); super(isNaN(t) ? NaN : t - new Date(t).getTimezoneOffset() * 60000 - KOFF); }   // 시간대 없는 글자 = 서울 시간
          else super(s);
        } else super(v instanceof Date ? v.getTime() : v);
      } else super(Date.UTC(a[0], a[1], a.length > 2 ? a[2] : 1, a[3] || 0, a[4] || 0, a[5] || 0, a[6] || 0) - KOFF);
    }
    _k() { return new Date(this.getTime() + KOFF); }
    _s(f) { const t = this._k(); f(t); this.setTime(t.getTime() - KOFF); return this.getTime(); }
    getFullYear() { return this._k().getUTCFullYear(); } getMonth() { return this._k().getUTCMonth(); } getDate() { return this._k().getUTCDate(); }
    getDay() { return this._k().getUTCDay(); } getHours() { return this._k().getUTCHours(); } getMinutes() { return this._k().getUTCMinutes(); }
    getSeconds() { return this._k().getUTCSeconds(); } getMilliseconds() { return this._k().getUTCMilliseconds(); } getYear() { return this.getFullYear() - 1900; }
    setFullYear(y, m, d) { return this._s(t => t.setUTCFullYear(y, m == null ? t.getUTCMonth() : m, d == null ? t.getUTCDate() : d)); }
    setMonth(m, d) { return this._s(t => t.setUTCMonth(m, d == null ? t.getUTCDate() : d)); }
    setDate(d) { return this._s(t => t.setUTCDate(d)); }
    setHours(h, m, s, ms) { return this._s(t => t.setUTCHours(h, m == null ? t.getUTCMinutes() : m, s == null ? t.getUTCSeconds() : s, ms == null ? t.getUTCMilliseconds() : ms)); }
    setMinutes(m, s, ms) { return this._s(t => t.setUTCMinutes(m, s == null ? t.getUTCSeconds() : s, ms == null ? t.getUTCMilliseconds() : ms)); }
    setSeconds(s, ms) { return this._s(t => t.setUTCSeconds(s, ms == null ? t.getUTCMilliseconds() : ms)); }
    getTimezoneOffset() { return -540; }
    toDateString() { const t = this._k(); return t.toUTCString().slice(0, 16); }
    toString() { return isNaN(this.getTime()) ? 'Invalid Date' : formatDate(this, 'Asia/Seoul', "EEE MMM dd yyyy HH:mm:ss 'GMT+0900 (Korean Standard Time)'"); }
    static parse(s) { return new KDate(s).getTime(); }
  }

  /* ---------------- SHA-256 (동기) ---------------- */
  const K256 = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  /* 12-01 MD5 (통장 거래ID 용 — 구글 Utilities.computeDigest(MD5) 와 같은 값) */
function md5_(bytes) {
  const K = new Uint32Array(64), S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  const n = bytes.length, total = (((n + 8) >>> 6) + 1) * 64, m = new Uint8Array(total); m.set(bytes); m[n] = 0x80;
  const bits = n * 8; for (let i = 0; i < 8; i++) m[total - 8 + i] = Math.floor(bits / Math.pow(2, 8 * i)) & 255;
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476; const M = new Uint32Array(16);
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) M[i] = m[o + i * 4] | (m[o + i * 4 + 1] << 8) | (m[o + i * 4 + 2] << 16) | (m[o + i * 4 + 3] << 24);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) >>> 0; A = D; D = C; C = B; B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16); [a0, b0, c0, d0].forEach((v, j) => { for (let i = 0; i < 4; i++) out[j * 4 + i] = (v >>> (8 * i)) & 255; }); return out;
}
function sha256(bytes) {
    const l = bytes.length, bl = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(bl);
    m.set(bytes); m[l] = 0x80; const bits = l * 8;
    m[bl - 4] = (bits >>> 24) & 255; m[bl - 3] = (bits >>> 16) & 255; m[bl - 2] = (bits >>> 8) & 255; m[bl - 1] = bits & 255;
    m[bl - 5] = Math.floor(bits / 4294967296) & 255;
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
    for (let o = 0; o < bl; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = (m[o + i * 4] << 24) | (m[o + i * 4 + 1] << 16) | (m[o + i * 4 + 2] << 8) | m[o + i * 4 + 3];
      for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3); const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10); W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0; }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7)), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K256[i] + W[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10)), mj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32); for (let i = 0; i < 8; i++) { out[i * 4] = H[i] >>> 24; out[i * 4 + 1] = (H[i] >>> 16) & 255; out[i * 4 + 2] = (H[i] >>> 8) & 255; out[i * 4 + 3] = H[i] & 255; }
    return out;
  }
  function hmacSha256(key, msg) {
    if (key.length > 64) key = sha256(key);
    const k = new Uint8Array(64); k.set(key);
    const ip = new Uint8Array(64 + msg.length), op = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) { ip[i] = k[i] ^ 0x36; op[i] = k[i] ^ 0x5c; }
    ip.set(msg, 64); op.set(sha256(ip), 64); return sha256(op);
  }
  const TE = new TextEncoder(), TD = new TextDecoder();
  const toU8 = v => v instanceof Uint8Array ? v : Array.isArray(v) ? Uint8Array.from(v.map(x => x & 255)) : TE.encode(String(v));
  const toSigned = u8 => Array.from(u8, b => b > 127 ? b - 256 : b);
  function b64enc(v, web) {
    const u8 = toU8(v); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    let r = btoa(s); if (web) r = r.replace(/\+/g, '-').replace(/\//g, '_'); return r;
  }
  function b64dec(s, web) {
    s = String(s); if (web || /[-_]/.test(s)) s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s); return toSigned(Uint8Array.from(bin, c => c.charCodeAt(0)));
  }

  /* ---------------- Blob ---------------- */
  class Blob {
    constructor(data, type, name) { this._b = data == null ? new Uint8Array(0) : toU8(data); this._t = type || 'text/plain'; this._n = name || ''; }
    getBytes() { return toSigned(this._b); }
    getDataAsString() { return TD.decode(this._b); }
    getContentType() { return this._t; }
    setContentType(t) { this._t = t; return this; }
    getName() { return this._n; }
    setName(n) { this._n = n; return this; }
    copyBlob() { return new Blob(this._b.slice(), this._t, this._n); }
    getAs() { return this; }
  }

  /* =====================================================================
   *  실행 환경 하나 = 요청 한 번. store = { sheets, props, cache } 미리 읽은 것
   * ===================================================================== */
  function makeEnv(store, opt) {
    opt = opt || {};
    const ACTIVE = opt.activeId;            // 이 앱의 「캠프 DB」 스프레드시트 ID
    
    const dirty = { sheets: new Map(), props: new Map(), cache: new Map(), created: new Set(), deleted: new Set() };
    const after = { mails: [], posts: [], logs: [] };
    const needs = [];
    const need = (kind, k) => { const e = new Need(kind, k); needs.push(e.need); return e; };   /* 코드가 try/catch 로 삼켜도 여기 남음 */

    /* ---------- 시트 ---------- */
    const key = (ss, name) => ss + '\u0000' + name;
    /* 이 실행에서만 쓰는 사본 (처음부터 다시 돌 때 앞 실행이 메모리에 쓴 것이 섞이지 않게) */
    const local = new Map(), localIdx = new Map(), gone = new Set(), reads = new Map(), appends = new Map();   /* appends: 읽지 않고 덧붙이기만 한 탭 (기록 등) */
    function sheetData(ss, name) {
      const k = key(ss, name);
      if (local.has(k)) return local.get(k);
      if (!gone.has(k) && store.sheets.has(k)) { const d = store.sheets.get(k); const c = { rows: d.rows.map(r => Array.isArray(r) ? r.slice() : []), sid: d.sid, rev: d.rev, isNew: !!d.isNew }; local.set(k, c); reads.set(k, d.rev);
        if (appends.has(k)) { const add = appends.get(k); appends.delete(k); for (const row of add) { let n = c.rows.length; while (n > 0 && !(c.rows[n - 1] || []).some(v => v !== '' && v != null)) n--; c.rows.length = n; c.rows.push(row); } touch(ss, name); }
        return c; }
      throw need('sheet', k);
    }
    function sheetNames(ss) {
      if (localIdx.has(ss)) return localIdx.get(ss);
      if (store.index.has(ss)) { const v = store.index.get(ss); if (v === null) throw new Error('Exception: 문서를 찾을 수 없어요 (' + ss + ')'); const c = v.slice(); localIdx.set(ss, c); return c; }
      throw need('index', ss);
    }
    function touch(ss, name) { dirty.sheets.set(key(ss, name), true); }

    class Range {
      constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
      _d() { return this.sh._data(); }
      getRow() { return this.r; } getColumn() { return this.c; } getLastRow() { return this.r + this.nr - 1; } getLastColumn() { return this.c + this.nc - 1; }
      getNumRows() { return this.nr; } getNumColumns() { return this.nc; } getHeight() { return this.nr; } getWidth() { return this.nc; }
      getSheet() { return this.sh; }
      getA1Notation() { return colName(this.c) + this.r + (this.nr > 1 || this.nc > 1 ? ':' + colName(this.c + this.nc - 1) + (this.r + this.nr - 1) : ''); }
      getValues() { const d = this._d().rows, out = []; for (let i = 0; i < this.nr; i++) { const row = d[this.r - 1 + i] || [], o = []; for (let j = 0; j < this.nc; j++) { const v = row[this.c - 1 + j]; o.push(v === undefined || v === null ? '' : (typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : dec(v)));   /* 12-11: 구글 시트처럼 앞 ' (글자 표시)는 값에서 뺌 — 개인레슨 시간 '09:00 → 09:00 */ } out.push(o); } return out; }
      getDisplayValues() { return this.getValues().map(r => r.map(dispOf)); }
      getValue() { return this.getValues()[0][0]; }
      getDisplayValue() { return this.getDisplayValues()[0][0]; }
      setValues(vals) {
        if (!Array.isArray(vals) || vals.length !== this.nr) throw new Error('setValues: 줄 수가 범위(' + this.nr + ')와 달라요 (' + (vals && vals.length) + ')');
        const d = this._d();
        for (let i = 0; i < this.nr; i++) {
          if (!Array.isArray(vals[i]) || vals[i].length !== this.nc) throw new Error('setValues: 칸 수가 범위(' + this.nc + ')와 달라요 (' + (vals[i] && vals[i].length) + ')');
          const ri = this.r - 1 + i; while (d.rows.length <= ri) d.rows.push([]);
          const row = d.rows[ri]; for (let j = 0; j < this.nc; j++) { const ci = this.c - 1 + j; while (row.length < ci) row.push(''); row[ci] = enc(normIn(vals[i][j])); }
        }
        this.sh._dirty(); return this;
      }
      setValue(v) { const vals = []; for (let i = 0; i < this.nr; i++) { const r = []; for (let j = 0; j < this.nc; j++) r.push(v); vals.push(r); } return this.setValues(vals); }
      clearContent() { const d = this._d(); for (let i = 0; i < this.nr; i++) { const row = d.rows[this.r - 1 + i]; if (!row) continue; for (let j = 0; j < this.nc; j++) if (this.c - 1 + j < row.length) row[this.c - 1 + j] = ''; } this.sh._dirty(); return this; }
      clear() { return this.clearContent(); }
      clearFormat() { return this; }
      getNote() { return ''; } getNotes() { return this.getValues().map(r => r.map(() => '')); }
      getFormulas() { return this.getValues().map(r => r.map(() => '')); }
      getBackgrounds() { return this.getValues().map(r => r.map(() => '#ffffff')); }
      getBackground() { return '#ffffff'; }
      getBorder() { return null; }
      getMergedRanges() { return []; }
      getRichTextValue() { const t = this.getDisplayValue(); return { getText: () => t, getRuns: () => [], getLinkUrl: () => null }; }
      getRichTextValues() { return this.getDisplayValues().map(r => r.map(t => ({ getText: () => t, getRuns: () => [], getLinkUrl: () => null }))); }
      offset(dr, dc, nr, nc) { return new Range(this.sh, this.r + dr, this.c + dc, nr || this.nr, nc || this.nc); }
      createTextFinder(q) { const self = this; let mc = false; return { matchCase(b) { mc = b; return this; }, matchEntireCell() { return this; }, useRegularExpression() { return this; }, findAll() { const out = []; const v = self.getDisplayValues(); v.forEach((row, i) => row.forEach((x, j) => { if (mc ? x.includes(q) : x.toLowerCase().includes(String(q).toLowerCase())) out.push(new Range(self.sh, self.r + i, self.c + j, 1, 1)); })); return out; }, findNext() { return this.findAll()[0] || null; } }; }
      sort() { return this; }
    }
    /* 서식 함수(set…/merge 등)는 모두 그대로 통과 */
    const FMT_OK = /^(set|merge|break|protect|insertCheckboxes|removeCheckboxes|activate|autoResize|apply|copyTo|copyFormatToRange|trimWhitespace|shiftRow|shiftColumn)/;
    function R(sh, r, c, nr, nc) { const rg = new Range(sh, r, c, nr, nc); let px; px = new Proxy(rg, { get(t, p) { if (p in t) { const v = t[p]; return typeof v === 'function' ? function () { const out = v.apply(t, arguments); return out === t ? px : out; } : v; } if (typeof p === 'string' && FMT_OK.test(p)) return () => px; if (typeof p === 'string' && /^get/.test(p)) return () => null; return undefined; } }); return px; }

    function dispOf(v) {
      if (v instanceof Date) return formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss').replace(/ 00:00:00$/, '');
      if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
      return v === null || v === undefined ? '' : String(v);
    }
    function normIn(v) { if (v === undefined || v === null) return ''; if (typeof v === 'number' && !isFinite(v)) return '#NUM!'; return v; }

    class Sheet {
      constructor(ss, name) { this.ss = ss; this.name = name; }
      _data() { return sheetData(this.ss.id, this.name); }
      _dirty() { touch(this.ss.id, this.name); }
      getName() { return this.name; }
      getSheetId() { return this._data().sid; }
      getIndex() { return sheetNames(this.ss.id).indexOf(this.name) + 1; }
      getParent() { return this.ss; }
      getLastRow() { const rows = this._data().rows; for (let i = rows.length - 1; i >= 0; i--) { const r = rows[i]; if (r && r.some(v => v !== '' && v !== null && v !== undefined)) return i + 1; } return 0; }
      getLastColumn() { let m = 0; for (const r of this._data().rows) { if (!r) continue; for (let j = r.length - 1; j >= m; j--) { const v = r[j]; if (v !== '' && v !== null && v !== undefined) { m = j + 1; break; } } } return m; }
      getMaxRows() { return Math.max(1000, this._data().rows.length); }
      getMaxColumns() { return Math.max(26, this.getLastColumn()); }
      getRange(a, b, c, d) {
        if (typeof a === 'string') {
          let s = a; if (s.includes('!')) s = s.split('!').pop();
          const m = s.replace(/\$/g, '').match(/^([A-Z]+)?(\d+)?(?::([A-Z]+)?(\d+)?)?$/i); if (!m) throw new Error('getRange: 주소를 못 읽었어요 ' + a);
          const c1 = m[1] ? colNum(m[1]) : 1, r1 = m[2] ? +m[2] : 1;
          const c2 = m[3] ? colNum(m[3]) : (m[4] && !m[3] ? this.getMaxColumns() : (m[3] === undefined && m[4] === undefined ? c1 : this.getMaxColumns()));
          const r2 = m[4] ? +m[4] : (m[3] !== undefined || (m[1] && !m[2]) ? Math.max(this.getLastRow(), r1) : r1);
          return R(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
        }
        if (!(a >= 1) || !(b >= 1)) throw new Error('getRange: 줄 · 칸 번호가 틀렸어요 (' + a + ', ' + b + ')');
        const nr = c == null ? 1 : c, nc = d == null ? 1 : d;
        if (!(nr >= 1) || !(nc >= 1)) throw new Error('The number of rows in the range must be at least 1.');
        return R(this, a, b, nr, nc);
      }
      getDataRange() { return R(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
      appendRow(arr) { const k = key(this.ss.id, this.name); if (!local.has(k)) { sheetNames(this.ss.id); if (!appends.has(k)) appends.set(k, []); appends.get(k).push(arr.map(v => enc(normIn(v)))); return this; } const d = this._data(), at = this.getLastRow(); d.rows.length = at; d.rows.push(arr.map(v => enc(normIn(v)))); this._dirty(); return this; }
      deleteRow(r) { const d = this._data(); if (r - 1 < d.rows.length) d.rows.splice(r - 1, 1); this._dirty(); return this; }
      deleteRows(r, n) { const d = this._data(); d.rows.splice(r - 1, n); this._dirty(); return this; }
      insertRowsAfter(r, n) { const d = this._data(); if (r < d.rows.length) d.rows.splice(r, 0, ...Array.from({ length: n }, () => [])); this._dirty(); return this; }
      insertRowsBefore(r, n) { return this.insertRowsAfter(r - 1, n); }
      insertRowAfter(r) { return this.insertRowsAfter(r, 1); } insertRowBefore(r) { return this.insertRowsAfter(r - 1, 1); }
      insertColumnsAfter(c, n) { const d = this._data(); d.rows.forEach(row => { if (row && c < row.length) row.splice(c, 0, ...Array(n).fill('')); }); this._dirty(); return this; }
      deleteColumns(c, n) { const d = this._data(); d.rows.forEach(row => { if (row) row.splice(c - 1, n); }); this._dirty(); return this; }
      deleteColumn(c) { return this.deleteColumns(c, 1); }
      clear() { this._data().rows = []; this._dirty(); return this; }
      clearContents() { return this.clear(); }
      setName(n) { const ssid = this.ss.id, old = this.name, d = this._data(); const names = sheetNames(ssid); names[names.indexOf(old)] = n; local.delete(key(ssid, old)); gone.add(key(ssid, old)); local.set(key(ssid, n), d); gone.delete(key(ssid, n)); dirty.deleted.add(key(ssid, old)); dirty.created.add(key(ssid, n)); this.name = n; this._dirty(); return this; }
      isSheetHidden() { return false; }
      getRowHeight() { return 21; } getColumnWidth() { return 100; }
      getFrozenRows() { return 1; } getFrozenColumns() { return 0; }
      activate() { return this; } showSheet() { return this; } hideSheet() { return this; }
      getProtections() { return []; } getCharts() { return []; } getImages() { return []; }
      getType() { return 'GRID'; }
      createTextFinder(q) { return this.getDataRange().createTextFinder(q); }
      getFilter() { return null; }
    }
    function S(ss, name) { const sh = new Sheet(ss, name); return new Proxy(sh, { get(t, p) { if (p in t) { const v = t[p]; return typeof v === 'function' ? v.bind(t) : v; } if (typeof p === 'string' && /^(set|protect|autoResize|sort|hide|show|collapse|expand|unhide|insertImage|newChart|addDeveloper|clearFormats|clearNotes|clearConditional)/.test(p)) return () => S(ss, name); if (typeof p === 'string' && /^get/.test(p)) return () => null; return undefined; } }); }

    class Spreadsheet {
      constructor(id) { this.id = id; }
      getId() { return this.id; }
      getName() { return (store.names && store.names.get(this.id)) || this.id; }
      getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id + '/edit'; }
      getSheetByName(n) { const names = sheetNames(this.id); return names.indexOf(n) >= 0 ? S(this, n) : null; }
      getSheets() { return sheetNames(this.id).map(n => S(this, n)); }
      getSheetById(sid) { const n = sheetNames(this.id).find(x => sheetData(this.id, x).sid == sid); return n ? S(this, n) : null; }
      getActiveSheet() { return this.getSheets()[0] || null; }
      getSheetId() { return this.getActiveSheet() ? this.getActiveSheet().getSheetId() : 0; }
      insertSheet(n) {
        const names = sheetNames(this.id); if (typeof n !== 'string' || !n) n = 'Sheet' + (names.length + 1);
        if (names.indexOf(n) >= 0) throw new Error('A sheet with the name "' + n + '" already exists. Please enter another name.');
        let sid = 1; for (const x of names) { try { sid = Math.max(sid, (sheetData(this.id, x).sid || 0) + 1); } catch (e) { if (e instanceof Need) throw e; } }
        names.push(n); local.set(key(this.id, n), { rows: [], sid, rev: 0, isNew: true }); gone.delete(key(this.id, n)); dirty.created.add(key(this.id, n)); touch(this.id, n);
        return S(this, n);
      }
      deleteSheet(sh) { const n = sh.getName(), names = sheetNames(this.id), i = names.indexOf(n); if (i >= 0) names.splice(i, 1); local.delete(key(this.id, n)); gone.add(key(this.id, n)); dirty.deleted.add(key(this.id, n)); dirty.sheets.delete(key(this.id, n)); }
      getRange(a1) { const s = String(a1); const i = s.indexOf('!'); const sn = i >= 0 ? s.slice(0, i).replace(/^'|'$/g, '') : sheetNames(this.id)[0]; const sh = this.getSheetByName(sn); return sh.getRange(i >= 0 ? s.slice(i + 1) : s); }
      setActiveSheet(sh) { return sh; } moveActiveSheet() { } toast() { } getSpreadsheetTimeZone() { return 'Asia/Seoul'; }
      getOwner() { return null; } getEditors() { return []; } addEditor() { return this; } addViewer() { return this; }
      getNamedRanges() { return []; } getProtections() { return []; }
      rename(n) { if (store.names) store.names.set(this.id, n); }
      copy() { throw new Error('이 서버에서는 시트 복사를 하지 않아요.'); }
    }
    const ssCache = new Map();
    const openSS = id => { if (!ssCache.has(id)) { sheetNames(id); ssCache.set(id, new Spreadsheet(id)); } return ssCache.get(id); };

    const SpreadsheetApp = {
      getActive: () => openSS(ACTIVE), getActiveSpreadsheet: () => openSS(ACTIVE),
      openById: id => { id = String(id || '').trim(); if (!id) throw new Error('스프레드시트 ID가 비어 있어요.'); if (!store.index.has(id)) throw need('index', id); if (store.index.get(id) === null) throw new Error('Exception: 문서를 찾을 수 없어요 (' + id + ')'); return openSS(id); },
      openByUrl: url => { const m = String(url).match(/\/d\/([-\w]{20,})/); return SpreadsheetApp.openById(m ? m[1] : url); },
      create: () => { throw new Error('이 서버에서는 새 시트 파일을 만들지 않아요.'); },
      flush: () => { },
      WrapStrategy: { WRAP: 'WRAP', CLIP: 'CLIP', OVERFLOW: 'OVERFLOW' },
      BorderStyle: { SOLID: 'SOLID', SOLID_MEDIUM: 'SOLID_MEDIUM', SOLID_THICK: 'SOLID_THICK', DOTTED: 'DOTTED', DASHED: 'DASHED', DOUBLE: 'DOUBLE' },
      newTextStyle: () => { const o = new Proxy({}, { get: (t, p) => p === 'build' ? () => ({}) : () => o }); return o; },
      newRichTextValue: () => { let txt = ''; const o = new Proxy({}, { get: (t, p) => p === 'setText' ? (s => { txt = s; return o; }) : p === 'build' ? () => txt : () => o }); return o; },
      newDataValidation: () => { const o = new Proxy({}, { get: (t, p) => p === 'build' ? () => ({}) : () => o }); return o; },
      getUi: () => { throw new Error('UI 없음'); },
    };

    /* ---------- 잠금 ---------- */
    /* 잠금: 보통은 잡지 않고 끝까지 돌린 뒤, 저장할 때 읽은 탭이 그새 바뀌었는지 확인 (바뀌었으면 진짜 잠금으로 다시) */
    const lockObj = { waitLock() { }, tryLock() { return true; }, releaseLock() { }, hasLock() { return true; } };
    const LockService = { getScriptLock: () => lockObj, getDocumentLock: () => lockObj, getUserLock: () => lockObj };

    /* ---------- 캐시 (DB gs_cache) ---------- */
    function cGet(k) {
      if (dirty.cache.has(k)) { const v = dirty.cache.get(k); return v && v.exp > Date.now() ? v.val : null; }
      if (store.cache.has(k)) { const v = store.cache.get(k); return v && v.exp > Date.now() ? v.val : null; }
      if (store.cacheMiss.has(k)) return null;
      throw need('cache', k);
    }
    const cacheObj = {
      get: k => cGet(String(k)),
      getAll: ks => { const o = {}; ks.forEach(k => { const v = cGet(String(k)); if (v != null) o[k] = v; }); return o; },
      put: (k, v, sec) => { dirty.cache.set(String(k), { val: String(v), exp: Date.now() + 1000 * Math.min(21600, sec || 600) }); },
      putAll: (o, sec) => Object.keys(o).forEach(k => cacheObj.put(k, o[k], sec)),
      remove: k => { dirty.cache.set(String(k), null); },
      removeAll: ks => ks.forEach(k => cacheObj.remove(k)),
    };
    const CacheService = { getScriptCache: () => cacheObj, getDocumentCache: () => cacheObj, getUserCache: () => cacheObj };

    /* ---------- 속성 (DB gs_props, 처음에 전부 읽음) ---------- */
    const propsObj = {
      getProperty: k => { k = String(k); if (dirty.props.has(k)) return dirty.props.get(k); return store.props.has(k) ? store.props.get(k) : null; },
      setProperty: (k, v) => { dirty.props.set(String(k), String(v)); return propsObj; },
      deleteProperty: k => { dirty.props.set(String(k), null); return propsObj; },
      getProperties: () => { const o = {}; store.props.forEach((v, k) => o[k] = v); dirty.props.forEach((v, k) => { if (v == null) delete o[k]; else o[k] = v; }); return o; },
      getKeys: () => Object.keys(propsObj.getProperties()),
      setProperties: (o, del) => { if (del) store.props.forEach((v, k) => dirty.props.set(k, null)); Object.keys(o).forEach(k => dirty.props.set(k, String(o[k]))); return propsObj; },
    };
    const PropertiesService = { getScriptProperties: () => propsObj, getDocumentProperties: () => propsObj, getUserProperties: () => propsObj };

    /* ---------- Utilities ---------- */
    const Utilities = {
      formatDate, getUuid: () => crypto.randomUUID(),
      base64Encode: v => b64enc(v, false), base64EncodeWebSafe: v => b64enc(v, true),
      base64Decode: s => b64dec(s, false), base64DecodeWebSafe: s => b64dec(s, true),
      computeDigest: (alg, v) => { if (alg === 'MD5') return toSigned(md5_(toU8(v))); if (alg !== 'SHA_256') throw new Error('지원하지 않는 해시: ' + alg); return toSigned(sha256(toU8(v))); },   /* 12-01 MD5: 회원관리 통장 올리기 거래ID */
      computeHmacSha256Signature: (v, k) => toSigned(hmacSha256(toU8(k), toU8(v))),
      newBlob: (d, t, n) => new Blob(d, t, n),
      sleep: () => { },
      parseCsv: s => String(s).split(/\r?\n/).filter(Boolean).map(l => l.split(',')),
      DigestAlgorithm: { SHA_256: 'SHA_256', MD5: 'MD5', SHA_1: 'SHA_1' },
      Charset: { UTF_8: 'UTF_8', US_ASCII: 'US_ASCII' },
    };

    /* ---------- 메일 · 바깥 연결 ---------- */
    const mstat = () => { if (store.mailStat) return store.mailStat; throw need('mailstat', 'today'); };
    const MailApp = {
      sendEmail: function (a, b, c, d) { let m = typeof a === 'object' ? Object.assign({}, a) : Object.assign({ to: a, subject: b, body: c }, d || {}); delete m.attachments; after.mails.push(m); },
      /* 12-01 사용자: 남은 수가 늘 1500 이던 것 → 오늘(서울) gs.outbox 에 보낸 메일 수로 셈 (협회 메일 보내기 계정 한도 = gs.prop MAIL_DAILY_LIMIT, 없으면 1500) */
      getRemainingDailyQuota: () => { const s = mstat(); return Math.max(0, s.limit - s.sent); },
      supaStat: () => mstat(),
    };
    const GmailApp = { sendEmail: MailApp.sendEmail };
    function fetchSync(url, o) {
      o = o || {}; const method = String(o.method || 'get').toLowerCase();
      const hook = opt.fetchHook && opt.fetchHook(url, o); if (hook) return hook;
      if (method !== 'get' && o.wait) {   /* 12-03 파일 저장 다리: 답(파일 ID)을 기다려야 하는 POST — 러너가 보내고 다시 실행 (진짜 앱스크립트는 wait 무시) */
        const pk = 'POST ' + url + '\u0000' + String(o.payload || '');
        if (store.fetches.has(pk)) { const r = store.fetches.get(pk); return resp(r.code, r.text); }
        throw need('fetchp', JSON.stringify({ url, ct: o.contentType || 'application/json', p: String(o.payload || '') }));
      }
      if (method !== 'get') { after.posts.push({ url, o }); return resp(200, '{"ok":true,"queued":true}'); }
      const k = 'GET ' + url;
      if (store.fetches.has(k)) { const r = store.fetches.get(k); return resp(r.code, r.text); }
      throw need('fetch', url);
    }
    function resp(code, text) { return { getResponseCode: () => code, getContentText: () => text, getContent: () => toSigned(TE.encode(text)), getBlob: () => new Blob(text), getHeaders: () => ({}), getAllHeaders: () => ({}) }; }
    const UrlFetchApp = { fetch: fetchSync, fetchAll: rs => rs.map(r => typeof r === 'string' ? fetchSync(r) : fetchSync(r.url, r)) };

    const Logger = { log: function () { after.logs.push(Array.from(arguments).map(String).join(' ')); return Logger; }, clear() { } };
    const consoleObj = { log: Logger.log, info: Logger.log, warn: Logger.log, error: Logger.log };
    const Session = { getScriptTimeZone: () => 'Asia/Seoul', getActiveUser: () => ({ getEmail: () => '' }), getEffectiveUser: () => ({ getEmail: () => opt.ownerEmail || '' }), getTemporaryActiveUserKey: () => '' };
    const ScriptApp = {
      getService: () => ({ getUrl: () => opt.selfUrl || '' }), getOAuthToken: () => { throw new Error('구글 권한 토큰은 이 서버에 없어요.'); },
      newTrigger: () => { const o = new Proxy({}, { get: (t, p) => p === 'create' ? () => ({ getUniqueId: () => '' }) : () => o }); return o; },
      getProjectTriggers: () => [], deleteTrigger: () => { }, getScriptId: () => 'supabase',
      AuthMode: {}, EventType: {},
    };
    const noDrive = () => { throw new Error('이 서버에서는 구글 드라이브 파일을 다루지 않아요.'); };
    const DriveApp = new Proxy({}, { get: (t, p) => p === 'Permission' || p === 'Access' ? {} : noDrive });
    const html = (s) => { let c = s || ''; const o = { getContent: () => c, setContent: x => { c = x; return o; }, append: x => { c += x; return o; }, setTitle: () => o, addMetaTag: () => o, setXFrameOptionsMode: () => o, setSandboxMode: () => o, setFaviconUrl: () => o, evaluate: () => o }; return o; };
    const HtmlService = { createHtmlOutput: html, createHtmlOutputFromFile: () => html(''), createTemplateFromFile: () => html(''), createTemplate: () => html(''), XFrameOptionsMode: { ALLOWALL: 1, DEFAULT: 0 }, SandboxMode: {} };
    const ContentService = { createTextOutput: s => { const o = { _text: s || '', _mime: 'text/plain', setMimeType: m => { o._mime = m; return o; }, getContent: () => o._text, setContent: x => { o._text = x; return o; }, append: x => { o._text += x; return o; } }; return o; }, MimeType: { JSON: 'application/json', TEXT: 'text/plain', JAVASCRIPT: 'application/javascript' } };

    const globals = { Date: KDate, SpreadsheetApp, LockService, CacheService, PropertiesService, Utilities, MailApp, GmailApp, UrlFetchApp, Logger, console: consoleObj, Session, ScriptApp, DriveApp, HtmlService, ContentService, DocumentApp: DriveApp, Drive: DriveApp, Sheets: DriveApp };
    return { globals, dirty, after, store, needs, local, gone, reads, appends };
  }

  /* 바뀐 것만 뽑기 (index.ts 가 DB 에 씀) */
  function changes(env) {
    const out = { sheets: [], created: [], deleted: [], props: [], cache: [], reads: [], appends: [] };
    env.appends.forEach((rows, k) => { const [ss, name] = k.split('\u0000'); out.appends.push({ ss, name, rows }); });
    env.reads.forEach((rev, k) => { if (env.dirty.sheets.has(k)) return; const [ss, name] = k.split('\u0000'); out.reads.push({ ss, name, rev }); });
    env.dirty.sheets.forEach((_, k) => { const d = env.local.get(k); if (!d) return; const [ss, name] = k.split('\u0000'); let rows = d.rows; let n = rows.length; while (n > 0 && !(rows[n - 1] || []).some(v => v !== '' && v != null)) n--; rows = rows.slice(0, n).map(r => { r = (r || []).slice(); let m = r.length; while (m > 0 && (r[m - 1] === '' || r[m - 1] == null)) m--; return r.slice(0, m); }); out.sheets.push({ ss, name, rows, sid: d.sid, rev: d.rev || 0, isNew: !!d.isNew }); });
    env.dirty.deleted.forEach(k => { const [ss, name] = k.split('\u0000'); if (!env.local.has(k)) out.deleted.push({ ss, name }); });
    env.dirty.props.forEach((v, k) => out.props.push({ k, v }));
    env.dirty.cache.forEach((v, k) => out.cache.push({ k, v: v ? v.val : null, exp: v ? v.exp : 0 }));
    return out;
  }

  root.GasEmu = { makeEnv, changes, Need, formatDate, sha256, b64enc, KDate };
})(globalThis);
