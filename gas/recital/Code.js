/**
 * 스즈키 졸업연주 접수 (2026-12-24) — 참가 신청 · 내 신청 · 티켓 · 관리자 설정
 *
 * · 회원(로그인 · 학원 · 선생님 · 학생 · 연회비)은 회원관리 시트를 그대로 읽음. 졸업연주에는 신청 내용만 저장.
 * · 캠프 접수(gas/camp/Code.js)에서 가져와 졸업연주에 맞게 고친 것: 계정 확인 · 같은 신청 두 번 막기 · 입금 신고 · 취소/환불 · 기록.
 *   캠프 코드와는 따로 돌아감 (앱 이름 recital · 자기 시트).
 * · 공개 저장소 — 개인정보 · 비밀번호를 코드에 넣지 않음.
 */
const TZ = 'Asia/Seoul';
const HEAD = {
  '설정': ['항목', '값', '설명'],
  '회차': ['회차ID', '내용', '수정일', '수정자'],
  '신청': ['신청번호', '회차ID', '학원ID', '학원명', '신청자ID', '신청자', '내용', '신청일시', '수정일시', '요청ID'],
  '티켓': ['티켓번호', '회차ID', '학원ID', '학원명', '신청자ID', '신청자', '신청장수', '우편', '순서시각', '상태', '직접배정', '배정', '수정일시'],
  '입금': ['입금번호', '회차ID', '학원ID', '학원명', '입금일', '입금자명', '금액', '상태', '신고자', '신고일시', '처리일시', '처리자', '항목', '까닭', '넣은곳'],
  '취소': ['취소번호', '회차ID', '신청번호', '참가자ID', '이름', '학원명', '사유', '진단서', '환불예정액', '남는금액', '은행', '계좌번호', '예금주', '상태', '요청자', '요청일시', '처리일시', '처리자', '학원ID', '항목', '규정', '신청액', '입금액', '접수일', '보낸날', '처리메모', '진단서파일'],
  '수료증': ['회차ID', '참가자ID', '학원ID', '이름', '파일ID', '파일명', '올린날', '올린사람', '수료일'],
  '뱃지구매': ['구매번호', '회차ID', '학원ID', '학원명', '신청자', '내용', '세트', '메모', '상태', '수정일시'],
  '트로피': ['트로피ID', '회차ID', '학원ID', '학원명', '신청자', '이름', '악기', '사진', '상태', '신청일시', '처리일시', '처리자'],
  '음원': ['음원ID', '회차ID', '학원ID', '학원명', '신청자', '이름', '악기', '권', '곡명', '시간', '주소', '파일ID', '파일명', '상태', '까닭', '신청일시', '처리일시', '처리자'],
  '자료실': ['자료ID', '분류', '악기', '제목', '주소', '상태', '수정일', '수정자'],
  '당일': ['회차ID', '내용', '수정일시', '수정자'],
  '운영': ['회차ID', '내용', '수정일시', '수정자'],
  '확인': ['회차ID', '종류', '대상', '이름', '시각', '누가'],
  '공지': ['공지ID', '회차ID', '대상', '제목', '내용', '그림', '상태', '수정일', '수정자', '알림', '중요', '팝업', '파일'],
  '문의': ['번호', '회차ID', '일시', '이름', '교사ID', '학원ID', '학원명', '종류', '분류', '내용', '사진', '상태', '답글들', '읽음', '처리일', '처리자', '환경'],
  '명단연결': ['회차ID', '키', '이름', '학생ID', '상태', '시각', '누가'],
  '입금알림': ['알림ID', '회차ID', '학원ID', '학원명', '보낸때', '보낸사람', '상태', '차이', '읽음'],
  '입금메모': ['회차ID', '키', '메모', '수정일시', '수정자'],
  '회원보고': ['참가자ID', '회차ID', '학원ID', '이름', '금액', '상태', '보낸때'],
  '교사출결': ['회차ID', '교사ID', '이름', '학원명', '구분', '사유', '도착예정', '상태', '신고일'],
  '학부모': ['접수ID', '회차ID', '학원ID', '학원명', '보호자', '휴대전화', '내용', '상태', '비번', '처음', '마지막', '담은때', '담은분', '돈'],
  '학원통장': ['학원ID', '학원명', '은행', '계좌번호', '예금주', '수정일시', '수정자'],
  '공연': ['회차ID', '내용', '번호', '수정일시', '수정자'],
  '인쇄': ['회차ID', '내용', '번호', '수정일시', '수정자'],
  '기록': ['일시', '누가', '동작', '내용'],
};
const INSTS = ['바이올린', '첼로', '비올라', '플루트', '피아노'];
const BOOKS = ['작은별', '1권', '2권', '3권', '4권', '5권', '6권', '7권', '8권', '9권', '10권', '연구반'];
const TYPES = ['졸업', '작은별만', '단순참가', '리듬치기', '도움연주'];
const CHAIRS = ['필요 없음', '소 (29cm)', '중 (35cm)', '성인 의자'];
const SONGS0 = {
  '바이올린': ['1권_고섹가보트', '2권_미뇽가보트', '2권_사냥꾼의합창', '3권_유모레스크', '4권_비발디 가단조 1악장', '4권_자이츠 2번 3악장', '5권_컨트리댄스', '6권_피오코 알레그로', '7권_바하 협주곡 가단조 1악장', '8권_에클레스', '10권_모차르트 4번 1악장', '연구반_멘델스존'],
  '첼로': ['1권_미뉴에트 2', '2권_요정의춤', '3권_스케르초', '4권_브레발 1악장', '5권_댄스러스틱', '6권_비발디 투첼로', '7권_백조', '8권_삼마르티니 1악장', '9권_하이든 C 1악장'],
  '비올라': [], '플루트': [], '피아노': [] };
const STAR0 = { '바이올린': ['작은별 입장', '무궁동 입장', '알레그로 입장', '입장 안 함'], '첼로': ['작은별', '리고동', '알레그로', '프랑스민요'], '비올라': [], '플루트': [], '피아노': [] };
const RHY0 = { '바이올린': ['리듬치기만', '리듬치기 + 작은별', '리듬치기 + 나비야', '리듬치기 + 알레그로'], '첼로': ['리듬치기만', '리듬치기 + 작은별', '리듬치기 + 프랑스민요'] };
/* 앙상블: [이름, 파트들] · 필수/가능 규칙은 ensRule_ (2026 신청폼 규칙) */
const ENS = {
  '바이올린': [['텔레만', ['1파트', '2파트', '3파트', '4파트']], ['바흐 투바', ['1파트', '2파트']], ['무궁동 / 알레그로', ['1파트', '2파트']]],
  '첼로': [['파사칼리아', ['1파트', '2파트', '3파트', '4파트']], ['투첼로', ['1파트', '2파트']], ['프랑스 민요', ['원곡', '2파트', '3파트']]],
  '비올라': [], '플루트': [['플루트 앙상블', ['참가']]], '피아노': [] };
/* 곡 정보 (작곡가 co · 책자 제목 bt · 영어 제목 en · 영어 작곡가 ec · 시간 분 mn) — 겨울캠프 공개 곡 목록과 같은 표기 · 시간은 2025 큐시트 */
const SM0 = (() => { const o = {}, a = (i, L) => L.forEach(x => o[i + '|' + x[0]] = { co: x[1], bt: x[2], en: x[3], ec: x[4], mn: x[5] });
  a('바이올린', [['1권_고섹가보트', '고섹', '가보트', 'Gavotte', 'F. J. Gossec', 6], ['2권_미뇽가보트', '토마', '미뇽의 가보트', 'Gavotte from "Mignon"', 'A. Thomas', 7], ['2권_사냥꾼의합창', '베버', '사냥꾼의 합창', "Hunters' Chorus", 'C. M. von Weber', 2], ['3권_유모레스크', '드보르작', '유모레스크', 'Humoresque', 'A. Dvorak', 4],
    ['4권_비발디 가단조 1악장', '비발디', '협주곡 가 단조 1악장', 'Violin Concerto in A minor, 1st mov.', 'A. Vivaldi', 7], ['4권_자이츠 2번 3악장', '자이츠', '협주곡 2번 3악장', 'Violin Concerto No. 2, 3rd mov.', 'F. Seitz', 4], ['5권_컨트리댄스', '베버', '컨트리 댄스', 'Country Dance', 'C. M. von Weber', 4], ['6권_피오코 알레그로', '피오코', '알레그로', 'Allegro', 'G. H. Fiocco', 5],
    ['7권_바하 협주곡 가단조 1악장', '바흐', '협주곡 1번 가 단조 1악장', 'Violin Concerto No. 1 in A minor, 1st mov.', 'J. S. Bach', 5], ['8권_에클레스', '에클레스', '소나타 사 단조 1, 2악장', 'Sonata in G minor, 1st & 2nd mov.', 'H. Eccles', 6], ['10권_모차르트 4번 1악장', '모차르트', '협주곡 4번 1악장', 'Violin Concerto No. 4, 1st mov.', 'W. A. Mozart', 8], ['연구반_멘델스존', '멘델스존', '', '', 'F. Mendelssohn', 0]]);
  a('첼로', [['1권_미뉴에트 2', '바흐', '미뉴에트 제2번', 'Minuet No. 2', 'J. S. Bach', 4], ['2권_요정의춤', '파가니니', '요정의 춤', 'Theme from "Witches\' Dance"', 'N. Paganini', 3], ['3권_스케르초', '웹스터', '스케르초', 'Scherzo', 'C. Webster', 5], ['4권_브레발 1악장', '브레발', '소나타 다 장조 1악장', 'Sonata in C Major, 1st mov.', 'J. B. Breval', 5], ['5권_댄스러스틱', '스콰이어', '댄스 러스틱', 'Danse Rustique, Op. 20 No. 5', 'W. H. Squire', 6],
    ['6권_비발디 투첼로', '비발디', '두 대의 첼로를 위한 협주곡 사 단조 1악장', 'Concerto for Two Cellos in G minor, 1st mov.', 'A. Vivaldi', 8], ['7권_백조', '생상스', '백조', 'The Swan', 'C. Saint-Saens', 5], ['8권_삼마르티니 1악장', '삼마르티니', '소나타 사 장조 1악장', 'Sonata in G Major, 1st mov.', 'Sammartini', 0], ['9권_하이든 C 1악장', '하이든', '협주곡 다 장조 1악장', 'Cello Concerto in C Major, 1st mov.', 'J. Haydn', 0]]);
  return o; })();
const NOACAD = '@';   /* 소속 학원이 없는 선생님: 학원ID = '@' + 교사ID, 이름 「○○○ 클래스」 */

class UserError extends Error {}
const fail = m => { throw new UserError(m); };
const now_ = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
const today_ = () => now_().slice(0, 10);
const num_ = v => +String(v == null ? '' : v).replace(/[^\d.-]/g, '') || 0;
const str_ = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 100);
const js_ = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };
const cache_ = () => CacheService.getScriptCache();
const nm_ = s => String(s || '').replace(/\s+/g, '');

/* ---------- 표 ---------- */
const T_MEMO = {};
function tbl_(name, ssid) {
  const k = (ssid || '') + '|' + name; if (T_MEMO[k]) return T_MEMO[k];
  const ss = ssid ? SpreadsheetApp.openById(ssid) : SpreadsheetApp.getActive(); let sh = ss.getSheetByName(name);
  if (!sh) { if (ssid) fail('회원관리에 「' + name + '」 표가 없어요.'); sh = ss.insertSheet(name); sh.getRange(1, 1, 1, HEAD[name].length).setValues([HEAD[name]]); }
  const all = sh.getDataRange().getDisplayValues(), h = (all.shift() || []).map(String), v = all;
  if (!ssid) HEAD[name].forEach(c => { if (h.indexOf(c) < 0) { h.push(c); sh.getRange(1, h.length).setValue(c); } });
  v.forEach(r => { while (r.length < h.length) r.push(''); });
  return T_MEMO[k] = {
    h, v,
    list() { return v.map((r, i) => { const o = { _i: i }; h.forEach((c, j) => o[c] = r[j]); return o; }).filter(o => h.some(c => o[c] !== '')); },
    set(i, obj) { const row = v[i].slice(0, h.length); Object.keys(obj).forEach(c => { const j = h.indexOf(c); if (j >= 0) row[j] = obj[c] == null ? '' : String(obj[c]); }); sh.getRange(i + 2, 1, 1, h.length).setValues([row]); v[i] = row; },
    add(obj) { const row = h.map(c => obj[c] == null ? '' : String(obj[c])); sh.getRange(v.length + 2, 1, 1, h.length).setValues([row]); v.push(row); },
  };
}
function clearMemo_() { Object.keys(T_MEMO).forEach(k => delete T_MEMO[k]); }
let SET_ = null;
function set_(k) { if (!SET_) { SET_ = {}; tbl_('설정').list().forEach(r => SET_[r['항목']] = String(r['값']).trim()); } return SET_[k] || ''; }
/** 협회 계좌: 설정 값 = {bank,no,holder} JSON (예전에 한 줄로 적은 글자도 읽음) */
const BANKS = [['acct', '입금 계좌'], ['acctB', '뱃지 계좌'], ['acctT', '트로피 계좌']];
function bank_(n) { const t = set_(n), o = js_(t, null); if (o && typeof o === 'object') return { bank: String(o.bank || ''), no: String(o.no || ''), holder: String(o.holder || '') }; const m = /^(\S+)\s+([\d-]{6,})\s*(.*)$/.exec(t); return m ? { bank: m[1], no: m[2], holder: m[3] } : { bank: '', no: t, holder: '' }; }
const bankTxt_ = n => { const b = bank_(n); return [b.bank, b.no, b.holder].filter(Boolean).join(' '); };
/** 졸업연주 지역이 맞는지: 회원관리의 묶음(「대구·부산·울산·경상」)에 회차 지역(「대구」)이 들어 있으면 맞음. 어느 한쪽이 비면 막지 않음 */
const inCity_ = (g, city) => !g || !city || g === city || String(g).split(/[·,\s]+/).indexOf(city) >= 0;
function mem_(name) { const id = set_('회원관리 시트'); if (!id) fail('설정에 회원관리 시트가 없어요.'); return tbl_(name, id); }
function log_(who, act, what) { let sh = SpreadsheetApp.getActive().getSheetByName('기록'); if (!sh) { tbl_('기록'); sh = SpreadsheetApp.getActive().getSheetByName('기록'); } sh.appendRow([now_(), who, act, String(what || '').slice(0, 400)]); }
const test_ = () => set_('테스트 표시') === '예';

/* ---------- 화면이 부르는 입구 ---------- */
function api(name, args) {
  T_RESET_();
  const fns = { hello, login, testLogin, actLogin, aActAs, logout, home, students, addStu, addAcad, stuFind, submit, savePerson, saveClass, cancelPerson, cancelBack, payReport, payDel, ticketSave, ticketDel, certUp, trophyReq, trophyDel, badgeSave, troAdd, troDel, audAdd, audDel,
    aHello, aLogin, aData, aSaveSess, aNewSess, aDelSess, aShowSave, aSaveSongs, aTicketAdj, aTicketFix, aTicketOpen, aPay, aPayOk, aPayUn, aPayRej, aPayMemo, aAdj, aRefund, aCxPpl, aBank, aPayNt, payNtSeen, overReq, overBack, qAdd, qReply, qSeen, aQSave, aQEdit, aBan, aFileUp, aStuFind, aStuLink, aStuOk, parEdit, aTrophy, aLibSave, aLibDel, day, dayDone, aDaySave, aDayReset, ckSet, aOpsSave, aNoteSave, aNoteDel, aDuesSend, pulse, pHello, pOpen, pSave, pDrop, pPay, pPayDel, pCancel, pCancelBack, parDrop, parPay, parPayAdd, parCx, parBank, aParSet, aPromote, lateSave, lateDel, aRcvSave, aBdgStock, aEditPpl, aTroSet, aAudSet, aGmList, aGmGet, aGmSet, aPrSave };
  try { if (!Object.prototype.hasOwnProperty.call(fns, name)) fail('알 수 없는 요청이에요.'); return Object.assign({ ok: true }, fns[name].apply(null, args || [])); }
  catch (e) { if (e instanceof UserError) return { ok: false, msg: e.message }; throw e; }
}
function T_RESET_() { clearMemo_(); SET_ = null; }

/* ---------- 회차 ---------- */
const SESS0 = { insts: INSTS, gm: null, city: '', name: '', date: '', time: '', payEnd: '', ask: '', venue: '', open: '', close: '', edit: '', on: false, cert: false, certDue: '', max: 0, duesAt: 'apply', dues: 30000,
  first: 50000, extra: 20000, types: { '작은별만': { on: true, fee: 50000 }, '단순참가': { on: true, fee: 40000 }, '리듬치기': { on: false, fee: 40000 }, '도움연주': { on: true, fee: 0 } },
  tk: { on: true, open: '', openT: '', close: '', closeT: '', price: 20000, seats: 0, first: 0, cap: 2, base: 1, step: 6, mailMin: 10, mailFee: 4000, fixed: false },
  bdg: { price: 10000, set: 105000 }, refund: [], rcv: { bd: { on: false, end: '' }, tr: { on: false, end: '' }, au: { on: false, end: '' } } };
function sess_() {
  return tbl_('회차').list().filter(r => r['회차ID'] && !js_(r['내용'], {}).del).map(r => { const o = js_(r['내용'], {}); return Object.assign({}, SESS0, o, { id: r['회차ID'], _i: r._i, types: Object.assign({}, SESS0.types, o.types || {}), tk: Object.assign({}, SESS0.tk, o.tk || {}), bdg: Object.assign({}, SESS0.bdg, o.bdg || {}), rcv: Object.assign({}, SESS0.rcv, o.rcv || {}), refund: Array.isArray(o.refund) ? o.refund : [] }); });
}
/** 회차 설정의 참가 악기 (정하지 않은 회차 = 모두) */
function instOk_(s, inst, who) { if (s.insts.indexOf(inst) < 0) fail((who ? who + ': ' : '') + '이 졸업연주는 ' + s.insts.join(' · ') + '만 신청할 수 있어요.'); }
function sessOf_(id) { const s = sess_().find(x => x.id === id); if (!s) fail('회차를 찾지 못했어요.'); return s; }
const within_ = (a, b) => { const t = today_(); return (!a || a <= t) && (!b || t <= b); };
const openOf_ = s => s.on && !!s.open && within_(s.open, s.close);
const editOf_ = s => s.on && !!s.open && within_(s.open, s.edit || s.close);
/** 먼저 받는 접수: bd 뱃지 추가 구매 · tr 트로피 · au 음원. 참가 신청 기간과 따로 열고 닫음 (12-25 사용자) */
const RCV = { bd: '뱃지 추가 구매', tr: '트로피 신청', au: '음원 내기' };
const rcvOn_ = (s, k) => s.on && !!s.rcv[k].on && (!!s.rcv[k].late || within_('', s.rcv[k].end));   /* late = 마감 뒤에도 받기 */
const tkOpenOf_ = s => s.on && s.tk.on && !s.tk.fixed && !!s.tk.open && tkIn_(s.tk);
/** 티켓 여는 시각 · 마감 시각까지 봄 (비우면 그날 0시 · 그날 끝) */
function tkIn_(k) { const n = now_(); return n >= k.open + ' ' + (k.openT || '00:00') && (!k.close || n <= k.close + ' ' + (k.closeT || '23:59') + ':59'); }
/** 먼저 받는 접수를 볼 학원: 기본은 모든 학원, 관리자가 고르면 그 학원만. '@' = 학원 없이 가르치는 선생님 (12-25 사용자) */
const rcvFor_ = (s, aid) => !Array.isArray(s.rcv.acads) || s.rcv.acads.indexOf(String(aid)[0] === NOACAD ? NOACAD : aid) >= 0;
function sessPub_(s) { const o = Object.assign({}, s); delete o._i; o.ban = set_('맨 위 띠 ' + s.id); o.isOpen = openOf_(s); o.canEdit = editOf_(s); o.tkOpen = tkOpenOf_(s); o.rcvOn = {}; Object.keys(RCV).forEach(k => o.rcvOn[k] = rcvOn_(s, k)); return o; }
function songs_() { const j = js_(set_('곡 목록'), {}); return { songs: Object.assign({}, SONGS0, j.songs || {}), star: Object.assign({}, STAR0, j.star || {}), rhy: Object.assign({}, RHY0, j.rhy || {}), sm: j.sm || SM0 }; }

/* ---------- 로그인 (회원관리 계정 · 캠프와 같은 방식) ---------- */
function hash_(pw, salt) { let h = salt + '|' + pw; for (let i = 0; i < 5000; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8)); return 'S256x5000$' + h; }
function hello() {
  const t = test_(); return { test: t, names: t ? set_('테스트 선생님').split(',').map(s => s.trim()).filter(Boolean) : [], sess: sess_().filter(s => s.on).map(s => ({ city: s.city, name: s.name, date: s.date, time: s.time, venue: s.venue, open: s.open, close: s.close, isOpen: openOf_(s), rcv: Object.keys(RCV).some(k => rcvOn_(s, k)) })) };
}
function login(email, pw) {
  email = String(email || '').trim().toLowerCase(); pw = String(pw || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !pw) fail('이메일과 비밀번호를 넣어 주세요.');
  const C = cache_(), k = 'rl_' + email, n = +(C.get(k) || 0); if (n >= 10) fail('로그인을 여러 번 실패했어요. 15분 뒤 다시 해 주세요.');
  const L = mem_('계정').list().filter(a => String(a['이메일']).trim().toLowerCase() === email), a = L.filter(x => x['상태'] !== '반려').pop() || L.pop();
  if (!a || hash_(pw, a['솔트']) !== a['비번해시']) { C.put(k, String(n + 1), 900); return { ok: false, msg: '이메일이나 비밀번호가 맞지 않아요.' }; }
  if (a['상태'] === '대기') fail('협회가 회원 가입을 확인하는 중이에요. 확인되면 이메일로 알려 드려요.');
  if (a['상태'] !== '사용' || !a['교사ID']) fail('사용할 수 없는 계정이에요. 협회에 문의해 주세요.');
  if (mem_('요청').list().some(r => r['종류'] === '새 회원' && r['상태'] === '대기' && r['교사ID'] === a['교사ID'])) fail('협회가 회원 가입을 확인하는 중이에요.');
  C.remove(k); return start_(a['교사ID']);
}
function testLogin(name) {
  if (!test_()) fail('테스트(STG)에서만 쓸 수 있어요.');
  if (set_('테스트 선생님').split(',').map(nm_).indexOf(nm_(name)) < 0) fail('시험 선생님이 아니에요.');
  const t = mem_('교사').list().find(x => nm_(x['이름']) === nm_(name) && x['상태'] !== '탈퇴'); if (!t) fail('명단에 없는 선생님이에요.');
  return start_(t['교사ID']);
}
function start_(tid) {
  const t = tch_(tid); if (!t || t['상태'] === '탈퇴' || t['상태'] === '활동정지') fail('지금은 쓸 수 없는 계정이에요. 협회에 문의해 주세요.');
  const tok = Utilities.getUuid(); cache_().put('rt_' + tok, JSON.stringify({ tid, name: t['이름'] }), 21600); log_(t['이름'], '로그인', ''); return Object.assign({ tok }, home(tok));
}
/* ---------- 학원 화면 열기 (12-25 · 캠프와 같음): 관리자가 고른 학원(원장 자리) · 학원 없는 선생님으로 선생님 화면을 엶. 기록 · 신청자는 「관리자」 ---------- */
/** 학원 없이 가르치는 선생님 (acads_ 와 같은 기준) */
function solos_() {
  const W = {}, on = {}, act = {}, head = {}; mem_('근무').list().forEach(w => { W[w['교사ID']] = 1; if (!w['종료'] && w['학원ID']) (on[w['교사ID']] = on[w['교사ID']] || []).push(w['학원ID']); });
  mem_('학원').list().forEach(a => { if (a['상태'] === '탈퇴') return; act[a['학원ID']] = 1; [a['원장교사ID']].concat(String(a['공동원장ID'] || '').split(/[,\s]+/)).forEach(t => { if (t) head[t] = 1; }); });
  return mem_('교사').list().filter(t => t['교사ID'] && ['탈퇴', '활동정지', '대기', '반려'].indexOf(t['상태']) < 0 && !head[t['교사ID']] && !(W[t['교사ID']] ? on[t['교사ID']] || [] : [t['학원1'], t['학원2'], t['학원3']]).some(x => act[x])).map(t => ({ id: NOACAD + t['교사ID'], name: t['이름'], inst: t['전공'] || '' })).sort((x, y) => x.name.localeCompare(y.name, 'ko'));
}
function aActAs(tok, id) {
  const a = adm_(tok); id = String(id || ''); let o, nm;
  if (id[0] === NOACAD) { const t = solos_().find(x => x.id === id); if (!t) fail('선생님을 찾지 못했어요.'); o = { tid: id.slice(NOACAD.length), own: t.name }; nm = t.name; }
  else { const x = id && mem_('학원').list().find(r => r['학원ID'] === id && r['상태'] !== '탈퇴'); if (!x) fail('학원을 골라 주세요.'); o = { tid: x['원장교사ID'] || '', aid: id }; nm = x['학원명']; }
  o.name = a.name; o.admin = 1; const key = Utilities.getUuid(); cache_().put('raa_' + key, JSON.stringify(o), 300); log_(a.name, '학원 화면 열기', nm); return { key };
}
function actLogin(key) {
  const C = cache_(), v = C.get('raa_' + String(key || '')); if (!v) fail('열기 시간이 지났어요. 관리자 화면에서 다시 열어 주세요.');
  C.remove('raa_' + key); const tok = Utilities.getUuid(); C.put('rt_' + tok, v, 21600); return Object.assign({ tok }, home(tok));
}
function logout(tok) { cache_().remove('rt_' + tok); return {}; }
function who_(tok) { const v = tok && cache_().get('rt_' + tok); if (!v) fail('LOGIN 로그인 시간이 지났어요. 다시 로그인해 주세요.'); return JSON.parse(v); }
function tch_(tid) { return mem_('교사').list().find(t => t['교사ID'] === tid); }
const isHead_ = (a, tid) => a['원장교사ID'] === tid || String(a['공동원장ID'] || '').split(/[,\s]+/).indexOf(tid) >= 0;

/** 이 선생님이 신청할 수 있는 학원: 원장인 학원 + 지금 근무하는 학원, 하나도 없으면 「○○○ 클래스」 */
function acads_(u) {
  if (u.aid) return mem_('학원').list().filter(a => a['학원ID'] === u.aid && a['상태'] !== '탈퇴').map(a => ({ id: a['학원ID'], name: a['학원명'], head: true, city: a['졸업연주지역'] || '', headName: a['원장명'] || '' }));   /* 관리자가 연 학원 화면 */
  const t = tch_(u.tid), W = mem_('근무').list().filter(w => w['교사ID'] === u.tid);
  const ids = W.length ? W.filter(w => !w['종료'] && w['학원ID']).map(w => w['학원ID']) : [t['학원1'], t['학원2'], t['학원3']].filter(Boolean);
  const L = mem_('학원').list().filter(a => a['상태'] !== '탈퇴' && (isHead_(a, u.tid) || ids.indexOf(a['학원ID']) >= 0))
    .map(a => ({ id: a['학원ID'], name: a['학원명'], head: isHead_(a, u.tid), city: a['졸업연주지역'] || '', headName: a['원장명'] || '' }));
  const own = { id: NOACAD + u.tid, name: (u.own || u.name) + ' 클래스', head: true, city: '', headName: u.own || u.name, direct: true }; if (!L.length) L.push(own);
  /* 다른 학원 · 학원 없이 (12-25 · 캠프 addAcad 와 같음): 이번 로그인에 연 곳 + 내가 이미 신청한 곳. more = 소속이 아닌 곳 (원장 권한 · 학부모 신청은 없음) */
  if (!u.admin) (u.more || []).concat(tbl_('신청').list().filter(r => r['신청자ID'] === u.tid).map(r => r['학원ID'])).forEach(id => { if (!id || L.some(a => a.id === id)) return; if (id === own.id) { L.push(Object.assign({ more: true }, own)); return; } const a = mem_('학원').list().find(x => x['학원ID'] === id && x['상태'] !== '탈퇴'); if (a) L.push({ id, name: a['학원명'], head: false, city: a['졸업연주지역'] || '', headName: a['원장명'] || '', more: true, me: u.tid }); });
  return L;
}
/** 다른 학원 · 「○○○ 클래스」 열기: 소속은 그대로, 이 로그인 동안 그곳 명단 · 신청을 열어 줌. v = 학원 이름 또는 '@'(내 클래스) */
function addAcad(tok, v) {
  const u = who_(tok); if (u.admin) fail('관리자 화면에서 학원을 골라 열어 주세요.'); v = str_(v, 60); if (!v) fail('학원 이름을 넣어 주세요.');
  const x = v === NOACAD ? null : mem_('학원').list().find(r => r['상태'] !== '탈퇴' && nm_(r['학원명']) === nm_(v)); if (v !== NOACAD && !x) fail('「' + v + '」 학원을 찾지 못했어요. 목록에서 골라 주세요.');
  const id = x ? x['학원ID'] : NOACAD + u.tid; if (!acads_(u).some(a => a.id === id)) { u.more = (u.more || []).concat([id]); cache_().put('rt_' + tok, JSON.stringify(u), 21600); log_(u.name, x ? '다른 학원 신청(겸임)' : '클래스로 신청', x ? x['학원명'] : u.name + ' 클래스'); }
  clearMemo_(); return Object.assign({ aid: id }, home(tok));
}
/* 다른 학원 학생 대신 신청 (12-25 · 캠프 stuFind 와 같음): 이름을 정확히 넣어 회원 학생을 찾음. 졸업연주 학원 = 신청한 학원, 회원 기록 · 회비는 원래 학원 그대로 (p.from = 원래 학원) */
function pxFrom_(r) { const a = r['학원ID'] && mem_('학원').list().find(x => x['학원ID'] === r['학원ID']), t = !a && tch_(r['담당교사ID']); return a ? a['학원명'] : t ? t['이름'] + ' 클래스' : '학원 없음'; }
function pxBase_(s, id) { const r = mem_('학생').list().find(x => x['학생ID'] === id && x['상태'] !== '퇴원'); return r ? { id, name: r['이름'], tag: r['구분글자'] || '', birth: r['출생연도'] || '', inst: INSTS.indexOf(r['전공']) >= 0 ? r['전공'] : '', tid: '', paid: memPaid_(s, r), from: pxFrom_(r) } : null; }
function stuFind(tok, aid, sid, name) {
  const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid), n = nm_(name); if (n.length < 2) fail('이름을 정확히 넣어 주세요.');
  const mine = {}, own = {}, B = booked_(sid), C = s.cert ? certs_(sid) : {}; acads_(u).forEach(x => mine[x.id] = 1); stuList_(a, s).forEach(x => own[x.id] = 1);
  return { hits: mem_('학생').list().filter(r => r['학생ID'] && r['상태'] !== '퇴원' && nm_(r['이름']) === n && !own[r['학생ID']] && !(r['학원ID'] && mine[r['학원ID']])).slice(0, 10).map(r => Object.assign(pxBase_(s, r['학생ID']), { booked: B[r['학생ID']] || null, cert: C[r['학생ID']] ? C[r['학생ID']].name : '' })) };
}
function acadOf_(u, aid) { const a = acads_(u).find(x => x.id === aid); if (!a) fail('이 학원으로 신청할 수 없어요.'); return a; }
/** 그 학원 선생님들 (근무 중 + 원장) */
function teachersOf_(a) {
  const T = mem_('교사').list(); if (a.direct) return T.filter(t => NOACAD + t['교사ID'] === a.id).map(t => ({ id: t['교사ID'], name: t['이름'], inst: t['전공'] || '', role: '개인 레슨' }));
  const W = mem_('근무').list(), has = {}, on = {}; W.forEach(w => { has[w['교사ID']] = 1; if (w['학원ID'] === a.id && !w['종료']) on[w['교사ID']] = 1; });
  const A = mem_('학원').list().find(x => x['학원ID'] === a.id) || {};
  return T.filter(t => t['상태'] !== '탈퇴' && (on[t['교사ID']] || isHead_(A, t['교사ID']) || (!has[t['교사ID']] && [t['학원1'], t['학원2'], t['학원3']].indexOf(a.id) >= 0)))
    .concat(a.me && !on[a.me] ? T.filter(t => t['교사ID'] === a.me) : [])   /* 겸임으로 연 학원: 신청하는 나도 담당 선생님으로 고를 수 있게 */
    .map(t => ({ id: t['교사ID'], name: t['이름'], inst: t['전공'] || '', role: isHead_(A, t['교사ID']) ? '원장' : '강사' }))
    .sort((x, y) => (y.role === '원장') - (x.role === '원장') || x.name.localeCompare(y.name, 'ko'));
}
/* 학생회원 자격 — 회원관리 memTerms_ 와 같은 셈 (자격이 끝나는 달만) */
const addMon_ = (ym, n) => { const y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; return (y + Math.floor(m / 12)) + '-' + ('0' + ((m % 12 + 12) % 12 + 1)).slice(-2); };
function memEnd_(rows, start0, events) {
  const RULE2 = '2026-10-29', FROM = '2026-04', ev = events.filter(e => e.d).sort((a, b) => a.d.localeCompare(b.d)); let prev = '', prevS = '', last = '';
  rows.filter(r => num_(r.paid) > 0 && +r.year >= 2026).map(r => /^\d{4}-\d{2}-\d{2}/.test(r.date) ? r : Object.assign({}, r, { date: r.year + '-01-01' })).sort((a, b) => a.date.localeCompare(b.date)).forEach(r => {
    const pd = r.date; let s = /^\d{4}-\d{2}$/.test(r.start) ? r.start : '';
    if (!s) { const pm = addMon_(pd.slice(0, 7), 1);
      if (pd < RULE2) { s = pm; if (prev && addMon_(prev, 1) > s) s = addMon_(prev, 1); }
      else { const outs = ev.filter(e => e.s === '퇴원' && e.d <= pd), lo = outs.length ? outs[outs.length - 1].d : '';
        if (prev && !(lo && lo.slice(0, 7) >= prevS)) s = addMon_(prev, 1);
        else { const ins = ev.filter(e => e.s === '재원' && (!lo || e.d > lo)), en = ins.length ? ins[0].d : (!lo ? start0 : ''); s = /^\d{4}-\d{2}/.test(en) ? addMon_(en.slice(0, 7), 1) : pm; } }
      if (FROM > s) s = FROM; }
    const e = pd <= '2026-12-31' ? '2027-03' : addMon_(s, 11); prev = e; prevS = s; if (e > last) last = e; });
  return last;
}
/** 그 학원 재원 학생 (회원관리) + 회비 자격 */
function stuList_(a, s) {
  const cur = {}; mem_('담당').list().forEach(r => { if (!r['종료']) cur[r['학생ID']] = r['교사ID']; });
  const S = mem_('학생').list().filter(r => r['상태'] !== '퇴원' && (a.direct ? (cur[r['학생ID']] || r['담당교사ID']) === a.id.slice(1) && !(a.more && r['학원ID']) : r['학원ID'] === a.id)), ids = {}; S.forEach(r => ids[r['학생ID']] = 1);
  const D = {}, E = {}, W = {};
  mem_('연회비').list().forEach(d => { if (d['대상'] !== '학생' || !ids[d['ID']] || d['확인'] === '반려') return; if (d['확인'] === '신고') { W[d['ID']] = 1; return; } (D[d['ID']] = D[d['ID']] || []).push({ year: d['년도'], paid: d['납부'], date: d['납부일'], start: d['자격시작'] }); });
  mem_('재원이력').list().forEach(h => { if (ids[h['학생ID']]) (E[h['학생ID']] = E[h['학생ID']] || []).push({ s: h['상태'], d: h['날짜'] }); });
  const ym = (s.duesAt === 'event' && s.date ? s.date : today_()).slice(0, 7);
  return S.map(r => { const id = r['학생ID']; return { id, name: r['이름'], tag: r['구분글자'] || '', birth: r['출생연도'] || '', inst: INSTS.indexOf(r['전공']) >= 0 ? r['전공'] : '', tid: cur[id] || r['담당교사ID'] || '', paid: !!W[id] || memEnd_(D[id] || [], String(r['시작월'] || ''), E[id] || []) >= ym }; })
    .sort((x, y) => x.name.localeCompare(y.name, 'ko'));
}

/* ---------- 신청 읽기 ---------- */
function apps_(sid) { return tbl_('신청').list().filter(r => r['신청번호'] && (!sid || r['회차ID'] === sid)).map(r => Object.assign({ no: r['신청번호'], sid: r['회차ID'], aid: r['학원ID'], acad: r['학원명'], by: r['신청자'], byId: r['신청자ID'], at: r['신청일시'], _i: r._i, reqId: r['요청ID'] }, js_(r['내용'], { ppl: [], cls: {} }))); }
function saveApp_(x) { tbl_('신청').set(x._i, { '내용': JSON.stringify({ ppl: x.ppl, cls: x.cls || {} }), '수정일시': now_() }); }
const live_ = p => p.st !== '취소' && p.st !== '대기';   /* 대기자는 정원 · 금액 · 티켓 · 뱃지 · 인쇄물에 세지 않음 */
/** 정원: 학생만 셈 (취소 요청 중인 자리는 환불이 끝날 때까지 찬 자리). 대기 순서 = 신청한 차례 */
function seat_(s, A) { let on = 0; const W = []; (A || apps_(s.id)).forEach(x => x.ppl.forEach(p => { if (p.kind !== '학생') return; if (live_(p)) on++; else if (p.st === '대기') W.push({ no: x.no, id: p.id, wt: p.wt || x.at }); })); W.sort((a, b) => a.wt.localeCompare(b.wt)); const max = num_(s.max); return { on, max, W, left: max ? Math.max(0, max - on) : null }; }
function booked_(sid) { const o = {}; apps_(sid).forEach(x => x.ppl.forEach(p => { if (p.st !== '취소') { o[p.id] = { no: x.no, acad: x.acad, by: x.by, aid: x.aid }; if (p.link) o[p.link] = o[p.id]; } })); return o; }
function certs_(sid) { const o = {}; tbl_('수료증').list().filter(r => r['회차ID'] === sid).forEach(r => o[r['참가자ID']] = { name: r['파일명'], at: r['올린날'], aid: r['학원ID'], fid: r['파일ID'], done: r['수료일'] || '' }); return o; }

/* ---------- 금액 ---------- */
function play_(s, p) { if (p.kind === '교사') return 0; if (p.type === '졸업') return p.books.length ? s.first + s.extra * (p.books.length - 1) : 0; return (s.types[p.type] || {}).fee || 0; }
const pTot_ = p => p.st === '대기' ? 0 : p.st === '취소' ? num_(p.keep) : num_(p.play) + num_(p.dues);
/** 학원 × 회차 정산: 청구(참가비 + 연회비 + 확정된 티켓) − 확인된 입금 − 신고한 입금 */
function bill_(sid, aid, X) {
  const apps = (X && X.apps || apps_(sid)).filter(x => x.aid === aid), tk = (X && X.tks || tks_(sid)).find(t => t.aid === aid && t.st === '신청'), pays = tbl_('입금').list().filter(r => r['회차ID'] === sid && r['학원ID'] === aid);
  let play = 0; apps.forEach(x => x.ppl.forEach(p => play += pTot_(p)));
  const s = sessOf_(sid), t = tk && s.tk.fixed ? tkBill_(s, tk) : 0, bg = buys_(sid).find(q => q.aid === aid), g = bg ? buyBill_(s, bg) : 0, sum = st => pays.filter(r => r['상태'] === st).reduce((n, r) => n + num_(r['금액']), 0);
  const ok = sum('확인'), rep = sum('신고'), refunded = tbl_('취소').list().filter(r => r['회차ID'] === sid && r['상태'] === '환불 완료' && (r['학원ID'] ? r['학원ID'] === aid : apps.some(x => x.no === r['신청번호']))).reduce((n, r) => n + num_(r['환불예정액']), 0);
  return { play, ticket: t, badge: g, total: play + t + g, ok, rep, refunded, due: play + t + g - (ok - refunded) - rep };
}
const tkBill_ = (s, t) => t.give ? t.give * s.tk.price + (t.mail ? num_(s.tk.mailFee) : 0) : 0;

/* ---------- 홈 · 학생 ---------- */
const room_ = (s, A) => { const q = seat_(s, A); return { max: q.max, left: q.left, waits: q.W.length }; };
function home(tok) {
  const u = who_(tok), acads = acads_(u), t = tch_(u.tid) || {}, S = sess_().filter(s => s.on), A = {}, all = apps_(), cx = tbl_('취소').list(), pays = tbl_('입금').list();
  const mine = []; acads.forEach(a => S.forEach(s => {
    const ap = all.filter(x => x.aid === a.id && x.sid === s.id), tk = tks_(s.id).find(q => q.aid === a.id && q.st === '신청'); if (!ap.length && !tk && !buys_(s.id).some(b => b.aid === a.id) && !pays.some(r => r['회차ID'] === s.id && r['학원ID'] === a.id && r['상태'] !== '지움')) return;
    const ce = s.cert ? certs_(s.id) : {};
    mine.push({ sid: s.id, aid: a.id, acad: a.name, apps: ap.map(x => ({ no: x.no, by: x.by, at: x.at, cls: x.cls || {}, ppl: x.ppl.map(p => Object.assign({}, p, { wn: p.st === '대기' ? 1 + seat_(s, all.filter(q => q.sid === s.id)).W.findIndex(w => w.no === x.no && w.id === p.id) : 0, bdg: badges_(p), cert: ce[p.id] ? ce[p.id].name : '' })) })),
      tk: tk ? { id: tk.id, want: tk.want, mail: tk.mail, at: tk.at, give: s.tk.fixed ? tk.give : null, fee: s.tk.fixed ? tkBill_(s, tk) : 0 } : null, bill: bill_(s.id, a.id, { apps: ap }), buy: (b => b && { q: b.q, set: b.set, memo: b.memo, by: b.by })(buys_(s.id).find(b => b.aid === a.id)) || null,
      pays: pays.filter(r => r['회차ID'] === s.id && r['학원ID'] === a.id).map(r => ({ id: r['입금번호'], date: r['입금일'], name: r['입금자명'], amt: num_(r['금액']), st: r['상태'], why: r['까닭'], items: js_(r['항목'], {}) })),
      items: items_(s).filter(i => i.aid === a.id), cx: cx.filter(r => r['회차ID'] === s.id && (r['학원ID'] ? r['학원ID'] === a.id : ap.some(x => x.no === r['신청번호']))).map(r => ({ id: r['취소번호'], pid: r['참가자ID'], no: r['신청번호'], name: r['이름'], why: r['사유'], back: num_(r['환불예정액']), st: r['상태'], done: r['보낸날'], memo: r['처리메모'] })) }); }));
  return { qs: qMine_(u, acads), qw: QW, payNt: ntMine_(u, acads), late: tbl_('교사출결').list().filter(r => r['교사ID'] === u.tid && r['상태'] !== '지움').map(r => ({ sid: r['회차ID'], kind: r['구분'], why: r['사유'], eta: r['도착예정'] })), all: u.admin ? [] : mem_('학원').list().filter(a => a['학원명'] && a['상태'] !== '탈퇴').map(a => a['학원명']).sort((x, y) => x.localeCompare(y, 'ko')), par: parMine_(acads.filter(a => !a.more)), parBank: parBanks_(acads.filter(a => !a.more)), parOn: acads.filter(a => !a.more && parOk_(a.id)).map(a => a.id), me: { tid: u.tid, name: u.name, admin: !!u.admin, inst: t['전공'] || '' }, acads, sess: S.map(s => { const o = Object.assign(sessPub_(s), room_(s, all.filter(x => x.sid === s.id))); o.rcvFor = acads.filter(a => rcvFor_(s, a.id)).map(a => a.id); o.rcv = Object.assign({}, s.rcv); delete o.rcv.acads; return o; }), mine, lib: lib_(), notes: notes_(), acct: bankTxt_('입금 계좌'), acctB: bankTxt_('뱃지 계좌'), acctT: bankTxt_('트로피 계좌'), tro: tros_().filter(x => acads.some(a => a.id === x.aid)), aud: auds_().filter(x => acads.some(a => a.id === x.aid)), test: test_(), now: today_(), nowT: now_(), shows: showsPub_(S, acads, all),
    meta: Object.assign({ insts: INSTS, books: BOOKS, types: TYPES, chairs: CHAIRS, ens: ENS }, songs_()) };
}
function students(tok, aid, sid) {
  const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid), B = booked_(sid), T = teachersOf_(a), C = s.cert ? certs_(sid) : {}, cert = {};
  const stu = stuList_(a, s).map(x => Object.assign(x, { booked: B[x.id] || null })), tch = T.map(x => Object.assign({}, x, { booked: B['t_' + x.id] || null }));
  stu.forEach(x => { if (C[x.id]) cert[x.id] = C[x.id].name; }); tch.forEach(x => { if (C['t_' + x.id]) cert['t_' + x.id] = C['t_' + x.id].name; });
  return { stu, tch, cert };
}
/** 명단에 없는 학생 → 회원관리 학생으로 바로 등록 (학원비 화면의 학생 추가와 같은 방식 · 「확인 필요」 표시) */
function addStu(tok, aid, sid, d) {
  const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid); d = d || {};
  const name = str_(d.name, 20), birth = String(d.birth || '').trim(), y = +today_().slice(0, 4);
  if (name.length < 2) fail('학생 이름을 넣어 주세요.'); if (!/^\d{4}$/.test(birth) || +birth < 1950 || +birth > y) fail('출생연도 4자리를 넣어 주세요.');
  if (INSTS.indexOf(d.inst) < 0) fail('악기를 골라 주세요.'); instOk_(s, d.inst); if (!teachersOf_(a).some(t => t.id === d.tid)) fail('담당 선생님을 골라 주세요.');
  const S = mem_('학생'), L = S.list(), same = L.find(r => nm_(r['이름']) === nm_(name) && String(r['출생연도']) === birth && r['상태'] !== '퇴원' && (a.direct ? r['담당교사ID'] === u.tid : r['학원ID'] === aid));
  if (same && a.more && a.direct && same['학원ID']) fail(name + ' 학생은 ' + pxFrom_(same) + ' 명단에 있어요. 그 학원으로 신청해 주세요.');
  if (same) fail(name + ' 학생은 이미 명단에 있어요. 이름으로 찾아 주세요.');
  const id = 'S' + String(L.reduce((m, r) => Math.max(m, +String(r['학생ID']).replace(/\D/g, '') || 0), 0) + 1).padStart(4, '0'), day = today_(), by = u.name + ' (졸업연주)';
  S.add({ '학생ID': id, '학원ID': a.direct ? '' : aid, '이름': name, '원래이름': name, '출생연도': birth, '전공': d.inst, '시작월': day.slice(0, 7), '상태': '재원', '담당교사ID': d.tid, '확인': '확인 필요', '확인메모': '졸업연주에서 추가(' + day.slice(5) + ')', '원본': '졸업연주', '수정일': now_(), '수정자': by });
  mem_('재원이력').add({ '이력ID': rid_('H'), '학생ID': id, '상태': '재원', '날짜': day, '메모': '졸업연주에서 추가', '수정일': now_(), '수정자': by });
  mem_('담당').add({ '담당ID': rid_('P'), '학생ID': id, '교사ID': d.tid, '시작': day, '종료': '', '수정일': now_(), '수정자': by });
  log_(u.name, '학생 추가', id + ' ' + a.name); return Object.assign({ id }, students(tok, aid, sid));
}
function rid_(p) { return p + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + Math.floor(Math.random() * 900 + 100); }

/* ---------- 신청 검사 ---------- */
const bookNo_ = b => b === '작은별' ? 0 : b === '연구반' ? 11 : parseInt(b, 10);
/** 앙상블 규칙 (2026 신청폼): 텔레만 3권부터 필수 · 바흐 투바 4권 비발디부터 필수 · 투첼로는 6권부터 */
function ensRule_(p) {
  if (p.type !== '졸업' || !p.books.length) return { must: [], no: [] };
  const lv = Math.max.apply(null, p.books.map(bookNo_)), must = [], no = [];
  if (p.inst === '바이올린') { if (lv >= 3) must.push('텔레만'); if (lv >= 5 || (lv === 4 && /비발디/.test(p.song))) must.push('바흐 투바'); }
  if (p.inst === '첼로' && lv < 6) no.push('투첼로');
  return { must, no };
}
/** 화면에서 온 한 사람을 회원 명단 값으로 다시 만들고 검사 */
/* old = 관리자가 고칠 때 예전 값: 그대로 둔 입장곡 · 원래 없던 필수 파트는 다시 묻지 않음 */
function person_(s, a, d, base, T, old) {
  const o = { id: base.id, kind: '학생', name: base.name + (base.tag ? ' ' + base.tag : ''), birth: base.birth, inst: base.inst || (INSTS.indexOf(d.inst) >= 0 ? d.inst : ''), st: '정상' }, G = songs_(), bad = m => fail(base.name + ': ' + m);
  if (!o.inst) bad('악기를 골라 주세요.');
  o.type = d.type; if (o.type !== '졸업' && !(TYPES.indexOf(o.type) > 0 && s.types[o.type] && s.types[o.type].on)) bad('참가 구분을 골라 주세요.');
  o.books = o.type === '졸업' ? BOOKS.filter(b => (d.books || []).indexOf(b) >= 0) : []; if (o.type === '졸업' && !o.books.length) bad('졸업할 권을 골라 주세요.');
  o.tid = String(d.tid || base.tid || ''); const tc = T.find(t => t.id === o.tid); if (!tc) bad('담당 선생님을 골라 주세요.'); o.tch = tc.name;
  o.song = o.type === '도움연주' ? '' : str_(d.song, 40); o.help = o.type === '도움연주' ? str_(d.help, 40) : '';
  const list = o.type === '작은별만' || (o.type === '졸업' && o.books.length === 1 && o.books[0] === '작은별') ? G.star[o.inst] : o.type === '리듬치기' ? G.rhy[o.inst] : G.songs[o.inst];
  if (o.type === '도움연주') { if (!o.help) bad('도와줄 곡을 넣어 주세요.'); } else if (!o.song) bad('입장곡을 넣어 주세요.'); else if (list && list.length && list.indexOf(o.song) < 0 && !(old && old.song === o.song && old.inst === o.inst)) bad('입장곡을 다시 골라 주세요.');
  o.ens = {}; if (o.type !== '도움연주') (ENS[o.inst] || []).forEach(e => { const v = (d.ens || {})[e[0]]; if (e[1].indexOf(v) >= 0) o.ens[e[0]] = v; });
  const R = ensRule_(o); R.no.forEach(n => delete o.ens[n]); R.must.forEach(n => { if (!o.ens[n] && !(old && !(old.ens || {})[n])) bad(n + ' 파트를 골라 주세요.'); });
  o.chair = o.inst === '첼로' && CHAIRS.indexOf(d.chair) >= 0 ? d.chair : ''; if (o.chair === CHAIRS[0]) o.chair = '';
  o.sib = str_(d.sib, 40); o.sibI = o.sib && INSTS.indexOf(d.sibI) >= 0 ? d.sibI : ''; if (o.sib && !o.sibI && !old) bad('형제 악기를 골라 주세요.'); o.dues = base.paid ? 0 : num_(s.dues); o.play = play_(s, o); return o;
}
function cleanCls_(c) { const o = {}; INSTS.forEach(i => { const v = str_(c && c[i], 80); if (v) o[i] = v; }); return o; }

function submit(tok, d) {
  const u = who_(tok); d = d || {}; const a = acadOf_(u, d.aid), s = sessOf_(d.sid), reqId = str_(d.reqId, 60);
  if (reqId && apps_().some(x => x.reqId === reqId && x.byId === u.tid)) return Object.assign({ again: true, no: apps_().find(x => x.reqId === reqId).no }, home(tok));
  if (!openOf_(s)) fail('지금은 신청 기간이 아니에요.'); if (!inCity_(a.city, s.city)) fail(a.name + '은(는) ' + a.city + ' 회차로 신청해요.');
  const T = teachersOf_(a), B = booked_(s.id), S = {}; stuList_(a, s).forEach(x => S[x.id] = x); const C = s.cert ? certs_(s.id) : {}, seen = {}, ppl = [];
  (d.ppl || []).slice(0, 400).forEach(q => { const b = S[q.id] || (q.px ? pxBase_(s, String(q.id)) : null); if (!b || seen[q.id]) return; seen[q.id] = 1; if (B[q.id]) fail(b.name + ' 학생은 이미 신청돼 있어요 (' + B[q.id].acad + ').'); const p = person_(s, a, q, b, T); instOk_(s, p.inst, p.name); if (b.from) p.from = b.from; ppl.push(p); });
  (d.tch || []).slice(0, 60).forEach(id => { const t = T.find(x => x.id === id); if (!t || seen['t_' + id]) return; seen['t_' + id] = 1; if (B['t_' + id]) fail(t.name + ' 선생님은 이미 신청돼 있어요 (' + B['t_' + id].acad + ').'); ppl.push({ id: 't_' + id, kind: '교사', name: t.name, inst: t.inst, role: t.role, st: '정상', play: 0, dues: 0 }); });
  if (!ppl.length) fail('신청할 사람을 담아 주세요.');
  if (s.cert && !s.certDue) { const m = ppl.filter(p => !C[p.id]); if (m.length) fail('안전교육 수료증이 없어요: ' + m.map(p => p.name).slice(0, 5).join(', ') + (m.length > 5 ? ' 외 ' + (m.length - 5) + '명' : '')); }
  const pre = ({ '서울': 'SE', '대전': 'DJ', '대구': 'DG' }[s.city] || 'RC') + String(s.date || today_()).slice(2, 4) + '-', n = apps_().filter(x => x.no.indexOf(pre) === 0).reduce((m, x) => Math.max(m, +x.no.slice(pre.length) || 0), 0) + 1, no = pre + String(n).padStart(3, '0');
  /* 정원: 자리가 남고 기다리는 사람이 없을 때만 바로 확정, 나머지는 대기자 (한 신청 안에서는 담은 순서대로) */
  const q = seat_(s); let left = q.left == null ? Infinity : q.W.length ? 0 : q.left, wait = 0; ppl.forEach((p, i) => { if (p.kind !== '학생') return; if (left > 0) left--; else { p.st = '대기'; p.wt = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss.SSS') + ('00' + i).slice(-3); wait++; } });
  if (wait && !d.waitOk) return { ok: false, full: wait, msg: '그 사이 정원이 찼어요. ' + wait + '명은 대기자로 신청돼요. 확인하고 다시 눌러 주세요.' };
  tbl_('신청').add({ '신청번호': no, '회차ID': s.id, '학원ID': a.id, '학원명': a.name, '신청자ID': u.tid, '신청자': u.name, '내용': JSON.stringify({ ppl, cls: a.head ? cleanCls_(d.cls) : {} }), '신청일시': now_(), '수정일시': now_(), '요청ID': reqId });
  if (!a.more) parTaken_(u, a, s, d.par, no, ppl, d.parK);
  log_(u.name, '새 신청', no + ' · ' + a.name + ' · ' + ppl.length + '명'); mailDone_(u, s, a, no, ppl);
  clearMemo_(); return Object.assign({ no, wait }, home(tok));
}
/** 완료 메일: 설정 「메일 보내기」 = 예 일 때만 (STG 는 실제 선생님께 가지 않게 꺼 둠) */
function mailDone_(u, s, a, no, ppl) {
  if (set_('메일 보내기') !== '예') return;
  try { const ac = mem_('계정').list().filter(x => x['교사ID'] === u.tid && x['상태'] === '사용').pop(); if (!ac) return; const sum = ppl.reduce((n, p) => n + pTot_(p), 0);
    MailApp.sendEmail({ to: ac['이메일'], subject: '[스즈키 졸업연주] 신청했어요 (' + no + ')', name: '한국스즈키음악협회', body: a.name + ' ' + s.city + ' 졸업연주 신청을 받았어요.\n신청번호: ' + no + '\n인원: 학생 ' + ppl.filter(p => p.kind === '학생').length + '명 · 선생님 ' + ppl.filter(p => p.kind === '교사').length + '명\n금액: ' + sum.toLocaleString('ko-KR') + '원\n입금 계좌: ' + bankTxt_('입금 계좌') + '\n입금한 뒤 「내 신청」에서 입금 신고를 해 주세요.' }); } catch (e) { log_('시스템', '메일 실패', no + ' ' + e.message); }
}
/** 내 신청 한 건 찾기: 같은 학원 선생님이면 볼 수 있고, 고치기는 신청한 사람 · 원장 */
function mineApp_(u, no) { const x = apps_().find(q => q.no === no); if (!x) fail('신청을 찾지 못했어요.'); const a = acadOf_(u, x.aid); if (x.byId !== u.tid && !a.head) fail('신청한 선생님이나 원장님만 고칠 수 있어요.'); return { x, a, s: sessOf_(x.sid) }; }
function savePerson(tok, no, pid, d) {
  const u = who_(tok), { x, a, s } = mineApp_(u, no); if (!editOf_(s)) fail('고칠 수 있는 기간이 지났어요. 협회에 문의해 주세요.');
  const k = x.ppl.findIndex(p => p.id === pid && (p.st === '정상' || p.st === '대기') && p.kind === '학생'); if (k < 0) fail('고칠 수 없는 신청이에요.'); const old = x.ppl[k];
  const b = stuList_(a, s).find(q => q.id === pid) || { id: old.id, name: old.name, tag: '', birth: old.birth, inst: old.inst, tid: old.tid };
  const p = person_(s, a, d || {}, Object.assign({}, b, { paid: true }), teachersOf_(a)); if (p.inst !== old.inst) instOk_(s, p.inst, p.name); p.dues = num_(old.dues); if (old.st === '대기') { p.st = '대기'; p.wt = old.wt; } if (old.tro && p.type === '졸업') p.tro = old.tro; if (old.from) p.from = old.from; if (old.link) p.link = old.link; if (old.nolnk) p.nolnk = 1; if (old.adj) { p.adj = old.adj; p.play = num_(old.play); } x.ppl[k] = p; saveApp_(x);   /* 연회비는 신청할 때 정한 대로 */
  log_(u.name, '신청 고침', no + ' · ' + p.name + ' · ' + num_(old.play) + ' → ' + p.play); clearMemo_(); return home(tok);
}
function saveClass(tok, no, cls) { const u = who_(tok), { x, a, s } = mineApp_(u, no); if (!a.head) fail('졸업장 표기는 원장님만 고칠 수 있어요.'); if (!editOf_(s)) fail('고칠 수 있는 기간이 지났어요.'); x.cls = cleanCls_(cls); saveApp_(x); log_(u.name, '졸업장 표기 고침', no); clearMemo_(); return home(tok); }

/* ---------- 취소 · 환불 ---------- */
function rate_(s) { const t = today_(), R = s.refund.slice().sort((a, b) => String(a.until).localeCompare(String(b.until))); if (!R.length) return 100; const r = R.find(x => t <= x.until); return r ? num_(r.rate) : 0; }
function cancelPerson(tok, no, pid, d) {
  const u = who_(tok), { x, s } = mineApp_(u, no); d = d || {}; const p = x.ppl.find(q => q.id === pid && (q.st === '정상' || q.st === '대기')); if (!p) fail('취소할 수 없는 신청이에요.');
  if (s.date && today_() >= s.date) fail('행사 날부터는 취소할 수 없어요.');
  const why = str_(d.why, 100); if (!why) fail('취소 사유를 넣어 주세요.');
  if (!paidOf_(s, x, p)) { p.st = '취소'; p.keep = 0; p.cxAt = now_(); saveApp_(x); log_(u.name, '취소', no + ' · ' + p.name + ' · ' + why); clearMemo_(); return Object.assign({ done: true }, home(tok)); }   /* 아직 안 낸 사람은 바로 취소 */
  const c = cxCalc_(s, x, p), B = c.back ? acct_(d) : { bank: '', no: '', holder: '' }; let fid = '';
  if (d.b64) { const ext = CERT_MIME[d.mime], folder = set_('수료증 폴더'); if (!ext) fail('진단서는 사진(JPG · PNG)이나 PDF로 올려 주세요.'); if (String(d.b64).length > 8000000) fail('파일이 너무 커요. 5MB 아래로 올려 주세요.'); if (!folder) fail('파일을 넣을 폴더가 아직 없어요. 협회에 알려 주세요.'); fid = relay_('put', { folder, kind: rcvKind_(s, '진단서'), name: [x.acad, p.name, '진단서', today_().replace(/-/g, '')].map(safe_).join('-') + ext, mime: d.mime, b64: String(d.b64), share: false }).id; }
  p.st = '취소요청'; saveApp_(x); cxAdd_(s, x, p, c, why, B, u.name, d.doc || fid ? '예' : '', fid);
  log_(u.name, '취소 요청', no + ' · ' + p.name + ' · 환불 ' + c.back); clearMemo_(); return Object.assign({ back: c.back }, home(tok));
}
function cancelBack(tok, no, pid) {
  const u = who_(tok), { x } = mineApp_(u, no), p = x.ppl.find(q => q.id === pid && q.st === '취소요청'), C = tbl_('취소'), r = C.list().find(q => q['신청번호'] === no && q['참가자ID'] === pid && q['상태'] === '요청'); if (!p || !r) fail('거둘 취소 요청이 없어요.');
  p.st = '정상'; saveApp_(x); C.set(r._i, { '상태': '거둠', '처리일시': now_(), '처리자': u.name }); log_(u.name, '취소 요청 거둠', no + ' · ' + p.name); clearMemo_(); return home(tok);
}

/* ---------- 입금 신고 ---------- */
/** 입금 신고: 캠프처럼 사람(항목)마다 금액을 나눠 신고. d.items = { 항목키: 금액 } */
function payReport(tok, sid, aid, d) {
  const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid); d = d || {}; const date = String(d.date || ''), name = str_(d.name, 20), M = {}, I = items_(s).filter(i => i.aid === aid);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('입금한 날을 골라 주세요.'); if (date > today_()) fail('입금한 날이 오늘보다 뒤예요.'); if (!name) fail('입금자명을 넣어 주세요.');
  if (d.items) Object.keys(d.items).forEach(k => { const n = num_(d.items[k]), i = I.find(x => x.k === k); if (!n) return; if (!i) fail('신청이 바뀌었어요. 새로 고침해 주세요.'); if (n < 0) fail('입금 금액을 확인해 주세요.'); if (i.rep && i.left <= 0) fail(i.name + ': 이미 신고해서 확인 중이에요.'); M[k] = n; });
  else { let n = num_(d.amt); I.filter(i => i.left > 0).forEach(i => { const v = Math.min(n, i.left); if (v > 0) { M[i.k] = v; n -= v; } }); const f = Object.keys(M)[0]; if (n > 0 && f) M[f] += n; }
  const amt = sumOf_(M); if (!(amt > 0) || amt > 100000000) fail('입금 금액을 확인해 주세요.');
  const P = tbl_('입금'); if (P.list().some(r => r['회차ID'] === sid && r['학원ID'] === aid && r['상태'] === '신고' && r['입금일'] === date && r['입금자명'] === name && num_(r['금액']) === amt && same2_(js_(r['항목'], {}), M))) fail('같은 입금 신고가 이미 있어요.');
  P.add({ '입금번호': uid_('M'), '회차ID': sid, '학원ID': aid, '학원명': a.name, '입금일': date, '입금자명': name, '금액': amt, '상태': '신고', '신고자': u.name, '신고일시': now_(), '항목': JSON.stringify(M) });
  log_(u.name, '입금 신고', a.name + ' · ' + amt); clearMemo_(); return home(tok);
}
function payDel(tok, id) { const u = who_(tok), P = tbl_('입금'), r = P.list().find(x => x['입금번호'] === id); if (!r) fail('입금 신고를 찾지 못했어요.'); acadOf_(u, r['학원ID']); if (r['상태'] !== '신고') fail('협회가 확인한 입금은 지울 수 없어요.'); P.set(r._i, { '상태': '지움', '처리일시': now_(), '처리자': u.name }); log_(u.name, '입금 신고 지움', id); clearMemo_(); return home(tok); }

/* ---------- 티켓: 선착순 → 참가자 수 기준 배분 ---------- */
function tks_(sid) { return tbl_('티켓').list().filter(r => r['티켓번호'] && r['회차ID'] === sid).map(r => ({ id: r['티켓번호'], sid, aid: r['학원ID'], acad: r['학원명'], by: r['신청자'], want: num_(r['신청장수']), mail: r['우편'] === '예', at: r['순서시각'], st: r['상태'], adj: r['직접배정'] === '' ? null : num_(r['직접배정']), give: num_(r['배정']), _i: r._i })); }
/** list = [{ at, want, n(참가 학생 수), adj }] → 각 줄에 give · way 를 붙임
 *  1) 순서대로 신청한 만큼(1명당 cap장까지) 주다가, first 장을 넘기는 학원부터 2)로
 *  2) 참가자 1명당 base장(신청이 적으면 신청만큼) + 모자란 step장마다 1장 */
function alloc_(list, k) {
  let sum = 0, on = num_(k.first) > 0; const step = num_(k.step), base = num_(k.base);
  list.sort((a, b) => String(a.at).localeCompare(String(b.at))).forEach((x, i) => {
    const w = num_(k.cap) > 0 ? Math.min(x.want, x.n * num_(k.cap)) : x.want; x.ord = i + 1;
    if (on && sum + w <= num_(k.first)) { x.give = w; x.way = '선착순'; }
    else { on = false; const b = Math.min(x.want, x.n * base); x.give = b + (step > 0 ? Math.floor((x.want - b) / step) : 0); x.way = '배분'; }
    sum += x.give; x.calc = x.give; if (x.adj != null) { x.give = x.adj; x.way = '직접'; }
  });
  return list;
}
function tkCalc_(s) { const cnt = {}; apps_(s.id).forEach(x => x.ppl.forEach(p => { if (live_(p) && p.kind === '학생') cnt[x.aid] = (cnt[x.aid] || 0) + 1; })); const L = tks_(s.id).filter(t => t.st === '신청').map(t => Object.assign(t, { n: cnt[t.aid] || 0, saved: t.give })); return alloc_(L, s.tk); }
function ticketSave(tok, sid, aid, d) {
  const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid); d = d || {}; if (!tkOpenOf_(s)) fail('지금은 티켓 신청 기간이 아니에요.');
  if (!apps_(sid).some(x => x.aid === aid && x.ppl.some(p => live_(p) && p.kind === '학생'))) fail('참가 신청을 먼저 해 주세요.');
  const want = Math.floor(num_(d.want)); if (!(want > 0) || want > 2000) fail('장수를 확인해 주세요.'); const mail = want >= num_(s.tk.mailMin) ? true : !!d.mail;
  const T = tbl_('티켓'), old = tks_(sid).find(t => t.aid === aid && t.st === '신청'), at = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss.SSS');
  if (old) T.set(old._i, { '신청장수': want, '우편': mail ? '예' : '', '순서시각': want > old.want ? at : old.at, '수정일시': now_() });   /* 늘리면 순서를 새로, 줄이면 그대로 */
  else T.add({ '티켓번호': rid_('T'), '회차ID': sid, '학원ID': aid, '학원명': a.name, '신청자ID': u.tid, '신청자': u.name, '신청장수': want, '우편': mail ? '예' : '', '순서시각': at, '상태': '신청', '수정일시': now_() });
  log_(u.name, old ? '티켓 고침' : '티켓 신청', a.name + ' · ' + (old ? old.want + ' → ' : '') + want + '장'); clearMemo_(); return home(tok);
}
function ticketDel(tok, sid, aid) { const u = who_(tok); acadOf_(u, aid); const s = sessOf_(sid), t = tks_(sid).find(x => x.aid === aid && x.st === '신청'); if (!t) fail('티켓 신청이 없어요.'); if (!tkOpenOf_(s)) fail('지금은 티켓을 취소할 수 없어요. 협회에 문의해 주세요.'); tbl_('티켓').set(t._i, { '상태': '취소', '수정일시': now_() }); log_(u.name, '티켓 취소', t.acad); clearMemo_(); return home(tok); }

/* ---------- 안전교육 수료증 (협회 드라이브) ---------- */
const CERT_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'application/pdf': '.pdf' };
function relay_(act, x) {
  const P = PropertiesService.getScriptProperties(), url = P.getProperty('DRIVE_RELAY_URL'), key = P.getProperty('DRIVE_RELAY_KEY'); if (!url || !key) fail('파일 저장소가 연결되지 않았어요. 협회에 알려 주세요.');
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(Object.assign({ key, act }, x)), muteHttpExceptions: true, followRedirects: true, wait: true }), j = js_(r.getContentText(), null);
  if (!j || !j.ok) fail((j && j.msg) || '파일을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.'); return j;
}
/** 안전교육 수료증은 수료일부터 2년 동안만 쓸 수 있음 (공연장 규칙) → 행사 날까지 살아 있어야 함 */
const certEnd_ = d => (+d.slice(0, 4) + 2) + d.slice(4);
function certUp(tok, sid, aid, pid, mime, b64, done) {
  const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid); if (!s.cert) fail('이 회차는 수료증을 받지 않아요.'); if (!(s.on && (s.certDue ? today_() <= s.certDue : editOf_(s)))) fail('지금은 올릴 수 없어요.');
  done = dOk_(done, '수료'); if (!done || done > today_()) fail('수료증에 적힌 수료일을 넣어 주세요.'); if (certEnd_(done) < (s.date || today_())) fail('수료한 지 2년이 지나는 수료증이에요 (' + certEnd_(done) + '까지). 다시 교육을 받고 올려 주세요.');
  const ext = CERT_MIME[mime]; if (!ext) fail('사진(JPG · PNG)이나 PDF만 올릴 수 있어요.'); b64 = String(b64 || ''); if (!b64 || b64.length > 13500000) fail('파일이 비었거나 너무 커요. 10MB 아래로 올려 주세요.');
  const T = String(pid).indexOf('t_') === 0 ? teachersOf_(a).find(t => 't_' + t.id === pid) : stuList_(a, s).find(x => x.id === pid) || (() => { const c = certs_(sid)[pid], b = booked_(sid)[pid]; return (c && c.aid !== aid) || (b && b.aid !== aid) ? null : pxBase_(s, String(pid)); })(); if (!T) fail('이 학원 명단에 없는 사람이에요.');
  const folder = set_('수료증 폴더'); if (!folder) fail('수료증을 넣을 폴더가 아직 없어요. 협회에 알려 주세요.');
  const safe = t => String(t).replace(/[\\/:*?"<>|]/g, '').trim(), fname = safe(a.name) + '-' + safe(T.name) + '-' + today_().replace(/-/g, '') + ext;
  const f = relay_('put', { folder, kind: '졸업연주 수료증 ' + s.city + ' ' + String(s.date).slice(0, 4), name: fname, mime, b64, share: false }), C = tbl_('수료증'), old = C.list().find(r => r['회차ID'] === sid && r['참가자ID'] === pid);
  const row = { '회차ID': sid, '참가자ID': pid, '학원ID': aid, '이름': T.name, '파일ID': f.id, '파일명': fname, '올린날': now_(), '올린사람': u.name, '수료일': done }; if (old) C.set(old._i, row); else C.add(row);
  log_(u.name, '수료증 올림', fname); return { pid, name: fname };
}

/* ---------- 뱃지 · 트로피 ---------- */
/** 받을 뱃지: 졸업하는 권마다 1개, 「작은별만」은 작은별 1개. 취소한 사람은 빼고 셈 */
const badges_ = p => !live_(p) || p.kind !== '학생' ? [] : p.type === '졸업' ? p.books : p.type === '작은별만' ? ['작은별'] : [];
/** 뱃지 추가 구매 · 교환 (2026 구글 폼과 같은 내용): 학원 × 회차에 한 건 */
function buys_(sid) { return tbl_('뱃지구매').list().filter(r => r['구매번호'] && r['회차ID'] === sid && r['상태'] !== '지움').map(r => ({ id: r['구매번호'], aid: r['학원ID'], acad: r['학원명'], by: r['신청자'], q: js_(r['내용'], {}), set: num_(r['세트']), memo: r['메모'], at: r['수정일시'], _i: r._i })); }
const buyBill_ = (s, b) => BOOKS.reduce((n, k) => n + num_(b.q[k]), 0) * num_(s.bdg.price) + b.set * num_(s.bdg.set);
function badgeSave(tok, sid, aid, d) {
  const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid), early = rcvOn_(s, 'bd') && rcvFor_(s, aid); d = d || {}; if (!early) {
    if (!editOf_(s)) fail('신청할 수 있는 기간이 지났어요. 협회에 문의해 주세요.');
    if (!apps_(sid).some(x => x.aid === aid && x.ppl.some(live_))) fail('참가 신청을 먼저 해 주세요.'); }
  const q = {}; BOOKS.forEach(b => { const n = nOk_((d.q || {})[b], b + ' 뱃지', 200); if (n) q[b] = n; }); const set = nOk_(d.set, '교사용 세트', 50), memo = str_(d.memo, 300);
  if (!early && Object.keys(q).length && !memo) fail('추가로 사는 까닭을 적어 주세요 (분실 등).');
  const T = tbl_('뱃지구매'), old = buys_(sid).find(x => x.aid === aid), none = !Object.keys(q).length && !set && !memo; if (none && !old) fail('살 개수나 교환할 내용을 넣어 주세요.');
  const row = { '학원명': a.name, '신청자': u.name, '내용': JSON.stringify(q), '세트': set || '', '메모': memo, '상태': none ? '지움' : '신청', '수정일시': now_() };
  if (old) T.set(old._i, row); else T.add(Object.assign({ '구매번호': rid_('B'), '회차ID': sid, '학원ID': aid }, row));
  log_(u.name, '뱃지 추가 구매', a.name + ' · ' + JSON.stringify(q) + (set ? ' · 세트 ' + set : '')); clearMemo_(); return home(tok);
}
/** 트로피 신청 (1~10권 졸업장을 모두 받은 어린이, 2027년부터 바이올린은 멘델스존까지): 지금까지 받은 졸업장을 모아 찍은 사진과 함께. 대상인지는 협회가 확인 */
function trophyReq(tok, no, pid, d) {
  const u = who_(tok), { x, a, s } = mineApp_(u, no); if (!editOf_(s)) fail('신청할 수 있는 기간이 지났어요. 협회에 문의해 주세요.'); d = d || {};
  const p = x.ppl.find(q => q.id === pid && q.st === '정상' && q.type === '졸업'); if (!p) fail('졸업하는 학생만 트로피를 신청할 수 있어요.'); if (p.tro && p.tro.st === '확인') fail('협회가 이미 확인한 트로피예요.');
  const ext = CERT_MIME[d.mime], b64 = String(d.b64 || ''); if (!b64 || !ext) fail('졸업장을 모아 찍은 사진(JPG · PNG)이나 PDF를 올려 주세요.'); if (b64.length > 8000000) fail('파일이 너무 커요. 5MB 아래로 올려 주세요.');
  const folder = set_('수료증 폴더'); if (!folder) fail('사진을 넣을 폴더가 아직 없어요. 협회에 알려 주세요.');
  const safe = t => String(t).replace(/[\\/:*?"<>|]/g, '').trim(), name = safe(a.name) + '-' + safe(p.name) + '-트로피-' + today_().replace(/-/g, '') + ext;
  const f = relay_('put', { folder, kind: '졸업연주 트로피 ' + s.city + ' ' + String(s.date).slice(0, 4), name, mime: d.mime, b64, share: false });
  p.tro = { st: '신청', at: now_(), by: u.name, file: f.id, name }; saveApp_(x); log_(u.name, '트로피 신청', no + ' · ' + p.name); clearMemo_(); return home(tok);
}
function trophyDel(tok, no, pid) { const u = who_(tok), { x } = mineApp_(u, no), p = x.ppl.find(q => q.id === pid && q.tro); if (!p) fail('트로피 신청이 없어요.'); if (p.tro.st === '확인') fail('협회가 확인한 트로피는 협회에 문의해 주세요.'); delete p.tro; saveApp_(x); log_(u.name, '트로피 신청 취소', no + ' · ' + p.name); clearMemo_(); return home(tok); }
function aTrophy(tok, no, pid, st) { const a = adm_(tok); if (['신청', '확인', '반려'].indexOf(st) < 0) fail('잘못된 요청이에요.'); const x = apps_().find(q => q.no === no), p = x && x.ppl.find(q => q.id === pid && q.tro); if (!p) fail('트로피 신청을 찾지 못했어요.'); p.tro.st = st; saveApp_(x); log_(a.name, '트로피 ' + st, no + ' · ' + p.name); clearMemo_(); return aData(tok); }

/* ---------- 먼저 받는 트로피 · 음원 (12-25 사용자) ----------
 * 학생이 아직 신청 · 등록돼 있지 않아도 이름과 악기를 직접 적어 냄. 나중에 참가 신청과는 학원 + 이름 + 악기로 이음.
 * 회원관리 명단에는 아무것도 쓰지 않음. 파일은 협회 드라이브, 폴더는 설정 「음원 폴더」 (없으면 「수료증 폴더」) */
function rcvGo_(tok, sid, aid, k) { const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid); if (!rcvOn_(s, k)) fail('지금은 ' + RCV[k] + '를 받지 않아요. 협회에 문의해 주세요.'); if (!rcvFor_(s, aid)) fail(a.name + '은(는) 이 접수를 받는 학원이 아니에요. 협회에 문의해 주세요.'); return { u, a, s }; }
function kid_(d, s) { const name = str_(d.name, 20).replace(/\s+/g, ' '); if (nm_(name).length < 2) fail('학생 이름을 넣어 주세요.'); if (INSTS.indexOf(d.inst) < 0) fail('악기를 골라 주세요.'); instOk_(s, d.inst); return { name, inst: d.inst }; }
const same_ = (x, sid, aid, k) => x.sid === sid && x.aid === aid && nm_(x.name) === nm_(k.name) && x.inst === k.inst;
const safe_ = t => String(t).replace(/[\\/:*?"<>|]/g, '').trim();
const rcvKind_ = (s, t) => ['졸업연주', t, s.city, String(s.date || '').slice(0, 4) || s.name].filter(Boolean).join(' ');
function tros_(sid) { return tbl_('트로피').list().filter(r => r['트로피ID'] && r['상태'] !== '지움' && (!sid || r['회차ID'] === sid)).map(r => ({ id: r['트로피ID'], sid: r['회차ID'], aid: r['학원ID'], acad: r['학원명'], by: r['신청자'], name: r['이름'], inst: r['악기'], ph: js_(r['사진'], []), st: r['상태'], at: r['신청일시'] })); }
function troAdd(tok, sid, aid, d) {
  const { u, a, s } = rcvGo_(tok, sid, aid, 'tr'); d = d || {}; const k = kid_(d, s), F = Array.isArray(d.files) ? d.files : [];
  if (!F.length) fail('졸업장 사진을 올려 주세요.'); if (F.length > 10) fail('사진은 10장까지 올릴 수 있어요.');
  if (F.some(f => !f || !f.b64 || !CERT_MIME[f.mime])) fail('사진(JPG · PNG)이나 PDF만 올릴 수 있어요.'); if (F.reduce((n, f) => n + String(f.b64).length, 0) > 8000000) fail('사진이 너무 커요. 모두 합쳐 5MB 아래로 올려 주세요.');
  if (tros_(sid).some(x => same_(x, sid, aid, k) && x.st !== '대상 아님')) fail(k.name + ' 학생은 이미 신청했어요.');
  const folder = set_('수료증 폴더'); if (!folder) fail('사진을 넣을 폴더가 아직 없어요. 협회에 알려 주세요.');
  const ph = F.map((f, i) => { const name = [a.name, k.name, '트로피', today_().replace(/-/g, '')].map(safe_).join('-') + (F.length > 1 ? '-' + (i + 1) : '') + CERT_MIME[f.mime]; return { id: relay_('put', { folder, kind: rcvKind_(s, '트로피'), name, mime: f.mime, b64: String(f.b64), share: false }).id, name }; });
  tbl_('트로피').add({ '트로피ID': rid_('T'), '회차ID': sid, '학원ID': aid, '학원명': a.name, '신청자': u.name, '이름': k.name, '악기': k.inst, '사진': JSON.stringify(ph), '상태': '확인 전', '신청일시': now_() });
  log_(u.name, '트로피 신청', a.name + ' · ' + k.name); clearMemo_(); return home(tok);
}
function troDel(tok, id) { const u = who_(tok), x = rowOf_('트로피', '트로피ID', id); acadOf_(u, x['학원ID']); if (x['상태'] === '확인') fail('협회가 확인한 트로피는 협회에 문의해 주세요.'); rowSt_('트로피', x, '지움', u.name); log_(u.name, '트로피 신청 취소', x['학원명'] + ' · ' + x['이름']); clearMemo_(); return home(tok); }
function rowOf_(tab, key, id) { const x = tbl_(tab).list().find(r => id && r[key] === id && r['상태'] !== '지움'); if (!x) fail('이미 지워졌거나 찾을 수 없어요. 새로 고침해 주세요.'); return x; }
function rowSt_(tab, x, st, who, more) { tbl_(tab).set(x._i, Object.assign({ '상태': st, '처리일시': now_(), '처리자': who }, more || {})); }
function auds_(sid) { return tbl_('음원').list().filter(r => r['음원ID'] && r['상태'] !== '지움' && (!sid || r['회차ID'] === sid)).map(r => { const u = r['주소'] ? libUrl_(r['주소']) : null; return { id: r['음원ID'], sid: r['회차ID'], aid: r['학원ID'], acad: r['학원명'], by: r['신청자'], name: r['이름'], inst: r['악기'], bk: js_(r['권'], []), so: r['곡명'], mn: num_(r['시간']), url: u ? u.url : '', key: u ? u.key : '', fid: r['파일ID'], file: r['파일명'], st: r['상태'], why: r['까닭'], at: r['신청일시'] }; }); }
const AUD_MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' };
/** 음원 하나 (여름캠프 음원 내기와 같은 칸: 이름 · 곡명 · 시간 · 유튜브 + 졸업 권 · 파일). 「다시 내기」 였던 같은 권 음원은 새로 내면 지움 */
function audAdd(tok, sid, aid, d) {
  const { u, a, s } = rcvGo_(tok, sid, aid, 'au'); d = d || {}; const k = kid_(d, s), bk = BOOKS.filter(b => (Array.isArray(d.bk) ? d.bk : []).indexOf(b) >= 0), so = str_(d.so, 120);
  if (!bk.length) fail('졸업하는 권을 골라 주세요.'); if (bk.length > 1) fail('음원 하나에 한 권만 골라 주세요.'); if (!so) fail('곡명을 넣어 주세요.');
  const row = { '음원ID': rid_('A'), '회차ID': sid, '학원ID': aid, '학원명': a.name, '신청자': u.name, '이름': k.name, '악기': k.inst, '권': JSON.stringify(bk), '곡명': so, '상태': '확인 전', '신청일시': now_() }, L = auds_(sid), mine = L.filter(x => same_(x, sid, aid, k));
  if (mine.length >= 24) fail('한 학생이 낼 수 있는 음원 수를 넘었어요.');
  if (d.b64) {
    const ext = (/\.([a-z0-9]+)$/i.exec(String(d.file || '')) || [])[1], mime = AUD_MIME[String(ext || '').toLowerCase()], b64 = String(d.b64); if (!mime) fail('mp3 · m4a · wav 파일만 올릴 수 있어요.'); if (b64.length > 14000000) fail('파일이 너무 커요. 10MB 아래로 올리거나 유튜브 주소로 내 주세요.');
    if (mine.some(x => x.st === '확인 전' && x.fid && x.so === so && x.bk.join() === bk.join())) fail('같은 곡을 이미 냈어요. 바꾸려면 먼저 낸 것을 지워 주세요.');
    const folder = set_('음원 폴더') || set_('수료증 폴더'); if (!folder) fail('음원을 넣을 폴더가 아직 없어요. 협회에 알려 주세요.');
    const name = [a.name, k.name, k.inst, bk.join('·'), so.slice(0, 40)].map(safe_).join('-') + '.' + ext.toLowerCase(); row['파일ID'] = relay_('put', { folder, kind: rcvKind_(s, '음원'), name, mime, b64, share: true }).id; row['파일명'] = str_(d.file, 120);
  } else {
    const g = libUrl_(d.url); if (!g || g.kind !== 'yt') fail('유튜브 영상 주소를 넣어 주세요.'); if (L.some(x => x.key === g.key)) fail('이미 낸 유튜브 주소예요.'); row['주소'] = g.url;
  }
  mine.filter(x => x.st === '다시 내기' && x.bk.some(b => bk.indexOf(b) >= 0)).forEach(x => rowSt_('음원', rowOf_('음원', '음원ID', x.id), '지움', '다시 냄'));
  tbl_('음원').add(row); log_(u.name, '음원 냄', a.name + ' · ' + k.name + ' · ' + bk.join('·') + ' ' + so); clearMemo_(); return home(tok);
}
function audDel(tok, id) { const u = who_(tok), x = rowOf_('음원', '음원ID', id); acadOf_(u, x['학원ID']); if (x['상태'] === '확인') fail('협회가 확인한 음원은 협회에 문의해 주세요.'); rowSt_('음원', x, '지움', u.name); log_(u.name, '음원 지움', x['학원명'] + ' · ' + x['이름'] + ' · ' + x['곡명']); clearMemo_(); return home(tok); }
function aTroSet(tok, id, st) { const a = adm_(tok); if (['확인 전', '확인', '대상 아님'].indexOf(st) < 0) fail('잘못된 요청이에요.'); const x = rowOf_('트로피', '트로피ID', id); rowSt_('트로피', x, st, a.name); log_(a.name, '트로피 ' + st, x['학원명'] + ' · ' + x['이름']); clearMemo_(); return aData(tok); }
function aAudSet(tok, id, st, why) { const a = adm_(tok); why = str_(why, 200); if (['확인 전', '확인', '다시 내기'].indexOf(st) < 0) fail('잘못된 요청이에요.'); if (st === '다시 내기' && !why) fail('다시 내야 하는 까닭을 적어 주세요.'); const x = rowOf_('음원', '음원ID', id); rowSt_('음원', x, st, a.name, { '까닭': st === '다시 내기' ? why : '' }); log_(a.name, '음원 ' + st, x['학원명'] + ' · ' + x['이름'] + ' · ' + x['곡명'] + (why ? ' · ' + why : '')); clearMemo_(); return aData(tok); }
/** 접수 설정: 세 가지 열고 닫기 · 마감일 · 뱃지 금액 · 계좌. 하나라도 켜면 선생님 화면에 보임 */
function bankIn_(b, n) { const bank = str_(b.bank, 20), no = str_(b.no, 30), holder = str_(b.holder, 40), len = no.replace(/\D/g, '').length; if (!bank && !no && !holder) return ''; if (!bank || !holder || !/^[\d-]+$/.test(no) || len < 6 || len > 20) fail(n + '의 은행 · 계좌번호 · 예금주를 확인해 주세요.'); return JSON.stringify({ bank, no, holder }); }
/** 졸업 뱃지 현재 재고 (협회 전체 · 졸업연주마다 따로가 아님) → 설정 「뱃지 재고」 = { 권: 개수 } · 빈 칸은 안 넣음 */
function aBdgStock(tok, q) {
  const a = adm_(tok), o = {}; BOOKS.forEach(b => { const v = String((q || {})[b] == null ? '' : q[b]).trim(); if (v !== '') o[b] = nOk_(v, b + ' 재고', 100000); });
  const T = tbl_('설정'), r = T.list().find(x => x['항목'] === '뱃지 재고'), v = JSON.stringify(o); if (r) T.set(r._i, { '값': v }); else T.add({ '항목': '뱃지 재고', '값': v, '설명': '관리자 화면 「졸업 뱃지」에서 고침' });
  SET_ = null; log_(a.name, '뱃지 재고', v); clearMemo_(); return aData(tok);
}
function aRcvSave(tok, sid, d) {
  BANKS.forEach(([k, n]) => { if (d && d[k] && typeof d[k] === 'object') bankIn_(d[k], n); });   /* 저장하기 전에 먼저 검사 */
  const a = adm_(tok), s = sessOf_(sid), T = tbl_('회차'), o = js_(T.list().find(r => r['회차ID'] === sid)['내용'], {}); d = d || {}; o.rcv = {};
  Object.keys(RCV).forEach(k => { const x = d[k] || {}; o.rcv[k] = { on: !!x.on, end: dOk_(x.end, RCV[k] + ' 마감'), late: x.late == null ? !!s.rcv[k].late : !!x.late }; if (x.on) o.on = true; });
  if (Array.isArray(d.acads)) { const ok = {}; ok[NOACAD] = 1; mem_('학원').list().forEach(x => { if (x['상태'] !== '탈퇴') ok[x['학원ID']] = 1; }); o.rcv.acads = d.acads.map(String).filter((x, i, L) => ok[x] && L.indexOf(x) === i); if (!o.rcv.acads.length) fail('접수를 보일 학원을 하나 이상 골라 주세요.'); }
  o.bdg = { price: nOk_(d.price, '뱃지 가격'), set: nOk_(d.set, '교사용 세트 가격') }; T.set(s._i, { '내용': JSON.stringify(o), '수정일': now_(), '수정자': a.name });
  BANKS.forEach(([k, n]) => { const b = d[k]; if (!b || typeof b !== 'object') return; const v = bankIn_(b, n), S = tbl_('설정'), r = S.list().find(x => x['항목'] === n); if (v !== set_(n)) { if (r) S.set(r._i, { '값': v }); else S.add({ '항목': n, '값': v }); SET_ = null; } });
  log_(a.name, '접수 설정', (s.name || s.city) + ' · ' + Object.keys(RCV).filter(k => o.rcv[k].on).join(' ') + (o.rcv.acads ? ' · 고른 학원 ' + o.rcv.acads.length + '곳' : ' · 모든 학원')); clearMemo_(); return aData(tok);
}

/* ---------- 자료실 (연주 음원 · 악보) ---------- */
const LIBK = ['음원', '악보', '명찰', '안내'];
/** 주소 종류: 유튜브 yt · 구글 드라이브 파일 gd(화면에서 바로 듣기) · 그 밖 link. 받지 않는 주소면 '' */
function libUrl_(v) {
  let u = String(v || '').trim(); if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u; const m = /^https:\/\/([a-z0-9.-]+)(\/[^\s"'<>]*)$/i.exec(u.replace(/^http:/i, 'https:')); if (!m || u.length > 500) return null; const h = m[1].toLowerCase(); let g;
  if (/^(www\.|m\.|music\.)?youtube\.com$|^youtu\.be$/.test(h)) { g = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/)([\w-]{11})/.exec(u); return { url: m[0], kind: g ? 'yt' : 'link', key: g ? g[1] : '' }; }
  if (h === 'drive.google.com') { g = /\/file\/d\/([\w-]{20,})/.exec(u) || /[?&]id=([\w-]{20,})/.exec(u); return { url: m[0], kind: g ? 'gd' : 'link', key: g ? g[1] : '' }; }
  if (/^(docs|sites|photos)\.google\.com$|^suzukimusickorea\.imweb\.me$|(^|\.)suzukimusickorea\.org$/.test(h)) return { url: m[0], kind: 'link', key: '' };
  return null;
}
function lib_() { return tbl_('자료실').list().filter(r => r['자료ID'] && r['상태'] !== '지움').map(r => { const u = libUrl_(r['주소']) || { url: '', kind: 'link', key: '' }; return { id: r['자료ID'], cat: r['분류'], inst: r['악기'], title: r['제목'], url: u.url, kind: u.kind, key: u.key }; }); }
function aLibSave(tok, d) {
  const a = adm_(tok); d = d || {}; const title = str_(d.title, 80), u = libUrl_(d.url); if (!title) fail('제목을 넣어 주세요.'); if (LIBK.indexOf(d.cat) < 0) fail('분류를 골라 주세요.'); if (d.inst && INSTS.indexOf(d.inst) < 0) fail('악기를 다시 골라 주세요.');
  if (!u) fail('구글 드라이브, 유튜브, 협회 홈페이지 주소만 넣을 수 있어요.');
  const T = tbl_('자료실'), row = { '분류': d.cat, '악기': d.inst || '', '제목': title, '주소': u.url, '수정일': now_(), '수정자': a.name };
  if (d.id) { const r = T.list().find(x => x['자료ID'] === d.id && x['상태'] !== '지움'); if (!r) fail('자료를 찾지 못했어요.'); T.set(r._i, row); } else T.add(Object.assign({ '자료ID': rid_('L'), '상태': '' }, row));
  log_(a.name, d.id ? '자료 고침' : '자료 추가', title); clearMemo_(); return aData(tok);
}
function aLibDel(tok, id) { const a = adm_(tok), T = tbl_('자료실'), r = T.list().find(x => x['자료ID'] === id && x['상태'] !== '지움'); if (!r) fail('자료를 찾지 못했어요.'); T.set(r._i, { '상태': '지움', '수정일': now_(), '수정자': a.name }); log_(a.name, '자료 지움', r['제목']); clearMemo_(); return aData(tok); }

/* ---------- 당일 진행 (큐시트 완료 누르기 · 교사 업무) ----------
 * 회차마다 한 줄: { rev, pub, run:[진행 담당 이름], rows:[큐시트], jobs:[업무] }. 완료(at · by)는 표를 고쳐도 남음. */
const DAY0 = () => ({ rev: 0, pub: false, run: [], rows: [], jobs: [], gather: [], gnote: '' });
function dayRow_(sid) { return tbl_('당일').list().find(r => r['회차ID'] === sid); }
function dayOf_(sid) { const r = dayRow_(sid); return Object.assign(DAY0(), r ? js_(r['내용'], {}) : {}); }
function daySet_(sid, o, who) { const T = tbl_('당일'), r = dayRow_(sid), v = { '내용': JSON.stringify(o), '수정일시': now_(), '수정자': who }; if (r) T.set(r._i, v); else T.add(Object.assign({ '회차ID': sid }, v)); }
const names_ = v => String(v || '').split(/[,\/·\s]+/).map(nm_).filter(Boolean);
/** 이 선생님의 업무인지: 이름이 같고, 같은 이름 선생님이 또 있으면 학원까지 같아야 함 */
function mineJob_(u, acads) { const me = nm_(u.name), dup = mem_('교사').list().filter(t => t['상태'] !== '탈퇴' && nm_(t['이름']) === me).length > 1, ac = acads.map(a => nm_(a.name)); return j => nm_(j.name) === me && (!dup || ac.indexOf(nm_(j.acad)) >= 0); }
function dayView_(u, s) { const o = dayOf_(s.id), can = o.run.map(nm_).indexOf(nm_(u.name)) >= 0; const pk = pkMine_(u, s); if (!o.pub && !can) return { sid: s.id, pub: false, rows: [], jobs: [], can: false, pk }; const mj = mineJob_(u, acads_(u)), me = nm_(u.name);
  return { sid: s.id, pub: o.pub, can, pk, gather: o.gather, gnote: o.gnote, stu: can ? stage_(s.id) : null, rows: o.rows.map(r => Object.assign({}, r, { my: names_(r.lead).indexOf(me) >= 0 })), jobs: o.jobs.filter(mj), all: o.jobs.map(j => Object.assign({ my: mj(j) }, j)) }; }
function day(tok) { const u = who_(tok); return { days: sess_().filter(s => s.on).map(s => dayView_(u, s)), notes: notes_(), nowT: now_() }; }
function dayDone(tok, sid, id, on) {
  const C = cache_(), a = C.get('ra_' + tok), u = a ? JSON.parse(a) : who_(tok), s = sessOf_(sid), o = dayOf_(sid), r = o.rows.find(x => x.id === id);
  if (!a && o.run.map(nm_).indexOf(nm_(u.name)) < 0) fail('진행 담당 선생님만 누를 수 있어요.'); if (!r) fail('순서를 찾지 못했어요. 새로 고쳐 주세요.');
  if (!!r.at !== !!on) { if (on) { r.at = now_(); r.by = u.name; } else { delete r.at; delete r.by; } daySet_(sid, o, u.name); log_(u.name, on ? '순서 완료' : '순서 완료 되돌림', s.city + ' · ' + r.song); clearMemo_(); }
  return a ? aData(tok) : day(tok);
}
function aDaySave(tok, sid, d) {
  const a = adm_(tok), s = sessOf_(sid), o = dayOf_(sid); d = d || {}; if (+d.rev !== o.rev) fail('다른 분이 먼저 고쳤어요. 「새로 고침」을 누른 뒤 다시 고쳐 주세요.');
  if (d.rows) { const old = {}; o.rows.forEach(r => old[r.id] = r); const seen = {};
    o.rows = d.rows.slice(0, 200).map((r, i) => { const x = { id: '', part: str_(r.part, 20), t: hm_(r.t, i), song: str_(r.song, 120), gt: hm_(r.gt, i), place: str_(r.place, 40), lead: str_(r.lead, 60), n: str_(r.n, 20), memo: str_(r.memo, 600), st: hm_(r.st, i), et: hm_(r.et, i), cum: str_(r.cum, 20), key: str_(r.key, 80), cat: str_(r.cat, 20), in: ox_(r.in), out: ox_(r.out), rep: ox_(r.rep), hn: str_(r.hn, 20), tp: str_(r.tp, 30) }; if (!x.song) { if (x.t || x.et || x.place || x.lead || x.memo) fail((i + 1) + '번째 줄에 순서 이름을 넣어 주세요.'); return null; } const k = old[r.id]; x.id = k && !seen[r.id] ? r.id : rid_('Q') + i; seen[x.id] = 1; if (k && x.id === r.id && k.at) { x.at = k.at; x.by = k.by; } return x; }).filter(Boolean); }
  if (d.jobs) o.jobs = d.jobs.slice(0, 500).map(j => ({ acad: str_(j.acad, 40), name: str_(j.name, 20), team: str_(j.team, 40), job: str_(j.job, 200), job2: str_(j.job2, 200) })).filter(j => j.name);
  if (d.gather) o.gather = d.gather.slice(0, 80).map((g, i) => ({ inst: str_(g.inst, 10), song: str_(g.song, 80), rt: hm_(g.rt, i), rp: str_(g.rp, 40), mt: hm_(g.mt, i), place: str_(g.place, 200), back: str_(g.back, 60) })).filter(g => g.song);
  if (d.gnote != null) o.gnote = str_(d.gnote, 1500);
  if (d.run) { const T = mem_('교사').list().filter(t => t['상태'] !== '탈퇴').map(t => nm_(t['이름'])); o.run = names_(d.run).filter((n, i, L) => L.indexOf(n) === i).slice(0, 30); o.run.forEach(n => { if (T.indexOf(n) < 0) fail(n + ' 선생님이 회원 명단에 없어요.'); }); }
  if (d.pub != null) o.pub = !!d.pub; o.rev++; daySet_(sid, o, a.name); log_(a.name, '당일 진행 고침', s.city + ' · ' + Object.keys(d).join(' ')); clearMemo_(); return aData(tok);
}
/** 「9:5」 「오후 2:00」 아닌 「14:00」 꼴로. 날짜 붙은 값은 받지 않음 */
const ox_ = v => /^[Oo0○⭕◯ㅇ]/u.test(String(v || '').trim()) ? 'O' : /^[Xx×✕✖❌]/u.test(String(v || '').trim()) ? 'X' : '';
function hm_(v, i) { v = String(v == null ? '' : v).trim(); if (!v) return ''; const m = /^(\d{1,2})[:.](\d{2})(:\d{2})?$/.exec(v); if (!m || +m[1] > 23 || +m[2] > 59) fail((i + 1) + '번째 줄 시각을 14:00처럼 넣어 주세요. (' + v.slice(0, 20) + ')'); return ('0' + m[1]).slice(-2) + ':' + m[2]; }
function aDayReset(tok, sid) { const a = adm_(tok), s = sessOf_(sid), o = dayOf_(sid); o.rows.forEach(r => { delete r.at; delete r.by; }); daySet_(sid, o, a.name); log_(a.name, '완료 모두 지움', s.city); clearMemo_(); return aData(tok); }

/* ---------- 연주회 준비: 피켓 · 대기실 · 무대 자리 ----------
 * 회차마다 한 줄: { rev, pub, pk: { '악기|곡': { n, map:{ 학원ID: 'A' }, info:{ A:{ room, lead } } } }, seat: { 열쇠: { rows, cells:[참가자ID] } } }.
 * 명단은 저장하지 않고 신청에서 읽음 → 신청이 바뀌면 같이 바뀜. */
const PKL = 'ABCDEFGHIJ', SEATC = 20;
function opsRow_(sid) { return tbl_('운영').list().find(r => r['회차ID'] === sid); }
function opsOf_(sid) { const r = opsRow_(sid); return Object.assign({ rev: 0, pub: false, pk: {}, seat: {} }, r ? js_(r['내용'], {}) : {}); }
const songKey_ = p => p.song ? p.inst + '|' + p.song : '';
function pkOf_(o, p, aid) { const g = o.pk[songKey_(p)], k = g && g.map[aid]; return k ? Object.assign({ k }, g.info[k] || {}) : null; }
/** 선생님 화면: 내 학원 학생이 어느 피켓 · 대기실인지 (관리자가 보이기를 켠 뒤) */
function pkMine_(u, s) { const o = opsOf_(s.id); if (!o.pub) return []; const ids = acads_(u).map(a => a.id), L = []; apps_(s.id).forEach(x => { if (ids.indexOf(x.aid) >= 0) x.ppl.forEach(p => { const k = live_(p) && p.kind === '학생' && pkOf_(o, p, x.aid); if (k) L.push({ name: p.name, song: p.song, k: k.k, room: k.room || '', lead: k.lead || '' }); }); }); return L; }
/** 진행 담당 선생님 화면: 학생 도착 · 인계 명단 */
function stage_(sid) { const o = opsOf_(sid), C = ck_(sid), L = []; apps_(sid).forEach(x => x.ppl.forEach(p => { if (!live_(p) || p.kind !== '학생') return; const k = pkOf_(o, p, x.aid); L.push({ id: p.id, name: p.name, acad: x.acad, song: p.song || p.help || '', k: k ? k.k : '', in: !!(C['도착'] || {})[p.id], out: !!(C['인계'] || {})[p.id] }); })); return L; }
function aOpsSave(tok, sid, d) {
  const a = adm_(tok), s = sessOf_(sid), o = opsOf_(sid); d = d || {}; if (+d.rev !== o.rev) fail('다른 분이 먼저 고쳤어요. 「새로 고침」을 누른 뒤 다시 고쳐 주세요.');
  const key = str_(d.key, 80), P = {}; apps_(sid).forEach(x => x.ppl.forEach(p => { if (live_(p) && p.kind === '학생') P[p.id] = x.aid; }));
  if (d.pk) { if (!key) fail('곡을 골라 주세요.'); const n = nOk_(d.pk.n, '피켓 수', PKL.length); if (!n) fail('피켓 수를 넣어 주세요.'); const g = { n, map: {}, info: {} }, aids = {}; Object.keys(P).forEach(k => aids[P[k]] = 1);
    Object.keys(d.pk.map || {}).forEach(k => { const v = d.pk.map[k], i = PKL.indexOf(v); if (aids[k] && v && v.length === 1 && i >= 0 && i < n) g.map[k] = v; }); PKL.slice(0, n).split('').forEach(k => { const v = (d.pk.info || {})[k] || {}; g.info[k] = { room: str_(v.room, 40), lead: str_(v.lead, 40) }; }); o.pk[key] = g; }
  if (d.seat) { if (!key) fail('곡을 골라 주세요.'); const rows = nOk_(d.seat.rows, '줄 수', 20); if (!rows) fail('줄 수를 넣어 주세요.'); const seen = {}; o.seat[key] = { rows, cells: (d.seat.cells || []).slice(0, rows * SEATC).map(v => { if (!P[v] || seen[v]) return ''; seen[v] = 1; return v; }) }; }
  if (d.pub != null) o.pub = !!d.pub; o.rev++;
  const T = tbl_('운영'), r = opsRow_(sid), v = { '내용': JSON.stringify(o), '수정일시': now_(), '수정자': a.name }; if (r) T.set(r._i, v); else T.add(Object.assign({ '회차ID': sid }, v));
  log_(a.name, d.seat ? '무대 자리 고침' : d.pk ? '피켓 고침' : '피켓 보이기', s.city + ' · ' + key); clearMemo_(); return aData(tok);
}
/* 확인 표시: 학생마다 도착 · 인계, 학원마다 졸업장 · 뱃지 · 티켓 전달. 한 칸에 한 줄 (여러 명이 같이 눌러도 섞이지 않게) */
const CK1 = ['도착', '인계'], CK2 = ['졸업장', '뱃지', '티켓'];
function ck_(sid) { const o = {}; tbl_('확인').list().forEach(r => { if (r['회차ID'] === sid && r['시각']) (o[r['종류']] = o[r['종류']] || {})[r['대상']] = { at: r['시각'], by: r['누가'] }; }); return o; }
function ckSet(tok, sid, kind, key, on) {
  const v = cache_().get('ra_' + tok), u = v ? JSON.parse(v) : who_(tok), s = sessOf_(sid); if (!v && (CK1.indexOf(kind) < 0 || dayOf_(sid).run.map(nm_).indexOf(nm_(u.name)) < 0)) fail('진행 담당 선생님만 누를 수 있어요.');
  let name = ''; if (CK1.indexOf(kind) >= 0) apps_(sid).forEach(x => x.ppl.forEach(p => { if (p.id === key && live_(p)) name = p.name; })); else if (CK2.indexOf(kind) >= 0) { const x = apps_(sid).concat(tks_(sid)).find(q => q.aid === key); name = x ? x.acad : ''; } if (!name) fail('명단에 없어요. 새로 고쳐 주세요.');
  const T = tbl_('확인'), r = T.list().find(q => q['회차ID'] === sid && q['종류'] === kind && q['대상'] === key), row = { '이름': name, '시각': on ? now_() : '', '누가': u.name };
  if (r) { if (!!r['시각'] !== !!on) T.set(r._i, row); } else if (on) T.add(Object.assign({ '회차ID': sid, '종류': kind, '대상': key }, row));
  if (!on) log_(u.name, kind + ' 확인 지움', s.city + ' · ' + name); clearMemo_(); return v ? aData(tok) : day(tok);
}

/* ---------- 공지 · 안내 ---------- */
const NTK = ['모두', '학생 · 학부모', '선생님'], GUIDES = { stage: '무대 위 동선', back: '백스테이지 동선', hall: '홀 전체 동선', stu: '학생 복장', dress: '교사 복장', room: '분장실 · 팀별 미팅 장소' };
function notes_() { return tbl_('공지').list().filter(r => r['공지ID'] && r['상태'] !== '지움').map(r => ({ id: r['공지ID'], sid: r['회차ID'], to: r['대상'], title: r['제목'], text: r['내용'], img: GUIDES[r['그림']] ? r['그림'] : '', at: r['수정일'], ring: r['알림'] || '', top: r['중요'] === '예', pop: r['팝업'] === '예', files: js_(r['파일'], []), by: r['수정자'] })).reverse().sort((a, b) => b.top - a.top); }
/** 화면이 몇 초마다 물어보는 것: 공지만 (가볍게). 새 「알림」이 있으면 화면이 바로 띄움 */
function pulse(tok) { who_(tok); return { notes: notes_(), nowT: now_() }; }
function aNoteSave(tok, d) {
  const a = adm_(tok); d = d || {}; const title = str_(d.title, 80), text = str_(d.text, 3000); if (!title) fail('제목을 넣어 주세요.'); const F = (Array.isArray(d.files) ? d.files : []).filter(f => f && /^[\w-]{10,}$/.test(f.id)).slice(0, 20).map(f => ({ id: f.id, name: str_(f.name, 120) })); if (!text && !d.img && !F.length) fail('내용을 넣거나 그림 · 파일을 골라 주세요.'); if (NTK.indexOf(d.to) < 0) fail('볼 사람을 골라 주세요.'); if (d.sid) sessOf_(d.sid); if (d.img && !GUIDES[d.img]) fail('그림을 다시 골라 주세요.');
  const T = tbl_('공지'), row = { '회차ID': d.sid || '', '대상': d.to, '제목': title, '내용': text, '그림': d.img || '', '중요': d.top ? '예' : '', '팝업': d.pop ? '예' : '', '파일': JSON.stringify(F), '수정일': now_(), '수정자': a.name }; if (d.ring) row['알림'] = now_();
  if (d.id) { const r = T.list().find(x => x['공지ID'] === d.id && x['상태'] !== '지움'); if (!r) fail('공지를 찾지 못했어요.'); T.set(r._i, row); } else T.add(Object.assign({ '공지ID': rid_('N'), '상태': '' }, row));
  log_(a.name, (d.id ? '공지 고침' : '공지 추가') + (d.ring ? ' · 알림' : ''), title); clearMemo_(); return aData(tok);
}
function aNoteDel(tok, id) { const a = adm_(tok), T = tbl_('공지'), r = T.list().find(x => x['공지ID'] === id && x['상태'] !== '지움'); if (!r) fail('공지를 찾지 못했어요.'); T.set(r._i, { '상태': '지움', '수정일': now_(), '수정자': a.name }); log_(a.name, '공지 지움', r['제목']); clearMemo_(); return aData(tok); }

/* ---------- 교사 불참 · 지각 신고: 사유는 본인과 관리자만 봄 ---------- */
function lateSave(tok, sid, d) {
  const u = who_(tok), s = sessOf_(sid); d = d || {}; if (!s.on) fail('지금은 신고할 수 없어요.'); if (s.date && today_() > s.date) fail('이미 끝난 행사예요.'); if (['지각', '불참'].indexOf(d.kind) < 0) fail('지각과 불참 가운데 골라 주세요.'); const why = str_(d.why, 200); if (!why) fail('사유를 적어 주세요.'); const eta = d.kind === '지각' ? tOk_(d.eta, '도착 예정') : ''; if (d.kind === '지각' && !eta) fail('도착 예정 시각을 넣어 주세요.');
  const T = tbl_('교사출결'), r = T.list().find(x => x['회차ID'] === sid && x['교사ID'] === u.tid), row = { '회차ID': sid, '교사ID': u.tid, '이름': u.name, '학원명': acads_(u).map(a => a.name).join(', '), '구분': d.kind, '사유': why, '도착예정': eta, '상태': '', '신고일': now_() }; if (r) T.set(r._i, row); else T.add(row);
  log_(u.name, '교사 ' + d.kind + ' 신고', s.city); clearMemo_(); return home(tok);
}
function lateDel(tok, sid) { const u = who_(tok), T = tbl_('교사출결'), r = T.list().find(x => x['회차ID'] === sid && x['교사ID'] === u.tid && x['상태'] !== '지움'); if (r) { T.set(r._i, { '상태': '지움' }); log_(u.name, '교사 출결 신고 거둠', sid); } clearMemo_(); return home(tok); }

/* ---------- 학부모 신청 (캠프와 같은 방식) ----------
 * 회원가입 없이 이름 · 휴대전화 · 비밀번호 4자리로 학원에 참가를 알림 → 선생님이 「담기」로 참가 신청에 옮겨 마무리. 돈은 학부모 → 학원 통장 → 협회 (학원 통장 · 입금 신고 · 취소 요청은 「돈」 칸의 JSON · 12-25). 협회로 내는 돈(「입금」 표)과는 따로.
 * 관리자가 학원마다 켬: 설정 「학부모 신청 학원」 = 전체 또는 학원ID 목록. 휴대전화는 그 학원 선생님만 다 보이고 관리자는 뒤 4자리만. */
function parOk_(aid) { const v = set_('학부모 신청 학원'); return String(aid)[0] !== NOACAD && (v === '전체' || v.split(',').map(x => x.trim()).indexOf(aid) >= 0); }
function parRows_() { return tbl_('학부모').list().filter(r => r['접수ID']).map(r => ({ _i: r._i, id: r['접수ID'], sid: r['회차ID'], aid: r['학원ID'], acad: r['학원명'], name: r['보호자'], phone: String(r['휴대전화']).replace(/\D/g, ''), d: Object.assign({ kids: [], memo: '' }, js_(r['내용'], {})), st: r['상태'], pin: r['비번'], at: r['마지막'], by: r['담은분'], m: Object.assign({ reps: [], cx: null }, js_(r['돈'], {})) })); }
function parMine_(acads) { return parRows_().filter(r => r.st !== '지움' && acads.some(a => a.id === r.aid)).map(r => ({ id: r.id, sid: r.sid, aid: r.aid, name: r.name, phone: r.phone, st: r.st, at: r.at, by: r.by, kids: r.d.kids, memo: r.d.memo, reps: r.m.reps, cx: r.m.cx, fee: parFee_(r) })).reverse(); }
/** 학부모 신청은 참가 신청이 열리기 전에도 받아 둠 (캠프와 같음). 마감일이나 공연 날이 지나면 닫힘. 금액은 신청 시작일을 정한 뒤부터 보임 */
const parOpen_ = s => s.on && (test_() || within_('', s.close) && (!s.date || today_() < s.date));   /* 테스트(STG)는 기간을 보지 않음 (12-25 사용자) */
/** 이 신청의 금액: 담기 전 = 예상(참가비), 담은 뒤 = 참가 신청에 들어간 그 아이들의 확정 금액(연회비 포함) */
function parFee_(r) {
  if (r.m.no) { const x = apps_(r.sid).find(q => q.no === r.m.no), L = x ? x.ppl.filter(p => (r.m.pids || []).indexOf(p.id) >= 0) : []; return { sure: true, tot: L.reduce((n, p) => n + pTot_(p), 0), live: L.filter(p => p.st !== '취소').length, ppl: L.map(p => ({ name: p.name, inst: p.inst, type: p.type, books: p.books, song: p.song || p.help || '', st: p.st, amt: pTot_(p), dues: p.st === '취소' || p.st === '대기' ? 0 : num_(p.dues) })) }; }
  const s = sess_().find(x => x.id === r.sid); if (!s || !s.open || r.d.kids.some(k => !k.type)) return { sure: false, tot: null, live: 0, ppl: [] };
  return { sure: false, tot: r.d.kids.reduce((n, k) => n + play_(s, k), 0), live: 0, ppl: [] };
}
const parPaid_ = (r, st) => r.m.reps.filter(x => st ? x.st === st : x.st !== '반려').reduce((n, x) => n + num_(x.amt), 0);
const parBankOf_ = aid => { const b = tbl_('학원통장').list().find(x => x['학원ID'] === aid); return b && b['계좌번호'] ? { bank: b['은행'], acct: b['계좌번호'], holder: b['예금주'] } : null; };
const parBanks_ = acads => { const o = {}; acads.forEach(a => { const b = parOk_(a.id) && parBankOf_(a.id); if (b) o[a.id] = b; }); return o; };
const parSess_ = a => sess_().filter(s => s.on && inCity_(a['졸업연주지역'], s.city));
const PAR_AGREE = { title: '개인정보 수집 · 이용 동의 (필수)', body: '수집 항목\n- 신청하는 분: 이름, 휴대전화\n- 참가자: 이름, 출생연도, 악기, 참가 구분, 졸업할 권\n- 입금 · 환불: 입금자명, 입금일, 금액, 환불 받을 계좌(은행 · 계좌번호 · 예금주)\n\n이용 목적\n졸업연주 신청 확인, 안내와 연락, 참가비 입금 확인과 환불. 다니는 학원과 (사)한국스즈키음악협회가 함께 봐요.\n\n보유 기간\n졸업연주가 끝나고 1년 동안 보관한 뒤 지워요. 회계 기록은 관련 법령이 정한 기간만큼 보관해요.\n\n동의하지 않을 수 있지만, 동의하지 않으면 이 화면으로 신청할 수 없어요. 학원 선생님께 직접 말씀해 주세요.' };
function pHello() {
  const A = mem_('학원').list().filter(a => a['상태'] !== '탈퇴' && a['학원명'] && parOk_(a['학원ID']));
  return { test: test_(), now: today_(), agree: PAR_AGREE, notes: notes_().filter(n => n.to !== NTK[2]), acads: A.map(a => ({ id: a['학원ID'], name: a['학원명'], sess: parSess_(a).map(s => s.id) })).sort((x, y) => x.name.localeCompare(y.name, 'ko')),
    sess: sess_().filter(s => s.on).map(s => ({ id: s.id, name: s.name, city: s.city, date: s.date, time: s.time, venue: s.venue, close: s.close, open: s.open, ban: set_('맨 위 띠 ' + s.id), isOpen: parOpen_(s), fee: !!s.open, refund: s.refund, full: (q => q.left != null && (q.left < 1 || q.waits > 0))(room_(s)), first: s.first, extra: s.extra, types: s.types, insts: s.insts, gather: (o => o.pub ? o.gather : [])(dayOf_(s.id)) })), meta: Object.assign({ insts: INSTS, books: BOOKS, types: TYPES }, songs_()) };
}
/** 이름 · 전화 · 비밀번호 확인 (15분에 5번 틀리면 막음 · 이미 있는지는 비밀번호가 맞을 때만 알려 줌) */
function parWho_(d) {
  d = d || {}; const name = str_(d.name, 20).replace(/\s+/g, ' '), phone = String(d.phone || '').replace(/\D/g, ''), pin = String(d.pin || ''), aid = String(d.aid || ''), sid = String(d.sid || '');
  if (name.length < 2) fail('보호자 이름을 넣어 주세요.'); if (!/^01\d{8,9}$/.test(phone)) fail('휴대전화 번호를 확인해 주세요.'); if (!/^\d{4}$/.test(pin)) fail('비밀번호는 숫자 4자리예요.'); if (!parOk_(aid)) fail('다니는 학원을 목록에서 골라 주세요.');
  const a = mem_('학원').list().find(x => x['학원ID'] === aid && x['상태'] !== '탈퇴'), s = sessOf_(sid); if (!a || !parSess_(a).some(x => x.id === sid)) fail('이 학원은 다른 회차로 신청해요.');
  const C = cache_(), k = 'rp_' + phone, n = +(C.get(k) || 0); if (n >= 5) fail('여러 번 틀렸어요. 15분 뒤 다시 해 주세요.');
  const r = parRows_().find(x => x.phone === phone && x.aid === aid && x.sid === sid && x.st !== '지움');
  if (r && (nm_(r.name) !== nm_(name) || hash_(pin, r.id) !== r.pin)) { C.put(k, String(n + 1), 900); return { bad: true }; }
  return { name, phone, pin, a, s, r };
}
const PBAD = { ok: false, msg: '이름이나 비밀번호가 처음 넣은 것과 달라요. 잊으셨으면 학원 선생님께 말씀해 주세요.' };
const parOut_ = r => r ? { id: r.id, st: r.st, at: r.at, kids: r.d.kids, memo: r.d.memo, reps: r.m.reps.map(x => ({ id: x.id, nm: x.nm, d: x.d, amt: x.amt, st: x.st, why: x.why || '' })), cx: r.m.cx, ed: r.m.ed || null, fee: parFee_(r), bank: parBankOf_(r.aid) } : null;
function pOpen(d) { const w = parWho_(d); if (w.bad) return PBAD; if (w.r) return { req: parOut_(w.r) };
  const g = parRows_().filter(x => x.st === '지움' && x.m.del && x.phone === w.phone && x.aid === w.a['학원ID'] && x.sid === w.s.id && nm_(x.name) === nm_(w.name) && hash_(w.pin, x.id) === x.pin).pop(); return { req: null, del: g ? { at: g.m.del.at, why: g.m.del.why, kids: g.d.kids, memo: g.d.memo } : null }; }
/** 학부모는 아이 이름만 보냄 (12-25 사용자). 같은 이름에 선생님이 이미 넣어 둔 값은 그대로 이어 감 */
function parNames_(L, old) {
  const seen = {}, kids = (Array.isArray(L) ? L : []).slice(0, 6).map(k => { const name = str_(k && k.name, 20).replace(/\s+/g, ' ').trim(), n = nm_(name); if (n.length < 2) fail('아이 이름을 넣어 주세요.'); if (seen[n]) fail(name + ': 같은 이름이 두 번 있어요.'); seen[n] = 1; return Object.assign({ birth: '', inst: '', type: '', books: [], song: '' }, (old || []).find(x => nm_(x.name) === n), { name }); });
  if (!kids.length) fail('아이를 한 명 이상 넣어 주세요.'); return kids;
}
/** 아이들 값 검사 (선생님이 고칠 때). 이름 말고는 비워 둘 수 있음 */
function parKids_(s, L) {
  const y = +today_().slice(0, 4), kids = (Array.isArray(L) ? L : []).slice(0, 6).map(k => { k = k || {}; const o = { name: str_(k.name, 20), birth: String(k.birth || '').trim(), inst: k.inst, type: k.type, books: [], song: str_(k.song, 40) }, bad = m => fail((o.name || '아이') + ': ' + m);
    if (o.name.length < 2) bad('이름을 넣어 주세요.'); if (o.birth && (!/^\d{4}$/.test(o.birth) || +o.birth < 1950 || +o.birth > y)) bad('출생연도 4자리를 넣어 주세요.'); o.inst = o.inst || ''; if (o.inst) { if (INSTS.indexOf(o.inst) < 0) bad('악기를 골라 주세요.'); instOk_(s, o.inst, o.name); }
    o.type = o.type || ''; if (!o.type) return o; if (o.type !== '졸업' && !(TYPES.indexOf(o.type) > 0 && s.types[o.type] && s.types[o.type].on)) bad('참가 구분을 골라 주세요.'); if (o.type === '졸업') { o.books = BOOKS.filter(b => (k.books || []).indexOf(b) >= 0); if (!o.books.length) bad('졸업할 권을 골라 주세요.'); } return o; });
  if (!kids.length) fail('아이를 한 명 이상 넣어 주세요.'); return kids;
}
function pSave(d) {
  const w = parWho_(d); if (w.bad) return PBAD; if (!parOpen_(w.s)) fail('지금은 신청 기간이 아니에요.'); if (!d.agree) fail('동의에 체크해 주세요.'); if (w.r && w.r.st === '담음') fail('선생님이 이미 담아서 고칠 수 없어요. 학원 선생님께 말씀해 주세요.'); if (w.r && w.r.m.cx && w.r.m.cx.st === '요청') fail('취소 요청을 먼저 거둬 주세요.');
  const kids = parNames_(d.kids, w.r && w.r.d.kids);
  const T = tbl_('학부모'), body = JSON.stringify({ kids, memo: w.r ? w.r.d.memo : '' });
  /* 취소한 뒤 다시 보내면 새로 참가: 앞의 입금 · 담은 기록은 old 로 옮김 */
  if (w.r) { const again = w.r.st === '취소', m = w.r.m; T.set(w.r._i, Object.assign({ '내용': body, '마지막': now_(), '상태': '보냄' }, again ? { '담은때': '', '담은분': '', '돈': JSON.stringify({ reps: [], cx: null, ag: now_(), old: (m.old || []).concat([{ reps: m.reps, cx: m.cx, no: m.no || '' }]).slice(-5) }) } : {})); }
  else { const id = rid_('P'); T.add({ '접수ID': id, '회차ID': w.s.id, '학원ID': w.a['학원ID'], '학원명': w.a['학원명'], '보호자': w.name, '휴대전화': w.phone.replace(/(\d{3})(\d{3,4})(\d{4})/, '$1-$2-$3'), '내용': body, '상태': '보냄', '비번': hash_(w.pin, id), '처음': now_(), '마지막': now_(), '돈': JSON.stringify({ reps: [], cx: null, ag: now_() }) }); }
  log_('학부모(' + w.phone.slice(-4) + ')', w.r ? '학부모 신청 고침' : '학부모 신청', w.a['학원명'] + ' · 아이 ' + kids.length); clearMemo_(); return pOpen(d);
}
function pDrop(d) { const w = parWho_(d); if (w.bad) return PBAD; if (!w.r) fail('보낸 신청이 없어요.'); if (w.r.st === '담음') fail('선생님이 이미 담았어요. 학원 선생님께 말씀해 주세요.'); if (parPaid_(w.r)) fail('입금 신고가 있어요. 취소 · 환불 요청을 보내 주세요.'); tbl_('학부모').set(w.r._i, { '상태': '지움', '마지막': now_() }); log_('학부모(' + w.phone.slice(-4) + ')', '학부모 신청 거둠', w.a['학원명']); return { req: null }; }
const parSet_ = (r, m, o) => tbl_('학부모').set(r._i, Object.assign({ '돈': JSON.stringify(m) }, o || {}));
/** 입금 신고 값 검사 (학부모 신고 · 선생님이 받은 돈 넣기 같이 씀) */
function parRep_(p) { p = p || {}; const nm = str_(p.nm, 20), d = String(p.d || ''), amt = num_(p.amt); if (!nm) fail('입금자명을 넣어 주세요.'); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail('입금일을 골라 주세요.'); if (d > today_()) fail('입금일이 오늘보다 뒤예요.'); if (!(amt > 0) || amt > 50000000) fail('금액을 확인해 주세요.'); return { id: rid_('Y'), nm, d, amt, at: now_() }; }
function parMy_(d) { const w = parWho_(d); if (!w.bad && !w.r) fail('보낸 신청이 없어요.'); return w; }
/** 학부모: 학원 통장으로 낸 돈 신고 · 신고 지우기(학원이 확인하기 전) */
function pPay(d, p) {
  const w = parMy_(d); if (w.bad) return PBAD; const r = w.r, m = r.m; if (r.st === '취소') fail('취소한 신청이에요.'); const x = Object.assign(parRep_(p), { st: '신고' });
  if (m.reps.some(q => q.st === '신고' && q.d === x.d && q.nm === x.nm && q.amt === x.amt)) fail('같은 입금 신고가 이미 있어요.'); if (m.reps.length >= 20) fail('입금 신고가 너무 많아요. 학원 선생님께 말씀해 주세요.');
  m.reps.push(x); parSet_(r, m); log_('학부모(' + w.phone.slice(-4) + ')', '학부모 입금 신고', r.acad + ' · ' + x.amt); clearMemo_(); return pOpen(d);
}
function pPayDel(d, id) { const w = parMy_(d); if (w.bad) return PBAD; const m = w.r.m, x = m.reps.find(q => q.id === id); if (!x) fail('입금 신고를 찾지 못했어요.'); if (x.st === '확인') fail('학원이 확인한 신고는 지울 수 없어요. 학원 선생님께 말씀해 주세요.'); m.reps = m.reps.filter(q => q !== x); parSet_(w.r, m); log_('학부모(' + w.phone.slice(-4) + ')', '학부모 입금 신고 지움', w.r.acad + ' · ' + x.amt); clearMemo_(); return pOpen(d); }
/** 학부모: 취소. 담기 전이고 낸 돈이 없으면 바로 취소, 아니면 학원에 요청 */
function pCancel(d, c) {
  const w = parMy_(d); if (w.bad) return PBAD; c = c || {}; const r = w.r, m = r.m, why = str_(c.why, 200), paid = parPaid_(r) > 0; if (r.st === '취소') fail('이미 취소한 신청이에요.'); if (m.cx && m.cx.st === '요청') fail('이미 취소를 요청했어요.'); if (!why) fail('취소 사유를 넣어 주세요.');
  const bank = str_(c.bank, 20), acct = String(c.acct || '').replace(/[^\d-]/g, ''), holder = str_(c.holder, 20), n = acct.replace(/-/g, '').length; if (paid && (!bank || n < 6 || n > 20 || !holder)) fail('환불 받을 은행 · 계좌번호 · 예금주를 확인해 주세요.');
  const now = r.st === '보냄' && !paid; m.cx = { st: now ? '취소' : '요청', why, at: now_(), bank: paid ? bank : '', acct: paid ? acct : '', holder: paid ? holder : '' };
  parSet_(r, m, now ? { '상태': '취소', '마지막': now_() } : {}); log_('학부모(' + w.phone.slice(-4) + ')', now ? '학부모 신청 취소' : '학부모 취소 요청', r.acad); clearMemo_(); return pOpen(d);
}
function pCancelBack(d) { const w = parMy_(d); if (w.bad) return PBAD; const m = w.r.m; if (!m.cx || m.cx.st !== '요청') fail('거둘 취소 요청이 없어요.'); m.cx = null; parSet_(w.r, m); log_('학부모(' + w.phone.slice(-4) + ')', '학부모 취소 요청 거둠', w.r.acad); clearMemo_(); return pOpen(d); }
/** 선생님: 그 학원 신청 한 건 */
function parOne_(tok, id) { const u = who_(tok), r = parRows_().find(x => x.id === id && x.st !== '지움'); if (!r) fail('신청을 찾지 못했어요.'); if (acadOf_(u, r.aid).more) fail('소속 학원의 학부모 신청만 볼 수 있어요.'); return { u, r, m: r.m }; }
function parPay(tok, id, rid, ok, why) {
  const { u, r, m } = parOne_(tok, id), x = m.reps.find(q => q.id === rid); if (!x || x.st !== '신고') fail('확인할 입금 신고가 아니에요.'); why = str_(why, 100); if (!ok && !why) fail('반려하는 까닭을 넣어 주세요.');
  x.st = ok ? '확인' : '반려'; x.why = ok ? '' : why; x.by = u.name; x.byAt = now_(); parSet_(r, m); log_(u.name, ok ? '학부모 입금 확인' : '학부모 입금 반려', r.acad + ' · ' + r.name + ' · ' + x.amt); clearMemo_(); return home(tok);
}
/** 선생님: 학부모가 신고하지 않고 학원에 직접 낸 돈 → 바로 확인 */
function parPayAdd(tok, id, p) { const { u, r, m } = parOne_(tok, id); if (r.st === '취소') fail('취소한 신청이에요.'); if (m.reps.length >= 20) fail('입금 신고가 너무 많아요.'); const x = Object.assign(parRep_(Object.assign({ nm: r.name }, p)), { st: '확인', by: u.name, byAt: now_(), head: 1 }); m.reps.push(x); parSet_(r, m); log_(u.name, '학부모 받은 돈 넣기', r.acad + ' · ' + r.name + ' · ' + x.amt); clearMemo_(); return home(tok); }
/** 선생님: 취소 요청 처리(돌려준 금액 · 메모) 또는 반려. 참가 신청에 담은 아이는 「내 신청」에서 따로 취소 */
function parCx(tok, id, ok, amt, note) {
  const { u, r, m } = parOne_(tok, id), c = m.cx; if (!c || c.st !== '요청') fail('처리할 취소 요청이 없어요.'); amt = ok ? num_(amt) : 0; if (amt < 0 || amt > parPaid_(r)) fail('환불 금액이 받은 금액보다 많아요.');
  c.st = ok ? '처리' : '반려'; c.amt = amt; c.note = str_(note, 200); c.by = u.name; c.byAt = now_(); parSet_(r, m, ok ? { '상태': '취소', '마지막': now_() } : {}); log_(u.name, ok ? '학부모 취소 처리' : '학부모 취소 반려', r.acad + ' · ' + r.name + ' · 환불 ' + amt); clearMemo_(); return home(tok);
}
/** 원장: 학부모 입금 받을 학원 통장 */
function parBank(tok, aid, b) {
  const u = who_(tok), a = acadOf_(u, aid); if (!a.head) fail('학원 통장은 원장님만 고칠 수 있어요.'); if (!parOk_(aid)) fail('학부모 신청을 받는 학원이 아니에요.'); b = b || {}; const bank = str_(b.bank, 20), acct = String(b.acct || '').replace(/[^\d-]/g, ''), holder = str_(b.holder, 20), n = acct.replace(/-/g, '').length;
  if (!bank || n < 6 || n > 20 || !holder) fail('은행 · 계좌번호 · 예금주를 확인해 주세요.'); const T = tbl_('학원통장'), r = T.list().find(x => x['학원ID'] === aid), o = { '학원ID': aid, '학원명': a.name, '은행': bank, '계좌번호': acct, '예금주': holder, '수정일시': now_(), '수정자': u.name };
  if (r) T.set(r._i, o); else T.add(o); log_(u.name, '학원 통장 저장', a.name); clearMemo_(); return home(tok);
}
/** 선생님: 잘못 온 신청 지우기 */
function parEdit(tok, id, d) {
  const { u, r, m } = parOne_(tok, id); d = d || {}; if (r.st !== '보냄') fail('담기 전 신청만 고칠 수 있어요.'); if (m.cx && m.cx.st === '요청') fail('취소 요청을 먼저 처리해 주세요.'); const kids = parKids_(sessOf_(r.sid), d.kids);
  m.ed = { at: now_(), by: u.name, memo: str_(d.note, 200) }; parSet_(r, m, { '내용': JSON.stringify(Object.assign({}, r.d, { kids })), '마지막': now_() }); log_(u.name, '학부모 신청 고침(학원)', r.acad + ' · ' + r.name); clearMemo_(); return home(tok);
}
function parDrop(tok, id, why) { const u = who_(tok), r = parRows_().find(x => x.id === id && x.st !== '지움'); if (!r) fail('신청을 찾지 못했어요.'); acadOf_(u, r.aid); if (r.st === '담음') fail('이미 담은 신청이에요.'); if (r.st !== '취소' && parPaid_(r)) fail('입금 신고가 있는 신청이에요. 입금을 반려하거나 취소로 처리해 주세요.'); r.m.del = { at: now_(), why: str_(why, 200) }; parSet_(r, r.m, { '상태': '지움', '담은분': u.name, '담은때': now_() }); log_(u.name, '학부모 신청 지움', r.acad + ' · ' + r.name); clearMemo_(); return home(tok); }
/** 참가 신청이 저장될 때 함께 담음 표시 */
function parTaken_(u, a, s, ids, no, ppl, K) {
  if (!Array.isArray(ids) || !ids.length) return; const T = tbl_('학부모');
  parRows_().forEach(r => { if (ids.indexOf(r.id) < 0 || r.aid !== a.id || r.sid !== s.id || r.st !== '보냄') return;
    /* 선생님이 담을 때 고른 학생(K)으로 이 신청의 아이를 찾아 둠. 없으면 이름(+ 출생연도)으로 (동명이인 구분글자는 이름 뒤에 붙음) */
    const pk = K && Array.isArray(K[r.id]) ? K[r.id] : null, pids = ppl.filter(p => p.kind === '학생' && (pk ? pk.indexOf(p.id) >= 0 : r.d.kids.some(k => (!k.birth || String(p.birth).slice(0, 4) === k.birth) && (nm_(p.name) === nm_(k.name) || p.name.indexOf(k.name + ' ') === 0)))).map(p => p.id); if (!pids.length) return;
    r.m.no = no; r.m.pids = pids; parSet_(r, r.m, { '상태': '담음', '담은때': now_(), '담은분': u.name }); });
}
function aParSet(tok, v) {
  const a = adm_(tok), ok = {}; mem_('학원').list().forEach(x => { if (x['상태'] !== '탈퇴') ok[x['학원ID']] = 1; }); const val = v === '전체' ? v : (Array.isArray(v) ? v : []).filter(x => ok[x]).join(','), T = tbl_('설정'), r = T.list().find(x => x['항목'] === '학부모 신청 학원');
  if (r) T.set(r._i, { '값': val }); else T.add({ '항목': '학부모 신청 학원', '값': val, '설명': '전체 또는 학원ID를 쉼표로' }); log_(a.name, '학부모 신청 학원', val.slice(0, 200)); T_RESET_(); return aData(tok);
}

/* ---------- 받은 연회비 → 회원관리 「행사보고」 (캠프와 같은 길: 회원관리 표를 직접 고치지 않고 줄만 보냄) ----------
 * 학원 참가비가 모두 확인되면 연회비가 붙은 학생을 보냄. 보낸 뒤 입금 확인을 되돌려 받은 돈이 보낸 연회비보다 적어지면 「취소」로 다시 보냄. */
function sent_(sid) { const o = {}; tbl_('회원보고').list().forEach(r => { if (r['회차ID'] === sid) o[r['참가자ID']] = { aid: r['학원ID'], name: r['이름'], amt: num_(r['금액']), st: r['상태'], at: r['보낸때'], _i: r._i }; }); return o; }
function duesSend_(sid) {
  const s = sessOf_(sid), apps = apps_(sid), S = sent_(sid), A = {}, out = []; apps.forEach(x => A[x.aid] = 1);
  Object.keys(A).forEach(aid => {
    const b = bill_(sid, aid, { apps }), got = b.ok - b.refunded, pays = tbl_('입금').list().filter(r => r['회차ID'] === sid && r['학원ID'] === aid && r['상태'] === '확인').map(r => r['입금일']).sort(), W = {};
    apps.filter(x => x.aid === aid).forEach(x => x.ppl.forEach(p => { const id = p.link || p.id; if (/^S\d/.test(id) && num_(p.dues) > 0 && p.st !== '대기' && (p.st !== '취소' || num_(p.keep) >= num_(p.dues))) W[id] = { no: x.no, name: p.name, amt: num_(p.dues) }; }));
    const on = Object.keys(S).filter(k => S[k].aid === aid && S[k].st === '보냄'), low = got < on.reduce((n, k) => n + S[k].amt, 0);
    on.forEach(k => { if (low || !W[k]) out.push({ id: k, aid, name: S[k].name, amt: S[k].amt, no: (W[k] || {}).no || '', off: true }); });
    if (got > 0 && got >= b.play) Object.keys(W).forEach(k => { if (!(S[k] && S[k].st === '보냄')) out.push(Object.assign({ id: k, aid, date: pays[pays.length - 1] || today_() }, W[k])); });
  });
  if (!out.length) return 0; const I = mem_('행사보고'), T = tbl_('회원보고'), at = now_(), ev = (s.name || s.city + ' 졸업연주') + ' (' + sid + ')';
  out.forEach((x, i) => { const v = { 행사: ev, 금액: x.amt, 입금일: x.date || '', 접수번호: x.no, 참가자ID: x.id }; if (x.off) v.취소 = true;
    I.add({ '보고ID': rid_('R') + ('00' + i).slice(-3), '보낸때': at, '보낸곳': '졸업연주 ' + sid, '종류': '회비', '대상': '학생', 'ID': x.id, '이름': x.name, '값': JSON.stringify(v) });
    const row = { '학원ID': x.aid, '이름': x.name, '금액': x.amt, '상태': x.off ? '취소' : '보냄', '보낸때': at }; if (S[x.id]) T.set(S[x.id]._i, row); else T.add(Object.assign({ '참가자ID': x.id, '회차ID': sid }, row)); });
  log_('시스템', '연회비 회원관리로 보냄', s.city + ' · ' + out.length + '건'); return out.length;
}
/** 입금 확인은 회원관리로 보내지 못해도 저장함. 못 보낸 것은 입금 화면에 남아 다시 보낼 수 있음 */
function duesTry_(sid) { clearMemo_(); try { duesSend_(sid); } catch (e) { if (!(e instanceof UserError)) throw e; log_('시스템', '연회비 못 보냄', e.message); } }
function aDuesSend(tok, sid) { adm_(tok); const n = duesSend_(sid); clearMemo_(); return Object.assign({ n }, aData(tok)); }

/* ---------- 관리자 ---------- */
function aHello() { return { test: test_(), auto: test_() && set_('관리자 자동 로그인') === '예' }; }
function aLogin(id, pw, auto) {
  if (auto) { if (!(test_() && set_('관리자 자동 로그인') === '예')) fail('자동 로그인이 꺼져 있어요.'); }
  else { const C = cache_(), n = +(C.get('ra_fail') || 0), want = set_('관리자 비밀번호'); if (n >= 10) fail('여러 번 틀려서 15분 동안 잠겼어요.'); if (want.length < 8) fail('관리자 비밀번호가 아직 없어요.');
    if (String(id).trim() !== (set_('관리자 아이디') || 'admin') || String(pw) !== want) { C.put('ra_fail', String(n + 1), 900); return { ok: false, msg: '아이디나 비밀번호가 맞지 않아요.' }; } C.remove('ra_fail'); }
  const tok = Utilities.getUuid(); cache_().put('ra_' + tok, JSON.stringify({ name: '관리자' }), 21600); log_('관리자', '로그인', auto ? '자동(시험)' : ''); return Object.assign({ tok }, aData(tok));
}
function adm_(tok) { const v = tok && cache_().get('ra_' + tok); if (!v) fail('LOGIN 로그인 시간이 지났어요. 다시 로그인해 주세요.'); return JSON.parse(v); }
function aData(tok) {
  adm_(tok); const S = sess_(), TR = tros_(), AU = auds_(), pays = tbl_('입금').list(), cx = tbl_('취소').list();
  return { bk: BANKS.reduce((o, [k, n]) => { o[k] = bank_(n); return o; }, {}), par: set_('학부모 신청 학원'), stk: js_(set_('뱃지 재고'), {}), aca: mem_('학원').list().filter(a => a['상태'] !== '탈퇴' && a['학원명']).map(a => ({ id: a['학원ID'], name: a['학원명'], head: a['원장명'] || '', city: a['졸업연주지역'] || '' })), pars: parRows_().filter(r => r.st !== '지움').map(r => ({ id: r.id, sid: r.sid, aid: r.aid, acad: r.acad, name: r.name, p4: r.phone.slice(-4), st: r.st, at: r.at, by: r.by, kids: r.d.kids, reps: r.m.reps.map(x => ({ amt: x.amt, st: x.st })), cx: r.m.cx ? r.m.cx.st : '', fee: (f => ({ sure: f.sure, tot: f.tot }))(parFee_(r)) })), solo: solos_(), test: test_(), today: today_(), lib: lib_(), libk: LIBK, qs: qAll_(), qw: QW, qc: QC, notes: notes_(), ntk: NTK, guides: GUIDES, meta: Object.assign({ insts: INSTS, books: BOOKS, chairs: CHAIRS, ens: ENS }, songs_()),
    sess: S.map(s => { const apps = apps_(s.id), tks = tks_(s.id), B = {}; apps.concat(tks.filter(t => t.st === '신청'), buys_(s.id)).forEach(x => { if (!B[x.aid]) B[x.aid] = Object.assign({ aid: x.aid, acad: x.acad }, bill_(s.id, x.aid, { apps, tks })); });
      return Object.assign(sessPub_(s), room_(s, apps), { show: showOf_(s.id), pr: prOf_(s.id), wq: seat_(s, apps).W, items: items_(s), nt: ntOf_(s.id), lk: lnkRows_(s, apps, TR, AU), apps: apps.map(x => ({ no: x.no, aid: x.aid, acad: x.acad, by: x.by, at: x.at, cls: x.cls || {}, ppl: x.ppl.map(p => Object.assign({}, p, { bdg: badges_(p) })) })), day: dayOf_(s.id), ops: opsOf_(s.id), ck: ck_(s.id), late: tbl_('교사출결').list().filter(r => r['회차ID'] === s.id && r['상태'] !== '지움').map(r => ({ tid: r['교사ID'], name: r['이름'], acad: r['학원명'], kind: r['구분'], why: r['사유'], eta: r['도착예정'], at: r['신고일'] })), sent: sent_(s.id), certs: certs_(s.id), tro: TR.filter(x => x.sid === s.id), aud: AU.filter(x => x.sid === s.id), buys: buys_(s.id).map(b => ({ aid: b.aid, acad: b.acad, by: b.by, q: b.q, set: b.set, memo: b.memo, amt: buyBill_(s, b) })), tks: tkCalc_(s).map(t => ({ id: t.id, aid: t.aid, acad: t.acad, by: t.by, at: t.at, want: t.want, n: t.n, mail: t.mail, ord: t.ord, way: t.way, calc: t.calc, adj: t.adj, give: s.tk.fixed ? t.saved : t.give })), bills: Object.keys(B).map(k => B[k]),
        pays: pays.filter(r => r['회차ID'] === s.id && r['상태'] !== '지움').map(r => ({ id: r['입금번호'], acad: r['학원명'], date: r['입금일'], name: r['입금자명'], amt: num_(r['금액']), st: r['상태'], by: r['신고자'] })),
        cx: cx.filter(r => r['회차ID'] === s.id).map(r => ({ id: r['취소번호'], no: r['신청번호'], pid: r['참가자ID'], name: r['이름'], acad: r['학원명'], by: r['요청자'], why: r['사유'], doc: r['진단서'] === '예', fid: r['진단서파일'], back: num_(r['환불예정액']), rule: r['규정'], base: num_(r['신청액']), paid: num_(r['입금액']), bank: [r['은행'], r['계좌번호'], r['예금주']].filter(Boolean).join(' '), st: r['상태'], at: r['요청일시'], okAt: r['접수일'], done: r['보낸날'] || String(r['처리일시']).slice(0, 10), memo: r['처리메모'] })) }); }) };
}
const dOk_ = (v, n) => { v = String(v || '').trim(); if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail(n + ' 날짜를 확인해 주세요.'); return v; };
const tOk_ = (v, n) => { v = String(v || '').trim(); if (v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) fail(n + ' 시각을 확인해 주세요.'); return v; };
const nOk_ = (v, n, max) => { v = String(v == null ? '' : v).replace(/,/g, '').trim(); if (v === '') return 0; if (!/^\d+$/.test(v) || +v > (max || 10000000)) fail(n + ' 숫자를 확인해 주세요.'); return +v; };
function aSaveSess(tok, id, d) {
  const a = adm_(tok), s = sessOf_(id); d = d || {}; const k = d.tk || {}, o = { city: str_(d.city, 10), name: str_(d.name, 40), venue: str_(d.venue, 40), date: dOk_(d.date, '행사'), time: d.time == null ? s.time : tOk_(d.time, '시작'), payEnd: d.payEnd == null ? s.payEnd : dOk_(d.payEnd, '입금 마감'), ask: d.ask == null ? s.ask : str_(d.ask, 200), open: dOk_(d.open, '신청 시작'), close: dOk_(d.close, '신청 마감'), edit: dOk_(d.edit, '고치기 마감'), on: !!d.on, cert: !!d.cert, certDue: dOk_(d.certDue, '수료증 기한'), max: nOk_(d.max, '정원', 100000), duesAt: d.duesAt === 'event' ? 'event' : 'apply', dues: nOk_(d.dues, '연회비'), first: nOk_(d.first, '졸업 1권'), extra: nOk_(d.extra, '한 권 더'), types: {}, gm: s.gm, insts: Array.isArray(d.insts) ? INSTS.filter(i => d.insts.indexOf(i) >= 0) : s.insts, rcv: s.rcv, bdg: { price: nOk_((d.bdg || {}).price, '뱃지 가격'), set: nOk_((d.bdg || {}).set, '교사용 세트 가격') }, refund: [] };
  if (!o.city) fail('지역을 넣어 주세요.'); if (!o.insts.length) fail('참가 악기를 하나 이상 골라 주세요.'); if (o.open && o.close && o.open > o.close) fail('신청 마감이 시작보다 앞이에요.');
  TYPES.slice(1).forEach(t => { const x = (d.types || {})[t] || {}; o.types[t] = { on: !!x.on, fee: nOk_(x.fee, t) }; });
  o.tk = { on: !!k.on, open: dOk_(k.open, '티켓 시작'), openT: tOk_(k.openT, '티켓 시작'), close: dOk_(k.close, '티켓 마감'), closeT: tOk_(k.closeT, '티켓 마감'), price: nOk_(k.price, '티켓 가격'), seats: nOk_(k.seats, '전체 좌석'), first: nOk_(k.first, '선착순 장수'), cap: nOk_(k.cap, '1명당 최대 장수'), base: nOk_(k.base, '1명당 배분 장수'), step: nOk_(k.step, '추가 배분'), mailMin: nOk_(k.mailMin, '우편 기준') || 10, mailFee: nOk_(k.mailFee, '등기비'), fixed: s.tk.fixed };
  if (o.tk.open && o.tk.close && o.tk.open + (o.tk.openT || '00:00') >= o.tk.close + (o.tk.closeT || '24:00')) fail('티켓 마감이 시작보다 앞이에요.');
  o.refund = (d.refund || []).filter(r => r && r.until).slice(0, 10).map(r => ({ until: dOk_(r.until, '환불'), rate: Math.min(100, nOk_(r.rate, '환불 %')) })).sort((x, y) => x.until.localeCompare(y.until));
  tbl_('회차').set(s._i, { '내용': JSON.stringify(o), '수정일': now_(), '수정자': a.name }); log_(a.name, '회차 설정', o.city + ' · 선착순 ' + s.tk.first + ' → ' + o.tk.first); clearMemo_(); return aData(tok);
}
/** 대기자 올리기: 정원에 빈자리가 있을 때 (force = 정원을 넘겨서라도) */
function aPromote(tok, sid, no, pid, force) {
  const a = adm_(tok), s = sessOf_(sid), q = seat_(s); if (q.left != null && q.left < 1 && !force) fail('빈자리가 없어요.'); const x = apps_(sid).find(y => y.no === no), p = x && x.ppl.find(y => y.id === pid && y.st === '대기'); if (!p) fail('대기자를 찾지 못했어요. 새로 고쳐 주세요.');
  p.st = '정상'; p.upAt = now_(); delete p.wt; saveApp_(x); log_(a.name, '대기자 확정', no + ' · ' + p.name); clearMemo_(); return aData(tok);
}
/** 졸업연주 만들기: 만든 것만 화면에 나옴. from = 설정을 가져올 지난 졸업연주 · show = 공연 순서 · 무대 · 안내도 가져오기 (사람 자리는 빼고) */
function aNewSess(tok, d) {
  const a = adm_(tok); d = d || {}; const city = str_(d.city, 10), date = dOk_(d.date, '공연'); if (!city) fail('지역을 넣어 주세요.'); if (!date && !str_(d.name, 40)) fail('공연 날짜를 넣어 주세요. 아직 모르면 이름(예: 27대구졸업)을 넣어 주세요.');
  const S = sess_(), name = str_(d.name, 40) || date.slice(0, 4) + ' ' + city + ' 졸업연주'; if (S.some(s => s.city === city && s.date === date)) fail('같은 지역 · 날짜의 졸업연주가 이미 있어요.');
  const from = d.from ? sessOf_(d.from) : null, o = Object.assign({}, SESS0, { bdg: { price: 0, set: 0 } }); if (from) ['insts', 'cert', 'duesAt', 'dues', 'first', 'extra', 'types', 'bdg', 'tk'].forEach(k => o[k] = from[k]);
  Object.assign(o, { city, name, date, venue: str_(d.venue, 40), open: dOk_(d.open, '신청 시작'), close: dOk_(d.close, '신청 마감'), edit: '', on: !!d.on, refund: [] }); if (o.open && o.close && o.open > o.close) fail('신청 마감이 시작보다 앞이에요.');
  o.tk = Object.assign({}, o.tk, { open: '', close: '', fixed: false }); const id = rid_('R'); tbl_('회차').add({ '회차ID': id, '내용': JSON.stringify(o), '수정일': now_(), '수정자': a.name });
  if (from && d.show) { const w = showOf_(from.id); if (w) { delete w.rev; w.pub = false; (w.sc || []).forEach(c => c.seats = {}); (w.stg || []).forEach(c => c.who = {}); tbl_('공연').add({ '회차ID': id, '내용': JSON.stringify(w), '번호': '1', '수정일시': now_(), '수정자': a.name }); } }
  log_(a.name, '졸업연주 만듦', name); clearMemo_(); return Object.assign({ id }, aData(tok));
}
/** 졸업연주 지우기: 신청이 하나라도 있으면 못 지움. 시트 줄은 남기고 「지움」 표시만 */
/* ---------- 공문 (12-25): 만들기 · 발행은 회원관리에서만. 여기서는 불러와서 보기만 함 ---------- */
const GMC = ['공문ID', '구분', '행사', '제목', '문서번호', '시행일', '수신', '참조', '상태'];
function aGmList(tok) { adm_(tok); return { list: mem_('공문').list().filter(r => r['공문ID']).map(r => GMC.reduce((o, k) => { o[k] = r[k] || ''; return o; }, {})).reverse() }; }
function aGmGet(tok, id) {
  adm_(tok); const r = mem_('공문').list().find(x => id && x['공문ID'] === id); if (!r) fail('회원관리에서 이 공문을 찾지 못했어요.'); const d = GMC.reduce((o, k) => { o[k] = r[k] || ''; return o; }, {}); d['내용'] = js_(r['내용'], {});
  const t = r['내용'] || '', imgs = /"U\w+"|IMG:U/.test(t) ? mem_('공문그림').list().filter(x => x['그림ID'] && t.indexOf(x['그림ID']) >= 0).map(x => ({ id: x['그림ID'], n: x['이름'], k: x['종류'], d: x['데이터'] })) : []; return { doc: d, imgs };
}
function aGmSet(tok, sid, id) {
  const a = adm_(tok), s = sessOf_(sid), T = tbl_('회차'), o = js_(T.list().find(r => r['회차ID'] === sid)['내용'], {}); let t = '';
  if (id) { const r = mem_('공문').list().find(x => x['공문ID'] === id); if (!r) fail('회원관리에서 이 공문을 찾지 못했어요.'); o.gm = { id, t: r['제목'] }; t = r['제목']; } else o.gm = null;
  T.set(s._i, { '내용': JSON.stringify(o), '수정일': now_(), '수정자': a.name }); log_(a.name, id ? '공문 불러옴' : '공문 뺌', (s.name || s.city) + (t ? ' · ' + t : '')); clearMemo_(); return aData(tok);
}
/* ---------- 인쇄 (12-25): 붙여 넣은 명단(앱으로 참가 신청을 받지 않는 회차용) · 팜플릿 글 ---------- */
const prRow_ = sid => tbl_('인쇄').list().find(r => r['회차ID'] === sid);
function prOf_(sid) { const r = prRow_(sid), o = r ? js_(r['내용'], {}) : {}; return { rev: r ? +r['번호'] || 0 : 0, L: o.L || [], pam: o.pam || {} }; }
function aPrSave(tok, sid, d) {
  const a = adm_(tok), s = sessOf_(sid), o = prOf_(sid); d = d || {}; if (+d.rev !== o.rev) fail('다른 분이 먼저 고쳤어요. 「새로 고침」을 누른 뒤 다시 고쳐 주세요.');
  if (Array.isArray(d.L)) { if (d.L.length > 1500) fail('명단은 1,500줄까지예요.'); o.L = d.L.map((x, i) => { x = x || {}; const r = { a: str_(x.a, 40), n: str_(x.n, 20), i: x.i, b: BOOKS.filter(b => (x.b || []).indexOf(b) >= 0), t: x.t, c: str_(x.c, 40) }, bad = m => fail((i + 1) + '번째 줄' + (r.n ? '(' + r.n + ')' : '') + ': ' + m); if (!r.a) bad('학원을 넣어 주세요.'); if (!r.n) bad('이름을 넣어 주세요.'); if (INSTS.indexOf(r.i) < 0) bad('악기를 확인해 주세요.'); if (TYPES.indexOf(r.t) < 0) bad('졸업 권을 확인해 주세요.'); if (r.t === '졸업' && !r.b.length) bad('졸업 권을 넣어 주세요.'); return r; }); }
  if (d.pam) { const p = d.pam; o.pam = { t: str_(p.t, 60), s: str_(p.s, 80), g: str_(p.g, 3000), n: str_(p.n, 3000), off: ['c', 'g', 'p', 'l', 'n'].filter(k => (p.off || []).indexOf(k) >= 0) }; }
  const T = tbl_('인쇄'), r = prRow_(sid), v = { '내용': JSON.stringify({ L: o.L, pam: o.pam }), '번호': String(o.rev + 1), '수정일시': now_(), '수정자': a.name }; if (r) T.set(r._i, v); else T.add(Object.assign({ '회차ID': sid }, v));
  log_(a.name, d.L ? '인쇄 명단 저장' : '팜플릿 저장', (s.name || s.city) + (d.L ? ' · ' + o.L.length + '명' : '')); clearMemo_(); return aData(tok);
}
function aDelSess(tok, id) {
  const a = adm_(tok), s = sessOf_(id), n = apps_(id).length + tks_(id).filter(t => t.st === '신청').length + buys_(id).length + tros_(id).length + auds_(id).length; if (n) fail('신청이 있어서 지울 수 없어요.');
  const T = tbl_('회차'), o = js_(T.list().find(r => r['회차ID'] === id)['내용'], {}); o.del = true; o.on = false; T.set(s._i, { '내용': JSON.stringify(o), '수정일': now_(), '수정자': a.name }); log_(a.name, '졸업연주 지움', s.name || s.city); clearMemo_(); return aData(tok);
}

/* ---------- 공연 순서 · 무대 배치 · 안내 ----------
 * 회차마다 한 줄(JSON): { start, cue:[줄], rstart, reh:[줄], stage:{w,d}, sc:[무대], guide:[{t,b}], pub }
 * 줄: { id, k:'곡'|'진행', t, en, keys:['song|악기|곡' · 'star|…' · 'rhy|…' · 'ens|악기|앙상블'], min, at, gt(모이는 시간), gp(모이는 장소), lead, meet(끝나고 만나는 곳), memo, out:''|'all'|[keys], sc }
 * 사람은 저장하지 않고 신청에서 그때그때 셈 (취소하면 저절로 빠짐). 자리(sc.seats)만 사람 ID 로 저장 */
function showOf_(sid) { const r = tbl_('공연').list().find(x => x['회차ID'] === sid); if (!r) return null; const o = js_(r['내용'], null); if (!o) return null; o.rev = +r['번호'] || 0; return o; }
/** 무대배치 도면 (2026-12-25, 화면 = recital/stage.js). { id, t, inst, kind:'arc'|'line', rows:[줄마다 자리 수], songs:[곡 열쇠], sets:[{t,a,b}], ch:{'줄-번':'초|주|빨'}, off·out:{'줄-번':1}, to:{'줄-번':의자}, who:{'줄-번':{곡 열쇠: 사람ID 또는 '=이름'}}, note } */
function stgOk_(c) {
  const lim = (v, lo, hi, d) => { v = Math.round(+v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }, CHR = ['초', '주', '빨', '일'], map = (o, f) => { const q = {}; Object.keys(o || {}).slice(0, 1000).forEach(k => { if (!/^\d{1,2}-\d{1,2}$/.test(k)) return; const v = f(o[k]); if (v) q[k] = v; }); return q; };
  return { id: str_(c.id, 20).replace(/[^\w-]/g, ''), t: str_(c.t, 40), inst: INSTS.indexOf(c.inst) < 0 ? '첼로' : c.inst, kind: c.kind === 'line' ? 'line' : 'arc', rows: (Array.isArray(c.rows) ? c.rows : []).slice(0, 20).map(n => lim(n, 1, 40, 8)), songs: (Array.isArray(c.songs) ? c.songs : []).slice(0, 30).map(k => str_(k, 90)).filter(Boolean),
    sets: (Array.isArray(c.sets) ? c.sets : []).slice(0, 12).map(x => ({ t: str_(x.t, 30), a: lim(x.a, 1, 20, 1), b: lim(x.b, 1, 20, 1) })), ch: map(c.ch, v => CHR.indexOf(v) < 0 ? '' : v), to: map(c.to, v => CHR.indexOf(v) < 0 ? '' : v), off: map(c.off, v => v ? 1 : 0), out: map(c.out, v => v ? 1 : 0),
    who: map(c.who, v => { const q = {}; Object.keys(v || {}).slice(0, 30).forEach(k => { const x = str_(v[k], 40); if (x) q[str_(k, 90)] = x; }); return Object.keys(q).length ? q : null; }), note: str_(c.note, 600) };
}
function aShowSave(tok, sid, rev, w) {
  const a = adm_(tok); sessOf_(sid); if (!w || typeof w !== 'object' || !Array.isArray(w.cue) || !Array.isArray(w.sc)) fail('저장할 내용이 없어요.');
  const tm = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : '', key = L => (Array.isArray(L) ? L : []).map(x => str_(x, 90)).filter(Boolean).slice(0, 80), id = v => str_(v, 20).replace(/[^\w-]/g, ''), lim = (v, lo, hi, d) => { v = +v; return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  const row = c => ({ id: id(c.id), k: c.k === '진행' ? '진행' : '곡', t: str_(c.t, 80), en: str_(c.en, 120), keys: key(c.keys), min: lim(c.min, 0, 300, 0), at: tm(c.at), gt: tm(c.gt), gp: str_(c.gp, 60), lead: str_(c.lead, 60), meet: str_(c.meet, 60), memo: str_(c.memo, 400), out: c.out === 'all' ? 'all' : Array.isArray(c.out) ? key(c.out) : '', sc: id(c.sc), bow: !!c.bow });
  const sc = c => { const o = { id: id(c.id), t: str_(c.t, 40), kind: ['chair', 'stand', 'arc'].indexOf(c.kind) < 0 ? 'chair' : c.kind, rows: lim(c.rows, 1, 40, 12), cols: lim(c.cols, 1, 40, 13), gap: lim(c.gap, 0.4, 3, 1.2), rg: lim(c.rg, 0.4, 3, 1.2), front: lim(c.front, 0, 10, 1.5), arc: (Array.isArray(c.arc) ? c.arc : []).slice(0, 12).map(q => [lim(q && q[0], 0, 40, 0), lim(q && q[1], 0, 40, 0)]), sets: str_(c.sets, 60), piano: c.piano !== false, seats: {} };
    Object.keys(c.seats || {}).slice(0, 1200).forEach(k => { if (/^\d+-\d+$/.test(k)) o.seats[k] = str_(c.seats[k], 30); }); return o; };
  const o = { start: tm(w.start) || '16:00', rstart: tm(w.rstart) || '14:00', cue: w.cue.slice(0, 200).map(row), reh: (w.reh || []).slice(0, 200).map(row), stage: { w: lim((w.stage || {}).w, 5, 60, 20), d: lim((w.stage || {}).d, 5, 60, 16) }, sc: w.sc.slice(0, 40).map(sc), stg: (Array.isArray(w.stg) ? w.stg : []).slice(0, 40).map(stgOk_), guide: (w.guide || []).slice(0, 40).map(g => ({ t: str_(g.t, 60), b: str_(g.b, 2000) })), pub: !!w.pub };
  const T = tbl_('공연'), r = T.list().find(x => x['회차ID'] === sid), cur = r ? +r['번호'] || 0 : 0; if (cur !== (+rev || 0)) fail('다른 사람이 먼저 고쳤어요. 「새로 고침」을 누르고 다시 고쳐 주세요.');
  const v = { '내용': JSON.stringify(o), '번호': String(cur + 1), '수정일시': now_(), '수정자': a.name }; if (r) T.set(r._i, v); else T.add(Object.assign({ '회차ID': sid }, v)); return { rev: cur + 1 };
}
const isStar_ = p => p.type === '작은별만' || (p.type === '졸업' && (p.books || []).length === 1 && p.books[0] === '작은별');
/** 그 줄에 나오는 사람인가 (화면 admin.html 의 inKey 와 같은 셈) */
function inKey_(p, key) { const q = key.split('|'), g = q[0], v = q.slice(2).join('|'); if (p.kind !== '학생' || !live_(p) || p.inst !== q[1]) return false; if (g === 'ens') return !!(p.ens || {})[v]; if (p.type === '도움연주') return g === 'song' && p.help === v; const kind = p.type === '리듬치기' ? 'rhy' : isStar_(p) ? 'star' : 'song'; return g === kind && p.song === v; }
const mm_ = t => +t.slice(0, 2) * 60 + +t.slice(3, 5), hmS_ = m => ('0' + Math.floor(m / 60) % 24).slice(-2) + ':' + ('0' + Math.round(m) % 60).slice(-2);
/** 신청 화면에 보일 공연 안내: 관리자가 「신청 화면에 보이기」를 켠 회차만. 이름은 내 학원 사람만 */
function showsPub_(S, acads, all) {
  return S.map(s => { const w = showOf_(s.id); if (!w || !w.pub) return null; const P = all.filter(x => x.sid === s.id && acads.some(a => a.id === x.aid)).reduce((L, x) => L.concat(x.ppl), []);
    const seat = {}; (w.sc || []).forEach(c => Object.keys(c.seats || {}).forEach(k => seat[c.id + '|' + c.seats[k]] = k.split('-')));
    const rows = (L, st) => { let t = mm_(st), n = 0; return (L || []).map(c => { if (c.at) t = mm_(c.at); const a = hmS_(t); t += +c.min || 0; return { n: c.k === '곡' ? ++n : '', k: c.k, t: c.t, en: c.en, s: a, e: hmS_(t), gt: c.gt, gp: c.gp, meet: c.meet, mine: P.filter(p => c.keys.some(k => inKey_(p, k))).map(p => { const q = c.sc && seat[c.sc + '|' + p.id]; return p.name + (q ? ' (' + q[0] + '열 ' + q[1] + '번)' : ''); }) }; }); };
    return { sid: s.id, cue: rows(w.cue, w.start), reh: rows(w.reh, w.rstart), guide: w.guide }; }).filter(Boolean);
}
/** 곡 목록 저장. ren = 이름을 바꾼 곡 [{ g, inst, from, to }] → 이미 낸 신청과 공연 순서의 곡 이름도 같이 바꿈 */
function aSaveSongs(tok, d) {
  const a = adm_(tok), G = songs_(); d = d || {}; const L = v => (Array.isArray(v) ? v : []).map(x => str_(x, 40)).filter((x, i, A) => x && A.indexOf(x) === i).slice(0, 80);
  INSTS.forEach(i => ['songs', 'star', 'rhy'].forEach(g => { if (d[g] && d[g][i]) G[g][i] = L(d[g][i]); }));
  if (d.sm) { const o = {}; Object.keys(d.sm).slice(0, 600).forEach(k => { const v = d.sm[k] || {}, q = { co: str_(v.co, 30), bt: str_(v.bt, 80), en: str_(v.en, 120), ec: str_(v.ec, 60), mn: Math.min(60, Math.max(0, +v.mn || 0)) }; if (q.co || q.bt || q.en || q.ec || q.mn) o[str_(k, 80)] = q; }); G.sm = o; }
  const R = (d.ren || []).slice(0, 80).filter(x => x && x.from && x.to && x.from !== x.to && ['song', 'star', 'rhy'].indexOf(x.g) >= 0);
  if (R.length) {
    const to = (g, inst, v) => { const x = R.find(q => q.g === g && q.inst === inst && q.from === v); return x ? x.to : v; };
    apps_().forEach(x => { let ch = 0; x.ppl.forEach(p => { if (p.kind !== '학생') return; const g = p.type === '리듬치기' ? 'rhy' : isStar_(p) ? 'star' : 'song', b = p.song && to(g, p.inst, p.song), h = p.help && to('song', p.inst, p.help); if (b && b !== p.song) { p.song = b; ch = 1; } if (h && h !== p.help) { p.help = h; ch = 1; } }); if (ch) saveApp_(x); });
    /* 피켓 · 자리표 열쇠(악기|곡), 당일 큐시트 · 모이는 시간의 곡, 아직 안 담은 학부모 신청도 같이 */
    const rk = k => { const q = String(k).split('|'), v = q.slice(1).join('|'); if (q[0] === 'E') return k; return q[0] + '|' + ['song', 'star', 'rhy'].reduce((z, g) => z === v ? to(g, q[0], v) : z, v); }, tail = v => String(v).split('_').pop();
    const O = tbl_('운영'); O.list().forEach(r => { const o = js_(r['내용'], null); if (!o) return; ['pk', 'seat'].forEach(n => { const z = {}; Object.keys(o[n] || {}).forEach(k => z[rk(k)] = o[n][k]); o[n] = z; }); o.rev = (+o.rev || 0) + 1; O.set(r._i, { '내용': JSON.stringify(o) }); });
    const Y = tbl_('당일'); Y.list().forEach(r => { const o = js_(r['내용'], null); if (!o) return; const txt = (v, inst) => R.reduce((z, x) => (!inst || inst === x.inst) && tail(x.from).length > 2 ? String(z || '').split(tail(x.from)).join(tail(x.to)) : z, v); (o.rows || []).forEach(c => { if (c.key) { const k = rk(c.key); if (k !== c.key) { c.song = txt(c.song, c.key.split('|')[0]); c.key = k; } } }); (o.gather || []).forEach(g => { g.song = txt(g.song, g.inst); }); o.rev = (+o.rev || 0) + 1; Y.set(r._i, { '내용': JSON.stringify(o) }); });
    const Q = tbl_('학부모'); Q.list().forEach(r => { const o = js_(r['내용'], null); if (!o || !o.kids) return; let ch = 0; o.kids.forEach(k => { const v = k.song && rk(k.inst + '|' + k.song).slice(String(k.inst).length + 1); if (v && v !== k.song) { k.song = v; ch = 1; } }); if (ch) Q.set(r._i, { '내용': JSON.stringify(o) }); });
    const W = tbl_('공연'); W.list().forEach(r => { const w = js_(r['내용'], null); if (!w) return; const f = K => K.map(k => { const q = k.split('|'); return [q[0], q[1], to(q[0], q[1], q.slice(2).join('|'))].join('|'); }); (w.cue || []).concat(w.reh || []).forEach(c => { c.keys = f(c.keys || []); if (Array.isArray(c.out)) c.out = f(c.out); }); (w.stg || []).forEach(c => { c.songs = f(c.songs || []); Object.keys(c.who || {}).forEach(x => { const q = {}; Object.keys(c.who[x]).forEach(k => q[f([k])[0]] = c.who[x][k]); c.who[x] = q; }); }); W.set(r._i, { '내용': JSON.stringify(w), '번호': String((+r['번호'] || 0) + 1) }); });
  }
  const T = tbl_('설정'), r = T.list().find(x => x['항목'] === '곡 목록'), v = JSON.stringify(G); if (r) T.set(r._i, { '값': v }); else T.add({ '항목': '곡 목록', '값': v, '설명': '관리자 화면에서 고침' }); SET_ = null; log_(a.name, '곡 목록 고침', R.map(x => x.from + ' → ' + x.to).join(', ')); clearMemo_(); return aData(tok);
}
function aTicketAdj(tok, id, v) { const a = adm_(tok), T = tbl_('티켓'), r = T.list().find(x => x['티켓번호'] === id && x['상태'] === '신청'); if (!r) fail('티켓 신청을 찾지 못했어요.'); if (sessOf_(r['회차ID']).tk.fixed) fail('배정을 확정했어요. 「확정 풀기」를 먼저 해 주세요.'); T.set(r._i, { '직접배정': v === '' || v == null ? '' : nOk_(v, '배정', 5000) }); log_(a.name, '티켓 직접 배정', r['학원명'] + ' · ' + (v === '' || v == null ? '자동' : v)); clearMemo_(); return aData(tok); }
function tkFlag_(a, s, on) { const T = tbl_('회차'), o = js_(T.list().find(r => r['회차ID'] === s.id)['내용'], {}); o.tk = Object.assign({}, s.tk, { fixed: on }); T.set(s._i, { '내용': JSON.stringify(o), '수정일': now_(), '수정자': a.name }); }
function aTicketFix(tok, sid) {
  const a = adm_(tok), s = sessOf_(sid); if (s.tk.fixed) fail('이미 확정했어요.'); if (tkOpenOf_(s) && (s.tk.close !== today_() || s.tk.closeT)) fail('티켓 신청이 끝난 뒤에 확정할 수 있어요. 마감일을 먼저 바꿔 주세요.'); const L = tkCalc_(s); if (!L.length) fail('티켓 신청이 없어요.'); const sum = L.reduce((n, t) => n + t.give, 0);
  if (s.tk.seats && sum > s.tk.seats) fail('배정한 ' + sum + '장이 전체 좌석 ' + s.tk.seats + '석보다 많아요.'); const T = tbl_('티켓'); L.forEach(t => T.set(t._i, { '배정': t.give })); tkFlag_(a, s, true); log_(a.name, '티켓 배정 확정', s.city + ' · ' + sum + '장'); clearMemo_(); return aData(tok);
}
function aTicketOpen(tok, sid) { const a = adm_(tok), s = sessOf_(sid); if (!s.tk.fixed) fail('확정한 배정이 없어요.'); tkFlag_(a, s, false); log_(a.name, '티켓 확정 풂', s.city); clearMemo_(); return aData(tok); }
function aPay(tok, id, st, why) { const a = adm_(tok), P = tbl_('입금'), r = P.list().find(x => x['입금번호'] === id); if (!r) fail('입금 신고를 찾지 못했어요.'); if (['확인', '신고', '반려'].indexOf(st) < 0) fail('잘못된 요청이에요.'); P.set(r._i, { '상태': st, '까닭': st === '반려' ? str_(why, 200) : '', '처리일시': now_(), '처리자': a.name }); log_(a.name, '입금 ' + st, r['학원명'] + ' · ' + r['금액']); duesTry_(r['회차ID']); clearMemo_(); return aData(tok); }

/* ================= 캠프에서 가져온 구조 (12-25 사용자): 사람별 입금 · 두 단계 환불 · 문의 · 명단 연결 =================
 * 항목 키: 'P|신청번호|참가자ID' 사람 · 'B|학원ID' 뱃지 추가 구매 · 'T|학원ID' 티켓. 「입금」 한 줄(실제 입금 한 건)의 「항목」 = { 키: 금액 } 으로 나눔 */
let UIDN_ = 0;
const uid_ = p => rid_(p) + ('00' + (UIDN_++ % 1000)).slice(-3);
const sumOf_ = o => Object.keys(o).reduce((n, k) => n + num_(o[k]), 0);
const same2_ = (a, b) => { const A = Object.keys(a), B = Object.keys(b); return A.length === B.length && A.every(k => num_(a[k]) === num_(b[k])); };
const pKey_ = (no, pid) => 'P|' + no + '|' + pid;
const adOk_ = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
function acct_(d) { const bank = str_(d.bank, 20), no = String(d.acct || '').replace(/[^\d-]/g, ''), holder = str_(d.holder, 20), n = no.replace(/-/g, '').length; if (!bank || n < 6 || n > 20 || !holder) fail('돌려받을 은행 · 계좌번호 · 예금주를 확인해 주세요.'); return { bank, no, holder }; }

/** 한 졸업연주의 청구 항목마다: 청구 · 확인한 입금 · 신고 · 환불 · 남은 금액 */
function items_(s) {
  const M = {}, L = [], put = o => { M[o.k] = Object.assign({ ok: 0, rep: 0, back: 0, reps: [], date: '', rej: '', memo: '' }, o); L.push(M[o.k]); };
  apps_(s.id).forEach(x => x.ppl.forEach(p => { if (p.kind !== '학생' && !pTot_(p)) return; put({ k: pKey_(x.no, p.id), t: 'P', no: x.no, pid: p.id, aid: x.aid, acad: x.acad, by: x.by, at: x.at, name: p.name, inst: p.inst, kind: p.type, books: p.books || [], play: p.st === '취소' || p.st === '대기' ? 0 : num_(p.play), dues: p.st === '취소' || p.st === '대기' ? 0 : num_(p.dues), adj: p.adj || '', bill: pTot_(p), st: p.st, cxAt: p.cxAt || '' }); }));
  buys_(s.id).forEach(b => put({ k: 'B|' + b.aid, t: 'B', no: '', pid: '', aid: b.aid, acad: b.acad, by: b.by, at: b.at || '', name: '뱃지 추가 구매', inst: '', kind: '뱃지', books: [], play: 0, dues: 0, adj: '', bill: buyBill_(s, b), st: '정상', cxAt: '' }));
  if (s.tk.fixed) tks_(s.id).filter(t => t.st === '신청').forEach(t => { const n = tkBill_(s, t); if (n) put({ k: 'T|' + t.aid, t: 'T', no: '', pid: '', aid: t.aid, acad: t.acad, by: t.by, at: t.at, name: '티켓 ' + t.give + '장', inst: '', kind: '티켓', books: [], play: 0, dues: 0, adj: '', bill: n, st: '정상', cxAt: '' }); });
  const miss = (k, r) => { if (!M[k]) put({ k, t: k[0], no: '', pid: '', aid: r['학원ID'], acad: r['학원명'], by: '', at: '', name: { B: '뱃지 추가 구매', T: '티켓' }[k[0]] || '지운 신청', inst: '', kind: '지운 신청', books: [], play: 0, dues: 0, adj: '', bill: 0, st: '취소', cxAt: '' }); return M[k]; };
  const pays = tbl_('입금').list().filter(r => r['회차ID'] === s.id && r['상태'] !== '지움'), alloc = r => payItems_(r, L);
  pays.filter(r => r['상태'] === '확인').forEach(r => { const o = alloc(r); Object.keys(o).forEach(k => { const i = miss(k, r); i.ok += num_(o[k]); if (r['입금일'] > i.date) i.date = r['입금일']; }); });
  pays.filter(r => r['상태'] === '신고').forEach(r => { const o = alloc(r); Object.keys(o).forEach(k => { const i = miss(k, r); i.rep += num_(o[k]); i.reps.push({ id: r['입금번호'], name: r['입금자명'], date: r['입금일'], amt: num_(o[k]), all: num_(r['금액']) }); }); });
  pays.filter(r => r['상태'] === '반려').forEach(r => { const o = js_(r['항목'], {}); Object.keys(o).forEach(k => { if (M[k]) M[k].rej = r['까닭'] || '반려'; }); });
  tbl_('취소').list().filter(r => r['회차ID'] === s.id && r['상태'] === '환불 완료').forEach(r => { const o = js_(r['항목'], {}); Object.keys(o).forEach(k => { miss(k, r).back += num_(o[k]); }); });
  tbl_('입금메모').list().filter(r => r['회차ID'] === s.id).forEach(r => { if (M[r['키']]) M[r['키']].memo = r['메모']; });
  L.forEach(i => { i.net = i.ok - i.back; i.left = i.bill - i.net - i.rep; if (i.rep || i.net > 0) i.rej = ''; }); return L;
}
/** 입금 한 줄을 항목으로 나눈 것. 「항목」이 없는 예전 줄은 그 학원의 덜 낸 항목부터 채움 */
function payItems_(r, L) {
  const o = js_(r['항목'], null); if (o && Object.keys(o).length) return o; let n = num_(r['금액']); const m = {}, I = L.filter(i => i.aid === r['학원ID']);
  I.forEach(i => { const v = Math.min(n, Math.max(0, i.bill - i.ok - i.rep)); if (v > 0) { m[i.k] = v; n -= v; } }); if (n > 0) { const k = Object.keys(m)[0] || (I[0] || {}).k || 'B|' + r['학원ID']; m[k] = num_(m[k]) + n; } return m;
}
/** 여러 항목이 묶인 입금 줄에서 한 항목만 따로 떼어 냄 → 그 항목만 든 줄 */
function payTake_(P, r, k, L) {
  const o = Object.assign({}, payItems_(r, L)), n = num_(o[k]); if (Object.keys(o).length === 1) { P.set(r._i, { '항목': JSON.stringify(o) }); return { _i: r._i, n, r }; }
  delete o[k]; P.set(r._i, { '항목': JSON.stringify(o), '금액': sumOf_(o) }); const c = Object.assign({}, r, { '입금번호': uid_('M'), '항목': JSON.stringify({ [k]: n }), '금액': n }); delete c._i; P.add(c); return { _i: P.v.length - 1, n, r: c };
}
const payHas_ = (P, sid, st, k, L) => P.list().filter(r => r['회차ID'] === sid && r['상태'] === st && payItems_(r, L)[k] != null);
/** 입금 확인. it = { k, date, amt, set } — 신고가 있으면 그 신고를 확인으로, 없으면 새 입금 줄. set 이면 이 사람의 확인 금액을 amt 로 고침 */
function aPayOk(tok, sid, list) {
  const a = adm_(tok), s = sessOf_(sid), L = items_(s), P = tbl_('입금'); list = (Array.isArray(list) ? list : []).slice(0, 500); if (!list.length) fail('확인할 사람을 골라 주세요.');
  list.forEach(it => { const i = L.find(x => x.k === it.k); if (!i) fail('신청이 바뀌었어요. 새로 고침해 주세요.'); if (!adOk_(it.date)) fail(i.name + ': 입금일을 골라 주세요.'); if (it.date > today_()) fail(i.name + ': 입금일이 오늘보다 뒤예요.'); if (!(num_(it.amt) > 0) || num_(it.amt) > 100000000) fail(i.name + ': 입금액을 확인해 주세요.'); });
  list.forEach(it => { const i = L.find(x => x.k === it.k), amt = num_(it.amt), done = { '상태': '확인', '입금일': it.date, '금액': amt, '항목': JSON.stringify({ [it.k]: amt }), '까닭': '', '처리일시': now_(), '처리자': a.name };
    const olds = it.set ? payHas_(P, sid, '확인', it.k, L).map(r => payTake_(P, r, it.k, L)) : payHas_(P, sid, '신고', it.k, L).map(r => payTake_(P, r, it.k, L));
    if (olds.length) { P.set(olds[0]._i, done); olds.slice(1).forEach(o => P.set(o._i, { '상태': '지움', '처리일시': now_(), '처리자': a.name })); }
    else P.add(Object.assign({ '입금번호': uid_('M'), '회차ID': sid, '학원ID': i.aid, '학원명': i.acad, '입금자명': i.t === 'P' ? i.name : i.acad, '신고자': a.name, '신고일시': now_(), '넣은곳': '관리자' }, done));
    log_(a.name, it.set ? '입금 확인 고침' : '입금 확인', i.acad + ' · ' + i.name + ' · ' + it.date + ' · ' + amt); });
  duesTry_(sid); clearMemo_(); return aData(tok);
}
/** 확인 취소: 신고한 것은 다시 「확인 전」, 관리자가 넣은 것은 지움 */
function aPayUn(tok, sid, k) { const a = adm_(tok), s = sessOf_(sid), L = items_(s), P = tbl_('입금'), R = payHas_(P, sid, '확인', k, L); if (!R.length) fail('확인한 입금이 없어요.'); if ((L.find(x => x.k === k) || {}).back) fail('환불까지 끝난 사람은 입금 확인을 취소할 수 없어요.'); R.forEach(r => { const o = payTake_(P, r, k, L); P.set(o._i, { '상태': r['넣은곳'] === '관리자' ? '지움' : '신고', '처리일시': now_(), '처리자': a.name }); }); log_(a.name, '입금 확인 취소', k); duesTry_(sid); clearMemo_(); return aData(tok); }
function aPayRej(tok, sid, keys, why) { const a = adm_(tok), s = sessOf_(sid), L = items_(s), P = tbl_('입금'); why = str_(why, 200); if (!why) fail('반려 사유를 적어 주세요.'); let n = 0; (Array.isArray(keys) ? keys : []).forEach(k => payHas_(P, sid, '신고', k, L).forEach(r => { const o = payTake_(P, r, k, L); P.set(o._i, { '상태': '반려', '까닭': why, '처리일시': now_(), '처리자': a.name }); n++; })); if (!n) fail('입금 신고한 사람을 골라 주세요.'); log_(a.name, '입금 반려', n + '건 · ' + why); clearMemo_(); return aData(tok); }
function aPayMemo(tok, sid, k, memo) { const a = adm_(tok); sessOf_(sid); const T = tbl_('입금메모'), r = T.list().find(x => x['회차ID'] === sid && x['키'] === k), o = { '회차ID': sid, '키': str_(k, 120), '메모': str_(memo, 500), '수정일시': now_(), '수정자': a.name }; if (r) T.set(r._i, o); else T.add(o); clearMemo_(); return aData(tok); }
/** 청구 조정: 참가비 · 연회비를 직접 정함 (까닭 필수, 비우면 원래 셈으로) */
/** 관리자: 신청 한 사람 고치기 (기간과 상관없이) — 이름 · 악기 · 구분 · 권 · 곡 · 파트. 참가비는 다시 계산 (조정한 금액 · 연회비는 그대로) */
function aEditPpl(tok, sid, no, pid, d) {
  const a = adm_(tok), s = sessOf_(sid), x = apps_(sid).find(q => q.no === no), k = x ? x.ppl.findIndex(p => p.id === pid && p.kind === '학생' && (p.st === '정상' || p.st === '대기')) : -1; if (k < 0) fail('고칠 수 없는 신청이에요.'); d = d || {};
  const old = x.ppl[k], name = str_(d.name, 30), tid = old.tid || '-'; if (!name) fail('이름을 넣어 주세요.');
  const n = person_(s, null, Object.assign({}, d, { tid }), { id: old.id, name, birth: old.birth, inst: '', tid, paid: true }, [{ id: tid, name: old.tch || '' }], old); if (n.inst !== old.inst) instOk_(s, n.inst, n.name);
  const p = Object.assign({}, old, n, { st: old.st, tid: old.tid || '', dues: num_(old.dues) }), tn = str_(d.tch, 40);
  if (d.tch != null && tn !== String(old.tch || '')) { const t = teachersOf_({ id: x.aid, name: x.acad, direct: String(x.aid).indexOf(NOACAD) === 0 }).find(q => q.name === tn); p.tch = tn; p.tid = t ? t.id : ''; }   /* 교사명을 바꾸면 그 학원 선생님을 이름으로 찾아 이음 */
  if (old.adj) p.play = num_(old.play); if (p.type !== '졸업') delete p.tro;
  x.ppl[k] = p; saveApp_(x); log_(a.name, '신청 고침', no + ' · ' + old.name + (old.name !== p.name ? ' → ' + p.name : '') + ' · ' + [old, p].map(q => [q.inst, q.type, (q.books || []).join('·'), q.song || q.help].join(' ')).join(' → ') + ' · ' + num_(old.play) + ' → ' + p.play); clearMemo_(); return aData(tok);
}
function aAdj(tok, sid, no, pid, play, dues, why) {
  const a = adm_(tok), s = sessOf_(sid), x = apps_(sid).find(q => q.no === no), p = x && x.ppl.find(q => q.id === pid && q.st === '정상' && q.kind === '학생'); if (!p) fail('조정할 수 없는 신청이에요.'); why = str_(why, 100); const o = [p.play, p.dues];
  if (why) { p.play = nOk_(play, '참가비'); p.dues = nOk_(dues, '연회비'); p.adj = why; } else { delete p.adj; p.play = play_(s, p); p.dues = nOk_(dues, '연회비'); } saveApp_(x); log_(a.name, '청구 조정', no + ' · ' + p.name + ' · ' + o.join('+') + ' → ' + p.play + '+' + p.dues + ' ' + why); duesTry_(sid); clearMemo_(); return aData(tok);
}

/* ---------- 취소 · 환불: ① 환불 접수(환불액 확정) → ② 환불 완료(보낸 날) ---------- */
function paidOf_(s, x, p) { const i = items_(s).find(q => q.k === pKey_(x.no, p.id)); return i ? i.net + i.rep : 0; }
function cxCalc_(s, x, p) {
  const tot = pTot_(p), t = today_(), R = s.refund.slice().sort((a, b) => String(a.until).localeCompare(String(b.until))), g = R.find(q => t <= q.until), r = rate_(s), paid = paidOf_(s, x, p), hold = tot - Math.round(num_(p.play) * r / 100);
  return { tot, paid, back: Math.max(0, paid - hold), rule: !R.length ? '환불 규정 없음 · 100%' : g ? +g.until.slice(5, 7) + '월 ' + +g.until.slice(8, 10) + '일까지 · ' + r + '%' : '기간 지남 · 환불 없음' };
}
function cxAdd_(s, x, p, c, why, B, who, doc, fid) { tbl_('취소').add({ '취소번호': uid_('C'), '회차ID': s.id, '신청번호': x.no, '참가자ID': p.id, '이름': p.name, '학원명': x.acad, '학원ID': x.aid, '사유': why, '진단서': doc, '진단서파일': fid, '환불예정액': c.back, '남는금액': c.paid - c.back, '은행': B.bank, '계좌번호': B.no, '예금주': B.holder, '상태': '요청', '요청자': who, '요청일시': now_(), '항목': JSON.stringify({ [pKey_(x.no, p.id)]: c.back }), '규정': c.rule, '신청액': c.tot, '입금액': c.paid }); }
/** 선생님: 더 낸 금액 돌려받기 요청 (참가는 그대로) */
const OVW = '차액 환불', cxOn_ = r => r['상태'] === '요청' || r['상태'] === '환불 예정';
function overReq(tok, sid, aid, d) {
  const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid), C = tbl_('취소'), busy = {}; C.list().filter(r => r['회차ID'] === sid && r['학원ID'] === aid && cxOn_(r)).forEach(r => Object.keys(js_(r['항목'], {})).forEach(k => busy[k] = 1));
  const I = items_(s).filter(i => i.aid === aid && !busy[i.k] && i.st !== '취소요청' && i.net > i.bill), M = {}; I.forEach(i => M[i.k] = i.net - i.bill); const amt = sumOf_(M); if (!amt) fail('돌려받을 금액이 없어요.'); const B = acct_(d || {});
  C.add({ '취소번호': uid_('C'), '회차ID': sid, '이름': I.map(i => i.name).join(', ').slice(0, 200), '학원명': a.name, '학원ID': aid, '사유': OVW, '환불예정액': amt, '남는금액': 0, '은행': B.bank, '계좌번호': B.no, '예금주': B.holder, '상태': '요청', '요청자': u.name, '요청일시': now_(), '항목': JSON.stringify(M), '규정': '차액 환불 (참가 그대로)', '신청액': I.reduce((n, i) => n + i.bill, 0), '입금액': I.reduce((n, i) => n + i.net, 0) });
  log_(u.name, '차액 환불 요청', a.name + ' · ' + amt); clearMemo_(); return home(tok);
}
function overBack(tok, id) { const u = who_(tok), C = tbl_('취소'), r = C.list().find(x => x['취소번호'] === id && x['사유'] === OVW && x['상태'] === '요청'); if (!r) fail('거둘 요청이 없어요.'); acadOf_(u, r['학원ID']); C.set(r._i, { '상태': '거둠', '처리일시': now_(), '처리자': u.name }); log_(u.name, '차액 환불 요청 거둠', r['학원명']); clearMemo_(); return home(tok); }
function aRefund(tok, id, act, amt, date, memo) {
  const a = adm_(tok), C = tbl_('취소'), r = C.list().find(x => x['취소번호'] === id); if (!r) fail('요청을 찾지 못했어요.'); const st = r['상태'], ov = r['사유'] === OVW; memo = str_(memo, 200);
  if (['접수', '완료', '반려'].indexOf(act) < 0) fail('잘못된 요청이에요.'); if (act === '접수' && st !== '요청') fail('이미 처리한 요청이에요. 새로 고침해 주세요.'); if (act === '완료' && st !== '환불 예정') fail('먼저 「환불 접수」를 해 주세요.'); if (act === '반려' && !cxOn_(r)) fail('이미 끝난 요청이에요.');
  if (act === '완료' && !adOk_(date)) fail('돈을 보낸 날을 골라 주세요.'); if (act === '완료' && date > today_()) fail('보낸 날이 오늘보다 뒤예요.');
  const s = sessOf_(r['회차ID']), x = ov ? null : apps_().find(q => q.no === r['신청번호']), p = x && x.ppl.find(q => q.id === r['참가자ID']); if (!ov && !p) fail('신청에서 그 사람을 찾지 못했어요.'); const o = { '처리일시': now_(), '처리자': a.name }; if (memo) o['처리메모'] = memo;
  if (act === '접수') {
    const M = js_(r['항목'], {}), K = Object.keys(M), I = items_(s), cap = K.reduce((n, k) => { const i = I.find(q => q.k === k); return n + (i ? ov ? i.net - i.bill : i.net + i.rep : 0); }, 0), n = nOk_(amt, '환불액', 100000000); if (n > cap) fail('환불액이 받은 금액(' + cap.toLocaleString('ko-KR') + '원)보다 많아요.'); if (ov && !n) fail('환불액을 넣거나 반려해 주세요.');
    if (n && I.some(i => K.indexOf(i.k) >= 0 && i.rep)) fail('아직 확인하지 않은 입금 신고가 있어요. 입금을 먼저 확인하거나 반려해 주세요.');
    let left = n; K.forEach(k => { const i = I.find(q => q.k === k), v = Math.min(left, ov ? Math.max(0, i.net - i.bill) : left); M[k] = v; left -= v; });
    if (!ov) { if (p.st !== '취소요청') fail('취소를 요청한 사람이 아니에요.'); p.st = '취소'; p.keep = Math.max(0, cap - n); p.cxAt = now_(); saveApp_(x); }
    Object.assign(o, { '상태': n ? '환불 예정' : '취소 확정', '접수일': today_(), '환불예정액': n, '남는금액': ov ? 0 : p.keep, '항목': JSON.stringify(M) });
  } else if (act === '완료') Object.assign(o, { '상태': '환불 완료', '보낸날': date });
  else { if (!memo) fail('반려 사유를 적어 주세요.'); if (!ov) { if (p.st === '취소' && booked_(s.id)[p.link || p.id]) fail('그 사이 다시 신청한 사람이라 되돌릴 수 없어요.'); p.st = '정상'; delete p.keep; delete p.cxAt; saveApp_(x); } o['상태'] = '반려'; }
  C.set(r._i, o); log_(a.name, { '접수': '환불 접수', '완료': '환불 완료', '반려': '환불 요청 반려' }[act], r['학원명'] + ' · ' + r['이름'] + ' · ' + (o['환불예정액'] != null ? o['환불예정액'] : r['환불예정액'])); clearMemo_(); duesTry_(s.id); clearMemo_(); return aData(tok);
}
/** 관리자가 고른 사람 취소: 입금 전 = 바로 · 입금 뒤 = 취소 요청을 대신 만들어 환불 화면에서 처리 */
function aCxPpl(tok, sid, keys, why) {
  const a = adm_(tok), s = sessOf_(sid); why = str_(why, 100) || '운영진이 취소'; let n = 0, m = 0;
  (Array.isArray(keys) ? keys : []).slice(0, 200).forEach(k => { const q = String(k).split('|'); if (q[0] !== 'P') return; clearMemo_(); const x = apps_(sid).find(z => z.no === q[1]), p = x && x.ppl.find(z => z.id === q[2] && (z.st === '정상' || z.st === '대기')); if (!p) return; const c = cxCalc_(s, x, p);
    if (c.paid) { p.st = '취소요청'; saveApp_(x); cxAdd_(s, x, p, c, why, { bank: '', no: '', holder: '' }, a.name, '', ''); m++; } else { p.st = '취소'; p.keep = 0; p.cxAt = now_(); saveApp_(x); n++; } log_(a.name, c.paid ? '취소 요청(운영진)' : '취소(운영진)', x.no + ' · ' + p.name + ' · ' + why); });
  if (!n && !m) fail('취소할 수 있는 사람이 없어요.'); clearMemo_(); return Object.assign({ cx: n, ask: m }, aData(tok));
}

/* ---------- 통장: 회원관리 정산 파일의 입금 내역을 읽기만 함 (사람별로 나누기는 회원관리 › 통장) ---------- */
function aBank(tok, sid) {
  adm_(tok); const s = sessOf_(sid), g = mem_('설정').list().find(r => Object.keys(r).some(k => String(r[k]).trim() === '정산 정보 시트')), id = g ? String(Object.keys(g).filter(k => k !== '_i').map(k => g[k]).filter(v => /^[-\w]{8,}$/.test(String(v).trim()))[0] || '').trim() : ''; if (!id) return { none: true };
  let B, D; try { B = tbl_('통장', id); try { D = tbl_('통장상세', id); } catch (e) { D = null; } } catch (e) { return { none: true }; }
  const add = (d, n) => { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)); return t.toISOString().slice(0, 10); }, base = s.date || today_(), from = add(base, -120), to = add(base, 60), used = {}; if (D) D.list().forEach(r => used[r['거래ID']] = (used[r['거래ID']] || 0) + num_(r['금액']));
  return { tx: B.list().filter(r => num_(r['입금']) > 0 && String(r['거래일시']).slice(0, 10) >= from && String(r['거래일시']).slice(0, 10) <= to).map(r => ({ id: r['거래ID'], at: String(r['거래일시']).slice(0, 16), who: r['보낸분받는분'], amt: num_(r['입금']), used: used[r['거래ID']] || 0 })).slice(-1500) };
}

/* ---------- 학원별 입금 결과 알림 (캠프 「결과 알림 보내기」) ---------- */
function ntRows_() { return tbl_('입금알림').list().filter(r => r['알림ID']); }
function ntOf_(sid) { const o = {}; ntRows_().filter(r => r['회차ID'] === sid).forEach(r => o[r['학원ID']] = { at: r['보낸때'], rd: js_(r['읽음'], {}) }); return o; }
function ntMine_(u, acads) { return ntRows_().filter(r => acads.some(a => a.id === r['학원ID']) && !js_(r['읽음'], {})[u.name]).slice(-20).map(r => ({ id: r['알림ID'], sid: r['회차ID'], aid: r['학원ID'], acad: r['학원명'], at: r['보낸때'], st: r['상태'], df: num_(r['차이']) })); }
function aPayNt(tok, sid, aids) {
  const a = adm_(tok), s = sessOf_(sid), I = items_(s), T = tbl_('입금알림'); let n = 0;
  (Array.isArray(aids) ? aids : []).slice(0, 300).forEach(aid => { const L = I.filter(i => i.aid === aid && i.st !== '취소'); if (!L.length) return; const lo = L.reduce((m, i) => m + Math.max(0, i.bill - i.net), 0), hi = L.reduce((m, i) => m + Math.max(0, i.net - i.bill), 0);
    T.add({ '알림ID': uid_('W'), '회차ID': sid, '학원ID': aid, '학원명': L[0].acad, '보낸때': now_(), '보낸사람': a.name, '상태': lo && hi ? '모자람 · 남음' : lo ? '모자람' : hi ? '남음' : '완료', '차이': hi - lo, '읽음': '{}' }); n++; });
  if (!n) fail('보낼 학원을 골라 주세요.'); log_(a.name, '입금 결과 알림', n + '곳'); clearMemo_(); return Object.assign({ n }, aData(tok));
}
function payNtSeen(tok) { const u = who_(tok), T = tbl_('입금알림'), A = acads_(u); if (!u.admin) ntRows_().forEach(r => { const o = js_(r['읽음'], {}); if (o[u.name] || !A.some(a => a.id === r['학원ID'])) return; o[u.name] = now_().slice(0, 16); T.set(r._i, { '읽음': JSON.stringify(o) }); }); clearMemo_(); return {}; }

/* ---------- 문의 (캠프 「나의 문의」 · 관리자 게시판) ---------- */
const QW = ['신청이 안 돼요', '뱃지 · 트로피 · 음원', '입금 · 취소 · 환불', '공연 · 당일', '질문'], QC = ['로그인', '명단 · 학생', '뱃지 · 트로피', '음원 · 곡', '입금 · 금액', '공연 · 당일', '화면 오류', '기타'], QS = ['미해결', '해결 중', '해결'];
function qCat_(t, w) {
  const x = t + ' ' + w, R = [['로그인', /로그인|비번|비밀번호|인증|가입|아이디/], ['뱃지 · 트로피', /뱃지|배지|트로피/], ['음원 · 곡', /음원|유튜브|입장곡|연주곡|곡명|파트|앙상블/], ['입금 · 금액', /입금|금액|참가비|환불|취소|계좌|영수증|연회비|티켓/], ['공연 · 당일', /리허설|모이|피켓|복장|당일|주차|무대|순서/], ['명단 · 학생', /명단|학생|이름|출생|권수|졸업장/], ['화면 오류', /버튼|화면|안 ?눌|멈|오류|에러|느려|안 ?떠|안 ?보/]];
  for (const [k, re] of R) if (re.test(t)) return k; for (const [k, re] of R) if (re.test(x)) return k; return '기타';
}
const qOut_ = r => ({ no: r['번호'], sid: r['회차ID'], at: r['일시'], name: r['이름'], tid: r['교사ID'], aid: r['학원ID'], acad: r['학원명'], where: r['종류'], cat: r['분류'] || '기타', text: r['내용'], pic: r['사진'], st: r['상태'] || QS[0], rps: js_(r['답글들'], []), seen: r['읽음'], env: r['환경'] });
const qAll_ = () => tbl_('문의').list().filter(r => r['번호']).map(qOut_).reverse();
const qMe_ = (u, acads, x) => u.admin ? acads.some(a => a.id === x.aid) : x.tid === u.tid;
function qMine_(u, acads) { return qAll_().filter(x => qMe_(u, acads, x)).map(x => ({ no: x.no, sid: x.sid, at: x.at, where: x.where, text: x.text, pic: !!x.pic, st: x.st, rps: x.rps.map(p => ({ k: p.k, at: p.at, text: p.text })), nw: u.admin ? 0 : x.rps.filter(p => p.k === 'a' && p.at > (x.seen || '')).length })); }
function qAdd(tok, sid, aid, d) {
  const u = who_(tok), a = acadOf_(u, aid), s = sessOf_(sid); d = d || {}; const text = String(d.text || '').trim(); if (QW.indexOf(d.where) < 0) fail('어떤 글인지 골라 주세요.'); if (text.length < 2) fail('어떤 일인지 적어 주세요.'); if (text.length > 2000) fail('2000자까지 적을 수 있어요.');
  const C = cache_(), ck = 'rq_' + u.tid + '_' + u.name; if (C.get(ck)) fail('방금 글을 올렸어요. 1분 뒤에 다시 올려 주세요.'); let pic = '';
  if (d.b64) { if (!/^image\/(jpeg|png)$/.test(d.mime)) fail('사진(JPG · PNG)만 올릴 수 있어요.'); if (String(d.b64).length > 7000000) fail('사진은 5MB까지 올릴 수 있어요.'); const folder = set_('수료증 폴더'); if (!folder) fail('사진을 넣을 폴더가 아직 없어요.'); pic = relay_('put', { folder, kind: rcvKind_(s, '문의'), name: [a.name, u.name, now_().replace(/\D/g, '')].map(safe_).join('-') + CERT_MIME[d.mime], mime: d.mime, b64: String(d.b64), share: false }).id; }
  const no = 'Q' + ('000' + (qAll_().reduce((m, x) => Math.max(m, +x.no.slice(1) || 0), 0) + 1)).slice(-4).replace(/^0(?=\d{3})/, '');
  tbl_('문의').add({ '번호': no, '회차ID': sid, '일시': now_(), '이름': u.name, '교사ID': u.tid, '학원ID': aid, '학원명': a.name, '종류': d.where, '분류': qCat_(text, d.where), '내용': text, '사진': pic, '상태': QS[0], '답글들': '[]', '환경': str_(d.env, 200) }); C.put(ck, '1', 60); log_(u.name, '문의', no); clearMemo_(); return Object.assign({ no }, home(tok));
}
function qRow_(no) { const r = tbl_('문의').list().find(x => x['번호'] === no); if (!r) fail('글을 찾지 못했어요. 새로 고침해 주세요.'); return r; }
const qPush_ = (r, p) => JSON.stringify(js_(r['답글들'], []).concat([p]).slice(-60));
function qReply(tok, no, text) { const u = who_(tok), r = qRow_(no); text = String(text || '').trim().slice(0, 2000); if (!qMe_(u, acads_(u), qOut_(r))) fail('내가 올린 글이 아니에요.'); if (!text) fail('답글을 적어 주세요.'); tbl_('문의').set(r._i, { '답글들': qPush_(r, { k: 't', by: u.name, at: now_(), text }), '상태': r['상태'] === '해결' ? '해결 중' : r['상태'] }); log_(u.name, '문의 답글', no); clearMemo_(); return home(tok); }
function qSeen(tok) { const u = who_(tok), T = tbl_('문의'); if (!u.admin) T.list().filter(r => r['교사ID'] === u.tid).forEach(r => { if (js_(r['답글들'], []).some(p => p.k === 'a' && p.at > (r['읽음'] || ''))) T.set(r._i, { '읽음': now_() }); }); clearMemo_(); return { qs: qMine_(u, acads_(u)) }; }
function aQSave(tok, no, d) { const a = adm_(tok), r = qRow_(no); d = d || {}; if (QS.indexOf(d.st) < 0 || QC.indexOf(d.cat) < 0) fail('상태와 분류를 골라 주세요.'); const text = String(d.text || '').trim().slice(0, 2000), o = { '상태': d.st, '분류': d.cat, '처리일': d.st === QS[0] ? '' : today_(), '처리자': a.name }; if (text) o['답글들'] = qPush_(r, { k: 'a', by: a.name, at: now_(), text }); tbl_('문의').set(r._i, o); log_(a.name, '문의 ' + d.st + (text ? ' · 답글' : ''), no); clearMemo_(); return aData(tok); }
function aQEdit(tok, no, i, text) { const a = adm_(tok), r = qRow_(no), L = js_(r['답글들'], []), p = L[+i]; text = String(text || '').trim().slice(0, 2000); if (!p || p.k !== 'a') fail('고칠 수 없는 답글이에요.'); if (!text) fail('답글을 적어 주세요.'); p.text = text; p.ed = now_(); tbl_('문의').set(r._i, { '답글들': JSON.stringify(L) }); log_(a.name, '문의 답글 고침', no); clearMemo_(); return aData(tok); }

/* ---------- 공지: 맨 위 띠 · 첨부 파일 ---------- */
function aBan(tok, sid, text) { const a = adm_(tok); sessOf_(sid); const T = tbl_('설정'), k = '맨 위 띠 ' + sid, r = T.list().find(x => x['항목'] === k), v = str_(text, 120); if (r) T.set(r._i, { '값': v }); else T.add({ '항목': k, '값': v, '설명': '선생님 · 학부모 첫 화면 맨 위 한 줄' }); log_(a.name, '맨 위 띠', v); T_RESET_(); return aData(tok); }
const UPM = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' };
function aFileUp(tok, sid, name, b64) { const a = adm_(tok), s = sessOf_(sid), ext = String((/\.([a-z0-9]+)$/i.exec(String(name || '')) || [])[1] || '').toLowerCase(), folder = set_('수료증 폴더'); if (!UPM[ext]) fail('PDF · 그림(JPG · PNG) · 음원(mp3 · m4a · wav)만 올릴 수 있어요.'); b64 = String(b64 || ''); if (!b64 || b64.length > 14000000) fail('파일이 비었거나 너무 커요. 10MB 아래로 올려 주세요.'); if (!folder) fail('파일을 넣을 폴더가 아직 없어요.'); const nm = safe_(name).slice(0, 100), f = relay_('put', { folder, kind: rcvKind_(s, '공지 첨부'), name: nm, mime: UPM[ext], b64, share: true }); log_(a.name, '공지 파일', nm); return { file: { id: f.id, name: nm } }; }

/* ---------- 명단 연결: 신청 · 트로피 · 음원 · 넣은 명단의 학생이 회원관리 누구인지 ---------- */
const lkKey_ = (aid, name, inst) => [aid, nm_(name), inst || ''].join('|');
function lnkRows_(s, apps, TR, AU) {
  const ALL = mem_('학생').list().filter(r => r['학생ID']), BY = {}, ID = {}, AN = {}, R = {}, K = {}; mem_('학원').list().forEach(a => AN[a['학원ID']] = a['학원명']); ALL.forEach(r => { ID[r['학생ID']] = r; if (r['상태'] !== '퇴원') [r['학원ID'], NOACAD + r['담당교사ID']].forEach(x => { if (x && x !== NOACAD) (BY[x + '|' + nm_(r['이름'])] = BY[x + '|' + nm_(r['이름'])] || []).push(r); }); });
  tbl_('명단연결').list().filter(r => r['회차ID'] === s.id && r['상태']).forEach(r => K[r['키']] = r);
  const fresh = m => m['원본'] === '졸업연주' && m['확인'] === '확인 필요', who = m => m ? { sid: m['학생ID'], sacad: AN[m['학원ID']] || '', birth: m['출생연도'] || '' } : { sid: '', sacad: '', birth: '' };
  apps.forEach(x => x.ppl.forEach(p => { if (p.kind !== '학생' || p.st === '취소') return; const m = ID[p.link || p.id]; R[lkKey_(x.aid, p.name, p.inst) + '|' + p.id] = Object.assign({ k: '', no: x.no, pid: p.id, aid: x.aid, acad: x.acad, by: x.by, name: p.name, inst: p.inst, src: ['참가 신청'], st: p.link ? 'ok' : p.nolnk ? 'nok' : m && !fresh(m) ? 'list' : 'new' }, who(m)); }));
  const A2 = Object.keys(AN).reduce((o, k) => { o[nm_(AN[k])] = k; return o; }, {}), free = (aid, acad, by, name, inst, src) => { const k = lkKey_(aid || acad, name, inst), ap = Object.keys(R).find(q => q === k || q.indexOf(k + '|') === 0); if (ap) { if (R[ap].src.indexOf(src) < 0) R[ap].src.push(src); return; }
    const g = K[k], H = (BY[aid + '|' + nm_(name)] || []).filter(m => !m['전공'] || !inst || m['전공'] === inst), m = g && g['학생ID'] ? ID[g['학생ID']] : !g && H.length === 1 ? H[0] : null; R[k] = Object.assign({ k, no: '', pid: '', aid, acad, by, name, inst, src: [src], st: g ? g['상태'] === '연결' ? 'ok' : 'nok' : m ? 'list' : 'new' }, who(m)); };
  TR.filter(x => x.sid === s.id).forEach(x => free(x.aid, x.acad, x.by, x.name, x.inst, '트로피')); AU.filter(x => x.sid === s.id).forEach(x => free(x.aid, x.acad, x.by, x.name, x.inst, '음원')); prOf_(s.id).L.forEach(x => free(A2[nm_(x.a)] || '', x.a, '', x.n, x.i, '명단'));
  return Object.keys(R).map(k => R[k]);
}
function aStuFind(tok, sid, name) { adm_(tok); const s = sessOf_(sid), n = nm_(name), AN = {}; if (n.length < 2) return { hits: [] }; mem_('학원').list().forEach(a => AN[a['학원ID']] = a['학원명']); return { hits: mem_('학생').list().filter(r => r['학생ID'] && nm_(r['이름']) === n).slice(0, 12).map(r => ({ id: r['학생ID'], name: r['이름'], acad: AN[r['학원ID']] || '학원 없음', inst: r['전공'] || '', birth: r['출생연도'] || '', out: r['상태'] === '퇴원', fresh: r['원본'] === '졸업연주' && r['확인'] === '확인 필요', paid: memPaid_(s, r) })) }; }
function memPaid_(s, r) { const a = r['학원ID'] ? { id: r['학원ID'] } : { id: NOACAD + r['담당교사ID'], direct: true }, m = stuList_(a, s).find(x => x.id === r['학생ID']); return !!(m && m.paid); }
const lkPut_ = (sid, k, name, o, who) => { const T = tbl_('명단연결'), r = T.list().find(x => x['회차ID'] === sid && x['키'] === k), row = Object.assign({ '회차ID': sid, '키': k, '이름': name, '학생ID': '', '시각': now_(), '누가': who }, o); if (r) T.set(r._i, row); else T.add(row); };
/** 회원 학생에 잇기. stu 를 비우면 연결 풀기. 참가 신청한 사람은 연회비도 그 회원 기준으로 다시 셈 */
function aStuLink(tok, sid, q, stu) {
  const a = adm_(tok), s = sessOf_(sid); q = q || {}; const m = stu && mem_('학생').list().find(r => r['학생ID'] === stu); if (stu && !m) fail('회원 명단에서 그 학생을 찾지 못했어요.');
  if (q.no) { const x = apps_(sid).find(z => z.no === q.no), p = x && x.ppl.find(z => z.id === q.pid); if (!p) fail('신청에서 그 사람을 찾지 못했어요.'); if (stu) { const b = booked_(sid)[stu]; if (b && stu !== p.id && stu !== p.link) fail('그 학생은 이미 신청돼 있어요 (' + b.acad + ' ' + b.no + ').'); }
    if (stu && stu !== p.id) p.link = stu; else delete p.link; delete p.nolnk; const t = m || mem_('학생').list().find(r => r['학생ID'] === p.id); if (t && !p.adj) p.dues = memPaid_(s, t) ? 0 : num_(s.dues); saveApp_(x); clearMemo_(); duesTry_(sid); }
  else lkPut_(sid, String(q.k || ''), str_(q.name, 40), stu ? { '학생ID': stu, '상태': '연결' } : { '상태': '' }, a.name);
  log_(a.name, stu ? '명단 연결' : '명단 연결 풂', str_(q.name, 40) + (stu ? ' → ' + stu : '')); clearMemo_(); return aData(tok);
}
/** 「괜찮아요」: 새 학생이 맞음 (on 을 비우면 되돌림) */
function aStuOk(tok, sid, q, on) { const a = adm_(tok); sessOf_(sid); q = q || {}; if (q.no) { const x = apps_(sid).find(z => z.no === q.no), p = x && x.ppl.find(z => z.id === q.pid); if (!p) fail('신청에서 그 사람을 찾지 못했어요.'); if (on) { p.nolnk = 1; delete p.link; } else delete p.nolnk; saveApp_(x); } else lkPut_(sid, String(q.k || ''), str_(q.name, 40), { '상태': on ? '새 학생' : '' }, a.name); log_(a.name, on ? '새 학생 맞음' : '새 학생 되돌림', str_(q.name, 40)); clearMemo_(); return aData(tok); }
