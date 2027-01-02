/* build: 20261130-000333 */
/**
 * 스즈키 겨울 음악제(2027 · 27W) 캠프 접수 — 앱스크립트판 (시험: 마포스즈키만)
 *
 * 이 스크립트는 「접수 DB」 구글 시트에 붙여서(확장 프로그램 › Apps Script) 씁니다.
 *  1) 처음 한 번 setup() 실행 → 시트(명단_교사, 명단_학생, 접수, 참가자, 입금신고, 환불요청, 앙상블팀, 기록)를 만들고 마포스즈키 명단을 넣음
 *  2) 배포 › 새 배포 › 웹 앱 (실행: 나, 액세스: 모든 사용자) → 나온 주소를 선생님께 안내
 *  3) 관리자 화면: 같은 주소 뒤에 ?page=admin  (아이디·비밀번호는 「설정」 탭에서 정함)
 *
 * 데이터 원칙
 *  - 접수 1건 = 「접수」 1행 (전체 내용은 JSON 열에), 참가자 1명 = 「참가자」 1행 (운영진이 보는 표)
 *  - 입금 확인은 운영진이 「참가자」 시트의 [운영진] 입금확인일 · 입금확인액 칸에 적음 → 선생님 화면에 「입금 확인」으로 보임
 *  - 선생님 화면은 이 칸을 바꿀 수 없음 (서버가 시트 값으로 덮어씀)
 */

const CAMP_ID = '27W';
const CAMP_NAME = '2027 스즈키 겨울 음악제';
const TZ = 'Asia/Seoul';
const TEST_ACADS = ['마포스즈키'];          // 「설정」 탭 「접수 가능 학원」이 비어 있을 때만 씀
/** 접수 가능 학원: 설정 「접수 가능 학원」 = 전체 / 학원1, 학원2 … (없으면 TEST_ACADS) */
function acadOpen_() { return null; }   /* 12-01 사용자: 소속 학원이면 모두 접수 가능 — 「접수 가능 학원」 설정은 더 쓰지 않음 */
const ADMIN_EMAIL = '';                     // 새 접수 알림을 받을 주소 (비워 두면 안 보냄)
const JSON_CHUNK = 45000;                   // 시트 한 칸 글자 수 한도(5만) 아래로 나눠 저장

/* ---------------- 참가비 · 옵션 (화면 Index 의 값과 같아야 함 — 금액은 서버가 다시 계산해서 저장) ---------------- */
const FEES = {
  '교사': [560000, 570000, 590000], '연수생': [560000, 570000, 590000], '소속없는 중급연수생': [560000, 570000, 590000], '학생': [560000, 570000, 590000],
  '회원의 악기하는 자녀': [510000, 520000, 540000], '회원의 첫번째 보호자': [510000, 520000, 540000],
  '회원의 그외 악기 안하는 동반가족': [410000, 420000, 440000], '동반가족 중 15개월 미만': [310000, 320000, 340000],
  /* 비회원(학부모 직접 접수) — 11-29 사용자: 무조건 회원 금액 + 10만 원 (camp_ 에서 늘 다시 맞춤 · GUEST_ADD) */
  '비회원 학생': [650000, 660000, 680000], '비회원 보호자': [610000, 620000, 640000], '비회원 동반가족': [510000, 520000, 540000], '비회원 15개월 미만': [410000, 420000, 440000],
  /* 관계자 (10-31) — 금액은 「캠프 설정」 참가비표에서 (기본 0원) */
  '초빙교수': [0, 0, 0], '반주자': [0, 0, 0], '지휘자': [0, 0, 0], '통역': [0, 0, 0], '초청강사': [0, 0, 0], '스태프': [0, 0, 0], '기타 관계자': [0, 0, 0],
  /* 해외 단체 (10-31, 영어 화면) — 금액은 「캠프 설정」 참가비표에서, 연회비 없음 */
  '해외 학생': [0, 0, 0], '해외 교사': [0, 0, 0], '해외 보호자': [0, 0, 0], '해외 동반가족': [0, 0, 0], '해외 15개월 미만': [0, 0, 0]   /* 해외 줄은 USD (opt.usdRate 로 원화 청구액 계산) */
};
const ROUND_NAMES = ['1차', '2차', '3차'];
/* 해외(USD, 11-15 사용자): 추가 레슨 1회 45달러 · 가족방 빈 자리 1개 30달러 — 캠프설정 옵션 intlLessonUsd · intlRoomUsd 로 바꿀 수 있음 */
/* 11-28 사용자: 가족방 빈 자리는 1박 금액 × 박 수 (캠프 시작~끝 날짜, 예: 1/11~1/15 = 4박 → 30 × 4 = 120달러) */
const INTL_NIGHTS = b => { const s = Date.parse(String((b || {}).start || '') + 'T00:00:00Z'), e = Date.parse(String((b || {}).end || '') + 'T00:00:00Z'), n = Math.round((e - s) / 864e5); return n > 0 && n < 60 ? n : 4; };
const INTL_USD = o => ({ lesson: +((o || {}).intlLessonUsd) || 45, room: +((o || {}).intlRoomUsd) || 30, mc: +((o || {}).intlMcUsd) || 0 });   /* mc: 0 이면 교수마다 원화 금액 ÷ 환율 (반올림) */
const intlMcUsd_ = (o, fee, usd) => (+usd || 0) || INTL_USD(o).mc || Math.round((+fee || 0) / (+(o || {}).usdRate || 1450));
/* 오가는 방법 (11-23): 버스 왕복 · 편도(갈 때 / 올 때) · 자차 */
const MOVES_ = { bus: '버스 왕복', go: '버스 갈 때만', back: '버스 올 때만', car: '자차' };
const OPT = { lessonFee: 60000, lessonMax: 5, studentDues: 30000, teacherDues: 300000, roomCap: 4, roomEmptyFee: 140000, roomMax: 6 };   // roomCap = 가족방 기준 인원(이보다 적으면 빈 자리 요금), roomMax = 한 방 최대 (숙소 1실 5~6인, 11-15)
const MCD_T = '마스터클래스 당일', MCD_FEE = 150000;   /* 12-19 사용자: 당일 마스터클래스만 받는 학생 (학원별 링크) */
const PLAYS = ['교사', '연수생', '소속없는 중급연수생', '학생', '회원의 악기하는 자녀', '비회원 학생', '해외 학생', '해외 교사'];
const MASTER = [{ n: '안드레아 부샤츠', fee: 150000 }, { n: '이성주', fee: 150000 }];
/* 교수진: 「교수진」 시트에서 관리 (처음 한 번만 아래 목록으로 채움) */
const PROF_SEED = {
  '바이올린':['곽은수','김소정','김유정','김한기','민연희','변지혜','서민정','신재원','양승돈','오영근','이광호','이슬비','정호진','황경익','황선영','Ayumi Moriyama','Jeffrey Solares','Motomichi Kisohara','Sara M. Gonzales'],
  '첼로':['김현실','이숙정','황선경']};
const PROF_HEAD = ['이름', '악기', '레슨', '마스터클래스', '시간(분)', '마스터클래스 금액', '소속', '사용', '메모', '레슨실', '책자', '책자 묶음', '영문 이름', '직함', '약력', '책자 순서', '해외 마스터클래스 금액(USD)', '다른 이름', '마스터클래스 정원'];   /* 정원 = 교수 한 명에 받는 인원 · 비우면 무제한 · 차면 「마감」 (11-29) */   /* 다른 이름 = 예전 이름 · 한글 이름 (쉼표) — 이름을 바꿔 저장하면 예전 이름이 자동으로 들어감 · 접수에 예전 이름으로 된 마스터클래스 · 선호 교수도 지금 이름으로 맞춤 (11-28) */   /* 해외 USD = 외국인 접수 화면 금액 · 비우면 원화 ÷ 환율 (11-28) · 책자 = 협회 · 초청 · (빈칸 = 책자에 안 넣음) (11-05) */
const PROF_INST = ['바이올린', '첼로', '플루트', '비올라', '피아노', '지휘', '기타'];   /* 기본 목록 · 관리자 교수진에서 새 악기를 더할 수 있음 (11-14) */
let PROF_CACHE = null;
function profSheet_() {
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(SH.PROF);
  if (!sh) {
    sh = ss.insertSheet(SH.PROF); sh.appendRow(PROF_HEAD);
    Object.keys(PROF_SEED).forEach(i => PROF_SEED[i].forEach(n => sh.appendRow([n, i, '예', '아니오', '', '', '교수진', '예', '', ''])));
    MASTER.forEach(m => sh.appendRow([m.n, '바이올린', '아니오', '예', 45, m.fee, '교수진', '예', '', '']));
  } else ensureHead_(SH.PROF, PROF_HEAD);
  return sh;
}
const yes_ = v => /^(예|y|yes|o|true|1|사용)$/i.test(String(v).trim());
/** 교수진 전체 (사용 안 함 포함) */
function profs_() {
  if (PROF_CACHE) return PROF_CACHE;
  profSheet_();
  PROF_CACHE = rows_(SH.PROF).filter(r => String(r['이름'] || '').trim()).map(r => ({
    name: String(r['이름']).trim(), inst: String(r['악기'] || '').trim(), lesson: yes_(r['레슨']), mc: yes_(r['마스터클래스']),
    min: +r['시간(분)'] || 0, fee: +String(r['마스터클래스 금액'] || 0).replace(/[^\d]/g, '') || 0, org: String(r['소속'] || ''), on: String(r['사용'] || '예').trim() === '' || yes_(r['사용']), memo: String(r['메모'] || ''), room: String(r['레슨실'] || ''),
    book: String(r['책자'] || '').trim(), bgrp: String(r['책자 묶음'] || '').trim(), en: String(r['영문 이름'] || '').trim(), title: String(r['직함'] || '').trim(), bio: String(r['약력'] || ''), bord: +r['책자 순서'] || 0, usd: +String(r['해외 마스터클래스 금액(USD)'] || 0).replace(/[^\d.]/g, '') || 0,
    alias: String(r['다른 이름'] || '').split(/[,，]/).map(x => x.trim()).filter(Boolean), cap: Math.max(0, parseInt(String(r['마스터클래스 정원'] || '').replace(/[^\d]/g, ''), 10) || 0) }));
  return PROF_CACHE;
}
/** 교수 이름 맞추기 (11-28): 다른 이름(예전 이름) → 지금 이름. 지금 이름과 같은 다른 이름은 무시 */
function profCanon_() {
  const P = profs_(), now = {}, M = {}; P.forEach(p => now[p.name] = 1);
  P.forEach(p => (p.alias || []).forEach(a => { if (!now[a] && !M[a]) M[a] = p.name; }));
  return n => { const k = String(n == null ? '' : n).trim(); return M[k] || k; };
}
/** 접수 한 건의 마스터클래스 · 선호 교수를 지금 이름으로 (loadSubs_ 에서) */
function canonSub_(sb, cn) {
  const I = (sb.form || {}).info || {};
  Object.keys(I).forEach(k => { const i = I[k]; if (!i || typeof i !== 'object') return;
    if (Array.isArray(i.mc) && i.mc.length) i.mc = i.mc.map(cn).filter((v, j, A) => v && A.indexOf(v) === j);
    ['p1', 'p2'].forEach(f => { const v = String(i[f] || ''); if (!v) return; const q = v.split(' · '), c = cn(q[0]); if (c !== q[0]) { q[0] = c; i[f] = q.join(' · '); } }); });
}
/** 접수 화면용: 사용하는 교수만 (선호 교수 목록 · 마스터클래스) */
function profPublic_() { const left = mcLeft_(); return profs_().filter(p => p.on).map(p => ({ n: p.name, i: p.inst, l: p.lesson, mc: p.mc, min: p.min, fee: p.fee, cap: p.cap || 0, left: left[p.name] == null ? null : left[p.name] })); }
/* 11-29 마스터클래스 정원: 교수마다 남은 자리 (정원 없으면 null = 무제한) */
function mcLeft_() { const P = profs_().filter(p => p.mc && p.cap); if (!P.length) return {}; const A = mcApps_(), o = {}; P.forEach(p => o[p.name] = Math.max(0, p.cap - ((A[p.name] || []).length))); return o; }
/* 11-29 정원 검사: 이번 접수로 그 교수 신청이 늘었는데 정원을 넘으면 막음 (이미 들어 있던 사람 · 줄어든 경우는 그대로) — 먼저 「캠프 신청」을 누른 사람이 자리를 가짐 */
function mcCapChk_(all, subs) { const P = profs_().filter(p => p.mc && p.cap); if (!P.length) return;
  const cnt = L => { const o = {}; L.forEach(sb => (sb.ppl || []).forEach(p => { if (p.status === '취소') return; const k = String(p.id).slice(String(sb.no).length + 1); (((((sb.form || {}).info || {})[k]) || {}).mc || []).forEach(n => o[n] = (o[n] || 0) + 1); })); return o; };
  const nos = new Set((subs || []).map(x => x.no)), other = cnt(all.filter(x => !nos.has(x.no))), old = cnt(all.filter(x => nos.has(x.no))), neu = cnt(subs || []);
  P.forEach(p => { const n = p.name; if ((neu[n] || 0) > (old[n] || 0) && (other[n] || 0) + (neu[n] || 0) > p.cap) throw new Error(n + ' 마스터클래스는 마감됐어요 (정원 ' + p.cap + '명 · 남은 자리 ' + Math.max(0, p.cap - (other[n] || 0) - (old[n] || 0)) + '). 다른 교수를 고르거나 마스터클래스를 빼 주세요.'); }); }
const mcList_ = () => profs_().filter(p => p.on && p.mc).map(p => ({ n: p.name, fee: p.fee, usd: p.usd || 0 }));
const PAY_MAX = 10000000;            // 한 사람 입금 신고 금액 상한
const RP_HEAD = ['기록 일시', '신고ID', '접수번호', '학원', '접수 교사', '참가자', '입금자명', '입금일', '금액', '메모', '구분', '환불 계좌'];
const SETTINGS = [['관리자 아이디', 'admin', '관리자 화면(?page=admin) 로그인 아이디'],
  ['관리자 비밀번호', '', '여기에 비밀번호를 적어야 관리자 화면에 들어갈 수 있어요 (8자 이상)'],
  ['입금 은행', '', '선생님 화면 입금 안내에 보이는 은행 (예: 국민은행)'],
  ['입금 계좌번호', '', '입금 계좌번호 (선생님 화면에서 복사 가능)'],
  ['예금주', '', '입금 계좌 예금주'],
  ['입금 시작일', '2026-10-01', '이 날짜보다 앞선 입금일로는 신고할 수 없어요'],
  ['공유주소', 'https://app.suzukimusickorea.org/camp/', '카카오톡 안에서 열었을 때 바깥 브라우저로 넘길 주소'],
  ['회원관리 시트', '', '회원관리 DB 시트 ID 또는 주소 — 선생님 로그인(이메일 · 비밀번호)을 회원관리 계정으로 확인. 비우면 이름 + 휴대전화'],
  ['로그인 방식', '둘 다', '「둘 다」 = 이메일 · 비밀번호 + (회원 가입 전 선생님은) 이름 + 휴대전화 / 「회원관리 계정」 = 이메일 · 비밀번호만 / 「이름+휴대전화」 = 예전 방식'],
  ['회원관리 주소', 'https://app.suzukimusickorea.org/member/', '선생님 가입 · 비밀번호 찾기 안내에 쓰는 회원관리 주소 (STG 는 끝에 ?test)'],
  ['회원 명단 파일', '', '회원관리가 만드는 「행사용 명단」 파일 ID 또는 주소. 넣으면 명단_교사 · 명단_학생을 그 파일로 5분마다 맞춤 (비우면 지금처럼 이 시트의 명단 그대로)'],
  ['수당 공개', '아니오', '「예」면 선생님 화면에 「내 수당」(결산에서 회원관리로 보낸 정산)이 보여요. 정산을 마치기 전까지는 「아니오」'],
  ['해외 송금 안내', '', '해외 단체 영어 화면에 보이는 송금 안내 (영어로: 은행 · SWIFT · 계좌 · 예금주 · 주소 등)'],
  ['접수 가능 학원', '전체', '지금은 쓰지 않아요 · 소속 학원이면 모두 접수할 수 있어요 (12-01)'],
  ['학부모 신청 학원', '', '학부모 신청(학부모가 직접 보내는 캠프 신청)을 쓰는 학원을 쉼표로 (예: 마포스즈키, 가상스즈키). 「전체」면 모든 학원, 비우면 아무 학원도 안 씀 (11-15: 이번 캠프는 일부 학원만 시범)'],
  ['시간표 공개', '아니오', '「예」면 선생님 화면 「내 시간표」에 교사 일정·개인레슨이 보여요'],
  ['제이폼 폼 ID', '', '보조 창구 제이폼 폼 번호 (예: 263314146825456). 이 폼에서 온 웹훅만 받아요 (11-28)'],
  ['파일 저장 폴더', '', '구글 드라이브 폴더 주소 · 진단서 · 악보 등이 이 폴더 안에 종류별로 저장돼요 (12-03)'],
  ['제이폼 키', '', '12자 이상 아무 글자. 제이폼 웹훅 주소 끝에 ?jf=이 값 을 붙여요. 비우면 제이폼을 받지 않아요 (11-28)']];

const SH = {
  T: '명단_교사', S: '명단_학생', SUB: '접수', P: '참가자', RP: '입금신고', CX: '환불요청', ENS: '앙상블팀', LOG: '기록', PROF: '교수진', ACT: '교사일정', ACTCFG: '일정설정', ACTLOG: '일정기록', LES: '개인레슨', ROOM: '방배정', CON: '음악회순서'
};
const SUB_HEAD = ['접수번호', '접수일시', '수정일시', '학원', '접수 교사', '차수', '인원(정상)', '청구액', '입금확인액', '남은 금액', '앙상블', 'JSON_1', 'JSON_2', 'JSON_3', 'JSON_4'];
const P_HEAD = ['참가자ID', '접수번호', '차수', '학원', '접수 교사', '들어온 차례', '추가 일시', '이름', '구분', '참가 구분', '악기', '담당 교사', '출생연도', '성별',
  '현재 진도', '선호 교수1', '선호 교수2', '추가 레슨', '마스터클래스', '음악회', '음악회 곡', '가족방', '참가비', '레슨·MC', '연회비', '가족방비', '청구액', '상태',
  '입금 상태', '신고 입금자명', '신고 입금일', '신고 금액', '신고 메모', '[운영진] 입금확인일', '[운영진] 입금확인액', '[운영진] 메모', '오가는 방법'];   /* 11-23 오가는 방법(왕복 · 단체 버스/자차)은 맨 끝 (운영진 칸 자리 그대로) */
const ADMIN_COLS = ['[운영진] 입금확인일', '[운영진] 입금확인액', '[운영진] 메모'];
const CX_HEAD = ['요청 일시', '접수번호', '학원', '요청 교사', '참가자', '사유', '환불 예정액', '은행', '계좌번호', '예금주', '진단서', '처리', '처리일', '메모', '참가자ID', '신청액', '입금액', '적용 규정', '접수일', '회장님 승인'];

/* ---------------- 웹 앱 ---------------- */
function doGet(e) {
  if (e && e.parameter && e.parameter.perf) return perf_();
  if (e && e.parameter && e.parameter.page === 'songs') { let o; try { o = songsPublic_(); } catch (x) { o = { ok: false, msg: String(x && x.message || x) }; } return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }   /* 속도 재기 (11-13): 시간만 보여 줌 */
  const admin = e && e.parameter && e.parameter.page === 'admin';
  if (!admin) { const mt = maint_(); if (mt) return HtmlService.createHtmlOutput(maintHtml_(mt)).setTitle('업데이트 중').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); }
  let page, cname = CAMP_NAME, cj = '';
  try { const c = campPublic_(); cname = c.base.name; cj = JSON.stringify(c); } catch (x) {}
  const intl = e && e.parameter && e.parameter.page === 'intl';
  if (e && e.parameter && e.parameter.page === 'meal') return HtmlService.createHtmlOutputFromFile('Meal').setTitle(cname + ' · 식권 스캐너').addMetaTag('viewport', 'width=device-width, initial-scale=1, user-scalable=no').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);   // 식권 스캐너 (11-04)
  if (e && e.parameter && e.parameter.page === 'qa') return qaOn_() ? HtmlService.createHtmlOutputFromFile('QA').setTitle('[STG] 캠프 접수 시험 체크').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL) : HtmlService.createHtmlOutput('STG에서만 열려요.');
  /* 11-23 새 접수 화면 메인 전환: ?page=new 는 늘 새 화면 · 주소만(?page 없음)이면 설정 「새 접수 화면」 = 켬 일 때 새 화면
   *  옛 화면이 필요한 곳(?page=old · 비회원 as=guest · 관계자 as=staff · board · guide · aud · tl · go)은 옛 화면 그대로 */
  { const P = (e && e.parameter) || {}, pg = P.page || '';
    const oldNeed = pg === 'old' || P.as === 'guest' || P.board || P.guide || P.aud || P.tl || P.go;   /* 11-27 관계자 as=staff 는 막음 → 새 접수 첫 화면 · 11-29 사용자: 비회원 as=guest 다시 엶 (옛 비회원 신청서) */
    if (pg === 'new' || pg === 'newmock' || (!pg && !oldNeed && newUiOn_())) return newPage_(cname, P.as === 'member' ? 'member' : ''); }   /* 새 접수 · 가족방 화면 미리보기 (11-20, STG만 · 기존 접수와 따로) */
  if (e && e.parameter && e.parameter.page === 'parent') return HtmlService.createHtmlOutputFromFile('Parent').setTitle(cname + ' · 학부모 신청').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  if (e && e.parameter && e.parameter.page === 'find') return HtmlService.createTemplateFromFile('Find').evaluate().setTitle(cname + ' · 일정 찾기').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  if (admin) page = HtmlService.createTemplateFromFile('Admin').evaluate();
  else if (intl) page = HtmlService.createHtmlOutputFromFile('Intl');
  else { const t = HtmlService.createTemplateFromFile('Index'); t.newUi = !!(e && e.parameter && e.parameter.page === 'new' && qaOn_()); let share = ''; let tl = ''; try { ensureSettingsLazy_(); share = setting_('공유주소'); tl = setting_('테스트 로그인'); } catch (x) {} t.shareUrl = share; t.testLogin = tl; try { t.testNames = tl ? setting_('테스트 선생님') : ''; } catch (x) { t.testNames = ''; } t.campJson = cj; try { t.loginPw = { pw: '1', both: '2' }[loginMode_()] || ''; t.memberUrl = setting_('회원관리 주소'); } catch (x) { t.loginPw = ''; t.memberUrl = ''; } /* 테스트 로그인: STG 「설정」에만 (이름/휴대전화) — 로그인 칸을 미리 채움 · campJson: 「캠프설정」 시트 값 (날짜·장소·차수·참가비) */ page = t.evaluate(); }
  return page
    .setTitle(intl ? 'Suzuki Winter Music Camp · Overseas Registration' : cname + (admin ? ' 접수 관리' : ' 접수'))
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function perf_() {
  const T = [], t0 = Date.now(); let t = t0; const m = k => { const n = Date.now(); T.push(k + ' ' + (n - t) + 'ms'); t = n; };
  CAMP_CACHE = null; const c = campPublic_(); m('campPublic_'); const cj = JSON.stringify(c); m('stringify ' + cj.length + '자');
  ensureSettingsLazy_(); m('ensureSettingsLazy_'); setting_('공유주소'); setting_('테스트 로그인'); m('setting_');
  const tp = HtmlService.createTemplateFromFile('Index'); tp.shareUrl = ''; tp.testLogin = ''; tp.testNames = ''; tp.campJson = cj; tp.loginPw = ''; tp.memberUrl = '';
  let h = ''; try { h = tp.evaluate().getContent(); } catch (x) { h = 'ERR ' + x.message; } m('Index evaluate ' + h.length + '자');
  try { const a = HtmlService.createTemplateFromFile('Admin').evaluate().getContent(); m('Admin evaluate ' + a.length + '자'); } catch (x) { m('Admin ERR'); }
  T.push('합계 ' + (Date.now() - t0) + 'ms');
  return ContentService.createTextOutput(T.join('\n'));
}
/* ---------- 몰림 시험 (11-13, STG만): 브라우저에서 동시에 POST → 실제 새 접수와 같은 잠금 · 읽기 · 쓰기를 하고 걸린 시간을 돌려줌 ----------
 *  STG(설정 「테스트 로그인」이 있음) + 설정 「몰림 시험 키」가 맞을 때만. 만든 접수는 가상 표시(fake) → 관리자 「가상 접수 모두 지우기」 또는 op=clear */
function doPost(e) {
  const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  if (e && e.parameter && e.parameter.jf) return jfIn_(jfParams_(e));   /* 11-28 제이폼 보조 창구 웹훅 */
  const t0 = Date.now(); let q = {};
  try { q = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) {}
  try {
    const key = String(setting_('몰림 시험 키') || '');
    if (!String(setting_('테스트 로그인') || '').trim() || key.length < 12 || q.key !== key) return out({ ok: false, msg: 'no' });
    if (q.op === 'clear') {
      const lock = lock_(); let k = 0;
      try { const fk = loadSubs_().filter(sb => sb.fake && sb.load).map(sb => sb.no); const ss = SpreadsheetApp.getActive();
        [[SH.SUB, '접수번호'], [SH.P, '접수번호']].forEach(([name, col]) => { const sh = ss.getSheetByName(name); rows_(name).filter(r => fk.includes(String(r[col]))).map(r => r._row).sort((x, y) => y - x).forEach(r => { sh.deleteRow(r); k++; }); });
        writeTeams_(loadSubs_()); } finally { lock.releaseLock(); }
      return out({ ok: true, rows: k });
    }
    if (q.op === 'read') { const acad = String(q.acad || ''); const b = bundle_([acad], ''); return out({ ok: true, ms: Date.now() - t0, n: (b.subs || []).length }); }
    /* op=sub: 새 접수 1건 (교사 1 · 학생 3) */
    const i = +q.i || 0, acad = '가상몰림' + (i % 20) + '스즈키';
    let t = Date.now(); const all = loadSubs_(); const tRead = Date.now() - t;
    RC_MEMO = { adj: adjMap_(), t: teachers_(), s: rows_(SH.S), via: duesViaCamp_(), am: adminMap_(), famR: famRepAmt_() };
    let tw = Date.now(); const lock = lock_(); const wait = Date.now() - tw, tIn = Date.now(); let no = '', tWrite = 0, tTeam = 0;
    try {
      no = subNoNext_();
      const at = stamp_(), info = {}, picked = {}, ppl = [];
      [['t_ld' + t0 + i, '교사'], ['ld1', '학생'], ['ld2', '학생'], ['ld3', '학생']].forEach(([k, ty], j) => { picked[k] = true; info[k] = ty === '교사' ? { type: '교사', gender: '여', concert: '없음' } : { type: '학생', gender: '여', by: '2016', teacher: '몰림' + i, prog: '2권A ~ 헨델 부레', lessons: 0, concert: '없음' };
        ppl.push({ id: no + '_' + k, name: '몰림' + i + '-' + j, kind: ty, type: ty, inst: '바이올린', status: '정상', addAt: at, batch: 1, pay: '전', paidAmt: 0 }); });
      const sb = { no, acad, owner: '몰림' + i, fake: true, load: true, createdAt: at, date: at.slice(0, 10), email: '', rev: 1, reqId: 'ld' + t0 + '_' + i, form: { ri: 0, picked, info, extra: [], fam: [], room: {}, join: {}, ens: { on: false } }, ppl };
      recalc_(sb); sb.ppl.forEach(p => p.dues = 0); checkEns_(sb, all); teacherDup_(all, sb);
      t = Date.now(); writeSub_(sb, 'append'); tWrite = Date.now() - t;
    } finally { RC_MEMO = null; lock.releaseLock(); }
    const inLock = Date.now() - tIn; t = Date.now(); bundle_([acad], '몰림' + i); const tBundle = Date.now() - t;
    return out({ ok: true, no, wait, inLock, tRead, tWrite, tTeam, tBundle, total: Date.now() - t0 });
  } catch (x) { return out({ ok: false, msg: String(x && x.message || x), total: Date.now() - t0 }); }
}
/* ---------------- 제이폼 보조 창구 (11-28) ----------------
 *  제이폼 「2027 스즈키 겨울음악제」 폼 › Settings › Integrations › WebHooks 에 이 앱 주소 + ?jf=<설정 「제이폼 키」> 를 넣으면
 *  제출할 때마다 여기로 들어옴. 설정 「제이폼 폼 ID」 · 「제이폼 키」(12자 이상)가 맞을 때만 받음.
 *  · 「제이폼원본」: 제출 1건을 통째로(같은 제출ID 는 한 번만)
 *  · 「제이폼접수」: 참가자 한 사람 = 한 줄 + 회원 명단 맞춤 결과. 정식 접수(접수 · 참가자 탭)에는 넣지 않음 → 운영진이 확인한 뒤 올림
 *  질문 번호(qid)는 2026 여름 폼(251592009756462)을 복제한 그대로라 같음. 참가자 2 질문이 폼에 없으면 그 자리는 비어 있음 */
const JF_RAW = '제이폼원본', JF_ROWS = '제이폼접수';
const JF_RAW_HEAD = ['받은 때', '제출ID', '폼ID', '폼 이름', '총 금액', '참가자 수', 'JSON_1', 'JSON_2', 'JSON_3', 'JSON_4'];
const JF_HEAD = ['받은 때', '제출ID', '순서', '차수', '학원(폼)', '학원(캠프)', '작성자', '휴대전화', '이메일', '참가자 구분', '이름', '담당 교사', '악기', '나이', '성별',
  '권수', '진도', '희망 교수', '추가 레슨', '마스터클래스', '음악회', '음악회 곡', '제이폼 금액', '앙상블', '맞춤', '회원 번호', '이미 접수', '처리', '접수번호', '처리일', '메모', '회원 구분', '기본 레슨 안 받음', '이브닝 소요(분)', '음원 주소', '소속 학원 없음'];   /* 11-28 「회원 구분」 · 11-29 뒤 4칸은 나중에 생겨 맨 끝 */
/* 공통 질문 */
const JF_Q = { mtype: 966, round: 963, acad: 146, acadTyped: 80, writer: 78, email: 82, phone: 535, total: 569,
  ens: 560, ensGroup: 564, ensTime: 565, ensSongs: 566, ensVn: 754, ensVc: 758, ensEtc: 759, ensAcc: 755, ensVideo: 756 };
/* 참가자마다: kind 구분 · name 이름(1번만 따로) · info 정보표 · prog 진도표 · vn/vc 희망 교수 · xyn 추가 레슨 여부 · xn 횟수 · mc 마스터클래스 · con 음악회 · song 곡 · other 곡명 없을 때 · amt 금액 */
const JF_P = {
  1: { kind: 542, kind2: 967, name: 965, info: 597, prog: 598, vn: 544, vc: 545, xyn: 546, xn: 547, mc: 594, con: 548, song: 549, other: 550, amt: 775 },
  3: { kind: 835, info: 836, prog: 837, vn: 839, vc: 840, xyn: 841, xn: 842, mc: 843, con: 844, song: 845, other: 846, amt: 848 },
  4: { kind: 851, info: 852, prog: 853, vn: 855, vc: 856, xyn: 857, xn: 858, mc: 859, con: 860, song: 861, other: 862, amt: 864 },
  5: { kind: 867, info: 868, prog: 869, vn: 871, vc: 872, xyn: 873, xn: 874, mc: 875, con: 876, song: 877, other: 878, amt: 880 }
};
/* 6~10번(과 나중에 생길 2번)은 질문 제목 「N-1.참가자 구분」 … 순서로 찾음: 받은 원본에 제목이 없으므로 아래 표를 씀 (jfMapFill_) */
const JF_MORE = { 6: 883, 7: 899, 8: 915, 9: 931, 10: 947 };   /* N-1 참가자 구분 qid. 나머지는 +1 정보 · +2 진도 · +4 VN · +5 VC · +6 여부 · +7 횟수 · +8 MC · +9 음악회 · +10 곡 · +11 곡명 · +13 금액 */
function jfMap_() {
  const m = Object.assign({}, JF_P);
  Object.keys(JF_MORE).forEach(n => { const b = JF_MORE[n]; m[n] = { kind: b, info: b + 1, prog: b + 2, vn: b + 4, vc: b + 5, xyn: b + 6, xn: b + 7, mc: b + 8, con: b + 9, song: b + 10, other: b + 11, amt: b + 13 }; });
  return m;
}
/** 웹훅 받기 — doPost 맨 앞에서 부름. 늘 200 으로 짧게 답함 (제이폼은 답을 쓰지 않음) */
function jfIn_(e) {
  const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  const P = (e && e.parameter) || {};
  const key = String(setting_('제이폼 키') || ''), fid = String(setting_('제이폼 폼 ID') || '').replace(/\D/g, '');
  if (key.length < 12 || P.jf !== key) return out({ ok: false, msg: 'no' });
  if (fid && String(P.formID || '') !== fid) return out({ ok: false, msg: 'form' });
  let raw = {};
  try { raw = JSON.parse(P.rawRequest || '{}'); } catch (x) { raw = {}; }
  const sid = String(P.submissionID || raw.submission_id || raw.event_id || ('x' + Date.now()));
  const l = LockService.getScriptLock(), got = l.tryLock(25000);
  let res = null;
  try {
    ensureHead_(JF_RAW, JF_RAW_HEAD); ensureHead_(JF_ROWS, JF_HEAD);
    if (rows_(JF_RAW).some(r => String(r['제출ID']).replace(/^'/, '') === sid)) return out({ ok: true, dup: true });
    const people = jfParse2_(raw, P.formID) || jfParse_(raw), at = stamp_();
    const json = JSON.stringify({ formID: P.formID, formTitle: P.formTitle, raw });
    const ch = [0, 1, 2, 3].map(i => json.slice(i * 45000, (i + 1) * 45000));
    const sh = SpreadsheetApp.getActive().getSheetByName(JF_RAW);
    sh.appendRow([at, "'" + sid, "'" + String(P.formID || ''), String(P.formTitle || ''), jfTxt_(jfAns_(raw, JF_Q.total)), people.length].concat(ch));
    const M = jfMatchCtx_();
    const rows = people.map(p => jfRow_(at, sid, p, M));
    if (rows.length) { const s2 = SpreadsheetApp.getActive().getSheetByName(JF_ROWS); s2.getRange(s2.getLastRow() + 1, 1, rows.length, JF_HEAD.length).setNumberFormat('@').setValues(rows); }
    log_('제이폼', '제출 받음', sid + ' · ' + people.length + '명');
    res = { ok: true, n: people.length };
  } catch (x) {
    try { log_('제이폼', '받기 실패', sid + ' · ' + String(x && x.message || x).slice(0, 300)); } catch (y) {}
    return out({ ok: false, msg: 'err' });
  } finally { if (got) l.releaseLock(); }
  try { jfPromoteAll_(sid); } catch (x) { try { log_('제이폼', '옮기기 실패', sid + ' · ' + String(x && x.message || x).slice(0, 300)); } catch (y) {} }   /* 11-29 받은 뒤 바로 정식 접수로 */
  return out(res);
}
/** 웹훅이 multipart 로 와서 e.parameter 에 rawRequest 가 없으면 본문에서 직접 꺼냄 */
function jfParams_(e) {
  const P = Object.assign({}, (e && e.parameter) || {});
  if (P.rawRequest) return { parameter: P };
  const body = String((e && e.postData && e.postData.contents) || ''), ty = String((e && e.postData && e.postData.type) || '');
  const bm = ty.match(/boundary=([^;]+)/) || body.match(/^--([^\r\n]+)/);
  if (bm) body.split('--' + bm[1].replace(/^"|"$/g, '')).forEach(part => { const m = part.match(/name="([^"]+)"[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n([\s\S]*?)\r?\n?$/); if (m && !(m[1] in P)) P[m[1]] = m[2]; });
  else if (/^[\[{]/.test(body.trim())) { try { const o = JSON.parse(body); Object.keys(o).forEach(k => { if (!(k in P)) P[k] = typeof o[k] === 'string' ? o[k] : JSON.stringify(o[k]); }); } catch (x) {} }
  return { parameter: P };
}
/** rawRequest 에서 qid 로 답 찾기 (키 모양: q542_11542) */
function jfAns_(raw, qid) {
  const pre = 'q' + qid + '_'; const k = Object.keys(raw).find(x => x.indexOf(pre) === 0);
  return k === undefined ? '' : raw[k];
}
/** 답을 글자 칸 목록으로 펴기 (표 · 체크 · 전화 { full } · JSON 글자 모두) */
function jfCells_(v) {
  if (v === null || v === undefined) return [];
  if (typeof v === 'string') { const s = v.trim(); if (/^[\[{]/.test(s)) { try { return jfCells_(JSON.parse(s)); } catch (x) {} } return [s]; }
  if (typeof v === 'number' || typeof v === 'boolean') return [String(v)];
  if (Array.isArray(v)) return v.reduce((a, x) => a.concat(jfCells_(x)), []);
  if (v.full !== undefined) return [String(v.full)];
  return Object.keys(v).filter(k => !/^Orphan/.test(k)).reduce((a, k) => a.concat(jfCells_(v[k])), []);
}
/** 표 답을 칸 번호(colIds)로: { '0': 교사, '1': 이름, '14': 악기, '15': 나이, '18': 성별, '19': 권수, '20': 바이올린 진도, '21': 첼로 진도 } (11-28 실제 웹훅 모양) */
function jfCols_(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  let ids = v.colIds; try { if (typeof ids === 'string') ids = ids ? JSON.parse(ids) : null; } catch (x) { ids = null; }
  const row = jfRow1_(v); if (!Array.isArray(ids) || !ids.length) return null;
  const o = {}; ids.forEach((id, i) => o[String(id)] = String(row[i] || '').trim()); return o;
}
/** 표 답의 첫 줄을 칸 순서대로 (빈칸 자리 지킴) */
function jfRow1_(v) {
  if (typeof v === 'string') { const s = v.trim(); if (/^[\[{]/.test(s)) { try { v = JSON.parse(s); } catch (x) { return [s]; } } else return s ? [s] : []; }
  if (Array.isArray(v)) { if (v.length && Array.isArray(v[0])) return v[0].map(x => jfCells_(x).join(' ')); return v.map(x => jfCells_(x).join(' ')); }
  if (v && typeof v === 'object') { const k = Object.keys(v).filter(x => !/^Orphan|^colIds$|^rowIds$/.test(x))[0]; return k === undefined ? [] : jfRow1_(v[k]); }
  return [];
}
const jfTxt_ = v => jfCells_(v).filter(Boolean).join(', ');
/** 제출 1건 → 참가자 목록. 구분 · 이름이 모두 비면 없는 사람 */
function jfParse_(raw) {
  const M = jfMap_(), base = {
    round: jfTxt_(jfAns_(raw, JF_Q.round)), acad: jfTxt_(jfAns_(raw, JF_Q.acad)), acadTyped: jfTxt_(jfAns_(raw, JF_Q.acadTyped)),
    mtype: jfTxt_(jfAns_(raw, JF_Q.mtype)), writer: jfTxt_(jfAns_(raw, JF_Q.writer)), email: jfTxt_(jfAns_(raw, JF_Q.email)), phone: jfTxt_(jfAns_(raw, JF_Q.phone))
  };
  const ensOn = /예/.test(jfTxt_(jfAns_(raw, JF_Q.ens)));
  const ens = ensOn ? ['그룹 ' + jfTxt_(jfAns_(raw, JF_Q.ensGroup)), '시간 ' + jfTxt_(jfAns_(raw, JF_Q.ensTime)), '곡 ' + jfTxt_(jfAns_(raw, JF_Q.ensSongs)),
    '바이올린 ' + jfTxt_(jfAns_(raw, JF_Q.ensVn)), '첼로 ' + jfTxt_(jfAns_(raw, JF_Q.ensVc)), '기타 ' + jfTxt_(jfAns_(raw, JF_Q.ensEtc)), '반주 ' + jfTxt_(jfAns_(raw, JF_Q.ensAcc)), '영상 ' + jfTxt_(jfAns_(raw, JF_Q.ensVideo))].join(' · ') : '';
  const out = [];
  Object.keys(M).map(Number).sort((a, b) => a - b).forEach(n => {
    const q = M[n], g = id => jfAns_(raw, id);
    const kind = jfTxt_(g(q.kind)) || (q.kind2 ? jfTxt_(g(q.kind2)) : ''), info = jfRow1_(g(q.info));
    /* 1번 정보표: 교사명 · 악기 · 나이 · 성별 (이름은 1-2 따로) / 3번부터: 교사명 · 참가자이름 · 악기 · 나이 · 성별 */
    let teacher, name, inst, age, gender;
    if (q.name) { name = jfTxt_(g(q.name)); [teacher, inst, age, gender] = [info[0], info[1], info[2], info[3]]; if (!name && info.length >= 5) { name = info[1]; inst = info[2]; age = info[3]; gender = info[4]; } }
    else { [teacher, name, inst, age, gender] = [info[0], info[1], info[2], info[3], info[4]]; if (info.length === 4) { name = ''; [teacher, inst, age, gender] = info; } }
    const ci = jfCols_(g(q.info));
    if (ci) { teacher = ci['0'] || ''; inst = ci['14'] || ''; age = ci['15'] || ''; gender = ci['18'] || ''; if ('1' in ci) name = ci['1']; else if (q.name) name = jfTxt_(g(q.name)); }
    name = String(name || '').trim().replace(/\s+/g, ' ');
    if (!kind && !name) return;
    const cp = jfCols_(g(q.prog)), pr = cp ? [cp['19'] || '', cp['20'] || '', cp['21'] || ''] : jfRow1_(g(q.prog)), so = jfRow1_(g(q.song)), ot = jfRow1_(g(q.other));
    const prof = jfRow1_(g(q.vn)).concat(jfRow1_(g(q.vc))).filter(x => x && x !== '선호없음');
    const xyn = jfTxt_(g(q.xyn)), xn = jfTxt_(g(q.xn));
    out.push(Object.assign({}, base, {
      n, kind, name, teacher: String(teacher || '').trim(), inst: String(inst || '').trim(), age: String(age || '').trim(), gender: String(gender || '').trim(),
      book: pr[0] || '', prog: pr.slice(1).filter(Boolean).join(' / '), prof: prof.join(', '),
      extra: /예/.test(xyn) ? (xn || '예') : '', mc: jfTxt_(g(q.mc)), con: jfTxt_(g(q.con)),
      song: so.filter(Boolean).join(' / ') + (ot.filter(Boolean).length ? (so.filter(Boolean).length ? ' / ' : '') + ot.filter(Boolean).join(' ') : ''),
      amt: jfTxt_(g(q.amt)), ens: n === 1 ? ens : ''
    }));
  });
  return out;
}
/* ---------- 11-29 새 제이폼(보조 창구 신청서) — 질문 번호를 고정하지 않고 폼 화면의 질문 이름 · 순서로 읽음 ----------
 *  참가자 3~10 을 편집 화면에서 「복제」해 늘려도 그대로 읽히게. 공개 폼 HTML(form.jotform.com/폼ID)에서
 *  <li id="id_N" data-type=…> 순서와 label 글을 뽑아 「참가자 N · 참가자 구분 (회원)」부터 다음 참가자 전까지를 한 사람으로 봄.
 *  1시간 저장 · 못 읽으면 마지막으로 읽은 것(스크립트 속성) */
function jfLayout_(fid) {
  fid = String(fid || '').replace(/\D/g, ''); if (!fid) return null;
  const C = CacheService.getScriptCache(), ck = 'jfLay_' + fid; let j = C.get(ck);
  if (!j) {
    try {
      const h = UrlFetchApp.fetch('https://form.jotform.com/' + fid, { muteHttpExceptions: true }).getContentText('UTF-8');
      const lab = {}; h.replace(/id="label_(\d+)"[^>]*>([\s\S]*?)<\/label>/g, (m, id, t) => { lab[id] = t.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\s+/g, ' ').replace(/\*/g, '').trim(); return m; });
      const L = []; h.replace(/<li\b[^>]*>/g, tag => { const m = tag.match(/\bid="id_(\d+)"/); if (!m) return tag; const ty = (tag.match(/data-type="control_(\w+)"/) || [])[1] || ''; L.push([m[1], ty, lab[m[1]] || '']); return tag; });
      if (L.length > 5) { j = JSON.stringify(L); C.put(ck, j, 3600); try { PropertiesService.getScriptProperties().setProperty(ck, j); } catch (x) {} }
    } catch (x) {}
    if (!j) try { j = PropertiesService.getScriptProperties().getProperty(ck); } catch (x) {}
  }
  try { return j ? JSON.parse(j) : null; } catch (x) { return null; }
}
/** 한 사람 칸 이름 → 뜻 (위에서부터 먼저 맞는 것) */
const JF2_KEYS = [[/참가자 구분.*\(비회원\)/, 'kindG'], [/참가자 구분/, 'kind'], [/선호 교수\s*2/, 'p2'], [/선호 교수/, 'p1'], [/기본 개인레슨/, 'noBase'], [/음악회 신청 안/, 'noCon'],
  [/소요 시간/, 'dur'], [/음원/, 'video'], [/목록에 없는/, 'other'], [/마스터클래스 신청함/, 'mcOn'], [/마스터클래스/, 'mc'], [/다음 참가자/, 'more'], [/이름/, 'name'], [/성별/, 'gender'],
  [/나이/, 'age'], [/전공/, 'inst'], [/권수|진도/, 'book'], [/담당|선생님/, 'teacher'], [/추가 레슨/, 'les'], [/음악회/, 'con'], [/곡/, 'song']];
const JF2_TOP = [[/소속 학원이 없어요|학원 없이/, 'noAcad'], [/회원 구분/, 'mtype'], [/같이 가는 학원/, 'acadG'], [/소속 학원/, 'acad'], [/신청자 이름/, 'writer'], [/휴대전화/, 'phone'], [/이메일/, 'email']];
/* 보이는 이름 → 참가비표 이름 */
const JF2_KIND = { '그외 악기 안하는 동반가족': '회원의 그외 악기 안하는 동반가족', '15개월 미만(식당에서 식사하지 않는 유아)': '동반가족 중 15개월 미만', '비회원 15개월 미만(식당에서 식사하지 않는 유아)': '비회원 15개월 미만',
  /* 11-29 솔루션과 같은 이름 (보이는 이름 → 참가비표 이름) */
  '초급연수생': '연수생', '소속없는 중급교사': '교사', '소속없는 중급연수생': '교사', '교사 자녀 (악기)': '회원의 악기하는 자녀', '첫번째 보호자': '회원의 첫번째 보호자', '동반가족': '회원의 그외 악기 안하는 동반가족', '15개월 미만': '동반가족 중 15개월 미만' };
const JF2_ACAD = { '헬리오스스즈키': '헬리오스즈키' };   /* 제이폼 보기 오타 → 학원 이름 */
function jfParse2_(raw, fid) {
  const L = jfLayout_(fid); if (!L || !L.some(x => /회원 구분/.test(x[2]))) return null;
  const top = {}, parts = []; let cur = null;
  L.forEach(([id, ty, lab]) => {
    const m = lab.match(/참가자\s*(\d+)\s*·\s*참가자 구분\s*\(회원\)/);
    if (/소속 학원이 없어요|학원 없이/.test(lab)) { if (!top.noAcad) top.noAcad = id; return; }
    if (m) { cur = { n: +m[1], q: {} }; parts.push(cur); }
    if (cur) { const k = (JF2_KEYS.find(([re]) => re.test(lab)) || [])[1]; if (k && !cur.q[k]) cur.q[k] = id; return; }
    const k = (JF2_TOP.find(([re]) => re.test(lab)) || [])[1]; if (k && !top[k]) top[k] = id;
  });
  if (!parts.length) return null;
  const a = id => id ? jfAns_(raw, id) : '', t = id => jfTxt_(a(id)).trim(), on = id => !!t(id);
  const mtype = t(top.mtype), noAcad = on(top.noAcad), writer = t(top.writer);
  let acad = mtype === '비회원' ? t(top.acadG) : t(top.acad); if (mtype === '비회원' && acad === '없음') acad = '';
  if (noAcad && mtype !== '비회원') acad = writer ? writer + ' 클래스' : ''; acad = JF2_ACAD[acad] || acad;
  const base = { mtype, writer, phone: t(top.phone), email: t(top.email), acad, acadTyped: '', round: '', noAcad };
  const out = [];
  parts.sort((x, y) => x.n - y.n).forEach(P => {
    const q = P.q; let kind = t(q.kind) || t(q.kindG); kind = JF2_KIND[kind] || kind;
    const name = t(q.name).replace(/\s+/g, ' '); if (!kind && !name) return;
    const les = t(q.les), noCon = on(q.noCon), con = noCon ? '신청 안 함' : t(q.con), song = noCon ? '' : t(q.song), other = noCon ? '' : t(q.other);
    out.push(Object.assign({}, base, { n: P.n, kind, name, gender: t(q.gender), age: t(q.age), inst: t(q.inst), teacher: t(q.teacher), book: t(q.book), prog: '',
      prof: [t(q.p1), t(q.p2)].filter(x => x && x !== '선호 없음').join(', '), extra: /^(\d)회/.test(les) ? les.match(/^(\d)회/)[1] : '',
      noBase: on(q.noBase), con, song: song === '목록에 없는 곡' ? other : song, dur: con === '이브닝' ? t(q.dur) : '', video: con === '이브닝' ? t(q.video) : '',
      mc: on(q.mcOn) ? t(q.mc) : '', amt: '', ens: '' }));
  });
  return out;
}
/** 맞춰 보기에 쓸 명단 · 접수 (한 번만 읽음) */
function jfMatchCtx_() {
  const acads = {}; const add = a => { a = String(a || '').trim(); if (a) acads[jfKey_(a)] = a; };
  const st = rows_(SH.S), tc = teachers_();
  st.forEach(r => add(r['학원'])); tc.forEach(t => t.acads.forEach(add));
  const subs = loadSubs_().filter(x => !x.fake);
  return { acads, st, tc, subs };
}
/** 학원 이름 비교용: 「대전_초급바이올린」 → 지역 떼고 · 띄어쓰기 · 「스즈키」 빼고 */
function jfKey_(s) { return String(s || '').replace(/^[^_]{1,6}_/, '').replace(/\s|스즈키|음악학원|학원/g, '').toLowerCase(); }
/* 11-29 사용자: 서울초급 · 대전초급 = 초급연수생(Vn · Vc) 공동 학원 · 소속없는 중급 = 학원 소속 없는 중급연수생 공동 학원 · 이름 클래스 = 학원 없이 정식 레슨 */
const JF_VIRT = ['서울초급', '대전초급'];   /* 11-29 밤 사용자: 소속 없는 중급 = 교사 · 「소속 학원이 없어요」 → 이름 클래스 (공동 학원 「소속없는 중급」 없앰) */
/** 학원과 참가자격이 안 맞으면 「확인 필요 · 까닭」 (보호자 · 가족 · 학생은 그대로) */
function jfMismatch_(acad, p) {
  const k = String(p.kind || ''), ini = /초급/.test(acad);
  if (k === '연수생' && !/바이올린|첼로/.test(p.inst || '')) return '확인 필요 · 초급연수생은 Vn · Vc';
  if (k === '연수생' && !ini) return '확인 필요 · 초급연수생은 서울초급 · 대전초급';   /* 방배정 지역 구분 */
  if (ini && k === '교사') return '확인 필요 · 초급 학원은 초급연수생';
  return '';
}
function jfRow_(at, sid, p, M) {
  const typed = !p.acad && p.acadTyped, acad = M.acads[jfKey_(p.acad || p.acadTyped)] || (JF_VIRT.includes(p.acad) ? p.acad : '') || (p.noAcad ? p.acad : '');   /* 11-29 「소속 학원이 없어요」 = 신청자 이름 클래스 · 서울초급 · 대전초급 · 소속없는 중급 = 공동 학원 */
  const nm = String(p.name || '').replace(/\s/g, ''), isT = /교사|연수/.test(p.kind), isFam = /보호자|가족|아기|15개월/.test(p.kind);
  let match = '', id = '', dupNo = '';
  if (!acad) match = typed ? '학원 직접 입력' : '회원관리 학원 목록에 없음';
  else if (p.noAcad && !/^비회원/.test(p.kind)) match = '이름 클래스 (새 소속)';
  else if (!nm) match = '이름 없음';
  else if (/^비회원/.test(p.kind) || p.mtype === '비회원') match = '비회원';
  else if (jfMismatch_(acad, p)) match = jfMismatch_(acad, p);
  else if (isFam) match = '가족 (명단 없음)';
  else {
    const L = isT ? M.tc.filter(t => t.name.replace(/\s/g, '') === nm && (JF_VIRT.includes(acad) || t.acads.includes(acad))).map(t => t.id)   /* 공동 학원은 이름으로만 */
      : M.st.filter(r => String(r['학원']).trim() === acad && String(r['이름']).replace(/\s/g, '') === nm).map(r => String(r['고유번호'] || r['ID']));
    match = L.length === 1 ? '회원 번호 붙음' : L.length > 1 ? '동명이인 ' + L.length + '명' : '명단에 없음'; if (L.length === 1) id = L[0];
  }
  if (acad && nm) { const x = M.subs.find(sb => sb.acad === acad && sb.ppl.some(q => (q.status === '정상' || q.status === '취소요청') && String(q.name).replace(/\s/g, '') === nm)); if (x) dupNo = x.no; }
  return [at, sid, String(p.n), p.round, p.acad || p.acadTyped || '', acad, p.writer, p.phone, p.email, p.kind, p.name, p.teacher, p.inst, p.age, p.gender,
    p.book, p.prog, p.prof, p.extra, p.mc, p.con, p.song, p.amt, p.ens, match, id, dupNo, '대기', '', '', '', p.mtype || '', p.noBase ? '예' : '', p.dur || '', p.video || '', p.noAcad ? '예' : ''].map(v => String(v === undefined ? '' : v));
}
/* ---- 11-29 사용자: 제이폼 신청을 솔루션 정식 접수(접수 · 참가자 탭)로 자동으로 옮김 → 그 선생님(비회원은 보호자) 「내 신청 내역」에 보임 · 가족방은 솔루션에서 ----
 *  · 신청자 = 회원: 작성자 이름(동명이인이면 학원 · 휴대전화 뒷자리)으로 교사를 찾아 그 교사 접수로. 학원 = 「학원(캠프)」(이름 클래스 · 공동 학원 그대로)
 *  · 신청자 = 비회원: 이름 + 휴대전화로 비회원 접수자(보호자)를 찾거나 만들어 「비회원」 접수로 (같이 가는 학원 = w)
 *  · 학생: 그 학원 명단(이름, 동명이인은 나이)과 맞으면 명단 학생으로. 명단에 없으면 이름 클래스 · 공동 학원만 직접 추가, 그 밖은 「솔루션에서 직접 추가」
 *  · 교사(교사 · 연수생 · 소속없는 중급연수생): 회원 명단에서 이름으로. 가족(보호자 · 동반가족 · 15개월 미만)은 가족으로
 *  · 이미 접수된 사람은 「이미 신청돼 있어요」 · 학원과 자격이 안 맞는 줄(확인 필요)은 그대로 둠 · 차수 = 제이폼에서 받은 때
 *  · 「처리」가 대기 · 접수 시작 전 · 다시 옮기기 인 줄만 옮김 (5분 트리거에서도 다시 봄) · 접수 form.src = '제이폼', form.jf = 제출ID */
const JF_TCH = ['교사', '연수생', '소속없는 중급연수생'];
const JF_WAIT = ['대기', '접수 시작 전', '다시 옮기기'];
function jfPromoteAll_(onlySid) {
  const sh = SpreadsheetApp.getActive().getSheetByName(JF_ROWS); if (!sh || sh.getLastRow() < 2) return [];
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), c = n => head.indexOf(n);
  if (c('처리') < 0 || c('메모') < 0) return [];
  const V = sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues(), G = {}, order = [];
  V.forEach((r, i) => { const sid = String(r[c('제출ID')]).replace(/^'/, '').trim(); if (!sid || (onlySid && sid !== onlySid)) return; if (!JF_WAIT.includes(String(r[c('처리')]).trim())) return; if (!G[sid]) { G[sid] = []; order.push(sid); } G[sid].push({ i, r }); });
  const out = [];
  order.forEach(sid => {
    try { out.push(jfPromote_(sid, G[sid], c, sh)); }
    catch (e) { const m = String((e && e.message) || e); if (m === 'BUSY') return; try { log_('제이폼', '옮기기 실패', sid + ' · ' + m.slice(0, 200)); } catch (x) {} G[sid].forEach(x => jfMark_(sh, c, x.i, '확인 필요 · 옮기기 실패', '', m.slice(0, 200))); }
  });
  return out;
}
function jfMark_(sh, c, i, st, no, memo) { sh.getRange(i + 2, c('처리') + 1, 1, 4).setNumberFormat('@').setValues([[st, no || '', stamp_(), memo == null ? '' : memo]]); }
/** 비회원 접수자: 같은 휴대전화로 이미 있으면 그 접수자, 없으면 guestLogin 과 같은 규칙으로 만들어 「비회원」 탭에 적음 */
function jfGuestOwner_(nm, ph) {
  const g = guestByPhone_(ph); if (g) return g.owner;
  let owner = nm + '(' + ph.slice(-4) + ')';
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(GUEST_SH);
  const head = ['접수자', '이름', '휴대전화', '처음', '마지막'];
  if (!sh) { sh = ss.insertSheet(GUEST_SH); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('C:C').setNumberFormat('@'); }
  if (rows_(GUEST_SH).some(x => String(x['접수자']) === owner)) owner = nm + '(' + ph.slice(-4) + '-' + ph.slice(-8, -4) + ')';
  sh.appendRow([owner, nm, "'" + ph.replace(/(\d{3})(\d{3,4})(\d{4})/, '$1-$2-$3'), stamp_(), stamp_()]);
  return owner;
}
function jfPromote_(sid, L, c, sh) {
  const g = (r, k) => String(r[c(k)] == null ? '' : r[c(k)]).replace(/^'/, '').trim(), r0 = L[0].r, nm = s => String(s || '').replace(/\s/g, '');
  const markAll = (st, memo) => { L.forEach(x => jfMark_(sh, c, x.i, st, '', memo)); return { sid, st }; };
  if (regPre_()) return markAll('접수 시작 전', '접수 시작일에 자동으로 옮겨요');
  { const d = regShut_(); if (d && (g(r0, '받은 때') || stamp_()).slice(0, 10) > d) return markAll('접수 마감 뒤', '접수 마감 뒤에 들어온 신청이라 옮기지 않음'); }   /* 01-01 */
  const at = g(r0, '받은 때') || stamp_(), writer = g(r0, '작성자').replace(/\s+/g, ' '), ph = g(r0, '휴대전화').replace(/\D/g, ''), email = g(r0, '이메일');
  const guest = g(r0, '회원 구분') === '비회원' || L.every(x => /^비회원/.test(g(x.r, '참가자 구분')));
  let acad = g(r0, '학원(캠프)');
  const tc = teachers_(), st = rows_(SH.S), all = loadSubs_().filter(x => !x.fake);
  let owner = '', oacad = acad;
  if (guest) {
    if (!/^01\d{8,9}$/.test(ph) || writer.length < 2) return markAll('확인 필요 · 비회원 신청자 이름 · 휴대전화', '');
    owner = jfGuestOwner_(writer, ph); oacad = GUEST_ACAD;
  } else {
    if (!acad) return markAll('확인 필요 · 학원 못 찾음', '');
    let T = tc.filter(t => nm(t.name) === nm(writer));
    if (T.length > 1) { const a = T.filter(t => t.acads.includes(acad)); if (a.length) T = a; }
    if (T.length > 1 && ph.length >= 4) { const p = T.filter(t => t.p4 && ph.slice(-4) === t.p4.slice(-4)); if (p.length) T = p; }
    if (T.length !== 1) return markAll(T.length ? '확인 필요 · 신청한 선생님 동명이인' : '확인 필요 · 신청한 선생님이 회원 명단에 없음', writer);
    owner = T[0].name;
    if (/클래스$/.test(acad) && nm(acad) === nm(writer + '클래스')) acad = owner + ' 클래스';
    oacad = acad;
  }
  const cls = /클래스$/.test(oacad) || JF_VIRT.includes(oacad), C = camp_(), CONSN = C.cons || [], SL = (() => { const o = songList_() || {}; return [].concat(...Object.values(o)); })();
  const takenT = {}, takenS = {}, takenN = {};
  all.forEach(x => x.ppl.forEach(p => { if (!(p.status === '정상' || p.status === '취소요청')) return; const k = String(p.id).slice(String(x.no).length + 1);
    if (/^t_/.test(k)) takenT[k] = x.no;
    if (x.acad === oacad && (oacad !== GUEST_ACAD || x.owner === owner)) { if (p.kind !== '가족' && !/^t_/.test(k)) takenS[k] = x.no; takenN[nm(p.name)] = x.no; } }));
  const ts = Date.now(), F = { picked: {}, extra: [], fam: [], info: {}, room: {}, join: {}, ens: {}, note: null, ri: 0, src: '제이폼', jf: sid };
  const ppl = [], done = [], yr = +String(at).slice(0, 4) || new Date().getFullYear();
  L.forEach((x, ix) => {
    const r = x.r, kind0 = g(r, '참가자 구분'), kind = guest && !/^비회원/.test(kind0) ? '비회원 ' + (/보호자/.test(kind0) ? '보호자' : /15개월/.test(kind0) ? '15개월 미만' : /동반가족/.test(kind0) ? '동반가족' : '학생') : kind0, name = g(r, '이름').replace(/\s+/g, ' '), mt = g(r, '맞춤');
    if (!name) { done.push([x, '확인 필요 · 이름 없음', '', '']); return; }
    if (/^확인 필요/.test(mt)) { done.push([x, mt, '', '']); return; }
    const isT = JF_TCH.includes(kind), np = /보호자|동반가족|15개월/.test(kind), age = +g(r, '나이') || 0;
    let key = '', dup = '', how = '';
    if (isT && !guest) {
      let T = tc.filter(t => nm(t.name) === nm(name)); if (T.length > 1) { const a = T.filter(t => t.acads.includes(oacad)); if (a.length) T = a; }
      if (T.length > 1 && nm(name) === nm(owner)) { const o = T.filter(t => t.name === owner); if (o.length === 1) T = o; }
      if (T.length !== 1) { done.push([x, T.length ? '확인 필요 · 교사 동명이인' : '확인 필요 · 교사가 회원 명단에 없음', '', '']); return; }
      key = 't_' + T[0].id; dup = takenT[key] || '';
    } else if (!np && !guest) {
      let S = st.filter(s => String(s['학원']).trim() === oacad && nm(s['이름']) === nm(name) && s['ID']);
      if (S.length > 1 && age) { const by = yr - age; const b = S.filter(s => Math.abs((+s['출생연도'] || 0) - by) <= 1); if (b.length) S = b; }
      if (S.length > 1) { done.push([x, '확인 필요 · 학생 동명이인 ' + S.length + '명', '', '']); return; }
      if (S.length === 1) { key = String(S[0]['ID']); dup = takenS[key] || ''; how = 'ros'; }
      else if (cls) { dup = takenN[nm(name)] || ''; }
      else { done.push([x, '확인 필요 · 명단에 없음 · 솔루션에서 직접 추가', '', '학원 명단에 없는 학생은 선생님이 솔루션 「캠프 신청하기」에서 직접 추가해요']); return; }
    } else dup = takenN[nm(name)] || '';
    if (dup) { done.push([x, '이미 신청돼 있어요', dup, '']); return; }
    if (!key) key = (np ? 'f' : isT ? 't_n' : 'x') + ts + ix;
    takenN[nm(name)] = 'this'; if (/^t_/.test(key)) takenT[key] = 'this'; else if (!np) takenS[key] = 'this';
    const inst = np ? '' : g(r, '악기'), by = age ? String(yr - age) : (how === 'ros' ? String((st.find(s => String(s['ID']) === key) || {})['출생연도'] || '') : '');
    const P = g(r, '희망 교수').split(/\s*,\s*/).filter(Boolean).map(s => { const m = s.match(/^(.+?)\s*\((.+?)\)$/); return m ? m[1].trim() + ' · ' + m[2].trim() : s; });
    const mc0 = g(r, '마스터클래스'), mcN = mc0 ? ([...mc0.matchAll(/(?:^|\)\s*,?\s*)([^()]+?)\s*\(/g)].map(m => m[1].replace(/^,\s*/, '').trim()).filter(Boolean)) : []; if (mc0 && !mcN.length && !/신청 안|없음/.test(mc0)) mcN.push(mc0);
    const c0 = g(r, '음악회'), c1 = c0.replace(/\s*음악회$/, ''); const con = [c0, c1, c1 + ' 음악회'].find(x => x && CONSN.includes(x)) || '없음';   /* 음악회 이름이 「오후」든 「오후 음악회」든 */
    const song0 = g(r, '음악회 곡'), isList = con !== '없음' && SL.includes(song0), noBase = g(r, '기본 레슨 안 받음') === '예';
    const info = { by, man: age ? String(age) : '', gender: /^여/.test(g(r, '성별')) ? '여' : /^남/.test(g(r, '성별')) ? '남' : '', teacher: guest ? '' : g(r, '담당 교사'), type: kind,
      prog: g(r, '권수') || g(r, '진도'), pref: !!P[0], p1: P[0] || '', p2: P[1] || '', lessons: noBase ? 0 : (+g(r, '추가 레슨') || 0), noBase, mc: np || isT ? [] : mcN,
      move: '', concert: np ? '없음' : con, song: isList ? song0 : '', other: con !== '없음' && !isList && !!song0, oc: '', ot: con !== '없음' && !isList ? song0 : '',
      dur: con !== '없음' ? g(r, '이브닝 소요(분)') : '', video: con !== '없음' ? g(r, '음원 주소') : '' };
    if (guest) info.w = g(r, '학원(캠프)') || g(r, '학원(폼)') || '없음';
    F.info[key] = info;
    if (how === 'ros' || /^t_\d|^t_[A-Z]/.test(key)) F.picked[key] = true;
    else if (np) F.fam.push({ id: key, name, type: kind, link: '' });
    else { const e = { id: key, name, birth: by, inst, start: '-', teacher: info.teacher }; if (isT) e.t = 1; if (guest) e.w = info.w; F.extra.push(e); }
    ppl.push({ x, p: { id: key, name, dtag: '', inst, kind: isT ? '교사' : np ? '가족' : '학생', type: kind, fee: 0, lesson: 0, dues: 0, room: 0, status: '정상', pay: '전', paidAmt: 0, batch: 1, addAt: at } });
  });
  if (!ppl.length) { done.forEach(([x, s, no, m]) => jfMark_(sh, c, x.i, s, no, m)); return { sid, n: 0 }; }
  const sb = { no: '', owner, acad: oacad, round: '', date: String(at).slice(0, 10), ppl: ppl.map(o => o.p), form: F, rev: 1 };
  if (guest) sb.contact = ph.replace(/(\d{3})(\d{3,4})(\d{4})/, '$1-$2-$3');
  if (email) sb.email = email;
  let mcNote = '';
  const t0 = Date.parse(String(at).replace(' ', 'T') + '+09:00');
  RC_MEMO = { adj: adjMap_(), t: tc, s: st, via: duesViaCamp_(), am: adminMap_(), famR: famRepAmt_() };
  const lock = lock_();
  try {
    NOW_AT = t0 && t0 <= Date.now() ? new Date(t0) : null;   /* 차수 = 제이폼에서 받은 때 */
    const no = subNoNext_(); sb.no = no; sb.createdAt = at;
    sb.ppl.forEach(p => { p.id = no + '_' + p.id; });
    recalc_(sb);
    try { mcCapChk_(loadSubs_(), [sb]); } catch (e) { Object.keys(F.info).forEach(k => { F.info[k].mc = []; }); recalc_(sb); mcNote = '마스터클래스 마감 · 빼고 옮김'; }
    writeSub_(sb, 'append');
  } finally { NOW_AT = null; RC_MEMO = null; lock.releaseLock(); }
  ppl.forEach(o => jfMark_(sh, c, o.x.i, '옮김', sb.no, mcNote));
  done.forEach(([x, s, no, m]) => jfMark_(sh, c, x.i, s, no, m));
  log_('제이폼', '접수로 옮김', sid + ' → ' + sb.no + ' · ' + owner + ' · ' + oacad + ' · ' + ppl.length + '명');
  return { sid, no: sb.no, n: ppl.length };
}
/* ---- 11-29 사용자: 옮겨지지 않은 제이폼 신청은 그 선생님(비회원은 보호자) 「내 신청 내역」 위에 「확인 중」으로 · 관리자 「제이폼」 탭에서 다시 옮기기 · 넘기기 ---- */
const JF_DONE = ['옮김', '이미 신청돼 있어요', '넘김'];
function jfUserMsg_(s) { s = String(s || ''); return /명단에 없음/.test(s) ? '학원 명단에 없어요 · 「캠프 신청하기」에서 직접 추가해 주세요' : s === '접수 시작 전' ? '접수 시작일에 자동으로 들어가요' : (s === '대기' || s === '다시 옮기기') ? '들어가는 중이에요' : '협회가 확인하고 있어요'; }
function jfWaitFor_(owner) {
  if (!owner) return [];
  let R = []; try { R = rows_(JF_ROWS); } catch (e) { return []; } if (!R.length) return [];
  const nm = s => String(s || '').replace(/\s/g, ''), g = String(owner).match(/^(.*)\((\d{4})(?:-\d{4})?\)$/);
  return R.filter(r => { const st = String(r['처리'] || '').trim(); if (!st || JF_DONE.includes(st)) return false;
      if (g) return String(r['회원 구분']) === '비회원' && nm(r['작성자']) === nm(g[1]) && String(r['휴대전화']).replace(/\D/g, '').slice(-4) === g[2];
      return String(r['회원 구분']) !== '비회원' && nm(r['작성자']) === nm(owner); })
    .map(r => ({ at: String(r['받은 때']).slice(0, 16), acad: String(r['학원(캠프)'] || r['학원(폼)'] || ''), name: String(r['이름']), kind: String(r['참가자 구분']), inst: String(r['악기'] || ''), msg: jfUserMsg_(r['처리']) }));
}
/** 관리자 「제이폼」: 제이폼접수 줄 전부 (제출마다 화면이 묶음) */
function adminJfList(token) {
  see_(adm_(token), ['subs']);
  let R = []; try { R = rows_(JF_ROWS); } catch (e) { R = []; }
  return R.map(r => ({ sid: String(r['제출ID']).replace(/^'/, ''), at: String(r['받은 때']).slice(0, 16), n: String(r['순서']), acadF: String(r['학원(폼)'] || ''), acad: String(r['학원(캠프)'] || ''), writer: String(r['작성자'] || ''),
    ph4: String(r['휴대전화'] || '').replace(/\D/g, '').slice(-4), mtype: String(r['회원 구분'] || ''), kind: String(r['참가자 구분'] || ''), name: String(r['이름'] || ''), inst: String(r['악기'] || ''), age: String(r['나이'] || ''),
    teacher: String(r['담당 교사'] || ''), match: String(r['맞춤'] || ''), st: String(r['처리'] || ''), no: String(r['접수번호'] || ''), stAt: String(r['처리일'] || '').slice(0, 16), memo: String(r['메모'] || '') }));
}
/** 관리자: 한 제출에서 아직 안 옮긴 줄을 다시 옮기기(op 'retry') · 처리 끝으로 넘기기(op 'skip') */
function adminJfAct(token, sid, op) {
  const a = adm_(token); need_(a, ['subs']); sid = String(sid || '');
  const sh = SpreadsheetApp.getActive().getSheetByName(JF_ROWS); if (!sh || !sid) return adminJfList(token);
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), c = n => head.indexOf(n);
  const V = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), head.length).getValues();
  V.forEach((r, i) => { if (String(r[c('제출ID')]).replace(/^'/, '').trim() !== sid) return; const st = String(r[c('처리')]).trim(); if (JF_DONE.includes(st)) return;
    jfMark_(sh, c, i, op === 'skip' ? '넘김' : '다시 옮기기', '', op === 'skip' ? '관리자가 처리 끝으로 넘김 · ' + (a.name || '총관리자') : ''); });
  log_(a.name || '관리자', op === 'skip' ? '제이폼 넘김' : '제이폼 다시 옮기기', sid);
  if (op !== 'skip') jfPromoteAll_(sid);
  return adminJfList(token);
}
/** 화면 코드가 길어서 App1, App2 … 파일로 나눠 둠 → Index.html 이 붙여서 보냄 */
function include(name) { return HtmlService.createTemplateFromFile(name).getRawContent(); }   // App1~5는 자바스크립트라 HTML 검사 없이 그대로 붙임

/* ---------------- 처음 설정 ---------------- */
function setup() {
  const ss = SpreadsheetApp.getActive();
  const mk = (name, head) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) { sh.appendRow(head); sh.setFrozenRows(1); sh.getRange(1, 1, 1, head.length).setFontWeight('bold'); }
    return sh;
  };
  const shT = mk(SH.T, ['ID', '이름', '직급', '악기', '휴대전화 뒤 4자리', '소속 학원', '회비 납부일', '연회비', '상태']);
  const shS = mk(SH.S, ['ID', '고유번호', '이름', '구분 표시', '학원', '악기', '출생연도', '담당 교사', '회비 납부일']);
  mk(SH.SUB, SUB_HEAD);
  const shP = mk(SH.P, P_HEAD);
  mk(SH.RP, RP_HEAD);
  mk(SH.CX, CX_HEAD);
  setupAdmin_();
  mk(SH.ENS, ['대표 접수번호', '팀 이름', '대표 학원', '함께하는 학원', '곡1 작곡가', '곡1 곡명', '곡1 원어', '곡1 반주', '곡1 영상', '곡2 작곡가', '곡2 곡명', '곡2 원어', '곡2 반주', '곡2 영상', '연주시간']);
  mk(SH.LOG, ['일시', '누가', '무엇', '내용']);
  // 운영진 칸 색
  const c0 = P_HEAD.indexOf(ADMIN_COLS[0]) + 1;
  shP.getRange(1, c0, 1, ADMIN_COLS.length).setBackground('#fff2cc');

  // 마포스즈키 명단 (시험용) — 이미 있으면 다시 넣지 않음
  if (shT.getLastRow() < 2) {
    const rows = MAPO.teachers.map((t, i) => ['M' + (i + 1), t.name, t.role || '강사', t.inst, "'" + t.p4, [MAPO.acad].concat(t.extra || []).join(', '),
      MAPO.paid[t.name] || '', t.role === '원장' ? 500000 : 300000, '승인']);
    shT.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
  if (shS.getLastRow() < 2) {
    const rows = MAPO.students.map(([raw, inst], i) => {
      const m = String(raw).match(/^(.*?)\s*\(([^)]*)\)$/);
      const name = m ? m[1] : raw, tag = m ? m[2].replace(/[A-Za-z]+$/, '') : '';   // (남A)(남B)의 A·B는 쓰지 않음
      return ['S' + (i + 1), 'S' + String(i + 1).padStart(4, '0'), name, tag, MAPO.acad, inst, '', '', '2026-04-01'];
    });
    shS.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
  log_('설정', 'setup', '시트 준비 완료');
  return '준비 완료';
}

/* ---------------- 잠금 ---------------- */
/** 동시에 몰릴 때: 30초 기다려도 못 잡으면 'BUSY' → 화면이 잠시 뒤 자동으로 다시 보냄 */
function lock_() { const l = LockService.getScriptLock(); if (!l.tryLock(30000)) throw new Error('BUSY'); return l; }

/* ---------------- 로그인 ---------------- */
const bare_ = s => String(s || '').replace(/[A-Za-z\s]+$/, '').replace(/\s/g, '');
/* 11-23 마감 · 차수 판정은 「누른 시각」: 접수 저장 동안 NOW_AT = 화면에서 누른 시각(서버 시각보다 늦지 않고 10분 안) → 줄 서다 자정을 넘겨도 누른 날 기준 */
let NOW_AT = null;
const nowD_ = () => NOW_AT || new Date();
function pressAt_(v) { const n = new Date(), t = Date.parse(String(v || '')); NOW_AT = (t && t <= n.getTime() && n.getTime() - t < 10 * 60 * 1000) ? new Date(t) : n; }
const today_ = () => Utilities.formatDate(nowD_(), TZ, 'yyyy-MM-dd');
const stamp_ = () => Utilities.formatDate(nowD_(), TZ, 'yyyy-MM-dd HH:mm:ss');

function rows_(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  const h = v[0];
  return v.slice(1).map((r, i) => { const o = { _row: i + 2 }; h.forEach((k, j) => o[k] = r[j]); return o; });
}
const dstr_ = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v || '');

function teachers_() {
  return rows_(SH.T).filter(r => r['ID']).map(r => ({
    id: String(r['ID']), name: String(r['이름']), role: String(r['직급'] || '강사'), inst: String(r['악기'] || ''),
    p4: String(r['휴대전화 뒤 4자리'] || '').replace(/\D/g, ''), acads: String(r['소속 학원'] || '').split(',').map(s => s.trim()).filter(Boolean),
    paidDate: dstr_(r['회비 납부일']), dueAmt: +r['연회비'] || 0, state: String(r['상태'] || '승인'), kind: String(r['회원구분'] || ''),
    acct: String(r['계좌'] || '') === '있음', rrn: String(r['주민번호'] || '') === '있음', inc: String(r['소득구분'] || '')
  }));
}

/** 이름 + 휴대전화로 로그인 (시험 기간: 명단의 휴대전화 뒤 4자리와 비교) */
/* ---------------- 회원관리 계정 로그인 (10-28) ----------------
 * 회원관리 시트 「계정」 탭(이메일 · 교사ID · 비번해시 · 솔트 · 상태)을 읽어 회원관리와 같은 방식(솔트 + SHA-256 5,000번)으로 확인.
 * 맞으면 그 교사ID 로 명단_교사(회원관리에서 맞춘 것)에서 선생님을 찾음. 비밀번호는 캠프에 저장하지 않음. */
/** 12-01 사용자: 접수관리에 교사 회원가입 여부 — 회원관리 「계정」 탭의 교사ID (탈퇴 뺌) */
let JOINED_MEMO = null;
function joinedTids_() { if (JOINED_MEMO && Date.now() - JOINED_MEMO.t < 20000) return JOINED_MEMO.v; const v = joinedTids0_(); JOINED_MEMO = { t: Date.now(), v }; return v; }
function joinedTids0_() { const mid = memberSheetId_(); if (!mid) return null; const sh = SpreadsheetApp.openById(mid).getSheetByName('계정'); if (!sh) return null;
  const v = sh.getDataRange().getDisplayValues(), h = (v.shift() || []).map(String), ti = h.indexOf('교사ID'), si = h.indexOf('상태'); if (ti < 0) return null;
  const P = new Set(pendTids_()); return [...new Set(v.filter(r => r[ti] && (si < 0 || r[si] === '사용')).map(r => String(r[ti])).filter(t => !P.has(t)))]; }   /* 12-01 사용자: 협회 승인 전 새 회원(바로 열린 계정)도 가입 전으로 봄 */
/** 12-01 회원관리 「요청」 탭에서 협회 확인을 기다리는 새 회원의 교사ID (명단에 없던 새 회원은 가입 즉시 계정이 열리지만 승인 전엔 캠프 신청 못 함) */
let PEND_MEMO = null;
function pendTids_() { if (PEND_MEMO && Date.now() - PEND_MEMO.t < 20000) return PEND_MEMO.v; let v = []; try { const mid = memberSheetId_(); const sh = mid && SpreadsheetApp.openById(mid).getSheetByName('요청'); if (sh) { const d = sh.getDataRange().getDisplayValues(), h = (d.shift() || []).map(String), ki = h.indexOf('종류'), ti = h.indexOf('교사ID'), si = h.indexOf('상태'); if (ki >= 0 && ti >= 0 && si >= 0) v = [...new Set(d.filter(r => r[si] === '대기' && r[ki] === '새 회원' && r[ti]).map(r => String(r[ti])))]; } } catch (e) { v = []; } PEND_MEMO = { t: Date.now(), v }; return v; }   /* 12-01 사용자: 승인 대기 · 반려 · 탈퇴 계정은 가입으로 안 침 (승인된 「사용」만) */
/** 12-01 이 교사의 회원관리 계정이 승인 대기인지 (이름 + 휴대전화 로그인 막기) */
function acctWait_(tid) { try { const mid = memberSheetId_(); if (!mid || !tid) return false; const sh = SpreadsheetApp.openById(mid).getSheetByName('계정'); if (!sh) return false;
  const v = sh.getDataRange().getDisplayValues(), h = (v.shift() || []).map(String), ti = h.indexOf('교사ID'), si = h.indexOf('상태'); if (ti < 0 || si < 0) return false;
  const A = v.filter(r => String(r[ti]) === String(tid)).map(r => r[si]); return (!A.includes('사용') && A.includes('대기')) || pendTids_().includes(String(tid)); } catch (e) { return false; } }
function memberSheetId_() { const v = setting_('회원관리 시트'); const m = v.match(/\/d\/([a-zA-Z0-9_-]{20,})/); return m ? m[1] : (/^[a-zA-Z0-9_-]{20,}$/.test(v) ? v : ''); }
/** 로그인 방식: 'pw' = 이메일 · 비밀번호만, 'both' = 둘 다(가입 전 선생님은 이름 + 휴대전화), '' = 이름 + 휴대전화만 (10-31) */
function loginMode_() { if (!memberSheetId_()) return ''; const v = setting_('로그인 방식'); return v === '이름+휴대전화' ? '' : v === '회원관리 계정' ? 'pw' : 'both'; }
function pwMode_() { return loginMode_() === 'pw'; }
function mHash_(pw, salt) { let h = salt + '|' + pw; for (let i = 0; i < 5000; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8)); return 'S256x5000$' + h; }
function acctCheck_(email, pw) {
  email = String(email || '').trim().toLowerCase(); pw = String(pw || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !pw) throw new Error('이메일과 비밀번호를 넣어 주세요.');
  const C = CacheService.getScriptCache(), k = 'cl_' + email, n = +(C.get(k) || 0);
  if (n >= 10) throw new Error('로그인을 여러 번 실패했어요. 15분 뒤 다시 해 주세요.');
  const sh = SpreadsheetApp.openById(memberSheetId_()).getSheetByName('계정'); if (!sh) throw new Error('회원관리 계정 표를 찾지 못했어요. 운영진에게 알려 주세요.');
  const v = sh.getDataRange().getDisplayValues(), h = v[0], ix = x => h.indexOf(x);
  const L = v.slice(1).filter(r => String(r[ix('이메일')]).trim().toLowerCase() === email), a = L.filter(r => r[ix('상태')] !== '반려').pop() || L.pop();
  if (!a || mHash_(pw, a[ix('솔트')]) !== a[ix('비번해시')]) { C.put(k, String(n + 1), 900); throw new Error('이메일이나 비밀번호가 맞지 않아요. 회원관리(선생님 회원)에서 만든 이메일 · 비밀번호로 들어가요.'); }
  if (a[ix('상태')] === '대기') throw new Error('협회가 회원 가입을 확인하는 중이에요. 확인되면 이메일로 알려 드려요.');
  if (a[ix('상태')] !== '사용' || !a[ix('교사ID')]) throw new Error('사용할 수 없는 계정이에요. 협회에 문의해 주세요.');
  C.remove(k);
  const t = teachers_().find(x => x.id === String(a[ix('교사ID')]));
  if (!t) throw new Error('캠프 회원 명단에 아직 선생님이 없어요(회원관리에서 막 바뀌었다면 5분 뒤 다시 해 주세요). 계속 안 되면 운영진에게 알려 주세요.');
  return t;
}
function authCheckPw(email, pw, staff) {
  try { const t = acctCheck_(email, pw); staffOk_(t, staff); if (pendTids_().includes(String(t.id))) throw new Error('협회가 회원 가입을 확인하는 중이에요. 확인되면 캠프 신청을 할 수 있어요.'); const subs = loadSubs_().filter(x => x.owner === t.name); return { ok: true, name: t.name, subs: subs.map(x => x.no), fresh: !subs.length }; }
  catch (e) { return { ok: false, msg: e.message }; }
}
function loginPw(email, pw, consent, staff) {
  let t; try { t = acctCheck_(email, pw); staffOk_(t, staff); } catch (e) { return { ok: false, msg: e.message }; }
  if (pendTids_().includes(String(t.id))) return { ok: false, msg: '협회가 회원 가입을 확인하는 중이에요. 확인되면 이메일로 알려 드려요. 그 뒤 캠프 신청을 할 수 있어요.' };   /* 12-01 사용자: 승인 전 새 회원은 캠프 막음 */
  return loginT_(t, consent);
}
function login(name, phone, consent) {
  const ph = String(phone || '').replace(/\D/g, '');
  const nm = bare_(name);
  /* STG 시험 버튼(설정 「테스트 로그인」 = 이름/휴대전화)은 비밀번호 방식이어도 들어감 (11-02) */
  let tl = ''; try { tl = String(setting_('테스트 로그인') || ''); } catch (e) {}
  const isTest = !!tl && bare_(tl.split('/')[0]) === nm && String(tl.split('/')[1] || '').replace(/\D/g, '') === ph;
  if (pwMode_() && !isTest) return { ok: false, msg: '이메일 · 비밀번호로 로그인해 주세요. 화면을 새로 고쳐 주세요.' };
  if (!nm || ph.length < 10) return { ok: false, msg: '이름과 휴대전화를 모두 넣어 주세요.' };
  const t = teachers_().find(x => bare_(x.name) === nm && x.p4 && ph.endsWith(x.p4));
  if (!t) return { ok: false, msg: '회원 명단의 이름·휴대전화와 맞지 않아요.' };
  if (!isTest && acctWait_(t.id)) return { ok: false, msg: '회원 가입 승인 대기 중이에요. 협회가 확인하면 이메일로 알려 드려요. 승인 뒤 이메일 · 비밀번호로 로그인해 주세요.' };   /* 12-01 사용자: 승인 대기면 이름 + 휴대전화로도 못 들어옴 */
  return loginT_(t, consent);
}
/** STG 시험 (11-12): 설정 「테스트 선생님」(쉼표로 이름 여럿)에 있는 선생님으로 비밀번호 없이 들어감. 「테스트 로그인」이 있는 STG에서만 */
function testLogin(name, consent) {
  let tl = '', tn = ''; try { tl = String(setting_('테스트 로그인') || '').trim(); tn = String(setting_('테스트 선생님') || ''); } catch (e) {}
  const nm = bare_(name);
  if (!tl || !nm || !tn.split(/[,\n]/).map(bare_).includes(nm)) return { ok: false, msg: 'STG 시험 선생님이 아니에요.' };
  const t = teachers_().find(x => bare_(x.name) === nm);
  if (!t) return { ok: false, msg: nm + ' 선생님이 캠프 명단에 없어요.' };
  return loginT_(t, consent);
}
/** 접수 전(11-12): 이름 · 휴대전화로 회원가입이 되어 있는지만 알려 줌 (아무것도 저장 안 함, 번호마다 10분에 8번까지)
 *  → { ok, st: 'ready'(가입 · 사용) | 'wait'(승인 대기) | 'nosignup'(명단에 있음 · 가입 전) | 'none'(명단에 없음) } */
function signupCheck(name, phone) {
  const nm = bare_(name), ph = String(phone || '').replace(/\D/g, '');
  if (!nm || !/^01\d{8,9}$/.test(ph)) return { ok: false, msg: '이름과 휴대전화를 확인해 주세요.' };
  const C = CacheService.getScriptCache(), k = 'sg_' + ph, n = +(C.get(k) || 0);
  if (n >= 8) return { ok: false, msg: '여러 번 확인했어요. 10분 뒤 다시 해 주세요.' };
  C.put(k, String(n + 1), 600);
  const mid = memberSheetId_();
  if (mid) {
    try {
      const ss = SpreadsheetApp.openById(mid), tv = ss.getSheetByName('교사').getDataRange().getDisplayValues(), th = tv[0];
      const iI = th.indexOf('교사ID'), iN = th.indexOf('이름'), iP = th.indexOf('휴대전화'), iS = th.indexOf('상태');
      const T = tv.slice(1).filter(r => r[iI] && bare_(r[iN]) === nm && String(r[iP]).replace(/\D/g, '') === ph && r[iS] !== '삭제');
      if (!T.length) return { ok: true, st: 'none' };
      const av = ss.getSheetByName('계정').getDataRange().getDisplayValues(), ah = av[0], aT = ah.indexOf('교사ID'), aS = ah.indexOf('상태');
      const ids = T.map(r => String(r[iI])), A = av.slice(1).filter(r => ids.includes(String(r[aT])) && r[aS] !== '반려').map(r => r[aS]);
      return { ok: true, st: A.includes('사용') ? 'ready' : A.includes('대기') ? 'wait' : 'nosignup' };
    } catch (e) { Logger.log('signupCheck: ' + e.message); }
  }
  const t = teachers_().find(x => bare_(x.name) === nm && x.p4 && ph.endsWith(x.p4));
  return { ok: true, st: t ? 'nosignup' : 'none' };
}
/* ---------------- 관계자 (10-31) ----------------
 * 회원관리 「외부인」(X0001) 계정 = 관계자: 학원 「관계자」로만 접수, 본인 참가 구분 = 역할(초빙교수 · 반주자 …, 참가비는 캠프 설정 참가비표), 가족은 회원 가족 참가비, 연회비 없음.
 * 운영진은 관리자 화면 「접수 · 입금 확인 › 관계자」에서 대신 등록(staffAdd). 초빙교수는 「교수진」 탭에 자동으로 들어감(staffProfs_). */
const STAFF_ACAD = '관계자';
const NOACAD = '소속 없음';   /* 학원 소속이 없는 회원 선생님(협회 단체납부 등)의 접수 묶음 (10-31). 본인 접수만 보임 */
const STAFF_TYPES = ['초빙교수', '반주자', '지휘자', '통역', '초청강사', '스태프', '기타 관계자'];
const STAFF_FAM = ['회원의 첫번째 보호자', '회원의 그외 악기 안하는 동반가족', '동반가족 중 15개월 미만'];
const isStaffT_ = t => t && t.kind === '외부인';
function staffOk_(t, staff) {
  if (staff && !isStaffT_(t)) throw new Error('관계자(외부인) 계정이 아니에요. 회원 선생님은 처음 화면에서 「회원 선생님」을 골라 주세요.');
}
/* ---------------- 해외 단체 (10-31) ----------------
 * 해외 단체(예: 필리핀) = 대표 한 명이 영어 화면(?page=intl)에서 단체 사람을 모두 접수. 운영진이 관리자 「접수 · 입금 확인 › 해외」에서 단체를 만들고
 * 접속 코드를 대표 이메일로 보냄 → 대표는 이메일 + 코드로 로그인. 단체 하나 = 접수 하나(학원 = 단체 이름, sb.intl = true · 12-19부터 「해외 · 」 안 붙임).
 * 참가 구분 = 해외 학생 · 해외 교사 · 해외 보호자 · 해외 동반가족 · 해외 15개월 미만 (캠프 설정 참가비표), 연회비 없음. 송금은 단체가 한꺼번에 → 대표가 송금 신고(intlRep),
 * 운영진이 받은 금액으로 사람마다 입금 확인(기존 일괄 확인). */
const INTL_SH = '해외단체', INTL_HEAD = ['단체ID', '단체', '나라', '대표', '이메일', '접속코드', '만든날', '사용', '메모'];
const INTL_TYPES = ['해외 학생', '해외 교사', '해외 보호자', '해외 동반가족', '해외 15개월 미만'];
const INTL_PLAY = ['해외 학생', '해외 교사'];
const HIDEABLE_ = STAFF_TYPES.concat(INTL_TYPES);   /* 11-28 캠프 설정 참가비표에서 「빼기」 할 수 있는 줄 */
function intlSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(INTL_SH); if (!sh) { sh = ss.insertSheet(INTL_SH); sh.getRange(1, 1, 1, INTL_HEAD.length).setValues([INTL_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('A:I').setNumberFormat('@'); } return sh; }
function intlGroups_() { intlSheet_(); return rows_(INTL_SH).filter(r => r['단체ID']).map(r => ({ id: String(r['단체ID']), name: String(r['단체']), country: String(r['나라'] || ''), lead: String(r['대표'] || ''), email: String(r['이메일'] || '').toLowerCase(), code: String(r['접속코드'] || ''), at: String(r['만든날'] || ''), on: String(r['사용'] || '예') !== '아니오', memo: String(r['메모'] || ''), _row: r._row })); }
const intlAcad_ = g => g.name;   /* 12-19 사용자: 소속에 「해외 · 」 빼기 — 해외 단체 소속은 단체 이름 그대로 (해외 구분은 sb.intl) */
/** 12-19 해외 단체 이름 바꾸기: 모든 시트에서 칸 전체가 oldA 인 곳을 newA 로 · 글 속에 섞인 곳(left)은 세기만 */
function intlRenameSweep_(oldA, newA) { let n = 0, left = 0;
  SpreadsheetApp.getActive().getSheets().forEach(sh => { let v; try { v = sh.getDataRange().getValues(); } catch (e) { return; }
    v.forEach((row, i) => row.forEach((x, j) => { if (typeof x !== 'string' || x.indexOf(oldA) < 0) return; if (x === oldA) { sh.getRange(i + 1, j + 1).setValue(newA); n++; } else left++; })); });
  return { n, left }; }
function intlCode_() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 8; i++) c += A[Math.floor(Math.random() * A.length)]; return c.slice(0, 4) + '-' + c.slice(4); }
/** 관리자: 해외 단체 목록 + 만들기 · 고치기 · 코드 새로 만들기 */
function intlAdmin(token, op) {
  const a = adm_(token); need_(a, ['subs']);
  op = op || {};
  if (op.act) {
    const lock = lock_();
    try {
      const sh = intlSheet_(), L = intlGroups_();
      if (op.act === 'add') {
        const name = String(op.name || '').trim().replace(/\s+/g, ' '), email = String(op.email || '').trim().toLowerCase();
        if (name.length < 2 || name.length > 40 || /[·]/.test(name)) throw new Error('단체 이름을 2~40자로 넣어 주세요.');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('대표 이메일을 확인해 주세요.');
        if (L.some(g => g.name === name)) throw new Error('같은 이름의 단체가 있어요.');
        const id = 'G' + String(L.reduce((m, g) => Math.max(m, +g.id.slice(1) || 0), 0) + 1).padStart(3, '0');
        sh.appendRow([id, name, String(op.country || '').trim().slice(0, 30), String(op.lead || '').trim().slice(0, 40), email, intlCode_(), stamp_(), '예', String(op.memo || '').slice(0, 200)]);
        log_('관리자 ' + a.name, '해외 단체 만들기', id + ' · ' + name);
      } else {
        const g = L.find(x => x.id === op.id); if (!g) throw new Error('단체를 찾지 못했어요.');
        const col = k => INTL_HEAD.indexOf(k) + 1;
        if (op.act === 'code') sh.getRange(g._row, col('접속코드')).setValue(intlCode_());
        if (op.act === 'on') sh.getRange(g._row, col('사용')).setValue(op.on ? '예' : '아니오');
        /* 12-19 사용자: 해외 단체 이름 바꾸기 (예: Manila Symphony Orchestra Music Academy → MSOMA) — 단체 시트 · 그 단체 접수 · 참가자 시트 + 다른 시트에서 칸 전체가 「해외 · 옛 이름」인 곳 */
        if (op.act === 'rename') {
          const nm = String(op.name || '').trim().replace(/\s+/g, ' ');
          if (nm.length < 2 || nm.length > 40 || /[·]/.test(nm)) throw new Error('단체 이름을 2~40자로 넣어 주세요 (· 는 쓸 수 없어요).');
          if (nm === g.name) throw new Error('지금 이름과 같아요.');
          if (L.some(x => x.id !== g.id && x.name === nm)) throw new Error('같은 이름의 단체가 있어요.');
          const oldA = intlAcad_(g), newA = intlAcad_({ name: nm });
          sh.getRange(g._row, col('단체')).setValue(nm);
          const sb = loadSubs_().find(x => x.intl && x.intlId === g.id);
          if (sb) { sb.acad = newA; if (sb.owner === g.name) sb.owner = nm; writeSub_(sb, false); }
          const sw = intlRenameSweep_(oldA, newA);
          log_('관리자 ' + a.name, '해외 단체 이름 바꾸기', g.id + ' · ' + g.name + ' → ' + nm + ' · 다른 칸 ' + sw.n + '곳' + (sw.left ? ' · 옛 이름 남은 칸 ' + sw.left : ''));
          op._renamed = { from: g.name, to: nm, n: sw.n, left: sw.left };
        }
        if (op.act === 'edit') { const em = String(op.email || g.email).trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw new Error('대표 이메일을 확인해 주세요.');
          sh.getRange(g._row, col('나라'), 1, 3).setValues([[String(op.country || '').trim().slice(0, 30), String(op.lead || '').trim().slice(0, 40), em]]); sh.getRange(g._row, col('메모')).setValue(String(op.memo || '').slice(0, 200)); }
        log_('관리자 ' + a.name, '해외 단체 ' + op.act, g.id + ' · ' + g.name);
      }
    } finally { lock.releaseLock(); }
  }
  const subs = loadSubs_();
  return { renamed: op._renamed || null, groups: intlGroups_().map(g => { const sb = subs.find(x => x.intl && x.intlId === g.id); const live = sb ? sb.ppl.filter(p => p.status === '정상') : [];
    return Object.assign({}, g, { _row: undefined, no: sb ? sb.no : '', n: live.length, bill: live.reduce((t, p) => t + amt_(p), 0), usd: live.reduce((t, p) => t + (+p.usd || 0) + (+p.lessonUsd || 0) + (+p.mcUsd || 0) + Math.round((+p.room || 0) / (+camp_().opt.usdRate || 1450)), 0),   /* 11-28 참가비 + 레슨 + 마스터클래스 + 빈 자리 */ paid: sb ? sb.ppl.reduce((t, p) => t + (+p.paidAmt || 0), 0) : 0, reps: sb ? (sb.intlRep || []) : [] }); }),
    rate: +camp_().opt.usdRate || 1450,
    url: setting_('공유주소') ? String(setting_('공유주소')).replace(/\/$/, '') + '/intl.html' : '' };
}
function intlWho_(token) { const v = CacheService.getScriptCache().get('intl_' + token); if (!v) throw new Error('Your session has ended. Please reload the page and sign in again.'); return JSON.parse(v); }
/** 대표 로그인: 이메일 + 접속 코드 */
function intlLogin(email, code, agree) {
  const C = camp_(); if (C.base.intl === false) return { ok: false, msg: 'Overseas registration is closed. Please contact the association.' };
  email = String(email || '').trim().toLowerCase(); code = String(code || '').trim().toUpperCase().replace(/\s/g, '');
  const Ca = CacheService.getScriptCache(), k = 'intlf_' + email, n = +(Ca.get(k) || 0);
  if (n >= 10) return { ok: false, msg: 'Too many attempts. Please try again in 15 minutes.' };
  const g = intlGroups_().find(x => x.email === email && x.code.replace(/-/g, '') === code.replace(/-/g, ''));
  if (!g) { Ca.put(k, String(n + 1), 900); Utilities.sleep(500); return { ok: false, msg: 'The email or access code does not match. Please check the code sent by the association.' }; }
  if (!g.on) return { ok: false, msg: 'This group is not active. Please contact the association.' };
  if (agree !== true) return { ok: false, msg: 'Please agree to the collection and use of personal information.' };
  Ca.remove(k);
  consentLog_('해외 단체', g.lead || g.name, '', { collect: true, third: true, minor: true, refund: true });
  const token = Utilities.getUuid(); Ca.put('intl_' + token, JSON.stringify({ id: g.id }), 21600);
  log_('해외 ' + g.name, '로그인', email);
  return Object.assign({ ok: true, token }, intlData_(g.id));
}
/** 코드 없이 새 단체 만들기 (11-15): 대표가 단체 이름 · 나라 · 이름 · 이메일만 넣으면 단체가 만들어지고 바로 들어감.
 *  접속 코드는 화면에 한 번 보여 주고 그 이메일로도 보냄(다음에 들어올 때 씀). 이미 있는 이메일이면 단체를 새로 만들지 않고 코드를 그 이메일로 다시 보냄 */
function intlMail_(g, why) { return sendMail_({ to: g.email, subject: '[' + camp_().base.name.replace('스즈키 겨울 음악제', 'Suzuki Winter Music Camp') + '] Your access code', name: 'Suzuki Association of Korea', body: 'Group: ' + g.name + '\nAccess code: ' + g.code + '\n\nSign in again at https:\/\/app.suzukimusickorea.org/camp/intl.html with this email and code.\n(' + why + ')', kind: '해외 코드' }); }
function intlSignup(o, agree) {
  const C = camp_(); if (C.base.intl === false || regShut_(C)) return { ok: false, msg: 'Overseas registration is closed. Please contact the association.' };
  o = o || {}; const name = String(o.name || '').trim().replace(/\s+/g, ' ').replace(/[·|,]/g, ' ').slice(0, 40), email = String(o.email || '').trim().toLowerCase(), lead = String(o.lead || '').trim().slice(0, 40), country = String(o.country || '').trim().slice(0, 30);
  if (name.length < 2) return { ok: false, msg: 'Please enter your group name.' };
  if (!country) return { ok: false, msg: 'Please enter your country.' };
  if (!lead) return { ok: false, msg: 'Please enter the leader name.' };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, msg: 'Please check the email address.' };
  if (agree !== true) return { ok: false, msg: 'Please agree to the collection and use of personal information.' };
  const Ca = CacheService.getScriptCache(), k = 'intls_' + email, n = +(Ca.get(k) || 0);
  if (n >= 5) return { ok: false, msg: 'Too many attempts. Please try again in 15 minutes.' };
  Ca.put(k, String(n + 1), 900);
  const lock = lock_();
  let g;
  try {
    const sh = intlSheet_(), L = intlGroups_(), had = L.find(x => x.email === email);
    if (had && o.quiet) return { ok: false, msg: 'This email is already registered. Please enter the group name you used before.' };
    if (had) { const sent = intlMail_(had, 'requested again'); return { ok: false, msg: 'This email already has a group (' + had.name + '). ' + (sent ? 'We sent the access code to that email. Please sign in with it.' : 'Please sign in with the access code, or contact the association.') }; }
    let nm = name; for (let i = 2; L.some(x => x.name === nm); i++) nm = name.slice(0, 36) + ' ' + i;
    const id = 'G' + String(L.reduce((m, x) => Math.max(m, +x.id.slice(1) || 0), 0) + 1).padStart(3, '0');
    sh.appendRow([id, nm, country, lead, email, intlCode_(), stamp_(), '예', '대표가 직접 만듦 (코드 없이)']);
    g = intlGroups_().find(x => x.id === id);
  } finally { lock.releaseLock(); }
  log_('해외 ' + g.name, '직접 만들기', email);
  if (!o.quiet) intlMail_(g, 'new group');
  return Object.assign(intlLogin(g.email, g.code, true), { code: g.code });
}
/** 해외 들어가기 (11-15 사용자: 접속 코드 필요 없음) — 이메일 + 단체 이름. 그 이메일 단체가 있으면 단체 이름이 같을 때 들어가고, 없으면 나라 · 대표 이름으로 새 단체를 만들어 바로 들어감 */
const intlNm_ = s => String(s || '').toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
function intlEnter(o, agree) {
  const C = camp_(); if (C.base.intl === false) return { ok: false, msg: 'Overseas registration is closed. Please contact the association.' };
  o = o || {}; const email = String(o.email || '').trim().toLowerCase(), name = String(o.name || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, msg: 'Please check the email address.' };
  if (name.length < 2) return { ok: false, msg: 'Please enter your group name.' };
  if (agree !== true) return { ok: false, msg: 'Please agree to the collection and use of personal information.' };
  const Ca = CacheService.getScriptCache(), k = 'intle_' + email, n = +(Ca.get(k) || 0);
  if (n >= 10) return { ok: false, msg: 'Too many attempts. Please try again in 15 minutes.' };
  const g = intlGroups_().find(x => x.email === email);
  if (g) {
    if (intlNm_(g.name).indexOf(intlNm_(name)) !== 0 && intlNm_(name).indexOf(intlNm_(g.name).replace(/\d+$/, '')) !== 0) { Ca.put(k, String(n + 1), 900); Utilities.sleep(400); return { ok: false, msg: 'This email is already registered with a different group name. Please enter the group name you used before, or contact the association.' }; }
    Ca.remove(k); return intlLogin(g.email, g.code, true);
  }
  if (!String(o.country || '').trim() || !String(o.lead || '').trim()) return { ok: false, need: true, msg: 'New group: please also enter your country and the leader name.' };
  return intlSignup({ name, email, country: o.country, lead: o.lead, quiet: true }, true);
}
function intlData_(gid) {
  const g = intlGroups_().find(x => x.id === gid); if (!g) throw new Error('Group not found.');
  const C = camp_(), sb = loadSubs_().find(x => x.intl && x.intlId === gid), ri = 0;   /* 11-28 사용자: 해외는 차수 없음 · 참가비표 1차 값 하나 */
  const rate = +C.opt.usdRate || 1450;
  const ppl = sb ? sb.ppl.filter(p => p.status !== '취소').map(p => { const k = p.id.slice(sb.no.length + 1), i = (sb.form.info || {})[k] || {};
    return { key: k, first: i.first || '', last: i.last || '', type: p.type, gender: i.gender || '', by: i.by || '', inst: i.inst || p.inst || '', prog: i.prog || '', note: i.note || '', room: i.room || '', lessons: +i.lessons || 0, noBase: !!i.noBase, mc: Array.isArray(i.mc) ? i.mc : [], concert: i.concert || '없음', song: i.other ? '' : (i.song || ''), other: !!i.other, oc: i.oc || '', ot: i.other ? (i.ot || '') : '', video: i.video || '', dur: i.dur || '', roomFee: Math.round((+p.room || 0) / rate), fee: +p.usd || Math.round((+p.fee || 0) / rate), paid: Math.round((+p.paidAmt || 0) / rate), pay: p.pay }; }) : [];
  const fees = {}; INTL_TYPES.forEach(t => fees[t] = (C.fees[t] || [])[ri] || 0);   /* USD */
  return { group: { id: g.id, name: g.name, country: g.country, lead: g.lead, email: g.email }, no: sb ? sb.no : '', ppl, fees, cur: 'USD', roomCap: +C.opt.roomCap || 4, roomMax: +C.opt.roomMax || 6, hide: (C.hide || []).filter(x => INTL_TYPES.includes(x)), roomEmptyUsd: INTL_USD(C.opt).room * INTL_NIGHTS(C.base), roomNightUsd: INTL_USD(C.opt).room, nights: INTL_NIGHTS(C.base), cons: C.cons || ['오후', '트와일라잇', '이브닝'], songs: songList_() || songDef_(), songMeta: songMeta_(), lessonUsd: INTL_USD(C.opt).lesson, lessonMax: +C.opt.lessonMax || 5, mcs: (() => { const LF = mcLeft_(); return profs_().filter(p => p.on && p.mc).map(p => ({ left: LF[p.name] == null ? null : LF[p.name], n: p.name, en: p.en || '', i: p.inst, min: +p.min || 45, usd: intlMcUsd_(C.opt, p.fee, p.usd) })); })(), round: C.rounds[ri].n,
    camp: { name: C.base.name, start: C.base.start, end: C.base.end, place: C.base.place }, remit: setting_('해외 송금 안내'), reps: sb ? (sb.intlRep || []) : [], today: today_() };
}
/** STG 시험: 설정 「해외 테스트 로그인」 = 이메일/접속코드 가 있으면 영어 화면에 「STG: 시험 단체로 바로 로그인」 버튼 (메인 시트에는 이 줄을 넣지 않음) */
function intlTest_() { const v = String(setting_('해외 테스트 로그인') || '').trim(), m = v.match(/^(\S+@\S+)\s*\/\s*(\S+)$/); return m ? { email: m[1], code: m[2] } : null; }
function intlTestInfo() { const t = intlTest_(); return { ok: true, test: !!t }; }
function intlTestLogin() { const t = intlTest_(); if (!t) return { ok: false, msg: 'Test sign-in is off.' }; return intlLogin(t.email, t.code, true); }
/* 12-15 관리자가 접수 확인 「수정」으로 연 해외 단체 화면: 열쇠(5분 · 한 번) → 그 단체 로그인 토큰 · 기록은 「관리자 ○○」 */
function intlAdminOpen(key) {
  const Ca = CacheService.getScriptCache(), v = Ca.get('ia_' + String(key || ''));
  if (!v) return { ok: false, msg: '열기 시간이 지났어요. 관리자 화면에서 「수정」을 다시 눌러 주세요.' };
  Ca.remove('ia_' + key); const o = JSON.parse(v), token = Utilities.getUuid();
  Ca.put('intl_' + token, JSON.stringify({ id: o.id, admin: o.by }), 21600);
  return Object.assign({ ok: true, token, admin: o.by, ed: o.ed || '' }, intlData_(o.id));
}
function intlData(token) { const u = intlWho_(token); return Object.assign({ ok: true }, intlData_(u.id)); }
/** 대표: 명단 저장 (전체를 보냄). 지운 사람은 입금 확인 전이면 「취소」, 확인된 사람은 지울 수 없음 */
function intlSave(token, list) {
  { const o = regPre_(); if (o) throw new Error('Registration opens on ' + o + ' (Korea time).'); }
  const u = intlWho_(token), g = intlGroups_().find(x => x.id === u.id); if (!g || !g.on) throw new Error('This group is not active.');
  if (!Array.isArray(list)) throw new Error('Nothing to save.');
  if (!u.admin && regShut_()) { const sb0 = loadSubs_().find(x => x.intl && x.intlId === g.id), ok = k => !!(sb0 && k && sb0.ppl.some(p => p.id === sb0.no + '_' + k && p.status !== '취소')); if (list.some(x => !ok(x && x.key))) throw new Error('Registration closed on ' + regShut_() + '. New participants can no longer be added.'); }   /* 01-01 접수 마감 */ if (list.length > 150) throw new Error('Up to 150 people per group.');
  const clean = list.map((x, n) => {
    const first = String(x.first || '').trim().replace(/\s+/g, ' ').slice(0, 40), last = String(x.last || '').trim().replace(/\s+/g, ' ').slice(0, 40), at = 'Row ' + (n + 1) + ': ';
    if (!first || !last) throw new Error(at + 'Please enter first name and last name.');
    if (!INTL_TYPES.includes(x.type)) throw new Error(at + 'Please choose a participant type.');
    if (!x.key && (camp_().hide || []).includes(x.type)) throw new Error(at + 'This participant type is not available. Please choose another type.');
    if (!['남', '여', '기타', '답변 안 함'].includes(x.gender)) throw new Error(at + 'Please choose gender.');   /* 11-28 해외: Male · Female · Other · Prefer not to say */
    const by = String(x.by || '').trim(); if (!/^(19|20)\d{2}$/.test(by)) throw new Error(at + 'Please enter age (e.g. 10).');
    const plays = INTL_PLAY.includes(x.type), inst = String(x.inst || '').trim().slice(0, 20);
    if (plays && !inst) throw new Error(at + 'Please choose an instrument.');
    if (x.type === '해외 학생' && !String(x.prog || '').trim()) throw new Error(at + 'Please choose the current book level.');
    const MC = mcList_(), CONS = camp_().cons || ['오후', '트와일라잇', '이브닝'];
    /* 11-28 곡: 한국 신청서와 같게 — 곡 목록에서 고르거나(song) · 목록에 없는 곡(10권 이상 등)은 작곡가(oc) · 곡명(ot) 직접 */
    const concert = x.type === '해외 학생' && CONS.includes(x.concert) ? x.concert : '없음', video = concert !== '없음' ? audFix_(x.video).slice(0, 300) : '';
    const SL = ((songList_() || songDef_() || {})[inst]) || [], pick = String(x.song || '').trim();
    const other = concert !== '없음' && (x.other === true || !SL.length || (x.other === undefined && pick && !SL.includes(pick)));
    const song = concert !== '없음' && !other ? pick : '', oc = other ? String(x.oc || '').trim().slice(0, 80) : '', ot = other ? String(x.ot || (x.other === undefined ? pick : '') || '').trim().slice(0, 120) : '';
    if (x.type === '해외 학생' && concert === '없음' && x.conOff !== true) throw new Error(at + 'Please choose a concert, or tick "Not performing at a concert".');   /* 11-29 학생은 음악회 고르기 또는 「신청 안 해요」 */
    if (other && !String(x.oc || '').trim()) throw new Error(at + 'Please enter the composer of the piece.');
    if (concert !== '없음' && !other && !SL.includes(song)) throw new Error(at + 'Please choose the piece from the list, or tick "My piece is not on the list".');
    if (other && !ot) throw new Error(at + 'Please enter the title of the piece for the concert.');
    if (/이브닝/.test(concert) && (audCfg_()[concert] || {}).on && !video) throw new Error(at + 'Evening concert needs an audition video link (YouTube or Google Drive).');   /* 11-29 사용자: 해외도 이브닝 음원 필수 */
    if (video && !audUrlOk_(video)) throw new Error(at + 'Video link: YouTube or Google Drive only.');
    /* 11-29 한국 신청서와 같게: 이브닝은 소요시간(분) 필수 */
    const dur = /이브닝/.test(concert) ? String(parseInt(x.dur, 10) || '') : '';
    if (/이브닝/.test(concert) && !(+dur >= 1 && +dur <= 30)) throw new Error(at + 'Please enter the playing time in minutes for the evening concert.');
    return { concert, song, other, oc, ot, video, dur, mc: plays ? (Array.isArray(x.mc) ? x.mc : []).map(v => String(v).slice(0, 30)).filter((v, j, A) => A.indexOf(v) === j && MC.some(m => m.n === v)).slice(0, 6) : [], noBase: x.type === '해외 학생' && x.noBase === true, lessons: plays && !(x.type === '해외 학생' && x.noBase === true) ? Math.max(0, Math.min(5, parseInt(x.lessons, 10) || 0)) : 0, key: /^o[a-z0-9]{3,20}$/.test(String(x.key || '')) ? x.key : '', first, last, type: x.type, gender: x.gender, by, inst: plays ? inst : '', prog: x.type === '해외 학생' ? String(x.prog).slice(0, 40) : '', note: String(x.note || '').slice(0, 200), room: String(x.room || '').trim().replace(/\s+/g, ' ').slice(0, 40) };
  });
  const lock = lock_();
  try {
    const all = loadSubs_(), C = camp_(); let sb = all.find(x => x.intl && x.intlId === g.id), isNew = false;
    if (!sb) {
      if (!clean.length) throw new Error('Please add at least one person.');
      const n = all.reduce((m, x) => Math.max(m, +String(x.no).split('-')[1] || 0), 0) + 1, ri = curRound_(C);
      sb = { no: C.base.id + '-' + String(n).padStart(3, '0'), owner: g.lead || g.name, acad: intlAcad_(g), intl: true, intlId: g.id, round: C.rounds[ri].n, date: today_(), createdAt: stamp_(), rev: 0, contact: g.email, ppl: [], form: { picked: {}, extra: [], fam: [], info: {}, room: {}, join: {}, ens: { on: false }, ri } };
      isNew = true;
    }
    const was = isNew ? null : JSON.parse(JSON.stringify(sb));   /* 12-27 해외도 변경 기록(hist) 남김 */
    const at = stamp_(), seen = {}, cxNew = [], cxBack = [], batch = Math.max(1, ...sb.ppl.map(p => +p.batch || 1)) + (isNew ? 0 : 1);
    clean.forEach(x => {
      let k = x.key && sb.ppl.some(p => p.id === sb.no + '_' + x.key) ? x.key : '';
      if (!k) { do { k = 'o' + Utilities.getUuid().replace(/-/g, '').slice(0, 8); } while (sb.ppl.some(p => p.id === sb.no + '_' + k)); }
      seen[k] = 1;
      const old = (sb.form.info || {})[k] || {}, p0 = sb.ppl.find(p => p.id === sb.no + '_' + k);
      if (p0 && (+p0.paidAmt || 0) > 0 && p0.type !== x.type) throw new Error(x.first + ' ' + x.last + ': payment is already confirmed, so the type cannot be changed. Please contact the association.');
      sb.form.info[k] = Object.assign(old, { type: x.type, gender: x.gender, by: x.by, inst: x.inst, prog: x.prog, first: x.first, last: x.last, note: x.note, room: x.room, teacher: x.type === '해외 학생' ? (old.teacher || '') : '', lessons: x.lessons || 0, noBase: !!x.noBase, mc: x.mc || [], concert: x.concert || '없음', song: x.song || '', other: !!x.other, oc: x.oc || '', ot: x.ot || '', video: x.video || '', dur: x.dur || '' });
      const kind = x.type === '해외 학생' ? '학생' : x.type === '해외 교사' ? '교사' : '가족', name = x.first + ' ' + x.last;
      if (p0) { Object.assign(p0, { name, inst: x.inst, kind, type: x.type }); if (p0.status === '취소' && !(+p0.paidAmt > 0)) { p0.status = '정상'; p0.addAt = at; delete p0.cxAt; cxBack.push(p0); } }
      else sb.ppl.push({ id: sb.no + '_' + k, name, dtag: '', inst: x.inst, kind, type: x.type, status: '정상', pay: '전', paidAmt: 0, batch: isNew ? 1 : batch, addAt: at });
    });
    sb.ppl.forEach(p => { const k = p.id.slice(sb.no.length + 1); if (seen[k] || p.status === '취소') return;
      if ((+p.paidAmt || 0) > 0) throw new Error(p.name + ': payment is already confirmed, so this person cannot be removed here. Please contact the association.');
      p.status = '취소'; p.cxAt = at; cxNew.push(p); });
    sb.rev = (+sb.rev || 0) + 1; recalc_(sb); mcCapChk_(all, [sb]);
    if (was) { const lines = subDiff_(was, sb); if (lines.length) sb.hist = (Array.isArray(sb.hist) ? sb.hist : []).slice(-29).concat([{ at, by: u.admin ? '관리자 ' + u.admin : g.name, lines: lines.slice() }]); }
    writeSub_(sb, isNew); if (isNew) all.push(sb);
    /* 12-27 사용자: 해외 단체가 명단에서 뺀 사람도 「취소 · 환불」에 바로 취소로 기록 (국내 입금 전 취소와 같게) · 다시 넣으면 「다시 참가」 */
    cxBack.forEach(p => markCx_(sb.no, p.id, '바로 취소', '다시 참가', '해외 단체가 다시 명단에 넣음'));
    if (cxNew.length) { ensureHead_(SH.CX, CX_HEAD); const cs = SpreadsheetApp.getActive().getSheetByName(SH.CX), by = u.admin ? '관리자 ' + u.admin : '해외 ' + g.name;
      cxNew.forEach(p => cs.appendRow([at, sb.no, sb.acad, by, p.name, '입금 전 취소', 0, '', '', '', '', '바로 취소', today_(), '해외 단체가 명단에서 뺌' + (sb.ppl.some(q => q.status === '정상' && q.name === p.name) ? ' · 같은 이름으로 다시 접수됨' : ''), p.id, amt_(p), 0, '입금 전 취소 (환불 없음)'])); }
    log_(u.admin ? '관리자 ' + u.admin : '해외 ' + g.name, isNew ? '새 접수' : '명단 저장', sb.no + ' · ' + sb.ppl.filter(p => p.status === '정상').length + '명');
  } finally { lock.releaseLock(); }
  return Object.assign({ ok: true }, intlData_(g.id));
}
/** 관리자: 해외 단체가 보낸 USD 를 받은 대로 입금 확인 — 사람 순서대로 남은 금액을 채움(원화 = USD × 환율), 메모에 USD */
function intlConfirm(token, gid, date, usd, memo) {
  const a = adm_(token); need_(a, ['subs', 'rp']);
  date = String(date || ''); usd = +String(usd || '').replace(/[^\d.]/g, '') || 0;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('입금일을 넣어 주세요 (예: 2026-12-05).');
  if (!(usd > 0)) throw new Error('받은 USD 금액을 넣어 주세요.');
  const rate = +camp_().opt.usdRate || 1450, lock = lock_(); let left = usd, n = 0;
  try {
    const all = loadSubs_(), sb = all.find(x => x.intl && x.intlId === gid); if (!sb) throw new Error('이 단체 접수가 아직 없어요.');
    sb.ppl.filter(p => p.status === '정상').forEach(p => {
      if (left <= 0.004) return;
      const dueKrw = amt_(p) - (+p.paidAmt || 0); if (dueKrw <= 0) return;
      const dueUsd = dueKrw / rate, payUsd = Math.min(dueUsd, left), payKrw = payUsd >= dueUsd - 0.004 ? dueKrw : Math.round(payUsd * rate);
      setAdminCols_(p.id, [date, (+p.paidAmt || 0) + payKrw, ('USD ' + (Math.round(payUsd * 100) / 100) + ' (1 USD = ' + rate + '원)' + (memo ? ' · ' + String(memo).slice(0, 60) : '')).slice(0, 200)]);
      left -= payUsd; n++;
    });
    writeSubRow_(loadSubs_().find(x => x.no === sb.no));
    log_('관리자 ' + a.name, '해외 USD 입금 확인', sb.no + ' · ' + date + ' · USD ' + usd + ' → ' + n + '명' + (left > 0.004 ? ' · 남은 USD ' + (Math.round(left * 100) / 100) : ''));
  } finally { lock.releaseLock(); }
  return Object.assign({ left: Math.round(left * 100) / 100, n }, intlAdmin(token, {}));
}
/** 대표: 송금 신고 (단체 전체 한 번에) — 운영진이 받은 금액으로 사람마다 입금 확인 */
function intlReport(token, r) {
  const u = intlWho_(token), g = intlGroups_().find(x => x.id === u.id);
  const date = String((r || {}).date || ''), amt = +String((r || {}).amt || '').replace(/[^\d.]/g, '') || 0, cur = ['KRW', 'USD', 'PHP', 'JPY', 'EUR'].includes((r || {}).cur) ? r.cur : 'KRW';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today_()) throw new Error('Please choose the transfer date.');
  if (!(amt > 0)) throw new Error('Please enter the amount you sent.');
  const lock = lock_();
  try {
    const all = loadSubs_(), sb = all.find(x => x.intl && x.intlId === g.id); if (!sb) throw new Error('Please save the participant list first.');
    sb.intlRep = (sb.intlRep || []).concat([{ date, amt, cur, name: String(r.name || '').trim().slice(0, 60), memo: String(r.memo || '').trim().slice(0, 200), at: stamp_() }]).slice(-20);
    sb.rev = (+sb.rev || 0) + 1; writeSubRow_(sb, false);
    log_('해외 ' + g.name, '송금 신고', sb.no + ' · ' + date + ' · ' + cur + ' ' + amt);
  } finally { lock.releaseLock(); }
  return Object.assign({ ok: true }, intlData_(g.id));
}
/** 초빙교수로 접수된 사람을 「교수진」 탭에 자동으로 (없을 때만, 레슨 · 마스터클래스는 「아니오」로 넣고 운영진이 정함) */
function staffProfs_(sb) {
  if (!sb || sb.acad !== STAFF_ACAD) return;
  const L = (sb.ppl || []).filter(p => p.type === '초빙교수' && p.status !== '취소'); if (!L.length) return;
  const have = {}; profs_().forEach(p => have[p.name.replace(/\s/g, '')] = 1);
  const sh = profSheet_(); let n = 0;
  L.forEach(p => { const k = String(p.name).replace(/\s/g, ''); if (have[k]) return; have[k] = 1; n++;
    sh.appendRow([p.name, p.inst || '', '아니오', '아니오', '', '', '초빙교수 (관계자 접수)', '예', sb.no + ' 접수로 자동 추가 · 레슨 · 마스터클래스는 여기서 정해 주세요', '']); });
  if (n) { PROF_CACHE = null; log_('교수진', '초빙교수 자동 추가', sb.no + ' · ' + n + '명'); }
}
/** 운영진이 관계자를 대신 등록 (관리자 › 접수 · 입금 확인 › 관계자) — 본인 1명 + 동반 가족. 접수자 = 「운영진」 */
function staffAdd(token, d) {
  const a = adm_(token); need_(a, ['subs']);
  d = d || {};
  const name = String(d.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 30) throw new Error('이름을 넣어 주세요.');
  if (!STAFF_TYPES.includes(d.role)) throw new Error('역할을 골라 주세요.');
  if (!['남', '여'].includes(d.gender)) throw new Error('성별을 골라 주세요.');
  const ph = String(d.phone || '').replace(/\D/g, ''); if (ph && !/^01\d{8,9}$/.test(ph)) throw new Error('휴대전화를 확인해 주세요.');
  const fam = (d.fam || []).filter(f => f && String(f.name || '').trim()).slice(0, 8)
    .map(f => ({ type: STAFF_FAM.includes(f.type) ? f.type : STAFF_FAM[1], name: String(f.name).trim().slice(0, 30), gender: ['남', '여'].includes(f.gender) ? f.gender : '' }));
  const lock = lock_();
  try {
    const all = loadSubs_(), C = camp_(), ri = curRound_(C);
    const n = all.reduce((m, x) => Math.max(m, +String(x.no).split('-')[1] || 0), 0) + 1, no = C.base.id + '-' + String(n).padStart(3, '0');
    const key = 'me_r' + Date.now().toString(36), at = stamp_(), inst = String(d.inst || '').trim().slice(0, 20), info = {};
    info[key] = { type: d.role, gender: d.gender, by: '', teacher: '', inst, prog: '', lessons: 0, mc: [], concert: '없음' };
    const famL = fam.map((f, j) => { const id = 'fs' + key.slice(4) + j; info[id] = { type: f.type, gender: f.gender, by: '', lessons: 0, mc: [], concert: '없음' }; return { id, type: f.type, name: f.name, link: key }; });
    const ppl = [{ id: no + '_' + key, name, dtag: '', inst, kind: '교사', type: d.role, status: '정상', pay: '전', paidAmt: 0, batch: 1, addAt: at }]
      .concat(famL.map(f => ({ id: no + '_' + f.id, name: f.name, dtag: '', inst: '', kind: '가족', type: f.type, status: '정상', pay: '전', paidAmt: 0, batch: 1, addAt: at })));
    const picked = {}; picked[key] = true;
    const sb = { no, owner: '운영진', acad: STAFF_ACAD, round: C.rounds[ri].n, date: today_(), createdAt: at, rev: 1, proxy: a.name,
      contact: ph ? ph.replace(/(\d{3})(\d{3,4})(\d{4})/, '$1-$2-$3') : '', memo: String(d.memo || '').trim().slice(0, 200), ppl,
      form: { picked, extra: [], fam: famL, info, room: {}, join: {}, ens: { on: false }, ri } };
    recalc_(sb); writeSub_(sb, true); all.push(sb); writeTeams_(all);
    log_('관리자 ' + a.name, '관계자 대신 등록', no + ' · ' + name + ' · ' + d.role + (famL.length ? ' + 가족 ' + famL.length : ''));
  } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 운영진이 대신 등록한 관계자 접수 취소 (입금 전만 · 입금된 접수는 「취소 · 환불」로) */
function staffCancel(token, no) {
  const a = adm_(token); need_(a, ['subs']);
  const lock = lock_();
  try {
    const all = loadSubs_(), sb = all.find(x => x.no === no);
    if (!sb || sb.acad !== STAFF_ACAD || sb.owner !== '운영진') throw new Error('운영진이 대신 등록한 관계자 접수만 여기서 취소할 수 있어요.');
    if (sb.ppl.some(p => (+p.paidAmt || 0) > 0)) throw new Error('입금이 확인된 접수예요. 「취소 · 환불」에서 처리해 주세요.');
    sb.ppl.forEach(p => { if (p.status !== '취소') { p.status = '취소'; p.cxAt = stamp_(); } });
    sb.rev = (+sb.rev || 0) + 1; writeSub_(sb, false); writeTeams_(all);
    log_('관리자 ' + a.name, '관계자 접수 취소', no);
  } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 12-03 사용자: 관리자가 신청자 한 사람을 바로 취소. 입금 전 = 바로 「취소」 · 입금 후 = 「취소 · 환불」 요청을 대신 만들어 둠(환불액은 그 화면에서) */
/* 12-04 사용자: 「선생님 명단 연결」 — 회원 명단에서 고르지 않고 직접 넣은 선생님(참가자 키 t_n… 등, 명단에 없는 번호)을 회원 교사 번호로 이음
   (최현진 27W-046 「미가입」 사례). 접수 JSON · 참가자 · 취소 · 청구조정 · 레슨 · 음악회 · 음원 · 식사확인의 참가자ID 를 함께 바꿈 → 운영진 입금 확인 칸도 그대로 */
function tchLnkList_() {
  const T = teachers_(), ids = new Set(T.map(t => 't_' + t.id)), L = [], nm = x => String(x || '').replace(/\s/g, '');
  loadSubs_().forEach(sb => sb.ppl.forEach(p => { if (p.status === '취소') return; const k = p.id.slice(sb.no.length + 1); if (!/^t_/.test(k) || ids.has(k)) return;
    L.push({ pid: p.id, no: sb.no, acad: sb.acad, owner: sb.owner, name: p.name, type: p.type, inst: p.inst || '', cands: T.filter(t => nm(t.name) === nm(p.name)).map(t => ({ id: t.id, name: t.name, role: t.role, inst: t.inst, acads: t.acads })) }); }));
  return L;
}
function adminTchCand(token) { const a = adm_(token); see_(a, ['subs']); return { ok: true, teachers: teachers_().map(t => ({ id: t.id, name: t.name, role: t.role, inst: t.inst, acads: t.acads })) }; }   /* 12-04 가볍게: 명단만 보냄, 명단 밖 찾기는 화면이 접수 자료로 */
function idCells_(name, col, from, to) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name); if (!sh || sh.getLastRow() < 2) return 0;
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), c = h.indexOf(col); if (c < 0) return 0;
  const V = sh.getRange(2, c + 1, sh.getLastRow() - 1, 1).getValues(); let n = 0;
  V.forEach((r, i) => { const v = String(r[0] || ''); if (!v) return; const parts = v.split(','), hit = parts.map(x => x.trim()).indexOf(from); if (hit < 0) return;
    parts[hit] = parts[hit].replace(from, to); sh.getRange(i + 2, c + 1).setValue(parts.join(',')); n++; });
  return n;
}
function adminTchLink(token, pid, tid) {
  const a = adm_(token); need_(a, ['subs']); pid = String(pid || ''); tid = String(tid || '').trim();
  const t = teachers_().find(x => x.id === tid); if (!t) throw new Error('회원 명단에서 ' + tid + ' 선생님을 찾지 못했어요. 「회원관리에서 가져오기」 뒤에 다시 해 주세요.');
  const lock = lock_(); let moved = 0, sbNo = '';
  try {
    const all = loadSubs_(), sb = all.find(x => x.ppl.some(p => p.id === pid)); if (!sb) throw new Error('그 사람을 찾지 못했어요. 화면을 새로 고쳐 주세요.');
    const p = sb.ppl.find(x => x.id === pid), oldK = pid.slice(sb.no.length + 1), newK = 't_' + tid, newId = sb.no + '_' + newK;
    if (!/^t_/.test(oldK)) throw new Error('선생님만 이을 수 있어요.');
    if (oldK === newK) return Object.assign(adminData(token), { linked: 0 });
    const dup = all.find(x => x.ppl.some(q => q.id.slice(x.no.length + 1) === newK && q.status !== '취소'));
    if (dup) throw new Error(t.name + '(' + tid + ') 선생님은 이미 ' + dup.no + ' 접수에 들어 있어요. 한쪽을 취소한 뒤 이어 주세요.');
    if (sb.ppl.some(q => q.id === newId)) {   /* 같은 접수에 예전에 취소한 같은 번호가 있으면 그 줄 번호를 비켜 둠 */
      const q = sb.ppl.find(x => x.id === newId); q.id = newId + '_cx' + Date.now().toString(36); }
    const js = JSON.stringify(sb).split('"' + pid + '"').join('"' + newId + '"').split('"' + oldK + '"').join('"' + newK + '"');
    const nb = JSON.parse(js);
    [SH.P, SH.CX, ADJ_SH, SH.LES, SH.CON, AUD, EAT_SH].forEach(n => { try { moved += idCells_(n, '참가자ID', pid, newId); } catch (e) {} });
    RC_MEMO = { adj: adjMap_(), t: teachers_(), s: rows_(SH.S), via: duesViaCamp_(), am: adminMap_() };
    try { recalc_(nb); } finally { RC_MEMO = null; }
    nb.rev = (+sb.rev || 0) + 1; writeSub_(nb, false); writeTeams_(all.map(x => x.no === nb.no ? nb : x));
    sbNo = sb.no; log_('관리자 ' + a.name, '선생님 명단 연결', sb.no + ' · ' + p.name + ' → ' + tid);
  } finally { lock.releaseLock(); }
  try { JOINED_MEMO = null; } catch (e) {}
  return Object.assign(adminData(token), { linked: 1, no: sbNo, moved });
}
function adminCancelPpl(token, pid, why) {
  const a = adm_(token); need_(a, ['subs']); why = String(why || '').trim().slice(0, 60) || '운영진 취소';
  const ids = [].concat(pid).map(String).filter(Boolean).slice(0, 200); if (!ids.length) throw new Error('고른 사람이 없어요.');
  const lock = lock_(); let paidN = 0, n = 0;
  try {
    const all = loadSubs_(), AM = adminMap_(), CX = rows_(SH.CX), touched = {};
    ids.forEach(id => {
      const sb = all.find(x => x.ppl.some(p => p.id === id)); if (!sb) return; const p = sb.ppl.find(q => q.id === id); if (p.status === '취소') return;
      applyAdmin_(sb, AM); const paid = +p.paidAmt || 0;
      if (!paid) { p.status = '취소'; p.cxAt = stamp_(); p.cxWhy = '[운영진] ' + why; touched[sb.no] = sb; n++; log_('관리자 ' + a.name, '신청자 취소', sb.no + ' · ' + p.name + ' · ' + why); return; }
      if (CX.some(r => String(r['처리'] || '') === '요청' && String(r['참가자ID'] || '').split(',').map(x => x.trim()).includes(id))) return;
      ensureHead_(SH.CX, CX_HEAD);
      SpreadsheetApp.getActive().getSheetByName(SH.CX).appendRow([stamp_(), sb.no, sb.acad, '운영진 ' + a.name, p.name, '[운영진] ' + why, 0, '', '', '', '', '요청', '', '', id, amt_(p), paid, '운영진 취소']);
      paidN++; log_('관리자 ' + a.name, '신청자 취소 요청(입금 후)', sb.no + ' · ' + p.name + ' · ' + why);
    });
    Object.values(touched).forEach(sb => { sb.rev = (+sb.rev || 0) + 1; writeSub_(sb, false); });
    if (n) { writeTeams_(all); famSync_(); }
  } finally { lock.releaseLock(); }
  return Object.assign(adminData(token), { cxN: n, cxPaid: paidN });
}
/** 12-07 사용자 (인스즈키 배옥): 같은 사람(같은 참가자ID)이 한 접수에 두 줄로 들어간 것 — 한 줄만 남김.
 *  정상 > 취소요청 > 취소, 입금 신고 · 확인한 줄을 남김. 뺀 줄 목록을 돌려줌 */
function pplUniq_(sb) {
  const L = (sb && sb.ppl) || [], by = {}, sc = p => (p.status === '정상' ? 4 : p.status === '취소요청' ? 2 : 0) + (p.pay && p.pay !== '전' ? 2 : 0) + (p.rep ? 1 : 0);
  L.forEach((p, i) => { if (p.status === '취소') return; const j = by[p.id];   /* 12-07 사용자: 취소된 줄은 비교 · 지우기에서 뺌 (취소 기록 그대로) */ if (j === undefined || sc(p) > sc(L[j])) by[p.id] = i; });
  const keep = new Set(Object.values(by)), drop = L.filter((p, i) => p.status !== '취소' && !keep.has(i)), seen = {};
  if (drop.length) sb.ppl = L.filter(p => p.status === '취소' || (!seen[p.id] && (seen[p.id] = 1))).map(p => p.status === '취소' ? p : L[by[p.id]]);   /* 처음 줄 자리에 남길 줄 */
  return drop;
}
/** 12-07 접수 하나만 합치기 (화면 「이 접수 합치기」) — 옛 서버엔 없는 이름이라, 서버를 바꾸기 전엔 전부 합쳐지지 않고 오류로 멈춤 */
function adminDupFix1(token, no) { if (!String(no || '')) throw new Error('합칠 접수를 골라 주세요.'); return adminDupFix(token, no); }
/** 관리자 「한 줄로 합치기」: 모든 접수에서 같은 참가자ID 두 줄을 한 줄로 (청구 · 참가자 시트도 다시 씀) */
function adminDupFix(token, no) {
  const a = adm_(token); need_(a, ['subs']); no = String(no || '');   /* 12-07 사용자: 접수마다 따로 (no 없으면 전부) */
  const lock = lock_(); let n = 0;
  try {
    const all = loadSubs_(), AM = adminMap_(), touched = [];
    all.forEach(sb => { if (no && sb.no !== no) return; const d = pplUniq_(sb); if (!d.length) return; applyAdmin_(sb, AM); sb.rev = (+sb.rev || 0) + 1; touched.push(sb); n += d.length;
      log_('관리자 ' + a.name, '같은 사람 두 줄 합침', sb.no + ' · ' + d.map(p => p.name).join(', ')); });
    touched.forEach(sb => writeSub_(sb, false));
    if (n) { writeTeams_(all); famSync_(); }
  } finally { lock.releaseLock(); }
  return Object.assign(adminData(token), { dupN: n });
}
/** 회원관리 계정 이메일 (이름 · 휴대전화로 들어와도 접수 확인 메일을 다시 묻지 않게) */
function acctEmail_(tid) {
  try { if (!tid || !memberSheetId_()) return ''; const sh = SpreadsheetApp.openById(memberSheetId_()).getSheetByName('계정'); if (!sh) return '';
    const v = sh.getDataRange().getDisplayValues(), h = v[0], ie = h.indexOf('이메일'), it = h.indexOf('교사ID'), is = h.indexOf('상태');
    const r = v.slice(1).filter(x => String(x[it]) === String(tid) && x[is] === '사용').pop(); return r ? String(r[ie]).trim().toLowerCase() : ''; } catch (e) { return ''; }
}
function loginT_(t, consent) { memberTrigOk_();
  if (t.state === '대기') return { ok: false, msg: '승인 대기 중이에요. 협회가 확인하면 이메일로 알려 드려요.' };
  if (isStaffT_(t) && camp_().base.staff === false) return { ok: false, msg: '지금은 관계자 접수를 받지 않아요. 협회에 연락하면 운영진이 대신 접수해 드려요.' };
  if (!isStaffT_(t) && camp_().base.member === false) return { ok: false, msg: '이 행사는 회원 접수를 받지 않아요.' };
  /* 11-25 동의는 처음 한 번만: 지금 동의 문구 버전에 필수 항목을 모두 동의한 기록이 있으면 묻지 않음 · 없으면 동의 화면 (needConsent) */
  const had = consentHas_(t.name, t.p4);
  if (!had) { const ce = consentErr_(consent); if (ce) return { ok: false, needConsent: true, msg: '접수 전에 동의해 주세요.', consent: consentItems_() }; }
  if (isStaffT_(t)) {
    if (!had) consentLog_('관계자', t.name, t.p4, consent);
    const token = Utilities.getUuid(), acads = [STAFF_ACAD];
    CacheService.getScriptCache().put('tok_' + token, JSON.stringify({ name: t.name, acads, staff: true, tid: t.id }), 21600);
    log_(t.name, '관계자 로그인', '');
    return Object.assign({ ok: true, token, today: today_(), teacher: { id: t.id, name: t.name, role: '관계자', inst: t.inst, acads, home: acads, p4: t.p4, staff: true, email: acctEmail_(t.id) }, myAcct: myAcct_(t.name) }, bundle_(acads, t.name));
  }
  if (!had) consentLog_('회원(교사)', t.name, t.p4, consent);
  try { ensureSettings_(); } catch (x) {}
  const open = acadOpen_();
  const own = [...new Set(loadSubs_().filter(x => x.owner === t.name).map(x => x.acad))];
  let acads = [...new Set(t.acads.concat(own))].filter(a => !open || open.includes(a)).filter(a => a !== NOACAD || !t.acads.length);   /* 12-04 소속이 생긴 선생님에게는 「소속 없음」을 더 보이지 않음 */
  if (!acads.length && !t.acads.length && (!open || open.includes(NOACAD))) acads = [NOACAD];
  if (!acads.length) return { ok: false, msg: open ? '지금은 ' + open.join(', ') + '만 접수할 수 있어요.' : '소속 학원이 없어요. 협회에 문의해 주세요.' };
  const token = Utilities.getUuid();
  const heads = t.role === '원장' ? t.acads.filter(a => acads.includes(a)) : [];   /* 원장: 소속 학원 접수는 누가 냈든 고칠 수 있음 (11-13) */
  CacheService.getScriptCache().put('tok_' + token, JSON.stringify({ name: t.name, acads, tid: t.id, heads }), 21600);
  log_(t.name, '로그인', '');
  /* 12-04 사용자: 학생만 신청하고 선생님 본인 신청을 깜빡함 → 본인이 어느 학원에든 신청돼 있는지 알려 줌 (접수 화면 확인창) */
  let selfIn = false; try { selfIn = loadSubs_().some(sb => (sb.ppl || []).some(p => p.status !== '취소' && lnk_(sb, p.id.slice(sb.no.length + 1)) === 't_' + t.id)); } catch (e) { selfIn = true; }
  return Object.assign({ ok: true, token, today: today_(), teacher: { id: t.id, name: t.name, role: t.role, inst: t.inst, acads, home: t.acads, heads, p4: t.p4, email: acctEmail_(t.id), selfIn }, myAcct: myAcct_(t.name) }, bundle_(acads, t.name));
}

/** 학생도 같은 학원 다른 접수에 살아 있으면(정상 · 취소 요청 중) 다시 못 넣음 — 새 접수 · 고칠 때 새로 넣는 사람 (11-03: 취소 요청 중인 학생이 다른 접수에 또 들어가던 것) */
function stuDup_(all, sb, onlyIds) {   /* 12-02 다른 학원에 대신 접수한 학생(회원 번호 S…)은 모든 학원을 통틀어 한 번만 */
  const kk = (x, p) => lnk_(x, p.id.slice(p.id.indexOf('_') + 1)), taken = {};
  all.filter(x => x.no !== sb.no).forEach(x => x.ppl.forEach(p => { if (p.kind === '가족') return; const k = kk(x, p); if (x.acad !== sb.acad && !/^S\d/.test(k)) return; if (p.status === '정상' || p.status === '취소요청') taken[k] = { no: x.no, acad: x.acad, cx: p.status === '취소요청' }; }));
  const dup = sb.ppl.filter(p => p.kind !== '가족' && p.status === '정상' && (!onlyIds || onlyIds.includes(p.id)) && taken[kk(sb, p)]);
  if (!dup.length) return;
  const t = taken[kk(sb, dup[0])];
  throw new Error(dup.map(p => p.name).join(', ') + '은(는) 이미 ' + (t.acad !== sb.acad ? t.acad + ' ' : '') + t.no + '에 접수돼 있어요' + (t.cx ? ' (취소 요청 중). 다시 오려면 그 접수에서 「취소 요청 거두기」를 해 주세요.' : t.acad !== sb.acad ? '. 한 학생은 한 번만 접수할 수 있어요.' : '. 「내 접수」에서 확인해 주세요.'));
}
/* ---- 12-02 사용자: 다른 학원 학생 대신 접수 (친한 학원끼리 대신 접수하는 경우가 많음) ----
 *  · 선생님: 이름을 정확히 넣어 다른 학원 회원 학생을 찾아 담음(stuFind) → 키 = 회원 번호(S…) → 회비 낸 학생이면 회비 0, 캠프 학원은 접수한 학원, info.from = 원래 학원
 *  · 관리자: 「명단에 없는 학생」(x…)으로 들어온 사람을 회원 학생에 이음(adminStuLink) → form.link[x…] = S… (참가자 번호는 그대로라 입금 · 가족방 · 레슨 기록이 안 흔들림) */
function lnk_(sb, k) { const L = sb && sb.form && sb.form.link; return (L && L[k]) || k; }
function stuHits_(name, notAcads) {
  const nm = String(name || '').replace(/\s/g, ''); if (nm.length < 2) return [];
  return rows_(SH.S).filter(r => r['ID'] && String(r['이름'] || '').replace(/\s/g, '') === nm && !(notAcads || []).includes(String(r['학원'] || ''))).slice(0, 10)
    .map(r => ({ id: String(r['ID']), name: String(r['이름']), acad: String(r['학원'] || ''), inst: String(r['악기'] || ''), birth: String(r['출생연도'] || ''), paid: !!dstr_(r['회비 납부일']) }));
}
function stuFind(token, name) { const u = who_(token); if (u.guest) return { ok: true, hits: [] }; return { ok: true, hits: stuHits_(name, u.acads) }; }
function adminStuFind(token, name) { const a = adm_(token); need_(a, 'rp'); return { ok: true, hits: stuHits_(name, []) }; }
/* 12-04 사용자: 같은 이름 학생이 명단에 있어도 다른 사람이면 「괜찮아요」 — 새 학생 그대로 두고 연결 안내를 끔 (on=false 면 되돌림) · 회원관리에는 같은 이름이어도 새 학생으로 넣게 알림 */
function adminStuNoLink(token, pid, on) {
  const a = adm_(token); need_(a, 'rp'); pid = String(pid || '');
  const lock = lock_();
  try {
    const all = loadSubs_(), sb = all.find(x => pid.indexOf(x.no + '_') === 0); if (!sb) throw new Error('참가자를 찾지 못했어요. 새로 불러와 주세요.');
    const p = sb.ppl.find(q => q.id === pid); if (!p) throw new Error('참가자를 찾지 못했어요.');
    const k = pid.slice(sb.no.length + 1); if (!/^x\d/.test(k)) throw new Error('「명단에 없는 학생」으로 넣은 사람만 돼요.');
    const F = sb.form = sb.form || {}; F.info = F.info || {}; const i = F.info[k] = F.info[k] || {};
    if (on !== false) { i.nolnk = 1; if (F.link) { delete F.link[k]; if (!Object.keys(F.link).length) delete F.link; } } else delete i.nolnk;
    recalc_(sb); writeSub_(sb);
    log_('관리자 ' + a.name, on !== false ? '새 학생 맞음(연결 안 함)' : '새 학생 확인 되돌림', pid + ' ' + p.name);
  } finally { lock.releaseLock(); }
  return adminData(token);
}
function adminStuLink(token, pid, sid) {
  const a = adm_(token); need_(a, 'rp'); pid = String(pid || ''); sid = String(sid || '').trim();
  const lock = lock_();
  try {
    const all = loadSubs_(), sb = all.find(x => pid.indexOf(x.no + '_') === 0); if (!sb) throw new Error('참가자를 찾지 못했어요. 새로 불러와 주세요.');
    const p = sb.ppl.find(q => q.id === pid); if (!p) throw new Error('참가자를 찾지 못했어요.');
    const k = pid.slice(sb.no.length + 1); if (!/^x\d/.test(k)) throw new Error('「명단에 없는 학생」으로 넣은 사람만 이을 수 있어요.');
    if (sid) {
      if (!rows_(SH.S).some(r => String(r['ID']) === sid)) throw new Error('회원 명단에서 그 학생을 찾지 못했어요.');
      const t = all.find(x => x.ppl.some(q => q.id !== pid && (q.status === '정상' || q.status === '취소요청') && lnk_(x, q.id.slice(x.no.length + 1)) === sid));
      if (t) throw new Error('그 학생은 이미 ' + t.acad + ' ' + t.no + '에 접수돼 있어요.');
    }
    const F = sb.form = sb.form || {}; F.link = F.link || {}; if (sid) F.link[k] = sid; else delete F.link[k]; if (!Object.keys(F.link).length) delete F.link;
    F.info = F.info || {}; const fi = F.info[k] = F.info[k] || {}; if (sid) delete fi.noauto; else fi.noauto = 1;   /* 12-07 관리자가 연결을 풀면 자동 연결(newStuAutoLink_)이 다시 잇지 않음 */
    recalc_(sb); writeSub_(sb);
    log_('관리자 ' + a.name, sid ? '명단 학생으로 연결' : '명단 연결 풂', pid + ' ' + p.name + (sid ? ' → ' + sid : ''));
  } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 교사(선생님 본인 포함)는 모든 학원을 통틀어 한 번만 — 다른 학원(겸임·내 클래스)에는 학생만 */
function teacherDup_(all, sb, onlyIds) {
  const tk = (no, id) => { const k = id.slice(no.length + 1); return /^t_/.test(k) ? k : ''; };
  const taken = {};
  all.forEach(x => { if (x.no === sb.no) return; x.ppl.forEach(p => { if (p.status === '정상' || p.status === '취소요청') { const k = tk(x.no, p.id); if (k) taken[k] = x; } }); });
  const d = sb.ppl.filter(p => p.status === '정상' && (!onlyIds || onlyIds.includes(p.id)) && tk(sb.no, p.id) && taken[tk(sb.no, p.id)]);
  if (d.length) { const x = taken[tk(sb.no, d[0].id)]; throw new Error(d.map(p => p.name).join(', ') + ' 선생님은 이미 ' + x.no + ' (' + x.acad + ')에 교사로 접수돼 있어요. 선생님은 한 번만 접수할 수 있어요 · 이 학원에는 학생만 추가해 주세요.'); }
}
/* 12-27 사용자: 취소 · 환불이 새로 오면 관리자 화면에 팝업 — 사람(담당자)마다 「확인」한 때까지 기억. 금액 · 계좌는 안 보냄 (권한 없는 담당자도 보므로) */
const CXN_FROM_ = '2026-12-27 12:00:00';
const cxnAt_ = v => v instanceof Date || (v && typeof v.getTime === 'function') ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss') : String(v || '');   /* 옛 줄은 날짜 값으로 들어 있음 */
function cxNewsKey_(a) { return a.staff ? 'cxn_t_' + a.tid : 'cxn_a'; }
function cxNewsList(token) {
  const a = adm_(token), from = String(PropertiesService.getScriptProperties().getProperty(cxNewsKey_(a)) || CXN_FROM_);
  const R = rows_(SH.CX).filter(r => r['접수번호'] && cxnAt_(r['요청 일시']) > from && !['철회', '다시 참가', '반려'].includes(String(r['처리'] || '')));
  if (!R.length) return { ok: true, list: [], upto: from };
  const con = {}; loadSubs_().forEach(sb => sb.ppl.forEach(p => { const i = ((sb.form || {}).info || {})[p.id.slice(sb.no.length + 1)] || {}, c = String(i.concert || ''); if (c && c !== '없음') con[p.id] = c; }));
  const list = R.map(r => { const why = String(r['사유'] || ''), ids = String(r['참가자ID'] || '').split(',').map(x => x.trim()).filter(Boolean);
    return { at: cxnAt_(r['요청 일시']), acad: String(r['학원'] || ''), names: String(r['참가자'] || ''), kind: why === '차액 환불' ? '차액 환불' : /^ROOM:/.test(ids[0] || '') ? '가족방 취소' : String(r['처리']) === '바로 취소' ? '입금 전 취소' : '취소 · 환불', con: why === '차액 환불' ? '' : [...new Set(ids.map(i => con[i]).filter(Boolean))].join(', ') }; })
    .sort((x, y) => y.at.localeCompare(x.at));
  return { ok: true, list: list.slice(0, 100), upto: list[0].at };
}
function cxNewsSeen(token, upto) {
  const a = adm_(token), P = PropertiesService.getScriptProperties(), k = cxNewsKey_(a), v = String(upto || '');
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v) || v > stamp_()) throw new Error('다시 시도해 주세요.');
  if (v > String(P.getProperty(k) || '')) P.setProperty(k, v);
  return { ok: true };
}
/** 환불요청 시트에서 그 사람 줄의 처리 상태를 바꿈 */
function markCx_(no, pid, from, to, memo) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SH.CX); if (!sh) return;
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  rows_(SH.CX).filter(r => String(r['접수번호']) === no && String(r['처리']) === from && String(r['참가자ID'] || '').split(',').includes(pid)).forEach(r => {
    sh.getRange(r._row, h.indexOf('처리') + 1).setValues([[to]]); sh.getRange(r._row, h.indexOf('처리일') + 1).setValues([[today_()]]);
    if (memo) sh.getRange(r._row, h.indexOf('메모') + 1).setValues([[memo]]);
  });
}
/** 선생님: 운영진이 접수하기 전의 취소 요청을 거둠 (그 요청에 든 사람 모두 참가로) */
function withdrawCx(token, no, pid) {
  const u = who_(token);
  const lock = lock_();
  try {
    const all = loadSubs_(), sb = all.find(x => x.no === no);
    if (!canEdit_(u, sb)) throw new Error('이 접수의 취소 요청을 거둘 수 없어요.');
    const r = rows_(SH.CX).filter(x => String(x['접수번호']) === no && String(x['사유']) !== '차액 환불' && String(x['참가자ID'] || '').split(',').includes(pid)).pop();
    if (!r) throw new Error('취소 요청을 찾지 못했어요. 새로 고쳐 주세요.');
    if (String(r['처리'] || '요청') !== '요청') throw new Error('운영진이 이미 처리했어요(' + r['처리'] + '). 운영진에게 문의해 주세요.');
    const ids = String(r['참가자ID'] || '').split(',').filter(Boolean);
    sb.ppl.forEach(p => { if (ids.includes(p.id) && p.status === '취소요청') { p.status = '정상'; delete p.cxReqAt; p.cxWithdrawn = stamp_(); } });
    sb.rev = (+sb.rev || 0) + 1; writeSub_(sb, false); writeTeams_(all);
    markCx_(no, pid, '요청', '철회', '선생님이 취소 요청을 거둠');
    { const fsh = famSheet_(); famRooms_().filter(x => x.st === '취소요청' && x.mem.some(m => ids.includes(m.id))).forEach(rm => {   /* 12-20 함께 낸 가족방 취소 요청도 거둠 */
        const sh = SpreadsheetApp.getActive().getSheetByName(SH.CX), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
        if (rows_(SH.CX).some(x => String(x['참가자ID']) === 'ROOM:' + rm.id && String(x['처리'] || '요청') !== '요청')) return;
        if (rows_(SH.CX).some(x => String(x['참가자ID']) === 'ROOM:' + rm.id && String(x['처리'] || '요청') === '요청' && /^가족방만 취소/.test(String(x['사유'])))) return;   /* 12-23 가족방만 따로 낸 취소 요청은 그대로 */
        rows_(SH.CX).filter(x => String(x['참가자ID']) === 'ROOM:' + rm.id && String(x['처리'] || '요청') === '요청').forEach(x => { sh.getRange(x._row, h.indexOf('처리') + 1).setValues([['철회']]); sh.getRange(x._row, h.indexOf('처리일') + 1).setValues([[today_()]]); });
        rm.st = '정상'; famWrite_(fsh, rm); }); }
    log_(u.name, '취소 요청 철회', no + ' · ' + r['참가자']);
  } finally { lock.releaseLock(); }
  return Object.assign({ ok: true }, bundle_(who_(token).acads, who_(token).name));
}
/** 다른 학원 학생도 접수 (겸임) — 소속은 그대로, 이 로그인 동안 그 학원 명단·접수를 열어 줌 */
function addAcad(token, acad) {
  const C = CacheService.getScriptCache(), v = C.get('tok_' + token);
  if (!v) throw new Error('로그인이 끝났어요. 화면을 새로 고쳐 다시 로그인해 주세요.');
  const u = JSON.parse(v); acad = String(acad || '').trim();
  if (!acad) throw new Error('학원을 골라 주세요.');
  if (u.guest || u.staff || acad === GUEST_ACAD || acad === STAFF_ACAD) throw new Error('이 학원은 고를 수 없어요.');
  const own = acad === u.name + ' 클래스';   // 「직접 입력」: 학원 소속 없이 내 이름 클래스
  const open = acadOpen_(); if (!own && open && !open.includes(acad)) throw new Error('지금은 ' + open.join(', ') + '만 접수할 수 있어요.');
  if (!u.acads.includes(acad)) { u.acads.push(acad); C.put('tok_' + token, JSON.stringify(u), 21600); log_(u.name, '다른 학원 접수(겸임)', acad); }
  return Object.assign({ ok: true, acads: u.acads }, bundle_(u.acads, u.name));
}
/** 고칠 수 있는 접수 (11-13): 내가 낸 접수 + 원장이면 내 학원(소속 학원)에 들어온 접수 전부. 접수한 선생님(owner)은 그대로 */
/* 11-25 사용자 지시: 우리 학원 접수는 그 학원 선생님 누구나 고칠 수 있음 (예전: 낸 사람 · 원장만) */
/* 12-01 사용자: 「관리자는 모든 걸 고칠 수 있게」 — 관리자가 학원 접수 화면을 그 학원 원장처럼 열어 추가 · 고치기 · 취소 · 가족방 · 학부모 신청까지 (접수 · 입금 확인 「편집」 권한) */
/* 12-02 사용자: 학원 화면 열기 — 고르는 목록(학원 전체 + 소속 없는 선생님 한 사람씩) */
function adminActList(token) {
  const a = adm_(token); need_(a, 'subs');
  const ts = teachers_().filter(t => !/대기|탈퇴|반려/.test(t.state)), set = {};
  ts.forEach(t => t.acads.forEach(x => set[x] = 1)); loadSubs_().forEach(sb => { if (sb.acad) set[sb.acad] = 1; });
  const intlA = new Set(loadSubs_().filter(sb => sb.intl).map(sb => sb.acad).concat(intlGroups_().map(g => g.name)));   /* 12-19 해외 단체 소속은 「해외 · 」 없이 단체 이름 → sb.intl 로 뺌 */
  const acads = Object.keys(set).filter(x => x !== GUEST_ACAD && x !== STAFF_ACAD && x !== NOACAD && !intlA.has(x) && !/^해외 · /.test(x)).sort((x, y) => x.localeCompare(y, 'ko'));
  const noacad = ts.filter(t => !t.acads.length).map(t => ({ id: t.id, name: t.name, kind: t.kind, inst: t.inst })).sort((x, y) => x.name.localeCompare(y.name, 'ko'));
  /* 12-11 사용자: 비회원 접수도 학원 화면 열기에서 — 접수자(보호자) 한 사람씩 */
  const gs = {}; loadSubs_().forEach(sb => { if (sb.acad === GUEST_ACAD && sb.owner && sb.ppl.some(p => p.status !== '취소')) gs[sb.owner] = 1; });
  const guests = Object.keys(gs).sort((x, y) => x.localeCompare(y, 'ko'));
  return { acads, noacad, guests };
}
function adminActAs(token, acad, tid, pid) {
  const a = adm_(token); acad = String(acad || '').trim();
  if (pid) { if (!a.sup && !(a.perms || {}).subs) throw new Error('접수 확인 메뉴 권한이 없어요. 총관리자에게 문의해 주세요.'); return adminEditAs_(a, String(pid)); }   /* 12-07 접수 확인 표의 「수정」 → 그 사람 고치기 창 바로 · 12-15 사용자: 관리자 로그인 되는 사람(「보기」 권한도) 모두 */
  need_(a, 'subs');
  if (acad === GUEST_ACAD) {   /* 12-11 사용자: 비회원 접수 → 그 보호자로 열기 (접수 확인 「수정」과 같은 자리) */
    const ow = String(tid || '');
    if (!ow || !loadSubs_().some(sb => sb.acad === GUEST_ACAD && sb.owner === ow)) throw new Error('비회원 접수자를 골라 주세요.');
    const g = rows_(GUEST_SH).find(r => String(r['접수자']) === ow), ph = g ? String(g['휴대전화'] || '').replace(/\D/g, '') : '';
    const key = Utilities.getUuid(); CacheService.getScriptCache().put('aa_' + key, JSON.stringify({ guest: 1, acad: GUEST_ACAD, by: a.name, owner: ow, phone: ph }), 300);
    log_('관리자 ' + a.name, '학원 화면 열기', GUEST_ACAD + ' · ' + ow);
    return { ok: true, key };
  }
  if (!acad || acad === STAFF_ACAD) throw new Error('학원을 골라 주세요.');
  let o = { acad, by: a.name };
  if (acad === NOACAD) {   /* 소속 없음은 선생님 본인 접수만 → 그 선생님으로 열기 */
    const t = teachers_().find(x => x.id === String(tid || '') && !x.acads.length);
    if (!t) throw new Error('소속 없는 선생님을 골라 주세요.');
    o = { acad, by: a.name, tid: t.id, owner: t.name, role: t.role, inst: t.inst };
  }
  const key = Utilities.getUuid(); CacheService.getScriptCache().put('aa_' + key, JSON.stringify(o), 300);
  log_('관리자 ' + a.name, '학원 화면 열기', acad + (o.owner ? ' · ' + o.owner : ''));
  return { ok: true, key };
}
/* 12-07 사용자: 관리자 접수 확인에서 사람마다 「수정」 — 그 접수를 낸 자리(학원 원장 · 소속 없는 선생님 · 비회원 보호자 · 관계자)로 열고 그 사람 고치기 창을 바로 엶. 검사는 원장 · 본인과 같음 · 기록은 「관리자 ○○」 */
function adminEditAs_(a, pid) {
  const sb = loadSubs_().find(x => pid.indexOf(x.no + '_') === 0 && x.ppl.some(p => p.id === pid));
  if (!sb) throw new Error('그 사람을 찾지 못했어요. 새로 불러와 주세요.');
  const p = sb.ppl.find(q => q.id === pid);
  if (p.status === '취소') throw new Error(p.name + '은(는) 취소된 사람이라 고칠 수 없어요.');
  if (/^해외 · /.test(sb.acad) || sb.intl) {   /* 12-15 사용자: 외국인(해외 단체)도 「수정」 → 그 단체 영어 화면(intl.html)을 관리자가 열고 그 사람 칸으로 */
    const g = intlGroups_().find(x => x.id === String(sb.intlId || '')) || intlGroups_().find(x => intlAcad_(x) === sb.acad);
    if (!g) throw new Error('이 해외 접수의 단체를 찾지 못했어요. 「해외」 목록을 확인해 주세요.');
    const key = Utilities.getUuid(); CacheService.getScriptCache().put('ia_' + key, JSON.stringify({ id: g.id, by: a.name, ed: pid.slice(sb.no.length + 1) }), 300);
    log_('관리자 ' + a.name, '접수 확인에서 수정 열기', sb.acad + ' ' + sb.no + ' · ' + p.name);
    return { ok: true, key, intl: 1 };
  }
  let o;
  if (sb.acad === GUEST_ACAD) {
    const g = rows_(GUEST_SH).find(r => String(r['접수자']) === sb.owner), ph = g ? String(g['휴대전화'] || '').replace(/\D/g, '') : '';
    o = { guest: 1, acad: sb.acad, by: a.name, owner: sb.owner, phone: ph };
  } else if (sb.acad === STAFF_ACAD) {
    const t = teachers_().find(x => x.name === sb.owner);
    o = { staff: 1, acad: sb.acad, by: a.name, owner: sb.owner, tid: t ? t.id : '', inst: t ? t.inst : '' };
  } else if (sb.acad === NOACAD) {
    const t = teachers_().find(x => x.name === sb.owner && !x.acads.length) || teachers_().find(x => x.name === sb.owner);
    o = { acad: NOACAD, by: a.name, tid: t ? t.id : '', owner: sb.owner, role: t ? t.role : '', inst: t ? t.inst : '' };
  } else o = { acad: sb.acad, by: a.name };
  o.ed = pid; o.edAcad = sb.acad;
  const key = Utilities.getUuid(); CacheService.getScriptCache().put('aa_' + key, JSON.stringify(o), 300);
  log_('관리자 ' + a.name, '접수 확인에서 수정 열기', sb.acad + ' ' + sb.no + ' · ' + p.name);
  return { ok: true, key };
}
const byOf_ = u => u && u.admin && !/^관리자 /.test(String(u.name || '')) ? '관리자 ' + u.admin : (u && u.name) || '';   /* 관리자가 대신 연 화면이면 기록에 관리자 이름 */
function adminActLogin(key) {
  const C = CacheService.getScriptCache(), v = C.get('aa_' + String(key || ''));
  if (!v) return { ok: false, msg: '열기 시간이 지났어요. 관리자 화면에서 「학원 화면 열기」를 다시 눌러 주세요.' };
  C.remove('aa_' + key); const o = JSON.parse(v), token = Utilities.getUuid(), ed = o.ed ? { ed: o.ed, edAcad: o.edAcad || '', adminBy: '관리자 ' + o.by } : { adminBy: '관리자 ' + o.by };
  if (o.guest) {   /* 12-07 비회원 보호자 접수: 그 보호자로 열기 (접수 주인 그대로) · 기록은 관리자 */
    C.put('tok_' + token, JSON.stringify({ name: o.owner, acads: [GUEST_ACAD], guest: true, phone: o.phone || '', admin: o.by }), 21600);
    return Object.assign({ ok: true, token, today: today_(), teacher: { id: '', name: o.owner, real: String(o.owner).replace(/\(.*\)$/, ''), role: '보호자', inst: '', acads: [GUEST_ACAD], home: [GUEST_ACAD], p4: String(o.phone || '').slice(-4), guest: true, admin: true }, myAcct: null, acadList: guestAcads_() }, ed, bundle_([GUEST_ACAD], o.owner));
  }
  if (o.staff) {   /* 12-07 관계자 접수: 그 관계자로 열기 */
    const acads = [STAFF_ACAD];
    C.put('tok_' + token, JSON.stringify({ name: o.owner, acads, staff: true, tid: o.tid || '', admin: o.by }), 21600);
    return Object.assign({ ok: true, token, today: today_(), teacher: { id: o.tid || '', name: o.owner, role: '관계자', inst: o.inst || '', acads, home: acads, p4: '', staff: true, email: '', admin: true }, myAcct: null }, ed, bundle_(acads, o.owner));
  }
  if (o.owner) {   /* 12-02 소속 없는 선생님 화면: 그 선생님 이름으로 (접수 주인 = 선생님) · 기록은 관리자 */
    const acads = [...new Set([NOACAD].concat(loadSubs_().filter(x => x.owner === o.owner).map(x => x.acad)))];
    C.put('tok_' + token, JSON.stringify({ name: o.owner, acads, tid: o.tid, heads: [], admin: o.by }), 21600);
    return Object.assign({ ok: true, token, today: today_(), teacher: { id: o.tid, name: o.owner, role: o.role || '강사', inst: o.inst || '', acads, home: acads, heads: [], p4: '', email: '', admin: true }, myAcct: null }, ed, bundle_(acads, o.owner));
  }
  const acads = [o.acad], name = '관리자 ' + o.by;
  C.put('tok_' + token, JSON.stringify({ name, acads, tid: '', heads: acads, admin: o.by }), 21600);
  return Object.assign({ ok: true, token, today: today_(), teacher: { id: '', name, role: '원장', inst: '', acads, home: acads, heads: acads, p4: '', email: '', admin: true }, myAcct: null }, ed, bundle_(acads, name));
}
function canEdit_(u, sb) { return !!sb && !!u && (sb.owner === u.name || (((u.acads || []).indexOf(sb.acad) >= 0 || (u.heads || []).indexOf(sb.acad) >= 0) && sb.acad !== GUEST_ACAD && sb.acad !== STAFF_ACAD && sb.acad !== NOACAD)); }
function who_(token) {
  const v = CacheService.getScriptCache().get('tok_' + token);
  if (!v) throw new Error('로그인이 끝났어요. 화면을 새로 고쳐 다시 로그인해 주세요.');
  return JSON.parse(v);
}

/** 화면에 필요한 것: 학원 명단, 그 학원 접수 전부(다른 선생님 것 포함 — 중복 접수 막기용), 앙상블 팀 */
/** 취소 요청 중인 사람에게 요청한 환불 예정액(p.cxAmt)을 붙임 — 「취소 · 환불」 시트의 처리 전 줄, 여러 명이면 입금액 비율로 나눔 (11-03) */
function cxAmt_(subs) {
  const W = []; subs.forEach(sb => sb.ppl.forEach(p => { if (p.status === '취소요청') W.push({ sb, p }); })); if (!W.length) return;
  const R = rows_(SH.CX).filter(r => String(r['사유']) !== '차액 환불' && !['환불 완료', '반려', '취소 확정'].includes(String(r['처리'] || '')));
  W.forEach(({ sb, p }) => { const r = R.filter(x => String(x['접수번호']) === sb.no && String(x['참가자ID'] || '').split(',').includes(p.id)).pop(); if (!r) return;
    const ids = String(r['참가자ID'] || '').split(',').filter(Boolean), tot = +String(r['환불 예정액'] || 0).replace(/[^\d]/g, '') || 0;
    if (ids.length <= 1) { p.cxAmt = tot; return; }
    const paid = id => +((sb.ppl.find(q => q.id === id) || {}).paidAmt) || 0, all = ids.reduce((t, id) => t + paid(id), 0);
    p.cxAmt = all ? Math.round(tot * paid(p.id) / all) : Math.round(tot / ids.length); });
}
function bundle_(acads, owner) {
  const profs = (() => { try { return profPublic_(); } catch (x) { return null; } })();
  const ts = teachers_();
  const st = rows_(SH.S);
  let JN = null; try { const j = joinedTids_(); if (j) JN = new Set(j); } catch (e) {}   /* 12-01 회원가입 여부 (화면에서 미가입 교사는 「회원가입 후」) */
  const rosters = {};
  acads.forEach(a => {
    if (a === STAFF_ACAD) { rosters[a] = { teachers: [], students: [] }; return; }   /* 관계자: 본인은 화면이 넣음 */
    if (a === NOACAD) { rosters[a] = { teachers: ts.filter(t => !t.acads.length && t.name === owner).map(t => ({ id: t.id, name: t.name, role: t.role, inst: t.inst, paidDate: t.paidDate, dueAmt: t.dueAmt, extra: [], joined: JN ? JN.has(t.id) : true, tr: t.kind === '초급 연수' })), students: [] }; return; }   /* 소속 없음: 본인만 · 12-04 사용자: 초급 연수 본인도 초급연수생(교사 회비 없음) */
    rosters[a] = {
      teachers: ts.filter(t => t.acads.includes(a)).map(t => ({ id: t.id, name: t.name, role: t.role, inst: t.inst, paidDate: t.paidDate, dueAmt: t.dueAmt, extra: t.acads.filter(x => x !== a), joined: JN ? JN.has(t.id) : true, tr: t.kind === '초급 연수' })),   /* 12-01 회원구분 「초급 연수」 = 초급연수생으로만 */
      students: st.filter(r => String(r['학원']) === a && r['ID']).map(r => ({
        id: String(r['ID']), uid: String(r['고유번호']), name: String(r['이름']), tag: String(r['구분 표시'] || ''), inst: String(r['악기'] || ''),
        birth: String(r['출생연도'] || ''), teacher: String(r['담당 교사'] || ''), paidDate: dstr_(r['회비 납부일'])
      }))
    };
  });
  const all = loadSubs_();
  let camp = null; try { camp = campPublic_(); if (camp && camp.pre && acads.some(a => earlyAcads_().includes(a))) camp.pre = ''; } catch (x) {}   /* 11-25 먼저 여는 학원은 「접수 전」 안내 없음 */
  try { cxAmt_(all.filter(sb => acads.includes(sb.acad))); } catch (x) {}
  /* 보이는 접수 (11-14 사용자 지시): 내가 낸 접수 + 원장이면 내 학원 접수 전부. 원장이 아닌 선생님에게 다른 사람 접수(관리자 · 원장이 낸 것 포함)는 보내지 않음 */
  let heads = []; try { teachers_().filter(t => t.name === owner && t.role === '원장').forEach(t => (t.acads || []).forEach(a => heads.push(a))); } catch (x) {}
  /* 11-21 사용자 지시: 선생님도 우리 학원 접수는 모두 봄 (고치기는 canEdit_ = 낸 사람 · 원장만) */
  const vis = all.filter(sb => acads.includes(sb.acad) && (sb.owner === owner || (sb.acad !== GUEST_ACAD && sb.acad !== STAFF_ACAD && sb.acad !== NOACAD)));
  let aud = null; try { aud = audMine_(vis); } catch (x) {}
  let audPre = {}; try { audPre = audPreMap_(acads); } catch (x) {}
  /* 중복 접수 막기용: 남의 접수 내용은 보내지 않고 「이미 접수된 사람」 번호만 (학생 = 내 학원들, 선생님 = 모든 학원) */
  const taken = []; all.forEach(sb => { if (vis.includes(sb)) return; sb.ppl.forEach(p => { if (p.status !== '정상' && p.status !== '취소요청') return; const k = String(p.id).slice(String(sb.no).length + 1); if (/^t_/.test(k) || acads.includes(sb.acad)) taken.push(k); }); });
  const preq = parentFor_(acads.filter(a => a !== GUEST_ACAD && a !== STAFF_ACAD && a !== NOACAD), heads), pbank = acadBanks_(acads);
  const ppilot = acads.filter(a => a !== GUEST_ACAD && a !== STAFF_ACAD && a !== NOACAD && parentOk_(a));
  let pqPre = ''; try { pqPre = regPre_(); } catch (x) {}   /* 11-27 접수 시작 전이면 학부모 신청 「접수에 담기」를 막음 */
  return { campAcads: campAcads_(all), allAcads: (() => { try { const L = guestAcads_(); JF_VIRT.forEach(v => { if (!L.includes(v)) L.push(v); }); return L; } catch (x) { return null; } })(), jfWait: (() => { try { return jfWaitFor_(owner); } catch (x) { return []; } })(), pqPre, pqEarly: pqPre ? earlyAcads_().filter(a => acads.includes(a)) : [], aud, audPre, preq, pbank, ppilot, plink: ppilot.reduce((o, x) => { o[x] = parentLink_(x); return o; }, {}), rosters, subs: vis, taken, teams: teams_(all), bank: bankInfo_(), today: today_(), profs, camp, myPay: (() => { try { const me = ts.filter(t => t.name === owner); return myPay_(me.length === 1 ? me[0].id : '', owner); } catch (x) { return null; } })() };
}


/* ---------------- 학부모 신청 (11-15, 선택 기능) ----------------
 * 학원 다니는 아이의 학부모가 회원가입 없이 이름 · 휴대전화 · 학원만으로 들어와 「간다 / 안 간다」와 같이 가는 가족 이름만 냄.
 * 학원 선생님 화면(참가자 선택)에 「학부모 신청」으로 보이고, 선생님이 「접수에 담기」 → 권수 · 곡 등을 넣어 지금처럼 접수.
 * 돈은 지금처럼 학원이 모아서 협회에 냄 (학부모 → 협회 직접 입금 없음). 입력한 사람 = 첫 번째 보호자 */
const PARENT_SH = '학부모 신청', PARENT_HEAD = ['신청ID', '학원', '보호자', '휴대전화', '내용', '처음', '마지막', '상태', '담은 선생님', '담은 때', '비번', '돈', '이메일'];   /* 비번 = 4자리 해시 · 돈 = 입금 신고 · 취소 요청 JSON (11-15) */
function parentSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(PARENT_SH); if (!sh) { sh = ss.insertSheet(PARENT_SH); sh.getRange(1, 1, 1, PARENT_HEAD.length).setValues([PARENT_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('A:M').setNumberFormat('@'); }
  else if (sh.getLastColumn() < PARENT_HEAD.length) { sh.getRange(1, 1, 1, PARENT_HEAD.length).setValues([PARENT_HEAD]).setFontWeight('bold'); }   /* 예전 시트에 비번 · 돈 칸 더하기 */
  return sh; }
const pdt_ = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss') : String(v || '');   /* 시트가 날짜로 바꾼 칸도 「2026-11-15 01:36:22」로 (11-15: 「ov 15 2026」 이 보이던 것) */
function parentRows_() { return rows_(PARENT_SH).filter(r => r['신청ID']).map(r => { let d = {}; try { d = JSON.parse(String(r['내용'] || '{}')); } catch (e) {} let m = {}; try { m = JSON.parse(String(r['돈'] || '{}')) || {}; } catch (e) {} return { m, email: String(r['이메일'] || ''), pin: String(r['비번'] || ''), id: String(r['신청ID']), acad: String(r['학원']), name: String(r['보호자']), phone: String(r['휴대전화']).replace(/\D/g, ''), d, at0: pdt_(r['처음']), at: pdt_(r['마지막']), st: String(r['상태'] || '보냄'), by: String(r['담은 선생님'] || ''), byAt: pdt_(r['담은 때']), _row: r._row }; }); }
/* 학부모 신청 시범 학원 (11-15 사용자: 일부 학원만 이번에 써 보기) — null = 전체, [] = 안 씀 */
function parentPilot_() { const v = String(setting_('학부모 신청 학원') || '').trim(); if (!v) return []; if (/^전체$/.test(v)) return null; return v.split(',').map(s => s.trim()).filter(Boolean); }
function parentOk_(a) { const p = parentPilot_(); return p === null || p.includes(a); }
/* 12-07 사용자: 학부모 신청 입금 확인 · 고치기 · 삭제 · 취소 처리 · 받은 돈 넣기 = 그 학원 원장 또는 그 학원 선생님(학부모 신청 켠 학원) */
function pqStaff_(u, acad) { return !!u && ((u.heads || []).includes(acad) || ((u.acads || []).includes(acad) && parentOk_(acad))); }
function pqAcads_(u) { return Array.from(new Set((u.heads || []).concat(u.acads || []))); }
/* 학부모 신청 학원 (11-23): 관리자가 학원마다 켜고 끔 → 설정 「학부모 신청 학원」. 신청 주소 = parent.html?a=학원 (STG 는 &test) */
/* 11-24 학원별 짧은 주소 + 학원 공유 그림이 있는 학원 (camp/p/○○.html) */
/* 11-26 학원 이름 → 영어 주소 (로마자 · 음절마다). 깃허브 camp/p/<영어>.html 은 같은 규칙으로 만듦 · 파일이 없어도 404.html 이 열어 줌 */
const SLUG_FIX = { '마포스즈키': 'mapo', '미사스즈키': 'misa' };
function slugOf_(name) {
  name = String(name || '').trim(); if (SLUG_FIX[name]) return SLUG_FIX[name];
  const I = ['g','kk','n','d','tt','r','m','b','pp','s','ss','','j','jj','ch','k','t','p','h'], V = ['a','ae','ya','yae','eo','e','yeo','ye','o','wa','wae','oe','yo','u','wo','we','wi','yu','eu','ui','i'], F = ['','k','k','k','n','n','n','t','l','k','m','l','l','l','p','l','m','p','p','t','t','ng','t','t','k','t','p','t'];
  let s = name.replace(/스즈키/g, ' ').replace(/플루트/g, ' flute ').replace(/클래스/g, ' class ');
  let out = '';
  for (const ch of s) { const c = ch.charCodeAt(0);
    if (c >= 0xAC00 && c <= 0xD7A3) { const k = c - 0xAC00, i = Math.floor(k / 588), v = Math.floor((k % 588) / 28), f = k % 28; let ini = I[i]; if (i === 5 && (!out || /[- ]$/.test(out))) ini = 'r'; out += ini + V[v] + F[f]; }
    else if (/[A-Za-z0-9]/.test(ch)) out += ch.toLowerCase(); else out += ' '; }
  return out.trim().replace(/\s+/g, '-').replace(/-+/g, '-') || 'acad';
}
const PARENT_SLUG = SLUG_FIX;
function parentLink_(acad) { const stg = !!String(setting_('테스트 로그인') || '').trim(); return 'https:\/\/app.suzukimusickorea.org/camp/p/' + slugOf_(acad) + '.html' + (stg ? '?test' : ''); }
function parentPilotData(token) {
  const a = adm_(token); needCamp_(a, true);
  const open = acadOpen_(), set = {}, head = {};
  rows_(SH.S).forEach(r => { const x = String(r['학원'] || '').trim(); if (x) set[x] = 1; });
  try { teachers_().forEach(t => (t.acads || []).forEach(x => { if (!x) return; set[x] = 1; if (t.role === '원장') head[x] = (head[x] ? head[x] + ', ' : '') + t.name; })); } catch (e) {}
  const p = parentPilot_(), all = p === null;
  const list = Object.keys(set).filter(x => x !== GUEST_ACAD && x !== STAFF_ACAD && x !== NOACAD && (!open || open.includes(x))).sort((x, y) => x.localeCompare(y, 'ko'))
    .map(x => ({ a: x, head: head[x] || '', on: all || p.includes(x), url: parentLink_(x) }));
  return { ok: true, all, list, stg: !!String(setting_('테스트 로그인') || '').trim() };
}
/* 11-26 학원별 학부모 신청 페이지 HTML (공유 미리보기 = 글자: 「학원 학부모 접수」) — 깃허브 camp/p 파일도 같은 모양 */
function parentPage_(tpl, name, slug, img) {
  const E = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const t = name + ' 학부모 접수', d = '2027 스즈키 겨울 음악제 · ' + name + ' 학생의 캠프 참가를 신청해요. 회원가입 없이 보호자 이름 · 휴대전화로.', u = 'https://app.suzukimusickorea.org/camp/p/' + slug + '.html';
  let h = String(tpl).replace(/<title>[^<]*<\/title>/, '<title>' + E(t) + ' · 스즈키 겨울 음악제</title>')
    .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + E(d) + '">')
    .replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + E(t) + '">')
    .replace(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + E(d) + '">')
    .replace(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + u + '">')
    .replace(/APP \+= '&a=' \+ encodeURIComponent\('[^']*'\);[^\n]*/, "APP += '&a=' + encodeURIComponent('" + String(name).replace(/[\\']/g, '') + "');   // " + String(name).replace(/[\r\n]/g, '') + ' 학부모 신청 (영어 주소 ' + slug + ')');
  if (img) h = h.replace(/<meta property="og:image" content="[^"]*">/, '<meta property="og:image" content="' + img + '">');
  return h;
}
/* 11-26 학부모 신청을 ON 한 학원의 영어 주소 페이지가 깃허브에 없으면 만들어 줌 (토큰 없으면 건너뜀 · 그래도 404.html 이 열어 줌) */
function parentPagesEnsure_(acads) {
  if (!ogTok_()) return 0; let made = 0;
  try { const L = ogGh_('get', 'camp/p') || [], have = {}; L.forEach(f => { have[f.name] = 1; });
    const need = acads.filter(a => !have[slugOf_(a) + '.html']); if (!need.length) return 0;
    const tf = ogGh_('get', 'camp/p/misa.html'); if (!tf) return 0; const tpl = Utilities.newBlob(Utilities.base64Decode(tf.content.replace(/\n/g, ''))).getDataAsString('UTF-8');
    need.slice(0, 20).forEach(a => { const sl = slugOf_(a); ogGh_('put', 'camp/p/' + sl + '.html', { message: '학부모 신청 페이지 만듦 · ' + a, content: Utilities.base64Encode(parentPage_(tpl, a, sl, OG_BASE + 'camp/og-poster.jpg?v=10'), Utilities.Charset.UTF_8) }); made++; });
  } catch (e) { Logger.log('학부모 페이지 만들기: ' + e.message); }
  return made;
}
function parentPilotSet(token, acads) {
  const a = adm_(token); needCamp_(a);
  const L = (Array.isArray(acads) ? acads : []).map(x => String(x || '').replace(/,/g, ' ').trim().slice(0, 40)).filter((x, i, o) => x && o.indexOf(x) === i).slice(0, 300);
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정'), r = rows_('설정').find(x => String(x['항목']) === '학부모 신청 학원'), v = L.join(', ');
  if (r) sh.getRange(r._row, 2).setValues([[v]]); else sh.appendRow(['학부모 신청 학원', v, '학부모 신청을 받는 학원 (쉼표로) · 비우면 아무 학원도 안 받음 · 전체 = 모든 학원']);
  log_('관리자 ' + a.name, '설정 바꿈', '학부모 신청 학원 = ' + (v || '(없음)')); setMemoClear_();
  const made = parentPagesEnsure_(L.filter(x => x !== '전체'));
  return Object.assign(parentPilotData(token), { made });
}
function parentAcads_() {
  const open = acadOpen_(), set = {};
  rows_(SH.S).forEach(r => { const a = String(r['학원'] || '').trim(); if (a) set[a] = 1; });
  try { teachers_().forEach(t => (t.acads || []).forEach(a => { if (a) set[a] = 1; })); } catch (e) {}
  return Object.keys(set).filter(a => a !== GUEST_ACAD && a !== STAFF_ACAD && a !== NOACAD && (!open || open.includes(a)) && parentOk_(a)).sort((x, y) => x.localeCompare(y, 'ko'));
}
function parentInit() {
  const C = camp_();
  const pa = parentAcads_();
  /* 11-15 사용자: 학부모가 추가레슨 횟수 · 마스터클래스를 고름 → 교수진의 마스터클래스(악기 · 시간 · 금액) */
  const mcs = profPublic_().filter((p, i, a) => p.mc && a.findIndex(q => q.mc && q.n === p.n && q.i === p.i) === i).map(p => ({ n: p.n, i: p.i, min: +p.min || 45, fee: +p.fee || 0 }));
  let pre = '', early = []; try { pre = regPre_(C); early = pre ? earlyAcads_() : []; } catch (x) {}   /* 11-27 학원 접수 시작 전이면 학부모 화면에 「접수가 열리면 학원이 접수해요」 */
  return { ok: true, stg: qaOn_(), pre, early, shut: regShut_(C), open: C.base.member !== false && pa.length > 0, acads: pa, mcs, lessonMax: OPT.lessonMax, camp: { name: C.base.name, start: C.base.start, end: C.base.end, place: C.base.place }, consent: (C.consent.items || []).filter(x => x.on), refund: C.refund, roomCap: (C.opt || {}).roomCap || 4,
    /* 예상 참가비 (11-15): 학생 · 첫 보호자 · 동반가족 · 15개월 미만 × 차수, 지금 차수, 학생 회비 · 가족방 빈 자리 · 추가레슨 */
    price: { fees: ['학생', '회원의 첫번째 보호자', '회원의 그외 악기 안하는 동반가족', '동반가족 중 15개월 미만'].reduce((o, k) => { o[k] = C.fees[k] || []; return o; }, {}), rounds: C.rounds.map(r => ({ n: r.n, from: r.from, to: r.to })), ri: curRound_(C), dues: +(C.opt || {}).studentDues || 0, empty: +(C.opt || {}).roomEmptyFee || 0, lesson: +(C.opt || {}).lessonFee || 0, busBy: pa.reduce((o, a) => { const b = acadBank_(a); o[a] = (b && b.bus) || { r: 0, g: 0, b: 0, off: false, one: true }; return o; }, {}), roundsBy: pa.reduce((o, a) => { o[a] = acadRounds_(a, C).map(r => ({ n: r.n, from: r.from, to: r.to })); return o; }, {}) }, slugs: pa.reduce((o, a) => { o[slugOf_(a)] = a; return o; }, {}) };
}
function parentWho_(tok) { const v = tok && CacheService.getScriptCache().get('pt_' + tok); if (!v) throw new Error('들어온 지 오래되어 끊겼어요. 처음 화면에서 다시 들어와 주세요.'); return JSON.parse(v); }
function parentOut_(r) { return r ? { id: r.id, acad: r.acad, name: r.name, d: r.d, at0: r.at0, at: r.at, st: r.st, byAt: r.byAt, m: r.m || {}, bank: acadBank_(r.acad), sub: parentSub_(r.id, null, r) } : null; }
/* 학원이 이 신청을 담아 낸 접수 (11-15 사용자: 추가레슨 · 마스터클래스는 학원이 넣으니, 학부모에게 확정 금액 · 추가 비용을 보여 줌) */
function parentSub_(id, all, pr) {
  try {
    pr = pr || parentRows_().find(x => x.id === id);
    const pids = (pr && pr.m && Array.isArray(pr.m.pids)) ? pr.m.pids.map(String) : null;   /* 12-14 학부모 신청 없이 학원이 받은 돈: 고른 참가자ID 로 셈 */
    const sb = pids ? (all || loadSubs_()).find(x => (x.ppl || []).some(p => pids.includes(String(p.id)))) : (all || loadSubs_()).find(x => x.form && Array.isArray(x.form.preq) && x.form.preq.includes(id)); if (!sb) return null;
    const info = (sb.form && sb.form.info) || {};
    /* 11-24 학원 차수: 학부모가 학원에 처음 입금한 날(반려 빼고, 없으면 오늘)이 드는 학원 차수의 협회 금액 */
    pr = pr || parentRows_().find(x => x.id === id); const C = camp_(), AR = C.rounds, pd = String((pr && pr.at0) || '').slice(0, 10), ari = acadRi_(AR, /^\d{4}-\d{2}-\d{2}$/.test(pd) ? pd : '');   /* 11-25 학부모도 신청 기준: 처음 보낸 날의 협회 차수 금액 */
    /* 12-01 사용자(STG 마포): 한 접수에 여러 가족을 담으면 가족마다 「확정 금액」이 접수 전체 합계(7,940,000원)로 보이던 것 → 이 학부모 신청의 사람만 셈.
       담을 때 사람마다 info.pq = 신청ID 를 남기고(12-01부터), 예전 것은 이름(학생 · 보호자 · 동반가족)으로 맞춤 */
    const nm = v => bare_(v), d0 = (pr && pr.d) || {}, NM = new Set([...(d0.kids || []).map(k => nm(k.name)), ...(d0.fam || []).map(f => nm(f.name)), nm((d0.me || {}).name), nm(pr && pr.name)].filter(Boolean));
    const kOf = p => String(p.id).slice(String(sb.no).length + 1), mine = p => { const i = info[kOf(p)] || {}; return i.pq ? i.pq === id : NM.has(nm(p.name)); };
    const live = sb.ppl.filter(p => p.status === '정상' || p.status === '취소요청'), own = pids ? live.filter(p => pids.includes(String(p.id))) : live.filter(mine);
    const ppl = (pids || own.length || sb.form.preq.length > 1 ? own : live).map(p => { const k = String(p.id).slice(String(sb.no).length + 1), i = info[k] || {}, fa = (C.fees[i.type || p.type] || [])[ari];
      return { id: p.id, name: p.name, type: p.type || '', fee: !pids && fa != null && p.status === '정상' ? +fa || 0 : +p.fee || 0, afee: +p.fee || 0, lesson: +p.lesson || 0, dues: +p.dues || 0, room: +p.room || 0, les: +i.lessons || 0, mc: Array.isArray(i.mc) ? i.mc.length : 0, st: p.status }; });
    const bx = parentBus_((pr && pr.d) || {}, ((acadBank_((pr && pr.acad) || sb.acad) || {}).bus) || {});   /* 11-25 학원 버스비도 학부모 낼 금액에 */
    return { no: sb.no, round: sb.round || '', ari, aRound: AR[ari].n, aTo: AR[ari].to, ppl, bus: bx.amt, busN: bx.n, busPend: bx.pend, total: ppl.reduce((t, p) => t + p.fee + p.lesson + p.dues + p.room, 0) + bx.amt, assoc: ppl.reduce((t, p) => t + p.afee + p.lesson + p.dues + p.room, 0) };
  } catch (e) { return null; }
}
function parentLogin(name, phone, acad, consent) {
  const C = camp_(); if (C.base.member === false) return { ok: false, msg: '지금은 학원 접수를 받지 않아요.' };
  const nm = String(name || '').trim().replace(/\s+/g, ' '), ph = String(phone || '').replace(/\D/g, ''), ac = String(acad || '').trim();
  if (nm.length < 2 || nm.length > 20 || /[()|,]/.test(nm)) return { ok: false, msg: '보호자 이름을 2~20자로 넣어 주세요.' };
  if (!/^01\d{8,9}$/.test(ph)) return { ok: false, msg: '휴대전화를 확인해 주세요.' };
  if (!parentAcads_().includes(ac)) return { ok: false, msg: '다니는 학원을 목록에서 골라 주세요.' };
  const ce = consentErr_(consent); if (ce) return { ok: false, msg: ce };
  const Ca = CacheService.getScriptCache(), k = 'ptf_' + ph, n = +(Ca.get(k) || 0);
  if (n >= 10) return { ok: false, msg: '잠시 뒤 다시 해 주세요 (15분).' };
  const had = parentRows_().find(r => r.phone === ph && r.acad === ac);
  if (had && had.name !== nm) { Ca.put(k, String(n + 1), 900); return { ok: false, msg: '이 휴대전화로 「' + maskName_(had.name) + '」 님이 이미 신청했어요. 처음에 넣은 보호자 이름으로 넣어 주세요.' }; }
  consentLog_('학부모 신청', nm, ph, consent);
  const tok = Utilities.getUuid(); Ca.put('pt_' + tok, JSON.stringify({ nm, ph, ac }), 21600);
  log_(nm + '(' + ph.slice(-4) + ')', '학부모 신청 들어옴', ac);
  return { ok: true, token: tok, me: { name: nm, acad: ac, p4: ph.slice(-4) }, req: parentOut_(had) };
}
function parentClean_(d) {
  d = d || {}; const t = (v, n) => String(v == null ? '' : v).replace(/[\r|]/g, ' ').trim().slice(0, n);
  const yr = v => { const y = String(v || '').replace(/\D/g, '').slice(0, 6); return y; };
  const g = v => (v === '남' || v === '여') ? v : '';
  const mv = v => MOVES_[v] ? v : '';
  const PCN = profCanon_();
  const kids = (Array.isArray(d.kids) ? d.kids : []).slice(0, 8).map(x => { const a = parseInt(String(x.age == null ? '' : x.age).replace(/\D/g, ''), 10); const by = String(x.by || '').replace(/\D/g, '').slice(0, 4); return { mv: mv(x.mv), name: t(x.name, 20), inst: t(x.inst, 10), age: a >= 0 && a <= 99 ? a : '', by: /^(19|20)\d\d$/.test(by) ? by : '', go: ['간다', '안 간다', '모름'].includes(x.go) ? x.go : '간다', lessons: Math.max(0, Math.min(OPT.lessonMax, parseInt(x.lessons, 10) || 0)), mc: (Array.isArray(x.mc) ? x.mc : []).map(n => PCN(t(n, 30))).filter((n, i, a) => n && a.indexOf(n) === i && mcList_().some(m => m.n === n)).slice(0, 6) }; }).filter(x => x.name);
  const fam = (Array.isArray(d.fam) ? d.fam : []).slice(0, 12).map(x => ({ type: x.type === '15개월 미만' ? '15개월 미만' : '동반가족', name: t(x.name, 20), gender: g(x.gender), by: yr(x.by), mv: mv(x.mv) })).filter(x => x.name);
  return { kids, fam, me: { stu: !!(d.me || {}).stu, gender: g((d.me || {}).gender), by: yr((d.me || {}).by), go: (d.me || {}).go === false ? false : true, mv: mv((d.me || {}).mv), who: (d.me || {}).who === 'other' ? 'other' : 'me', name: t((d.me || {}).name, 20), rel: t((d.me || {}).rel, 10) }, room: { fam: !!(d.room || {}).fam, note: t((d.room || {}).note, 300) }, memo: t(d.memo, 300), car: t(d.car, 40) };
}
function parentSave(tok, d) {
  const u = parentWho_(tok), x = parentClean_(d);
  if (!x.kids.length) throw new Error('아이 이름을 1명 이상 넣어 주세요.');
  const lock = lock_();
  let out;
  try {
    const sh = parentSheet_(), L = parentRows_(), had = L.find(r => r.phone === u.ph && r.acad === u.ac);
    const ph = "'" + u.ph.replace(/(\d{3})(\d{3,4})(\d{4})/, '$1-$2-$3'), j = JSON.stringify(x);
    { const d = regShut_(); if (d && (!had || had.st === '취소')) throw new Error(shutMsg_(d)); }   /* 01-01 접수 마감 */
    if (had && had.st === '담음') throw new Error('학원 선생님이 이미 접수에 담아서 고칠 수 없어요. 바꿀 게 있으면 학원 선생님께 말씀해 주시거나, 아래 「취소 · 환불 요청」을 해 주세요.');   /* 11-28 사용자: 담은 뒤에는 학부모 수정 막기 */
    if (had) { sh.getRange(had._row, 2, 1, 7).setValues([[u.ac, u.nm, ph, j, had.at0, stamp_(), had.st === '담음' ? '바뀜' : had.st === '바뀜' ? '바뀜' : '보냄']]); if (had.st === '취소' && had.m && had.m.cx) { delete had.m.cx; sh.getRange(had._row, 12).setValue(JSON.stringify(had.m)); } if (had.m && (had.m.del || had.m.ed)) { delete had.m.del; delete had.m.ed; sh.getRange(had._row, 12).setValue(JSON.stringify(had.m)); } }   /* 취소한 뒤 다시 보내면 새로 참가 */
    else { const id = 'P' + String(L.reduce((m, r) => Math.max(m, +r.id.slice(1) || 0), 0) + 1).padStart(4, '0'); sh.appendRow([id, u.ac, u.nm, ph, j, stamp_(), stamp_(), '보냄', '', '']); }
    out = parentRows_().find(r => r.phone === u.ph && r.acad === u.ac);
  } finally { lock.releaseLock(); }
  log_(u.nm + '(' + u.ph.slice(-4) + ')', '학부모 신청 저장', u.ac + ' · 아이 ' + x.kids.length + ' · 가족 ' + x.fam.length);
  return { ok: true, req: parentOut_(out) };
}
/* 한 화면 신청 (11-15 사용자: 이름 · 전화 → 학원 → 아이(이름 · 전공 · 나이) → 가요/안 가요/몰라요 → 가족) — 들어가기 없이 보내기 한 번 */
function parentCheck_(name, phone, acad) {
  const nm = String(name || '').trim().replace(/\s+/g, ' '), ph = String(phone || '').replace(/\D/g, ''), ac = String(acad || '').trim();
  if (nm.length < 2 || nm.length > 20 || /[()|,]/.test(nm)) return { err: '보호자 이름을 2~20자로 넣어 주세요.' };
  if (!/^01\d{8,9}$/.test(ph)) return { err: '휴대전화를 확인해 주세요.' };
  if (!parentAcads_().includes(ac)) return { err: '다니는 학원을 목록에서 골라 주세요.' };
  const Ca = CacheService.getScriptCache(), k = 'ptf_' + ph, n = +(Ca.get(k) || 0);
  if (n >= 10) return { err: '잠시 뒤 다시 해 주세요 (15분).' };
  const had = parentRows_().find(r => r.phone === ph && r.acad === ac);
  if (had && had.name !== nm) { Ca.put(k, String(n + 1), 900); return { err: '이 휴대전화로 「' + maskName_(had.name) + '」 님이 이미 신청했어요. 처음에 넣은 보호자 이름으로 넣어 주세요.' }; }
  return { nm, ph, ac, had };
}
function parentLoad(name, phone, acad, pin) {
  const C = camp_(); if (C.base.member === false) return { ok: false, msg: '지금은 학원 접수를 받지 않아요.' };
  const c = parentCheck_(name, phone, acad); if (c.err) return { ok: false, msg: c.err };
  if (!c.had) return { ok: true, req: null };
  if (c.had.pin && c.had.pin !== pinHash_(c.had.id, String(pin || ''))) { const Ca = CacheService.getScriptCache(), k = 'ptf_' + c.ph; Ca.put(k, String(+(Ca.get(k) || 0) + 1), 900); return { ok: false, msg: '비밀번호 4자리가 맞지 않아요.' }; }
  return { ok: true, req: parentOut_(c.had) };
}
function parentSubmit(name, phone, acad, consent, d, pin, email) {
  const C = camp_(); if (C.base.member === false) return { ok: false, msg: '지금은 학원 접수를 받지 않아요.' };
  const c = parentCheck_(name, phone, acad); if (c.err) return { ok: false, msg: c.err };
  pin = String(pin || '');
  if (!/^\d{4}$/.test(pin)) return { ok: false, msg: '비밀번호 숫자 4자리를 넣어 주세요.' };
  if (c.had && c.had.pin && c.had.pin !== pinHash_(c.had.id, pin)) return { ok: false, msg: '비밀번호 4자리가 맞지 않아요. 처음 보낼 때 정한 숫자예요.' };
  const ce = consentErr_(consent); if (ce) return { ok: false, msg: ce };
  if (!c.had) consentLog_('학부모 신청', c.nm, c.ph, consent);
  const tok = Utilities.getUuid(); CacheService.getScriptCache().put('pt_' + tok, JSON.stringify({ nm: c.nm, ph: c.ph, ac: c.ac }), 600);
  email = String(email || '').trim().toLowerCase().slice(0, 80);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, msg: '이메일 주소를 확인해 주세요.' };
  const res = parentSave(tok, d);
  try { const r = parentRows_().find(x => x.id === res.req.id); if (r) { if (!r.pin) parentSheet_().getRange(r._row, 11).setValue(pinHash_(r.id, pin)); if (email) parentSheet_().getRange(r._row, 13).setValue(email); } } catch (e) {}
  try { const r = parentRows_().find(x => x.id === res.req.id); parentMail_(r, '캠프 신청을 학원에 보냈어요', ['학원: ' + r.acad, '학생: ' + (r.d.kids || []).map(k => k.name).join(', '), '같이 가는 가족: ' + ([(r.d.me || {}).go === false ? '' : r.name].concat((r.d.fam || []).map(f => f.name + '(' + f.type + ')')).filter(Boolean).join(', ') || '없음'), '', '학원 선생님이 권수 · 곡을 넣어 접수하면 확정 금액을 다시 알려 드려요.', '추가 개인레슨 · 마스터클래스는 학원이 넣고, 넣으면 비용이 더해져요.']); } catch (e) {}
  return res;
}
/* 첫 단계 (11-15 사용자: 이름 · 휴대전화 · 이메일 · 비밀번호 → 확인 → 다음 화면): 이 휴대전화로 낸 신청을 찾아 줌 */
function parentLookup(name, phone, pin) {
  const C = camp_(); if (C.base.member === false) return { ok: false, msg: '지금은 학원 접수를 받지 않아요.' };
  const nm = String(name || '').trim().replace(/\s+/g, ' '), ph = String(phone || '').replace(/\D/g, '');
  if (nm.length < 2 || nm.length > 20 || /[()|,]/.test(nm)) return { ok: false, msg: '보호자 이름을 2~20자로 넣어 주세요.' };
  if (!/^01\d{8,9}$/.test(ph)) return { ok: false, msg: '휴대전화를 확인해 주세요.' };
  if (!/^\d{4}$/.test(String(pin || ''))) return { ok: false, msg: '비밀번호 숫자 4자리를 넣어 주세요.' };
  const Ca = CacheService.getScriptCache(), k = 'ptf_' + ph, n = +(Ca.get(k) || 0);
  if (n >= 10) return { ok: false, msg: '잠시 뒤 다시 해 주세요 (15분).' };
  const L = parentRows_().filter(r => r.phone === ph);
  if (L.some(r => r.name !== nm)) { Ca.put(k, String(n + 1), 900); return { ok: false, msg: '이 휴대전화로 「' + maskName_(L[0].name) + '」 님이 이미 신청했어요. 처음에 넣은 보호자 이름으로 넣어 주세요.' }; }
  if (L.some(r => r.pin && r.pin !== pinHash_(r.id, String(pin)))) { Ca.put(k, String(n + 1), 900); return { ok: false, msg: '비밀번호 4자리가 맞지 않아요. 처음 보낼 때 정한 숫자예요.' }; }
  return { ok: true, reqs: L.map(parentOut_) };
}
/* 학부모 메일 (11-15): 이메일을 넣은 학부모에게 신청 · 접수 금액 · 입금 · 취소 소식 */
function parentMail_(r, title, lines) {
  if (!r || !r.email) return false;
  try { const C = camp_(), url = 'https:\/\/app.suzukimusickorea.org/camp/parent.html' + (String(setting_('테스트 로그인') || '').trim() ? '?test' : '');
    return sendMail_({ kind: '학부모', to: r.email, subject: '[' + C.base.name + '] ' + title, name: '한국스즈키음악협회', body: r.name + '님,\n\n' + title + '.\n\n' + lines.join('\n') + '\n\n내 신청 보기 · 입금 신고 · 취소: ' + url + '\n(이름 · 휴대전화 · 비밀번호 4자리로 들어와요)\n\n궁금한 점은 다니는 학원 선생님께 여쭤 주세요.' }); return true; } catch (e) { try { log_('시스템', '학부모 메일 실패', String(e)); } catch (x) {} return false; }
}
/* 학원이 학부모 신청을 담아 접수를 저장하면: 확정 금액이 바뀌었을 때만 메일 (추가레슨 · 마스터클래스 넣거나 바꿨을 때 포함) */
function parentNotifySubs_(nos) {
  try {
    const all = loadSubs_(), rows = parentRows_();
    all.filter(sb => nos.includes(sb.no) && sb.form && Array.isArray(sb.form.preq)).forEach(sb => sb.form.preq.forEach(id => {
      const r = rows.find(x => x.id === id); if (!r) return; const sub = parentSub_(id, all, r); if (!sub) return;
      const m = r.m || {}; if (m.lastTotal === sub.total) return;
      if (m.lastTotal != null) m.prevTotal = m.lastTotal; m.lastTotal = sub.total; m.totalAt = stamp_();
      if (!r.email) { parentMoneySet_(r, m); return; }
      const paid = (m.reps || []).filter(x => x.st === '확인').reduce((t, x) => t + x.amt, 0), ex = sub.ppl.reduce((t, p) => t + p.lesson, 0), bk = acadBank_(r.acad);
      parentMail_(r, (m.prevTotal == null ? '학원이 캠프 접수를 마쳤어요' : '캠프 접수 금액이 바뀌었어요') + ' (' + sub.no + ')', (m.prevTotal != null ? ['금액이 ' + (+m.prevTotal).toLocaleString('ko-KR') + '원에서 ' + sub.total.toLocaleString('ko-KR') + '원으로 바뀌었어요.', ''] : []).concat(sub.ppl.map(p => '- ' + p.name + ' ' + (p.fee + p.lesson + p.dues + p.room).toLocaleString('ko-KR') + '원' + (p.lesson ? ' (추가레슨 · 마스터클래스 ' + p.lesson.toLocaleString('ko-KR') + '원 포함)' : '')).concat(['', '확정 금액: ' + sub.total.toLocaleString('ko-KR') + '원' + (ex ? ' (추가레슨 · 마스터클래스 ' + ex.toLocaleString('ko-KR') + '원 포함)' : ''), '입금 확인: ' + paid.toLocaleString('ko-KR') + '원', sub.total > paid ? '더 보내 주실 금액: ' + (sub.total - paid).toLocaleString('ko-KR') + '원' : '다 내셨어요.', bk && bk.bank ? '학원 통장: ' + bk.bank + ' ' + bk.acct + ' (' + bk.holder + ')' + (bk.due ? ' · ' + bk.due + '까지 입금' : '') : ''])));
      parentMoneySet_(r, m);
    }));
  } catch (e) { try { log_('시스템', '학부모 접수 메일 실패', String(e)); } catch (x) {} }
}

/* ---------- 학부모 ↔ 학원 돈 (11-15 사용자: 학원 통장 · 입금 신고 · 취소 · 환불 요청, 처리는 그 학원 원장 · 선생님) ----------
 * 학원 통장은 원장이 선생님 화면에서 넣음(시트 「학원 통장」). 학부모 비밀번호 4자리(처음 보낼 때 정함, 해시로 저장). 돈 기록은 「학부모 신청」 시트 「돈」 칸 JSON:
 * { reps:[{at, nm(입금자명), date, amt, st:'신고'|'확인'|'반려', why, by, byAt}], cx:{at, why, bank, acct, holder, st:'요청'|'처리'|'반려'|'취소', amt, note, by, byAt} } */
const ABANK_SH = '학원 통장', ABANK_HEAD = ['학원', '은행', '계좌번호', '예금주', '고친 사람', '고친 때', '입금 마감', '버스 왕복', '버스 갈 때만', '버스 올 때만', '버스 없음', '편도 없음', '학원 1차 마감', '학원 2차 마감', '학원 3차 마감', '버스 방식', '버스 확정', '버스 고르기', '버스 은행', '버스 계좌번호', '버스 예금주'];   /* 11-25 버스비 계좌 따로 */   /* 11-25 버스 방식 = 나중(인원 보고 원장이 확정) */   /* 11-24 학원 차수 마감 (금액은 협회 차수 금액) */   /* 11-24 학원 단체 버스 1인 금액 (원장이 정함) */
function acadBank_(acad) { try { const r = rows_(ABANK_SH).find(x => String(x['학원']) === acad); if (!r) return null; const dv = r['입금 마감'], due = dv instanceof Date ? Utilities.formatDate(dv, TZ, 'yyyy-MM-dd') : String(dv || '').slice(0, 10); const dd = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : ''); const b2 = { bank: String(r['버스 은행'] || ''), acct: String(r['버스 계좌번호'] || '').replace(/^'/, ''), holder: String(r['버스 예금주'] || '') }; return { bank: String(r['은행'] || ''), acct: String(r['계좌번호'] || ''), holder: String(r['예금주'] || ''), due, bus: busOf_(r), bk2: b2.bank && b2.acct && b2.holder ? b2 : null, rd: [dd(r['학원 1차 마감']), dd(r['학원 2차 마감']), dd(r['학원 3차 마감'])] }; } catch (e) { return null; } }
/* 11-24 학원 차수: 협회 차수 이름 · 금액 그대로, 마감(to)만 학원이 정한 날 (비우면 협회 날) · from = 앞 차수 마감 다음 날 */
function acadRounds_(acad, C, b) { C = C || camp_(); const bb = (b === undefined ? acadBank_(acad) : b) || {}, rd = (bb.rd || []).slice(); const L = C.rounds.map((r, i) => ({ n: r.n, from: r.from, to: rd[i] || r.to, ato: r.to })); L.forEach((r, i) => { if (i) { const t = new Date(L[i - 1].to + 'T00:00:00'); t.setDate(t.getDate() + 1); r.from = Utilities.formatDate(t, TZ, 'yyyy-MM-dd'); } }); return L; }
function acadRi_(L, date) { const v = String(date || today_()).slice(0, 10), j = L.findIndex(r => v <= String(r.to || '9999')); return j < 0 ? L.length - 1 : j; }
function acadRoundSet(token, acad, arr) {
  const u = who_(token); acad = String(acad || '');
  let head = (u.heads || []).includes(acad); try { head = head || teachers_().some(t => t.name === u.name && t.role === '원장' && (t.acads || []).includes(acad)); } catch (e) {}   /* 12-04 관리자가 학원 화면(원장)으로 열어도 */
  if (!head) throw new Error('차수 마감은 그 학원 원장님만 정할 수 있어요.');
  const C = camp_(), A = C.rounds, v = A.map((r, i) => String((arr || [])[i] || '').trim().slice(0, 10));
  v.forEach((d, i) => { if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(A[i].n + ' 날짜를 골라 주세요.'); if (d && d > String(A[i].to)) throw new Error(A[i].n + ' 마감은 협회 ' + A[i].n + ' 마감(' + A[i].to + ')보다 늦을 수 없어요.'); });
  const E = v.map((d, i) => d || String(A[i].to)); E.forEach((d, i) => { if (i && d <= E[i - 1]) throw new Error(A[i].n + ' 마감은 ' + A[i - 1].n + ' 마감(' + E[i - 1] + ')보다 뒤여야 해요.'); });
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(ABANK_SH);
    if (!sh) { sh = ss.insertSheet(ABANK_SH); sh.setFrozenRows(1); sh.getRange('A:F').setNumberFormat('@'); }
    sh.getRange(1, 1, 1, ABANK_HEAD.length).setValues([ABANK_HEAD]).setFontWeight('bold');
    const w = [0, 1, 2].map(i => v[i] ? "'" + v[i] : ''), last = v[A.length - 1] ? "'" + v[A.length - 1] : '';
    const r = rows_(ABANK_SH).find(x => String(x['학원']) === acad);
    if (r) { sh.getRange(r._row, 5, 1, 3).setValues([[u.name, stamp_(), last]]); sh.getRange(r._row, 13, 1, 3).setValues([w]); } else sh.appendRow([acad, '', '', '', u.name, stamp_(), last, '', '', '', '', ''].concat(w));
  } finally { lock.releaseLock(); }
  log_(u.name, '학원 차수 마감', acad + ' ' + v.map((d, i) => A[i].n + ' ' + (d || '협회')).join(' · '));
  return { ok: true, pbank: acadBanks_(u.acads || []) };
}
function busOf_(r) { const n = k => +String(r[k] == null ? '' : r[k]).replace(/[^\d]/g, '') || 0, y = k => /^(예|y|true|1)$/i.test(String(r[k] || '').trim()); const later = String(r['버스 방식'] || '').trim() === '나중', cf = r['버스 확정']; const oz = String(r['버스 고르기'] || '').trim(), off0 = y('버스 없음'), one0 = !y('편도 없음'), o = oz ? { r: /r/.test(oz), g: /g/.test(oz), b: /b/.test(oz) } : { r: !off0, g: !off0 && one0, b: !off0 && one0 };   /* 11-25 받을 것 따로 (왕복 · 갈 때 · 올 때) */
  return { r: n('버스 왕복'), g: n('버스 갈 때만'), b: n('버스 올 때만'), off: oz ? !(o.r || o.g || o.b) : off0, one: oz ? (o.g || o.b) : one0, o, later, conf: later && cf ? (cf instanceof Date ? Utilities.formatDate(cf, TZ, 'yyyy-MM-dd HH:mm') : String(cf)) : '' }; }
/* 11-25 학부모 한 신청의 학원 버스비 (나중 방식이고 확정 전이면 pend) */
function parentBus_(d, B) { B = B || {}; const pr = v => v === 'bus' ? +B.r || 0 : v === 'go' ? +B.g || 0 : v === 'back' ? +B.b || 0 : 0; d = d || {}; const L = []; (d.kids || []).forEach(k => { if (k.name) L.push(k.mv); }); if (d.me && d.me.go !== false) L.push(d.me.mv); (d.fam || []).forEach(f => { if (f.type !== '15개월 미만') L.push(f.mv); });
  const on = L.filter(v => v === 'bus' || v === 'go' || v === 'back'), pend = !!(B.later && !B.conf); return { n: on.length, amt: B.off || pend ? 0 : on.reduce((t, v) => t + pr(v), 0), pend: !B.off && pend && on.length > 0 }; }
/* 11-24 원장님: 우리 학원 단체 버스 금액 · 버스 없음 · 편도 없음 */
function acadBusSet(token, acad, b) {
  const u = who_(token); acad = String(acad || '');
  let head = (u.heads || []).includes(acad); try { head = head || teachers_().some(t => t.name === u.name && t.role === '원장' && (t.acads || []).includes(acad)); } catch (e) {}   /* 12-04 관리자가 학원 화면(원장)으로 열어도 */
  if (!head) throw new Error('버스 금액은 그 학원 원장님만 정할 수 있어요.');
  b = b || {}; const n = v => Math.max(0, Math.min(1000000, +String(v == null ? '' : v).replace(/[^\d]/g, '') || 0));
  const oz = b.o ? ['r', 'g', 'b'].filter(k => b.o[k]).join(',') || '-' : '';   /* 11-25 받을 것 */ if (b.o) { b.off = oz === '-'; b.one = !!(b.o.g || b.o.b); }
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(ABANK_SH);
    if (!sh) { sh = ss.insertSheet(ABANK_SH); sh.setFrozenRows(1); sh.getRange('A:F').setNumberFormat('@'); }
    sh.getRange(1, 1, 1, ABANK_HEAD.length).setValues([ABANK_HEAD]).setFontWeight('bold');
    const r = rows_(ABANK_SH).find(x => String(x['학원']) === acad), v = [n(b.r), n(b.g), n(b.b), b.off ? '예' : '', b.one === false ? '예' : ''], md = b.later ? '나중' : '';
    if (r) { sh.getRange(r._row, 8, 1, 5).setValues([v]); const was = String(r['버스 방식'] || '').trim(); sh.getRange(r._row, 16).setValue(md); if (was !== md || !md) sh.getRange(r._row, 17).setValue(''); sh.getRange(r._row, 18).setValue(oz); } else sh.appendRow([acad, '', '', '', u.name, stamp_(), ''].concat(v, ['', '', '', md, '', oz]));
  } finally { lock.releaseLock(); }
  log_(u.name, '학원 버스 금액', acad);
  return { ok: true, pbank: acadBanks_(u.acads || []) };
}
/* 11-25 원장님: 인원 보고 버스 금액 확정 → 버스 고른 학부모에게 메일 */
function acadBusConfirm(token, acad, b) {
  const u = who_(token); acad = String(acad || '');
  if (!(u.heads || []).includes(acad)) throw new Error('버스 금액은 그 학원 원장님만 정할 수 있어요.');
  b = Object.assign({}, b || {}, { later: true }); if (!(+b.r || +b.g || +b.b)) throw new Error('버스 금액을 넣어 주세요.');
  acadBusSet(token, acad, b);
  const lock = lock_();
  try { const r = rows_(ABANK_SH).find(x => String(x['학원']) === acad); if (r) SpreadsheetApp.getActive().getSheetByName(ABANK_SH).getRange(r._row, 17).setValue(stamp_()); } finally { lock.releaseLock(); }
  const B = (acadBank_(acad) || {}).bus || {}, W = x => (+x || 0).toLocaleString('ko-KR') + '원'; let n = 0;
  parentRows_().filter(r => r.acad === acad && r.st !== '삭제' && !(r.m && r.m.cx && (r.m.cx.st === '취소' || r.m.cx.st === '처리'))).forEach(r => { const x = parentBus_(r.d, B); if (!x.n) return; n++;
    try { parentMail_(r, '학원 단체 버스비가 정해졌어요', ['버스 왕복 ' + W(B.r) + (B.one !== false ? ' · 갈 때만 ' + W(B.g) + ' · 올 때만 ' + W(B.b) : ''), '우리 가족 버스 ' + x.n + '명 · ' + W(x.amt), '신청서 화면에서 바뀐 금액을 볼 수 있어요.']); } catch (e) {} });
  log_(u.name, '학원 버스 금액 확정', acad + ' · 학부모 ' + n + '집');
  return { ok: true, n, pbank: acadBanks_(u.acads || []) };
}
/* 11-22 학원별 입금 마감일: 원장이 정함 (전체 마감 = 마지막 차수 끝날보다 늦을 수 없음 · 비우면 전체 마감) */
function acadDueSet(token, acad, due) {
  const u = who_(token); acad = String(acad || ''); due = String(due || '').trim();
  let head = (u.heads || []).includes(acad); try { head = head || teachers_().some(t => t.name === u.name && t.role === '원장' && (t.acads || []).includes(acad)); } catch (e) {}   /* 12-04 관리자가 학원 화면(원장)으로 열어도 */
  if (!head) throw new Error('입금 마감일은 그 학원 원장님만 정할 수 있어요.');
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('날짜를 골라 주세요.');
  if (due) { const R = (camp_().rounds || []).map(r => String(r.to || '')).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort(), last = R[R.length - 1]; if (last && due > last) throw new Error('전체 입금 마감(' + last + ')보다 늦게 잡을 수 없어요.'); if (due < today_()) throw new Error('지난 날짜는 고를 수 없어요.'); }
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(ABANK_SH);
    if (!sh) { sh = ss.insertSheet(ABANK_SH); sh.setFrozenRows(1); sh.getRange('A:G').setNumberFormat('@'); }
    sh.getRange(1, 1, 1, ABANK_HEAD.length).setValues([ABANK_HEAD]).setFontWeight('bold');
    const r = rows_(ABANK_SH).find(x => String(x['학원']) === acad);
    if (r) { sh.getRange(r._row, 5, 1, 3).setValues([[u.name, stamp_(), "'" + due]]); } else sh.appendRow([acad, '', '', '', u.name, stamp_(), "'" + due]);
  } finally { lock.releaseLock(); }
  log_(u.name, '학원 입금 마감', acad + ' ' + (due || '(전체 마감)'));
  return { ok: true, pbank: acadBanks_(u.acads || []) };
}
function acadBankSet(token, acad, b) {
  const u = who_(token); acad = String(acad || '');
  let head = (u.heads || []).includes(acad); try { head = head || teachers_().some(t => t.name === u.name && t.role === '원장' && (t.acads || []).includes(acad)); } catch (e) {}   /* 12-04 관리자가 학원 화면(원장)으로 열어도 */
  if (!head) throw new Error('학원 통장은 그 학원 원장님만 넣을 수 있어요.');
  const t = (v, n) => String(v == null ? '' : v).replace(/[|\r\n]/g, ' ').trim().slice(0, n);
  b = b || {}; const bank = t(b.bank, 20), acct = t(b.acct, 30).replace(/[^\d-]/g, ''), holder = t(b.holder, 20);
  if (!bank || !acct || !holder) throw new Error('은행 · 계좌번호 · 예금주를 모두 넣어 주세요.');
  const b2 = b.bk2 || null, B2 = b2 ? [t(b2.bank, 20), t(b2.acct, 30).replace(/[^\d-]/g, ''), t(b2.holder, 20)] : ['', '', ''];   /* 11-25 버스비 계좌 (끄면 비움) */
  if (b2 && !(B2[0] && B2[1] && B2[2])) throw new Error('버스비 계좌의 은행 · 계좌번호 · 예금주를 모두 넣어 주세요.');
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(ABANK_SH);
    if (!sh) { sh = ss.insertSheet(ABANK_SH); sh.getRange(1, 1, 1, ABANK_HEAD.length).setValues([ABANK_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('A:F').setNumberFormat('@'); }
    sh.getRange(1, 1, 1, ABANK_HEAD.length).setValues([ABANK_HEAD]).setFontWeight('bold');
    const r = rows_(ABANK_SH).find(x => String(x['학원']) === acad), row = [acad, bank, "'" + acct, holder, u.name, stamp_()];
    if (r) sh.getRange(r._row, 1, 1, row.length).setValues([row]); else { sh.appendRow(row); }
    const r2 = rows_(ABANK_SH).find(x => String(x['학원']) === acad); if (r2) sh.getRange(r2._row, 19, 1, 3).setValues([[B2[0], B2[1] ? "'" + B2[1] : '', B2[2]]]);
  } finally { lock.releaseLock(); }
  log_(u.name, '학원 통장', acad);
  return { ok: true, pbank: acadBanks_(u.acads || []) };
}
function acadBanks_(acads) { const o = {}; acads.forEach(a => { const b = acadBank_(a); if (b) o[a] = b; }); return o; }
const pinHash_ = (id, pin) => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'suzuki-parent|' + id + '|' + pin));
function parentAuth_(name, phone, acad, pin) {
  const c = parentCheck_(name, phone, acad); if (c.err) return c;
  if (!c.had) return { err: '보낸 신청이 없어요. 먼저 신청을 보내 주세요.' };
  if (c.had.pin && c.had.pin !== pinHash_(c.had.id, String(pin || ''))) { const Ca = CacheService.getScriptCache(), k = 'ptf_' + c.ph; Ca.put(k, String(+(Ca.get(k) || 0) + 1), 900); return { err: '비밀번호 4자리가 맞지 않아요.' }; }
  return c;
}
function parentMoneySet_(row, m, st) { const sh = parentSheet_(); sh.getRange(row._row, 12).setValue(JSON.stringify(m)); if (st) sh.getRange(row._row, 8).setValue(st); }
function parentPay(name, phone, acad, pin, p) {
  const c = parentAuth_(name, phone, acad, pin); if (c.err) return { ok: false, msg: c.err };
  p = p || {};
  /* 입금 신고 고치기 · 지우기 (11-15): 학원이 확인하기 전(신고 · 반려)만 */
  if (p.i !== undefined && p.i !== null && p.i !== '') {
    const lk = lock_(); let o2, what = '';
    try { const r = parentRows_().find(x => x.id === c.had.id), m = r.m || {}, L = m.reps || [], i = +p.i, x = L[i];
      if (!x) return { ok: false, msg: '그 입금 신고를 찾지 못했어요. 새로 열어 주세요.' };
      if (x.st === '확인') return { ok: false, msg: '학원이 이미 확인한 신고는 고치거나 지울 수 없어요. 학원 선생님께 말씀해 주세요.' };
      if (p.del) { L.splice(i, 1); what = '지움 ' + x.amt; }
      else { const n2 = String(p.nm || '').trim().slice(0, 20), d2 = String(p.date || '').slice(0, 10), a2 = Math.max(0, Math.min(50000000, +String(p.amt || '').replace(/[^\d]/g, '') || 0));
        if (!n2) return { ok: false, msg: '입금자명을 넣어 주세요.' }; if (!/^\d{4}-\d{2}-\d{2}$/.test(d2)) return { ok: false, msg: '입금일을 골라 주세요.' }; if (!a2) return { ok: false, msg: '금액을 넣어 주세요.' };
        L[i] = { at: stamp_(), nm: n2, date: d2, amt: a2, st: '신고', ed: (x.ed || 0) + 1, w: p.w === 'bus' ? 'bus' : (x.w || '') }; what = '고침 ' + x.amt + '→' + a2; }
      m.reps = L; parentMoneySet_(r, m); o2 = parentRows_().find(y => y.id === c.had.id); } finally { lk.releaseLock(); }
    log_(c.nm + '(' + c.ph.slice(-4) + ')', '학부모 입금 신고 ' + (p.del ? '지움' : '고침'), c.ac + ' · ' + what);
    return { ok: true, req: parentOut_(o2) };
  }
  const nm = String(p.nm || '').trim().slice(0, 20), date = String(p.date || '').slice(0, 10), amt = Math.max(0, Math.min(50000000, +String(p.amt || '').replace(/[^\d]/g, '') || 0));
  if (!nm) return { ok: false, msg: '입금자명을 넣어 주세요.' }; if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, msg: '입금일을 골라 주세요.' }; if (!amt) return { ok: false, msg: '금액을 넣어 주세요.' };
  const lock = lock_(); let out;
  try { const r = parentRows_().find(x => x.id === c.had.id), m = r.m || {}; m.reps = (m.reps || []).concat([{ at: stamp_(), nm, date, amt, st: '신고', w: p.w === 'bus' ? 'bus' : '' }]).slice(-20); parentMoneySet_(r, m); out = parentRows_().find(x => x.id === c.had.id); } finally { lock.releaseLock(); }
  log_(c.nm + '(' + c.ph.slice(-4) + ')', '학부모 입금 신고', c.ac + ' · ' + amt);
  return { ok: true, req: parentOut_(out) };
}
function parentCancel(name, phone, acad, pin, x) {
  const c = parentAuth_(name, phone, acad, pin); if (c.err) return { ok: false, msg: c.err };
  x = x || {}; const t = (v, n) => String(v == null ? '' : v).replace(/[|\r]/g, ' ').trim().slice(0, n);
  const lock = lock_(); let out, now = false;
  try {
    const r = parentRows_().find(y => y.id === c.had.id), m = r.m || {}, paid = (m.reps || []).some(y => y.st === '확인' || y.st === '신고');
    if (x.undo) { if (m.cx && m.cx.st === '요청') delete m.cx; parentMoneySet_(r, m); }
    else {
      const why = t(x.why, 200); if (!why) return { ok: false, msg: '취소 사유를 넣어 주세요.' };
      if (paid && (!t(x.bank, 20) || !t(x.acct, 30) || !t(x.holder, 20))) return { ok: false, msg: '환불 받을 은행 · 계좌번호 · 예금주를 넣어 주세요.' };
      now = !paid && r.st === '보냄';   /* 학원이 아직 담지 않았고 돈도 안 냈으면 바로 취소 */
      m.cx = { at: stamp_(), why, bank: t(x.bank, 20), acct: t(x.acct, 30).replace(/[^\d-]/g, ''), holder: t(x.holder, 20), st: now ? '취소' : '요청' };
      parentMoneySet_(r, m, now ? '취소' : '');
    }
    out = parentRows_().find(y => y.id === c.had.id);
  } finally { lock.releaseLock(); }
  try { if (!x.undo) parentMail_(out, now ? '캠프 신청을 취소했어요' : '취소 · 환불 요청을 학원에 보냈어요', ['사유: ' + String(x.why || '').slice(0, 200), now ? '' : '학원이 확인한 뒤 환불액을 알려 드려요.']); } catch (e) {}
  log_(c.nm + '(' + c.ph.slice(-4) + ')', x.undo ? '학부모 취소 요청 거둠' : now ? '학부모 신청 취소' : '학부모 취소 · 환불 요청', c.ac);
  return { ok: true, req: parentOut_(out) };
}
/* 학원(그 학원 선생님 · 원장): 입금 확인 · 반려, 취소 · 환불 처리 · 반려 */
function parentPayDo(token, id, i, ok, why) {
  const u = who_(token), r = parentRows_().find(x => x.id === String(id));
  if (!r || !pqStaff_(u, r.acad)) throw new Error('학부모 신청은 그 학원 선생님만 처리할 수 있어요.');   /* 12-07 원장 → 그 학원 선생님 */
  const lock = lock_();
  try { const m = r.m || {}, rp = (m.reps || [])[+i]; if (!rp) throw new Error('입금 신고를 찾지 못했어요.'); rp.st = ok ? '확인' : '반려'; rp.why = ok ? '' : String(why || '').slice(0, 100); rp.by = u.name; rp.byAt = stamp_(); parentMoneySet_(r, m); } finally { lock.releaseLock(); }
  try { const rp = (r.m.reps || [])[+i]; parentMail_(r, ok ? '학원이 입금을 확인했어요' : '입금 신고가 반려됐어요', [rp.date + ' · ' + rp.nm + ' · ' + (+rp.amt).toLocaleString('ko-KR') + '원', ok ? '' : '사유: ' + (rp.why || '-') + ' · 확인 후 다시 신고해 주세요.']); } catch (e) {}
  log_(u.name, ok ? '학부모 입금 확인' : '학부모 입금 반려', r.acad + ' · ' + r.name);
  return { ok: true, preq: parentFor_(pqAcads_(u), u.heads || []) };
}
/* 12-14 학원(그 학원 선생님): 잘못 들어간 입금 줄 지우기 — 확인한 줄 · 학원이 넣은 줄도. 지운 것은 m.dels 에 남김 · 메일 없음 */
function parentPayDel(token, id, i, at) {
  const u = who_(token), r = parentRows_().find(x => x.id === String(id));
  if (!r || !pqStaff_(u, r.acad)) throw new Error('학부모 입금은 그 학원 선생님만 지울 수 있어요.');
  const lock = lock_(); let rp;
  try { const m = r.m || {}, L = m.reps || []; rp = L[+i];
    if (!rp || (at && String(rp.at || '') !== String(at))) throw new Error('그 입금 줄을 찾지 못했어요. 새로 열어 주세요.');
    L.splice(+i, 1); m.reps = L; m.dels = (m.dels || []).concat([Object.assign({}, rp, { delBy: u.name, delAt: stamp_() })]).slice(-20); parentMoneySet_(r, m); } finally { lock.releaseLock(); }
  log_(u.name, '학부모 입금 줄 지움', r.acad + ' · ' + r.name + ' · ' + (rp.nm || '') + ' · ' + (rp.date || '') + ' · ' + rp.amt + ' · ' + (rp.st || ''));
  return { ok: true, preq: parentFor_(pqAcads_(u), u.heads || []) };
}
function parentCxDo(token, id, act, amt, note) {
  const u = who_(token), r = parentRows_().find(x => x.id === String(id));
  if (!r || !pqStaff_(u, r.acad)) throw new Error('학부모 신청은 그 학원 선생님만 처리할 수 있어요.');   /* 12-07 원장 → 그 학원 선생님 */
  const lock = lock_();
  try { const m = r.m || {}; if (!m.cx) throw new Error('취소 요청이 없어요.'); m.cx.st = act === '처리' ? '처리' : '반려'; m.cx.amt = Math.max(0, +String(amt || '').replace(/[^\d]/g, '') || 0); m.cx.note = String(note || '').slice(0, 200); m.cx.by = u.name; m.cx.byAt = stamp_(); parentMoneySet_(r, m, act === '처리' ? '취소' : ''); } finally { lock.releaseLock(); }
  try { const cx = r.m.cx; parentMail_(r, act === '처리' ? '취소 · 환불을 처리했어요' : '취소 요청이 반려됐어요', [act === '처리' ? '환불액: ' + (+cx.amt || 0).toLocaleString('ko-KR') + '원' + (cx.acct ? ' · 받으실 계좌 ' + cx.bank + ' ****' + String(cx.acct).replace(/\D/g, '').slice(-4) : '') : '참가는 그대로예요.', cx.note ? '학원 메모: ' + cx.note : '']); } catch (e) {}
  log_(u.name, act === '처리' ? '학부모 취소 · 환불 처리' : '학부모 취소 요청 반려', r.acad + ' · ' + r.name);
  return { ok: true, preq: parentFor_(pqAcads_(u), u.heads || []) };
}
/* 선생님 화면에 보내는 학부모 신청 (그 학원 것만, 휴대전화는 그 학원 선생님에게만) */
/* 12-15 사용자: 학부모가 신청 없이 보낸 입금 알림(note)은 원장만 봄 — heads 를 주면 원장이 아닌 학원의 알림 줄은 뺌 */
function parentFor_(acads, heads) { try { acads = acads.filter(parentOk_); if (!acads.length) return []; let L = parentRows_().filter(r => acads.includes(r.acad) && r.st !== '삭제');
  if (Array.isArray(heads)) L = L.map(r => { if (heads.includes(r.acad)) return r; const reps = ((r.m && r.m.reps) || []).filter(x => !x.note); if (r.m && r.m.mk && r.m.mk.by === '학부모 알림' && !reps.length) return null; return Object.assign({}, r, { m: Object.assign({}, r.m || {}, { reps }) }); }).filter(Boolean);
  const all = L.length ? loadSubs_() : []; return L.map(r => ({ id: r.id, acad: r.acad, name: r.name, phone: r.phone.replace(/(\d{3})(\d{3,4})(\d{4})/, '$1-$2-$3'), d: r.d, at0: r.at0, at: r.at, st: r.st, by: r.by, byAt: r.byAt, m: r.m || {}, sub: parentSub_(r.id, all, r) })); } catch (e) { return []; } }
/* 11-24 관리자: 학부모 신청 보기 (보기만 · 휴대전화는 뒤 4자리) */
function adminParentList(token) {
  see_(adm_(token), ['subs', 'fam']);
  const L = parentRows_(), all = L.length ? loadSubs_() : [];
  return L.map(r => ({ id: r.id, acad: r.acad, name: r.name, ph4: r.phone.slice(-4), d: r.d, at0: r.at0, at: r.at, st: r.st, by: r.by, byAt: r.byAt,
    reps: ((r.m || {}).reps || []).map(x => ({ st: x.st, amt: x.amt, date: x.date, w: x.w || '' })), cx: (r.m || {}).cx ? { st: r.m.cx.st } : null, sub: parentSub_(r.id, all, r) }));
}
/* 11-25 원장: 학부모 신청 고치기 · 삭제 (담기 전만 · 보호자 이름 · 휴대전화는 못 고침) */
function parentHeadRow_(token, id) {
  const u = who_(token), r = parentRows_().find(x => x.id === String(id));
  if (!r || !pqStaff_(u, r.acad)) throw new Error('학부모 신청은 그 학원 선생님만 고칠 수 있어요.');
  if (r.st === '담음') throw new Error('접수에 담은 신청이에요. 「내 신청 내역」에서 고쳐 주세요.');
  if (r.st === '삭제') throw new Error('이미 지운 신청이에요.');
  return { u, r };
}
function parentEditHead(token, id, d, memo) {
  const { u, r } = parentHeadRow_(token, id), x = parentClean_(Object.assign({}, r.d || {}, d || {}, { me: Object.assign({}, (r.d || {}).me || {}, (d || {}).me || {}) }));
  if (!x.kids.length) throw new Error('아이를 1명 이상 넣어 주세요.');
  if (x.kids.some(k => !k.name || !k.inst || k.age === '')) throw new Error('아이마다 이름 · 전공 · 나이를 넣어 주세요.');
  const note = String(memo || '').replace(/[\r|]/g, ' ').trim().slice(0, 200);
  const lock = lock_();
  try { const sh = parentSheet_(), m = r.m || {}; m.ed = { by: u.name, at: stamp_(), memo: note };
    sh.getRange(r._row, 5).setValue(JSON.stringify(x)); sh.getRange(r._row, 7).setValue(stamp_()); sh.getRange(r._row, 12).setValue(JSON.stringify(m));
  } finally { lock.releaseLock(); }
  try { const r2 = parentRows_().find(y => y.id === r.id); parentMail_(r2, '학원이 신청 내용을 고쳤어요', ['아이: ' + x.kids.map(k => k.name + '(' + k.inst + ', 만 ' + k.age + '세)').join(', '), x.fam.length ? '같이 가는 가족: ' + x.fam.map(f => f.name + '(' + f.type + ')').join(', ') : '', note ? '학원이 남긴 말: ' + note : '', '바꿀 게 있으면 신청서에서 고쳐 다시 보내 주세요.'].filter(Boolean)); } catch (e) {}
  log_(u.name, '학부모 신청 고침 (원장)', r.acad + ' · ' + r.name);
  return { ok: true, preq: parentFor_(pqAcads_(u), u.heads || []) };
}
function parentDelHead(token, id, why) {
  const { u, r } = parentHeadRow_(token, id), w = String(why || '').replace(/[\r|]/g, ' ').trim().slice(0, 100);
  if (!w) throw new Error('지우는 까닭을 넣어 주세요.');
  if (((r.m || {}).reps || []).some(x => x.st === '확인')) throw new Error('입금을 확인한 신청이에요. 삭제 대신 취소 · 환불로 처리해 주세요.');
  const lock = lock_();
  try { const sh = parentSheet_(), m = r.m || {}; m.del = { by: u.name, at: stamp_(), why: w };
    sh.getRange(r._row, 7, 1, 2).setValues([[stamp_(), '삭제']]); sh.getRange(r._row, 12).setValue(JSON.stringify(m));
  } finally { lock.releaseLock(); }
  try { parentMail_(r, '학원이 신청을 지웠어요', ['까닭: ' + w, '다시 신청하려면 신청서에서 고쳐 새로 보내 주세요.']); } catch (e) {}
  log_(u.name, '학부모 신청 삭제 (원장)', r.acad + ' · ' + r.name + ' · ' + w);
  return { ok: true, preq: parentFor_(pqAcads_(u), u.heads || []) };
}
/* 11-25 원장: 입금 내역 PDF (① 학부모 → 학원 ② 학원 → 협회 캠프 신청) · A4 · 휴대전화 · 계좌 · 접수번호 없음 */
function acadPayPdf(token, acad, o) {
  const u = who_(token); acad = String(acad || ''); o = o || {};
  if (!(u.heads || []).includes(acad)) throw new Error('입금 내역 PDF는 그 학원 원장님만 받을 수 있어요.');
  const st = ['ok', 'wait'].includes(o.st) ? o.st : 'all', w1 = o.p !== false, w2 = o.c !== false;
  const E = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const W = n => (+n || 0).toLocaleString('ko-KR'), md = v => String(v || '').slice(5, 10) || '-';
  const C = camp_(), now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), all = loadSubs_();
  const TH = 'background:#e3f2f1;border:1px solid #b9cfcd;padding:4px 5px;font-size:9.5pt;', TD = 'border:1px solid #cfd8d8;padding:4px 5px;font-size:9.5pt;text-align:center;', TL = TD + 'text-align:left;', TR = TD + 'text-align:right;', TF = 'background:#f1f5f5;font-weight:bold;';
  const box = L => '<table style="width:100%;border-collapse:collapse;margin:4px 0 6px"><tr>' + L.map(x => '<td style="border:1px solid #cfd8d8;padding:5px 8px;font-size:9.5pt;color:#555">' + E(x[0]) + '<br><b style="font-size:12pt;color:#111">' + E(x[1]) + '</b></td>').join('') + '</tr></table>';
  const tbl = (H, rows, foot) => '<table style="width:100%;border-collapse:collapse"><tr>' + H.map(h => '<th style="' + TH + '">' + E(h) + '</th>').join('') + '</tr>' + rows.join('') + (foot || '') + '</table>';
  let h1 = '', h2 = '';
  if (w1) {
    const AR = acadRounds_(acad, C), L = [];
    parentFor_([acad]).forEach(r => { const reps = (r.m && r.m.reps) || [], bill = (r.sub && r.sub.total) || 0, kids = ((r.d || {}).kids || []).map(k => k.name).filter(Boolean).join(' · ');
      if ((r.m && r.m.cx && (r.m.cx.st === '취소' || r.m.cx.st === '처리'))) return;
      if (!reps.length) { L.push({ g: r.name, k: kids, nm: '', d: '', rd: '', bill, amt: 0, st: '전' }); return; }
      reps.forEach(p => { const j = acadRi_(C.rounds, String(r.at0 || '').slice(0, 10)); L.push({ g: r.name, k: kids, nm: p.nm || '', d: p.date || '', rd: p.w === 'bus' ? '-' : (C.rounds[j] || {}).n || '', bill: p.w === 'bus' ? ((r.sub && r.sub.bus) || 0) : bill - ((r.sub && r.sub.bus && reps.some(q => q.w === 'bus')) ? r.sub.bus : 0), amt: +p.amt || 0, st: p.st || '신고', w: p.w === 'bus' ? '버스비' : '' }); }); });
    const V = L.filter(x => st === 'all' || (st === 'ok' ? x.st === '확인' : x.st === '신고'));
    const tb = V.reduce((t, x) => t + x.bill, 0), ta = V.reduce((t, x) => t + (x.st === '반려' ? 0 : x.amt), 0), tok = V.reduce((t, x) => t + (x.st === '확인' ? x.amt : 0), 0);
    h1 = '<h2 style="font-size:12pt;color:#0b6f6c;margin:14px 0 4px">① 학부모 → 학원 입금</h2>' + box([['신청', V.length + '건'], ['낼 금액', W(tb) + '원'], ['입금 신고', W(ta) + '원'], ['확인한 돈', W(tok) + '원']]) +
      (V.length ? tbl(['보호자', '학생', '계좌', '입금자명', '입금일', '차수(신청일)', '낼 금액', '입금 신고', '차이', '상태'], V.map(x => { const df = x.bill && x.st !== '전' ? x.amt - x.bill : 0;
        return '<tr><td style="' + TL + '"><b>' + E(x.g) + '</b></td><td style="' + TL + '">' + E(x.k) + '</td><td style="' + TD + '">' + E(x.w || '참가비') + '</td><td style="' + TD + '">' + E(x.nm || '-') + '</td><td style="' + TD + '">' + md(x.d) + '</td><td style="' + TD + '">' + E(x.rd || '-') + '</td><td style="' + TR + '">' + (x.bill ? W(x.bill) : '담기 전') + '</td><td style="' + TR + '">' + (x.amt ? W(x.amt) : '-') + '</td><td style="' + TR + '">' + (!df ? '-' : df < 0 ? '<span style="color:#b4423a">' + W(-df) + ' 모자람</span>' : '<span style="color:#2f7a4b">' + W(df) + ' 더 냄</span>') + '</td><td style="' + TD + '">' + (x.st === '확인' ? '확인' : x.st === '신고' ? '확인 기다림' : x.st === '반려' ? '반려' : '입금 전') + '</td></tr>'; }),
        '<tr><td colspan="6" style="' + TL + TF + '">합계 (' + V.length + '건)</td><td style="' + TR + TF + '">' + W(tb) + '</td><td style="' + TR + TF + '">' + W(ta) + '</td><td style="' + TD + TF + '"></td><td style="' + TD + TF + '"></td></tr>') : '<p style="color:#888">없어요.</p>');
  }
  if (w2) {
    const L = [];
    all.filter(sb => sb.acad === acad).forEach(sb => sb.ppl.forEach(p => {
      if (p.status === '취소' && +p.cxFee > 0) { const pd = +p.paidAmt || 0; L.push({ n: p.name, kind: '취소 수수료', inst: p.inst || '', who: sb.owner, bill: +p.cxFee, rep: '', paid: pd, st: pd >= +p.cxFee ? '확인' : pd > 0 ? '일부' : '전', cx: false }); return; }   /* 11-27 입금 전 취소 수수료도 PDF 청구에 */
      if (p.status !== '정상' && p.status !== '취소요청') return;
      const bill = (+p.fee || 0) + (+p.lesson || 0) + (+p.dues || 0) + (+p.room || 0), paid = +p.paidAmt || 0, rw = p.rep && p.rep.rows && p.rep.rows[p.id] || {};
      const s2 = bill && paid >= bill ? '확인' : p.pay === '신고' ? '신고' : paid > 0 ? '일부' : '전';
      L.push({ n: p.name, kind: p.kind === '가족' ? (p.type || '가족') : p.kind || '', inst: p.inst || '', who: sb.owner, bill, rep: rw.date || (p.rep && p.rep.date) || '', paid, st: s2, cx: p.status === '취소요청' }); }));
    const V = L.filter(x => st === 'all' || (st === 'ok' ? x.st === '확인' : x.st === '신고'));
    const cb = V.reduce((t, x) => t + x.bill, 0), cp = V.reduce((t, x) => t + x.paid, 0);
    h2 = '<h2 style="font-size:12pt;color:#0b6f6c;margin:16px 0 4px">② 학원 → 협회 입금 (캠프 신청)</h2>' + box([['참가자', V.length + '명'], ['청구', W(cb) + '원'], ['협회 확인', W(cp) + '원'], ['남은 돈', W(Math.max(0, cb - cp)) + '원']]) +
      (V.length ? tbl(['이름', '구분', '악기', '접수 교사', '청구', '신고일', '협회 확인', '상태'], V.map(x => '<tr><td style="' + TL + '"><b>' + E(x.n) + '</b>' + (x.cx ? ' <span style="color:#a86a00">(취소 요청)</span>' : '') + '</td><td style="' + TD + '">' + E(x.kind) + '</td><td style="' + TD + '">' + E(x.inst || '-') + '</td><td style="' + TD + '">' + E(x.who) + '</td><td style="' + TR + '">' + W(x.bill) + '</td><td style="' + TD + '">' + md(x.rep) + '</td><td style="' + TR + '">' + (x.paid ? W(x.paid) : '-') + '</td><td style="' + TD + '">' + (x.st === '확인' ? '입금 확인' : x.st === '신고' ? '신고 · 확인 중' : x.st === '일부' ? '일부 확인' : '<span style="color:#b4423a">입금 전</span>') + '</td></tr>'),
        '<tr><td colspan="4" style="' + TL + TF + '">합계 (' + V.length + '명)</td><td style="' + TR + TF + '">' + W(cb) + '</td><td style="' + TD + TF + '"></td><td style="' + TR + TF + '">' + W(cp) + '</td><td style="' + TD + TF + '"></td></tr>') : '<p style="color:#888">없어요.</p>');
  }
  const html = '<html><head><meta charset="utf-8"><style>@page{size:A4;margin:14mm 12mm}body{font-family:"Noto Sans KR","Malgun Gothic",sans-serif;color:#111;font-size:10pt}</style></head><body>' +
    '<table style="width:100%;border-bottom:2px solid #0f8a86;margin-bottom:8px"><tr><td style="padding-bottom:6px"><b style="font-size:15pt">' + E(C.base.name || '캠프') + ' · 입금 내역</b><br><span style="color:#555;font-size:9pt">' + E(acad) + ' · 출력 ' + now + ' · ' + (st === 'all' ? '전체' : st === 'ok' ? '확인된 것만' : '확인 기다림만') + '</span></td><td style="text-align:right;color:#555;font-size:9pt;vertical-align:bottom;padding-bottom:6px">한국스즈키음악협회<br>학원 보관용</td></tr></table>' +
    (h1 || '') + (h2 || '') + '<p style="text-align:right;margin-top:20px">확인 &nbsp; <span style="display:inline-block;min-width:140px;border-bottom:1px solid #999;text-align:right">원장 ' + E(u.name) + '</span></p></body></html>';
  const name = acad + '_입금내역_' + Utilities.formatDate(new Date(), TZ, 'MMdd') + '.pdf';
  const pdf = Utilities.newBlob(html, 'text/html', 'p.html').getAs('application/pdf');
  log_(u.name, '입금 내역 PDF', acad + ' · ' + st);
  return { name, b64: Utilities.base64Encode(pdf.getBytes()) };
}
/* 11-27 학부모 입금 신고 · 원장이 받은 돈이 있는지 (반려된 신고는 빼고) */
let PQ_NOW = [];
function parentPaid_(r) { return ((r && r.m && r.m.reps) || []).some(x => x.st === '신고' || x.st === '확인'); }
function parentGate_(sb) {
  const ids = (sb && sb.form && Array.isArray(sb.form.preq)) ? sb.form.preq.map(String) : []; if (!ids.length) return [];
  const R = parentRows_();   /* 11-27 사용자: 입금 신고 전이어도 원장 · 선생님이 믿고 담을 수 있음 (화면에서 한 번 물음) */
  return ids.filter(id => R.some(x => x.id === id && x.acad === sb.acad));
}
function parentMarkMany_(ids, u) {
  const R = parentRows_(), sh = parentSheet_(), at = stamp_(), lock = lock_();
  try { ids.forEach(id => { const r = R.find(x => x.id === id); if (r && (u.acads || []).includes(r.acad) && (r.st === '보냄' || r.st === '바뀜')) sh.getRange(r._row, 8, 1, 3).setValues([['담음', u.name, at]]); }); } finally { lock.releaseLock(); }
}
/* 11-27 원장: 학부모가 신고하지 않고 학원에 직접 낸 돈(현금 · 직접 이체)을 넣음 → 바로 「확인」 */
function parentPayAdd(token, id, p) {
  const u = who_(token), r = parentRows_().find(x => x.id === String(id));
  if (!r || !pqStaff_(u, r.acad)) throw new Error('받은 돈 넣기는 그 학원 선생님만 할 수 있어요.');
  if (r.st === '취소' || r.st === '삭제') throw new Error('취소한 신청이에요.');
  p = p || {};
  const nm = String(p.nm || '').trim().slice(0, 20), date = String(p.date || '').slice(0, 10), amt = Math.max(0, Math.min(50000000, +String(p.amt || '').replace(/[^\d]/g, '') || 0));
  if (!nm) throw new Error('입금자명을 넣어 주세요.'); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('받은 날을 골라 주세요.'); if (!amt) throw new Error('금액을 넣어 주세요.');
  const lock = lock_();
  try { const m = r.m || {}; m.reps = (m.reps || []).concat([{ at: stamp_(), nm, date, amt, st: '확인', by: u.name, byAt: stamp_(), head: 1 }]).slice(-20); parentMoneySet_(r, m); } finally { lock.releaseLock(); }
  try { parentMail_(r, '학원이 받은 돈을 넣었어요', [date + ' · ' + nm + ' · ' + amt.toLocaleString('ko-KR') + '원', '학원이 곧 캠프 접수를 해요.']); } catch (e) {}
  log_(u.name, '학부모 받은 돈 넣기', r.acad + ' · ' + r.name + ' · ' + amt);
  return { ok: true, preq: parentFor_(u.acads || [], u.heads || []) };
}
/* 12-14 사용자(마포): 학부모 신청 없이 선생님이 접수한 학생 — 학원이 받은 돈 넣기.
   학부모 신청 행을 새로 만듦(상태 담음 · m.src 학원 · m.pids 고른 참가자ID · 휴대전화 · 메일 없음) → 학부모 입금 · PDF · 관리자 입금 전체에 같이 셈 */
function parentPayDirect(token, acad, p) {
  const u = who_(token); acad = String(acad || '');
  if (!pqStaff_(u, acad)) throw new Error('받은 돈 넣기는 그 학원 선생님만 할 수 있어요.');
  p = p || {};
  const pids = Array.from(new Set((Array.isArray(p.pids) ? p.pids : []).map(String).filter(Boolean))).slice(0, 12);
  const g = String(p.g || '').replace(/[\r|]/g, ' ').trim().slice(0, 20), nm = String(p.nm || '').trim().slice(0, 20), date = String(p.date || '').slice(0, 10), amt = Math.max(0, Math.min(50000000, +String(p.amt || '').replace(/[^\d]/g, '') || 0));
  if (!pids.length) throw new Error('돈을 낸 참가자를 골라 주세요.');
  if (!nm) throw new Error('입금자명을 넣어 주세요.'); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('받은 날을 골라 주세요.'); if (!amt) throw new Error('금액을 넣어 주세요.');
  const all = loadSubs_(), sbs = all.filter(sb => sb.acad === acad && (sb.ppl || []).some(x => pids.includes(String(x.id))));
  if (sbs.length !== 1) throw new Error(sbs.length ? '한 번에 같은 접수에 있는 사람만 골라 주세요.' : '우리 학원 접수에서 그 사람을 찾지 못했어요.');
  const sb = sbs[0], P = sb.ppl.filter(x => pids.includes(String(x.id)) && x.status !== '취소');
  if (P.length !== pids.length) throw new Error('취소했거나 없는 참가자가 있어요. 새로 열어 주세요.');
  const R = parentRows_(), info = (sb.form && sb.form.info) || {}, kOf = x => String(x.id).slice(String(sb.no).length + 1);
  /* 이미 학부모 신청(또는 앞서 넣은 받은 돈)에 있는 사람은 그쪽으로 */
  const live = R.filter(r => r.acad === acad && r.st !== '삭제' && !(r.m && r.m.cx && (r.m.cx.st === '취소' || r.m.cx.st === '처리')));
  for (const x of P) {
    const i = info[kOf(x)] || {}, h = (i.pq && live.find(r => r.id === i.pq && !(r.m && r.m.src === '학원'))) || live.find(r => r.m && Array.isArray(r.m.pids) && r.m.pids.map(String).includes(String(x.id)));
    if (h) throw new Error(x.name + ' 님은 ' + h.name + ' 보호자 ' + (h.m && h.m.src === '학원' ? '받은 돈 줄' : '학부모 신청') + '에 있어요. 그 줄로 넣어 주세요.');
  }
  const kids = P.map(x => ({ name: x.name, inst: x.inst || '', age: '', go: '간다' }));
  const lock = lock_(); let id;
  try { const sh = parentSheet_(), L = parentRows_(); id = 'P' + String(L.reduce((m, r) => Math.max(m, +r.id.slice(1) || 0), 0) + 1).padStart(4, '0');
    const m = { src: '학원', pids: P.map(x => String(x.id)), no: sb.no, mk: { by: u.name, at: stamp_() }, reps: [{ at: stamp_(), nm, date, amt, st: '확인', by: u.name, byAt: stamp_(), head: 1 }] };
    sh.appendRow([id, acad, g || nm, '', JSON.stringify({ kids, me: { go: false }, fam: [], room: {} }), stamp_(), stamp_(), '담음', u.name, stamp_(), '', JSON.stringify(m), '']);
  } finally { lock.releaseLock(); }
  log_(u.name, '받은 돈 넣기 (학부모 신청 없이)', acad + ' · ' + (g || nm) + ' · ' + P.map(x => x.name).join(', ') + ' · ' + amt);
  return { ok: true, id, preq: parentFor_(pqAcads_(u), u.heads || []) };
}
/* 12-15 사용자: 학부모 신청 없이 선생님이 접수한 학생의 학부모가 「학원 통장에 언제 · 누구 이름으로 · 얼마 냈어요」를 알림 (로그인 없음).
   그 학원 접수 명단에 학생 이름이 있을 때만 받음 → 원장 「학부모 입금」에 「학원 확인 전」(확인 · 반려). 형제는 쉼표로 여러 명 (같은 접수에 있을 때) */
function parentPayNote(acad, p) {
  const C = camp_(); if (C.base.member === false) return { ok: false, msg: '지금은 학원 접수를 받지 않아요.' };
  acad = String(acad || '').trim(); p = p || {};
  if (!parentAcads_().includes(acad)) return { ok: false, msg: '다니는 학원을 목록에서 골라 주세요.' };
  const kids = Array.from(new Set(String(p.kid || '').split(/[,，·\/]+/).map(s => s.replace(/\s+/g, '')).filter(Boolean))).slice(0, 6);
  const g = String(p.g || '').replace(/[\r\n|]/g, ' ').trim().slice(0, 20), ph = String(p.ph || '').replace(/\D/g, '');
  const nm = String(p.nm || '').trim().slice(0, 20), date = String(p.date || '').slice(0, 10), amt = Math.max(0, Math.min(50000000, +String(p.amt || '').replace(/[^\d]/g, '') || 0));
  if (!kids.length) return { ok: false, msg: '학생 이름을 넣어 주세요.' };
  if (!/^01\d{8,9}$/.test(ph)) return { ok: false, msg: '휴대전화를 확인해 주세요.' };
  if (!nm) return { ok: false, msg: '입금자명을 넣어 주세요.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today_()) return { ok: false, msg: '입금일을 확인해 주세요.' };
  if (!amt) return { ok: false, msg: '금액을 넣어 주세요.' };
  const Ca = CacheService.getScriptCache(), ck = 'pnf_' + ph, nf = +(Ca.get(ck) || 0);
  if (nf >= 10) return { ok: false, msg: '잠시 뒤 다시 해 주세요 (15분).' };
  const miss = () => Ca.put(ck, String(nf + 1), 900);
  const all = loadSubs_().filter(sb => sb.acad === acad), hits = [];
  for (const k of kids) {
    const H = []; all.forEach(sb => (sb.ppl || []).forEach(x => { if (x.status !== '취소' && x.kind === '학생' && String(x.name || '').replace(/\s+/g, '') === k) H.push({ sb, x }); }));
    if (!H.length) { miss(); return { ok: false, msg: '「' + k + '」 학생이 ' + acad + ' 접수 명단에 없어요. 이름을 확인하거나 학원 선생님께 접수했는지 여쭤 주세요.' }; }
    if (H.length > 1) return { ok: false, msg: '「' + k + '」 이름이 접수 명단에 둘 있어요. 학원 선생님께 직접 알려 주세요.' };
    hits.push(H[0]);
  }
  const sb = hits[0].sb; if (hits.some(h => h.sb.no !== sb.no)) return { ok: false, msg: '형제가 서로 다른 접수에 있어요. 한 명씩 따로 알려 주세요.' };
  const P = hits.map(h => h.x), R = parentRows_(), info = (sb.form && sb.form.info) || {}, kOf = x => String(x.id).slice(String(sb.no).length + 1);
  const live = R.filter(r => r.acad === acad && r.st !== '삭제' && !(r.m && r.m.cx && (r.m.cx.st === '취소' || r.m.cx.st === '처리')));
  let row = null;
  for (const x of P) {
    const i = info[kOf(x)] || {}, pq = i.pq && live.find(r => r.id === i.pq && !(r.m && r.m.src === '학원'));
    if (pq) return { ok: false, msg: x.name + ' 학생은 학부모 신청으로 들어와 있어요. 위 「보호자 확인」으로 들어와 「입금 신고」를 해 주세요.' };
    const h = live.find(r => r.m && r.m.src === '학원' && Array.isArray(r.m.pids) && r.m.pids.map(String).includes(String(x.id)));
    if (h) { if (row && row.id !== h.id) return { ok: false, msg: '형제가 학원 입금 줄에 따로 있어요. 한 명씩 따로 알려 주세요.' }; row = h; }
  }
  const rep = { at: stamp_(), nm, date, amt, st: '신고', ph, g, note: 1 };
  const lock = lock_(); let id;
  try {
    if (row) {
      const r = parentRows_().find(x => x.id === row.id), m = r.m || {}, L = m.reps || [];
      if (L.some(y => y.st === '신고' && y.nm === nm && y.date === date && +y.amt === amt)) return { ok: false, msg: '같은 입금 알림을 이미 보냈어요. 학원이 통장을 보고 확인해요.' };
      m.pids = Array.from(new Set((m.pids || []).map(String).concat(P.map(x => String(x.id)))));
      m.reps = L.concat([rep]).slice(-20); parentMoneySet_(r, m); id = r.id;
    } else {
      const sh = parentSheet_(), L = parentRows_(); id = 'P' + String(L.reduce((mx, r) => Math.max(mx, +r.id.slice(1) || 0), 0) + 1).padStart(4, '0');
      const m = { src: '학원', pids: P.map(x => String(x.id)), no: sb.no, mk: { by: '학부모 알림', at: stamp_() }, reps: [rep] };
      sh.appendRow([id, acad, g || nm, '', JSON.stringify({ kids: P.map(x => ({ name: x.name, inst: x.inst || '', age: '', go: '간다' })), me: { go: false }, fam: [], room: {} }), stamp_(), stamp_(), '담음', '', '', '', JSON.stringify(m), '']);
    }
  } finally { lock.releaseLock(); }
  log_((g || nm) + '(' + ph.slice(-4) + ')', '학부모 입금 알림 (신청 없이)', acad + ' · ' + P.map(x => x.name).join(', ') + ' · ' + amt);
  return { ok: true, id, kids: P.map(x => x.name), acad };
}
/* 12-14 학부모 신청 없이 넣은 줄에 같은 사람 몫 돈 더 넣기는 parentPayAdd 그대로 (메일은 이메일 없어 안 감) */
function parentMark(token, id) {   /* 11-27부터 화면에서 안 부름 (담음은 접수를 낸 뒤 parentMarkMany_) · 옛 화면 캐시용으로 남김 */
  const u = who_(token), r = parentRows_().find(x => x.id === String(id));
  if (!r || !(u.acads || []).includes(r.acad)) throw new Error('신청을 찾지 못했어요.');   /* 11-25 담기는 같은 학원 선생님 누구나 (입금 확인 · 취소 처리 · 고치기 · 삭제는 원장만) */
  const lock = lock_();
  try { parentSheet_().getRange(r._row, 8, 1, 3).setValues([['담음', u.name, stamp_()]]); } finally { lock.releaseLock(); }
  return { ok: true, preq: parentFor_(u.acads || [], u.heads || []) };
}

/* ---------------- 접수 읽고 쓰기 ---------------- */
/* 11-30 사용자: 앙상블 「함께하는 학원」 찾기 = 캠프 신청한 학원 (취소만 남은 접수 · 비회원 · 관계자 빼고) */
function campAcads_(all) {
  const set = {}; (all || []).forEach(sb => { if (sb && sb.acad && (sb.ppl || []).some(p => p.status !== '취소')) set[sb.acad] = 1; });
  return Object.keys(set).filter(x => x !== GUEST_ACAD && x !== STAFF_ACAD && x !== NOACAD).sort((x, y) => x.localeCompare(y, 'ko'));
}
function loadSubs_() {
  const admin = adminMap_(); let cn = null; try { cn = profCanon_(); } catch (e) {}
  return rows_(SH.SUB).filter(r => r['접수번호']).map(r => {
    const js = ['JSON_1', 'JSON_2', 'JSON_3', 'JSON_4'].map(k => String(r[k] || '')).join('');
    let sb; try { sb = JSON.parse(retype_(js)); } catch (e) { return null; }
    applyAdmin_(sb, admin);
    if (cn) try { canonSub_(sb, cn); } catch (e) {}
    { const u = r['수정일시']; sb.upAt = u instanceof Date ? Utilities.formatDate(u, TZ, 'yyyy-MM-dd HH:mm:ss') : String(u || ''); }   /* 11-29 새 접수 경고: 레슨 횟수가 바뀐 때 */
    return sb;
  }).filter(Boolean);
}

/** 운영진이 참가자 시트에 적은 입금 확인 → 접수 내용에 반영 (선생님 화면은 이 값을 바꿀 수 없음) */
function adminMap_() {
  const m = {};
  rows_(SH.P).forEach(r => {
    const id = String(r['참가자ID'] || ''); if (!id) return;
    const v = { date: dstr_(r['[운영진] 입금확인일']), amt: +String(r['[운영진] 입금확인액'] || '').replace(/[^\d]/g, '') || 0, memo: String(r['[운영진] 메모'] || '') };
    /* 12-12 사용자 (청담 이예서 · 이희서): 같은 참가자ID가 취소 줄 + 정상 줄 두 개면 정상 줄 · 입금 확인 있는 줄을 앞세움 (뒤 줄의 빈 칸이 덮지 않게) */
    v._rk = (String(r['상태'] || '') !== '취소' ? 2 : 0) + (v.amt > 0 ? 1 : 0);
    if (!m[id] || v._rk >= m[id]._rk) m[id] = v;
  });
  return m;
}
function applyAdmin_(sb, admin) {
  const liveId = {}; (sb.ppl || []).forEach(p => { if (p.status !== '취소') liveId[p.id] = 1; });
  (sb.ppl || []).forEach(p => {
    const a = p.status === '취소' && liveId[p.id] ? null : admin[p.id];   /* 12-12: 다시 접수한 정상 줄이 있으면 옛 취소 줄엔 입금 확인을 붙이지 않음 (두 번 세지 않게) */
    if (a && a.amt > 0) {
      p.paidAmt = a.amt;
      const row = p.rep && p.rep.rows && p.rep.rows[p.id];
      if (p.pay === '신고' && row && row.base !== undefined && a.amt <= +row.base) {
        // 이미 일부 확인된 뒤에 낸 차액 신고: 운영진이 확인액을 늘리기 전까지 「신고 · 확인 중」 그대로
      } else {
        p.pay = '확인';
        p.rep = Object.assign({}, p.rep || {}, { ok: a.date || (p.rep && p.rep.date) || '' });
      }
    } else {
      p.paidAmt = 0;
      if (p.pay === '확인') p.pay = p.rep && p.rep.ids ? '신고' : '전';
    }
  });
  return sb;
}

function writeSub_(sb, isNew) { writeSubRow_(sb, isNew); writePeople_(sb, isNew); try { staffProfs_(sb); } catch (e) { Logger.log('교수진 자동 추가: ' + e.message); } }
function writeSubRow_(sb, isNew) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SH.SUB);
  const live = sb.ppl.filter(p => p.status === '정상');
  const amt = p => (+p.fee || 0) + (+p.lesson || 0) + (+p.dues || 0) + (+p.room || 0);
  const bill = live.reduce((t, p) => t + amt(p), 0) + sb.ppl.reduce((t, p) => t + (p.status === '취소' && !(+p.paidAmt > 0) ? +p.cxFee || 0 : 0), 0), paid = live.reduce((t, p) => t + (+p.paidAmt || 0), 0);   /* 11-26 입금 전 취소 수수료도 청구 */
  const json = JSON.stringify(sb);
  const chunks = [0, 1, 2, 3].map(i => json.slice(i * JSON_CHUNK, (i + 1) * JSON_CHUNK));
  if (json.length > JSON_CHUNK * 4) throw new Error('접수 내용이 너무 길어요. 접수를 나눠서 내 주세요.');
  const e = sb.form && sb.form.ens || {};
  const row = [sb.no, sb.createdAt || stamp_(), isNew ? '' : stamp_(), sb.acad, sb.owner, sb.round, live.length, bill, paid, Math.max(0, bill - paid),
    e.on ? '대표 · ' + (e.group || '') : e.member ? '함께 · ' + (e.joinNo || e.joinRep || '') : ''].concat(chunks);
  /* 새 접수는 같은 번호가 없으니 시트를 다시 읽지 않고 바로 붙임 (속도 11-13) */
  const found = isNew === 'append' ? null : rows_(SH.SUB).find(r => String(r['접수번호']) === sb.no);
  if (found) { row[1] = found['접수일시'] instanceof Date ? Utilities.formatDate(found['접수일시'], TZ, 'yyyy-MM-dd HH:mm:ss') : found['접수일시']; sh.getRange(found._row, 1, 1, row.length).setValues([row]); }
  else sh.appendRow(row);
}

/** 참가자 시트: 그 접수의 줄을 다시 씀. 운영진 칸은 참가자ID 기준으로 지킴 */
function writePeople_(sb, isNew) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SH.P);
  try { const hc = sh.getRange(1, P_HEAD.length); if (hc.getValue() !== P_HEAD[P_HEAD.length - 1]) hc.setValue(P_HEAD[P_HEAD.length - 1]).setFontWeight('bold'); } catch (e) {}
  const old = isNew === 'append' ? [] : rows_(SH.P).filter(r => String(r['접수번호']) === sb.no);
  const keep = {}, kr = {}; old.forEach(r => { const id = String(r['참가자ID']), v = ADMIN_COLS.map(k => r[k]), rk = (String(r['상태'] || '') !== '취소' ? 2 : 0) + (+String(v[1] || '').replace(/[^\d]/g, '') > 0 ? 1 : 0);
    if (keep[id] === undefined || rk >= kr[id]) { keep[id] = v; kr[id] = rk; } });   /* 12-12: 같은 ID 두 줄이면 정상 줄 · 확인 있는 줄의 운영진 칸을 지킴 */
  const liveId = {}; sb.ppl.forEach(p => { if (p.status !== '취소') liveId[p.id] = 1; });
  old.map(r => r._row).sort((a, b) => b - a).forEach(r => sh.deleteRow(r));
  const f = sb.form || {}, info = f.info || {};
  const rows = sb.ppl.map(p => {
    const key = p.id.slice(sb.no.length + 1), i = info[key] || {};
    const r = p.rep && p.rep.rows && p.rep.rows[p.id] || (p.rep && p.rep.ids ? { name: p.rep.name, date: p.rep.date, a: p.rep.amt } : {});
    const vals = {
      '참가자ID': p.id, '접수번호': sb.no, '차수': p.rndN || sb.round, '학원': sb.acad, '접수 교사': sb.owner, '들어온 차례': (p.batch || 1) === 1 ? '처음 접수' : '추가 ' + ((p.batch || 1) - 1),
      '추가 일시': p.addAt || '', '이름': p.name, '구분': p.kind, '참가 구분': p.type, '악기': p.inst || i.inst || '', '담당 교사': i.teacher || '', '출생연도': i.by || '', '성별': i.gender || '',
      '현재 진도': i.prog || '', '선호 교수1': i.p1 || '', '선호 교수2': i.p2 || '', '기본 레슨': ['학생', '회원의 악기하는 자녀', '비회원 학생', '해외 학생', MCD_T].includes(i.type) ? (i.noBase ? '안 받음' : lesFree_(p.inst || i.inst, i.prog) + '회') : '', '추가 레슨': i.lessons || '', '마스터클래스': (i.mc || []).join(', '),
      '음악회': i.concert && i.concert !== '없음' ? i.concert : '', '음악회 곡': i.other ? (String(i.oc || '') + ' ' + String(i.ot || '')).trim() : (i.song || ''),
      '가족방': p.room ? '대표(빈 자리 요금)' : (f.room && f.room[key] ? '대표' : ''), '참가비': p.fee, '레슨·MC': p.lesson, '연회비': p.dues, '가족방비': p.room || 0,
      '청구액': (+p.fee || 0) + (+p.lesson || 0) + (+p.dues || 0) + (+p.room || 0), '상태': p.status, '입금 상태': p.pay,
      '신고 입금자명': r.name || '', '신고 입금일': r.date || '', '신고 금액': r.a || '', '신고 메모': p.rep && p.rep.memo || '',
      '오가는 방법': MOVES_[i.move] || ''
    };
    const k = (p.status === '취소' && liveId[p.id] ? null : keep[p.id]) || ['', '', ''];
    ADMIN_COLS.forEach((c, j) => vals[c] = k[j]);
    return P_HEAD.map(h => vals[h] === undefined ? '' : vals[h]);
  });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, P_HEAD.length).setValues(rows);
}

/** 앙상블 팀: 접수 내용에서 다시 만듦 (대표 학원 접수 + 「대표가 이미 있어요」로 들어온 학원) */
function teams_(all) {
  const L = all.filter(sb => sb.form && sb.form.ens && sb.form.ens.on && (sb.form.ens.group || '').trim() && sb.ppl.some(p => p.status === '정상'))
    .map(sb => { const e = sb.form.ens; return { name: e.group.trim(), rep: sb.acad, by: sb.owner || '', acads: (e.acads || []).slice(), no: sb.no, mem: [], e }; });
  all.forEach(sb => {
    const e = sb.form && sb.form.ens;
    if (e && e.member && e.joinNo && sb.ppl.some(p => p.status === '정상')) { const t = L.find(x => x.no === e.joinNo); if (t) { if (!t.acads.includes(sb.acad)) t.acads.push(sb.acad); t.mem.push({ acad: sb.acad, by: sb.owner || '', no: sb.no }); } }
  });
  return L.map(t => ({ name: t.name, rep: t.rep, by: t.by, acads: t.acads, no: t.no, mem: t.mem, n: t.e.n || '', tm: t.e.tm || '', vc: t.e.vc || '', s: ensSongs_(t.e) }));
}
/** 12-02 앙상블 곡 (곡명 · 작곡가 · 연주 분 · 반주): 반주 = 반주자 / 영상 / 없음 (예전 acc · video 체크도 읽음) */
/** 12-02 반주 값: 반주자 · 영상은 같이(「반주자,영상」), 없음은 혼자 */
function bjNorm_(v) { const L = String(v || '').split(',').map(x => x.trim()); if (L.includes('없음')) return '없음'; return ['반주자', '영상'].filter(x => L.includes(x)).join(','); }
function ensSongs_(e) { return [1, 2].map(n => ({ c: e['c' + n] || '', k: e['k' + n] || '', d: e['d' + n] || '', bj: e['bj' + n] || [e['acc' + n] && '반주자', e['video' + n] && '영상'].filter(Boolean).join(',') })).filter(x => x.c); }
let ENS_DROP = [];
/** 12-02 함께하는 학원이 스스로 팀에서 빠짐 (대표가 넣은 학원 · 스스로 함께한 학원 모두) */
function ensLeave(token, acad) {
  const u = who_(token); acad = String(acad || '');
  if (!(u.acads || []).includes(acad) && !(u.heads || []).includes(acad)) throw new Error(acad + ' 선생님만 빠질 수 있어요.');
  const lock = lock_();
  try {
    const all = loadSubs_(); const t = teams_(all).find(x => x.rep !== acad && x.acads.includes(acad));
    if (!t) throw new Error('들어가 있는 앙상블 팀이 없어요. 화면을 새로 고쳐 주세요.');
    const W = [];
    const rs = all.find(x => x.no === t.no), re = rs.form.ens;
    if ((re.acads || []).includes(acad)) { re.acads = re.acads.filter(a => a !== acad); rs.rev = (+rs.rev || 0) + 1; W.push(rs); }
    all.forEach(x => { const xe = x.form && x.form.ens; if (x.acad === acad && xe && xe.member && xe.joinNo === t.no) { xe.member = false; xe.joinNo = ''; x.rev = (+x.rev || 0) + 1; W.push(x); } });
    W.forEach(x => writeSub_(x, false)); writeTeams_(all);
    log_(u.name, '앙상블에서 빠짐', t.name + ' · ' + acad);
  } finally { lock.releaseLock(); }
  return Object.assign({ ok: true }, bundle_(u.acads, u.name));
}
/** 12-02 대표 학원 바꾸기: 팀(form.ens)을 새 대표 학원 접수로 옮기고, 옛 대표는 함께하는 학원(member)이 됨 */
function ensHand_(all, no, to) {
  const rs = all.find(x => x.no === no); const e = rs && rs.form && rs.form.ens;
  if (!e || !e.on) throw new Error('앙상블 팀 접수를 찾지 못했어요. 새로 고쳐 주세요.');
  const t = teams_(all).find(x => x.no === no); if (!t || !t.acads.includes(to) || to === rs.acad) throw new Error(to + '은(는) 이 팀의 함께하는 학원이 아니에요.');
  const live = x => x.acad === to && (x.ppl || []).some(p => p.status === '정상');
  const ns = all.find(x => live(x) && x.form && x.form.ens && x.form.ens.member && x.form.ens.joinNo === no) || all.filter(live).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
  if (!ns) throw new Error(to + '은(는) 아직 캠프 신청이 없어서 대표가 될 수 없어요. 먼저 캠프 신청을 해 주세요.');
  const ne = Object.assign({}, e, { on: true, member: false, joinNo: '', acads: [...new Set((e.acads || []).filter(a => a !== to).concat([rs.acad]))] });
  ns.form = ns.form || {}; ns.form.ens = ne;
  rs.form.ens = { on: false, member: false, joinNo: '' };   /* 옛 대표: acads 로 들어감 */
  all.forEach(x => { const xe = x.form && x.form.ens; if (xe && xe.member && xe.joinNo === no && x !== ns) xe.joinNo = ns.no; });
  [rs, ns].concat(all.filter(x => x.form && x.form.ens && x.form.ens.member && x.form.ens.joinNo === ns.no)).forEach(x => { x.rev = (+x.rev || 0) + 1; writeSub_(x, false); });
  writeTeams_(all);
  return { name: ne.group, from: rs.acad, to };
}
function ensHand(token, no, to) {
  const u = who_(token); const lock = lock_(); let r;
  try {
    const all = loadSubs_(); const rs = all.find(x => x.no === no);
    if (!rs || !canEdit_(u, rs)) throw new Error('팀을 만든 학원 선생님만 대표를 넘길 수 있어요.');
    r = ensHand_(all, no, String(to || '')); log_(u.name, '앙상블 대표 넘김', r.name + ' · ' + r.from + ' → ' + r.to);
  } finally { lock.releaseLock(); }
  return Object.assign({ ok: true }, bundle_(u.acads, u.name));
}
function adminEnsHand(token, no, to) {
  const a = adm_(token); need_(a, 'ens'); const lock = lock_();
  try { const all = loadSubs_(); const r = ensHand_(all, no, String(to || '')); log_('관리자 ' + a.name, '앙상블 대표 바꿈', r.name + ' · ' + r.from + ' → ' + r.to); } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 대표 팀에 함께하는 학원이 있으면: 앙상블을 끄거나 그 접수의 사람을 모두 취소할 수 없음 */
function guardRepTeam_(no, all, ensOn, leftCount) {
  const t = teams_(all).find(x => x.no === no); if (!t) return;
  const m = t.acads.filter(a => a !== t.rep); if (!m.length) return;
  if (!ensOn) throw new Error('앙상블 「' + t.name + '」 팀에 함께하는 학원(' + m.join(', ') + ')이 있어서 팀 신청을 취소할 수 없어요. 운영진에게 연락해 주세요.');
  if (leftCount < 1) throw new Error(no + ' 접수는 앙상블 「' + t.name + '」 팀을 만든 접수예요. 함께하는 학원(' + m.join(', ') + ')이 있어서 모두 취소할 수 없어요. 운영진에게 연락해 주세요.');
}
/** 한 학원은 한 팀에만: 이미 다른 접수(다른 선생님 포함)로 팀에 들어가 있으면 대표·함께 신청을 막음 */
function checkEns_(sb, all) {
  const e = sb.form && sb.form.ens; if (!e || !(e.on || e.member)) return;
  const T = teams_(all.filter(x => x.no !== sb.no));
  const t = T.find(x => x.rep === sb.acad || x.acads.includes(sb.acad));
  if (t && !(e.member && e.joinNo === t.no)) throw new Error(sb.acad + '은(는) 이미 앙상블 「' + t.name + '」 팀에 들어가 있어요 (만든 학원 ' + t.rep + ' · ' + t.by + ' 선생님 신청). 화면을 새로 고쳐 확인해 주세요.');
  if (e.on) ensMates_(e.acads, T, sb.no);
}
/** 11-29 한 학원은 한 팀에만: 대표가 넣은 함께하는 학원도 다른 팀에 들어가 있으면 막음 (T = 이 접수를 뺀 팀 목록) */
function ensMates_(acads, T, no) {
  const bad = (acads || []).map(m => ({ m, t: T.find(x => x.no !== no && (x.rep === m || x.acads.includes(m))) })).filter(x => x.t);
  if (bad.length) throw new Error(bad.map(x => x.m + '은(는) 이미 「' + x.t.name + '」 팀이에요 (만든 학원 ' + x.t.rep + ')').join(' · ') + '. 한 학원은 한 팀에만 들어가요.');
}
function writeTeams_(all) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SH.ENS);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
  const T = teams_(all);
  const rows = T.map(t => { const e = (all.find(sb => sb.no === t.no).form.ens) || {};
    return [t.no, t.name, t.rep, t.acads.join(', '), e.k1 || '', e.c1 || '', e.o1 || '', e.acc1 ? 'O' : '', e.video1 ? 'O' : '', e.k2 || '', e.c2 || '', e.o2 || '', e.acc2 ? 'O' : '', e.video2 ? 'O' : '',
      (e.tm || e.ts) ? (+e.tm || 0) + '분 ' + (+e.ts || 0) + '초' : '']; });
  if (rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

/* ---------------- 금액은 서버가 다시 계산 ---------------- */
/** 화면이 보낸 금액을 믿지 않고 참가 구분·차수·레슨·마스터클래스·연회비·가족방으로 다시 계산 */
function recalc_(sb) {
  const M = RC_MEMO || {}, CC = camp_(), FEES = CC.fees, OPT = CC.opt, ADJ = M.adj || adjMap_(), FRA = M.famR || famRepAmt_();
  if (sb.form) { delete sb.form.red; if (sb.form.note != null) sb.form.note = String(sb.form.note || '').trim().slice(0, 100) || null; }
  if (sb.form) {   /* 방 요청 (11-14): 일반 방 rnote · 가족방 rreq[대표] — 글자 수만 자름 */
    const F = sb.form; if (F.rnote != null) F.rnote = String(F.rnote || '').trim().slice(0, 300) || null;
    if (F.preq != null) F.preq = (Array.isArray(F.preq) ? F.preq : []).map(x => String(x).replace(/[^\w]/g, '').slice(0, 10)).filter(Boolean).slice(0, 20);   /* 학부모 신청에서 담은 것 (11-15) */
    if (F.rreq && typeof F.rreq === 'object') { const o = {}; Object.keys(F.rreq).slice(0, 30).forEach(k => { const v = String(F.rreq[k] || '').trim().slice(0, 300); if (v) o[String(k).slice(0, 40)] = v; }); F.rreq = Object.keys(o).length ? o : null; } else if (F.rreq != null) F.rreq = null;
  }
  const f = sb.form || {}, info = f.info || {}, ri = Math.max(0, Math.min(CC.rounds.length - 1, +f.ri || 0));
  sb.round = CC.rounds[ri].n;
  const guest = sb.acad === GUEST_ACAD;   // 비회원: 연회비 없음 · 비회원 참가비
  const staff = sb.acad === STAFF_ACAD;
  const intl = !!sb.intl;   // 해외 단체: 연회비 없음 · 해외 참가비   // 관계자: 연회비 없음 · 본인은 역할 참가비 · 가족은 회원 가족 참가비
  const tPaid = {}, tTr = {}; (M.t || teachers_()).forEach(t => { tPaid['t_' + t.id] = !!t.paidDate; if (t.kind === '초급 연수') tTr['t_' + t.id] = 1; });   /* 12-04 사용자: 회원구분 「초급 연수」 = 초급연수생만 */
  const sPaid = {}, sAcad = {}; (M.s || rows_(SH.S)).forEach(r => { sPaid[String(r['ID'])] = !!dstr_(r['회비 납부일']); sAcad[String(r['ID'])] = String(r['학원'] || ''); });
  const viaCamp = M.via || duesViaCamp_();   /* 이 캠프에서 받은 연회비는 회원관리에 납부로 남아도 그대로 청구 (10-31) */
  const key = p => p.id.slice(sb.no.length + 1);
  /* 사람별 차수 (11-04): 입금해야 그 차수 — 차수 = 늦은 쪽(접수에 들어온 날의 차수, 입금일의 차수). 입금 확인 = 운영진이 확인한 실제 입금일 · 조금이라도 내면 그 차수.
     아직 확인 전이면 입금 신고한 날짜(운영진 확인 중, 반려되면 풀림) · 신고도 없으면 오늘 차수 → 마감이 지나면 다음 차수 금액 (매일 새로 셈: repriceTick_) */
  const RD = CC.rounds, rix = d => { const v = String(d || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return -1; const j = RD.findIndex(r => v <= String(r.to || '9999')); return j < 0 ? RD.length - 1 : j; };
  const AM = M.am || adminMap_(), tdR = curRound_(CC);
  const rOf = p => { const add = rix(p.addAt) >= 0 ? rix(p.addAt) : ri, a = AM[p.id];
    const pay = a && a.amt > 0 ? (rix(a.date) >= 0 ? rix(a.date) : add) : (p.pay === '신고' && p.rep && rix(p.rep.date) >= 0 ? rix(p.rep.date) : tdR);
    return add; };   /* 11-25 사용자: 신청 기준 — 접수에 들어온 날의 차수 금액 (입금이 늦어도 그대로 · 5일 안 입금은 안내만) */
  { const td = today_(); sb.ppl.forEach(p => { const d0 = String(p.addAt || '').slice(0, 10); if (sb.intl || !/^\d{4}-\d{2}-\d{2}$/.test(d0)) {   /* 11-28 해외: 현장 현금 → 입금 기한 없음 */ delete p.due5; delete p.over5; return; } const t = new Date(d0 + 'T00:00:00'); t.setDate(t.getDate() + 5); p.due5 = Utilities.formatDate(t, TZ, 'yyyy-MM-dd');
    if (p.status === '정상' && !(+p.paidAmt > 0) && p.pay !== '신고' && td > p.due5) p.over5 = true; else delete p.over5; }); }   /* 11-25 신청 후 5일 입금 안내 (금액은 안 바뀜) */
  const live = sb.ppl.filter(p => p.status !== '취소');
  const liveKeys = live.map(key);
  // 가족방: 대표 + 같은 방 형제 + 그 가족
  const roomBy = {};
  Object.keys(f.room || {}).filter(k => f.room[k] && liveKeys.includes(k)).forEach(k => {
    const heads = [k].concat(Object.keys(f.join || {}).filter(j => f.join[j] === k && liveKeys.includes(j)));
    const fam = (f.fam || []).filter(x => heads.includes(x.link) && liveKeys.includes(x.id)).length;
    roomBy[k] = Math.max(0, OPT.roomCap - (heads.length + fam)) * OPT.roomEmptyFee;
  });
  if (intl) {   /* 해외: 「Family room」 이름이 같은 사람끼리 한 방 · 맨 앞 사람(대표)에 빈 자리 금액 (10-31) */
    Object.keys(roomBy).forEach(k => delete roomBy[k]); const gr = {};
    sb.ppl.forEach(p => { if (p.status === '취소') return; const k = p.id.slice(sb.no.length + 1), t = String(((info[k] || {}).room) || '').trim().toLowerCase(); if (t) (gr[t] = gr[t] || []).push(k); });
    sb.form.room = {}; Object.keys(gr).forEach(t => { const L = gr[t]; const mx = +OPT.roomMax || 6; if (L.length > mx) throw new Error('Family room "' + t + '": up to ' + mx + ' people per room.'); const rt = +OPT.usdRate || 1450; roomBy[L[0]] = Math.max(0, (+OPT.roomCap || 4) - L.length) * INTL_USD(OPT).room * INTL_NIGHTS(CC.base) * rt; sb.form.room[L[0]] = true; });   /* 빈 자리 금액도 USD 로 맞춤 */
  }
  sb.ppl.forEach(p => {
    const k = key(p), i = info[k];
    if (!i) return;                                   // 입금돼서 남겨 둔 사람(명단에서 뺀 사람)은 그대로
    if (i.type === MCD_T) {   /* 12-19 사용자: 당일 마스터클래스 — 참가비 · 회비 · 방 없음 · 마스터클래스 교수마다 45분 15만 원 · 개인레슨 45분 15만 원 */
      const les = Math.max(0, Math.min(OPT.lessonMax, +i.lessons || 0)); i.noBase = true;
      p.type = i.type; p.rnd = 0; p.rndN = ''; p.fee = 0; p.dues = 0; p.room = 0; delete p.late;
      p.lesson = les * MCD_FEE + (i.mc || []).length * MCD_FEE;
      const aj = ADJ[p.id]; if (aj && aj.fee !== '') { p.fee = +aj.fee; p.adj = aj.memo || '운영진 조정'; } else delete p.adj;
      return; }
    if (!FEES[i.type]) throw new Error(p.name + '의 참가 구분(' + i.type + ')을 확인해 주세요.');
    const plays = PLAYS.includes(i.type);
    const les = plays ? Math.max(0, Math.min(OPT.lessonMax, +i.lessons || 0)) : 0;
    const mc = plays ? (i.mc || []).reduce((t, n) => t + ((mcList_().find(m => m.n === n) || {}).fee || 0), 0) : 0;
    if (intl !== INTL_TYPES.includes(i.type)) throw new Error(p.name + ': ' + (intl ? 'Overseas registration uses overseas types only.' : '해외 참가 구분은 해외 단체 접수에서만 쓸 수 있어요.'));
    if (staff && !(STAFF_TYPES.includes(i.type) || STAFF_FAM.includes(i.type))) throw new Error(p.name + ': 관계자 접수는 역할(초빙교수 · 반주자 …)이나 동반 가족만 넣을 수 있어요.');
    if (!staff && STAFF_TYPES.includes(i.type)) throw new Error(p.name + '의 참가 구분(' + i.type + ')은 관계자 접수에서만 쓸 수 있어요.');
    if (guest !== isGuestType_(i.type)) throw new Error(p.name + '의 참가 구분(' + i.type + ')을 확인해 주세요. ' + (guest ? '비회원 접수는 비회원 참가비로만 접수해요.' : ''));
    if (p.status !== '취소' && ['학생', '회원의 악기하는 자녀', '비회원 학생'].includes(i.type) && !String(i.prog || '').trim()) throw new Error(p.name + '의 권수(현재 진도)를 골라 주세요.');
    if (i.video) i.video = audFix_(i.video);   /* 12-02 https 없이 넣은 유튜브 · 드라이브 주소 */
    if (p.status !== '취소' && plays && String(i.video || '').trim() && !/^https?:\S{6,}$/i.test(String(i.video || '').trim())) throw new Error(p.name + ': 음원 주소는 https 로 시작하게 넣어 주세요. (나중에 「내 접수」에서 넣어도 돼요)');
    const isT = /^t_|^me_/.test(k), isFam = (f.fam || []).some(x => x.id === k); if (isT && tTr[k] && i && i.type === '교사') i.type = '연수생';   /* 12-04 교사로 잘못 들어간 초급 연수 선생님 → 초급연수생 (교사 회비 없음) */
    const rk = lnk_(sb, k), paid = viaCamp[p.id] ? false : guest || staff || intl ? true : isFam ? true : isT ? (k.indexOf('me_') === 0 ? true : !!tPaid[k]) : !!sPaid[rk];
    if (i && !isT && !isFam) { const fa = sAcad[rk]; if (fa && fa !== sb.acad) i.from = fa; else delete i.from; }   /* 12-02 다른 학원 학생 대신 접수: 원래 학원 (캠프 학원은 접수한 학원) */
    const pr = intl ? 0 : p.status === '취소' ? (p.rnd != null ? +p.rnd : ri) : rOf(p); p.rnd = pr; p.rndN = intl ? '' : RD[pr].n;   /* 11-28 사용자: 해외는 차수 없음 · 늘 1차 금액 */
    p.type = i.type; p.fee = FEES[i.type][pr];
    if (intl) { p.usd = +FEES[i.type][pr] || 0; p.fee = Math.round(p.usd * (+OPT.usdRate || 1450)); }   /* 해외: 참가비표 값 = USD, 원화 청구액 = USD × 환율 */ const mcU = intl && plays ? (i.mc || []).reduce((t, n) => { const m = mcList_().find(x => x.n === n); return t + (m ? intlMcUsd_(OPT, m.fee, m.usd) : 0); }, 0) : 0;
    p.lesson = intl ? Math.round((les * INTL_USD(OPT).lesson + mcU) * (+OPT.usdRate || 1450)) : les * OPT.lessonFee + mc; if (intl) { p.lessonUsd = les * INTL_USD(OPT).lesson; p.mcUsd = mcU; }
    if (!intl) { p.lesA = les * OPT.lessonFee; p.mcA = mc; } else { delete p.lesA; delete p.mcA; }   /* 12-02 청구 내역 · 조정용 (레슨 · 마클 따로) */
    { const lt = !paid && isT && i.type !== '연수생' && !!(ADJ[p.id] && ADJ[p.id].late); p.dues = paid || i.type === '연수생' ? 0 : (isT ? OPT.teacherDues + (lt ? LATE_FEE : 0) : OPT.studentDues); if (lt) p.late = true; else delete p.late; }   /* 늦게 낸 교사 +2만 (11-21) · 12-01 연수생은 교사 회비 없음 */
    p.room = roomBy[k] !== undefined ? Math.max(0, roomBy[k] - (+(((f.roomCredit || {})[k]) || {}).amt || 0)) : ((f.room || {})[k] ? 0 : (+((f.roomPen || {})[k]) || 0));
    if (!intl && FRA[p.id] && p.status !== '취소') { if (roomBy[k] === undefined) p.room += FRA[p.id]; p.famR = FRA[p.id]; }   /* 12-03 접수 안 가족방이 있으면 가족방신청 금액을 또 더하지 않음 (이중 청구 고침) */ else delete p.famR;   /* 12-03 사용자: 「가족방신청」(학부모 · 관리자가 묶은 가족방) 빈자리 금액도 대표 청구에 */   /* 넘겨받은 가족방 금액만큼 덜 냄 (11-11) */   /* 가족방만 취소한 대표: 남은 취소 수수료 (11-11) */
    const aj = ADJ[p.id]; if (adjOn_(aj)) { if (aj.fee !== '') p.fee = +aj.fee; if (aj.room !== '') p.room = +aj.room; if (aj.dues !== '' && aj.dues != null) p.dues = +aj.dues;
      if (!intl && ((aj.les !== '' && aj.les != null) || (aj.mc !== '' && aj.mc != null))) { if (aj.les !== '' && aj.les != null) p.lesA = +aj.les; if (aj.mc !== '' && aj.mc != null) p.mcA = +aj.mc; p.lesson = (+p.lesA || 0) + (+p.mcA || 0); }
      p.adj = aj.memo || '운영진 조정'; p.adjK = ['fee', 'les', 'mc', 'dues', 'room'].filter(k => aj[k] !== '' && aj[k] != null); } else { delete p.adj; delete p.adjK; }   /* 운영진 청구 조정 (11-01) */
  });
  return sb;
}
/** 하루 한 번(5분 트리거 안에서 날짜가 바뀐 첫 번째): 모든 접수 금액을 다시 셈 → 입금 안 한 사람은 차수 마감이 지나면 다음 차수 금액 (11-04) */
let RC_MEMO = null;
function repriceTick_(force) {
  const P = PropertiesService.getScriptProperties(), d = today_(); if (!force && P.getProperty('repriceDay') === d) return { skip: true };
  const lock = lock_(); let n = 0, more = false;
  try { RC_MEMO = { adj: adjMap_(), t: teachers_(), s: rows_(SH.S), via: duesViaCamp_(), am: adminMap_(), famR: famRepAmt_() };
    loadSubs_().forEach(sb => { if (more || !sb.form || !sb.ppl.some(p => p.status !== '취소')) return; const sig = () => JSON.stringify(sb.ppl.map(p => [p.fee, p.lesson, p.dues, p.room, p.rnd])), before = sig();
      try { recalc_(sb); } catch (e) { return; } if (sig() !== before) { if (n >= 40) { more = true; return; } writeSub_(sb); n++; } });   /* 한 번에 40건까지 · 남으면 다음 5분 트리거에서 이어서 */
    if (!more) P.setProperty('repriceDay', d); if (n) log_('자동', '차수 금액 다시 셈', n + '건' + (more ? ' (이어서 함)' : '')); } finally { RC_MEMO = null; lock.releaseLock(); }
  return { n, more };
}
/* ---------- 운영진 청구 조정 (11-01): 사람마다 참가비 · 가족방비를 직접 정함 (관계자 가족 무료 등 그때그때) ---------- */
const ADJ_SH = '청구조정', ADJ_HEAD = ['참가자ID', '참가비', '가족방비', '메모', '수정일', '수정자', '늦은회비', '레슨비', '마클비', '회비'];   /* 12-02 레슨비 · 마클비 · 회비도 조정 */
function adjMap_() { const m = {}; rows_(ADJ_SH).forEach(r => { const id = String(r['참가자ID'] || ''); if (id) m[id] = { fee: String(r['참가비'] === '' || r['참가비'] == null ? '' : r['참가비']), room: String(r['가족방비'] === '' || r['가족방비'] == null ? '' : r['가족방비']), memo: String(r['메모'] || ''), late: String(r['늦은회비'] || '') === '예', les: v_(r['레슨비']), mc: v_(r['마클비']), dues: v_(r['회비']) }; }); return m; }
function v_(x) { return x === '' || x == null ? '' : String(x); }
const adjOn_ = aj => !!aj && ['fee', 'room', 'les', 'mc', 'dues'].some(k => aj[k] !== '' && aj[k] != null);
function adminAdjust(token, pid, fee, room, memo, les, mc, dues) {
  const a = adm_(token); need_(a, 'rp'); pid = String(pid || '');
  const num = v => v === '' || v == null ? '' : Math.max(0, +String(v).replace(/[^\d]/g, '') || 0);
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(ADJ_SH);
    if (!sh) { sh = ss.insertSheet(ADJ_SH); sh.getRange(1, 1, 1, ADJ_HEAD.length).setValues([ADJ_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); }
    if (sh.getLastColumn() < ADJ_HEAD.length) sh.getRange(1, 1, 1, ADJ_HEAD.length).setValues([ADJ_HEAD]).setFontWeight('bold');
    const r = rows_(ADJ_SH).find(x => String(x['참가자ID']) === pid), lt = r && String(r['늦은회비'] || '') === '예' ? '예' : '';
    const row = [pid, num(fee), num(room), String(memo || '').slice(0, 100), stamp_(), a.name, lt, num(les), num(mc), num(dues)], clear = [1, 2, 7, 8, 9].every(i => row[i] === '') && !lt;
    if (r) { if (clear) sh.deleteRow(r._row); else sh.getRange(r._row, 1, 1, ADJ_HEAD.length).setValues([row]); } else if (!clear) sh.appendRow(row);
    const sb = loadSubs_().find(x => x.ppl.some(p => p.id === pid)); if (!sb) throw new Error('참가자를 찾지 못했어요.');
    recalc_(sb); writeSub_(sb);
    log_('관리자 ' + a.name, '청구 조정', pid + (clear ? ' · 원래대로' : ' · 참가비 ' + row[1] + ' · 가족방 ' + row[2] + ' · 레슨 ' + row[7] + ' · 마클 ' + row[8] + ' · 회비 ' + row[9] + (row[3] ? ' · ' + row[3] : '')));
  } finally { lock.releaseLock(); }
  return adminData(token);
}



/* ================= 오케스트라 악보 (11-21) =================
 * 시트 「악보」 · 파일은 드라이브 「캠프 악보 (캠프코드)」 폴더 · 링크가 있는 사람 보기(로그인한 선생님 화면에만 링크를 보여 줌) */
const ORF_SH = '악보', ORF_HEAD = ['ID', '오케', '악기', '이름', '파일ID', '크기', '올린 때', '올린 사람', '주소'];   /* 12-01 주소 = 유튜브 링크 (파일ID 비어 있음) */
function orfSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(ORF_SH); if (!sh) { sh = ss.insertSheet(ORF_SH); sh.appendRow(ORF_HEAD); sh.setFrozenRows(1); } else ensureHead_(ORF_SH, ORF_HEAD); return sh; }
/* 12-07 사용자 「자료실에도 구글 링크」: 주소 칸 = 유튜브(yt) 또는 구글 드라이브 · 문서 · 시트 · 설문 링크(gl) */
const LIB_YT_RX = /^https?:\/\/((www|m|music)\.)?(youtube\.com|youtu\.be)\/\S+$/i, LIB_GL_RX = /^https?:\/\/(((drive|docs|sites|photos|forms|jamboard)\.google\.com)|forms\.gle|photos\.app\.goo\.gl)\/\S+$/i;
const libKind_ = u => { u = String(u || '').trim(); return !u ? 'file' : LIB_YT_RX.test(u) ? 'yt' : 'gl'; };
function orfList_() { orfSheet_(); return rows_(ORF_SH).filter(r => r['ID']).map(r => ({ id: String(r['ID']), o: String(r['오케']), part: String(r['악기'] || '전체'), name: String(r['이름']), fid: String(r['파일ID']), size: String(r['크기'] || ''), at: String(r['올린 때'] || '').slice(0, 16), by: String(r['올린 사람'] || ''), kind: libKind_(r['주소']), url: String(r['주소'] || '').trim() || (/\.(mp3|m4a|wav)$/i.test(String(r['이름'] || '')) ? 'https://drive.google.com/uc?export=download&id=' + String(r['파일ID']) : 'https://drive.google.com/file/d/' + String(r['파일ID']) + '/view'), au: /\.(mp3|m4a|wav)$/i.test(String(r['이름'] || '')), _row: r._row })); }
function orfFolder_() { const P = PropertiesService.getScriptProperties(); let id = P.getProperty('orchFolder');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('캠프 악보 ' + ((camp_().base || {}).id || '')); P.setProperty('orchFolder', f.getId()); return f; }
/* 12-03 사용자: 파일은 구글 드라이브에 · 행사마다 저장 폴더(설정 「파일 저장 폴더」) — 협회 계정 앱스크립트 「파일 저장 다리」(gs.prop DRIVE_RELAY_URL · KEY)로 보냄 */
function driveRelay_(act, x) {
  const P = PropertiesService.getScriptProperties(), url = P.getProperty('DRIVE_RELAY_URL'), key = P.getProperty('DRIVE_RELAY_KEY');
  if (!url || !key) throw new Error('파일 저장 다리가 연결되지 않았어요.');
  const body = JSON.stringify(Object.assign({ key, act }, x || {}));
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: body, muteHttpExceptions: true, followRedirects: true, wait: true });
  let j = null; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  if (!j) throw new Error('파일 저장 다리에서 답을 못 받았어요 (' + r.getResponseCode() + ').');
  if (!j.ok) throw new Error(j.msg || '파일을 저장하지 못했어요.');
  return j;
}
function driveFolder_() { const f = setting_('파일 저장 폴더'); if (!f) throw new Error('「설정 › 캠프 설정 › 파일 저장」에서 저장 폴더를 먼저 넣어 주세요.'); return f; }
/** b64 를 서버에서 풀지 않고 그대로 다리로 (Edge CPU 아낌) · kind = 폴더 안 종류 폴더 */
/* 12-05 사용자 「그림이 올리고 있어요에서 안 올라가요」: 다리 POST 는 같은 내용이어야 다시 실행 때 답을 씀 — 파일 이름에 초(HHmmss)를 넣으면 다시 실행마다 이름이 바뀌어 끝없이 다시 보냄(28번 · 너무 여러 번). 이름은 날짜 + 내용 해시로 */
const fnv_ = s => { s = String(s || ''); let h = 2166136261; for (let i = 0; i < s.length; i += 7) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); };
function drivePut_(kind, name, mime, b64, share) {
  b64 = String(b64 || ''); if (b64.length * 0.75 > 15 * 1024 * 1024) throw new Error('15MB까지 올릴 수 있어요.');
  return driveRelay_('put', { folder: driveFolder_(), kind, name, mime, b64, share: !!share });
}
function adminDriveInfo(token) { see_(adm_(token), ['camp']); const P = PropertiesService.getScriptProperties(); return { folder: setting_('파일 저장 폴더'), relay: !!(P.getProperty('DRIVE_RELAY_URL') && P.getProperty('DRIVE_RELAY_KEY')) }; }
function adminDriveSave(token, folder) {
  const a = adm_(token); needCamp_(a); folder = String(folder || '').trim();
  const r = folder ? driveRelay_('ping', { folder }) : null;
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정'), row = rows_('설정').find(q => String(q['항목']) === '파일 저장 폴더');
  if (row) sh.getRange(row._row, 2).setNumberFormat('@').setValue(folder); else sh.appendRow(['파일 저장 폴더', folder, '']);
  CacheService.getScriptCache().remove('setMemoJ'); SET_MEMO = null; log_('관리자 ' + a.name, '파일 저장 폴더', folder);
  return { folder, name: r ? r.name : '', url: r ? r.url : '' };
}
function orchFiles(token) { see_(adm_(token), ['act', 'book', 'con', 'tt', 'ntc']); return orfList_().map(x => { delete x._row; return x; }); }
function orchUpload(token, o, part, name, mime, b64) {
  const a = adm_(token); need_(a, ['act', 'ntc']);   /* 12-05 「공지 · 자료실」에서도 */
  o = String(o || '').slice(0, 40); part = ['전체', '바이올린', '비올라', '첼로', '플루트'].includes(part) ? part : '전체'; name = String(name || '악보').slice(0, 120);
  { const EXT = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' }, ex = (String(name).match(/\.([a-z0-9]+)$/i) || [])[1];   /* 12-05 사용자: 「mp3만 올릴 수 있어요」 — 브라우저가 주는 종류(audio/x-mpeg 등)가 제각각이라 파일 끝 이름으로 정함 */
    if (ex && EXT[ex.toLowerCase()]) mime = EXT[ex.toLowerCase()];
    if (!Object.values(EXT).includes(String(mime))) throw new Error('PDF · 그림(JPG · PNG) · mp3 파일만 올릴 수 있어요. (' + (ex ? '.' + ex : String(mime || '모르는 종류')) + ')'); }   /* 12-05 사용자: mp3 올려서 선생님이 바로 내려받게 */
  const file = drivePut_('악보', name, mime, b64, true);   /* 12-03 드라이브 다리 · 선생님 화면에서 보게 링크 보기 */
  const kb = (file.size || String(b64 || '').length * 0.75) / 1024, size = kb > 1024 ? (kb / 1024).toFixed(1) + 'MB' : Math.round(kb) + 'KB';
  orfSheet_().appendRow(['M' + Date.now().toString(36), o, part, name, file.id, size, stamp_(), a.name]);
  log_('관리자 ' + a.name, '악보 올림', o + ' · ' + part + ' · ' + name);
  return orchFiles(token);
}
/** 12-01 사용자: 오케 악보 칸에 유튜브 주소도 하나씩 */
function orchLink(token, o, part, name, url) {
  const a = adm_(token); need_(a, ['act', 'ntc']);
  o = String(o || '').slice(0, 40); part = ['전체', '바이올린', '비올라', '첼로', '플루트'].includes(part) ? part : '전체'; url = String(url || '').trim();
  url = audFix_(url);   /* 12-07 https 없이 붙여 넣은 주소도 */
  const yt = LIB_YT_RX.test(url); if (url.length > 500 || (!yt && !LIB_GL_RX.test(url))) throw new Error('유튜브 또는 구글 드라이브 · 문서 · 시트 · 설문 주소만 넣을 수 있어요.');   /* 12-07 사용자: 자료실에 구글 링크도 */
  name = String(name || '').trim().slice(0, 120) || (yt ? '유튜브 영상' : '구글 문서');
  const sh = orfSheet_(), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), v = { 'ID': 'Y' + Date.now().toString(36), '오케': o, '악기': part, '이름': name, '파일ID': '', '크기': '', '올린 때': stamp_(), '올린 사람': a.name, '주소': url };
  sh.appendRow(head.map(h => v[h] == null ? '' : v[h]));
  log_('관리자 ' + a.name, yt ? '오케 영상 넣음' : '자료 링크 넣음', o + ' · ' + part + ' · ' + name);
  return orchFiles(token);
}
function orchFileDel(token, id) { const a = adm_(token); need_(a, ['act', 'ntc']); const r = orfList_().find(x => x.id === id); if (r) { if (r.fid) try { driveRelay_('del', { id: r.fid }); } catch (e) {} orfSheet_().deleteRow(r._row);
    try { const sh = ntcSheet_(), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), c = h.indexOf('파일'); if (c >= 0 && sh.getLastRow() > 1) { const rg = sh.getRange(2, c + 1, sh.getLastRow() - 1, 1), v = rg.getValues(); let ch = false; v.forEach(x => { const L = String(x[0] || '').split(',').filter(y => y && y !== id); const nv = L.join(','); if (nv !== String(x[0] || '')) { x[0] = nv; ch = true; } }); if (ch) rg.setNumberFormat('@').setValues(v); } } catch (e) {}   /* 12-05 공지에 붙은 것도 뺌 */ log_('관리자 ' + a.name, '악보 뺌', r.o + ' · ' + r.name); } return orchFiles(token); }
/** 새 접수 화면: 내가 들어간 오케스트라(교사 일정 「Orch …」) · 역할 · 수업 · 악보 (전체 + 내 악기) */
function orchMine(token) { const u = who_(token); if (!u.tid) return [];
  /* 12-01 사용자: 명단(Orch ABCD)에 넣기만 해도 보임 · 같은 오케 선생님 명단 전체 · 리허설 시간은 프로그램표 칸이 생기면 */
  const pid = 'C:t_' + u.tid, c = actCfg_(), days = c.days || [], me = teachers_().find(t => t.id === u.tid) || {}, F = orfList_(), ros = c.orRos || {}, EV = actEvents_().filter(e => /^orch/i.test(e.title));
  let PP = {}; try { actPeople_(c.people).forEach(p => PP[p.id] = p); } catch (e) {}
  const T = [...new Set(Object.keys(ros).filter(t => (ros[t] || []).some(p => p.n === pid)).concat(EV.filter(e => e.ppl.some(p => p.n === pid)).map(e => e.title)))].sort();
  return T.map(t => {
    const R = (ros[t] || []).slice(), ev = EV.filter(e => e.title === t).sort((a, b) => a.d - b.d || String(a.s).localeCompare(String(b.s)));
    ev.forEach(e => e.ppl.forEach(p => { if (!R.some(x => x.n === p.n)) R.push({ n: p.n, r: p.r }); }));
    const mine = R.filter(x => x.n === pid).map(x => x.r).concat(ev.filter(e => e.ppl.some(p => p.n === pid)).map(e => e.ppl.find(p => p.n === pid).r));
    const times = [...new Set(ev.map(e => (days[e.d] || '') + ' ' + e.s + '~' + e.e + (e.room ? ' · ' + e.room : '')))];
    const mem = R.map(x => { const p = PP[x.n] || {}; return { n: p.n || String(x.n).replace(/^[A-Z]:(t_)?/, ''), acad: p.acad || '', inst: p.inst || '', r: x.r || '', me: x.n === pid ? 1 : 0 }; });
    const show = setting_('시간표 공개') === '예';   /* 12-31 사용자: 시간표를 공개하기 전에는 시간 · 장소 · 명단을 숨기고 내 역할 · 악보만 */
    return { o: t, role: [...new Set(mine)].filter(Boolean).join(' · '), times: show ? times : [], mem: show ? mem : [], files: F.filter(f => f.o === t && (f.part === '전체' || f.part === me.inst)).map(f => ({ name: f.name, part: f.part, size: f.size, url: f.url, kind: f.kind })) };
  }); }
/* ================= 가족방 신청 (11-21 새 접수) =================
 * 캠프 신청한 사람끼리 따로 묶는 가족방. 다른 학원 형제도 함께. 대표는 학생 · 교사.
 * 빈자리 금액(정원 - 인원) × 빈자리 금액은 사람 참가비와 따로 한 줄로 입금 신고 · 확인 */
const FAMR_SH = '가족방신청', FAMR_HEAD = ['ID', '대표ID', '대표', '학원', '낸 사람', '가족', '인원', '빈자리', '금액', '상태', '입금', '입금자', '입금일', '확인액', '확인일', '만든 때', '고친 때', '메모', '종류'];   /* 메모 = 가족방 요구사항 (11-29) · 종류 = '' 가족방 / '묶음' 묶음방 (12-17) */
/* 12-17 사용자: 묶음방 — 가족이 아닌 사람(선생님끼리)이 한 방을 쓰면 「묶음방」. 기준 인원(5명) · 1박 방값(14만 원) × 박수 ÷ 기준 인원 = 빈자리 1개 금액.
 * 비밀 링크(?bk=코드)로 들어온 사람만 새로 신청 · 설정 「묶음방」 JSON {key, cap, night, on} · 관리자 가족방 탭에서 코드 · 인원 · 방값 · 방마다 종류 바꿈 */
function bund_() { let o = {}; try { o = JSON.parse(setting_('묶음방') || '{}') || {}; } catch (x) {} return { key: String(o.key || ''), cap: Math.max(2, +o.cap || 5), night: o.night == null || o.night === '' ? 140000 : Math.max(0, +o.night || 0), on: o.on !== false && !!o.key }; }
function bundFee_(b) { b = b || bund_(); return Math.round(b.night * INTL_NIGHTS(camp_().base) / b.cap); }
function bundOk_(bk) { const b = bund_(); return b.on && !!String(bk || '') && String(bk) === b.key; }
function famRate_(kind) { if (kind === '묶음') { const b = bund_(); return { cap: b.cap, fee: bundFee_(b) }; } const C = camp_().opt; return { cap: +C.roomCap || 4, fee: +C.roomEmptyFee || 0 }; }
function famSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(FAMR_SH); if (!sh) { sh = ss.insertSheet(FAMR_SH); sh.getRange(1, 1, 1, FAMR_HEAD.length).setValues([FAMR_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange(2, 1, 1000, FAMR_HEAD.length).setNumberFormat('@'); } else ensureHead_(FAMR_SH, FAMR_HEAD); return sh; }
/** 12-03 가족방신청 금액을 대표(참가자 ID)별로 */
function famRepAmt_() { const o = {}; try { famRooms_().forEach(r => { if (r.st !== '취소' && r.rep && r.amt > 0) o[r.rep] = (o[r.rep] || 0) + r.amt; }); } catch (e) {} return o; }
/** 가족방신청이 바뀌면 대표 청구를 다시 셈 (잠금은 부르는 쪽) */
function famSync_() { const F = famRepAmt_(); let n = 0; const keep = RC_MEMO;
  try { RC_MEMO = { adj: adjMap_(), t: teachers_(), s: rows_(SH.S), via: duesViaCamp_(), am: adminMap_(), famR: F };
    loadSubs_().forEach(sb => { if (!sb.form || sb.intl) return; if (!sb.ppl.some(p => (p.status !== '취소' && F[p.id] || 0) !== (+p.famR || 0))) return;
      try { recalc_(sb); writeSub_(sb); n++; } catch (e) {} });
  } finally { RC_MEMO = keep; }
  if (n) log_('자동', '가족방 금액 대표 청구에 반영', n + '건'); return n; }
function famRooms_() {
  return rows_(FAMR_SH).filter(r => r['ID']).map(r => { let mem = []; try { mem = JSON.parse(String(r['가족'] || '[]')); } catch (e) {}
    return { id: String(r['ID']), rep: String(r['대표ID'] || ''), repName: String(r['대표'] || ''), acad: String(r['학원'] || ''), owner: String(r['낸 사람'] || ''), mem, n: +r['인원'] || mem.length, empty: +r['빈자리'] || 0, amt: +r['금액'] || 0,
      st: String(r['상태'] || '정상'), pay: String(r['입금'] || '전'), payer: String(r['입금자'] || ''), payDate: dstr_(r['입금일']), ok: +r['확인액'] || 0, okDate: dstr_(r['확인일']), at: String(r['만든 때'] || ''), up: String(r['고친 때'] || ''), memo: String(r['메모'] || ''), kind: String(r['종류'] || '') === '묶음' ? '묶음' : '', _row: r._row }; });
}
function famWrite_(sh, r, by) { const row = [r.id, r.rep, r.repName, r.acad, r.owner, JSON.stringify(r.mem), r.mem.length, r.empty, r.amt, r.st, r.pay, r.payer || '', r.payDate || '', r.ok || '', r.okDate || '', r.at, stamp_(), r.memo || '', r.kind === '묶음' ? '묶음' : ''];
  let was = null; try { if (r._row) was = sh.getRange(r._row, 1, 1, row.length).getValues()[0]; } catch (e) {}
  if (r._row) sh.getRange(r._row, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
  try { famEv_(was, r, by); } catch (e) { log_('시스템', '가족방 알림 기록 실패', String(e && e.message || e)); } }
/* 12-27 사용자: 가족방 신청 · 고침 · 취소를 방배정 「바뀐 신청 모아 보기」에 남김 (시트 「배정기준」 famEv). 취소 요청은 「취소 · 환불」 줄로 이미 알리므로 뺌 */
function famEv_(was, r, by) {
  const nm = r.kind === '묶음' ? '묶음방' : '가족방', N = m => m.map(x => x.name).join(', '), L = [];
  if (!was) L.push(['add', nm + ' 신청 (' + N(r.mem) + ')']);
  else { let m0 = []; try { m0 = JSON.parse(String(was[5] || '[]')); } catch (e) {} const s0 = String(was[9] || '정상'), k0 = String(was[18] || '') === '묶음' ? '묶음방' : '가족방';
    if (s0 !== r.st) { if (r.st === '취소' && s0 !== '취소요청') L.push(['cx', nm + ' 취소 (' + N(r.mem) + ')']); else if (r.st === '정상') L.push(['chg', nm + (s0 === '취소' ? ' 되살림' : ' 취소 안 함')]); }
    if (r.st !== '취소') { const out = m0.filter(x => !r.mem.some(y => y.id === x.id)), inn = r.mem.filter(x => !m0.some(y => y.id === x.id));
      if (out.length || inn.length) L.push(['chg', nm + [out.length ? ' 뺌: ' + N(out) : '', inn.length ? ' 넣음: ' + N(inn) : ''].filter(Boolean).join(' ·')]);
      if (k0 !== nm) L.push(['chg', k0 + ' → ' + nm]); } }
  if (!L.length) return; const sh = nrgSheet_(), at = stamp_();
  sh.getRange(sh.getLastRow() + 1, 1, L.length, NRG_HEAD.length).setValues(L.map(x => ['famEv', r.id, JSON.stringify({ k: x[0], t: x[1].slice(0, 200), a: r.acad, n: r.repName }), at, String(by || r.owner || '')]));
}
function famVis_(u, rooms) { if (u.guest) { const own = new Set(Object.values(famPeople_(loadSubs_())).filter(p => p.owner === u.name).map(p => p.id)); return rooms.filter(r => r.st !== '취소' && (r.owner === u.name || r.mem.some(m => own.has(m.id)))); }   /* 11-29 비회원: 내가 신청한 사람이 든 가족방만 */
  const A = famAc_(u), na = (u.acads || []).includes(NOACAD), own = na ? new Set(Object.values(famPeople_(loadSubs_())).filter(p => p.owner === u.name && p.acad === NOACAD).map(p => p.id)) : null;   /* 12-08 사용자: 「소속 없음」은 한 학원이 아님 → 비회원처럼 내가 낸 방 · 내 접수 사람이 든 방만 */
  return rooms.filter(r => r.st !== '취소' && (A.includes(r.acad) || r.mem.some(m => A.includes(m.acad)) || (na && (r.owner === u.name || r.mem.some(m => own.has(m.id)))))); }
/** 12-08 가족방에서 「내 학원」으로 치는 학원 (소속 없음 빼고) · 이 방을 고칠 수 있는지 */
function famAc_(u) { return (u.acads || []).filter(a => a !== NOACAD); }
function famMine_(u, r) { return r.owner === u.name || famAc_(u).includes(r.acad); }
function famPeople_(subs) { const m = {}; subs.forEach(sb => { const g = sb.acad === GUEST_ACAD, F = sb.form || {}, w0 = g ? String(((F.extra || []).map(x => x && x.w).find(Boolean)) || '') : '';   /* 11-29 비회원: 같이 가는 학원 — 사람마다 (info.w · 없으면 예전 접수의 extra.w) · 그 학원 가족방 화면에서 찾음 */
  sb.ppl.forEach(p => { if (p.status === '정상' || p.status === '취소요청') { const k = String(p.id).slice(String(sb.no).length + 1), w = g ? String((((F.info || {})[k]) || {}).w || ((F.extra || []).find(x => x && x.id === k) || {}).w || w0 || '') : ''; m[p.id] = { id: p.id, name: p.name, acad: sb.acad, kind: p.kind, inst: p.inst || '', owner: sb.owner, w }; } }); }); return m; }
/** 새 화면이 처음 · 저장 뒤마다 부름: 보이는 가족방 + 학원 이름 목록 */
function famList(token, bk) { const u = who_(token); const ts = teachers_(); const acads = [...new Set([].concat(...ts.map(t => t.acads || [])))].filter(Boolean).sort();
  return { ok: true, rooms: famVis_(u, famRooms_()).map(r => { const o = Object.assign({}, r); delete o._row; return o; }), acads, cap: +camp_().opt.roomCap || 4, emptyFee: +camp_().opt.roomEmptyFee || 0, bund: famRate_('묶음'), bundOn: bundOk_(bk) }; }   /* 12-17 bund = 묶음방 기준 인원 · 빈자리 금액, bundOn = 비밀 링크 코드가 맞음 (새 묶음방 신청 가능) */
/** 다른 학원 형제 찾기: 그 학원에 캠프 신청한 사람 이름만 (2글자 이상 · 개인정보 없이) */
function famFind(token, acad, q) { const u = who_(token); q = String(q || '').trim(); acad = String(acad || '');
  const P = famPeople_(loadSubs_()); return Object.values(P).filter(p => (u.guest || acad === NOACAD ? p.owner === u.name && (u.guest || p.acad === NOACAD) : (p.acad === acad || (p.acad === GUEST_ACAD && p.w === acad))) && (!q || p.name.indexOf(q) >= 0)).slice(0, 60).map(p => ({ id: p.id, name: p.name, acad: p.acad, kind: p.kind, inst: p.inst })); }
/** 11-30 사용자: 다른 학원 가족 찾기 — 이름을 정확히 다 쳐야 (띄어쓰기 무시) · 이름 · 학원 · 구분만 · 최대 5명 · 비회원 · 우리 학원 빼고 */
function famFindName(token, name) { const u = who_(token); name = String(name || '').replace(/\s+/g, ''); if (name.length < 2 || u.guest) return [];
  const P = famPeople_(loadSubs_()); return Object.values(P).filter(p => p.acad !== GUEST_ACAD && !famAc_(u).includes(p.acad) && p.owner !== u.name && String(p.name).replace(/\s+/g, '') === name).slice(0, 5).map(p => ({ id: p.id, name: p.name, acad: p.acad, kind: p.kind, inst: p.inst || '' })); }
function famSave(token, room) {
  const u = who_(token); { const E = earlyAcads_(); if (!(u.acads || []).some(a => E.includes(a))) regGate_(); }
  const lock = lock_();
  try {
    const sh = famSheet_(), all = famRooms_(), subs = loadSubs_(), P = famPeople_(subs), C = camp_().opt;
    const cur = room.id ? all.find(r => r.id === room.id) : null;
    const kind = room.kind === '묶음' ? '묶음' : '';   /* 12-17 묶음방: 새로 만들거나 가족방을 묶음방으로 바꿀 때는 비밀 링크 코드가 맞아야 · 이미 묶음방이면 그대로 고침 */
    if (kind === '묶음' && !(cur && cur.kind === '묶음') && !bundOk_(room.bk)) throw new Error('묶음방은 협회가 보낸 묶음방 신청 링크로 들어와야 신청할 수 있어요.');
    const { cap, fee } = famRate_(kind), mx = Math.max(+C.roomMax || 6, cap), nm = kind ? '묶음방' : '가족방';
    if (room.id && !cur) throw new Error('가족방을 찾지 못했어요. 새로 고쳐 주세요.');
    if (cur && !famMine_(u, cur)) throw new Error(cur.owner + ' 선생님이 신청한 가족방이라 고칠 수 없어요.');
    if (cur && cur.pay === '신고') throw new Error('입금 신고 중인 가족방은 협회가 확인한 뒤에 고칠 수 있어요.');
    if (cur && cur.st === '취소요청') throw new Error('취소 요청 중인 가족방이에요. 협회가 확인한 뒤에 고칠 수 있어요.');   /* 11-27 입금 확인 뒤에도 고치기 (차액은 화면에 더 냄 · 모자람) */
    const rep = P[room.rep]; if (!rep) throw new Error('대표를 캠프 신청한 사람 중에서 골라 주세요.');
    if (!u.acads.includes(rep.acad)) throw new Error('대표는 우리 학원 사람이어야 해요.');
    if (rep.acad === NOACAD && rep.owner !== u.name) throw new Error('소속 없음 접수는 내가 신청한 사람만 대표로 고를 수 있어요.');   /* 12-08 */
    if (u.guest && [room.rep].concat(room.mem || []).some(id => !P[id] || P[id].owner !== u.name)) throw new Error('비회원 접수는 내가 신청한 사람끼리만 가족방으로 묶어요. 같이 가는 학원 선생님이 그 학원 가족과 묶어 드려요.');   /* 11-29 */
    if (!['학생', '교사'].includes(rep.kind)) throw new Error('대표는 학생 또는 교사여야 해요.');
    const ids = [...new Set([room.rep].concat(room.mem || []))];
    const mem = ids.map(id => { const p = P[id]; if (!p) throw new Error('캠프 신청한 사람만 넣을 수 있어요. 새로 고쳐 주세요.'); return { id, name: p.name, acad: p.acad, kind: p.kind }; });
    if (mem.length < 2) throw new Error(nm + '은 2명 이상이에요.');
    if (mem.length > mx) throw new Error(nm + '은 ' + mx + '명까지예요.');
    const busy = all.filter(r => r.st !== '취소' && (!cur || r.id !== cur.id)); mem.forEach(m => { const o = busy.find(r => r.mem.some(x => x.id === m.id)); if (o) throw new Error(m.name + '은(는) 이미 ' + o.repName + ' 가족방에 있어요.'); });
    const empty = Math.max(0, cap - mem.length);
    const r = cur || { id: 'F' + Date.now().toString(36).toUpperCase(), owner: u.name, at: stamp_(), st: '정상', pay: '전' };
    Object.assign(r, { kind, rep: room.rep, repName: rep.name, acad: rep.acad, mem, empty, amt: empty * fee, memo: String(room.memo == null ? (r.memo || '') : room.memo).trim().slice(0, 300) });
    famWrite_(sh, r, u.name); log_(u.name, cur ? nm + ' 고침' : nm + ' 신청', r.id + ' · ' + rep.name + ' · ' + mem.length + '명'); famSync_();
  } finally { lock.releaseLock(); }
  return famList(token, room && room.bk);
}
/* 11-28 사용자: 학부모가 가족방을 신청했으면 담아서 접수할 때 가족방을 자동으로 묶음 (famSave 와 같은 규칙)
 * 학생 · 첫 번째 보호자 · 동반가족 중 이번 접수로 캠프 신청된 사람만 · 이미 다른 가족방에 있는 사람이 있으면 묶지 않고 알림 */
function famAutoFromParent_(u, ids) {
  const notes = []; ids = (ids || []).map(String); if (!ids.length) return notes;
  const R = parentRows_().filter(r => ids.includes(r.id) && (u.acads || []).includes(r.acad) && r.d && r.d.room && r.d.room.fam);
  if (!R.length) return notes;
  const nm = s => String(s || '').replace(/\s+/g, '').replace(/[A-Z]$/, ''), lock = lock_();
  try {
    const sh = famSheet_(), all = famRooms_(), P = Object.values(famPeople_(loadSubs_())), C = camp_().opt, cap = +C.roomCap || 4, fee = +C.roomEmptyFee || 0, mx = +C.roomMax || 6;
    R.forEach(r => {
      const d = r.d || {}, me = d.me || {}, tag = r.name + ' 보호자 가족방';
      const names = (d.kids || []).filter(k => k && k.name && (k.go == null || k.go === '간다' || k.go === true)).map(k => k.name)
        .concat(me.go !== false && !me.stu ? [String(me.name || '').trim() || r.name] : []).concat((d.fam || []).map(f => f && f.name).filter(Boolean));
      const kidN = (d.kids || []).filter(k => k && k.name && (k.go == null || k.go === '간다' || k.go === true)).map(k => k.name);
      const kidMiss = kidN.filter(n => !P.some(p => p.acad === r.acad && nm(p.name) === nm(n)));
      if (kidMiss.length) { notes.push(tag + ': 학생(' + kidMiss.join(', ') + ')까지 신청되면 가족방이 묶여요'); return; }   /* 12-03 사용자: 보호자 · 가족 먼저, 마지막 학생 신청 때 가족방 묶고 청구 */
      const mem = [], miss = [];
      names.forEach(n => { const c = P.filter(p => p.acad === r.acad && nm(p.name) === nm(n) && !mem.some(m => m.id === p.id)); if (c.length === 1) mem.push({ id: c[0].id, name: c[0].name, acad: c[0].acad, kind: c[0].kind }); else miss.push(n); });
      if (all.some(x => x.st !== '취소' && x.mem.some(m => mem.some(y => y.id === m.id)))) { const o = all.find(x => x.st !== '취소' && x.mem.some(m => mem.some(y => y.id === m.id))); notes.push(tag + ': 이미 ' + o.repName + ' 가족방이 있어 자동으로 묶지 않았어요'); return; }
      if (mem.length < 2) { notes.push(tag + ': 캠프 신청된 사람이 2명이 안 돼 묶지 않았어요' + (miss.length ? ' (' + miss.join(', ') + ')' : '')); return; }
      if (mem.length > mx) { notes.push(tag + ': ' + mx + '명이 넘어 묶지 않았어요'); return; }
      const rep = mem.find(m => m.kind === '학생') || mem.find(m => m.kind === '교사'); if (!rep) { notes.push(tag + ': 대표(학생)가 없어 묶지 않았어요'); return; }
      const empty = Math.max(0, cap - mem.length), room = { id: 'F' + Date.now().toString(36).toUpperCase() + all.length, owner: u.name, at: stamp_(), st: '정상', pay: '전', rep: rep.id, repName: rep.name, acad: rep.acad, mem: [rep].concat(mem.filter(m => m !== rep)), empty, amt: empty * fee, memo: String((r.d.room && r.d.room.note) || '').trim().slice(0, 300) };   /* 학부모가 적은 가족방 메모를 그대로 (11-29) */
      famWrite_(sh, room); all.push(room); log_(u.name, '가족방 자동', room.id + ' · ' + rep.name + ' · ' + mem.length + '명 · 학부모 신청 ' + r.id);
      notes.push(tag + ': ' + rep.name + ' 외 ' + (mem.length - 1) + '명 자동으로 묶었어요' + (miss.length ? ' (못 찾음: ' + miss.join(', ') + ')' : ''));
    });
    famSync_();
  } finally { lock.releaseLock(); }
  return notes;
}
function famDel(token, id) { const u = who_(token); const lock = lock_();
  try { const sh = famSheet_(), r = famRooms_().find(x => x.id === id); if (!r) throw new Error('가족방을 찾지 못했어요.');
    if (!famMine_(u, r)) throw new Error('신청한 선생님만 취소할 수 있어요.');
    if (r.st === '취소요청') throw new Error('이미 취소 요청 중인 가족방이에요.');
    if (r.pay !== '전') throw new Error('입금 신고한 가족방은 운영진에게 취소를 요청해 주세요.');
    r.st = '취소'; famWrite_(sh, r, u.name); log_(u.name, '가족방 취소', r.id + ' · ' + r.repName); famSync_();
  } finally { lock.releaseLock(); } return famList(token); }
/* 12-23 사용자: 입금 확인된 가족방도 캠프는 그대로 두고 「가족방만」 신청한 사람이 직접 취소 · 환불 요청.
 * 환불액 = 대표가 낸 돈 중 가족방 몫 × 오늘 환불 비율 (서버가 셈 · 관리자가 「취소 · 환불」에서 고칠 수 있음) · 접수 · 완료 · 반려는 adminRefund 의 ROOM: 줄과 같음 */
function famCxCalc_(u, id) {
  const r = famRooms_().find(x => x.id === String(id || '')); if (!r || r.st === '취소') throw new Error('가족방을 찾지 못했어요. 새로 고쳐 주세요.');
  if (!famMine_(u, r)) throw new Error('신청한 선생님만 취소할 수 있어요.');
  if (r.st === '취소요청') throw new Error('이미 취소 요청 중인 가족방이에요.');
  if (r.pay === '신고') throw new Error('입금 신고 중인 가족방은 협회가 확인한 뒤에 취소할 수 있어요.');
  if (r.pay !== '확인') throw new Error('입금 전인 가족방은 「취소」로 바로 취소해 주세요.');
  const sb = loadSubs_().find(x => x.ppl.some(q => q.id === r.rep)); let paid = 0;
  if (sb) { applyAdmin_(sb, adminMap_()); const p = sb.ppl.find(q => q.id === r.rep && q.status !== '취소') || sb.ppl.find(q => q.id === r.rep); paid = Math.max(0, Math.min(r.amt, (+p.paidAmt || 0) - (amt_(p) - r.amt))); }
  const R = camp_().refund || {}, td = today_(), rule = (R.rules || []).find(x => td <= x.until) || R.after || {}, rate = Math.max(0, Math.min(100, +rule.rate || 0));
  return { r, sb, paid, rate, label: String(rule.label || ''), amt: Math.round(paid * rate / 100) };
}
function famCxInfo(token, id) { const c = famCxCalc_(who_(token), id); return { ok: true, id: c.r.id, paid: c.paid, rate: c.rate, label: c.label, amt: c.amt }; }
function famCxReq(token, req) {
  const u = who_(token); req = req || {}; const lock = lock_();
  try {
    const c = famCxCalc_(u, req.id), r = c.r, why = String(req.why || '').trim().slice(0, 60), nm = r.kind === '묶음' ? '묶음방' : '가족방';
    if (!why) throw new Error('취소 사유를 적어 주세요.');
    if (req.amt !== undefined && +req.amt !== c.amt) throw new Error('환불 금액이 바뀌었어요. 닫고 다시 눌러 확인해 주세요.');
    const bank = String(req.bank || '').trim().slice(0, 20), holder = String(req.holder || '').trim().slice(0, 30), acct = String(req.acct || '').replace(/[^\d-]/g, ''), n = acct.replace(/-/g, '').length;
    if (c.amt > 0 && (!bank || n < 6 || n > 20 || !holder)) throw new Error('환불 받을 은행·계좌번호(6~20자리)·예금주를 확인해 주세요.');
    ensureHead_(SH.CX, CX_HEAD);
    SpreadsheetApp.getActive().getSheetByName(SH.CX).appendRow([stamp_(), c.sb ? c.sb.no : '', c.sb ? c.sb.acad : r.acad, u.name, r.repName + ' ' + nm + ' (' + r.mem.map(m => m.name).join(', ') + ')', '가족방만 취소 · ' + why, c.amt,
      bank, acct ? "'" + acct : '', holder, '', '요청', '', '캠프 참가는 그대로 · ' + nm + ' 금액 ' + r.amt + '원 · 낸 ' + c.paid + '원 × ' + c.rate + '% (관리자가 고칠 수 있음)', 'ROOM:' + r.id, r.amt, c.paid, (nm + ' · ' + c.label + ' ' + c.rate + '%').slice(0, 60)]);
    r.st = '취소요청'; famWrite_(famSheet_(), r); log_(u.name, nm + ' 취소 요청', r.id + ' · ' + r.repName + ' · ' + nm + '만 · ' + c.amt);
  } finally { lock.releaseLock(); }
  return famList(token);
}
/** 12-23 취소한 가족방 때문에 대표에게 남아 보이는 돈 중 「차액 환불」로 또 돌려주면 안 되는 돈 (환불 예정 = 낸 돈 전부 · 끝난 것 = 취소 수수료) · 대표ID별 */
function famHeld_() { const by = {}, o = {}; famRooms_().forEach(r => { by[r.id] = r.rep; });
  rows_(SH.CX).forEach(x => { const m = /^ROOM:(.+)$/.exec(String(x['참가자ID'] || '')), st = String(x['처리'] || ''); if (!m || !by[m[1]] || !['환불 예정', '환불 완료', '취소 확정'].includes(st)) return;
    const paid = +x['입금액'] || 0, h = st === '환불 예정' ? paid : Math.max(0, paid - (st === '환불 완료' ? +x['환불 예정액'] || 0 : 0)); o[by[m[1]]] = (o[by[m[1]]] || 0) + h; });
  return o; }
/** 가족방 빈자리 금액 입금 신고 · 수정 (name/date) · 취소 (name 빈칸) */
function famPay(token, ids, name, date) { const u = who_(token); name = String(name || '').trim().slice(0, 40); date = String(date || '').slice(0, 10);
  if (name && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('입금일을 골라 주세요.');
  const lock = lock_();
  try { const sh = famSheet_(), all = famRooms_();
    [].concat(ids || []).forEach(id => { const r = all.find(x => x.id === id); if (!r || r.st === '취소') return;
      if (!famMine_(u, r)) throw new Error(r.repName + ' 가족방은 신청한 선생님만 신고할 수 있어요.');
      if (r.pay === '확인') throw new Error(r.repName + ' 가족방은 입금 확인이 끝났어요.');
      if (name) { r.pay = '신고'; r.payer = name; r.payDate = date; } else { r.pay = '전'; r.payer = ''; r.payDate = ''; }
      famWrite_(sh, r); log_(u.name, name ? '가족방 입금 신고' : '가족방 신고 취소', r.id + ' · ' + r.amt); });
  } finally { lock.releaseLock(); } return famList(token); }
/** 관리자: 가족방 목록 · 입금 확인 (amt 0 이면 되돌리기) · 취소 */
function adminFam(token) { const a = adm_(token); see_(a, ['fam', 'room', 'subs']); let can = true; try { need_(a, ['fam', 'subs']); } catch (e) { can = false; } if (can) { const lock = lock_(); try { famSync_(); } finally { lock.releaseLock(); } }   /* 12-03 예전 가족방도 대표 청구에 */ return famRooms_().map(r => { const o = Object.assign({}, r); delete o._row; return o; }); }
function adminFamOk(token, id, amt, date) { const a = adm_(token); need_(a, ['fam', 'subs']); const lock = lock_();
  try { const sh = famSheet_(), r = famRooms_().find(x => x.id === id); if (!r) throw new Error('가족방을 찾지 못했어요.');
    amt = Math.max(0, +String(amt || '').replace(/[^\d]/g, '') || 0);
    if (amt > 0) { r.ok = amt; r.okDate = String(date || today_()).slice(0, 10); r.pay = '확인'; } else { r.ok = 0; r.okDate = ''; r.pay = r.payer ? '신고' : '전'; }
    famWrite_(sh, r); log_('관리자 ' + a.name, amt ? '가족방 입금 확인' : '가족방 확인 되돌림', r.id + ' · ' + amt);
  } finally { lock.releaseLock(); } return adminFam(token); }
function adminFamCancel(token, id) { const a = adm_(token); need_(a, ['fam', 'subs']); const lock = lock_();
  try { const sh = famSheet_(), r = famRooms_().find(x => x.id === id); if (!r) throw new Error('가족방을 찾지 못했어요.'); r.st = r.st === '취소' ? '정상' : '취소'; famWrite_(sh, r, '관리자 ' + a.name); log_('관리자 ' + a.name, r.st === '취소' ? '가족방 취소' : '가족방 되살림', r.id); famSync_(); }
  finally { lock.releaseLock(); } return adminFam(token); }
/** 12-17 관리자: 방 하나를 가족방 ↔ 묶음방으로 (빈자리 · 금액 다시 셈 · 입금 확인한 방은 확인액 그대로 → 차이는 모자람/남음) */
function adminFamKind(token, id, kind) { const a = adm_(token); need_(a, ['fam', 'subs']); kind = kind === '묶음' ? '묶음' : ''; const lock = lock_();
  try { const sh = famSheet_(), r = famRooms_().find(x => x.id === id); if (!r) throw new Error('가족방을 찾지 못했어요.');
    const { cap, fee } = famRate_(kind), was = r.amt; r.kind = kind; r.empty = Math.max(0, cap - r.mem.length); r.amt = r.empty * fee;
    famWrite_(sh, r, '관리자 ' + a.name); log_('관리자 ' + a.name, kind ? '묶음방으로 바꿈' : '가족방으로 바꿈', r.id + ' · ' + r.repName + ' · ' + was + ' → ' + r.amt); famSync_(); }
  finally { lock.releaseLock(); } return adminFam(token); }
/** 12-17 관리자: 묶음방 설정 읽기 · 저장 (op: {cap, night, on, newKey}) — 비밀 코드는 관리자 화면에서만 */
function adminBund(token) { see_(adm_(token), ['fam', 'room', 'subs']); const b = bund_(); return Object.assign({}, b, { fee: bundFee_(b), nights: INTL_NIGHTS(camp_().base) }); }
function adminBundSave(token, op) { const a = adm_(token); need_(a, ['fam', 'subs']); op = op || {}; const lock = lock_();
  try { setMemoClear_(); const b = bund_();
    if (op.cap !== undefined) { const c = Math.round(+op.cap || 0); if (c < 2 || c > 12) throw new Error('묶음방 기준 인원은 2~12명으로 적어 주세요.'); b.cap = c; }
    if (op.night !== undefined) { const n = Math.round(+String(op.night).replace(/[^\d]/g, '') || 0); if (n < 0) throw new Error('1박 방값을 확인해 주세요.'); b.night = n; }
    if (!b.key) b.on = true;
    if (op.newKey || !b.key) b.key = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    if (op.on !== undefined) b.on = !!op.on;
    ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정'), v = JSON.stringify({ key: b.key, cap: b.cap, night: b.night, on: b.on });
    const r = rows_('설정').find(y => String(y['항목']) === '묶음방'); if (r) sh.getRange(r._row, 2).setValues([[v]]); else sh.appendRow(['묶음방', v, '묶음방(가족 아닌 사람끼리 한 방) 비밀 링크 코드 · 기준 인원 · 1박 방값']);
    setMemoClear_(); log_('관리자 ' + a.name, '묶음방 설정', b.cap + '명 · 1박 ' + b.night + (op.newKey ? ' · 새 코드' : '') + (op.on !== undefined ? (b.on ? ' · 켬' : ' · 끔') : '')); }
  finally { lock.releaseLock(); } return adminBund(token); }
/** 늦게 낸 교사 회비 (11-21): 관리자가 체크하면 교사 회비에 2만 원을 더함 (신규 교사 회비 30만 원 + 2만) */
const LATE_FEE = 20000;
function adminLate(token, pid, on) {
  const a = adm_(token); need_(a, 'rp'); pid = String(pid || '');
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(ADJ_SH);
    if (!sh) { sh = ss.insertSheet(ADJ_SH); sh.setFrozenRows(1); }
    if (sh.getLastColumn() < ADJ_HEAD.length) sh.getRange(1, 1, 1, ADJ_HEAD.length).setValues([ADJ_HEAD]).setFontWeight('bold');
    const r = rows_(ADJ_SH).find(x => String(x['참가자ID']) === pid);
    if (r) { if (!on && ['참가비', '가족방비', '레슨비', '마클비', '회비'].every(k => r[k] === '' || r[k] == null)) sh.deleteRow(r._row); else sh.getRange(r._row, 5, 1, 3).setValues([[stamp_(), a.name, on ? '예' : '']]); }
    else if (on) sh.appendRow([pid, '', '', '', stamp_(), a.name, '예']);
    const sb = loadSubs_().find(x => x.ppl.some(p => p.id === pid)); if (!sb) throw new Error('참가자를 찾지 못했어요.');
    recalc_(sb); writeSub_(sb);
    log_('관리자 ' + a.name, '늦은 교사 회비', pid + (on ? ' · +' + LATE_FEE : ' · 뺌'));
  } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 입금 신고 검사: 날짜(오늘까지 · 입금 시작일 이후) · 금액 · 입금자명 */
function checkRep_(p) {
  const r = p.rep && p.rep.rows && p.rep.rows[p.id];
  if (!r) throw new Error(p.name + ' 입금 신고 내용이 비어 있어요.');
  const d = String(r.date || ''), from = setting_('입금 시작일') || '2026-10-01';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(p.name + ' 입금일을 선택해 주세요.');
  if (d > today_()) throw new Error(p.name + ' 입금일이 오늘보다 뒤예요. 날짜를 확인해 주세요.');
  if (d < from) throw new Error(p.name + ' 입금일이 ' + from + ' 보다 앞이에요. 날짜를 확인해 주세요.');
  const a = +r.a || 0;
  if (!(a > 0) || a > PAY_MAX) throw new Error(p.name + ' 입금 금액을 확인해 주세요.');
  const nm = String(r.name || '').trim();
  if (!nm || nm.length > 20) throw new Error(p.name + ' 입금자명을 20자 안으로 넣어 주세요.');
  r.name = nm; r.a = a;
}
/** 선생님이 마지막으로 적은 환불 계좌 (환불요청·입금신고 시트에서 찾음) → 다음 환불 칸에 미리 채움 */
function myAcct_(name) {
  let best = null;
  const put = (at, bank, acct, holder) => { acct = String(acct || '').replace(/[^\d-]/g, ''); if (!bank || acct.replace(/-/g, '').length < 6 || !holder) return; at = at instanceof Date ? Utilities.formatDate(at, TZ, 'yyyy-MM-dd HH:mm:ss') : String(at || ''); if (!best || at >= best.at) best = { at, bank: String(bank).trim(), acct, holder: String(holder).trim() }; };
  try { rows_(SH.CX).forEach(r => { if (String(r['요청 교사']) === name) put(r['요청 일시'], r['은행'], r['계좌번호'], r['예금주']); }); } catch (x) {}
  try { rows_(SH.RP).forEach(r => { if (String(r['접수 교사']) !== name) return; const m = String(r['환불 계좌'] || '').trim().match(/^(.+?)\s+([\d-]{6,})\s+(.+)$/); if (m) put(r['기록 일시'], m[1], m[2], m[3]); }); } catch (x) {}
  return best ? { bank: best.bank, acct: best.acct, holder: best.holder } : null;
}
/** 과납 환불 계좌: 시트(입금신고)에만 쓰고 접수 내용(JSON)에서는 뺌 */
function takeRefundAcct_(p) {
  const x = p.rep && p.rep.refund; if (!x) return '';
  delete p.rep.refund;
  const acct = String(x.acct || '').replace(/[^\d-]/g, '');
  if (!x.bank || acct.replace(/-/g, '').length < 6 || acct.replace(/-/g, '').length > 20 || !String(x.holder || '').trim()) throw new Error(p.name + ' 환불 계좌(은행·계좌번호·예금주)를 확인해 주세요.');
  return x.bank + ' ' + acct + ' ' + String(x.holder).trim();
}

/* ---------------- 선생님이 부르는 기능 ---------------- */
/** 새 접수: 접수번호는 서버가 붙임 (27W-001 …) */
/** 12-01 사용자: 회원가입을 안 한 선생님은 캠프에 새로 넣을 수 없음 (이미 들어 있던 사람은 그대로) — 명단 교사(t_ID)만 봄 */
function joinGate_(sb, ids) { if (!sb || !ids || !ids.length) return; let J = null; try { J = joinedTids_(); } catch (e) { J = null; } if (!J) return; const S = new Set(J);
  const bad = (sb.ppl || []).filter(p => ids.includes(p.id) && p.status !== '취소').filter(p => { const k = String(p.id).slice(String(sb.no).length + 1); return /^t_(?!n)/.test(k) && !S.has(k.slice(2)); });
  if (bad.length) throw new Error(bad.map(p => p.name).join(', ') + ' 선생님은 아직 회원가입을 안 해서 캠프에 신청할 수 없어요. 선생님이 회원가입을 마친 뒤 다시 신청해 주세요.'); }
/** 12-07 사용자: 직접 입력(명단에 없는 사람)으로는 선생님 · 초급연수생을 새로 넣지 못함 — 회원가입 뒤 원장님이 「교사 관리」에서 추가하면 명단에서 신청 (t_n = 명단 밖 교사 · 연수생 키, 이미 들어간 사람은 그대로) */
function trnGate_(sb, ids) { if (!sb || !ids || !ids.length) return;
  const bad = (sb.ppl || []).filter(p => ids.includes(p.id) && p.status !== '취소').filter(p => /^t_n/.test(String(p.id).slice(String(sb.no).length + 1)));
  if (bad.length) throw new Error(bad.map(p => p.name).join(', ') + ' 님은 명단에 없어 직접 입력으로 신청할 수 없어요. 선생님 · 초급연수생은 먼저 회원가입한 뒤 원장님이 회원페이지 「교사 관리」에서 추가하면 명단에서 골라 신청해요.'); }
function submitNew(token, sb) {
  pressAt_(sb && sb.pressAt); try { return submitNew0_(token, sb); } finally { NOW_AT = null; }
}
function submitNew0_(token, sb) {
  const u = who_(token); regGate_(sb && sb.acad);
  if (!u.acads.includes(sb.acad)) throw new Error('이 학원으로 접수할 수 없어요.');
  { const rid = sb.reqId; if (!(rid && (CacheService.getScriptCache().get('req_' + rid) || loadSubs_().some(x => x.reqId === rid)))) shutGate_(u); }   /* 01-01 접수 마감 (이미 들어간 접수를 다시 보낸 것은 그대로 확인) */
  /* 속도 (11-13 몰림 시험: 10명 동시에 4명이 BUSY): 잠그기 전에 읽고 검사 · 잠근 동안은 번호만 받고 바로 붙여 씀 · 메일은 잠금 밖 */
  const C = CacheService.getScriptCache();
  if (sb.reqId) { const d = C.get('req_' + sb.reqId); if (d) return Object.assign({ ok: true, no: d, again: true }, bundle_(u.acads, u.name)); }
  const all = loadSubs_();
  if (sb.reqId) { const done = all.find(x => x.reqId === sb.reqId); if (done) return Object.assign({ ok: true, no: done.no, again: true }, bundle_(u.acads, u.name)); }
  pplUniq_(sb);   /* 12-07 같은 사람 두 줄로 오지 않게 */
  famGate_(null, sb);
  stuDup_(all, sb, null);
  joinGate_(sb, sb.ppl.map(p => p.id));
  trnGate_(sb, sb.ppl.map(p => p.id));
  const pqNow = Array.isArray(sb && sb.pqNow) ? sb.pqNow.map(String).slice(0, 20) : null; if (sb) delete sb.pqNow;   /* 11-27 새 화면: 이번에 담은 학부모 신청 */
  const pqIds = pqNow || parentGate_(sb);   /* 11-27 이 접수에 담은 학부모 신청 (접수 뒤 「담음」 표시) */
  const tmp = sb.no;
  sb.owner = u.name;
  if (u.guest) sb.contact = String(u.phone || '').replace(/(\d{3})(\d{3,4})(\d{4})/, '$1-$2-$3');   // 비회원 보호자 연락처 (관리자 화면 · 시트에만)
  sb.rev = 1;
  RC_MEMO = { adj: adjMap_(), t: teachers_(), s: rows_(SH.S), via: duesViaCamp_(), am: adminMap_(), famR: famRepAmt_() };   /* 금액 계산에 쓰는 시트도 잠그기 전에 읽어 둠 */
  const lock = lock_();
  try {
    if (sb.reqId && C.get('req_' + sb.reqId)) { lock.releaseLock(); const d = C.get('req_' + sb.reqId); return Object.assign({ ok: true, no: d, again: true }, bundle_(u.acads, u.name)); }
    const no = subNoNext_();
    sb.no = no; sb.createdAt = stamp_();
    sb.ppl.forEach(p => { p.id = no + p.id.slice(tmp.length); p.pay = '전'; p.paidAmt = 0; delete p.rep; p.addAt = sb.createdAt; });   /* 11-23 추가 일시 = 누른 시각 (화면 값 안 믿음) */
    recalc_(sb); checkEns_(sb, all); mcCapChk_(all, [sb]); eveAudChk_(null, sb);
    teacherDup_(all, sb);
    writeSub_(sb, 'append');
    if (sb.reqId) C.put('req_' + sb.reqId, no, 21600);
    if (sb.form && sb.form.ens && (sb.form.ens.on || sb.form.ens.member)) { all.push(sb); writeTeams_(all); }
  } finally { RC_MEMO = null; lock.releaseLock(); }
  log_(u.name, '새 접수', sb.no + ' · ' + sb.ppl.length + '명');
  try { sb.email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(sb.email || '').trim()) ? String(sb.email).trim() : (u.tid ? acctEmail_(u.tid) : ''); } catch (e) {}   /* 12-01 사용자: 접수 완료 메일 — 회원은 회원관리 계정 이메일 · 비회원은 로그인 때 넣은 주소 */
  try { mail_(sb, u); } catch (e) { Logger.log('메일: ' + e.message); }
  try { if (pqIds.length) parentMarkMany_(pqIds, u); } catch (e) { try { log_('시스템', '학부모 신청 담음 표시 실패', String(e)); } catch (x) {} }   /* 11-27 「담음」 = 접수를 낸 뒤 */
  let famNote = []; try { famNote = famAutoFromParent_(u, pqIds); } catch (e) { famNote = ['가족방 자동 묶기를 못 했어요 · 「가족방 신청」에서 묶어 주세요']; }   /* 11-28 */
  try { if (sb.form && Array.isArray(sb.form.preq) && sb.form.preq.length) parentNotifySubs_([sb.no]); } catch (e) {}
  return Object.assign({ ok: true, no: sb.no, famNote }, bundle_(u.acads, u.name));
}
/** 다음 접수번호: 접수 시트 「접수번호」 칸만 읽음 (잠근 안에서 부름) */
function subNoNext_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SH.SUB), lr = sh.getLastRow();
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), c = head.indexOf('접수번호') + 1;
  const v = lr > 1 && c > 0 ? sh.getRange(2, c, lr - 1, 1).getValues() : [];
  const n = v.reduce((m, r) => Math.max(m, +String(r[0]).split('-')[1] || 0), 0) + 1;
  return camp_().base.id + '-' + String(n).padStart(3, '0');
}

/** 가족방만 취소 (11-11): 참가는 그대로인 대표의 가족방을 빼면, 입금된 경우 오늘 환불 규정(진단서 미제출)만큼 돌려주고 나머지는 취소 수수료로 남김.
 *  form.roomPen[대표] = 남는 금액 · 화면이 보낸 값은 믿지 않고 서버가 지난 값 + 이번에 뺀 방으로 다시 계산 */
function roomPen_(cur, sb) {
  const nf = sb.form = sb.form || {}, of = cur.form || {}, op = of.roomPen || {}, pen = {}, nr = nf.room || {};
  const R = camp_().refund || {}, td = today_(), rule = (R.rules || []).find(r => td <= r.until) || R.after || {}, rate = Math.max(0, Math.min(100, +rule.rate || 0));
  Object.keys(op).forEach(k => { if (!nr[k]) pen[k] = +op[k] || 0; });
  Object.keys(of.room || {}).forEach(k => {
    if (!of.room[k] || nr[k]) return;
    const id = cur.no + '_' + k, c = cur.ppl.find(p => p.id === id), n = sb.ppl.find(p => p.id === id);
    if (!c || !n || n.status !== '정상' || !(+c.paidAmt > 0) || !(+c.room > 0)) return;
    pen[k] = (+c.room) - Math.floor((+c.room) * rate / 100 / 100) * 100;
  });
  Object.keys(pen).forEach(k => { if (!(pen[k] > 0)) delete pen[k]; });
  if (Object.keys(pen).length) nf.roomPen = pen; else delete nf.roomPen;
}

/** 가족방 대표가 빠지고 새 대표(교사 · 학생)가 이어 쓸 때 (11-11): 빠지는 대표가 이미 낸 가족방 금액은 새 대표에게 넘어가고,
 *  새 대표는 추가분만 냄. form.roomCredit[새 대표] = { from: 빠진 대표, amt } · 화면 값은 믿지 않고 지난 값 + 이번 넘김으로 다시 계산 */
function roomCredit_(cur, sb) {
  const nf = sb.form = sb.form || {}, of = cur.form || {}, oc = of.roomCredit || {}, cr = {}, nr = nf.room || {}, orr = of.room || {}, nj = nf.join || {};
  Object.keys(oc).forEach(k => { if (nr[k]) cr[k] = oc[k]; });
  Object.keys(orr).forEach(o => {
    if (!orr[o] || nr[o]) return; const n = nj[o]; if (!n || !nr[n] || orr[n]) return;
    const c = cur.ppl.find(p => p.id === cur.no + '_' + o), s = sb.ppl.find(p => p.id === cur.no + '_' + o);
    if (!c || !s || s.status === '정상' || !(+c.paidAmt > 0)) return;
    const amt = (+c.room || 0) + (+((oc[o] || {}).amt) || 0); if (amt > 0) cr[n] = { from: o, amt };
  });
  if (Object.keys(cr).length) nf.roomCredit = cr; else delete nf.roomCredit;
}

/** 내 접수 저장 (인원 추가·정보 수정·입금 신고·신고 수정·취소) — 내가 낸 접수만 */
/* 가족 · 가족방 신청 마감 (11-20 사용자): 캠프 설정 base.famClose 가 지나면 가족(보호자 · 동반가족 · 15개월 미만) · 형제 연결 · 가족방을 새로 넣지 못함 (빼기는 됨) */
function famGate_(cur, sb) {
  let fc = ''; try { fc = String((camp_().base || {}).famClose || ''); } catch (e) {}
  if (!fc) return;
  const today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  if (today <= fc) return;
  const f0 = (cur && cur.form) || {}, f1 = sb.form || {};
  const oldFam = (f0.fam || []).map(x => x.id), oldRoom = Object.keys(f0.room || {}).filter(k => f0.room[k]), oldJoin = f0.join || {};
  const addFam = (f1.fam || []).some(x => !oldFam.includes(x.id));
  const addRoom = Object.keys(f1.room || {}).some(k => f1.room[k] && !oldRoom.includes(k));
  const addJoin = Object.keys(f1.join || {}).some(k => f1.join[k] && oldJoin[k] !== f1.join[k]);
  if (addFam || addRoom || addJoin) throw new Error('가족 · 가족방 신청은 ' + fc.slice(5).replace('-', '월 ') + '일에 마감했어요. 더 넣으려면 운영진에게 문의해 주세요.');
}
function saveSubs(token, subs) {
  pressAt_(Array.isArray(subs) && subs[0] && subs[0].pressAt); try { return saveSubs0_(token, subs); } finally { NOW_AT = null; }
}
let CHG_MAIL = [];
function saveSubs0_(token, subs) {
  const u = who_(token); PQ_NOW = []; ENS_DROP = []; CHG_MAIL = [];
  const lock = lock_();
  try {
    const all = loadSubs_();
    // 다른 화면(원장님 PC·폰 등)에서 그 사이 먼저 고쳤으면 덮어쓰지 않고 새로 불러오게 함
    const stale = (subs || []).filter(sb => { const cur = all.find(x => x.no === sb.no); return cur && (+cur.rev || 0) !== (+sb.rev || 0); });
    if (stale.length) { lock.releaseLock(); return Object.assign({ ok: false, conflict: true, msg: stale.map(x => x.no).join(', ') + ' 접수를 다른 화면에서 먼저 고쳤어요. 최신 내용으로 다시 불러왔으니 한 번 더 해 주세요.' }, bundle_(u.acads, u.name)); }
    (subs || []).forEach(sb => {
      if (Array.isArray(sb.pqNow)) { sb.pqNow.map(String).slice(0, 20).forEach(id => PQ_NOW.push({ id, acad: sb.acad })); } delete sb.pqNow;   /* 11-27 새 화면: 내 접수에 더해 담은 학부모 신청 → 저장 뒤 「담음」 */
      const cur = all.find(x => x.no === sb.no);
      if (!cur) throw new Error(sb.no + ' 접수를 찾지 못했어요.');
      if (!canEdit_(u, cur)) throw new Error(sb.no + '는 ' + cur.owner + ' 선생님이 낸 접수라 고칠 수 없어요.');
      if (sb.acad && sb.acad !== cur.acad) throw new Error(sb.no + '는 ' + cur.acad + ' 접수예요. ' + sb.acad + ' 학생은 새 접수로 신청해 주세요. (고친 내용은 저장하지 않았어요)');   /* 11-23 다른 학원 학생으로 덮어써서 원래 학생이 빠지던 것 막기 */
      sb.acad = cur.acad; sb.owner = cur.owner; if (cur.contact) sb.contact = cur.contact; else delete sb.contact; sb.createdAt = cur.createdAt; sb.no = cur.no; sb.reqId = cur.reqId; sb.rev = (+cur.rev || 0) + 1;
      if ((sb.ppl || []).some(p => { const c = cur.ppl.find(x => x.id === p.id); return p.status !== '취소' && (!c || c.status === '취소'); })) shutGate_(u);   /* 01-01 접수 마감: 사람 추가 · 다시 참가 막음 */
      pplUniq_(sb);   /* 12-07 사용자: 이미 있는 사람을 또 「캠프 신청」하면 같은 ID 두 줄로 저장되던 것 (인스즈키 배옥) */
      famGate_(cur, sb);
      sb.ppl.forEach(p => { const c = cur.ppl.find(x => x.id === p.id); p.addAt = !c ? stamp_() : (c.status === '취소' && p.status !== '취소' && !(+c.paidAmt > 0)) ? stamp_() : (c.addAt || p.addAt || ''); });   /* 11-23 추가 일시 = 누른 시각 (새 사람 · 되살린 사람) · 있던 사람은 그대로 */
      roomPen_(cur, sb); roomCredit_(cur, sb);
      recalc_(sb); mcCapChk_(all, [sb]); eveAudChk_(cur, sb);
      teacherDup_(all, sb, sb.ppl.filter(p => !cur.ppl.some(c => c.id === p.id)).map(p => p.id));
      stuDup_(all, sb, sb.ppl.filter(p => !cur.ppl.some(c => c.id === p.id)).map(p => p.id));
      joinGate_(sb, sb.ppl.filter(p => !cur.ppl.some(c => c.id === p.id)).map(p => p.id));
      trnGate_(sb, sb.ppl.filter(p => !cur.ppl.some(c => c.id === p.id)).map(p => p.id));
      const dropL = ((sb.form || {}).ens && Array.isArray(sb.form.ens.drop)) ? sb.form.ens.drop.map(String) : []; if (sb.form && sb.form.ens) delete sb.form.ens.drop;   /* 12-02 대표가 × 로 뺀 「스스로 함께한」 학원 */
      if (JSON.stringify((sb.form || {}).ens || {}) !== JSON.stringify((cur.form || {}).ens || {})) checkEns_(sb, all);
      if (dropL.length) all.forEach(x => { const xe = x.form && x.form.ens; if (x.no !== cur.no && xe && xe.member && xe.joinNo === cur.no && dropL.includes(x.acad)) { xe.member = false; xe.joinNo = ''; x.rev = (+x.rev || 0) + 1; ENS_DROP.push(x); } });
      { const nE = (sb.form || {}).ens || {}, oE = (cur.form || {}).ens || {};
        const fake = Object.assign({}, cur, { form: Object.assign({}, cur.form, { ens: Object.assign({}, oE, { acads: (nE.acads || []).slice() }) }) });
        guardRepTeam_(cur.no, all.map(x => x.no === cur.no ? fake : x), !!nE.on, sb.ppl.filter(p => p.status === '정상').length); }
      // 새로 낸 신고에는 그때까지 확인된 금액(base)을 적어 둠 → 차액 신고를 운영진 확인 전까지 지킴
      sb.ppl.forEach(p => { const c = cur.ppl.find(x => x.id === p.id); const row = p.rep && p.rep.rows && p.rep.rows[p.id];
        if (p.pay === '신고' && row) { const old = c && c.rep && c.rep.rows && c.rep.rows[p.id]; if (!(c && c.pay === '신고' && c.rep && c.rep.id === p.rep.id && old)) row.base = c ? (+c.paidAmt || 0) : 0; else row.base = old.base !== undefined ? old.base : (+c.paidAmt || 0); } });
      // 입금 신고 확인 전인 사람은 금액이 바뀌는 수정 금지 (가족방 빈 자리 요금은 다른 사람 때문에 바뀔 수 있어 뺌)
      { const lk = sb.ppl.filter(p => { const c = cur.ppl.find(x => x.id === p.id); return c && c.status === '정상' && c.pay === '신고' && p.status === '정상' && ((+p.fee || 0) + (+p.lesson || 0) + (+p.dues || 0)) !== ((+c.fee || 0) + (+c.lesson || 0) + (+c.dues || 0)); });
        if (lk.length) throw new Error(lk.map(p => p.name).join(', ') + '은(는) 입금 신고 확인 중이라 운영진이 확인하기 전까지 정보를 고칠 수 없어요.'); }
      // 입금 확인은 운영진 칸 기준 (선생님 화면 값 무시)
      const admin = adminMap_(); applyAdmin_(sb, admin);
      // 운영진이 정한 것은 선생님 화면의 옛 값으로 되돌리지 않음
      cur.ppl.forEach(c => {
        const p = sb.ppl.find(x => x.id === c.id); if (!p) return;
        if (c.status === '취소' && c.refund) { p.status = '취소'; p.refund = c.refund; }
        if (c.status === '취소' && p.status === '취소') { if (c.cxFee) { p.cxFee = c.cxFee; p.cxRule = c.cxRule || ''; } else { delete p.cxFee; delete p.cxRule; } }   /* 11-26 취소 수수료는 서버 값만 */
        if (c.status === '정상' && c.cxRejected && p.status === '취소요청' && !(p.cxReqAt && p.cxReqAt > c.cxRejected)) { p.status = '정상'; }
        p.cxRejected = c.cxRejected; p.rejected = c.rejected;
        ['ovReq', 'ovDone', 'ovRejected'].forEach(k => { if (c[k] !== undefined) p[k] = c[k]; else delete p[k]; });
        if (p.pay === '신고' && p.rep && (c.rejected || []).some(r => r.id === p.rep.id)) { p.pay = '전'; delete p.rep; }
      });
      // 입금 신고 기록 남기기 (새로 생긴 신고·바뀐 신고·취소)
      const before = {}; cur.ppl.forEach(p => before[p.id] = p);
      sb.ppl.forEach(p => {
        const b = before[p.id] || {};
        const r = x => x && x.rep && x.pay === '신고' ? JSON.stringify(x.rep.rows && x.rep.rows[x.id] || [x.rep.name, x.rep.date, x.rep.amt]) : '';
        let refund = '';
        if (p.pay === '신고' && r(p) !== r(b)) { checkRep_(p); refund = takeRefundAcct_(p); }
        else if (p.rep && p.rep.refund) delete p.rep.refund;
        if (r(p) !== r(b)) {
          const row = p.rep && p.rep.rows && p.rep.rows[p.id] || {};
          ensureHead_(SH.RP, RP_HEAD);
          SpreadsheetApp.getActive().getSheetByName(SH.RP).appendRow([stamp_(), p.rep ? p.rep.id : (b.rep && b.rep.id) || '', sb.no, sb.acad, u.name, p.name,
            row.name || '', row.date || '', row.a || '', p.rep && p.rep.memo || '', p.pay === '신고' ? (b.pay === '신고' ? '신고 수정' : '새 신고') : '신고 취소', refund ? "'" + refund : '']);
        }
        if (p.status !== '정상' && b.status === '정상') log_(u.name, p.status === '취소' ? '취소' : '취소 요청', sb.no + ' · ' + p.name);
        // 입금 전 바로 취소: 운영진이 볼 수 있게 「환불요청」 시트에 기록 (처리 = 바로 취소)
        if (p.status === '정상' && b.status === '취소' && !b.refund) {
          if ((+b.paidAmt || 0) > 0) throw new Error(p.name + '은(는) 입금 기록이 있어 운영진에게 문의해 주세요.');
          const k = p.id.slice(sb.no.length + 1);
          const other = all.find(x => x.no !== sb.no && (x.acad === sb.acad || /^t_/.test(k)) && x.ppl.some(q => q.id.slice(x.no.length + 1) === k && (q.status === '정상' || q.status === '취소요청')));
          if (other) throw new Error(p.name + '은(는) 이미 ' + other.no + '에 접수돼 있어서 다시 참가할 수 없어요.');
          delete p.cxAt; delete p.cxWhy; delete p.cxFee; delete p.cxRule; p.rejoinAt = stamp_();
          log_(u.name, '다시 참가', sb.no + ' · ' + p.name);
          markCx_(sb.no, p.id, '바로 취소', '다시 참가', '선생님이 다시 참가로 되돌림'); if (isTchP_(p)) markCx_(sb.no, p.id, '취소 확정', '다시 참가', '선생님이 다시 참가로 되돌림');
        }
        if (p.status !== '정상' && b.status === '정상' && !p.refund && !u.admin && isTchP_(b)) throw new Error(TCH_OK_MSG);
        if (p.status === '취소' && b.status === '정상' && !p.refund) {
          if ((+p.paidAmt || 0) > 0) throw new Error(p.name + '은(는) 방금 입금이 확인됐어요. 화면을 새로 고친 뒤 「취소 요청」으로 다시 해 주세요.');
          p.cxAt = stamp_();
          /* 11-26 사용자: 입금 전 취소도 수수료 기간이면 수수료 청구 (받을지는 나중에 협회가 정함) · 참가비 + 레슨 + 가족방 × (100 − 오늘 환불률)% */
          { const R = camp_().refund || {}, td = today_(), rule = (R.rules || []).find(r => td <= r.until) || R.after || {}, rate = Math.max(0, Math.min(100, +rule.rate || 0));
            const fee = Math.round(((+b.fee || 0) + (+b.lesson || 0) + (+b.room || 0)) * (100 - rate) / 100);
            if (fee > 0) { p.cxFee = fee; p.cxRule = String(rule.label || ''); } else { delete p.cxFee; delete p.cxRule; } }
          ensureHead_(SH.CX, CX_HEAD);
          SpreadsheetApp.getActive().getSheetByName(SH.CX).appendRow([stamp_(), sb.no, sb.acad, u.name, p.name, String(p.cxWhy || '').slice(0, 40), 0, '', '', '', '', '바로 취소', today_(), '입금 전이라 선생님이 바로 취소', p.id, amt_(p), 0, p.cxFee ? '입금 전 취소 · 수수료 ' + p.cxFee + '원 청구 (' + (p.cxRule || '') + ')' : '입금 전 취소 (환불 없음)']);
        }
      });
      { const lines = subDiff_(cur, sb); sb.hist = (Array.isArray(cur.hist) ? cur.hist : []).slice(-29);   /* 12-04 변경 기록 · 메일 (서버 값만) */
        if (lines.length) { const h = { at: stamp_(), by: byOf_(u), lines: lines.slice() }; sb.hist.push(h); CHG_MAIL.push({ cur, sb, h: Object.assign({ mark: lines.mark }, h) }); }
        if (!sb.hist.length) delete sb.hist; }
      writeSub_(sb, false);
      const i = all.indexOf(cur); all[i] = sb;
      log_(byOf_(u), '접수 저장', sb.no);
    });
    ENS_DROP.forEach(x => { writeSub_(x, false); log_(u.name, '앙상블에서 뺌', x.no + ' · ' + x.acad); }); ENS_DROP = [];
    writeTeams_(all);
  } finally { lock.releaseLock(); }
  let famNote = [];
  try { const L = PQ_NOW.filter(x => (u.acads || []).includes(x.acad)).map(x => x.id); PQ_NOW = []; if (L.length) { parentMarkMany_(L, u); try { famNote = famAutoFromParent_(u, L); } catch (e) { famNote = ['가족방 자동 묶기를 못 했어요 · 「가족방 신청」에서 묶어 주세요']; } } } catch (e) { try { log_('시스템', '학부모 신청 담음 표시 실패', String(e)); } catch (x) {} }
  try { chgMail_(u); } catch (e) { try { log_('시스템', '변경 메일 실패', String(e)); } catch (x) {} }
  try { parentNotifySubs_((subs || []).filter(x => x.form && Array.isArray(x.form.preq) && x.form.preq.length).map(x => x.no)); } catch (e) {}
  return Object.assign({ ok: true, famNote }, bundle_(u.acads, u.name));
}

/** 더 낸 금액(차액) 돌려받기 요청: 수정으로 청구액이 줄었거나 더 많이 입금한 사람. 취소가 아님 */
const amt_ = p => (+p.fee || 0) + (+p.lesson || 0) + (+p.dues || 0) + (+p.room || 0);
function overRefundReq(token, req) {
  const u = who_(token);
  const acct = String(req.acct || '').replace(/[^\d-]/g, ''), n = acct.replace(/-/g, '').length;
  if (!req.bank || n < 6 || n > 20 || !String(req.holder || '').trim()) throw new Error('돌려받을 은행·계좌번호(6~20자리)·예금주를 확인해 주세요.');
  const lock = lock_();
  try {
    const all = loadSubs_(); const sb = all.find(x => x.no === req.no);
    if (!canEdit_(u, sb) || !u.acads.includes(sb.acad)) throw new Error('이 접수의 환불을 요청할 수 없어요.');
    applyAdmin_(sb, adminMap_());
    const held = famHeld_(), over = p => (+p.paidAmt || 0) - amt_(p) - (held[p.id] || 0);   /* 12-23 가족방 환불과 두 번 나가지 않게 */
    const items = sb.ppl.filter(p => (req.ids || []).includes(p.id) && p.status === '정상' && !p.ovReq && over(p) > 0)
      .map(p => ({ p, amt: over(p) }));
    if (!items.length) throw new Error('돌려받을 금액이 없어요. 화면을 새로 고쳐 확인해 주세요.');
    const sum = items.reduce((t, x) => t + x.amt, 0);
    items.forEach(x => { x.p.ovReq = { at: stamp_(), amt: x.amt }; delete x.p.ovRejected; });
    ensureHead_(SH.CX, CX_HEAD);
    SpreadsheetApp.getActive().getSheetByName(SH.CX).appendRow([stamp_(), sb.no, sb.acad, u.name, items.map(x => x.p.name).join(', '), '차액 환불', sum,
      req.bank, "'" + acct, String(req.holder).trim(), '', '요청', '', items.map(x => x.p.name + ' ' + x.amt).join(' / '), items.map(x => x.p.id).join(','), items.reduce((t, x) => t + amt_(x.p), 0), items.reduce((t, x) => t + (+x.p.paidAmt || 0), 0), '차액 환불 (참가 그대로)']);
    sb.rev = (+sb.rev || 0) + 1; writeSub_(sb, false);
    log_(u.name, '차액 환불 요청', sb.no + ' · ' + sum);
  } finally { lock.releaseLock(); }
  return Object.assign({ ok: true }, bundle_(u.acads, u.name));
}

/** 01-01 사용자: 교사 · 연수생은 신청한 뒤 취소하려면 날짜와 상관없이 회장님 승인(문자 · 이메일 캡처)이 꼭 있어야 함 · 입금 전이어도 바로 취소가 아니라 요청으로 · 관리자 모드는 캡처 없이도 됨 (전화로 허락받은 때) */
const TCH_OK_MSG = '교사 · 연수생 취소는 회장님 승인이 필요해요. 「내 접수 내역」에서 취소를 누르고 승인받은 문자나 이메일 캡처를 올려 주세요.';
/* 교사 · 연수생 모두 (내부 교수진은 교사로 접수하므로 포함) · 외부 교수진(초빙교수 · 초청강사 · 해외 교사 등)은 제외 */
const isTchP_ = p => ['교사', '연수생', '소속없는 중급연수생'].includes(String((p && p.type) || ''));
function cxFeeOf_(b) { const R = camp_().refund || {}, td = today_(), rule = (R.rules || []).find(r => td <= r.until) || R.after || {}, rate = Math.max(0, Math.min(100, +rule.rate || 0));
  return { fee: Math.round(((+b.fee || 0) + (+b.lesson || 0) + (+b.room || 0)) * (100 - rate) / 100), label: String(rule.label || '') }; }
/** 환불 요청: 계좌·진단서는 「환불요청」 시트와 드라이브 폴더에만 (접수 내용 JSON에는 넣지 않음) */
function cancelReq(token, req) {
  const u = who_(token);
  const lock = lock_();
  try {
  const sb = loadSubs_().find(x => x.no === req.no);
  if (!canEdit_(u, sb) || !u.acads.includes(sb.acad)) throw new Error('이 접수의 환불을 요청할 수 없어요.');
  const ps = sb.ppl.filter(p => (req.ids || []).includes(p.id));
  if (!ps.length) throw new Error('환불 요청할 사람을 찾지 못했어요.');
  /* 12-24 사용자: 같은 사람이 환불을 두 번 요청하던 것 막기 (대구수성 김서하 · 지성록) — 처리 전 요청이 있거나 이미 취소 · 환불이 끝난 사람 */
  { const CXR = rows_(SH.CX).filter(r => String(r['접수번호']) === sb.no && String(r['사유']) !== '차액 환불');
    ps.forEach(p => { const st = p.status === '취소' ? ['요청', '환불 예정', '환불 완료', '취소 확정'] : ['요청', '환불 예정'];
      const d = CXR.find(r => st.includes(String(r['처리'] || '요청')) && String(r['참가자ID'] || '').split(',').includes(p.id));
      if (d) throw new Error(p.name + '은(는) ' + String(d['요청 일시']).slice(5, 16) + '에 이미 취소 · 환불을 요청했어요. 다시 요청하지 않아도 돼요.'); }); }
  const tchCx = ps.some(isTchP_);
  if (tchCx && !u.admin && !(req.okFile && req.okFile.data)) throw new Error(TCH_OK_MSG);
  guardRepTeam_(sb.no, loadSubs_(), true, sb.ppl.filter(p => p.status === '정상' && !(req.ids || []).includes(p.id)).length);
  req.acad = sb.acad; req.names = ps.map(p => p.name);
  applyAdmin_(sb, adminMap_());
  const baseAmt = ps.reduce((t, p) => t + amt_(p), 0), paidAmt = ps.reduce((t, p) => t + (+p.paidAmt || 0), 0);
  /* 12-20 사용자: 가족방은 요청하는 사람이 고름 (req.room = 가족방도 취소하고 환불 · req.roomKeep = 가족방 그대로) · 대표 줄의 가족방 금액은 참가비 환불에서 빼고 가족방 줄로 따로 */
  const rm0 = req.room ? famRooms_().find(x => x.id === String(req.room)) : null;
  if (!req.room && req.roomKeep) { const k0 = famRooms_().find(x => x.id === String(req.roomKeep)); if (k0 && ps.some(p => p.id === k0.rep)) throw new Error('대표가 취소하면 가족방도 함께 취소해야 해요.'); }
  const maxAmt = ps.reduce((t, p) => t + Math.max(0, (+p.paidAmt || 0) - (+p.dues || 0) - (rm0 && p.id === rm0.rep ? (+p.room || 0) : 0)), 0);
  req.amt = Math.max(0, Math.min(+req.amt || 0, maxAmt));
  if (req.amt > 0) {
    const acct = String(req.acct || '').replace(/[^\d-]/g, ''), n = acct.replace(/-/g, '').length;
    const noFee = req.amt >= maxAmt && !req.bank && !n && !String(req.holder || '').trim();   /* 12-03 사용자: 취소 수수료 없으면 계좌 없이도 요청 */
    if (!noFee && (!req.bank || n < 6 || n > 20 || !String(req.holder || '').trim())) throw new Error('환불 받을 은행·계좌번호(6~20자리)·예금주를 확인해 주세요.');
    req.acct = acct;
  }
  if (!String(req.why || '').trim()) throw new Error('취소 사유를 골라 주세요.');
  /* 12-20 사용자 (중계 이서우): 가족방에 든 사람이 캠프를 취소하면 가족방 전체도 함께 취소 요청 · 방에 든 사람 누구나 · 가족방 환불 금액은 관리자가 정함 */
  let rm = null, rmSb = null, rmPaid = 0, rmRf = 0, keepNote = '';
  const rmRate = req.room && req.roomRate !== undefined && req.roomRate !== '' && isFinite(+req.roomRate) ? Math.max(0, Math.min(100, Math.round(+req.roomRate))) : -1;   /* -1: 예전 화면 (금액은 관리자가 정함) */
  if (!req.room && req.roomKeep) { const k = famRooms_().find(x => x.id === String(req.roomKeep)); if (k) keepNote = '가족방(대표 ' + k.repName + ') 그대로 둠 · 이 사람은 방에서 빼 주세요'; }
  if (req.room) {
    rm = famRooms_().find(x => x.id === String(req.room));
    if (!rm || rm.st === '취소') throw new Error('가족방을 찾지 못했어요. 새로 고쳐 주세요.');
    if (rm.st === '취소요청') throw new Error('이 가족방은 이미 취소 요청 중이에요.');
    if (!rm.mem.some(m => (req.ids || []).includes(m.id))) throw new Error('이 사람이 든 가족방이 아니에요. 새로 고쳐 주세요.');
    const AM = adminMap_(); rmSb = loadSubs_().find(x => x.ppl.some(q => q.id === rm.rep));
    if (rmSb) { applyAdmin_(rmSb, AM); const rp = rmSb.ppl.find(q => q.id === rm.rep); if (rp) rmPaid = Math.max(0, Math.min(rm.amt, (+rp.paidAmt || 0) - (amt_(rp) - rm.amt))); }
    if (rmRate >= 0) rmRf = Math.round(rmPaid * rmRate / 100);
    if ((rmRate >= 0 ? rmRf : rmPaid) > 0 && !(req.amt > 0)) { const acct = String(req.acct || '').replace(/[^\d-]/g, ''), n = acct.replace(/-/g, '').length;
      if (!req.bank || n < 6 || n > 20 || !String(req.holder || '').trim()) throw new Error('가족방 환불 받을 은행·계좌번호(6~20자리)·예금주를 확인해 주세요.'); req.acct = acct; }
  }
  let link = '';
  if (req.file && req.file.data) {
    link = drivePut_('진단서', `${req.acad}-${req.names.join('_')}-${Utilities.formatDate(new Date(), TZ, 'yyyyMMdd')}-${req.file.name}`, req.file.type || 'application/octet-stream', req.file.data, false).url;   /* 12-03 드라이브 다리 */
  }
  let okLink = '';
  if (req.okFile && req.okFile.data) okLink = drivePut_('회장님 승인', `${req.acad}-${req.names.join('_')}-${Utilities.formatDate(new Date(), TZ, 'yyyyMMdd')}-${req.okFile.name}`, req.okFile.type || 'application/octet-stream', req.okFile.data, false).url;
  if (tchCx && !(paidAmt > 0)) { const F = ps.map(cxFeeOf_), fee = F.reduce((t, f) => t + f.fee, 0); req.amt = 0; req.rule = fee > 0 ? '입금 전 취소 · 수수료 ' + fee + '원 청구 (' + F[0].label + ')' : '입금 전 취소 (환불 없음)'; }
  ensureHead_(SH.CX, CX_HEAD);
  SpreadsheetApp.getActive().getSheetByName(SH.CX).appendRow([stamp_(), req.no, req.acad, u.name, req.names.join(', '), req.why, req.amt || 0,
    req.bank || '', req.acct ? "'" + req.acct : '', req.holder || '', link, '요청', '', keepNote, (req.ids || []).join(','), baseAmt, paidAmt, String(req.rule || '').slice(0, 60), '', okLink]);
  log_(u.name, '환불 요청', req.no + ' · ' + req.names.join(', '));
  if (rm) {
    if (rm.amt > 0 || rmPaid > 0) {
      SpreadsheetApp.getActive().getSheetByName(SH.CX).appendRow([stamp_(), rmSb ? rmSb.no : req.no, rmSb ? rmSb.acad : req.acad, u.name, rm.repName + ' 가족방 (' + rm.mem.map(m => m.name).join(', ') + ')', '가족방 취소 · ' + String(req.why).trim(), rmRate >= 0 ? rmRf : rmPaid,
        req.bank || '', req.acct ? "'" + req.acct : '', req.holder || '', '', '요청', '', req.names.join(', ') + ' 취소와 함께 · 가족방 금액 ' + rm.amt + '원' + (rmRate >= 0 ? ' · 낸 ' + rmPaid + '원 × ' + rmRate + '% (관리자가 고칠 수 있음)' : ' · 환불 금액은 협회가 정함'), 'ROOM:' + rm.id, rm.amt, rmPaid, rmRate >= 0 ? '가족방 · ' + rmRate + '%' : '가족방 · 관리자가 금액 정함']);
      rm.st = '취소요청';
    } else rm.st = '취소';   /* 낼 금액 없는 가족방은 바로 취소 */
    famWrite_(famSheet_(), rm); log_(u.name, rm.st === '취소' ? '가족방 취소' : '가족방 취소 요청', rm.id + ' · ' + rm.repName + ' · ' + req.names.join(', ') + ' 취소와 함께'); if (rm.st === '취소') famSync_();
  }
  } finally { lock.releaseLock(); }
  return { ok: true };
}

/** 12-19 사용자 (청주 이윤이 · 이윤하 → 김정윤 · 이누리): 입금 확인된 사람을 환불 없이 취소하고, 낸 돈을 같은 학원 신청자에게 넘김 (관리자 모드에서만).
 *  req = { no, id: 취소할 사람ID, why, to: [{ id, amt }] } · 넘길 수 있는 돈 = 입금 확인액 − 학생 회비 · 받는 사람은 모자란 만큼까지.
 *  하는 일: 받는 사람 입금 확인액 + · 취소하는 사람 입금 확인액 − (회비만 남김) · 참가 「취소」 · 「취소 · 환불」 시트에 「취소 확정 · 환불 0원 · 넘김」 줄 · 통장상세 사람별 줄도 받는 사람에게 옮김 */
function cxMove(token, req) {
  const u = who_(token); if (!u.admin) throw new Error('입금 넘기기는 관리자 모드에서만 할 수 있어요.');
  req = req || {}; const why = String(req.why || '').trim().slice(0, 60); if (!why) throw new Error('취소 사유를 적어 주세요.');
  const lock = lock_(); let out = null;
  try {
    const all = loadSubs_(), AM = adminMap_(), sb = all.find(x => x.no === req.no); if (!sb) throw new Error('접수를 찾지 못했어요.');
    applyAdmin_(sb, AM); const p = sb.ppl.find(q => q.id === req.id && q.status !== '취소'); if (!p) throw new Error('취소할 사람을 찾지 못했어요.');
    if (p.status !== '정상') throw new Error(p.name + ' 님은 이미 취소 요청 중이에요. 「취소 · 환불」에서 먼저 정리해 주세요.');
    if (rows_(SH.CX).some(r => ['요청', '환불 예정'].includes(String(r['처리'] || '')) && String(r['참가자ID'] || '').split(',').map(x => x.trim()).includes(p.id))) throw new Error(p.name + ' 님은 처리 중인 환불 요청이 있어요.');
    const a0 = AM[p.id] || { date: '', amt: +p.paidAmt || 0, memo: '' }, paid = +a0.amt || 0, dues = Math.min(paid, +p.dues || 0), can = paid - dues;
    if (!(can > 0)) throw new Error(p.name + ' 님은 넘길 입금 확인액이 없어요.');
    const T = []; (req.to || []).forEach(t => { const amt = Math.round(+t.amt || 0); if (!(amt > 0)) return;
      const tsb = all.find(x => x.acad === sb.acad && x.ppl.some(q => q.id === t.id && q.status === '정상')); if (!tsb) throw new Error('같은 학원 신청자만 받을 수 있어요.');
      applyAdmin_(tsb, AM); const q = tsb.ppl.find(z => z.id === t.id && z.status === '정상'); if (q.id === p.id) throw new Error('같은 사람에게는 넘길 수 없어요.');
      const b0 = AM[q.id] || { date: '', amt: 0, memo: '' }, short = Math.max(0, amt_(q) - (+b0.amt || 0));
      if (amt > short) throw new Error(q.name + ' 님은 ' + short + '원까지만 받을 수 있어요 (모자란 돈).');
      T.push({ q, tsb, amt, b0 }); });
    if (!T.length) throw new Error('받을 사람과 금액을 골라 주세요.');
    const sum = T.reduce((t, x) => t + x.amt, 0); if (sum !== can) throw new Error('넘길 돈 ' + can + '원을 모두 나눠 주세요 (지금 ' + sum + '원). 남는 돈은 이 기능 대신 환불 요청으로 해 주세요.');
    guardRepTeam_(sb.no, all, true, sb.ppl.filter(z => z.status === '정상' && z.id !== p.id).length);
    const d = /^\d{4}-\d{2}-\d{2}$/.test(a0.date || '') ? a0.date : today_(), by = u.admin, note = T.map(x => x.q.name + ' ' + x.amt).join(', ');
    T.forEach(x => setAdminCols_(x.q.id, [x.b0.date || d, (+x.b0.amt || 0) + x.amt, (x.b0.memo ? x.b0.memo + ' / ' : '') + p.name + '(취소)에게서 넘김 ' + x.amt + '원 ' + today_()]));
    setAdminCols_(p.id, dues > 0 ? [d, dues, (a0.memo ? a0.memo + ' / ' : '') + '취소 · 넘김 ' + note + ' (회비만 남김)'] : ['', '', (a0.memo ? a0.memo + ' / ' : '') + '취소 · 넘김 ' + note + ' · 원래 ' + d + ' ' + paid + '원']);
    p.status = '취소'; p.cxAt = stamp_(); p.cxWhy = '[넘김] ' + why; p.paidAmt = dues;
    p.refund = { amt: 0, okAt: today_(), date: today_(), moved: T.map(x => ({ id: x.q.id, name: x.q.name, amt: x.amt })) };
    sb.rev = (+sb.rev || 0) + 1; writeSub_(sb, false); writeTeams_(all); try { famSync_(); } catch (e) {}
    ensureHead_(SH.CX, CX_HEAD);
    const o = { '요청 일시': stamp_(), '접수번호': sb.no, '학원': sb.acad, '요청 교사': '관리자 ' + by, '참가자': p.name, '사유': '[넘김] ' + why, '환불 예정액': 0, '처리': '취소 확정', '처리일': today_(), '메모': '입금 넘김 → ' + note, '참가자ID': p.id, '신청액': amt_(p), '입금액': paid, '적용 규정': '같은 학원 넘김', '접수일': today_() };
    SpreadsheetApp.getActive().getSheetByName(SH.CX).appendRow(CX_HEAD.map(k => o[k] == null ? '' : o[k]));
    let bank = 'skip'; try { bank = bankMove_(p, T, '관리자 ' + by); } catch (e) { bank = '통장상세 못 옮김: ' + e.message; }
    log_('관리자 ' + by, '취소 · 입금 넘김', sb.no + ' · ' + p.name + ' ' + can + '원 → ' + note + ' · 통장 ' + bank);
    out = { ok: true, moved: can, to: T.map(x => ({ name: x.q.name, amt: x.amt })), bank };
  } finally { lock.releaseLock(); }
  return Object.assign(out, bundle_(u.acads, u.name));   /* 화면이 바로 새 접수로 (saveSubs 와 같은 모양) */
}
/* cxMove 의 통장상세: 취소한 사람에게 이어진 캠프 줄(대상 캠프 · ID)을 받는 사람 순서대로 금액만큼 옮김 (줄이 크면 나눔) · 회비 줄은 그대로 */
function bankMove_(p, T, who) {
  const ss = bankBook_(); if (!ss) return 'skip'; const D = bankTab_(ss, '통장상세'); if (!D) return 'skip';
  const c = k => D.c(k), rows = D.v.map(r => r.slice()), stamp = stamp_();
  const src = rows.map((r, i) => i).filter(i => rows[i][c('대상')] === '캠프' && String(rows[i][c('ID')]) === p.id && !/회비$/.test(rows[i][c('구분')] || ''));
  if (!src.length) return 'none';
  const add = []; let k = 0;
  T.forEach(x => { let need = x.amt;
    while (need > 0 && k < src.length) { const r = rows[src[k]], have = bankNum_(r[c('금액')]); if (!(have > 0)) { k++; continue; }
      const set = (y, n, v) => { if (c(n) >= 0) y[c(n)] = String(v); };
      if (have <= need) { set(r, 'ID', x.q.id); set(r, '이름', x.q.name); set(r, '메모', x.tsb.no + ' · ' + p.name + '에게서 넘김'); set(r, '수정일', stamp); set(r, '수정자', who + ' (넘김)'); need -= have; k++; }
      else { set(r, '금액', have - need); set(r, '수정일', stamp); set(r, '수정자', who + ' (넘김)');
        const y = D.h.map(() => ''); set(y, '거래ID', r[c('거래ID')]); set(y, '순번', rows.filter(z => z[c('거래ID')] === r[c('거래ID')]).length + add.length + 1); set(y, '대상', '캠프'); set(y, 'ID', x.q.id); set(y, '이름', x.q.name); set(y, '금액', need); set(y, '메모', x.tsb.no + ' · ' + p.name + '에게서 넘김'); set(y, '수정일', stamp); set(y, '수정자', who + ' (넘김)'); set(y, '구분', r[c('구분')] || '스즈키캠프 › 참가비');
        add.push({ at: src[k], y }); need = 0; } } });
  const out = []; rows.forEach((r, i) => { out.push(r); add.filter(a => a.at === i).forEach(a => out.push(a.y)); });
  D.sh.getRange(2, 1, out.length, D.h.length).setNumberFormat('@').setValues(out);
  return 'ok';
}

/* ---------------- 관리자 ---------------- */
/** 「설정」 탭: 관리자 아이디·비밀번호 (비밀번호는 시트에서 직접 정함) */
function setupAdmin_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('설정');
  if (!sh) { sh = ss.insertSheet('설정'); sh.appendRow(['항목', '값', '설명']);
    sh.appendRow(['관리자 아이디', 'admin', '관리자 화면(?page=admin) 로그인 아이디']);
    sh.appendRow(['관리자 비밀번호', '', '여기에 비밀번호를 적어야 관리자 화면에 들어갈 수 있어요 (8자 이상)']);
    sh.setFrozenRows(1); }
  return sh;
}
/** 화면 열 때는 6시간에 한 번만 설정 줄을 확인 (속도 11-13 · 매번 하면 1.4초) */
function ensureSettingsLazy_() { const C = CacheService.getScriptCache(); if (C.get('setEns')) return; ensureSettings_(); C.put('setEns', '1', 21600); }
function ensureSettings_() { setMemoClear_();
  const sh = setupAdmin_();
  sh.getRange('B:B').setNumberFormat('@');   // 값 칸은 글자 그대로 (날짜·계좌번호가 바뀌지 않게)
  const have = rows_('설정').map(r => String(r['항목']));
  SETTINGS.forEach(r => { if (!have.includes(r[0])) sh.appendRow(r); });
}
/** 입금 안내 계좌: 설정 「입금 은행 · 입금 계좌번호 · 예금주」가 있으면 그것, 비어 있으면 회원관리 › 통장 › 설정에 등록한 통장
 *  (이 캠프 행사에 이은 통장 → 없으면 「사용」 중인 첫 통장). 10분 저장 (11-01) */
function bankInfo_() {
  let bank = setting_('입금 은행'), acct = setting_('입금 계좌번호'), holder = setting_('예금주');
  if (!acct) {
    const C = CacheService.getScriptCache(); let j = C.get('bankAcct');
    if (!j) {
      let o = {};
      try {
        const ss = bankBook_(), A = ss && bankTab_(ss, '통장목록'), P = ss && bankTab_(ss, '프로젝트');
        if (A) {
          const id = camp_().base.id; let want = '';
          if (P && P.c('캠프ID') >= 0) { const r = P.v.find(x => x[P.c('캠프ID')] === id); if (r) want = String(r[P.c('통장ID')] || '').split(',')[0].trim(); }
          const rows = A.v.filter(x => x[A.c('사용')] !== '안씀' && x[A.c('계좌번호')]), r = rows.find(x => x[A.c('통장ID')] === want) || rows[0];
          if (r) o = { bank: r[A.c('은행')], acct: r[A.c('계좌번호')], holder: r[A.c('예금주')] };
        }
      } catch (e) { }
      j = JSON.stringify(o); C.put('bankAcct', j, 600);
    }
    const o = JSON.parse(j); bank = bank || o.bank || ''; acct = o.acct || ''; holder = holder || o.holder || '';
  }
  return { bank, acct, holder, from: setting_('입금 시작일') || '2026-10-01' };
}
/* 설정 한 줄 읽기 — 한 번의 요청 안에서는 시트를 한 번만 읽음 (캠프 페이지가 느리던 것, 11-03). 설정을 쓰기 전 ensureSettings_ 가 지움 */
let SET_MEMO = null;
/* 속도 (11-13): 설정 탭 값을 30초 기억 (화면 열 때 시트를 안 열게). 설정을 바꾸는 곳은 ensureSettings_ 를 먼저 부르므로 거기서 지움 */
function setMemoClear_() { SET_MEMO = null; try { CacheService.getScriptCache().remove('setMemoJ'); } catch (e) {} }
function setting_(k) {
  if (!SET_MEMO) {
    try { const j = CacheService.getScriptCache().get('setMemoJ'); if (j) SET_MEMO = JSON.parse(j); } catch (e) {}
    if (!SET_MEMO) { SET_MEMO = {}; rows_('설정').forEach(x => { const n = String(x['항목']); if (!(n in SET_MEMO)) SET_MEMO[n] = dstr_(x['값']).trim(); });
      try { const j = JSON.stringify(SET_MEMO); if (j.length < 95000) CacheService.getScriptCache().put('setMemoJ', j, 30); } catch (e) {} }
  }
  return SET_MEMO[k] || '';
}
function ensureHead_(name, head) {
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), head.length).setNumberFormat('@'); return; }   /* 없는 탭은 머리글과 함께 만듦 (11-04: 「음원」) */
  const cur = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  head.forEach(h => { if (!cur.includes(h)) { cur.push(h); sh.getRange(1, cur.length).setValues([[h]]); } });
}
function adminLogin(id, pw) {
  ensureSettings_(); memberTrigOk_();
  const C = CacheService.getScriptCache(), fails = +C.get('adm_fail') || 0;
  if (fails >= 10) return { ok: false, msg: '비밀번호를 여러 번 틀려서 5분 동안 잠겼어요. 잠시 뒤 다시 해 주세요.' };
  const want = setting_('관리자 비밀번호');
  if (!want || want.length < 8) return { ok: false, msg: '「설정」 탭의 관리자 비밀번호 칸에 8자 이상 비밀번호를 먼저 적어 주세요.' };
  if (String(id).trim() !== setting_('관리자 아이디') || String(pw) !== want) { C.put('adm_fail', String(fails + 1), 300); Utilities.sleep(800); return { ok: false, msg: '아이디나 비밀번호가 맞지 않아요.' + (fails >= 6 ? ' (' + (10 - fails - 1) + '번 더 틀리면 5분 잠김)' : '') }; }
  C.remove('adm_fail');
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('adm_' + token, JSON.stringify({ name: String(id).trim() }), 21600);
  log_('관리자 ' + id, '로그인', '');
  return Object.assign({ ok: true, token }, adminData(token));
}
/** STG 전용: 「설정」 탭 「관리자 자동 로그인」 = 예 이면 비밀번호 없이 들어감 (메인 시트에는 이 줄을 두지 않음) */
function adminAuto() {
  if (setting_('관리자 자동 로그인') !== '예') return { ok: false };
  const token = Utilities.getUuid(), id = setting_('관리자 아이디') || 'admin';
  CacheService.getScriptCache().put('adm_' + token, JSON.stringify({ name: id + '(자동)' }), 21600);
  log_('관리자 ' + id, '자동 로그인(테스트)', '');
  return Object.assign({ ok: true, token, id }, adminData(token));
}
/** 관리자 로그인 확인 → { name, sup(총관리자), perms } · 담당자 권한은 매번 「담당자」 시트에서 다시 읽음 (권한을 거두면 바로 막힘) */
function adm_(token) {
  const v = CacheService.getScriptCache().get('adm_' + token);
  if (!v) throw new Error('관리자 로그인이 끝났어요. 새로 고쳐 다시 로그인해 주세요.');
  const a = JSON.parse(v);
  if (!a.staff) { a.sup = true; a.perms = {}; ADMIN_TABS.forEach(t => a.perms[t[0]] = '편집'); return a; }
  const s = staff_().find(x => x.tid === a.tid && x.on);
  if (!s) throw new Error('담당자 권한이 없어졌어요. 총관리자에게 문의해 주세요.');
  if (s.perms && s.perms.sup === '예') { a.sup = true; a.perms = {}; ADMIN_TABS.forEach(t => a.perms[t[0]] = '편집'); return a; }   /* 11-21: 「총관리자와 같은 권한」 담당자 */
  a.sup = false; a.perms = s.perms; return a;
}
/* ---------------- 캠프 설정 (「캠프설정」 시트 · 총관리자만 바꿈) ----------------
 * 시트 한 줄 = 한 묶음(기본 · 차수 · 참가비 · 옵션 · 환불), 값은 JSON. 시트가 없으면 아래 기본값을 씀 */
const CAMPCFG = '캠프설정';
const FEE_TYPES = ['교사', '연수생', '소속없는 중급연수생', '학생', '회원의 악기하는 자녀', '회원의 첫번째 보호자', '회원의 그외 악기 안하는 동반가족', '동반가족 중 15개월 미만', '비회원 학생', '비회원 보호자', '비회원 동반가족', '비회원 15개월 미만',
  '초빙교수', '반주자', '지휘자', '통역', '초청강사', '스태프', '기타 관계자',
  '해외 학생', '해외 교사', '해외 보호자', '해외 동반가족', '해외 15개월 미만'];
const CAMP_DEF = {
  base: { id: CAMP_ID, name: CAMP_NAME, start: '2027-01-11', end: '2027-01-15', place: '추후 안내', open: '2026-12-01', close: '2026-12-28', cur: 'auto', guest: true, staff: true, member: true, intl: true },
  rounds: [{ n: '1차', from: '2026-12-01', to: '2026-12-10' }, { n: '2차', from: '2026-12-11', to: '2026-12-20' }, { n: '3차', from: '2026-12-21', to: '2026-12-28' }],
  fees: FEES,
  opt: { lessonFee: OPT.lessonFee, lessonMax: OPT.lessonMax, mcFee: 150000, studentDues: OPT.studentDues, teacherDues: OPT.teacherDues, roomCap: OPT.roomCap, roomEmptyFee: OPT.roomEmptyFee, usdRate: 1450 },
  /* 환불: rate = 진단서 미제출 환불 %, drate = 전염병 · 팔·손 골절 진단서 제출 시 환불 % (null = rate 와 같음) · 11-11 규정 */
  refund: { rules: [{ until: '2026-12-31', label: '수수료 없음', rate: 100, drate: null, doc: false }, { until: '2027-01-04', label: '수수료 10%', rate: 90, drate: 100, doc: false }, { until: '2027-01-08', label: '수수료 20%', rate: 80, drate: 90, doc: false }],
    after: { label: '환불 불가', rate: 0, drate: 50, doc: false, allow: true }, duesRefund: false },
  /* 식사 시간: 교사 일정 모든 날짜에 식사 줄로 들어감 · first/last = 첫날 · 마지막 날에도 넣을지 */
  meals: [{ k: '아침', t: 'Breakfast 아침 식사', s: '07:20', e: '08:50', on: true, first: false, last: true },
    { k: '점심', t: 'Lunch 점심 식사', s: '11:30', e: '13:20', on: true, first: false, last: true },
    { k: '저녁', t: 'Dinner 저녁 식사', s: '17:30', e: '19:20', on: true, first: true, last: false }],
  /* 음원 제출 (11-04): 음악회마다 받을지 · 마감일(비우면 캠프 시작 전날까지). 결과 공개는 설정 「음원 결과 공개」 (심사 화면에서) */
  cons: ['오후', '트와일라잇', '이브닝'],   /* 음악회 이름 목록 (11-12): 캠프 관리자 설정에서 추가 · 빼기 */
  hide: [],   /* 11-28 참가비표에서 「빼기」 한 참가자격 (관계자 · 해외 줄만) — 접수 화면 고르는 목록에서도 빠짐 · 이미 들어온 사람은 그대로 */
  aud: { '오후': { on: false, due: '' }, '트와일라잇': { on: true, due: '' }, '이브닝': { on: true, due: '' } },
  /* 공문 (11-04): 캠프 안내 공문 = 캠프의 시작. 글 속 {기간}·{장소}·[[참가비표]] 같은 표시는 위 캠프 설정 값으로 채워져서, 공문과 접수 화면 금액·날짜가 어긋나지 않음 */
  doc: { no: '', date: '', to: '', ref: '', title: '{캠프이름} 안내', num: '1.', t1: '14시', t2: '12시', sign: true, mg: { t: 13, b: 15, l: 16, r: 16 }, rnote: ['(*입금 확인 후 신청 등록 완료)', '', ''],
    intro: '(사)한국스즈키음악협회 {캠프이름}가 다음과 같이 열리오니 많은 참여 바랍니다.',
    sec: [
      { id: 'when', t: '기간', on: true, body: '{기간}' },
      { id: 'place', t: '장소', on: true, body: '{장소}' },
      { id: 'prof', t: '초청교수', on: true, body: '황경익 회장 외 다수 국내외 유명 교수진' },
      { id: 'class', t: '수업내용', on: true, body: '그룹레슨, 오케스트라, 각종 음악회, 교사연수, 교수레슨 30분 1회 (추가 가능)\n*추가 레슨 신청은 30분당 {추가레슨} (교수님에 따라 다를 수 있음)' },
      { id: 'fee', t: '참가비', on: true, body: '참가비에는 기본 숙박, 식사, 수업료, 음악회 참가비가 포함되어 있습니다. (이브닝 연주비 · 각종 추가 비용 제외)\n스즈키 회비를 낸 회원만 스즈키 회원가로 캠프에 참여하실 수 있습니다.\n*회원의 가족 혹은 지인인 비회원: 등록금액 +{비회원추가}, 그 밖에 외부인은 참가 불가합니다.\n[[참가비표]]' },
      { id: 'room', t: '가족방', on: true, body: '**숙소는 5~6인 1실 사용을 전제로 합니다.**\n가족일 경우 4인 1실로 가족방을 구성하고, 가족이 아닐 경우 5인 1실로 구성합니다.\n가족방으로 신청한 사람만 가족방으로 배정되며 4인입니다.\n가족방은 최대 {가족방정원}인까지 함께 사용할 수 있으며 {가족방요금} 추가 비용이 발생합니다. (전 일정 기준)\n*캠프비를 내지 않은 가족은 수업이나 음악회에 참여하실 수 없습니다.\n*비숙박 당일 방문자 · 보호자는 본부에서 식권(1인 12,000원) · 음악회 입장권(1인 20,000원)을 구입한 뒤 입장해 주세요. (1인당 2장 이상의 연속된 식사 식권 구입은 불가합니다)\n*한 클래스 신청자에 성별이 섞여 같은 방을 쓰기 어려우면, 미리 다른 학원과 인원을 모아 같은 성별끼리 신청하시거나 본부에서 남학생은 남학생 방으로 배정할 수 있습니다. (보통 1객실 2방)' },
      { id: 'apply', t: '신청서 작성 및 제출', on: true, body: '신청 링크로만 신청서를 제출할 수 있습니다. {접수시작}에 협회 단톡방 · 홈페이지에 게시합니다.\n신청 주소: {신청주소}\n\n**[입금계좌 안내]**\n음악제 참가비 · 스즈키 회비 입금: {계좌}' },
      { id: 'concert', t: '음악회 신청', on: true, body: '**a. 이브닝 콘서트**\n오디션 음원은 !!12월 1일 도착분!!까지 심사됩니다. 이브닝 콘서트는 오케스트라 협연으로 구성됩니다.\n(*오케스트라 협연에 합격하면 1/n로 나누어 추가 비용이 발생하니 참고하시어 신청 바랍니다. 대략 50만원 내외)\n음원 제출 날짜를 지키지 않은 신청자는 심사 대상에서 제외됩니다.\n해당 인원이 많을 경우, 1년 이내 협연한 이력이 있으면 우선순위에서 밀릴 수 있습니다.\n- 접수 방법: 캠프 신청서에 이브닝을 신청하고 유튜브 링크를 함께 제출\n!!*졸업연주에 교사와 학생이 참가하지 않았을 경우, 주요 연주에는 선발되지 않습니다.!!\n\n**b. 오후음악회, 앙상블**\n*오후음악회 곡명을 신청서에 쓰지 않으시면 참가 의사가 없는 것으로 간주합니다.\n10권 이하는 오후음악회 리스트에 있는 스즈키 곡만 연주할 수 있습니다. 1~4권은 리허설 없이 연주가 진행될 수 있으므로 느리지 않게 CD 템포에 맞춰 오세요. 스즈키 책 외 반주 악보는 본인이 가져옵니다.\n*앙상블\n1. 신청팀은 곡명을 원어로 정확히 써 주세요.\n2. 단일팀인지 연합팀인지 확실하게 쓰시고, 연합일 경우 함께하는 교실 명단을 적어 주세요.\n3. 8명 이하 단일팀은 앙상블 콘서트에 나갈 수 없고 오후음악회로 배정됩니다.\n4. 앙상블 콘서트는 대중음악만 연주하는 것을 지양해 주세요. 클래식을 하나라도 포함하는 것을 추천합니다. !!앰프 반주는 사용할 수 없습니다.!!' },
      { id: 'refund', t: '취소 및 환불 규정', on: true, body: '{환불규정}\n(*원활한 진행을 위하여 증액 · 환불 규정이 엄격하게 적용되오니 협조 부탁드립니다)\n- 단순 질병 취소일 경우 취소 수수료는 같습니다.\n- Covid-19 등 전염병, 팔/손 골절일 경우 수수료를 줄여 드립니다. (단, 진단서 제출 필수)' },
      { id: 'ask', t: '문의', on: true, body: '카카오톡 또는 메일로 문의 바랍니다.\n(카카오톡: suzukimusickorea / suzukimusickorea1995@gmail.com)' }
    ] },
  consent: { ver: '2026-10-24', items: [
    { id: 'collect', title: '개인정보 수집·이용 동의', req: true, on: true, body: '수집 항목\n- 접수하는 분: 이름, 휴대전화, 이메일\n- 참가자: 이름, 성별, 출생연도, 악기·현재 진도, 담당 선생님, 레슨·음악회·가족방 신청 내용\n- 입금·환불: 입금자명, 입금일, 금액, 환불 받을 계좌(은행·계좌번호·예금주)\n\n이용 목적\n캠프 접수 확인, 반·레슨·숙소 배정, 일정 안내와 연락, 참가비 입금 확인과 환불\n\n보유 기간\n캠프가 끝나고 1년 동안 보관한 뒤 지워요. 회계 기록은 관련 법령이 정한 기간만큼 보관해요.\n\n동의하지 않을 수 있지만, 동의하지 않으면 캠프 접수를 할 수 없어요.' },
    { id: 'third', title: '개인정보 제3자 제공 동의', req: true, on: true, body: '제공받는 곳: 캠프 숙소(리조트)\n제공 항목: 참가자 이름, 성별, 학원(소속)\n제공 목적: 객실 배정과 투숙 관리\n보유 기간: 캠프가 끝나면 숙소의 방침에 따라 지워요.\n\n동의하지 않을 수 있지만, 동의하지 않으면 숙소 배정이 필요한 캠프 접수를 할 수 없어요.' },
    { id: 'minor', title: '만 14세 미만 참가자 보호자 동의', req: true, on: true, body: '만 14세 미만 참가자의 개인정보는 법정대리인(보호자)의 동의를 받아야 해요.\n- 선생님이 접수할 때: 접수하는 만 14세 미만 학생의 보호자에게 위 수집·이용, 제3자 제공 내용을 알리고 동의를 받았어요.\n- 보호자가 직접 접수할 때: 나는 접수하는 만 14세 미만 참가자의 법정대리인(보호자)이며 위 내용에 동의해요.' },
    { id: 'refund', title: '취소·환불 규정 확인', req: true, on: true, body: '' },
    { id: 'photo', title: '사진·영상 촬영과 홍보 활용 동의 (선택)', req: false, on: false, body: '캠프 중 찍은 사진·영상(참가자 모습 포함)을 협회 홈페이지, SNS, 소식지 같은 홍보에 쓸 수 있어요.\n보유 기간: 게시물을 내려 달라고 요청할 때까지\n\n동의하지 않아도 접수할 수 있어요. 동의하지 않으면 홍보물에 쓰지 않아요.' }
  ] },
};
const CAMP_KEYS = [['base', '기본'], ['rounds', '차수'], ['fees', '참가비'], ['opt', '옵션'], ['refund', '환불'], ['consent', '동의'], ['meals', '식사'], ['doc', '공문'], ['aud', '음원'], ['cons', '음악회'], ['hide', '뺀 참가자격']];
const CON_DEF = ['오후', '트와일라잇', '이브닝'];
function consClean_(a) { const o = []; (Array.isArray(a) ? a : []).forEach(x => { const n = String(x == null ? '' : x).replace(/[|,]/g, ' ').trim().slice(0, 12); if (n && n !== '없음' && o.indexOf(n) < 0 && o.length < 8) o.push(n); }); return o.length ? o : CON_DEF.slice(); }
/* 음악회 목록 = 역할 설정 「공연」 중 신청서 이름(ko)이 있고 「사용」인 것 (11-21). 예전 자료(ko 없음 · link)는 지금 이름에서 짐작 */
function conKo_(n, cons) { const s = String(n || ''); return (cons || []).find(x => s.indexOf(x) >= 0) || (/afternoon|오후/i.test(s) ? '오후' : /twilight|트와일라잇/i.test(s) ? '트와일라잇' : /evening|이브닝/i.test(s) ? '이브닝' : ''); }
function consFromKinds_(kinds, cons) { return consClean_((kinds || []).filter(k => k.c === '공연' && !k.off && (k.ko || k.link)).map(k => k.ko || conKo_(k.n, cons) || k.n)); }
function consSync_(kinds) {
  if (!(kinds || []).some(k => k.c === '공연' && (k.ko || k.link))) return;
  const sh = SpreadsheetApp.getActive().getSheetByName(CAMPCFG); if (!sh) return;
  CAMP_CACHE = null; CAMP_NOCC = true; campCacheClear_(); const L = consFromKinds_(kinds, camp_().cons); CAMP_CACHE = null;
  const R = rows_(CAMPCFG), r = R.find(x => String(x['항목']) === '음악회'), v = JSON.stringify(L);
  if (r && String(r['값']) === v) return;
  /* 11-23: 이름이 바뀐 음악회(이브닝A → 이브닝)도 음원 받기 설정을 이어받게 · rev 를 올려 예전에 연 캠프 설정 화면이 덮어쓰지 못하게 */
  const ra = R.find(x => String(x['항목']) === '음원'); let A0 = {}; try { A0 = JSON.parse(String((ra && ra['값']) || '{}')) || {}; } catch (e) {}
  const A = {}; L.forEach(k => { const x = audPick_(A0, k); if (x) A[k] = x; });
  if (r) sh.getRange(r._row, 2).setValue(v); else sh.appendRow(['음악회', v, '음악회 이름 목록 (역할 설정 공연에서)']);
  if (ra) sh.getRange(ra._row, 2).setValue(JSON.stringify(A)); else sh.appendRow(['음원', JSON.stringify(A), '음악회별 음원 받기']);
  const rr = R.find(x => String(x['항목']) === 'rev'); if (rr) sh.getRange(rr._row, 2).setValue(String((+rr['값'] || 0) + 1));
  campCacheClear_(); CAMP_CACHE = null;
}
/* 음원 받기 설정 찾기: 같은 이름 → 없으면 예전 이름 중 앞이 같은 것(이브닝A · 이브닝B → 이브닝) */
function audPick_(A, k) { A = A || {}; if (A[k]) return A[k]; const ks = Object.keys(A).filter(o => o.indexOf(k) === 0 || k.indexOf(o) === 0); const on = ks.find(o => A[o] && A[o].on); return ks.length ? A[on || ks[0]] : null; }
/* 역할 설정 「공연」이 음악회 목록을 정하면 그것 (캠프 설정 화면에 남은 예전 목록으로 덮어쓰지 않게, 11-23) */
function consNow_(fallback) { try { const k = actCfg_().kinds; if (Array.isArray(k) && k.some(x => x.c === '공연' && (x.ko || x.link))) return consFromKinds_(k, fallback); } catch (e) {} return null; }
let CAMP_CACHE = null;
/* 참가 구분 이름 바뀜 (11-11): 「돌전아기」 → 「15개월 미만」 · 예전에 저장된 접수 · 캠프설정도 읽을 때 새 이름으로 */
function retype_(s) { return String(s).replace(/돌전아기/g, '15개월 미만'); }
/* 속도 (11-13): 캠프설정 시트를 2분 동안 기억 (화면 열 때마다 시트를 읽지 않게). 저장할 때 지움 · 저장 전 번호 확인은 늘 시트에서 */
let CAMP_NOCC = false;
function campCacheClear_() { try { CacheService.getScriptCache().remove('campCfgJ'); } catch (e) {} }
function camp_() {
  if (CAMP_CACHE) return CAMP_CACHE;
  if (!CAMP_NOCC) { try { const j = CacheService.getScriptCache().get('campCfgJ'); if (j) return (CAMP_CACHE = JSON.parse(j)); } catch (e) {} }
  const c = JSON.parse(JSON.stringify(CAMP_DEF)); c.rev = 0;
  rows_(CAMPCFG).forEach(r => {
    const k = (CAMP_KEYS.find(x => x[1] === String(r['항목'])) || [])[0], v = String(r['값'] || '');
    if (String(r['항목']) === 'rev') { c.rev = +v || 0; return; }
    if (!k || !v) return;
    try { const o = JSON.parse(retype_(v)); c[k] = Array.isArray(o) ? o : Object.assign(c[k], o); } catch (x) {}
  });
  /* 참가비표 칸 수 = 차수 수 (새로 생긴 참가자격·차수는 마지막 금액으로 채움) */
  c.cons = consClean_(c.cons);
  FEE_TYPES.forEach(t => { const a = (c.fees[t] || []).slice(0, c.rounds.length); while (a.length < c.rounds.length) a.push(a.length ? a[a.length - 1] : 0); c.fees[t] = a; });
  GUEST_OF.forEach(([g, m]) => { c.fees[g] = (c.fees[m] || []).map(v => (+v || 0) + GUEST_ADD); });   /* 11-29 사용자: 비회원은 무조건 회원 금액 + 10만 원 (차수마다) */
  try { const j = JSON.stringify(c); if (j.length < 95000) CacheService.getScriptCache().put('campCfgJ', j, 120); } catch (e) {}
  return (CAMP_CACHE = c);
}
/** 지금 차수: 「현재 차수」를 정해 두면 그것, 자동이면 오늘 날짜가 든 차수 (마감 뒤면 마지막 차수) */
function curRound_(c) {
  c = c || camp_(); const n = c.rounds.length;
  if (c.base.cur !== 'auto' && c.base.cur !== '' && !isNaN(+c.base.cur)) return Math.max(0, Math.min(n - 1, +c.base.cur));
  const d = today_(), i = c.rounds.findIndex(r => d <= r.to);
  return i < 0 ? n - 1 : i;
}
/** 선생님 화면에 보내는 설정 (+ 지금 차수) */
/** 접수 시작 전이면 시작일(yyyy-mm-dd), 아니면 ''. 시작일 = 캠프 설정 「접수 시작」, 없으면 1차 시작일. STG(설정 「테스트 로그인」 있음)는 언제나 열림 */
function regPre_(c) { c = c || camp_(); try { if (String(setting_('테스트 로그인') || '').trim()) return ''; } catch (e) { } const o = String(c.base.open || (c.rounds[0] || {}).from || ''); return /^\d{4}-\d{2}-\d{2}$/.test(o) && today_() < o ? o : ''; }
/* 11-27 사용자: 「먼저 여는 학원」 예외 없앰 — 모든 학원이 공지한 접수 시작일에 같이 열림 (설정 줄이 남아 있어도 안 씀 · 시험은 STG 「테스트 로그인」) */
function earlyAcads_() { return []; }
function regGate_(acad) { if (acad && earlyAcads_().includes(String(acad))) return; const o = regPre_(); if (o) throw new Error('접수는 ' + (+o.slice(5, 7)) + '월 ' + (+o.slice(8, 10)) + '일부터 받아요. 그때 다시 와 주세요.'); }
/* 01-01 사용자 「캠프 접수 완전 마감」: 캠프 설정 「접수 마감」 날짜가 지나면 새 접수 · 사람 추가 · 다시 참가를 막음 (이미 신청한 사람 고치기 · 입금 · 취소는 그대로 · 관리자는 넣을 수 있음). 날짜를 뒤로 미루면 다시 열림. STG(「테스트 로그인」)는 언제나 열림 */
function regShut_(c) { c = c || camp_(); try { if (String(setting_('테스트 로그인') || '').trim()) return ''; } catch (e) { } const d = String((c.base || {}).close || ''); return /^\d{4}-\d{2}-\d{2}$/.test(d) && today_() > d ? d : ''; }
function shutMsg_(d) { return '캠프 접수는 ' + (+d.slice(5, 7)) + '월 ' + (+d.slice(8, 10)) + '일에 마감했어요. 새로 신청하거나 사람을 더 넣을 수 없어요.'; }
function shutGate_(u) { if (u && u.admin) return; const d = regShut_(); if (d) throw new Error(shutMsg_(d)); }
function campPublic_() { const c = camp_(), pp = parentPilot_(); return Object.assign({}, c, { ri: curRound_(c), pre: regPre_(c), shut: regShut_(c), pq: pp === null || pp.length > 0, songs: songList_(), songMeta: songMeta_(), progs: progList_() || PROG_DEFAULT_ }); }   /* 12-01 사용자: 권수목록 시트가 비어 있으면 신청서 기본(10권 이상까지) — 새 접수 화면 기본 목록이 6권에서 끊겨 있었음 */
/* ---- 음악회 곡 목록 (11-15 사용자: 학생이 고르는 곡 목록을 관리자가 직접) — 시트 「곡목록」 (악기 · 곡 · 순서). 비어 있으면 신청서에 들어 있는 기본 목록을 씀 ---- */
const SONG_SH = '곡목록';
function songList_() {
  try { const j = CacheService.getScriptCache().get('songsJ'); if (j) return JSON.parse(j); } catch (e) {}
  const sh = SpreadsheetApp.getActive().getSheetByName(SONG_SH); let o = null;
  if (sh && sh.getLastRow() > 1) { o = {}; sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().filter(r => String(r[0]).trim() && String(r[1]).trim()).sort((a, b) => (+a[2] || 0) - (+b[2] || 0)).forEach(r => { const k = String(r[0]).trim(); (o[k] = o[k] || []).push(String(r[1]).trim()); }); }
  try { CacheService.getScriptCache().put('songsJ', JSON.stringify(o), 300); } catch (e) {}
  return o;
}
/* 11-23 곡마다 책자 제목 · 영어 (시트 「곡목록」 D · E 칸) — 곡 문자열 → {bt, en} */
function songMeta_() {
  try { const j = CacheService.getScriptCache().get('songsM'); if (j) return JSON.parse(j); } catch (e) {}
  const sh = SpreadsheetApp.getActive().getSheetByName(SONG_SH), o = {};
  if (sh && sh.getLastRow() > 1 && sh.getLastColumn() >= 4) sh.getRange(2, 1, sh.getLastRow() - 1, Math.min(7, sh.getLastColumn())).getValues().forEach(r => { const s = String(r[1] || '').trim(); if (!s) return; const bt = String(r[3] || '').trim(), en = String(r[4] || '').trim(), ec = String(r[5] || '').trim(), mn = +r[6] > 0 ? Math.round(+r[6] * 2) / 2 : 0; if (bt || en || ec || mn) o[s] = { bt, en, ec, mn }; });   /* 11-27 F칸 영어 작곡가 · 11-28 G칸 기본 연주 시간(분) */
  try { CacheService.getScriptCache().put('songsM', JSON.stringify(o), 300); } catch (e) {}
  return o;
}
/* 외부 공개 곡 목록 (11-23): app.suzukimusickorea.org/camp/songs.html 이 ?page=songs 로 읽음 — 이름 · 개인정보 없음 */
function songsPublic_() {
  const L = songList_() || {}, M = songMeta_(), out = {};
  Object.keys(L).forEach(k => { out[k] = L[k].map(s => { const m = String(s).match(/^([A-Z])(\d\d)-(\d\d) (.+?)(?: \(([^()]*)\))?$/), x = M[s] || {}; return m ? { code: m[1] + m[2] + '-' + m[3], bk: +m[2], t: m[4], comp: m[5] || '', en: x.en || '', ec: x.ec || '' } : { code: '', bk: 0, t: String(s), comp: '', en: x.en || '', ec: x.ec || '' }; }); });
  let name = CAMP_NAME; try { name = camp_().base.name; } catch (e) {}
  return { ok: true, camp: name, songs: out, at: today_() };
}
function songDef_() { try { const h = HtmlService.createHtmlOutputFromFile('App1').getContent(), i = h.indexOf('const SONGS_DEF = {'), j = h.indexOf('};', i); if (i < 0 || j < 0) return {}; return (new Function('return ' + h.slice(i + 18, j + 1)))(); } catch (e) { return {}; } }
/** 11-23 협회 곡목 리스트(구글 시트)를 읽어 곡 목록 모양으로 — 관리자 「협회 곡목 리스트로 맞추기」
 *  탭: 「Vn 한글」 「Vc 한글」 = C열 음악회 신청곡 · D열 책자 제목 · E열 수정제목(있으면 이것) / 「Vn English」 「Vc English」 = B열 코드 · C열 영어 제목 (작곡가 괄호는 뺌) */
const SONG_REP_SS = '1nknlb8uSMd2Kxe-HkCTFzLpPChJv0rF5ZL8m5E6FdAE';
const songRepId_ = v => { const m = String(v || '').match(/\/d\/([a-zA-Z0-9_-]{20,})/) || String(v || '').trim().match(/^([a-zA-Z0-9_-]{20,})$/); return m ? m[1] : ''; };
function songRepUrl(token) { adm_(token); const id = songRepId_(setting_('협회 곡목 시트')) || SONG_REP_SS; return { url: 'https://docs.google.com/spreadsheets/d/' + id + '/edit', mine: !!songRepId_(setting_('협회 곡목 시트')) }; }
/** 11-23 협회 곡목 리스트 시트 주소 바꾸기 (설정 「협회 곡목 시트」) · 빈 값이면 처음 시트로 */
function songRepUrlSet(token, url) {
  const a = adm_(token); needCamp_(a);
  const id = url ? songRepId_(url) : ''; if (url && !id) throw new Error('구글 스프레드시트 주소를 넣어 주세요. (https://docs.google.com/spreadsheets/d/…)');
  if (id) { try { SpreadsheetApp.openById(id); } catch (e) { throw new Error('그 시트를 열 수 없어요. 이 앱 계정에 시트 보기 권한을 주세요.'); } }
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정'), r = rows_('설정').find(x => String(x['항목']) === '협회 곡목 시트');
  if (r) sh.getRange(r._row, 2).setValues([[id]]); else sh.appendRow(['협회 곡목 시트', id, '음악회 곡목록 「협회 곡목 리스트로 맞추기」가 읽는 구글 시트']);
  log_('관리자 ' + a.name, '설정 바꿈', '협회 곡목 시트 = ' + (id || '처음 시트')); setMemoClear_();
  return songRepUrl(token);
}
function songRepRead(token) {
  adm_(token);
  let ss; try { ss = SpreadsheetApp.openById(songRepId_(setting_('협회 곡목 시트')) || SONG_REP_SS); } catch (e) { throw new Error('협회 곡목 리스트 시트를 열 수 없어요. 이 앱 계정에 시트 보기 권한을 주세요.'); }
  const norm = v => String(v || '').replace(/\s+/g, ' ').replace(/\s*\(/g, ' (').replace(/\(\s+/g, '(').trim();
  const out = {}, cnt = {};
  [['Vn', '바이올린'], ['Vc', '첼로']].forEach(([ab, inst]) => {
    /* 11-27 새 모양: 탭 「Vn 연주 곡목 리스트」 · A 합친 곡명(수식) · B 곡 코드 · C 곡명 · D 작곡가 · F Code · G Title · H Composer — 영어는 코드가 같은 줄에서 */
    const nw = ss.getSheetByName(ab + ' 연주 곡목 리스트');
    if (nw) { const R = nw.getDataRange().getDisplayValues().slice(1), E = {}, seen = {};
      R.forEach(r => { const c = String(r[5] || '').trim(); if (/^[A-Z]\d{2}-\d{2}$/.test(c) && String(r[6] || '').trim()) E[c] = { en: String(r[6]).replace(/\s+/g, ' ').trim(), ec: String(r[7] || '').replace(/\s+/g, ' ').trim() }; });
      out[inst] = R.map(r => { const c = String(r[1] || '').trim(), t = String(r[2] || '').replace(/\s+/g, ' ').trim(), cp = String(r[3] || '').replace(/\s+/g, ' ').trim(); if (!/^[A-Z]\d{2}-\d{2}$/.test(c) || !t || seen[c]) return null; seen[c] = 1; const e = E[c] || {};
        return { s: c + ' ' + t + (cp ? ' (' + cp + ')' : ''), bt: '', en: e.en || '', ec: e.ec || '' }; }).filter(Boolean);
      cnt[inst] = out[inst].length; return; }
    const ko = ss.getSheetByName(ab + ' 한글'), en = ss.getSheetByName(ab + ' English'); if (!ko) return;
    const E = {}; if (en) en.getDataRange().getDisplayValues().forEach(r => { const c = String(r[1] || '').trim(); if (/^[A-Z]\d{2}-\d{2}$/.test(c)) E[c] = String(r[2] || '').replace(/\s*\([^)]*\)/, '').replace(/\s+/g, ' ').trim(); });
    const seen = {};
    out[inst] = ko.getDataRange().getDisplayValues().slice(1).map(r => { const s = norm(r[2]); if (!/^[A-Z]\d{2}-\d{2}\s/.test(s) || seen[s]) return null; seen[s] = 1; const code = s.slice(0, 6);
      return { s, bt: norm(r[4]) || norm(r[3]), en: E[code] || '' }; }).filter(Boolean);
    cnt[inst] = out[inst].length;
  });
  if (!Object.keys(out).length) throw new Error('시트에서 「Vn 연주 곡목 리스트」 「Vc 연주 곡목 리스트」 탭을 찾지 못했어요.');
  return { ok: true, songs: out, cnt };
}
function songsSave(token, o) {
  const a = adm_(token); needCamp_(a);
  if (!o || typeof o !== 'object') throw new Error('저장할 곡 목록이 없어요.');
  const rows = []; let n = 0;
  Object.keys(o).slice(0, 10).forEach(k => { const inst = String(k).trim().slice(0, 10); if (!inst) return;
    const seen = {}; (Array.isArray(o[k]) ? o[k] : []).map(x => x && typeof x === 'object' ? { s: String(x.s || '').trim().slice(0, 120), bt: String(x.bt || '').trim().slice(0, 120), en: String(x.en || '').trim().slice(0, 160), ec: String(x.ec || '').trim().slice(0, 60), mn: Math.max(0, Math.min(60, Math.round((+x.mn || 0) * 2) / 2)) } : { s: String(x || '').trim().slice(0, 120), bt: '', en: '', ec: '', mn: 0 }).filter(x => x.s && !seen[x.s] && (seen[x.s] = 1)).slice(0, 300).forEach(x => rows.push([inst, x.s, ++n, x.bt, x.en, x.ec, x.mn || ''])); });
  const lock = lock_();
  try { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(SONG_SH); if (!sh) { sh = ss.insertSheet(SONG_SH); }
    sh.clearContents(); sh.getRange(1, 1, 1, 7).setValues([['악기', '곡', '순서', '책자 제목', '영어', '영어 작곡가', '시간(분)']]).setFontWeight('bold'); sh.setFrozenRows(1); if (rows.length) sh.getRange(2, 1, rows.length, 7).setValues(rows);
    CacheService.getScriptCache().remove('songsJ'); CacheService.getScriptCache().remove('songsM'); campCacheClear_(); } finally { lock.releaseLock(); }
  log_('관리자 ' + a.name, '곡 목록 저장', rows.length + '곡');
  return { ok: true, n: rows.length, songs: songList_(), songMeta: songMeta_() };
}
/* ---- 권수 (현재 진도) 목록 (11-15 사용자: 관리자가 직접) — 시트 「권수목록」 (악기 · 권수 · 순서). 비어 있으면 신청서 기본 PROGRESS ---- */
const PROG_SH = '권수목록';
function progList_() {
  try { const j = CacheService.getScriptCache().get('progsJ'); if (j) return JSON.parse(j); } catch (e) {}
  const sh = SpreadsheetApp.getActive().getSheetByName(PROG_SH); let o = null;
  if (sh && sh.getLastRow() > 1) { o = {}; sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().filter(r => String(r[0]).trim() && String(r[1]).trim()).sort((a, b) => (+a[2] || 0) - (+b[2] || 0)).forEach(r => { const k = String(r[0]).trim(); (o[k] = o[k] || []).push(String(r[1]).trim()); }); }
  try { CacheService.getScriptCache().put('progsJ', JSON.stringify(o), 300); } catch (e) {}
  return o;
}
const PROG_DEFAULT_ = {"바이올린":["Pre-Twinkle","1권A 작은별 변주곡 ~ 무궁동","1권B 알레그레토 ~","2권A ~ 헨델 부레","2권B 두 사람의 척탄병 ~","3권A ~ 유모레스크","3권B 베커 가보트 ~","4권A ~ 자이츠 5번 3악장","4권B 비발디 협주곡 가단조 ~","5권A ~ 비발디 협주곡 사단조","5권B 독일춤곡 ~","6권A ~ 피오코 알레그로","6권B 라모 가보트 ~","7권A ~ 헨델 소나타 1번","7권B 바흐 협주곡 가단조 ~","8권 전체","9권 모차르트 협주곡 5번","10권 모차르트 협주곡 4번","10권 이상 멘델스존 협주곡 3악장","10권 이상 기타 곡"],"첼로":["Pre-Twinkle","1권A 작은별 ~ 무궁동","1권B 그 옛날에 ~","2권","3권","4권","5권","6권","7권","8권","9권","10권 보케리니 협주곡","10권 이상 기타 곡"],"비올라":["Pre-Twinkle","1권","2권","3권","4권","5권","6권","7권","8권","9권","10권","10권 이상"],"플루트":["Pre-Twinkle","1권","2권","3권","4권","5권","6권","7권","8권","9권","10권","10권 이상","11권 이상"],"기타":["1권","2권","3권","4권","5권","6권","7권","8권","9권","10권","10권 이상"]};   /* 11-17: App1 PROGRESS 를 못 읽을 때 쓰는 처음 목록 */
function progDef_() { try { const h = HtmlService.createHtmlOutputFromFile('App1').getContent(), i = h.indexOf('const PROGRESS = {'), j = h.indexOf('};', i); if (i < 0 || j < 0) return PROG_DEFAULT_; const o = (new Function('return ' + h.slice(i + 17, j + 1)))(); return o && Object.keys(o).length ? o : PROG_DEFAULT_; } catch (e) { return PROG_DEFAULT_; } }
function progsSave(token, o) {
  const a = adm_(token); needCamp_(a);
  if (!o || typeof o !== 'object') throw new Error('저장할 권수 목록이 없어요.');
  const rows = []; let n = 0;
  Object.keys(o).slice(0, 10).forEach(k => { const inst = String(k).trim().slice(0, 10); if (!inst) return;
    (Array.isArray(o[k]) ? o[k] : []).map(x => String(x || '').trim().slice(0, 60)).filter(Boolean).filter((x, i, A) => A.indexOf(x) === i).slice(0, 60).forEach(x => rows.push([inst, x, ++n])); });
  if (!rows.length) throw new Error('권수가 하나도 없어요.');
  const lock = lock_();
  try { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(PROG_SH); if (!sh) { sh = ss.insertSheet(PROG_SH); }
    sh.clearContents(); sh.getRange(1, 1, 1, 3).setValues([['악기', '권수', '순서']]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange(2, 1, rows.length, 3).setValues(rows);
    CacheService.getScriptCache().remove('progsJ'); campCacheClear_(); } finally { lock.releaseLock(); }
  log_('관리자 ' + a.name, '권수 목록 저장', rows.length + '개');
  return { ok: true, n: rows.length, progs: progList_() };
}
function campGet(token) { const a = adm_(token); needCamp_(a, 1); return { camp: campPublic_(), subs: rows_(SH.SUB).filter(r => r['접수번호']).length }; }
/** 공문 값 정리 (캠프 설정 저장 때) — 글자 수를 자르고, 한 칸(5만 자) 안에 들어가는지 확인 */
/* 공문 그림 (12-06, 회원관리 gmImgClean_ 과 같은 규칙): 로고 logo · lgi · lx · ly, 직인 seal · sgi · sw · sx · sy */
function docImgClean_(d, o) {
  const id = v => /^[\w-]{1,40}$/.test(String(v || '')) ? String(v) : '', n = (v, lo, hi) => { const t = +v; return v !== '' && v != null && isFinite(t) && t >= lo && t <= hi ? Math.round(t * 2) / 2 : null; };
  if (d.logo === false) o.logo = false; if (id(d.lgi)) o.lgi = id(d.lgi); if (d.seal === true) o.seal = true; if (id(d.sgi)) o.sgi = id(d.sgi);
  [['lx', -150, 150], ['ly', -100, 280], ['sx', -150, 150], ['sy', -280, 100], ['sw', 10, 60]].forEach(([k, lo, hi]) => { const v = n(d[k], lo, hi); if (v != null) o[k] = v; });
}
/* 공문 그림 보관 = 회원관리 시트 「공문그림」 (협회 공용 · 회원관리 공문과 같이 씀) */
function docImgSheet_() { const mid = memberSheetId_(); if (!mid) throw new Error('설정 「회원관리 시트」가 비어 있어요.'); const ss = SpreadsheetApp.openById(mid); let sh = ss.getSheetByName('공문그림'); if (!sh) { sh = ss.insertSheet('공문그림'); sh.appendRow(['그림ID', '이름', '종류', '데이터', '저장일', '저장자']); } return sh; }
function docImgList(token) { adm_(token); let L = []; try { const v = docImgSheet_().getDataRange().getValues(); v.shift(); L = v.map(r => ({ id: String(r[0] || ''), n: String(r[1] || ''), k: String(r[2] || ''), d: String(r[3] || '') })).filter(x => x.id && /^data:image\//.test(x.d)); } catch (e) { L = []; } return { ok: true, list: L }; }
function docImgPut(token, x) {
  const a = adm_(token); needCamp_(a); x = x || {}; const d = String(x.d || ''), k = ['lg', 'sg', 'img'].indexOf(x.k) >= 0 ? x.k : 'img';
  if (!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(d)) throw new Error('그림 파일만 올릴 수 있어요.'); if (d.length > 900000) throw new Error('그림이 너무 커요. 더 작은 그림으로 올려 주세요.');
  const lock = lock_();
  try { const sh = docImgSheet_(); if (sh.getLastRow() > 80) throw new Error('공문 그림은 80개까지예요.'); const id = 'U' + Date.now().toString(36);
    sh.appendRow([id, String(x.n || '그림').slice(0, 40), k, d, stamp_(), a.name]); log_(a.name, '공문 그림 올림', String(x.n || '')); return { ok: true, id };
  } finally { lock.releaseLock(); }
}
function docClean_(d, nr) {
  d = d || {}; const t = (v, n) => String(v == null ? '' : v).replace(/\r/g, '').slice(0, n), D = CAMP_DEF.doc;
  const sec = (Array.isArray(d.sec) ? d.sec : D.sec).slice(0, 30).map((x, i) => ({ id: t(x.id, 20).replace(/[^\w-]/g, '') || ('x' + i), t: t(x.t, 40).trim(), on: x.on !== false, body: t(x.body, 8000) }));
  const o = { no: t(d.no, 40).trim(), date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : '', to: t(d.to, 120).trim(), ref: t(d.ref, 120).trim(), title: t(d.title, 120).trim(), num: d.num === '1)' ? '1)' : '1.',
    t1: t(d.t1, 20).trim(), t2: t(d.t2, 20).trim(), sign: d.sign !== false, sdom: d.sdom !== false, wtop: d.wtop === true, inc: Array.from({ length: nr }, (_, i) => { const v = (d.inc || [])[i]; return i && v != null && v !== '' && isFinite(+v) ? Math.round(+v) : null; }), mg: (() => { const m = d.mg || {}, o = {}; [['t', 13], ['b', 15], ['l', 16], ['r', 16]].forEach(([k, v]) => { const x = +m[k]; o[k] = m[k] !== '' && m[k] != null && isFinite(x) ? Math.max(0, Math.min(40, Math.round(x * 10) / 10)) : v; }); return o; })(), intro: t(d.intro, 3000), rnote: Array.from({ length: nr }, (_, i) => t((d.rnote || [])[i], 80)), sec };
  /* 참가비표 자동 채우기 규칙 (11-11): 기준 자격 · 줄마다 기준보다 + · 차수마다 1차보다 + (금액 또는 n%) */
  const fa = v => { const s = String(v == null ? '' : v).replace(/[,\s원+]/g, ''); return /^-?\d+(\.\d+)?%?$/.test(s) ? s.slice(0, 12) : ''; };
  if (d.ed) o.ed = t(d.ed, 30000).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
  /* 제목 글씨 pt · 로고 너비 mm (11-12 공통 공문 규칙): 왼쪽에서 − + */
  /* 항목 제목 글씨 · 본문 글씨 pt (11-13) */
  if (/^(nm|ns|nr|mg|bt)$/.test(d.ff || '')) o.ff = d.ff; /* 공문 글꼴 (12-06) */
  const pt_ = (v, lo, hi) => v !== '' && v != null && isFinite(+v) && +v >= lo && +v <= hi ? Math.round(+v * 2) / 2 : 12.5; o.hs = pt_(d.hs, 10, 20); o.bs = pt_(d.bs, 10, 16);
  o.ts = isFinite(+d.ts) && +d.ts >= 12 && +d.ts <= 40 ? Math.round(+d.ts) : 22; o.lw = isFinite(+d.lw) && +d.lw >= 20 && +d.lw <= 140 ? Math.round(+d.lw) : 60;
  o.fit = [0, 1, 2].indexOf(+d.fit) >= 0 ? +d.fit : 0; o.fitK = isFinite(+d.fitK) && +d.fitK >= 0.3 && +d.fitK <= 1 ? Math.round(+d.fitK * 1000) / 1000 : 1;
  o.rbase = FEE_TYPES.indexOf(d.rbase) >= 0 ? d.rbase : '학생';
  o.radd = {}; Object.keys(d.radd || {}).forEach(k => { if (FEE_TYPES.indexOf(k) >= 0 && k !== o.rbase && fa(d.radd[k])) o.radd[k] = fa(d.radd[k]); });
  o.cadd = Array.from({ length: nr }, (_, i) => i ? fa((d.cadd || [])[i]) : '');
  docImgClean_(d, o);
  if (JSON.stringify(o).length > 45000) throw new Error('공문 글이 너무 길어요. 항목 글을 조금 줄여 주세요.');
  return o;
}
function campDocLink_(b, doc, who) {
  const mid = memberSheetId_(); if (!mid) return '';
  const sh = SpreadsheetApp.openById(mid).getSheetByName('공문'); if (!sh) return '';
  const all = sh.getDataRange().getDisplayValues(), h = (all.shift() || []).map(String), ci = k => h.indexOf(k);
  if (ci('공문ID') < 0) return '';
  const title = String(doc.title || '{캠프이름} 안내').replace(/\{캠프이름\}/g, b.name || '').replace(/\{년도\}/g, String(b.start || '').slice(0, 4)).slice(0, 120) || (b.name + ' 안내');
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  const upd = { '구분': '캠프', '행사': b.name || '', '제목': title, '시행일': doc.date || '', '수신': doc.to || '', '참조': doc.ref || '' };
  if (doc.gm) { const r = all.findIndex(x => x[ci('공문ID')] === doc.gm); if (r >= 0) {
    if (all[r][ci('상태')] !== '발행') Object.keys(upd).forEach(k => { if (ci(k) >= 0 && k !== '구분') sh.getRange(r + 2, ci(k) + 1).setNumberFormat('@').setValue(upd[k]); });
    return doc.gm; } }
  /* 연결이 비어 있어도 같은 캠프의 작성 중 줄이 있으면 그 줄을 씀 (겹쳐 생기지 않게) */
  const same = all.findIndex(x => x[ci('구분')] === '캠프' && x[ci('상태')] !== '발행' && (() => { try { return JSON.parse(x[ci('내용')] || '{}').camp === b.id; } catch (e) { return false; } })());
  if (same >= 0) { doc.gm = all[same][ci('공문ID')]; return campDocLink_(b, doc, who); }
  let m = 0; all.forEach(x => { const v = String(x[ci('공문ID')]); if (v.charAt(0) === 'G') m = Math.max(m, +v.replace(/\D/g, '') || 0); });
  const id = 'G' + String(m + 1).padStart(4, '0');
  const o = Object.assign({ '공문ID': id, '문서번호': '', '상태': '작성 중', '내용': JSON.stringify({ camp: b.id }), '수정일': now, '수정자': String(who || '캠프') + ' (캠프)' }, upd);
  sh.getRange(all.length + 2, 1, 1, h.length).setNumberFormat('@').setValues([h.map(k => o[k] == null ? '' : String(o[k]))]);
  return id;
}
function campSave(token, c, rev) {
  const a = adm_(token); needCamp_(a);
  const ok = /^\d{4}-\d{2}-\d{2}$/, num = v => Math.max(0, Math.round(+v || 0));
  const b = c.base || {};
  if (!/^[0-9A-Za-z]{2,8}$/.test(String(b.id || ''))) throw new Error('캠프 코드는 영문·숫자 2~8자로 적어 주세요 (예: 27W).');
  if (!String(b.name || '').trim()) throw new Error('캠프 이름을 적어 주세요.');
  ['start', 'end', 'open', 'close'].forEach(k => { if (!ok.test(b[k] || '')) throw new Error('날짜를 2027-01-11 꼴로 적어 주세요.'); });
  if (b.end < b.start) throw new Error('캠프 끝나는 날이 시작일보다 앞서요.');
  const rounds = (c.rounds || []).map(r => ({ n: String(r.n || '').trim(), from: String(r.from || ''), to: String(r.to || '') }));
  if (!rounds.length || rounds.length > 6) throw new Error('차수는 1~6개로 정해 주세요.');
  rounds.forEach((r, i) => { if (!r.n || !ok.test(r.from) || !ok.test(r.to) || r.to < r.from) throw new Error((i + 1) + '번째 차수의 이름·기간을 확인해 주세요.'); if (i && r.from <= rounds[i - 1].to) throw new Error(r.n + ' 기간이 앞 차수와 겹쳐요.'); });
  const fees = {}; FEE_TYPES.forEach(t => { fees[t] = rounds.map((_, i) => num(((c.fees || {})[t] || [])[i])); });
  const o = c.opt || {}, opt = {}; Object.keys(CAMP_DEF.opt).forEach(k => opt[k] = num(o[k]));
  if (!opt.roomCap) throw new Error('가족방 정원을 적어 주세요.');
  const rf = c.refund || {}, pc = v => Math.max(0, Math.min(100, Math.round(+v || 0))), dr = v => v === null || v === undefined || v === '' ? null : pc(v),
    rules = (rf.rules || []).map(r => ({ until: String(r.until || ''), label: String(r.label || '').trim(), rate: pc(r.rate), drate: dr(r.drate), doc: !!r.doc }));
  rules.forEach((r, i) => { if (!ok.test(r.until) || !r.label) throw new Error((i + 1) + '번째 환불 규정의 날짜·이름을 확인해 주세요.'); if (i && r.until <= rules[i - 1].until) throw new Error('환불 규정은 날짜 순서대로 적어 주세요.'); });
  const af = rf.after || {}, refund = { rules, after: { label: String(af.label || '캠프 시작 후'), rate: pc(af.rate), drate: dr(af.drate), doc: !!af.doc, allow: !!af.allow }, duesRefund: !!rf.duesRefund };
  const cur = b.cur === 'auto' || b.cur === '' || b.cur == null ? 'auto' : String(Math.max(0, Math.min(rounds.length - 1, +b.cur || 0)));
  const oc = (c.consent && c.consent.items) || [], dc = CAMP_DEF.consent.items;
  const consent = { ver: today_(), items: dc.map(d => { const x = oc.find(y => y.id === d.id) || d; const fixed = d.id === 'collect';
    return { id: d.id, title: String(x.title || d.title).trim().slice(0, 60) || d.title, req: fixed ? true : !!x.req, on: fixed ? true : !!x.on, body: String(x.body == null ? d.body : x.body).slice(0, 4000) }; }) };
  { const old = camp_().consent; if (JSON.stringify(old.items) === JSON.stringify(consent.items)) consent.ver = old.ver; }
  const meals = (Array.isArray(c.meals) ? c.meals : []).slice(0, 6).map(m => ({ k: String(m.k || '').trim().slice(0, 10), t: String(m.t || '').trim().slice(0, 120), s: String(m.s || ''), e: String(m.e || ''), on: m.on !== false, first: !!m.first, last: !!m.last, days: Array.isArray(m.days) ? m.days.map(Number).filter((x, j, a) => x >= 0 && x < 40 && a.indexOf(x) === j).sort((x, y) => x - y) : undefined }));
  meals.forEach((m, i) => { if (!m.k) throw new Error((i + 1) + '번째 식사 이름을 적어 주세요.'); if (!/^\d{2}:\d{2}$/.test(m.s) || !/^\d{2}:\d{2}$/.test(m.e) || m.e <= m.s) throw new Error(m.k + ' 시간을 07:20 ~ 08:50 꼴로 확인해 주세요.'); if (!m.t) m.t = m.k + ' 식사'; });
  /* 화면이 그 값을 모르면(옛 화면에서 저장) 지금 값을 그대로 둠 — 공문 · 음원 설정이 꺼지거나 기본값으로 덮이지 않게 (11-04) */
  const prev = camp_(), doc = c.doc ? docClean_(c.doc, rounds.length) : Object.assign({}, prev.doc, { rnote: (prev.doc.rnote || []).slice(0, rounds.length), inc: (prev.doc.inc || []).slice(0, rounds.length) });
  /* 문서번호 · 대장 연결은 회원관리 공문 대장이 시트에 직접 씀 → 화면 값으로 덮지 않음 (11-11) */
  doc.no = String((prev.doc || {}).no || ''); doc.gm = String((prev.doc || {}).gm || '');
  /* 거꾸로 (11-11): 캠프에서 공문을 저장하면 회원관리 공문 대장에 저절로 한 줄(구분 캠프 · 작성 중). 이미 있으면 제목 · 시행일 · 수신 · 참조만 맞춤 */
  let linkMsg = '';
  const cons = consNow_(prev.cons) || (c.cons ? consClean_(c.cons) : consClean_(prev.cons));
  const aud = {}; cons.forEach(k => { const x = (c.aud && c.aud[k]) || audPick_(prev.aud, k) || audPick_(c.aud, k) || {}; aud[k] = { on: !!x.on, pre: !!x.on && !!x.pre, due: /^\d{4}-\d{2}-\d{2}$/.test(x.due || '') ? x.due : '', redue: /^\d{4}-\d{2}-\d{2}$/.test(x.redue || '') ? x.redue : '' }; });   /* 12-12 사용자: 「다시 내 주세요」 받는 마감일 */
  /* 11-28 뺀 참가자격: 관계자 · 해외 줄만 · 옛 화면(값 없음)이면 지금 값 그대로 */
  const hide = Array.isArray(c.hide) ? c.hide.filter((x, j, A) => HIDEABLE_.includes(x) && A.indexOf(x) === j) : (prev.hide || []);
  const nc = { meals, base: { id: String(b.id).trim(), name: String(b.name).trim(), start: b.start, end: b.end, place: String(b.place || '').trim(), open: b.open, close: b.close, famClose: /^\d{4}-\d{2}-\d{2}$/.test(b.famClose || '') ? b.famClose : '', cur, guest: b.guest !== false, staff: b.staff !== false, member: b.member !== false, intl: b.intl !== false }, rounds, fees, opt, refund, consent, doc, aud, cons, hide };
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(CAMPCFG);
    if (!sh) { sh = ss.insertSheet(CAMPCFG); sh.getRange(1, 1, 1, 3).setValues([['항목', '값', '설명']]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('B:B').setNumberFormat('@'); }
    CAMP_CACHE = null; CAMP_NOCC = true; campCacheClear_(); const old = camp_(); CAMP_CACHE = null;
    if ((+rev || 0) !== (old.rev || 0)) throw new Error('다른 분이 먼저 캠프 설정을 바꿨어요. 새로 고친 뒤 다시 해 주세요.');
    /* 저장이 확실할 때(번호 확인 뒤)만 공문 대장에 올림 — 저장 실패로 대장 줄만 늘어나지 않게 */
    try { const g = campDocLink_(nc.base, nc.doc, a.name); if (g) nc.doc.gm = g; else linkMsg = '회원관리 시트(설정 「회원관리 시트」)나 그 시트의 「공문」 탭을 찾지 못해 공문 대장에 올리지 못했어요.'; } catch (e) { linkMsg = '공문 대장에 올리지 못했어요: ' + e.message; }
    const desc = { base: '캠프 코드 · 이름 · 날짜 · 장소 · 접수 기간 · 비회원 접수', rounds: '차수 이름과 기간', fees: '참가자격 × 차수 참가비', opt: '추가 레슨 · 마스터클래스 · 회비 · 가족방', refund: '취소·환불 규정', cons: '음악회 이름 목록 (설정에서 추가 · 빼기)', hide: '참가비표에서 뺀 참가자격 (접수 화면에서 안 보임)', meals: '식사 시간 (교사 일정 모든 날짜의 식사 줄)', doc: '캠프 안내 공문 (문서 정보 · 머리말 · 항목별 글)', aud: '음악회별 음원 제출 받기 · 마감일', consent: '개인정보 동의 문구 (바꾸면 버전 날짜가 바뀜)' };
    const ex = rows_(CAMPCFG).reduce((o, r) => { o[String(r['항목'])] = String(r['값'] || ''); return o; }, {});
    const vals = CAMP_KEYS.map(k => [k[1], JSON.stringify(nc[k[0]]), desc[k[0]]]).concat([['rev', String((old.rev || 0) + 1), '바꾼 횟수 (건드리지 마세요)'],
      ['공문HTML', c.docHtml != null ? String(c.docHtml).slice(0, 48000) : (ex['공문HTML'] || ''), '회원관리 공문 대장이 읽는 공문 그림 (저장할 때 저절로)'], ['공문CSS', c.docCss != null ? String(c.docCss).slice(0, 20000) : (ex['공문CSS'] || ''), '공문 그림 모양']]);
    sh.getRange(2, 1, Math.max(sh.getLastRow(), vals.length + 1), 3).clearContent();
    sh.getRange(2, 1, vals.length, 3).setValues(vals);
    CAMP_CACHE = null; campCacheClear_();
    if (JSON.stringify(old.meals || []) !== JSON.stringify(meals) || c.mealsApply) nc.mealsDays = mealsApply_(meals);
    log_(a.name, '캠프 설정 저장', nc.base.id + ' · ' + nc.base.start + '~' + nc.base.end);
  } finally { lock.releaseLock(); }
  return { ok: true, camp: campPublic_(), mealsDays: nc.mealsDays, gm: nc.doc && nc.doc.gm, linkMsg: linkMsg };
}
/** 캠프 설정의 식사 시간 → 교사 일정(일정설정 meals) 모든 날짜에 다시 넣기
 *  예전 식사 줄(표시 k가 있거나 아침·점심·저녁 / Breakfast·Lunch·Dinner 글이 든 줄)은 바꾸고, 그 밖의 줄(간식 등)은 그대로 둠 → 바꾼 날짜 수 */
const MEAL_RX = /아침|점심|저녁|breakfast|lunch|dinner/i;
function mealGen_(meals, n) { const L = []; for (let d = 0; d < n; d++) (meals || []).forEach(m => { if (m.on === false) return; if (Array.isArray(m.days)) { if (m.days.indexOf(d) < 0) return; } else { if (d === 0 && !m.first && n > 1) return; if (d === n - 1 && !m.last && n > 1) return; } L.push({ d, s: m.s, e: m.e, t: m.t, k: m.k }); }); return L; }
function mealsApply_(meals) {
  const sh = actSheets_(), c = actCfg_(), n = (c.days || []).length; if (!n) return 0;
  const keep = (Array.isArray(c.meals) ? c.meals : []).filter(m => !m.k && !MEAL_RX.test(String(m.t || '')));
  const L = keep.concat(mealGen_(meals, n)).sort((x, y) => x.d - y.d || String(x.s).localeCompare(String(y.s)));
  const put = (k, v) => { const r = rows_(SH.ACTCFG).find(x => String(x['항목']) === k); if (r) sh.cfg.getRange(r._row, 2).setValues([[JSON.stringify(v)]]); else sh.cfg.appendRow([k, JSON.stringify(v)]); };
  put('meals', L); put('rev', (+c.rev || 0) + 1);   // 열려 있는 교사 일정 화면은 다음 저장 때 새로 불러옴
  return n;
}


/* ---------------- 비회원(학부모) 접수 · 동의 ----------------
 * 비회원 = 보호자가 자기 아이(와 가족)를 직접 접수. 학원 = 「비회원」, 접수자 = 이름(휴대전화 뒤 4자리)
 * 휴대전화 전체는 「비회원」 시트에만 (같은 이름·뒷번호를 다른 사람이 쓰지 못하게) */
const GUEST_ACAD = '비회원';
const GUEST_ADD = 100000, GUEST_OF = [['비회원 학생', '학생'], ['비회원 보호자', '회원의 첫번째 보호자'], ['비회원 동반가족', '회원의 그외 악기 안하는 동반가족'], ['비회원 15개월 미만', '동반가족 중 15개월 미만']];   /* 11-29 비회원 = 회원 + 10만 원 */
const GUEST_SH = '비회원';
const CONSENT_SH = '동의기록';
const isGuestType_ = t => /^비회원 /.test(String(t || ''));
/** 동의 확인: 쓰는 항목 중 필수는 모두 true 여야 함 → 빠졌으면 안내 문구 */
function consentErr_(c) {
  const items = (camp_().consent.items || []).filter(x => x.on);
  const miss = items.filter(x => x.req && !(c && c[x.id] === true));
  return miss.length ? '필수 동의 항목에 동의해 주세요: ' + miss.map(x => x.title).join(', ') : '';
}
/* 11-25 이 선생님(관계자)이 지금 버전 필수 항목에 모두 동의했나 (동의기록 시트) */
function consentHas_(name, p4) {
  try { const C = camp_(), need = (C.consent.items || []).filter(x => x.on && x.req).map(x => x.title + ': 동의'), q = String(p4 || '').slice(-4);
    return rows_(CONSENT_SH).some(r => String(r['이름']) === name && String(r['휴대전화 뒤 4자리']).replace(/\D/g, '').slice(-4) === q && String(r['동의 문구 버전']) === String(C.consent.ver) && /회원\(교사\)|관계자/.test(String(r['구분'])) && need.every(t => String(r['동의 항목']).indexOf(t) >= 0));
  } catch (e) { return false; } }
/* 동의 화면에 보여 줄 항목 (취소 · 환불은 규정 표를 글로) */
function consentItems_() {
  const C = camp_(), W = n => n == null ? '' : n + '%';
  const rf = ((C.refund || {}).rules || []).map(r => '- ' + String(r.until || '').slice(5).replace('-', '/') + '까지: ' + (r.label || '') + ' (환불 ' + W(r.rate) + ')').join('\n');
  return { ver: C.consent.ver, items: (C.consent.items || []).filter(x => x.on).map(x => ({ id: x.id, title: x.title, req: !!x.req, body: x.body || (x.id === 'refund' ? '취소 신청한 날에 따라 환불해요.\n' + rf + '\n그 뒤에는 환불되지 않아요. 자세한 내용은 접수 화면 도움말을 봐 주세요.' : '') })) };
}
function consentLog_(kind, name, ph, c) {
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(CONSENT_SH);
    const head = ['일시', '캠프', '구분', '이름', '휴대전화 뒤 4자리', '동의 문구 버전', '동의 항목'];
    if (!sh) { sh = ss.insertSheet(CONSENT_SH); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); }
    const C = camp_(), items = (C.consent.items || []).filter(x => x.on);
    sh.appendRow([stamp_(), C.base.id, kind, name, "'" + String(ph).slice(-4), C.consent.ver, items.map(x => x.title + ': ' + (c && c[x.id] === true ? '동의' : '안 함')).join(' / ')]);
  } catch (x) {}
}
/** 동의 전에 먼저: 이름·휴대전화로 누구인지, 이미 접수했는지 확인 (아무것도 저장하지 않음)
 *  kind = 'member' | 'guest' → { ok, name, subs:[접수번호…], fresh } */
function authCheck(kind, name, phone) {
  const ph = String(phone || '').replace(/\D/g, '');
  if (kind === 'guest') {
    const C = camp_();
    if (!C.base.guest) return { ok: false, msg: '지금은 비회원 접수를 받지 않아요. 다니는 학원 선생님께 접수를 부탁해 주세요.' };
    const nm = String(name || '').trim().replace(/\s+/g, ' ');
    if (nm.length < 2 || nm.length > 20 || /[()]/.test(nm)) return { ok: false, msg: '보호자 이름을 2~20자로 넣어 주세요.' };
    if (!/^01\d{8,9}$/.test(ph)) return { ok: false, msg: '휴대전화를 확인해 주세요.' };
    const g = guestByPhone_(ph);
    if (g && g.name !== nm) return { ok: false, taken: true, msg: '이 휴대전화로 이미 「' + maskName_(g.name) + '」 님이 신청했어요. 처음 신청할 때 넣은 보호자 이름으로 넣어 주세요.' };
    const owner = g ? g.owner : nm + '(' + ph.slice(-4) + ')';
    const subs = loadSubs_().filter(x => x.acad === GUEST_ACAD && x.owner === owner);
    return { ok: true, name: nm, subs: subs.map(x => x.no), fresh: !g };
  }
  if (pwMode_()) return { ok: false, msg: '이메일 · 비밀번호로 로그인해 주세요. 화면을 새로 고쳐 주세요.' };
  const nm = bare_(name);
  if (!nm || ph.length < 10) return { ok: false, msg: '이름과 휴대전화를 모두 넣어 주세요.' };
  const t = teachers_().find(x => bare_(x.name) === nm && x.p4 && ph.endsWith(x.p4));
  if (!t) return { ok: false, msg: '회원 명단의 이름·휴대전화와 맞지 않아요.' + (guestByPhone_(ph) ? ' 이 번호는 비회원(학부모)으로 신청한 번호예요. 처음 화면에서 「비회원」을 골라 주세요.' : '') };
  if (t.state === '대기') return { ok: false, msg: '승인 대기 중이에요. 협회가 확인하면 이메일로 알려 드려요.' };
  const subs = loadSubs_().filter(x => x.owner === t.name);
  return { ok: true, name: t.name, subs: subs.map(x => x.no), fresh: !subs.length };
}
const maskName_ = n => { n = String(n || ''); return n.length <= 1 ? n : n.length === 2 ? n[0] + '*' : n[0] + '*'.repeat(n.length - 2) + n[n.length - 1]; };
function guestByPhone_(ph) {
  const r = rows_(GUEST_SH).find(x => String(x['휴대전화']).replace(/\D/g, '') === ph);
  return r ? { owner: String(r['접수자']), name: String(r['이름']), _row: r._row } : null;
}
function guestLogin(name, phone, consent) {
  const C = camp_();
  if (!C.base.guest) return { ok: false, msg: '지금은 비회원 접수를 받지 않아요. 다니는 학원 선생님께 접수를 부탁해 주세요.' };
  const nm = String(name || '').trim().replace(/\s+/g, ' '), ph = String(phone || '').replace(/\D/g, '');
  if (nm.length < 2 || nm.length > 20 || /[()]/.test(nm)) return { ok: false, msg: '보호자 이름을 2~20자로 넣어 주세요.' };
  if (!/^01\d{8,9}$/.test(ph)) return { ok: false, msg: '휴대전화를 확인해 주세요.' };
  const ce = consentErr_(consent); if (ce) return { ok: false, needConsent: true, msg: ce, consent: consentItems_() };   /* 11-29 새 화면: 동의 화면을 띄움 (기존 화면은 msg 만 봄) */
  let owner = nm + '(' + ph.slice(-4) + ')';
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(GUEST_SH);
    const head = ['접수자', '이름', '휴대전화', '처음', '마지막'];
    if (!sh) { sh = ss.insertSheet(GUEST_SH); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('C:C').setNumberFormat('@'); }
    const g = guestByPhone_(ph);
    if (g && g.name !== nm) return { ok: false, msg: '이 휴대전화로 이미 「' + maskName_(g.name) + '」 님이 신청했어요. 처음 신청할 때 넣은 보호자 이름으로 넣어 주세요.' };
    if (g) owner = g.owner;
    else if (rows_(GUEST_SH).some(x => String(x['접수자']) === owner)) owner = nm + '(' + ph.slice(-4) + '-' + ph.slice(-8, -4) + ')';   // 이름·뒷번호가 같은 다른 사람
    const r = g ? { _row: g._row } : null;
    if (r) sh.getRange(r._row, 5).setValues([[stamp_()]]);
    else sh.appendRow([owner, nm, "'" + ph.replace(/(\d{3})(\d{3,4})(\d{4})/, '$1-$2-$3'), stamp_(), stamp_()]);
  } finally { lock.releaseLock(); }
  consentLog_('비회원(보호자)', nm, ph, consent);
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('tok_' + token, JSON.stringify({ name: owner, acads: [GUEST_ACAD], guest: true, phone: ph }), 21600);
  log_(owner, '비회원 로그인', '');
  return Object.assign({ ok: true, token, today: today_(), teacher: { id: '', name: owner, real: nm, role: '보호자', inst: '', acads: [GUEST_ACAD], home: [GUEST_ACAD], p4: ph.slice(-4), guest: true }, myAcct: myAcct_(owner), acadList: guestAcads_() }, bundle_([GUEST_ACAD], owner));
}
/** 비회원 「같이 가는 학원」 고르기 목록 (11-29): 회원 선생님 소속 학원 이름만 */
function guestAcads_() {
  const set = {}; try { teachers_().forEach(t => (t.acads || []).forEach(x => { if (x) set[x] = 1; })); } catch (e) {}
  return Object.keys(set).filter(x => x !== GUEST_ACAD && x !== STAFF_ACAD && x !== NOACAD).sort((x, y) => x.localeCompare(y, 'ko'));
}


/* ---------------- 장학금 (운영관리 › 장학금) ----------------
 * 기준 = 「설정」 탭 「장학금 기준」 (JSON [[최소 인원, 금액], …]) · 학원별 지급 = 「장학금」 시트 */
const SCHOL_SH = '장학금';
const SCHOL_HEAD = ['학원', '학생 수(저장 때)', '기준 금액', '조정 금액', '상태', '지급일', '메모', '바꾼 날'];
const SCHOL_DEF = '[[30,1200000],[20,800000],[10,400000]]';   /* 26 여름 「추가 지급사항」: 30명↑ 120만 · 20명↑ 80만 · 10명↑ 40만 */
function scholTiers_() { try { const v = JSON.parse(setting_('장학금 기준') || SCHOL_DEF); return Array.isArray(v) ? v.filter(x => +x[0] > 0).map(x => [+x[0], +x[1] || 0]).sort((a, b) => b[0] - a[0]) : []; } catch (x) { return []; } }
function scholRows_() { return rows_(SCHOL_SH).filter(r => r['학원']).map(r => ({ acad: String(r['학원']), n: +r['학생 수(저장 때)'] || 0, base: +r['기준 금액'] || 0, amt: r['조정 금액'] === '' ? '' : +r['조정 금액'], state: String(r['상태'] || '예정'), date: dstr_(r['지급일']), memo: String(r['메모'] || '') })); }
function scholData(token) { see_(adm_(token), ['schol']); return { tiers: scholTiers_(), rows: scholRows_() }; }
function scholSave(token, b) {
  const a = adm_(token); need_(a, 'schol');
  const tiers = (b.tiers || []).map(x => [Math.round(+x[0] || 0), Math.round(+x[1] || 0)]).filter(x => x[0] > 0 && x[1] >= 0).sort((p, q) => q[0] - p[0]);
  if (new Set(tiers.map(x => x[0])).size !== tiers.length) throw new Error('같은 인원 기준이 두 번 있어요.');
  const okD = /^\d{4}-\d{2}-\d{2}$/;
  const rows = (b.rows || []).filter(r => r && String(r.acad || '').trim()).map(r => {
    const st = ['예정', '지급 완료', '보류', '해당 없음'].includes(r.state) ? r.state : '예정';
    if (st === '지급 완료' && !okD.test(r.date || '')) throw new Error(r.acad + ': 지급 완료면 지급일을 넣어 주세요.');
    return [String(r.acad).trim(), Math.max(0, +r.n || 0), Math.max(0, +r.base || 0), r.amt === '' || r.amt == null ? '' : Math.max(0, Math.round(+r.amt || 0)), st, okD.test(r.date || '') ? "'" + r.date : '', String(r.memo || '').slice(0, 200), today_()];
  });
  const lock = lock_();
  try {
    ensureSettings_(); const ss = SpreadsheetApp.getActive(), st = ss.getSheetByName('설정');
    const r = rows_('설정').find(x => String(x['항목']) === '장학금 기준');
    if (r) st.getRange(r._row, 2).setValues([[JSON.stringify(tiers)]]); else st.appendRow(['장학금 기준', JSON.stringify(tiers), '학원별 학생 수(학생 + 악기하는 교사자녀) 기준 장학금 [[최소 인원, 금액], …] — 관리자 장학금 메뉴에서 바꿈']);
    let sh = ss.getSheetByName(SCHOL_SH);
    if (!sh) { sh = ss.insertSheet(SCHOL_SH); sh.getRange(1, 1, 1, SCHOL_HEAD.length).setValues([SCHOL_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); }
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, SCHOL_HEAD.length).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, SCHOL_HEAD.length).setValues(rows);
    log_(a.name, '장학금 저장', '기준 ' + tiers.length + '단계 · 학원 ' + rows.length);
  } finally { lock.releaseLock(); }
  return { ok: true, tiers: scholTiers_(), rows: scholRows_() };
}
/** 동의서 기록 (설정 › 동의서, 총관리자) — 최근 순 */
function consentData(token) {
  const a = adm_(token); needSup_(a);
  const L = rows_(CONSENT_SH).filter(r => r['일시']).map(r => ({ at: String(r['일시']), camp: String(r['캠프']), kind: String(r['구분']), name: String(r['이름']), p4: String(r['휴대전화 뒤 4자리']), ver: String(r['동의 문구 버전']), items: String(r['동의 항목']) }));
  return { rows: L.reverse().slice(0, 1000), total: L.length };
}


/* ---------------- 프로그램표 → 구글 시트 (교사 일정 › 「구글 시트로 보내기」) ----------------
 * 따로 만든 스프레드시트(설정 「프로그램표 시트」에 ID)에 날짜마다 탭 하나 + 「참가교사」 탭. 보낼 때마다 덮어씀 */
/* 권 설명 (11-18 사용자: 권수 목록과 합치기) — 한글 = 「권수 목록」 그 권 줄의 곡 부분, 영어 = 날짜 · 장소 「권 설명 영어」 */
function bookDescEff_(c) {
  const src = c.bookDesc || ACT_BOOKDESC, out = {}, IN = { Vn: '바이올린', Vc: '첼로', Fl: '플루트' };
  let P = null; try { P = progList_(); } catch (e) {} let Df = null;
  Object.keys(IN).forEach(k => {
    let L = P && P[IN[k]] && P[IN[k]].length ? P[IN[k]] : null;
    if (!L) { if (!Df) { try { Df = progDef_(); } catch (e) { Df = PROG_DEFAULT_; } } L = (Df && Df[IN[k]]) || []; }
    const S0 = src[k] || {}, o = out[k] = {};
    const keys = new Set(Object.keys(S0)); L.forEach(v => { const m = String(v).match(/^(\d+)권([AB]?)(\s|$)/); if (m && !/^\d+권[AB]?\s*이상/.test(v)) keys.add(m[1] + m[2]); else if (/^Pre/i.test(v)) keys.add('Pre'); });
    keys.forEach(t => {
      let ko = '';
      if (t === 'Pre') ko = L.some(v => /^Pre/i.test(v)) ? '프리 트윙클' : '';
      else { const m = String(t).match(/^(\d+)([AB]?)$/); if (m) { const re = new RegExp('^' + m[1] + '권' + m[2] + '(\\s|$)'), x = L.find(v => re.test(v)); ko = x ? String(x).replace(re, '').trim() : ''; if (/^(이상|전체)/.test(ko)) ko = ''; } }
      const en = (S0[t] || [])[1] || '';
      if (ko || en) o[t] = [ko, en];
    });
  });
  return out;
}
const ACT_BOOKDESC = { Vn: { 'Pre': ['프리 트윙클', 'Pre-Twinkle'], '1A': ['~ 무궁동', '~ Perpetual Motion'], '1B': ['알레그레토 ~', 'Allegretto ~'], '2A': ['~ 헨델 부레', '~ Handel Bourrée'], '2B': ['두 사람의 척탄병 ~', 'Two Grenadiers ~'], '3A': ['~ 유모레스크', '~ Humoresque'], '3B': ['베커 가보트 ~', 'Becker Gavotte ~'], '4A': ['~ 자이츠 5번 3악장', "~ Seitz No.5 3rd mov't"], '4B': ['비발디 가단조 ~', 'Vivaldi in A minor ~'] }, Vc: { 'Pre': ['프리 트윙클', 'Pre-Twinkle'] }, Fl: { 'Pre': ['프리 트윙클', 'Pre-Twinkle'] } };
const ACT_EN = { '공연': 'Concert', '레슨': 'Lesson', '업무': 'Duty', '본공연': '', '리허설': 'Rehearsal', '무대 세팅': 'Stage Setting', '그룹레슨': 'Group Lesson', '교사연수': 'Teacher Training', '마스터클래스': 'Master Class', '식당': 'Dining' };
const WD_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MON_EN = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.'];
const ord_ = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
/** 대상 토큰 → 글: 1 · 1A · 4B+ · 7+ (이어진 권 전체 3개 이상은 1~3) */
function tgTok_(L) {
  const BK = ['Pre', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
  const P = (L || []).map(t => { const m = String(t).match(/^(Pre|\d+)([AB]*)([+-]?)$/); return m ? { bk: m[1], pt: m[2], up: m[3] === '+', dn: m[3] === '-' } : null; }).filter(Boolean).sort((a, b) => BK.indexOf(a.bk) - BK.indexOf(b.bk));
  const lab = o => (o.bk === 'Pre' ? 'Pre-Twinkle' : o.bk) + (o.pt || '') + (o.up ? ' 이상' : o.dn ? ' 이하' : '');   /* 12-18 사용자: 인쇄 · 스케줄에 Pre → Pre-Twinkle */
  if (BK.every(b => P.some(o => o.bk === b && !o.pt && !o.up && !o.dn))) return { txt: '전체', one: null };
  const out = []; let run = [];
  const flush = () => { if (run.length > 2) out.push(run[0].bk + '~' + run[run.length - 1].bk); else run.forEach(o => out.push(lab(o))); run = []; };
  P.forEach(o => { const plain = !o.pt && !o.up && !o.dn && o.bk !== 'Pre'; if (plain && run.length && +o.bk === +run[run.length - 1].bk + 1) run.push(o); else { flush(); if (plain) run.push(o); else out.push(lab(o)); } });
  flush(); return { txt: out.join(', '), one: P.length === 1 ? P[0] : null };
}
/** 미리보기 · 시트에서 숨길 것 (일정설정 pvHide): f = 칸 안 항목(en 영어 · tg 대상 · sub 세부 · desc 설명 · note 안내 글 · meal 식사 줄) · r = 「구분:역할」 · t = 탭(t 참가교사 · o 오케 명단 · c 음악회) */
const pvHide_ = c => { const h = c.pvHide || {}; return { f: new Set(h.f || []), r: new Set(h.r || []), t: new Set(h.t || []) }; };
/** 11-22 칸 내용 조각: [키, 종류, 글] — 키는 칸마다 끄기(po) · 순서(pord)에 씀. t 제목 · tg 대상 · sub 세부 · d0.. 설명 · r:역할 · memo 메모 줄 · en 영어 */
function cellSeg_(e, c, nameOf) {
  const OFF = new Set(e.po || []), H = pvHide_(c), en = H.f.has('en') ? {} : Object.assign({}, ACT_EN, c.en || {}), BD = bookDescEff_(c);
  const tg = H.f.has('tg') ? {} : (e.tg || {}), insts = ['Vn', 'Vc', 'Fl'].filter(k => tg[k] && ((tg[k].b || []).length || (tg[k].x || []).length || (tg[k].s || []).length || tg[k].m));
  const stage = e.stage && e.stage !== '본공연' ? e.stage : '', ttl = e.title + (stage ? ' ' + stage : ''), Q = [], EN = [];
  const showT = !(insts.length && e.cat === '레슨' && (!e.title || e.title === '그룹레슨'));
  if (showT) { Q.push(['t', 'title', ttl]); if (en[e.title]) EN.push(en[e.title] + (stage && en[stage] ? ' ' + en[stage] : '')); }
  insts.forEach(k => { const x = tg[k], r = tgTok_(x.b), d = r.one ? ((BD[k] || {})[r.one.bk + r.one.pt] || null) : null;
    Q.push(['tg', 'tg', [k + (r.txt ? ' ' + r.txt : ''), ...(x.x || [])].join(' ')]); if (d && d[0]) Q.push(['tg', 'tgd', d[0]]); if (d && d[1]) EN.push(d[1]);
    if ((x.s || []).length || x.m) Q.push(['tg', 'tgd', [...(x.s || []), x.m || ''].filter(Boolean).join(', ')]); });
  if (tg.ag && (tg.ag.lo || tg.ag.hi)) { const a = tg.ag; Q.push(['tg', insts.length ? 'tgd' : 'tg', a.lo && a.hi ? a.lo + '~' + a.hi + '세' : a.lo ? a.lo + '세 이상' : a.hi + '세 이하']); }
  if (e.sub && !H.f.has('sub')) Q.push(['sub', 'sub', e.sub]);
  if (!H.f.has('desc')) { const D = e.desc || []; if (D.includes('[별지]')) Q.push(['d' + D.indexOf('[별지]'), 'd', '(별지 참조)']); else D.forEach((x, i) => Q.push(['d' + i, 'd', x])); }
  (e.xl || []).forEach((x, i) => Q.push(['x' + i, 'd', x]));   /* 12-06 연주 순서 · 마스터클래스 순서에서 붙인 줄 (별지여도 나옴) */
  const ppl = e.ppl.filter(p => !H.r.has(e.cat + ':' + p.r)), order = ((c.roleSets || {})[e.cat] || []).slice(); ppl.forEach(p => { if (!order.includes(p.r)) order.push(p.r); });
  const PM = e.pm || {}; let first = true;
  order.concat(Object.keys(PM)).filter((r, i, A) => A.indexOf(r) === i && !H.r.has(e.cat + ':' + r)).forEach(r => { const n = ppl.filter(p => p.r === r).map(p => nameOf(p.n));
    if (String(PM[r] || '').startsWith('+')) n.push(String(PM[r]).slice(1).trim());   /* 12-27 사용자: 인쇄 메모 「이름 뒤에」(+글) — 이름은 그대로 두고 끝에 글을 붙임 */
    else if (PM[r]) { Q.push(['r:' + r, 'a', PM[r], r, n]); if (n.length) first = false; return; }
    if (n.length) { Q.push(['r:' + r, first ? 'r' : 'a', n.join(', '), r, n]); first = false; } });
  if (e.memo) Q.push(['memo', 'a', e.memo]);
  { /* 12-17 사용자: 인쇄 칸 차례 = 제목(없으면 대상 · 곡) → 영어 줄 → 지휘 · 사회 · 통역 · 진행 → 나머지 (칸에서 순서를 따로 정했으면 그 순서) */
    const LEAD = ['지휘', '사회', '통역', '진행'], lead = LEAD.map(r => Q.findIndex(q => q[0] === 'r:' + r)).filter(i => i >= 0).map(i => Q[i]);
    lead.forEach(q => Q.splice(Q.indexOf(q), 1));
    let h = Q.length && Q[0][1] === 'title' ? 1 : 0; if (!h) while (h < Q.length && Q[h][0] === 'tg') h++;
    Q.splice(h, 0, ...(EN.length ? [['en', 'en', EN.join(' / ')]] : []), ...lead); }
  const P = e.pord || [], pos = k => { const i = P.indexOf(k); return i < 0 ? 1e3 : i; };
  return Q.map((q, i) => [q, i]).filter(([q]) => !OFF.has(q[0])).sort((a, b) => (pos(a[0][0]) - pos(b[0][0])) || (a[1] - b[1])).map(([q]) => q);
}
/** 12-31 사용자: 역할 설정 「짧게」가 「중복허용」이면 인쇄에는 역할 글 없이 이름만 (안에서 보는 메모) */
const roleHid_ = v => /^중복\s*허용$/.test(String(v || '').trim());
function progCell_(e, c, nameOf) {
  const short = c.roleShort || {}, L = [];
  cellSeg_(e, c, nameOf).forEach(q => { if (q[0].startsWith('r:') && q[2] === (q[4] || []).join(', ')) { if (q[1] === 'r' && e.cat === '레슨') q[4].forEach(n => L.push(n)); else L.push((roleHid_(short[q[3]]) ? '' : (short[q[3]] || q[3]) + ': ') + q[2]); } else L.push(q[2]); });
  return L.join('\n');
}
/** 책자 시간표 칸 하나 (11-22): x = [종류, 글] 차례 (칸 글자 모양 · 순서 · 끄기 반영). 예전 칸(h · b · l · a · m · en)도 같이 */
/** 12-17 역할 이름 줄임 (교사 일정 화면 RLB 와 같음): 1바이올린 → Vn 1 · 바이올린 → Vn · 첼로 → Vc · 비올라 → Va · 플루트 → Fl */
const rlb_ = t => String(t == null ? '' : t).replace(/([12])\s*바이올린/g, 'Vn $1').replace(/바이올린/g, 'Vn').replace(/첼로/g, 'Vc').replace(/비올라/g, 'Va').replace(/플루트|플룻/g, 'Fl').replace(/피아노/g, 'Pf').replace(/콘트라베이스|더블\s*베이스/g, 'D.B');
function progCellS_(e, c, nameOf, t0, e0) {
  const o = { id: e.id, k: e.cat || '', t: (e.s !== t0 || e.e !== e0) ? e.s + '~' + e.e : '', h: [], b: [], l: '', a: [], m: [], en: '', x: [] };
  if (o.t) o.x.push(['tm', o.t]);
  const Q = cellSeg_(e, c, nameOf), hasTg = Q.some(q => q[1] === 'tg');
  Q.forEach(q => { const [k, ty, v] = q;
    if (ty === 'tg' || (ty === 'title' && !hasTg)) o.h.push(v); else if (ty === 'title') o.b.unshift(v); else if (ty === 'sub' || ty === 'd' || ty === 'tgd') o.b.push(v); else if (ty === 'r') o.l = v; else if (ty === 'en') o.en = v; else o.m.push(v);
    const st = (e.psty || {})[k], nm = k.startsWith('r:') && v === (q[4] || []).join(', '), rs = (c.roleShort || {})[q[3]], rl = nm && !roleHid_(rs) ? (rs || rlb_(q[3])) + ' ' : '';
    /* 12-17 사용자: 인쇄에도 역할 이름 — 「Vn 2 김민희 / 최효영」 (첫 역할도 「악장 이혜경」, 수업 칸의 첫 역할은 이름만) */
    const vv = ty === 'a' && nm ? rl + (q[4] || []).join(' / ') : ty === 'r' && nm && (e.cat !== '레슨' || ['지휘', '사회', '통역', '진행'].includes(q[3])) ? rl + v : v;
    o.x.push(st ? [ty, vv, st] : [ty, vv]); });
  return o;
}
/** 12-28 역할 차례 — 전체 스케쥴 화면(admin.html roleSeq)과 같은 규칙: 끌어 정한 순서(pord 의 r:역할)가 있으면 그대로, 없으면 지휘 · 사회 · 통역 · 진행 먼저 + 「○ 수석」은 「○」 바로 위 */
function roleSeq_(e, more) {
  const headUp = (R, only) => { R.filter(x => /\s*수석$/.test(x) && (!only || only.includes(x))).forEach(h => { const b = h.replace(/\s*수석$/, ''); if (!R.includes(b)) return; R.splice(R.indexOf(h), 1); R.splice(R.indexOf(b), 0, h); }); return R; };
  const R = [...new Set(e.ppl.map(p => p.r).concat(more || []))], P = (e.pord || []).filter(k => /^r:/.test(k)).map(k => k.slice(2));
  if (P.length) { const a = R.filter(x => P.includes(x)).sort((x, y) => P.indexOf(x) - P.indexOf(y)), b = R.filter(x => !P.includes(x)); return headUp(a.concat(b), b); }
  const LD = ['지휘', '사회', '통역', '진행'], o = x => { const j = LD.indexOf(x); return j < 0 ? 99 : j; };
  return headUp(R.map((x, j) => [x, j]).sort((x, y) => (o(x[0]) - o(y[0])) || (x[1] - y[1])).map(x => x[0]));
}
/** 오케스트라 파트 역할 (지휘 · 악장 · Vln 1 …) — 이 역할이 들어간 공연은 「오케 명단」에 나옴 */
const ORCH_PARTS = ['지휘', '악장', 'Vln 1', 'Vln 2', 'Vla', 'Vc', 'D.B', '악보계'];
const isPart_ = r => /^(악장|vln?\s*\d|vn\s*\d|vla|va|vc|d\.?\s*b|cb|fl\s*\d?)$/i.test(String(r || '').trim());
/** 프로그램표 만들기 (미리보기 · 구글 시트 공통) → 날짜별 칸 값 V · 칸 색 F · 식사 줄 · 참가교사 · 오케 명단 */
function progBuild_(opt) {
  const c = actCfg_(), C = camp_(); const evs = actEvents_().map(e => Object.assign(e, { cat: ACT_CATS.includes(e.type) ? e.type : ({ 오케스트라: '공연', 오후음악회: '공연', 음악회: '공연', 리허설: '공연', 대기: '업무' })[e.type] || '레슨' }));
  const ppl = actPeople_(c.people); const nm = {}; ppl.forEach(p => nm[p.id] = p.n); const nameOf = id => nm[id] || String(id).replace(/^[CP]:/, '');
  const days = c.days || [], out = [];
  /* 12-06 사용자: 음악회 리허설 순서를 교사 일정의 그 공연 리허설 칸에 붙임 — 같은 날 · 같은 종류(또는 본공연에 이어 둔) 단계 「리허설」 일정.
   * 공연마다 rsch(전체 스케줄 칸에 리허설 순서) · 기본은 앙상블 · 개회만. 개회는 연주 순서 계산 대신 교사 일정의 오프닝 리허설 일정(시각 · 대상/곡) */
  try { conList_(c, evs).filter(x => !x.orph && !x.norh).forEach(x => { const m = evs.find(e => e.id === x.ev); if (!m) return; const k = conKind_(m.title);
    if (!(x.rsch === 0 || x.rsch === 1 ? x.rsch : (k === 'ens' || k === 'open'))) return;
    const R = evs.filter(e => e.stage === '리허설' && e.d === x.d && (e.title === m.title || e.main === m.id)).sort((a, b) => a.s.localeCompare(b.s))[0]; if (!R) return;
    let L = [];
    if (k === 'open') { const isO = e => /오프닝|opening|개회|환영|웰컴|welcome/i.test(e.title) || e.main === m.id; L = evs.filter(e => e !== R && e.d === x.d && e.stage === '리허설' && isO(e)).sort((a, b) => a.s.localeCompare(b.s)).map(e => { const o = progCellS_(e, c, nameOf, e.s, e.e), h = o.h.filter(v => !/오프닝|opening|리허설/i.test(v)).join(' '), b = o.b.filter(v => !/오프닝|opening|리허설/i.test(v))[0] || ''; return e.s + ' ' + (h || b || e.sub || ''); }).filter(v => v.trim().length > 5); }
    if (!L.length) L = (x.rl || []).map(r => r[0] + '~' + r[1]);
    if (L.length) R.xl = (R.xl || []).concat(L); }); } catch (x) { }
  /* 12-06 사용자: 마스터클래스 순서의 곡 시각(「13:30 Sarasate」)을 교사 일정 마스터클래스 칸에 — 같은 날 · 시간이 겹치고 장소나 교수가 같은 일정 */
  try { const O = (c.mcOrder || {}).s || [], mmx = t => { const q = String(t || '').match(/^(\d{1,2}):(\d{2})/); return q ? +q[1] * 60 + +q[2] : 0; }, hmx = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
    O.filter(x => x && x.prof && /^\d{1,2}:\d{2}$/.test(String(x.s || ''))).forEach(x => { const d = +x.d || 0, a = mmx(x.s); let cur = a; const L = [];
      (x.rows || []).forEach(r => { if (r.t === 'n') return; const mn = +r.min || (r.t === 'b' ? 15 : +x.min || 30); if (r.t !== 'b' && r.song) L.push(hmx(cur) + ' ' + String(r.song).trim().split(/\s+/)[0]); cur += mn; });
      if (!L.length) return; const pn = String(x.prof).replace(/\s+/g, '');
      const E = evs.find(e => e.d === d && /마스터|master/i.test(e.title + ' ' + e.sub) && mmx(e.s) < cur && mmx(e.e) > a && ((x.room && e.room === x.room) || e.ppl.some(p => String(nameOf(p.n)).replace(/\s+/g, '') === pn) || String(e.sub + e.desc.join(' ')).replace(/\s+/g, '').includes(pn)));
      if (E) E.xl = (E.xl || []).concat(L); }); } catch (x) { }
  const start = String(C.base.start || ''), dt0 = /^\d{4}-\d{2}-\d{2}$/.test(start) ? new Date(start + 'T00:00:00+09:00') : null;
  const tabName = s => String(s).replace(/[\/\\?*:\[\]]/g, '.').slice(0, 90);
  const dayDate = d => dt0 ? new Date(dt0.getTime() + d * 864e5) : null;
  const mm = t => { const m = String(t).match(/^(\d+):(\d+)/); return m ? +m[1] * 60 + +m[2] : 0; };
  days.forEach((dl, d) => {
    const rooms = (c.rooms || {})[d] || [], E = evs.filter(e => e.d === d), M = pvHide_(c).f.has('meal') ? [] : (c.meals || []).filter(m => m.d === d);
    /* 12-17 사용자: 프로그램표 「시간 줄」로 넣은 빈 시간도 책자 · 시트에 빈 줄로 (그 시간에 걸쳐 있는 일정 · 식사가 있으면 뺌) */
    const nt_ = v => String(v || '').replace(/^'+/, '').trim();
    const XR = (((c.rows || {})[d]) || ((c.rows || {})[String(d)]) || []).map(nt_).filter(t => /^\d{1,2}:\d{2}$/.test(t)).map(t => t.padStart(5, '0'))
      .filter(t => !E.some(e => e.s === t || (mm(e.s) < mm(t) && mm(t) < mm(e.e))) && !M.some(m => m.s === t || (mm(m.s) < mm(t) && mm(t) < mm(m.e))));
    const starts = [...new Set([...E.map(e => e.s), ...M.map(m => m.s), ...XR])].sort((x, y) => mm(x) - mm(y));
    const W = Math.max(2, rooms.length + 1), V = [], F = [], SV = [];   // SV: 책자용 칸 구조 (11-05)
    const HH = pvHide_(c), dt = dayDate(d), note = HH.f.has('note') ? '' : (c.dayNotes || [])[d] || '';
    V.push([note].concat(Array(W - 1).fill(''))); F.push(Array(W).fill(null));
    V.push([dt ? `${dt.getMonth() + 1}월 ${dt.getDate()}일 스케쥴     ${MON_EN[dt.getMonth()]} ${ord_(dt.getDate())} ${WD_EN[dt.getDay()]} Schedule` : dl + ' 스케쥴'].concat(Array(W - 1).fill(''))); F.push(Array(W).fill(null));
    V.push([''].concat(rooms.map(r => r[0]), Array(W - 1 - rooms.length).fill(''))); F.push(Array(W).fill('#e8eef0'));
    V.push([''].concat(rooms.map(r => r[1] || ''), Array(W - 1 - rooms.length).fill(''))); F.push(Array(W).fill('#e8eef0'));
    const meals = [];
    starts.forEach(t => {
      M.filter(m => m.s === t).forEach(m => { meals.push(V.length); V.push([m.s + '-' + m.e, m.t].concat(Array(W - 2).fill(''))); F.push(Array(W).fill(m.k || MEAL_RX.test(String(m.t || '')) ? '#f1f1f1' : '#ffffff')); SV[V.length - 1] = null; });
      const here = E.filter(e => e.s === t);
      if (!here.length) { if (!XR.includes(t)) return; const nx = starts.find(x => mm(x) > mm(t)), en = Math.min(mm(t) + 50, nx ? mm(nx) : 1e9), hm = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
        V.push([t + '-' + hm(en)].concat(Array(W - 1).fill(''))); F.push(Array(W).fill(null)); SV[V.length - 1] = null; return; }
      const endMain = here.map(e => e.e).sort()[0];
      const row = [t + '-' + endMain], col = [null];
      rooms.forEach(r => { const xs = here.filter(e => e.room === r[0]); row.push(xs.map(e => (e.e !== endMain ? e.s + '-' + e.e + '\n' : '') + progCell_(e, c, nameOf)).join('\n\n')); col.push(xs.length ? ({ 공연: '#fdf3e1', 레슨: '#e9f4f5', 업무: '#f3f3f3' })[xs[0].cat] : null); });
      while (row.length < W) { row.push(''); col.push(null); }
      SV[V.length] = [null].concat(rooms.map(r => here.filter(e => e.room === r[0]).map(e => progCellS_(e, c, nameOf, t, endMain))));
      V.push(row); F.push(col);
    });
    out.push({ name: tabName(dl + ' 프로그램'), label: dl, V, F, meals, W, S: SV });
  });
  // 참가교사 (학원 · 악기 · 교사)
  const TT = ['교사', '연수생', '소속없는 중급연수생'], T = {};
  loadSubs_().forEach(sb => sb.ppl.forEach(p => { if (p.status === '취소' || !TT.includes(p.type)) return; const k = sb.acad + '|' + (p.inst || ''); (T[k] = T[k] || []).push(p.name); }));
  const teachers = [['학원', '악기', '교사']].concat(Object.keys(T).sort((x, y) => x.localeCompare(y, 'ko')).map(k => { const [ac, ins] = k.split('|'); return [ac, ({ 바이올린: 'Vn', 첼로: 'Vc', 플루트: 'Fl', 비올라: 'Va' })[ins] || ins, T[k].join(', ')]; }));
  // 오케 명단: 파트 역할(악장 · Vln 1 …)이 들어간 공연을 종류(이름)별로 → 본공연 시각 · 리허설 시각 · 역할마다 이름
  const G = {}; evs.filter(e => e.cat === '공연' || /^orch/i.test(e.title || '')).forEach(e => { (G[e.title] = G[e.title] || []).push(e); });
  const when = e => (days[e.d] || (e.d + 1) + '일') + ' ' + e.s + '-' + e.e;
  // 12-28 사용자: 오케명단(화면 · 구글 시트)도 한 공연 종류에 오케스트라가 둘 이상이면(설명 칸 이름) 오케스트라마다 표를 나눔 — 단원은 책자처럼 리허설 칸 그대로. 이름이 하나뿐이면 예전처럼 공연 종류로
  const orchNm = e => (e.desc || []).map(x => String(x || '').replace(/\s+/g, ' ').trim()).find(x => /오케스트라|orchestra/i.test(x) && x.length <= 40) || '';
  const GO = {}, GN = {}; Object.keys(G).filter(k => G[k].some(e => e.ppl.some(p => isPart_(p.r)))).forEach(k => {
    const names = /^orch/i.test(k) ? [] : [...new Set(G[k].map(orchNm).filter(Boolean))];
    if (names.length < 2) { GO[k] = G[k]; return; }
    names.forEach(n => { GO[n] = (GO[n] || []).concat(G[k].filter(e => orchNm(e) === n)); GN[n] = 1; });
  });
  const orch = [];
  Object.keys(GO).sort((x, y) => { const f = k => Math.min(...GO[k].map(e => e.d * 1440 + mm(e.s))); return f(x) - f(y); }).forEach(k => {
    const L = GO[k].slice().sort((x, y) => x.d * 1440 + mm(x.s) - (y.d * 1440 + mm(y.s)));
    const main = L.filter(e => !e.stage || e.stage === '본공연'), reh = L.filter(e => e.stage === '리허설');
    orch.push({ k: 'h', v: [k + (main.length ? ' (' + main.map(when).join(', ') + ')' : '')] });
    if (reh.length) orch.push({ k: 'r', v: ['리허설'].concat([...new Set(reh.map(when))]) });
    const rp = /^orch/i.test(k) ? [] : reh.filter(e => e.ppl.length && (GN[k] || e.ppl.some(p => isPart_(p.r)))), byMain = rp.length ? rp : main.concat(L.filter(e => !main.includes(e)));   // 12-28 사용자: 「리허설이 맞아」 — 단원은 리허설 칸 기준, 리허설 단원이 없을 때만 본공연
    /* 12-28 사용자: 파트 · 이름 순서는 전체 스케쥴 칸에 보이는 그대로 — 역할 차례를 정해 둔 칸 → 리허설 칸 → 나머지 순으로 기준 칸을 잡음 */
    const base = byMain.find(e => (e.pord || []).some(x => /^r:/.test(x)) && e.ppl.length) || reh.find(e => byMain.includes(e) && e.ppl.length) || byMain[0];
    byMain.sort((x, y) => (y === base) - (x === base));
    const order = roleSeq_(base, byMain.flatMap(e => e.ppl.map(p => p.r)));
    order.forEach(r => { const N = []; byMain.forEach(e => e.ppl.forEach(p => { if (p.r === r) { const n = nameOf(p.n); if (!N.includes(n)) N.push(n); } })); if (N.length) orch.push({ k: 'p', v: [r].concat(N) }); });
    orch.push({ k: 'b', v: [''] });
  });
  // 책자 「오케스트라 리허설 대기 및 진행 시간」(11-05): Orch 종류마다 대상(권) · 대기(단계 「대기」) · 리허설 · 담당 교사(대기 일정 사람, 없으면 리허설의 파트 · 지휘가 아닌 역할)
  const orchReh = Object.keys(G).filter(k => /^orch/i.test(k)).sort((x, y) => x.localeCompare(y)).map(k => {
    const L = G[k].slice().sort((x, y) => x.d * 1440 + mm(x.s) - (y.d * 1440 + mm(y.s))), reh = L.filter(e => e.stage === '리허설'), wait = L.filter(e => e.stage === '대기');
    const anyT = reh.concat(wait, L).find(e => e.tg && Object.keys(e.tg).length), tgt = anyT ? progCellS_(anyT, c, nameOf, anyT.s, anyT.e).h.filter(h => h !== k && !/^Orch/i.test(h)).join(' · ') : '';
    const who = (wait.length ? wait : reh).flatMap(e => e.ppl.filter(p => wait.length || (!isPart_(p.r) && !/지휘/.test(p.r))).map(p => nameOf(p.n)));
    return { k, tgt, wait: wait.map(e => ({ d: e.d, s: e.s })), reh: reh.map(e => ({ d: e.d, s: e.s, e: e.e, room: e.room })), who: [...new Set(who)] };
  }).filter(x => x.reh.length || x.wait.length);
  // 책자 오케스트라 명단 · 보조교사(11-05): 공연 종류마다 세부(어느 음악회) · 본공연 · 리허설(장소) · 역할별 이름 (역할 순서 = 오케 파트 순서 → 설정 → 나머지)
  // 12-27 사용자: 한 공연 종류에 오케스트라가 둘 이상이면(설명 칸 「초청 교수 오케스트라」 · 「국민대 동문 오케스트라」) 섞지 말고 지휘가 있는 오케스트라만, 단원은 리허설 칸 그대로 — 이름이 하나뿐이면 지금처럼 공연 종류로
  const GB = {}, GS = {}; Object.keys(G).forEach(k => {
    const names = /^orch/i.test(k) ? [] : [...new Set(G[k].map(orchNm).filter(Boolean))];
    const lead = names.length > 1 ? names.filter(n => G[k].some(e => orchNm(e) === n && e.ppl.some(p => p.r === '지휘'))) : [];
    if (!lead.length) { GB[k] = G[k]; return; }
    lead.forEach(n => { GB[n] = (GB[n] || []).concat(G[k].filter(e => orchNm(e) === n)); GS[n] = 1; });
  });
  const orchBook = Object.keys(GB).filter(k => /^orch/i.test(k) || GB[k].some(e => e.ppl.some(p => isPart_(p.r)))).map(k => {
    const L = GB[k].slice().sort((x, y) => x.d * 1440 + mm(x.s) - (y.d * 1440 + mm(y.s))), main = L.filter(e => !e.stage || e.stage === '본공연'), reh = L.filter(e => e.stage === '리허설');
    const order = ORCH_PARTS.slice(); ((c.roleSets || {})['레슨'] || []).concat((c.roleSets || {})['공연'] || []).forEach(r => { if (!order.includes(r)) order.push(r); }); L.forEach(e => e.ppl.forEach(p => { if (!order.includes(p.r)) order.push(p.r); }));
    const rp = /^orch/i.test(k) ? [] : reh.filter(e => e.ppl.some(p => isPart_(p.r))), by = rp.length ? rp : main.concat(L.filter(e => !main.includes(e))), roles = order.map(r => { const N = []; by.forEach(e => e.ppl.forEach(p => { if (p.r === r) { const n = nameOf(p.n); if (!N.includes(n)) N.push(n); } })); const pm = String(by.map(e => (e.pm || {})[r]).find(v => String(v || '').trim() && !String(v).startsWith('+')) || '').trim().slice(0, 60); return pm ? [r, N, pm] : [r, N]; }).filter(x => x[1].length);   /* 12-20 사용자: 교사 일정 「인쇄 메모」(역할별)가 있으면 책자 오케스트라 보조교사 쪽에도 이름 대신 그 글 */
    const anyT = L.find(e => e.tg && Object.keys(e.tg).length);
    /* 12-30 사용자: 오케명단에서 다른 줄 옆 칸으로 옮긴 항목(칸설정 pord 의 「@항목>줄>칸」)을 책자 명단에도 같은 자리로 */
    const at = {}; by.concat(L).forEach(e => (e.pord || []).forEach(x => { const m = String(x).match(/^@([^>]+)>([^>]+)>(\d+)$/); if (m && !at[m[1]]) at[m[1]] = [m[2], +m[3]]; }));
    return { k, at, sub: ((main[0] || L[0]) || {}).sub || '', tgt: anyT ? progCellS_(anyT, c, nameOf, anyT.s, anyT.e).h.filter(h => h !== k && !/^Orch/i.test(h)).join(' · ') : '', main: main.map(e => ({ d: e.d, s: e.s, e: e.e, room: e.room })), reh: reh.map(e => ({ d: e.d, s: e.s, e: e.e, room: e.room })), roles };
  });
  // 책자 「오프닝 리허설 대기시간」(11-05): 이름에 「오프닝 · Opening」이 든 일정 — 그룹 = 같은 본공연(가져온 일정ID) 또는 일정 하나. 대기 · 리허설 단계 시각, 대상 권, 곡(세부 · 설명), 리더(첫 역할)
  const OG = {}; evs.filter(e => /오프닝|opening|개회|환영|웰컴|welcome/i.test(e.title)).forEach(e => { const k = e.main || e.id; (OG[k] = OG[k] || []).push(e); });   /* 12-19 사용자: 「환영 음악회」(개회 · 웰컴)도 오프닝으로 */
  const openReh = Object.keys(OG).map(k => { const L = OG[k], reh = L.filter(e => e.stage === '리허설'), wait = L.filter(e => e.stage === '대기'), base = reh[0] || L.find(e => !e.stage || e.stage === '본공연') || L[0];
    const o = progCellS_(base, c, nameOf, base.s, base.e), bk = o.h.filter(h => !/오프닝|opening|개회|환영|웰컴|welcome/i.test(h)).join(' · '), song = o.b.filter(b => !/오프닝|opening|개회|환영|웰컴|welcome/i.test(b)).join(' · ');
    return { d: base.d, wait: wait.map(e => e.s).sort()[0] || '', reh: reh.map(e => e.s).sort()[0] || (base.stage === '리허설' ? base.s : ''), bk, song, lead: o.l };
  }).filter(x => x.reh || x.wait).sort((x, y) => x.d - y.d || (x.reh || x.wait).localeCompare(y.reh || y.wait));
  // 12-03 사용자: 책자 「폐회 음악회 리허설 대기시간」 — 교사 일정과 이어짐: 단계 「대기 · 리허설」 일정 중 이름에 「폐회 · Farewell」이 있거나 폐회 본공연에 이어 둔 것. 그룹(종류 · 이름)마다 한 줄
  const isFare = t => /폐회|farewell/i.test(String(t || '')), byId = {}; evs.forEach(e => { byId[e.id] = e; });
  const FG = {}; evs.filter(e => (e.stage === '리허설' || e.stage === '대기') && (isFare(e.title) || (e.main && byId[e.main] && isFare(byId[e.main].title)))).forEach(e => {
    const nm = String(e.title || '').replace(/\s*(폐회\s*(음악회)?|farewell\s*(concert)?)\s*/ig, ' ').replace(/\s*(리허설|대기|rehearsal|waiting)\s*/ig, ' ').trim(), k = (e.type || e.cat || '') + '|' + nm; (FG[k] = FG[k] || []).push(e); });
  const fareReh = Object.keys(FG).map(k => { const L = FG[k], reh = L.filter(e => e.stage === '리허설'), wait = L.filter(e => e.stage === '대기'), base = reh[0] || wait[0];
    const o = progCellS_(base, c, nameOf, base.s, base.e), grp = k.split('|')[1] || k.split('|')[0] || base.title;
    return { d: base.d, grp, wait: wait.map(e => e.s).sort()[0] || '', reh: reh.map(e => e.s).sort()[0] || '', end: reh.map(e => e.e).sort().slice(-1)[0] || '', room: (reh[0] || base).room || '', bk: o.h.filter(h => !isFare(h) && h !== grp).join(' · '), lead: o.l, who: [...new Set((wait.length ? wait : reh).flatMap(e => e.ppl.map(p => nameOf(p.n))).filter(Boolean))] };   /* 12-06 권별 담당 교사 = 대기(없으면 리허설) 일정의 모든 사람 */
  }).sort((x, y) => x.d - y.d || (x.wait || x.reh).localeCompare(y.wait || y.reh));
  const HT = opt && opt.all ? new Set() : pvHide_(c).t;   // 책자(11-05)는 탭 숨기기와 상관없이 모두 받음
  return { title: C.base.name, days: out, teachers: HT.has('t') ? null : teachers, orch: HT.has('o') ? null : orch, orchReh, openReh, fareReh, orchBook, concerts: HT.has('c') ? [] : progConcerts_(c, C, evs, nameOf, dayDate), hide: c.pvHide || { f: [], r: [], t: [] }, roleSets: Object.assign({}, ACT_ROLESETS, c.roleSets || {}), used: [...new Set(evs.flatMap(e => e.ppl.map(p => e.cat + ':' + p.r)))] };
}
/** 음악회 프로그램 (오후음악회 · 이브닝 …): 「오후음악회」 탭의 연주 순서 그대로 · 같은 곡이 이어지면 한 번호로 묶고 학원별로 이름을 모음
 *  곡 이름: 목록 곡 「V01-14 미뉴에트 2번 (바흐)」 → 「바흐 미뉴에트 2번」, 직접 입력은 작곡가 + 곡명 · 영어 곡명은 설정 songEn(관리자가 미리보기에서 입력) */
const INST_PF = { 바이올린: 'Vn ', 첼로: 'Vc ', 플루트: 'Fl ', 비올라: 'Va ', 피아노: 'Pf ' };   /* 11-28 사용자: Vn · Vc 표기 (뒤 한 칸 띄고 이름) */
/** 곡 이름을 [작곡가, 곡명]으로 (여름 모양 「작곡가 - 곡명」, 11-05) — 목록 곡 「V01-14 미뉴에트 2번 (바흐)」 → ['바흐', '미뉴에트 2번'] */
function songKoParts_(i) {
  if (i.other) return [String(i.oc || '').trim(), String(i.ot || '').trim()];
  const bt = ((songMeta_()[String(i.song || '').trim()]) || {}).bt;   /* 11-23 책자 제목이 있으면 그걸로 */
  const m = String(i.song || '').replace(/^[A-Z]\d+-\d+\s*/, '').match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  return m ? [m[2] || '스즈키', bt || m[1]] : ['', bt || String(i.song || '').replace(/^[A-Z]\d+-\d+\s*/, '')];
}
function songKo_(i) {
  if (i.other) return [i.oc, i.ot].map(x => String(x || '').trim()).filter(Boolean).join(' ');
  const bt = ((songMeta_()[String(i.song || '').trim()]) || {}).bt;
  const m = String(i.song || '').replace(/^[A-Z]\d+-\d+\s*/, '').match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  return m ? (m[2] && m[2] !== '스즈키' ? m[2] + ' ' : '스즈키 ') + (bt || m[1]) : bt || String(i.song || '').replace(/^[A-Z]\d+-\d+\s*/, '');
}
/* 11-28 오후음악회 무대: 순서에서 같은 묶음(conmeta[공연].g[참가자] 가 같은 값)이 이어지면 한 무대 · 프로그램북 번호 · 리허설 · 연주 시각은 무대 단위 */
function conStages_(ids, meta) { const g = (meta && meta.g) || {}, S = []; (ids || []).forEach(pid => { const k = String(g[pid] || ''), l = S[S.length - 1]; if (k && l && l.g === k) l.ids.push(pid); else S.push({ g: k, key: k || pid, ids: [pid] }); }); return S; }
/* 무대 시간(분): 손으로 넣은 값 → 곡목록 「시간(분)」 → 신청 때 넣은 소요시간 */
/* 12-21 곡 이름에서 파트 읽기 (「…제1Vln」 · 「1 바이올린」 · 1st) — 화면 coPart 와 같은 셈 */
function conPart_(s) { s = String(s || ''); if (/제\s*1\s*(Vln|Vn|바이올린)|(^|[^\d])1\s*바이올린|\b1st\b|1바/i.test(s)) return '1st'; if (/제\s*2\s*(Vln|Vn|바이올린)|(^|[^\d])2\s*바이올린|\b2nd\b|2바/i.test(s)) return '2nd'; return ''; }
/* 12-29 사용자: 함께 연주는 같은 곡이라 합계가 아니라 한 곡 시간 (학생마다 다르면 가장 긴 것) · 손으로 고친 시간은 meta.t */
function conStageMin_(st, meta, all) { const m = ((meta && meta.t) || {})[st.key]; if (m !== undefined && m !== '' && m !== null) return +m || 0; return Math.max(0, ...(all || []).map(conOneMin_)); }
function conOneMin_(one) { if (!one) return 0; const i = one.i || {};
  if (!i.other) { const x = songMeta_()[String(i.song || '').trim()]; if (x && +x.mn > 0) return +x.mn; } const d = parseFloat(String(i.dur || '').replace(/[^\d.]/g, '')); return d > 0 ? d : 0; }
/* 12-19 책자 연주자 나이: 캠프 첫날 기준 만 나이 (생일을 모르면 출생연도로: 캠프 해 − 출생연도 − 1) — 관리자 화면 manAge 와 같은 셈 */
function bookManAge_(by, start) { by = String(by || '').trim(); if (!/^\d{4}/.test(by)) return ''; const st = String(start || ''), ok = /^\d{4}-\d{2}-\d{2}/.test(st), cy = ok ? +st.slice(0, 4) : 2027, cd = ok ? st.slice(5, 10) : '01-11', y = +by.slice(0, 4), md = by.length >= 10 ? by.slice(5, 10) : ''; const a = cy - y - (md && md <= cd ? 0 : 1); return a >= 1 && a < 100 ? String(a) : ''; }
/* 12-24 사용자: 순서를 정한 뒤 접수관리에서 곡을 바꿔도 인쇄물(행사 책자 · 프로그램북)에 저절로 들어가지 않게 — 오후음악회 순서에 넣을 때(또는 「바뀐 곡 모아 보기」 「인쇄에 반영」 때)의 곡 = conmeta[공연].sb[참가자] 로 찍음. 함께 연주 묶음이 곡이 달라 갈라지는 것도 막힘 */
const SGK_RX_ = /^\s*[A-Za-z]{1,2}\d{1,2}-\d{1,3}[A-Za-z]?\s*[.·:]?\s*/;
const sgK_ = i => String((i.other ? [i.oc, i.ot].filter(Boolean).join(' · ') : i.song) || '').replace(SGK_RX_, '');   /* 화면 songK 와 같은 셈 */
function sbInfo_(b) { b = String(b || ''); let SM = {}; try { SM = songMeta_(); } catch (e) {} const k = Object.keys(SM).find(z => z.replace(SGK_RX_, '') === b); if (k) return { other: 0, song: k, oc: '', ot: '' }; const q = b.split(' · '); return q.length === 2 ? { other: 1, song: '', oc: q[0], ot: q[1] } : { other: 0, song: b, oc: '', ot: '' }; }
function conFrz_(M, pid, i) { const b = ((M || {}).sb || {})[pid]; if (b == null || sgK_(i || {}) === b) return i || {}; return Object.assign({}, i, sbInfo_(b)); }
function progConcerts_(c, C, evs, nameOf, dayDate) {
  const concerts = conList_(c, evs).filter(x => !x.orph);
  const order = c.conorder || {}, EN = c.songEn || {}, info = {};
  loadSubs_().forEach(sb => sb.ppl.forEach(p => { const k = p.id.slice(sb.no.length + 1); info[p.id] = { p, sb, i: (sb.form && sb.form.info && sb.form.info[k]) || {} }; }));
  const WD = ['Sun.', 'Mon.', 'Tue.', 'Wed.', 'Thu.', 'Fri.', 'Sat.'];
  const ampm = t => { const m = String(t || '').match(/^(\d+):(\d+)/); if (!m) return ''; const h = +m[1]; return ((h + 11) % 12 + 1) + ':' + m[2] + (h < 12 ? ' AM' : ' PM'); };
  return concerts.map(x => {
    const ev = evs.find(e => e.id === x.ev || 'c' + e.id === x.id), dt = dayDate(x.d);
    const hall = x.hall || (ev && ev.room) || x.room || '';   /* 12-20 사용자: 책자 「장소」 = 본 공연 장소(교사 일정의 홀) · 모든 음악회 같게 (전에는 리허설 장소라 비어 있었음) */
    const room = ((c.rooms || {})[x.d] || []).find(r => r[0] === hall);
    const mc = ev ? [...new Set(ev.ppl.filter(p => /사회|진행/.test(p.r)).map(p => nameOf(p.n)))] : [];
    const live = (order[x.id] || []).filter(pid => /^m:/.test(pid) || (info[pid] && info[pid].p.status !== '취소'));   /* 12-06 m:… = 직접 넣은 줄 (conmeta[공연].x) */
    const MX = (((c.conmeta || {})[x.id]) || {}).x || {};
    /* 11-28 사용자: 프로그램북 번호 = 「함께 연주」로 묶은 무대 하나 (따로 연주하면 같은 곡이어도 번호가 따로) */
    const items = conStages_(live, (c.conmeta || {})[x.id]).map(st => { if (/^m:/.test(st.ids[0])) { const m = MX[st.ids[0]] || {}; return { man: 1, h: m.h ? 1 : 0, ko: String(m.ko || ''), en: String(m.en || ''), pp: String(m.pp || ''), tm: [m.nt ? '' : String(m.tm || ''), m.sac && m.ac ? String(m.ac) : ''].filter(Boolean).join(' · '),   /* 12-06 앙상블 팀 이름 · 함께하는 학원 넣기 고름 */ or: m.or ? 1 : 0, cond: m.or ? String(m.pp || m.cond || '') : '', mv: Array.isArray(m.mv) ? m.mv.map(String) : [], kp: ['', ''], P: [], ids: (Array.isArray(m.pi) ? m.pi : []).filter(k => /^S:/.test(k)).map(k => String(k).slice(2)) }; }
      /* 12-15 사용자: 함께 연주라도 학생마다 곡이 다르면 곡마다 한글 · 원어 줄 + 그 학생 이름 줄 (번호는 첫 줄만, 나머지는 cont) */
      const one = pid => { const s = info[pid], so = ((((c.conmeta || {})[x.id]) || {}).s || {})[pid] || {}, fi = conFrz_((c.conmeta || {})[x.id], pid, s.i), ko0 = songKo_(fi) || '(곡 미정)', ko = so.ko || ko0;   /* 12-24 fi = 인쇄용 곡(순서에 넣을 때 곡 · 「인쇄에 반영」 전까지 그대로) */
        return { ko, en: so.en || EN[ko] || EN[ko0] || (!fi.other && (songMeta_()[String(fi.song || '').trim()] || {}).en) || '', kp: so.ko ? ['', so.ko] : songKoParts_(fi) }; };
      const Pof = pid => { const q = info[pid]; return { n: q.p.name, a: q.sb.acad, ins: q.p.inst || q.i.inst || '', g: String(q.p.age || bookManAge_(q.i.by, C.base.start)) }; };   /* 12-19 사용자: 이브닝 책자 이름 옆 (나이) — 화면 미리보기(manAge)와 같은 캠프 첫날 기준 만 나이 */
      const G = []; st.ids.forEach(pid => { const o = one(pid), k = o.ko + '|' + o.en, g = G.find(z => z.k === k); if (g) g.ids.push(pid); else G.push({ k, o, ids: [pid] }); });
      (((((c.conmeta || {})[x.id]) || {}).a || {})[st.key] || []).forEach(o => { if (!info[o.k] || info[o.k].p.status === '취소' || st.ids.includes(o.k)) return; const g = (o.p && G.find(z => conPart_(z.o.ko + ' ' + (z.o.kp || []).join(' ') + ' ' + String(info[z.ids[0]].i.song || '')) === o.p)) || G[G.length - 1]; (g.ex = g.ex || []).push(o.k); });   /* 12-21 추가 연주자: 파트 곡 줄(제1Vln · 제2Vln)에, 없으면 마지막 줄에 */
      return G.map((g, j) => Object.assign({}, g.o, { cont: j ? 1 : 0, P: g.ids.concat(g.ex || []).map(Pof), ids: g.ids.concat(g.ex || []) })); }).reduce((a, v) => a.concat(v), []);
    const rows = [{ k: 'f', v: ['', C.base.name] }, { k: 't', v: ['', x.name] }];
    rows.push({ k: 'm', v: ['', '일시: ' + (dt ? `${dt.getFullYear()}년 ${dt.getMonth() + 1}월 ${dt.getDate()}일(${WD[dt.getDay()]}) ` : (c.days || [])[x.d] + ' ') + ampm(x.cs)] });
    rows.push({ k: 'm', v: ['', '장소: ' + hall + (room && room[1] ? ' (' + room[1] + ')' : '')] });
    if (mc.length) rows.push({ k: 'm', v: ['', '사회 및 진행: ' + mc.join(', ') + ' 선생님'] });
    rows.push({ k: 'b', v: [''] });
    const linesOf = it => { if (it.man) return String(it.pp || it.tm || '').split('\n').map(l => l.trim()).filter(Boolean);   /* 12-26 연주그룹마다 한 줄 */ const G = []; it.P.forEach(p => { let g = G[G.length - 1]; if (!g || g.a !== p.a || g.ins !== p.ins) G.push(g = { a: p.a, ins: p.ins, N: [] }); g.N.push(p.n); });
      return G.map((g, k) => (k === 0 || g.ins !== G[k - 1].ins ? (INST_PF[g.ins] || '') : '') + g.N.join(',') + (g.a ? '(' + String(g.a).replace(/^해외 · /, '') + ')' : '')); };   /* 12-19 사용자: 책자에는 「해외 · 」 빼고 단체 이름만 */
    let no = 0; items.forEach(it => { it.no = it.h || it.or || it.cont ? '' : ++no; });   /* 12-06 오케스트라 줄은 번호 없음 */
    items.forEach((it, n) => {
      if (it.h) { rows.push({ k: 'j', v: ['', it.ko, ''] }); rows.push({ k: 'b', v: [''] }); return; }
      const lines = linesOf(it);
      const left = [it.ko, it.en];
      for (let k = 0; k < Math.max(2, lines.length); k++) rows.push({ k: k === 0 && !it.cont ? 'i' : 'j', v: [k === 0 && it.no ? it.no + '.' : '', left[k] || '', lines[k] || ''] });
      if (!(items[n + 1] && items[n + 1].cont)) rows.push({ k: 'b', v: [''] });   /* 12-15 같은 무대 다음 곡은 빈 줄 없이 */
    });
    if (!items.length) rows.push({ k: 'j', v: ['', '(연주 순서가 아직 없어요 · 오후음악회 탭에서 순서를 정하면 나와요)', ''] });
    /* 프로그램북(B5) 화면용 (11-04): 같은 내용을 줄 대신 묶음으로 */
    const book = { id: x.id, camp: C.base.name, name: x.name, when: rows.filter(r => r.k === 'm').map(r => r.v[1]), items: items.map(it => ({ no: it.no, cont: it.cont || 0, h: it.h || 0, or: it.or || 0, cond: it.cond || '', mv: it.mv || [], tm: it.tm || '', ko: it.ko, en: it.en, kc: it.kp[0], kt: it.kp[1], lines: linesOf(it), P: it.P.map(q => [q.n, q.a, INST_PF[q.ins] || '', q.g]) })),   // 12-06 겨울 이브닝 「Vn. 이름(나이)」 · 앙상블 팀(학원)
      meta: { date: dt ? Utilities.formatDate(dt, TZ, 'yyyy-MM-dd') : '', t: x.cs || '', room: hall, loc: room && room[1] || '', en: room && room[3] || '', mc } };   // 여름 모양(11-05): 한글 · 영어 일시 · 장소 줄
    return { id: x.id, name: x.name, rows, songs: items.map(it => it.ko), book, d: x.d, pids: items.map(it => it.ids || []) };   /* 12-23 pids = 줄마다 참가자 ID (오후음악회 순서 공개용) */
  });
}
/** 오후음악회 › 프로그램북 (B5 인쇄, 11-04): 「연주 순서」 그대로 · 같은 곡은 한 번호 · 영어 곡명은 songEn */
function conBook(token) {
  const a = adm_(token); if (!a.sup && !['보기', '편집'].includes(a.perms.con)) throw new Error('오후음악회 권한이 있어야 볼 수 있어요.');
  const c = actCfg_(), C = camp_(), evs = actEvents_();
  const nm = {}; actPeople_(c.people).forEach(p => nm[p.id] = p.n); const nameOf = id => nm[id] || String(id).replace(/^[CP]:/, '');
  const start = String(C.base.start || ''), dt0 = /^\d{4}-\d{2}-\d{2}$/.test(start) ? new Date(start + 'T00:00:00+09:00') : null, dayDate = d => dt0 ? new Date(dt0.getTime() + d * 864e5) : null;
  return { books: progConcerts_(c, C, evs, nameOf, dayDate).map(x => x.book) };
}
/** 영어 곡명 저장 (미리보기 › 음악회 탭) — { 한글 곡명: 영어 } 합쳐서 저장, 빈 값은 지움 */
function songEnSave(token, map) {
  const a = adm_(token); need_(a, ['act', 'con']);
  const lock = lock_();
  try {
    const sh = actSheets_(), c = actCfg_(), o = Object.assign({}, c.songEn || {});
    Object.keys(map || {}).slice(0, 300).forEach(k => { const v = String(map[k] || '').trim().slice(0, 120), kk = String(k).slice(0, 120); if (v) o[kk] = v; else delete o[kk]; });
    const v = JSON.stringify(o); if (v.length > 45000) throw new Error('영어 곡명이 너무 많아요.');
    const r = rows_(SH.ACTCFG).find(x => String(x['항목']) === 'songEn'); if (r) sh.cfg.getRange(r._row, 2).setValues([[v]]); else sh.cfg.appendRow(['songEn', v]);
    log_(a.name, '영어 곡명 저장', Object.keys(map || {}).length + '곡');
  } finally { lock.releaseLock(); }
  return { ok: true };
}
/* ================= 행사 책자 (11-05) =================
 * 공문이 캠프의 시작이면 책자는 준비의 마지막. A5 책자 한 권을 쪽 목록으로 만듦.
 * 자동 쪽(표지 · 날짜별 시간표 · 음악회 프로그램 · 오케 명단 · 참가 교사)은 그때그때 데이터에서 만들고(화면이 그림),
 * 「고쳐 쓰기」로 손질한 쪽은 그 HTML 을 그대로 고정 저장 + 고칠 때의 원본 지문(src) → 원본이 바뀌면 화면이 알려 줌.
 * 시트 「책자」: 키(cover · sched:0 · con:c12 · orch · tch · text:abc · _set · _rev) · 순서 · 사용 · 제목 · 내용(고친 HTML / _set 은 설정 JSON) · 원본 · 수정일 · 수정자 */
const BOOK_SH = '책자', BOOK_HEAD = ['키', '순서', '사용', '제목', '내용', '원본', '수정일', '수정자'];
function bookSh_() {
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(BOOK_SH);
  if (!sh) { sh = ss.insertSheet(BOOK_SH); sh.getRange(1, 1, 1, BOOK_HEAD.length).setValues([BOOK_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('A:H').setNumberFormat('@'); sh.setColumnWidth(5, 420); }
  return sh;
}
function bookPerm_(a, edit) { if (a.sup) return; const p = a.perms.book; if (edit ? p !== '편집' : !['보기', '편집'].includes(p)) throw new Error(edit ? '행사 책자 「편집」 권한이 있어야 해요.' : '행사 책자 권한이 있어야 볼 수 있어요.'); }
function bookRows_() { bookSh_(); return rows_(BOOK_SH).filter(r => String(r['키'] || '')).map(r => ({ _row: r._row, k: String(r['키']), ord: +r['순서'] || 0, on: String(r['사용'] || '예') !== '아니오', t: String(r['제목'] || ''), h: String(r['내용'] || ''), src: String(r['원본'] || ''), at: r['수정일'] instanceof Date ? Utilities.formatDate(r['수정일'], TZ, 'yyyy-MM-dd HH:mm:ss') : String(r['수정일'] || ''), by: String(r['수정자'] || '') })); }
function bookPages_() { const R = bookRows_(), rev = R.find(r => r.k === '_rev'), set = R.find(r => r.k === '_set');
  let S = {}; try { S = set ? JSON.parse(set.h || '{}') : {}; } catch (x) { S = {}; }
  return { rev: rev ? +rev.h || 0 : 0, set: S, pages: R.filter(r => r.k[0] !== '_').map(r => ({ k: r.k, ord: r.ord, on: r.on, t: r.t, h: r.h, src: r.src, at: r.at, by: r.by })) }; }
/** 책자 화면: 자동 쪽 재료 + 저장된 쪽 목록 */
function bookData(token) {
  const a = adm_(token); bookPerm_(a, false);
  const C = camp_(), P = progBuild_({ all: true });
  const st = String(C.base.start || ''), ok = /^\d{4}-\d{2}-\d{2}$/.test(st);
  const ymd = d => { if (!ok) return ''; const [y, m, dd] = st.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + d)).toISOString().slice(0, 10); };
  let exec = ''; try { exec = ScriptApp.getService().getUrl(); } catch (x) {}
  return Object.assign({ ok: true, edit: a.sup || a.perms.book === '편집', exec,
    camp: { id: C.base.id, name: C.base.name, start: C.base.start, end: C.base.end, place: C.base.place }, cellSty: actCfg_().cellSty || {},
    days: P.days.map((D, i) => ({ i, label: D.label, date: ymd(i), V: D.V, W: D.W, meals: D.meals, S: D.S })),
    ensT: (() => { try { const all = loadSubs_(); return teams_(all).map(t => { const sb = all.find(s => s.no === t.no), e = (sb && sb.form && sb.form.ens) || {}; return { n: t.name, rep: t.rep, a: t.acads, s: [[e.k1, e.c1, e.o1], [e.k2, e.c2, e.o2]].filter(x => x[0] || x[1]).map(x => x.map(y => String(y || ''))) }; }); } catch (x) { return []; } })(),
    concerts: (P.concerts || []).map(x => x.book), teachers: P.teachers || [], orch: P.orch || [], tchBook: bookTch_(), orchReh: P.orchReh || [], openReh: P.openReh || [], fareReh: P.fareReh || [], orchBook: P.orchBook || [], mc: (() => { try { const c = actCfg_(), A = mcApps_(), PR = profs_(); return { s: ((c.mcOrder || {}).s || []), pf: PR.filter(p => p.mc).map(p => ({ n: p.name, i: p.inst, en: p.en })), napp: Object.keys(A).reduce((o, k) => (o[k] = A[k].length, o), {}) }; } catch (x) { return { s: [], pf: [], napp: {} }; } })(), fac: profs_().map(p => ({ n: p.name, i: p.inst, b: p.book, g: p.bgrp, en: p.en, ti: p.title, bio: p.bio, o: p.bord })) }, bookPages_());
}
/* ---------------- 마스터클래스 순서 (11-05) ----------------
 * 교수별 세션(날짜 · 시작 · 장소 · 1인 시간) + 줄(신청자 · 곡 / 휴식 / 안내). 신청자 = 접수에서 그 교수 마스터클래스를 고른 사람(취소 빼고).
 * 교사 일정 설정 시트(ACTCFG)의 「mcOrder」 칸에 JSON. 시각은 화면 · 책자가 시작 + 1인 시간으로 셈. */
function mcApps_() {
  const A = {}; loadSubs_().forEach(sb => (sb.ppl || []).forEach(p => { if (p.status === '취소') return; const k = String(p.id).slice(String(sb.no).length + 1), i = ((sb.form || {}).info || {})[k] || {};
    (i.mc || []).forEach(n => { (A[n] = A[n] || []).push({ pid: p.id, n: p.name, a: sb.acad, ins: p.inst || i.inst || '', by: i.by || '' }); }); }));
  return A;
}
/** 12-01 사용자: 마스터클래스 세션을 교사 일정 프로그램표에도 보이게 (읽기만) — 시작 + 줄마다 분(휴식 15 · 기본 1인 분), 줄 없으면 1인 분 */
function mcSlots_(c) { const O = (c || actCfg_()).mcOrder || { s: [] }, mm = t => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : 0; }, hm = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  return (O.s || []).filter(x => x && x.prof && /^\d{1,2}:\d{2}$/.test(String(x.s || ''))).map(x => { const a = mm(x.s); let t = 0; (x.rows || []).forEach(r => { if (r.t !== 'n') t += +r.min || (r.t === 'b' ? 15 : +x.min || 30); });
    return { d: +x.d || 0, s: hm(a), e: hm(a + (t || +x.min || 30)), room: String(x.room || ''), prof: String(x.prof), n: (x.rows || []).filter(r => r.t === 'p').length, pids: (x.rows || []).filter(r => r.t === 'p').map(r => String(r.pid || r.id || r.p || r.k || '')) }; }); }
function mcData(token) {
  const a = adm_(token); if (!a.sup && !['mcs', 'book'].some(k => ['보기', '편집'].includes(a.perms[k]))) throw new Error('마스터클래스 권한이 있어야 볼 수 있어요.');
  const c = actCfg_(), C = camp_();
  return { ok: true, edit: a.sup || a.perms.mcs === '편집', profs: profs_().filter(p => p.mc).map(p => ({ n: p.name, i: p.inst, min: p.min || 0, room: p.room || '', en: p.en || '', on: p.on })),
    apps: mcApps_(), order: c.mcOrder || { s: [] }, off: offByName_(c), days: c.days || [], rooms: c.rooms || {}, start: C.base.start || '',
    orph: (() => { const A = mcApps_(), on = {}; profs_().filter(p => p.mc && p.on).forEach(p => on[p.name] = 1); return Object.keys(A).filter(n => !on[n]).map(n => ({ n, ppl: A[n] })); })() };   /* 교수진에 없는(또는 꺼진) 교수 이름으로 된 신청 (11-28) */
}
/** 12-28 사용자: 마스터클래스 「홀」 칸에서 바로 장소 추가 — 홀 설정(rooms) 고른 날에 더함. 이미 있는 날은 그대로. rev 를 올려 열려 있는 교사 일정 화면이 옛 장소로 덮지 않게 */
function mcRoomAdd(token, op) {
  const a = adm_(token); need_(a, 'mcs');
  const t = v => String(v == null ? '' : v).trim().slice(0, 60), n = t(op && op.n), l = t(op && op.l);
  if (!n) throw new Error('장소 이름을 넣어 주세요.');
  const lock = lock_();
  try {
    const c = actCfg_(), nd = (c.days || []).length, R = c.rooms || {};
    const days = [...new Set((Array.isArray(op.days) ? op.days : []).map(Number))].filter(d => Number.isInteger(d) && d >= 0 && d < nd);
    if (!days.length) throw new Error('쓰는 날을 골라 주세요.');
    let old = null; Object.keys(R).forEach(d => (R[d] || []).forEach(r => { if (!old && r && r[0] === n) old = r; }));
    const row = old ? old.slice() : [n, l], add = days.filter(d => !(R[d] || []).some(r => r && r[0] === n));
    if (add.length) {
      add.forEach(d => { R[d] = (R[d] || []).concat([row.slice()]); });
      const s = JSON.stringify(R); if (s.length > 45000) throw new Error('장소가 너무 많아요.');
      const sh = actSheets_(), cur = rows_(SH.ACTCFG), put = (k, v) => { const r = cur.find(x => String(x['항목']) === k); if (r) sh.cfg.getRange(r._row, 2).setValues([[v]]); else sh.cfg.appendRow([k, v]); };
      put('rooms', s); put('rev', JSON.stringify((+c.rev || 0) + 1));
      sh.log.appendRow([stamp_(), a.name, '장소 추가 (마스터클래스) ' + n + ' · ' + add.map(d => c.days[d]).join(', ')]);
    }
    return { ok: true, rooms: R };
  } finally { try { lock.releaseLock(); } catch (x) {} }
}
function mcSave(token, order) {
  const a = adm_(token); need_(a, 'mcs');
  const t = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
  const S2 = (order && Array.isArray(order.s) ? order.s : []).slice(0, 60).map(x => ({ id: t(x.id, 20) || ('m' + Date.now().toString(36)), prof: t(x.prof, 40), d: Math.max(0, Math.min(30, +x.d || 0)), s: /^\d{2}:\d{2}$/.test(String(x.s)) ? String(x.s) : '13:00', room: t(x.room, 60), min: Math.max(5, Math.min(180, +x.min || 30)), title: t(x.title, 80),
    rows: (Array.isArray(x.rows) ? x.rows : []).slice(0, 40).map(r => ({ t: ['p', 'b', 'n'].includes(r.t) ? r.t : 'p', pid: t(r.pid, 40), n: t(r.n, 40), song: t(r.song, 160), min: r.min ? Math.max(0, Math.min(180, +r.min || 0)) : 0, text: t(r.text, 160) })) }));
  const RW = {}; Object.keys((order && order.rows) || {}).slice(0, 31).forEach(k => { const L = (Array.isArray(order.rows[k]) ? order.rows[k] : []).map(String).filter(x => /^\d{2}:\d{2}$/.test(x)); if (L.length) RW[Math.max(0, Math.min(30, +k || 0))] = [...new Set(L)].slice(0, 60).sort(); });   /* 12-02 사용자: 시간 줄 추가 (날짜별) */
  const v = JSON.stringify({ s: S2, rows: RW }); if (v.length > 45000) throw new Error('마스터클래스 순서가 너무 길어요.');
  const lock = lock_();
  try { const sh = actSheets_(); const r = rows_(SH.ACTCFG).find(x => String(x['항목']) === 'mcOrder'); if (r) sh.cfg.getRange(r._row, 2).setValues([[v]]); else sh.cfg.appendRow(['mcOrder', v]); log_(a.name, '마스터클래스 순서 저장', S2.length + '세션'); }
  finally { lock.releaseLock(); }
  return mcData(token);
}
/** 책자 「참가 교실 · 교사 명단」 재료 (11-05): 교사는 학원 · 악기별, 연수생(연수생 · 소속없는 중급연수생)은 따로 악기별 → 「연수교사 Vn」 줄 */
function bookTch_() {
  const T = {}, R = {}, AB = { 바이올린: 'Vn', 첼로: 'Vc', 플루트: 'Fl', 비올라: 'Va', 피아노: 'Pf' };
  loadSubs_().forEach(sb => (sb.ppl || []).forEach(p => { if (p.status === '취소') return; const ins = AB[p.inst] || p.inst || '';
    if (p.type === '교사' || p.type === '해외 교사') { const k = sb.acad + '|' + ins; (T[k] = T[k] || []).push(p.name); }
    else if (p.type === '연수생' || p.type === '소속없는 중급연수생') (R[ins] = R[ins] || []).push(p.name); }));
  /* 12-19 사용자: 책자 교사 명단 — 학원마다 원장이 맨 앞, 그다음 가나다순 (한글 먼저, 영문은 ABC) · 연수교사도 가나다순 */
  const dir = {}; try { teachers_().forEach(t => { if (/원장/.test(t.role)) t.acads.forEach(x => dir[t.name + '|' + x] = 1); }); } catch (e) {}
  const kk = n => /^[가-힣]/.test(n) ? 0 : 1, byName = (x, y) => kk(x) - kk(y) || x.localeCompare(y, kk(x) ? 'en' : 'ko');
  const ord = (L, a) => L.slice().sort((x, y) => (a && dir[y + '|' + a] ? 1 : 0) - (a && dir[x + '|' + a] ? 1 : 0) || byName(x, y));
  return { t: Object.keys(T).map(k => { const [a, i] = k.split('|'); return [a, i, ord(T[k], a).join(', ')]; }), r: Object.keys(R).map(i => [i, ord(R[i], '').join(', ')]) };
}
/** 책자 저장: rows = 바뀐 쪽만 [{k, ord, on, t, h, src}], del = 지울 키(글 쪽 · 원본 없는 쪽), set = 설정(있을 때만) · rev 가 다르면 막음 */
function bookSave(token, rev, rows, del, set) {
  const a = adm_(token); bookPerm_(a, true);
  const okKey = k => /^(cover|orch|oreh|open|opmc|tch|fac|mcp|oasst|fare|sched:\d{1,2}|con:[\w-]{1,40}|text:[\w-]{1,40})$/.test(k);
  const L = (Array.isArray(rows) ? rows : []).slice(0, 200).map(r => {
    const k = String(r && r.k || ''); if (!okKey(k)) throw new Error('쪽 이름이 맞지 않아요: ' + k);
    const h = r.h == null ? null : String(r.h); if (h && h.length > 48000) throw new Error((r.t || k) + ': 내용이 너무 길어요. 두 쪽으로 나눠 주세요.');
    return { k, ord: Math.round(+r.ord || 0), on: r.on !== false, t: String(r.t || '').slice(0, 80), h, src: r.h == null ? null : String(r.src || '').slice(0, 24) };   // h 가 없으면 순서 · 사용만 (고친 내용은 그대로)
  });
  const D = (Array.isArray(del) ? del : []).map(String).filter(okKey).slice(0, 100);
  let setJ = null; if (set && typeof set === 'object') { setJ = JSON.stringify(set); if (setJ.length > 9000) throw new Error('설정이 너무 길어요.'); }
  const lock = lock_();
  try {
    const sh = bookSh_(), R = bookRows_(), cur = R.find(r => r.k === '_rev'), now = +(cur && cur.h) || 0;
    if ((+rev || 0) !== now) throw new Error('다른 분이 먼저 책자를 고쳤어요. 「새로 만들기」로 다시 불러온 뒤 해 주세요.');
    const by = {}; R.forEach(r => by[r.k] = r);
    const put = (k, vals) => { const r = by[k]; if (r) sh.getRange(r._row, 1, 1, BOOK_HEAD.length).setValues([vals]); else { sh.appendRow(vals); by[k] = { _row: sh.getLastRow(), k }; } };
    const t = stamp_();
    L.forEach(r => { const o = by[r.k] || {}; put(r.k, [r.k, String(r.ord), r.on ? '예' : '아니오', r.t, r.h == null ? (o.h || '') : r.h, r.src == null ? (o.src || '') : r.src, r.h == null && o.at ? o.at : t, r.h == null && o.by ? o.by : a.name]); });
    if (setJ != null) put('_set', ['_set', '', '', '설정', setJ, '', t, a.name]);
    put('_rev', ['_rev', '', '', '', String(now + 1), '', t, a.name]);
    D.map(k => by[k] && by[k]._row).filter(Boolean).sort((x, y) => y - x).forEach(n => sh.deleteRow(n));
    if (L.some(r => r.h != null) || D.length) log_(a.name, '행사 책자 저장', L.filter(r => r.h != null).map(r => (r.t || r.k) + (r.h ? '' : ' (원본으로)')).join(', ') + (D.length ? ' · 지움 ' + D.join(', ') : ''));
  } finally { lock.releaseLock(); }
  return bookPages_();
}
/** 책자 그림 (11-05): 드라이브 폴더 「캠프 책자 이미지 {캠프코드}」에 저장 · 시트에는 파일 ID만 (<img data-fid>) */
function bookImgFolder_() { const n = '캠프 책자 이미지 ' + camp_().base.id, it = DriveApp.getFoldersByName(n); return it.hasNext() ? it.next() : DriveApp.createFolder(n); }
/* 12-03 그림은 파일 저장 다리로 · 받을 수 있는 그림 = 여기서 올린 것(속성 bookImgIds) + 책자 원고에 들어 있는 것 */
function bookImgOk_() { const P = PropertiesService.getScriptProperties(); let L = []; try { L = JSON.parse(P.getProperty('bookImgIds') || '[]'); } catch (e) { L = []; } return L; }
function driveGets_(ids) {
  const out = {}; if (!ids.length) return out;
  try { const j = driveRelay_('gets', { ids }); Object.keys(j.files || {}).forEach(id => { const f = j.files[id]; if (f && f.b64) out[id] = 'data:' + f.mime + ';base64,' + f.b64; }); return out; }
  catch (e) { if (!/모르는 요청/.test(String(e.message))) throw e; }
  ids.slice(0, 8).forEach(id => { try { const f = driveRelay_('get', { id }); out[id] = 'data:' + f.mime + ';base64,' + f.b64; } catch (e) {} });   /* 다리 옛 판(gets 없음) */
  return out;
}
function bookImgPut(token, dataUrl, name) {
  const a = adm_(token); bookPerm_(a, true);
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+\/=]+)$/);
  if (!m) throw new Error('그림 파일만 올릴 수 있어요.');
  if (m[2].length > 9000000) throw new Error('그림이 너무 커요(6MB까지).');
  const nm = today_().slice(5).replace('-', '') + '-' + fnv_(m[2]) + '-' + String(name || '그림').replace(/[^\w가-힣.\- ]/g, '').slice(0, 40);
  const f = drivePut_('책자 그림', nm, m[1], m[2], false);
  const P = PropertiesService.getScriptProperties(), L = bookImgOk_(); L.push(f.id); P.setProperty('bookImgIds', JSON.stringify(L.slice(-800)));
  log_(a.name, '책자 그림 올림', nm);
  return { ok: true, id: f.id };   /* 12-03 다리 답은 JSON(id) — f.getId() 때문에 올린 뒤 오류가 났음 */
}
/* 12-03 사용자: 책자 쪽 「템플릿으로 저장」 · 「＋ 쪽 추가 › 템플릿에서」 — 캠프와 상관없는 공용 목록(시트 「책자템플릿」) · 모양과 글을 그대로 */
const BTPL_SH = '책자템플릿', BTPL_HEAD = ['ID', '이름', '종류', '내용', '저장일', '저장자'];
function btplSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(BTPL_SH); if (!sh) { sh = ss.insertSheet(BTPL_SH); sh.appendRow(BTPL_HEAD); sh.setFrozenRows(1); sh.getRange('A:F').setNumberFormat('@'); } else ensureHead_(BTPL_SH, BTPL_HEAD); return sh; }
function btplList_() { btplSheet_(); return rows_(BTPL_SH).filter(r => String(r['ID'] || '')).map(r => ({ id: String(r['ID']), n: String(r['이름'] || ''), kind: String(r['종류'] || 'base'), h: String(r['내용'] || ''), at: r['저장일'] instanceof Date ? Utilities.formatDate(r['저장일'], TZ, 'yyyy-MM-dd') : String(r['저장일'] || '').slice(0, 10), by: String(r['저장자'] || '') })); }
function bookTplList(token) { const a = adm_(token); bookPerm_(a, false); return { ok: true, list: btplList_() }; }
function bookTplSave(token, t) {
  const a = adm_(token); bookPerm_(a, true); t = t || {};
  const n = String(t.n || '').trim().slice(0, 80), h = String(t.h || ''), kind = ['con', 'sch', 'base'].includes(t.kind) ? t.kind : 'base';
  if (!n) throw new Error('템플릿 이름을 넣어 주세요.'); if (!h.trim()) throw new Error('내용이 없는 쪽이에요.'); if (h.length > 48000) throw new Error('쪽이 너무 길어요.');
  const lock = lock_();
  try { const sh = btplSheet_(), L = btplList_(), same = rows_(BTPL_SH).find(r => String(r['이름'] || '').trim() === n);
    if (same) sh.getRange(same._row, 3, 1, 4).setValues([[kind, h, stamp_(), a.name]]);
    else { if (L.length >= 60) throw new Error('템플릿은 60개까지예요. 안 쓰는 것을 지워 주세요.'); sh.appendRow(['T' + Date.now().toString(36), n, kind, h, stamp_(), a.name]); }
    log_(a.name, '책자 템플릿 저장', n + (same ? ' (덮어씀)' : ''));
  } finally { lock.releaseLock(); }
  return { ok: true, list: btplList_() };
}
function bookTplDel(token, id) {
  const a = adm_(token); bookPerm_(a, true); const lock = lock_();
  try { const r = rows_(BTPL_SH).find(x => String(x['ID']) === String(id)); if (r) { btplSheet_().deleteRow(r._row); log_(a.name, '책자 템플릿 지움', String(r['이름'] || '')); } } finally { lock.releaseLock(); }
  return { ok: true, list: btplList_() };
}
/** 책자 그림 받기: 이 캠프 책자 폴더 안 파일만 (다른 드라이브 파일은 막음) */
function bookImgs(token, ids) {
  const a = adm_(token); bookPerm_(a, false);
  const L = bookImgOk_(), txt = JSON.stringify(bookPages_().pages);
  const ok = (Array.isArray(ids) ? ids : []).map(String).filter(x => /^[\w-]{10,80}$/.test(x) && (L.indexOf(x) >= 0 || txt.indexOf(x) >= 0)).slice(0, 30);
  return driveGets_(ok);
}
/** 책자 검사 재료 (11-05): 접수 참가자 · 교사 · 교수진의 이름 · 학원 · 악기 · 출생연도 — 화면에서 책자 글과 대조만 (저장 안 함) */
function bookCheckData(token) {
  const a = adm_(token); bookPerm_(a, false);
  const P = []; loadSubs_().forEach(sb => (sb.ppl || []).forEach(p => { if (p.status === '취소') return; const k = String(p.id || '').slice(String(sb.no || '').length + 1), i = ((sb.form || {}).info || {})[k] || {};
    P.push([String(p.name || '').trim(), String(sb.acad || ''), String(p.inst || i.inst || ''), String(i.by || ''), String(p.type || p.kind || '')]); }));
  const T = teachers_().map(t => [String(t.name || '').trim(), t.acads.join(','), t.inst]);
  const F = profs_().map(f => [f.name, f.org, f.inst]);
  // 곡 → 권: 신청서(App1) 곡 목록 「V04-04 협주곡 가단조 1악장 (비발디)」 = 바이올린 4권
  let G = []; try { const h = HtmlService.createHtmlOutputFromFile('App1').getContent(); const rx = /'([VC])(\d\d)-(\d\d) ([^']{2,80})'/g; let m; while ((m = rx.exec(h))) G.push([m[1], +m[2], m[4]]); } catch (x) {}
  try { const so = songList_() || {}; Object.keys(so).forEach(k => so[k].forEach(x => { const m = String(x).match(/^([VCFA])(\d\d)-(\d\d) (.{2,80})$/); if (m && !G.some(g => g[0] === m[1] && g[1] === +m[2] && g[2] === m[4])) G.push([m[1], +m[2], m[4]]); })); } catch (x) {}   /* 관리자가 고친 곡 목록도 (11-15) */
  const C = camp_(); return { ok: true, year: +String(C.base.start || '').slice(0, 4) || new Date().getFullYear(), P, T, F, G };
}
/* ---------------- 책자 ↔ 구글 시트 (11-05) ----------------
 * 캠프 하나에 스프레드시트 하나(「{캠프 이름} 책자」), 책자 쪽마다 탭 하나 (방배정 도면처럼 시트에서 고치고 「시트에서 적용」).
 * 「스프레드로 가져가기」: 관리자 화면이 그린 쪽 모양을 칸 격자로 바꿔 보냄 — 글자 · 굵게 · 크기 · 색 · 글꼴 · 정렬 · 선 · 칸 합치기 · 칸 폭 · 줄 높이.
 * 「시트에서 적용」: 탭을 읽어 A5 쪽 HTML(표)로 바꿔 「책자」 시트에 저장. 한 탭 안에서 쪽 나누기 = 첫 칸에 [쪽 나눔].
 * 시트는 책자의 1.5배 크기(글자 · 칸) — 화면에서 고치기 편하게. 시트 15pt = 책자 10pt.
 * 칸마다 부르면 느려서 Sheets REST(v4)로 한 번에 읽고 씀 · 토큰은 이 앱이 이미 가진 스프레드시트 권한. */
const BOOK_TABS_MAX = 60;
function bookApi_(id, path, body) {
  const o = { method: body ? 'post' : 'get', headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  if (body) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/' + id + (path || ''), o), c = r.getResponseCode();
  if (c >= 300) throw new Error('구글 시트에 쓰거나 읽지 못했어요 (' + c + ') ' + r.getContentText().slice(0, 160));
  return JSON.parse(r.getContentText() || '{}');
}
function bookSheetUrl_(id) { return 'https://docs.google.com/spreadsheets/d/' + id + '/edit'; }
/** _set 만 고침 (rev + 1) — 잠금 안에서 부름 */
function bookSetPatch_(a, fn) {
  const sh = bookSh_(), R = bookRows_(), set = R.find(r => r.k === '_set'), rv = R.find(r => r.k === '_rev'), now = +(rv && rv.h) || 0;
  let S = {}; try { S = set ? JSON.parse(set.h || '{}') : {}; } catch (x) { S = {}; }
  fn(S); const j = JSON.stringify(S); if (j.length > 9000) throw new Error('책자 설정이 너무 길어요(시트 탭이 너무 많아요).');
  const t = stamp_(), put = (r, vals) => { if (r) sh.getRange(r._row, 1, 1, BOOK_HEAD.length).setValues([vals]); else sh.appendRow(vals); };
  put(set, ['_set', '', '', '설정', j, '', t, a.name]); put(rv, ['_rev', '', '', '', String(now + 1), '', t, a.name]);
}
function bookRgb_(h) { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return null; const n = parseInt(m[1], 16); return { red: (n >> 16 & 255) / 255, green: (n >> 8 & 255) / 255, blue: (n & 255) / 255 }; }
function bookHex_(c) { if (!c) return ''; const v = x => ('0' + Math.round((+x || 0) * 255).toString(16)).slice(-2); return '#' + v(c.red) + v(c.green) + v(c.blue); }
function bookTf_(s) { const o = { bold: !!s.b, italic: !!s.i, underline: !!s.u }; if (s.ff) o.fontFamily = String(s.ff).slice(0, 40); if (+s.fs) o.fontSize = Math.max(1, Math.min(200, Math.round(+s.fs))); const c = bookRgb_(s.fc); if (c) o.foregroundColor = c; return o; }
function bookBd_(x) { if (!Array.isArray(x)) return null; const st = x[1] === 'dotted' ? 'DOTTED' : x[1] === 'dashed' ? 'DASHED' : x[1] === 'double' ? 'DOUBLE' : +x[0] >= 3 ? 'SOLID_THICK' : +x[0] >= 2 ? 'SOLID_MEDIUM' : 'SOLID'; return { style: st, color: bookRgb_(x[2]) || { red: 0, green: 0, blue: 0 } }; }
/* REST 를 못 쓰는 프로젝트(Sheets API 꺼짐)용 대체: 같은 요청을 SpreadsheetApp 으로 (느리지만 같은 결과) */
function bookWriteSA_(ss, req) {
  const byG = {}; ss.getSheets().forEach(s => byG[s.getSheetId()] = s);
  const SB = SpreadsheetApp.BorderStyle, bst = s => ({ DOTTED: SB.DOTTED, DASHED: SB.DASHED, DOUBLE: SB.DOUBLE, SOLID_THICK: SB.SOLID_THICK, SOLID_MEDIUM: SB.SOLID_MEDIUM })[s] || SB.SOLID;
  req.forEach(R => { const k = Object.keys(R)[0], v = R[k], sh = byG[(v.range || v.start || v.properties || {}).sheetId]; if (!sh) return;
    if (k === 'unmergeCells') sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
    else if (k === 'updateCells' && v.range) { sh.clear(); }
    else if (k === 'updateSheetProperties') { const g = v.properties.gridProperties; if (g) { sh.setFrozenRows(0); sh.setFrozenColumns(0);
        const mr = sh.getMaxRows(), mc = sh.getMaxColumns(); if (g.rowCount > mr) sh.insertRowsAfter(mr, g.rowCount - mr); else if (g.rowCount < mr) sh.deleteRows(g.rowCount + 1, mr - g.rowCount);
        if (g.columnCount > mc) sh.insertColumnsAfter(mc, g.columnCount - mc); else if (g.columnCount < mc) sh.deleteColumns(g.columnCount + 1, mc - g.columnCount); }
      if (v.properties.index != null) { ss.setActiveSheet(sh); ss.moveActiveSheet(v.properties.index + 1); } }
    else if (k === 'updateDimensionProperties') { const r = v.range; if (r.dimension === 'COLUMNS') sh.setColumnWidth(r.startIndex + 1, v.properties.pixelSize); else sh.setRowHeight(r.startIndex + 1, v.properties.pixelSize); }
    else if (k === 'mergeCells') { const r = v.range; sh.getRange(r.startRowIndex + 1, r.startColumnIndex + 1, r.endRowIndex - r.startRowIndex, r.endColumnIndex - r.startColumnIndex).merge(); }
    else if (k === 'updateCells') {
      const rows = v.rows || [], nr = rows.length, nc = Math.max(1, ...rows.map(r => (r.values || []).length)); if (!nr) return;
      const rg = sh.getRange(1, 1, nr, nc), A = f => rows.map(r => Array.from({ length: nc }, (_, j) => f((r.values || [])[j] || {})));
      const hex = c => c ? bookHex_(c) : null, tf = c => ((c.userEnteredFormat || {}).textFormat) || {};
      rg.setNumberFormat('@');
      rg.setRichTextValues(A(c => { const t = (c.userEnteredValue || {}).stringValue || '', b = SpreadsheetApp.newRichTextValue().setText(t);
        (c.textFormatRuns || []).forEach((q, i, L) => { const e = i + 1 < L.length ? L[i + 1].startIndex : t.length; if (e <= q.startIndex) return; const f = q.format || {}, s = SpreadsheetApp.newTextStyle().setBold(!!f.bold).setItalic(!!f.italic).setUnderline(!!f.underline);
          if (f.fontSize) s.setFontSize(f.fontSize); if (f.fontFamily) s.setFontFamily(f.fontFamily); if (f.foregroundColor) s.setForegroundColor(hex(f.foregroundColor)); b.setTextStyle(q.startIndex, e, s.build()); });
        return b.build(); }));
      rg.setBackgrounds(A(c => hex((c.userEnteredFormat || {}).backgroundColor)));
      rg.setFontWeights(A(c => tf(c).bold ? 'bold' : 'normal')); rg.setFontStyles(A(c => tf(c).italic ? 'italic' : 'normal')); rg.setFontLines(A(c => tf(c).underline ? 'underline' : 'none'));
      rg.setFontSizes(A(c => tf(c).fontSize || 10)); rg.setFontFamilies(A(c => tf(c).fontFamily || 'Noto Sans KR')); rg.setFontColors(A(c => hex(tf(c).foregroundColor) || '#000000'));
      rg.setHorizontalAlignments(A(c => String((c.userEnteredFormat || {}).horizontalAlignment || 'LEFT').toLowerCase())); rg.setVerticalAlignments(A(c => String((c.userEnteredFormat || {}).verticalAlignment || 'MIDDLE').toLowerCase()));
      rg.setWrapStrategies(A(c => (c.userEnteredFormat || {}).wrapStrategy === 'OVERFLOW_CELL' ? SpreadsheetApp.WrapStrategy.OVERFLOW : SpreadsheetApp.WrapStrategy.WRAP));
      rows.forEach((r, i) => (r.values || []).forEach((c, j) => { const B = (c.userEnteredFormat || {}).borders; if (!B) return; const cell = sh.getRange(i + 1, j + 1);
        [['top', [true, null, null, null]], ['left', [null, true, null, null]], ['bottom', [null, null, true, null]], ['right', [null, null, null, true]]].forEach(([s, f]) => { if (B[s]) cell.setBorder(f[0], f[1], f[2], f[3], null, null, hex(B[s].color) || '#000000', bst(B[s].style)); }); }));
    }
  });
}
/** 읽기 대체: REST 응답과 같은 모양으로 (선은 칸마다 읽어서 느림 · 2000칸까지) */
function bookReadSA_(ss) {
  let budget = 2000, canB = true;
  const col = h => { const m = /^#?([0-9a-f]{6})/i.exec(String(h || '')); return m ? bookRgb_(m[1]) : null; };
  const bst = b => { if (!b) return null; let st = ''; try { st = String(b.getBorderStyle()); } catch (e) { return null; } if (!st || /NONE/.test(st)) return null; let c = '#000000'; try { c = b.getColor().asRgbColor().asHexString(); } catch (e) {}
    return { style: /DOTTED/.test(st) ? 'DOTTED' : /DASHED/.test(st) ? 'DASHED' : /DOUBLE/.test(st) ? 'DOUBLE' : /THICK/.test(st) ? 'SOLID_THICK' : /MEDIUM/.test(st) ? 'SOLID_MEDIUM' : 'SOLID', color: col(c) }; };
  return { sheets: ss.getSheets().map(sh => {
    const lr = Math.min(Math.max(sh.getLastRow(), 1), 400), lc = Math.min(Math.max(sh.getLastColumn(), 1), 60), rg = sh.getRange(1, 1, lr, lc);
    const RT = rg.getRichTextValues(), DV = rg.getDisplayValues(), BG = rg.getBackgrounds(), HA = rg.getHorizontalAlignments(), VA = rg.getVerticalAlignments(), WR = rg.getWrapStrategies();
    const FF = rg.getFontFamilies(), FS = rg.getFontSizes(), FC = rg.getFontColors(), FW = rg.getFontWeights(), FT = rg.getFontStyles(), FL = rg.getFontLines();
    const rowData = DV.map((row, i) => ({ values: row.map((v, j) => {
      const ef = { backgroundColor: col(BG[i][j]) || { red: 1, green: 1, blue: 1 }, horizontalAlignment: /center/i.test(HA[i][j]) ? 'CENTER' : /right/i.test(HA[i][j]) ? 'RIGHT' : 'LEFT', verticalAlignment: /top/i.test(VA[i][j]) ? 'TOP' : /middle/i.test(VA[i][j]) ? 'MIDDLE' : 'BOTTOM',
        wrapStrategy: String(WR[i][j]) === 'WRAP' ? 'WRAP' : 'OVERFLOW_CELL', textFormat: { fontFamily: FF[i][j], fontSize: FS[i][j], bold: FW[i][j] === 'bold', italic: FT[i][j] === 'italic', underline: FL[i][j] === 'underline', foregroundColor: col(FC[i][j]) } };
      if (canB && budget > 0) { budget--; try { const b = sh.getRange(i + 1, j + 1).getBorder(); if (b) ef.borders = { top: bst(b.getTop()), right: bst(b.getRight()), bottom: bst(b.getBottom()), left: bst(b.getLeft()) }; } catch (e) { canB = false; } }
      const o = { formattedValue: v, effectiveFormat: ef }, rt = RT[i][j];
      if (rt && v) { try { const runs = rt.getRuns(); if (runs.length > 1) o.textFormatRuns = runs.map(q => { const s = q.getTextStyle(); return { startIndex: q.getStartIndex(), format: { bold: s.isBold(), italic: s.isItalic(), underline: s.isUnderline(), fontSize: s.getFontSize(), fontFamily: s.getFontFamily(), foregroundColor: col(s.getForegroundColor()) } }; }); } catch (e) {} }
      return o; }) }));
    const merges = rg.getMergedRanges().map(m => ({ startRowIndex: m.getRow() - 1, endRowIndex: m.getRow() - 1 + m.getNumRows(), startColumnIndex: m.getColumn() - 1, endColumnIndex: m.getColumn() - 1 + m.getNumColumns() }));
    const cm = [], rm = []; for (let j = 0; j < lc; j++) cm.push({ pixelSize: sh.getColumnWidth(j + 1) }); for (let i = 0; i < lr; i++) rm.push({ pixelSize: sh.getRowHeight(i + 1) });
    return { properties: { sheetId: sh.getSheetId(), title: sh.getName(), index: sh.getIndex() - 1, hidden: sh.isSheetHidden() }, merges, data: [{ rowData, rowMetadata: rm, columnMetadata: cm }] };
  }) };
}
/** 쪽 탭으로 보내기: tabs = [{k, name, cw:[px], rh:[px], cells:[[r,c,rs,cs,v,f,runs]]}] (한 번에 12탭까지 — 클라이언트가 나눠 부름) */
function bookSheetPut(token, tabs) {
  const a = adm_(token); bookPerm_(a, true);
  const okKey = k => /^(cover|orch|oreh|open|opmc|tch|fac|mcp|oasst|fare|sched:\d{1,2}|con:[\w-]{1,40}|text:[\w-]{1,40})$/.test(k);
  const T = (Array.isArray(tabs) ? tabs : []).slice(0, 12);
  const lock = lock_(); let ss = null; const out = {};
  try {
    const P = bookPages_();
    if (P.set.sheet) { try { ss = SpreadsheetApp.openById(String(P.set.sheet)); } catch (x) { ss = null; } }
    const made = !ss;
    if (made) {
      ss = SpreadsheetApp.create(camp_().base.name + ' 책자');
      try { DriveApp.getFileById(ss.getId()).moveTo(bookImgFolder_()); } catch (x) {}
      const rd = ss.getSheets()[0]; rd.setName('_읽어 주세요');
      rd.getRange(1, 1, 7, 1).setValues([['이 파일은 캠프 관리자 › 인쇄물 › 행사 책자에서 만든 책자 원고예요. 탭 하나 = 책자 쪽 하나.'], ['고친 뒤 관리자 화면에서 「시트에서 적용」을 누르면 미리보기 · 인쇄에 들어가요.'],
        ['• 시트는 책자의 1.5배 크기예요 — 시트 15pt = 책자 10pt, 칸 폭도 1.5배.'], ['• 한 탭에서 다음 쪽으로 넘기려면 A열 칸에 [쪽 나눔] 이라고 쓴 줄을 두세요.'],
        ['• 새 탭을 만들면 새 글 쪽이 돼요 (탭 이름 = 쪽 이름). 이름이 _ 로 시작하는 탭은 읽지 않아요.'], ['• 줄 높이 · 칸 폭 · 칸 합치기 · 선 · 글자 모양이 그대로 쪽 모양이 돼요. 그림은 [그림 …] 칸을 그대로 두세요.'], ['• 다른 분이 고치려면 오른쪽 위 「공유」로 그분 구글 계정을 넣어 주세요.']]);
      rd.setColumnWidth(1, 760); rd.getRange(1, 1).setFontWeight('bold');
    }
    const id = ss.getId(), map = Object.assign({}, made ? {} : (P.set.tabs || {}));
    const sheets = () => ss.getSheets();
    const req = [];
    T.forEach(tb => {
      const k = String(tb && tb.k || ''); if (!okKey(k)) throw new Error('쪽 이름이 맞지 않아요: ' + k);
      const cw = (tb.cw || []).slice(0, 60).map(x => Math.max(2, Math.min(1200, Math.round(+x || 20)))), rh = (tb.rh || []).slice(0, 400).map(x => Math.max(2, Math.min(800, Math.round(+x || 21))));
      const nc = Math.max(1, cw.length), nr = Math.max(1, rh.length);
      let nm = String(tb.name || k).replace(/[\[\]*?:\/\\]/g, ' ').replace(/^_+/, '').trim().slice(0, 90) || k;
      let sh = map[k] != null ? sheets().find(s => s.getSheetId() === +map[k]) : null;
      const taken = n => sheets().some(s => s.getName() === n && (!sh || s.getSheetId() !== sh.getSheetId()));
      for (let i = 2; taken(nm) && i < 50; i++) nm = String(tb.name || k).slice(0, 84) + ' (' + i + ')';
      if (!sh) sh = ss.insertSheet(nm, sheets().length); else if (sh.getName() !== nm) sh.setName(nm);
      const g = sh.getSheetId(); map[k] = g; out[k] = g;
      req.push({ unmergeCells: { range: { sheetId: g } } }, { updateCells: { range: { sheetId: g }, fields: '*' } },
        { updateSheetProperties: { properties: { sheetId: g, gridProperties: { rowCount: nr + 20, columnCount: nc + 1, frozenRowCount: 0, frozenColumnCount: 0 } }, fields: 'gridProperties(rowCount,columnCount,frozenRowCount,frozenColumnCount)' } });
      cw.forEach((w, j) => req.push({ updateDimensionProperties: { range: { sheetId: g, dimension: 'COLUMNS', startIndex: j, endIndex: j + 1 }, properties: { pixelSize: w }, fields: 'pixelSize' } }));
      req.push({ updateDimensionProperties: { range: { sheetId: g, dimension: 'COLUMNS', startIndex: nc, endIndex: nc + 1 }, properties: { pixelSize: 60 }, fields: 'pixelSize' } });
      rh.forEach((h, i) => req.push({ updateDimensionProperties: { range: { sheetId: g, dimension: 'ROWS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize: h }, fields: 'pixelSize' } }));
      // 칸 격자 만들기 (합친 칸: 바탕은 전체, 선은 가장자리에)
      const G = []; for (let i = 0; i < nr; i++) { G.push([]); for (let j = 0; j < nc; j++) G[i].push({}); }
      const fmt = (i, j) => { const c = G[i] && G[i][j]; if (!c) return null; c.userEnteredFormat = c.userEnteredFormat || { wrapStrategy: 'WRAP', verticalAlignment: 'MIDDLE', textFormat: { fontFamily: 'Noto Sans KR' } }; return c.userEnteredFormat; };
      (tb.cells || []).slice(0, 6000).forEach(x => {
        const r = +x[0] | 0, c = +x[1] | 0; if (r < 0 || c < 0 || r >= nr || c >= nc) return;
        const rs = Math.max(1, Math.min(nr - r, +x[2] | 0)), cs = Math.max(1, Math.min(nc - c, +x[3] | 0)), v = String(x[4] == null ? '' : x[4]).slice(0, 5000), f = x[5] || {}, bd = f.bd || [];
        for (let i = r; i < r + rs; i++) for (let j = c; j < c + cs; j++) { const F = fmt(i, j); const bg = bookRgb_(f.bg); if (bg) F.backgroundColor = bg;
          const B = {}; if (i === r && bookBd_(bd[0])) B.top = bookBd_(bd[0]); if (j === c + cs - 1 && bookBd_(bd[1])) B.right = bookBd_(bd[1]); if (i === r + rs - 1 && bookBd_(bd[2])) B.bottom = bookBd_(bd[2]); if (j === c && bookBd_(bd[3])) B.left = bookBd_(bd[3]);
          if (Object.keys(B).length) F.borders = Object.assign(F.borders || {}, B); }
        const F = fmt(r, c); F.textFormat = Object.assign({ fontFamily: 'Noto Sans KR' }, bookTf_(f));
        F.wrapStrategy = f.w === 0 ? 'OVERFLOW_CELL' : 'WRAP'; F.horizontalAlignment = f.ha === 'C' ? 'CENTER' : f.ha === 'R' ? 'RIGHT' : 'LEFT'; F.verticalAlignment = f.va === 'T' ? 'TOP' : f.va === 'B' ? 'BOTTOM' : 'MIDDLE';
        if (v !== '') { G[r][c].userEnteredValue = { stringValue: v };
          const runs = (Array.isArray(x[6]) ? x[6] : []).filter(q => Array.isArray(q) && +q[0] >= 0 && +q[0] < v.length).slice(0, 200);
          if (runs.length) { if (+runs[0][0] !== 0) runs.unshift([0, f]); G[r][c].textFormatRuns = runs.map(q => ({ startIndex: +q[0] | 0, format: Object.assign({ fontFamily: 'Noto Sans KR' }, bookTf_(q[1] || {})) })); } }
        if (rs > 1 || cs > 1) req.push({ mergeCells: { range: { sheetId: g, startRowIndex: r, endRowIndex: r + rs, startColumnIndex: c, endColumnIndex: c + cs }, mergeType: 'MERGE_ALL' } });
      });
      req.push({ updateCells: { start: { sheetId: g, rowIndex: 0, columnIndex: 0 }, rows: G.map(row => ({ values: row })), fields: 'userEnteredValue,userEnteredFormat,textFormatRuns' } });
    });
    let rest = true; if (req.length) { try { bookApi_(id, ':batchUpdate', { requests: req }); } catch (e) { rest = false; bookWriteSA_(ss, req); } }
    // 탭 순서 = 이름 앞 번호 순 (_읽어 주세요 는 맨 앞)
    const ord = sheets().map(s => ({ g: s.getSheetId(), n: s.getName() })).sort((x, y) => (x.n[0] === '_' ? 0 : 1) - (y.n[0] === '_' ? 0 : 1) || x.n.localeCompare(y.n, 'ko', { numeric: true }));
    const oq = ord.map((s, i) => ({ updateSheetProperties: { properties: { sheetId: s.g, index: i }, fields: 'index' } })); if (rest) { try { bookApi_(id, ':batchUpdate', { requests: oq }); } catch (e) { bookWriteSA_(ss, oq); } } else bookWriteSA_(ss, oq);
    const live = new Set(sheets().map(s => String(s.getSheetId()))); Object.keys(map).forEach(k => { if (!live.has(String(map[k]))) delete map[k]; });
    bookSetPatch_(a, S => { S.sheet = id; S.tabs = map; });
    log_(a.name, '책자 → 시트', T.map(t => t.name || t.k).join(', ').slice(0, 300));
  } finally { lock.releaseLock(); }
  return Object.assign({ ok: true, url: bookSheetUrl_(ss.getId()), gids: out }, bookPages_());
}
/** 시트 읽기: 탭마다 {gid, title, index, cw, rh, cells:[[r,c,rs,cs,v,f,runs]]} · f = {b,i,u,fs,fc,ff,bg,ha,va,bd:[t,r,b,l]} */
function bookSheetGet(token) {
  const a = adm_(token); bookPerm_(a, false);
  const P = bookPages_(), id = String(P.set.sheet || '');
  if (!id) throw new Error('아직 책자 시트가 없어요 · 「스프레드로 가져가기」를 먼저 해 주세요.');
  const fl = 'sheets(properties(sheetId,title,index,hidden),merges,data(rowMetadata(pixelSize),columnMetadata(pixelSize),rowData(values(formattedValue,effectiveFormat(backgroundColor,borders,horizontalAlignment,verticalAlignment,wrapStrategy,textFormat),textFormatRuns))))';
  let J; try { J = bookApi_(id, '?includeGridData=true&fields=' + encodeURIComponent(fl)); } catch (x) {
    let ss; try { ss = SpreadsheetApp.openById(id); } catch (y) { throw new Error('책자 시트를 읽지 못했어요 · 파일이 지워졌거나 권한이 없어요.'); }
    J = bookReadSA_(ss); }
  const col = c => c ? bookHex_(c.rgbColor || c) : '';
  const tf = (t, base) => { t = t || {}; const o = Object.assign({}, base || {});
    if (t.bold != null) o.b = t.bold ? 1 : 0; if (t.italic != null) o.i = t.italic ? 1 : 0; if (t.underline != null) o.u = t.underline ? 1 : 0;
    if (t.fontSize != null) o.fs = t.fontSize; if (t.fontFamily) o.ff = t.fontFamily; const fc = t.foregroundColorStyle ? col(t.foregroundColorStyle) : t.foregroundColor ? bookHex_(t.foregroundColor) : ''; if (fc) o.fc = fc; return o; };
  const bw = b => { if (!b || !b.style || b.style === 'NONE') return null; const w = /THICK/.test(b.style) ? 3 : /MEDIUM|DOUBLE/.test(b.style) ? 2 : 1;
    return [w, b.style === 'DOTTED' ? 'dotted' : b.style === 'DASHED' ? 'dashed' : b.style === 'DOUBLE' ? 'double' : 'solid', (b.colorStyle ? col(b.colorStyle) : bookHex_(b.color)) || '#000000']; };
  const tabs = [];
  (J.sheets || []).forEach(sh => {
    const pr = sh.properties || {}, title = String(pr.title || ''); if (pr.hidden || /^_/.test(title)) return;
    const D = (sh.data || [])[0] || {}, RD = (D.rowData || []).slice(0, 400);
    const cell = (i, j) => ((RD[i] || {}).values || [])[j] || {};
    const M = (sh.merges || []).map(m => [m.startRowIndex || 0, m.startColumnIndex || 0, (m.endRowIndex || 0) - (m.startRowIndex || 0), (m.endColumnIndex || 0) - (m.startColumnIndex || 0)]);
    const anc = {}, cov = {}; M.forEach(([r, c, rs, cs]) => { anc[r + ',' + c] = [rs, cs]; for (let i = r; i < r + rs; i++) for (let j = c; j < c + cs; j++) if (i !== r || j !== c) cov[i + ',' + j] = 1; });
    const white = c => !c || bookHex_(c) === '#ffffff';
    let R1 = 0, C1 = 0;
    RD.forEach((row, i) => (row.values || []).forEach((v, j) => { const ef = v.effectiveFormat || {}, b = ef.borders || {};
      if ((v.formattedValue || '') !== '' || !white(ef.backgroundColor) || ['top', 'right', 'bottom', 'left'].some(s => bw(b[s]))) { R1 = Math.max(R1, i + 1); C1 = Math.max(C1, j + 1); } }));
    M.forEach(([r, c, rs, cs]) => { if (r < 400) { R1 = Math.max(R1, Math.min(400, r + rs)); C1 = Math.max(C1, c + cs); } });
    C1 = Math.min(C1, 60);
    const cells = [];
    for (let i = 0; i < R1; i++) for (let j = 0; j < C1; j++) {
      if (cov[i + ',' + j]) continue;
      const [rs, cs] = anc[i + ',' + j] || [1, 1], v = cell(i, j), ef = v.effectiveFormat || {};
      const bT = bw((ef.borders || {}).top), bL = bw((ef.borders || {}).left), bR = bw(((cell(i, j + cs - 1).effectiveFormat || {}).borders || {}).right), bB = bw(((cell(i + rs - 1, j).effectiveFormat || {}).borders || {}).bottom);
      const val = String(v.formattedValue == null ? '' : v.formattedValue), bg = white(ef.backgroundColor) ? '' : bookHex_(ef.backgroundColor);
      if (val === '' && !bg && !bT && !bL && !bR && !bB && rs === 1 && cs === 1) continue;
      const base = tf(ef.textFormat, {}), f = Object.assign({}, base, { bg, ha: ef.horizontalAlignment === 'CENTER' ? 'C' : ef.horizontalAlignment === 'RIGHT' ? 'R' : 'L', va: ef.verticalAlignment === 'TOP' ? 'T' : ef.verticalAlignment === 'MIDDLE' ? 'M' : 'B', w: ef.wrapStrategy === 'WRAP' ? 1 : 0, bd: [bT, bR, bB, bL] });
      const runs = (v.textFormatRuns || []).map(q => [q.startIndex || 0, tf(q.format, base)]);
      cells.push([i, j, Math.min(rs, R1 - i), Math.min(cs, C1 - j), val, f, runs.length > 1 || (runs.length === 1 && runs[0][0] > 0) ? runs : null]);
    }
    const cw = [], rh = []; for (let j = 0; j < C1; j++) cw.push(((D.columnMetadata || [])[j] || {}).pixelSize || 100); for (let i = 0; i < R1; i++) rh.push(((D.rowMetadata || [])[i] || {}).pixelSize || 21);
    tabs.push({ gid: pr.sheetId, title, index: pr.index || 0, cw, rh, cells });
  });
  tabs.sort((x, y) => x.index - y.index);
  return { ok: true, url: bookSheetUrl_(id), tabs: tabs.slice(0, BOOK_TABS_MAX) };
}
/** 미리보기 · 시트에서 숨길 항목 저장 */
function pvHideSave(token, h) {
  const a = adm_(token); need_(a, 'act');
  const cl = (L, n) => [...new Set((Array.isArray(L) ? L : []).map(x => String(x).slice(0, 40)))].slice(0, n);
  const v = { f: cl(h && h.f, 10).filter(x => ['en', 'tg', 'sub', 'desc', 'note', 'meal'].includes(x)), r: cl(h && h.r, 80), t: cl(h && h.t, 3).filter(x => ['t', 'o', 'c'].includes(x)) };
  const lock = lock_();
  try { const sh = actSheets_(); const r = rows_(SH.ACTCFG).find(x => String(x['항목']) === 'pvHide'); if (r) sh.cfg.getRange(r._row, 2).setValues([[JSON.stringify(v)]]); else sh.cfg.appendRow(['pvHide', JSON.stringify(v)]); log_(a.name, '프로그램북 숨길 항목', JSON.stringify(v)); } finally { lock.releaseLock(); }
  return progBuild_();
}
/** 미리보기 (교사 일정 › 프로그램표 › 미리보기) — 시트에 쓰지 않음 */
function progPreview(token) {
  const a = adm_(token); if (!a.sup && !a.perms.act) throw new Error('교사 일정 권한이 있어야 볼 수 있어요.');
  return progBuild_();
}
/** 12-18 사용자: 교사 일정 › 교사별 횟수 → 구글 시트 (「교사별 횟수 시트」 한 파일을 덮어씀) — 화면에 보이는 줄 그대로 */
function countSheet(token, head, rows, filt, kind) {
  const KN = kind === 'meal' ? '식사 · 숙박' : kind === 'mealres' ? '식사 · 숙박 결과' : '교사별 횟수';   // 12-18 mealres = 날짜별 결과
  const a = adm_(token); if (!a.sup && !a.perms.act) throw new Error('교사 일정 권한이 있어야 받을 수 있어요.');
  if (!Array.isArray(head) || !Array.isArray(rows)) throw new Error('받을 내용이 없어요.');
  if (rows.length > 2000 || head.length > 200) throw new Error('내용이 너무 많아요.');
  const C = camp_(); let ss = null; const id = setting_(KN + ' 시트');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (x) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(C.base.name + ' ' + KN + ' (관리자에서 받으면 덮어씀)');
    ensureSettings_(); const st = SpreadsheetApp.getActive().getSheetByName('설정'); const r = rows_('설정').find(x => String(x['항목']) === KN + ' 시트');
    if (r) st.getRange(r._row, 2).setValues([[ss.getId()]]); else st.appendRow([KN + ' 시트', ss.getId(), '교사 일정 › ' + KN + ' › 구글 시트로 받기 결과 파일 (지우면 새로 만듦)']);
  }
  const sh = ss.getSheets()[0]; try { sh.setName(KN.replace(/ · /g, '·')); } catch (x) {} sh.clear();
  const W = head.length, V = [head.map(x => String(x == null ? '' : x).slice(0, 60))].concat(rows.map(r => head.map((_, i) => { const v = (r || [])[i]; return v == null ? '' : typeof v === 'number' ? v : String(v).slice(0, 300); })));
  const at = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  sh.getRange(1, 1).setValue(C.base.name + ' ' + KN + ' · ' + String(filt || '전체').slice(0, 40) + ' · ' + at + ' 기준');
  sh.getRange(2, 1, V.length, W).setValues(V);
  try { sh.getRange(1, 1).setFontWeight('bold'); sh.getRange(2, 1, 1, W).setFontWeight('bold').setBackground('#e3f2fd').setHorizontalAlignment('center'); sh.setFrozenRows(2); sh.setFrozenColumns(2); } catch (x) {}
  log_(a.name, KN + ' 시트', rows.length + '명');
  return { ok: true, url: ss.getUrl() };
}
function exportProgram(token) {
  const a = adm_(token); if (!a.sup && !a.perms.act) throw new Error('교사 일정 권한이 있어야 보낼 수 있어요.');
  const P = progBuild_(), C = camp_();
  let ss = null, id = setting_('프로그램표 시트');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (x) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(C.base.name + ' 프로그램표 (관리자에서 보내면 덮어씀)');
    ensureSettings_(); const st = SpreadsheetApp.getActive().getSheetByName('설정'); const r = rows_('설정').find(x => String(x['항목']) === '프로그램표 시트');
    if (r) st.getRange(r._row, 2).setValues([[ss.getId()]]); else st.appendRow(['프로그램표 시트', ss.getId(), '교사 일정 › 구글 시트로 보내기 결과 파일 (지우면 새로 만듦)']);
  }
  const tabs = [];
  const fresh = name => { let sh = ss.getSheetByName(name); if (!sh) sh = ss.insertSheet(name); else { sh.clear(); try { sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart(); } catch (x) {} } tabs.push(name); return sh; };
  P.days.forEach(D => {
    const { V, F, W } = D, sh = fresh(D.name);
    sh.getRange(1, 1, V.length, W).setValues(V);
    sh.getRange(1, 1, V.length, W).setWrap(true).setVerticalAlignment('top').setFontSize(10);
    sh.getRange(1, 1, 1, W).merge().setFontColor('#b4423a'); sh.getRange(2, 1, 1, W).merge().setFontWeight('bold').setFontSize(13);
    sh.getRange(3, 1, 2, W).setFontWeight('bold').setHorizontalAlignment('center');
    sh.getRange(3, 1, V.length - 2, W).setBorder(true, true, true, true, true, true, '#c9d3d7', SpreadsheetApp.BorderStyle.SOLID);
    sh.getRange(5, 1, Math.max(1, V.length - 4), 1).setFontWeight('bold');
    sh.getRange(1, 1, V.length, W).setBackgrounds(F.map(r => r.map(x => x || '#ffffff')));
    D.meals.forEach(r => { const g = sh.getRange(r + 1, 2, 1, W - 1).merge(); if (MEAL_RX.test(String(V[r][1] || ''))) g.setHorizontalAlignment('center'); else g.setHorizontalAlignment('left').setFontWeight('bold'); });   /* 식사가 아닌 줄 = 한 줄 안내 (11-21) */
    sh.setColumnWidth(1, 90); for (let k = 2; k <= W; k++) sh.setColumnWidth(k, 150);
    sh.setFrozenRows(4); sh.setFrozenColumns(1);
  });
  const TV = P.teachers, ts = TV ? fresh('참가교사') : null;
  if (ts) ts.getRange(1, 1, TV.length, 3).setValues(TV); if (ts) { ts.getRange(1, 1, 1, 3).setFontWeight('bold'); ts.setColumnWidth(1, 160); ts.setColumnWidth(3, 420); ts.setFrozenRows(1); }
  if (P.orch && P.orch.length) {
    const OW = Math.max(2, ...P.orch.map(r => r.v.length)), OV = P.orch.map(r => r.v.concat(Array(OW - r.v.length).fill(''))), os = fresh('오케 명단');
    os.getRange(1, 1, OV.length, OW).setValues(OV);
    P.orch.forEach((r, i) => { if (r.k === 'h') os.getRange(i + 1, 1, 1, OW).merge().setFontWeight('bold').setFontSize(12).setBackground('#fdf3e1'); if (r.k !== 'b') os.getRange(i + 1, 1).setFontWeight('bold'); });
    os.setColumnWidth(1, 110); for (let k = 2; k <= OW; k++) os.setColumnWidth(k, 100);
  }
  (P.concerts || []).forEach(K => {
    const R = K.rows, sh = fresh(String('음악회 ' + K.name).replace(/[\/\\?*:\[\]]/g, '.').slice(0, 90));
    sh.getRange(1, 1, R.length, 3).setValues(R.map(r => r.v.concat(['', '', '']).slice(0, 3)));
    sh.getRange(1, 1, R.length, 3).setWrap(true).setVerticalAlignment('top').setFontSize(10);
    R.forEach((r, i) => { if (r.k === 't') sh.getRange(i + 1, 2).setFontWeight('bold').setFontSize(14); if (r.k === 'i') sh.getRange(i + 1, 1, 1, 2).setFontWeight('bold'); if (r.k === 'j' && R[i - 1] && R[i - 1].k === 'i') sh.getRange(i + 1, 2).setFontColor('#555555'); });
    sh.setColumnWidth(1, 40); sh.setColumnWidth(2, 340); sh.setColumnWidth(3, 340);
  });
  // 처음 만들 때 생긴 빈 「시트1」 · 숨기기로 바꾼 탭(참가교사 · 오케 명단 · 음악회) 지우기
  ss.getSheets().forEach(s => { const n = s.getName(); if (tabs.includes(n) || ss.getSheets().length <= 1) return; if (s.getLastRow() === 0 || n === '참가교사' || n === '오케 명단' || /^음악회 /.test(n)) ss.deleteSheet(s); });
  log_(a.name, '프로그램표 보냄', tabs.length + '탭');
  return { ok: true, url: ss.getUrl(), tabs };
}

/* ---------------- 담당자 · 권한 (「담당자」 시트) ----------------
 * 관리자 아이디·비밀번호 = 총관리자 (모든 메뉴 + 캠프 설정 + 담당자)
 * 담당자 = 교사 회원 중에서 골라 메뉴마다 편집 / 보기 / 없음 → 관리자 화면에 이름 + 휴대전화로 로그인 */
const STAFF = '담당자';
const STAFF_HEAD = ['교사ID', '이름', '학원', '권한', '사용', '메모', '바꾼 날'];
const ADMIN_TABS = [['home', '한눈에'], ['subs', '접수 확인'], ['rp', '입금'], ['fam', '가족방'], ['cx', '취소 · 환불'], ['ens', '앙상블'], ['aud', '음원 심사'], ['prof', '교수진'], ['act', '교사 일정'], ['tt', '개인레슨'], ['room', '방 배정'], ['con', '오후음악회'], ['mcs', '마스터클래스'], ['meal', '식권'], ['book', '행사 책자'], ['stat', '통계'], ['q', '게시판'], ['ntc', '공지 · 자료실'], ['schol', '장학금'], ['mem', '회원 명단'], ['bplan', '예산 계획'], ['bset', '결산'], ['camp', '캠프 설정'], ['pmod', '모듈별 인쇄']];
function staff_() {
  return rows_(STAFF).filter(r => r['교사ID']).map(r => { let p = {}; try { p = JSON.parse(String(r['권한'] || '{}')); } catch (x) {}
    return { tid: String(r['교사ID']), name: String(r['이름']), acad: String(r['학원'] || ''), perms: p, on: String(r['사용'] || '예') !== '아니오', memo: String(r['메모'] || '') }; });
}
function needSup_(a) { if (!a.sup) throw new Error('총관리자만 할 수 있어요.'); }
/* 11-21: 캠프 설정은 담당자 권한 「캠프 설정」으로도 (편집 = 저장, 보기 = 읽기) */
function needCamp_(a, read) { if (a.sup) return; const v = (a.perms || {}).camp; if (v === '편집' || (read && v === '보기')) return; throw new Error(read ? '캠프 설정 권한이 없어요.' : '캠프 설정은 보기만 할 수 있어요. 총관리자에게 「편집」 권한을 받아 주세요.'); }
/** 그 메뉴를 「편집」할 수 있는지 (여러 메뉴 중 하나라도 되면 통과) */
/* 11-26 전체 점검: 보기 권한 (보기 · 편집 중 하나라도) — 화면 메뉴만 숨기던 서버 읽기 함수에도 */
function see_(a, tabs) { if (a.sup) return; if (![].concat(tabs).some(t => a.perms[t] === '편집' || a.perms[t] === '보기')) throw new Error('이 메뉴를 볼 권한이 없어요. 총관리자에게 권한을 받아 주세요.'); }
function need_(a, tabs) {
  if (a.sup) return;
  if (![].concat(tabs).some(t => a.perms[t] === '편집')) throw new Error('이 메뉴는 보기만 할 수 있어요. 바꾸려면 총관리자에게 「편집」 권한을 받아 주세요.');
}
/** 담당 선생님 로그인 (10-31): 첫 칸에 이메일(@)이 오면 회원관리 계정(이메일 · 비밀번호), 아니면 이름 + 휴대전화(로그인 방식이 「회원관리 계정」이면 막음) */
function staffMode() { return { pw: !!memberSheetId_(), phone: !pwMode_() }; }
function staffLogin(name, phone) {
  const C = CacheService.getScriptCache(), fails = +C.get('stf_fail') || 0;
  if (fails >= 15) return { ok: false, msg: '여러 번 틀려서 5분 동안 잠겼어요. 잠시 뒤 다시 해 주세요.' };
  let t;
  if (String(name || '').indexOf('@') > 0) {
    if (!memberSheetId_()) return { ok: false, msg: '회원관리 계정 로그인이 아직 꺼져 있어요(설정 「회원관리 시트」). 이름 + 휴대전화로 들어와 주세요.' };
    try { t = acctCheck_(name, phone); } catch (e) { C.put('stf_fail', String(fails + 1), 300); return { ok: false, msg: e.message }; }
  } else {
    if (pwMode_()) return { ok: false, msg: '회원관리 이메일 · 비밀번호로 들어와 주세요.' };
    const ph = String(phone || '').replace(/\D/g, ''), nm = bare_(name);
    if (!nm || ph.length < 10) return { ok: false, msg: '이름과 휴대전화를 모두 넣어 주세요.' };
    t = teachers_().find(x => bare_(x.name) === nm && x.p4 && ph.endsWith(x.p4));
  }
  const s = t && staff_().find(x => x.tid === t.id && x.on);
  if (!s) { C.put('stf_fail', String(fails + 1), 300); Utilities.sleep(600); return { ok: false, msg: t ? '담당자로 등록되지 않았어요. 총관리자에게 문의해 주세요.' : '회원 명단의 이름·휴대전화와 맞지 않아요.' }; }
  C.remove('stf_fail');
  const token = Utilities.getUuid();
  C.put('adm_' + token, JSON.stringify({ name: t.name, staff: true, tid: t.id }), 21600);
  log_('담당자 ' + t.name, '관리자 화면 로그인', '');
  return Object.assign({ ok: true, token }, adminData(token));
}
/** STG 시험 (11-17): 「테스트 로그인」이 있는 STG에서 「테스트 선생님」이면서 담당자로 켜 둔 선생님은 이름만 눌러 관리자 화면에 들어감 */
function staffTestNames_() {
  let tl = '', tn = ''; try { tl = String(setting_('테스트 로그인') || '').trim(); tn = String(setting_('테스트 선생님') || ''); } catch (e) {}
  if (!tl) return [];
  const T = teachers_(), on = staff_().filter(x => x.on), names = tn.split(/[,\n]/).map(bare_).filter(Boolean);
  const tlName = bare_(tl.split('/')[0]); if (tlName && !names.includes(tlName)) names.push(tlName);
  return names.filter(n => { const t = T.find(x => bare_(x.name) === n); return t && on.some(s => s.tid === t.id); });
}
function staffTestNames() { return staffTestNames_(); }
function staffTestLogin(name) {
  const nm = bare_(name);
  if (!staffTestNames_().includes(nm)) return { ok: false, msg: 'STG 시험 담당자가 아니에요.' };
  const t = teachers_().find(x => bare_(x.name) === nm);
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('adm_' + token, JSON.stringify({ name: t.name, staff: true, tid: t.id }), 21600);
  log_('담당자 ' + t.name, '관리자 화면 로그인 (STG 시험)', '');
  return Object.assign({ ok: true, token }, adminData(token));
}
function me_(a) { return { name: a.name, sup: !!a.sup, perms: a.perms }; }
function staffData(token) {
  const a = adm_(token); needSup_(a);
  return { staff: staff_(), teachers: teachers_().filter(t => t.state !== '대기').map(t => ({ id: t.id, name: t.name, acad: t.acads.join(', '), inst: t.inst, role: t.role })), tabs: ADMIN_TABS };
}
function staffSave(token, list) {
  const a = adm_(token); needSup_(a);
  const ts = {}; teachers_().forEach(t => ts[t.id] = t);
  const keys = ADMIN_TABS.map(t => t[0]), seen = {};
  const rows = (list || []).filter(s => s && ts[s.tid] && !seen[s.tid] && (seen[s.tid] = 1)).map(s => {
    const p = {}; keys.forEach(k => { const v = (s.perms || {})[k]; if (v === '편집' || v === '보기') p[k] = v; }); if ((s.perms || {}).sup === '예') p.sup = '예'; if ((s.perms || {}).dash === '예') p.dash = '예';   /* 12-18: 「★ 내 대시보드」 쓰기 */
    return [s.tid, ts[s.tid].name, ts[s.tid].acads.join(', '), JSON.stringify(p), s.on === false ? '아니오' : '예', String(s.memo || '').slice(0, 200), today_()];
  });
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(STAFF);
    if (!sh) { sh = ss.insertSheet(STAFF); sh.getRange(1, 1, 1, STAFF_HEAD.length).setValues([STAFF_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('A:A').setNumberFormat('@'); }
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, STAFF_HEAD.length).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, STAFF_HEAD.length).setValues(rows);
    log_(a.name, '담당자 저장', rows.length + '명');
  } finally { lock.releaseLock(); }
  return { ok: true, staff: staff_() };
}

/* ---------------- ★ 내 대시보드 · 로그인 유지 (12-18 사용자) ----------------
 * 대시보드: 총관리자 · 「대시보드」 ON(perms.dash=예) 담당자만. 사람마다 고른 메뉴 · 순서 · 크기를 속성 dash_* 에 저장 (PC · 폰 같음)
 * 로그인 유지: 이 기기에서 30일. 속성 admkeep_<열쇠> 에 누구인지 저장 → adminResume 이 새 로그인 토큰을 줌. 담당자 권한 · 총관리자 비밀번호가 바뀌면 끝남 */
function dashOk_(a) { if (!a.sup && (a.perms || {}).dash !== '예') throw new Error('대시보드 권한이 없어요. 총관리자에게 문의해 주세요.'); }
function dashKey_(a) { return a.staff ? 'dash_t_' + a.tid : 'dash_a'; }
function dashGet(token) {
  const a = adm_(token); dashOk_(a);
  let L = null; try { L = JSON.parse(PropertiesService.getScriptProperties().getProperty(dashKey_(a)) || 'null'); } catch (x) {}
  return { ok: true, list: Array.isArray(L) ? L : null };
}
function dashSave(token, list) {
  const a = adm_(token); dashOk_(a);
  const seen = {}, L = (Array.isArray(list) ? list : []).filter(x => x && /^[a-z]{2,8}$/.test(String(x.k)) && !seen[x.k] && (seen[x.k] = 1)).slice(0, 40).map(x => ({ k: String(x.k), big: !!x.big }));
  PropertiesService.getScriptProperties().setProperty(dashKey_(a), JSON.stringify(L));
  return { ok: true, list: L };
}
const KEEP_DAYS = 30;
function keepPw_() { const s = String(setting_('관리자 비밀번호') || ''); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
function adminKeep(token) {
  const v = CacheService.getScriptCache().get('adm_' + token);
  if (!v) throw new Error('관리자 로그인이 끝났어요. 새로 고쳐 다시 로그인해 주세요.');
  const o = JSON.parse(v), P = PropertiesService.getScriptProperties(), now = Date.now();
  P.getKeys().filter(k => k.indexOf('admkeep_') === 0).forEach(k => { try { if (!(JSON.parse(P.getProperty(k)).exp > now)) P.deleteProperty(k); } catch (x) { P.deleteProperty(k); } });
  const rid = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const k = { name: String(o.name || '').replace(/\(자동\)$/, ''), exp: now + KEEP_DAYS * 864e5, at: now };
  if (o.staff) { k.staff = true; k.tid = o.tid; } else k.pw = keepPw_();
  P.setProperty('admkeep_' + rid, JSON.stringify(k));
  log_((o.staff ? '담당자 ' : '관리자 ') + k.name, '로그인 유지 켬', KEEP_DAYS + '일');
  return { ok: true, rid, days: KEEP_DAYS };
}
function adminResume(rid) {
  rid = String(rid || ''); if (!/^[0-9a-f]{40,80}$/.test(rid)) return { ok: false };
  const P = PropertiesService.getScriptProperties(), pk = 'admkeep_' + rid; let o = null;
  try { o = JSON.parse(P.getProperty(pk) || 'null'); } catch (x) {}
  if (!o || !(o.exp > Date.now())) { if (o) P.deleteProperty(pk); return { ok: false }; }
  if (o.staff ? !staff_().some(x => x.tid === o.tid && x.on) : o.pw !== keepPw_()) { P.deleteProperty(pk); return { ok: false, msg: '다시 로그인해 주세요.' }; }
  const token = Utilities.getUuid(), s = o.staff ? { name: o.name, staff: true, tid: o.tid } : { name: o.name };
  CacheService.getScriptCache().put('adm_' + token, JSON.stringify(s), 21600);
  return Object.assign({ ok: true, token, id: o.staff ? '' : o.name }, adminData(token));
}
function adminUnkeep(rid) { rid = String(rid || ''); if (/^[0-9a-f]{40,80}$/.test(rid)) PropertiesService.getScriptProperties().deleteProperty('admkeep_' + rid); return { ok: true }; }

/* ---------------- 회원관리 연동 (10-28) ----------------
 * 회원관리 「행사용 명단」 파일(학원 · 교사 · 학생 · 갱신)을 읽어 명단_교사 · 명단_학생을 통째로 다시 씀. 나머지 캠프 코드는 그대로.
 * 학생 「회비 납부일」 = 회원 자격이 유효 · 시작 전이면 그 해 납부일(없으면 자격 시작월 1일). 회원관리에 입금 신고 · 확인 대기면 「확인 중」(회원처럼 연회비 없음, 10-31). 만료 · 없음은 빈칸(→ 접수 때 연회비 추가).
 * 교사 「회비 납부일」 = 올해 납부면 납부일, 면제면 「면제」. 퇴원 학생 · 탈퇴 교사는 넣지 않음. */
function memberSrcId_() { const v = setting_('회원 명단 파일'); const m = v.match(/\/d\/([a-zA-Z0-9_-]{20,})/); return m ? m[1] : (/^[a-zA-Z0-9_-]{20,}$/.test(v) ? v : ''); }
function memberSync_(force) {
  const id = memberSrcId_(); if (!id) return { skip: true, msg: '설정 「회원 명단 파일」이 비어 있어요.' };
  const f = SpreadsheetApp.openById(id), get = n => { const sh = f.getSheetByName(n); if (!sh || sh.getLastRow() < 1) return []; const v = sh.getDataRange().getDisplayValues(), h = v[0]; return v.slice(1).map(r => { const o = {}; h.forEach((k, j) => o[k] = r[j]); return o; }); };
  const stamp = (get('갱신')[0] || {})['만든 때'] || '', P = PropertiesService.getScriptProperties();
  if (!force && stamp && stamp === P.getProperty('memberStamp')) return { same: true, at: stamp };
  const an = {}; get('학원').forEach(a => an[a['학원ID']] = a['학원명']);
  const T = get('교사').filter(t => t['교사ID'] && t['상태'] !== '탈퇴').map(t => {
    const paid = t['올해회비'] === '면제' ? '면제' : t['올해회비'] === '납부' ? (t['올해납부일'] || '납부') : '';
    return [t['교사ID'], t['이름'], t['회원구분'] === '외부인' || /^X/.test(String(t['교사ID'])) ? '관계자' : (t['직급'] || '강사'), t['전공'] || '', String(t['휴대전화'] || '').replace(/\D/g, '').slice(-4), ['학원1', '학원2', '학원3'].map(k => an[t[k]] || '').filter(Boolean).join(', '), paid, +t['올해부과'] || 0, '승인', t['회원구분'] || '', t['계좌'] || '', t['주민번호'] || '', t['소득구분'] || ''];
  });
  const S = get('학생').filter(s => s['학생ID'] && s['학원명'] && s['상태'] !== '퇴원').map(s => {
    const ok = s['자격상태'] === '유효' || s['자격상태'] === '시작 전', wait = !ok && s['회비확인대기'] === '예';   /* 확인 대기 = 회원처럼 접수 (10-31) */
    return [s['학생ID'], s['학생ID'], s['이름'], s['구분글자'] || '', s['학원명'], s['전공'] || '', s['출생연도'] || '', s['담당교사명'] || '', ok ? (s['올해납부일'] || (s['자격시작'] ? s['자격시작'] + '-01' : '납부')) : wait ? '확인 중' + (s['회비신고일'] ? ' ' + s['회비신고일'] : '') : ''];
  });
  const ss = SpreadsheetApp.getActive();
  const put = (name, head, rows) => {
    let sh = ss.getSheetByName(name); if (!sh) sh = ss.insertSheet(name);
    if (!P.getProperty('memberBackup_' + name) && sh.getLastRow() > 1) { let bn = '없음'; try { const b = sh.copyTo(ss); bn = name + '_이전(' + Utilities.formatDate(new Date(), TZ, 'MMdd') + ')'; b.setName(bn); } catch (e) {} P.setProperty('memberBackup_' + name, bn); }   /* 12-01 Supabase 에는 copyTo 가 없어 명단 맞춤이 통째로 멈췄던 것 → 백업은 되면 하고 안 되면 건너뜀 */
    sh.clearContents(); const data = [head].concat(rows); sh.getRange(1, 1, data.length, head.length).setNumberFormat('@').setValues(data); sh.setFrozenRows(1); sh.getRange(1, 1, 1, head.length).setFontWeight('bold');
  };
  const was = {}; try { rows_(SH.T).forEach(r => { if (r['ID']) was['t_' + r['ID']] = !!dstr_(r['회비 납부일']); }); rows_(SH.S).forEach(r => { if (r['ID']) was[String(r['ID'])] = !!dstr_(r['회비 납부일']); }); } catch (e) { }   /* 12-03 회비가 바뀐 사람 찾기용 */
  const lock = lock_();
  try {
    put(SH.T, ['ID', '이름', '직급', '악기', '휴대전화 뒤 4자리', '소속 학원', '회비 납부일', '연회비', '상태', '회원구분', '계좌', '주민번호', '소득구분'], T);
    put(SH.S, ['ID', '고유번호', '이름', '구분 표시', '학원', '악기', '출생연도', '담당 교사', '회비 납부일'], S);
  } finally { lock.releaseLock(); }
  P.setProperty('memberStamp', stamp); P.setProperty('memberSyncAt', stamp_());
  log_('회원관리 연동', '명단 맞춤', '교사 ' + T.length + ' · 학생 ' + S.length + ' · 회원관리 ' + stamp);
  let re = 0; try { re = duesChangedReprice_(was, T, S); } catch (e) { Logger.log('회비 바뀐 접수 다시 셈: ' + e.message); }
  let mv = { n: 0, ask: [] }; try { mv = noacadMove_(); } catch (e) { Logger.log('소속 없음 접수 옮기기: ' + e.message); }
  return { ok: true, at: stamp, t: T.length, s: S.length, re, mv: mv.n, ask: mv.ask };
}
/** 12-04 사용자: 「소속 없음」으로 낸 접수는 그 선생님이 회원관리에서 소속(학원 · 클래스)이 하나 생기면 그 학원으로 옮김 — 접수번호 · 입금 · 가족방은 그대로, 학원만.
 *  같은 이름 선생님이 둘 이상이면 건너뜀, 소속이 둘 이상이면 옮기지 않고 ask 로 알림 */
function noacadMove_() {
  const ts = teachers_().filter(t => !/대기|탈퇴|반려/.test(t.state)), by = {}; ts.forEach(t => (by[t.name] = by[t.name] || []).push(t));
  const lock = lock_(); let n = 0; const ask = [];
  try {
    const all = loadSubs_();
    all.forEach(sb => { if (sb.acad !== NOACAD) return; const L = by[sb.owner] || []; if (L.length !== 1) return; const A = L[0].acads.filter(a => a !== NOACAD); if (!A.length) return;
      if (A.length > 1) { if (!ask.includes(sb.owner)) ask.push(sb.owner); return; }
      const to = A[0]; sb.acad = to; try { recalc_(sb); } catch (e) { } sb.rev = (+sb.rev || 0) + 1; writeSub_(sb, false); n++;
      log_('회원관리 연동', '소속 없음 접수 옮김', sb.no + ' · ' + sb.owner + ' · 소속 없음 → ' + to); });
    if (n) writeTeams_(all);
  } finally { lock.releaseLock(); }
  if (ask.length) log_('회원관리 연동', '소속 없음 접수 — 학원 정해 주세요', ask.join(', ') + ' (소속이 둘 이상)');
  return { n, ask };
}
/** 12-17 사용자: 「소속 없음」으로 학생과 함께 낸 접수는 「접수한 선생님 이름 클래스」로 (예: 이하은 → 이하은 클래스) — 접수번호 · 입금 · 금액 · 가족방은 그대로, 학원 이름만 (다시 셈 안 함).
 *  교사 혼자 낸 접수는 그대로 「소속 없음」. 5분 맞춤 때 10분에 한 번 봄 */
function noacadClass_() {
  const C = CacheService.getScriptCache(); if (C.get('noacadCls2')) return 0; C.put('noacadCls2', '1', 600);
  const lock = lock_(); let n = 0; let PN = {}; try { profs_().forEach(p => PN[String(p.name).replace(/\s/g, '')] = 1); } catch (e) { }
  try {
    const all = loadSubs_();
    all.forEach(sb => { if (sb.acad !== NOACAD || !String(sb.owner || '').trim()) return; const stu = (sb.ppl || []).some(p => p.kind === '학생' && p.status !== '취소');
      /* 12-17 사용자: 교수진 명단에 있는 선생님이 혼자 낸 「소속 없음」 접수 → 「교수진」 (예: 최은경) */
      const to = stu ? String(sb.owner).trim() + ' 클래스' : PN[String(sb.owner).replace(/\s/g, '')] ? '교수진' : ''; if (!to) return; sb.acad = to; sb.rev = (+sb.rev || 0) + 1; writeSub_(sb, false); n++;
      log_('자동', '소속 없음 접수 → ' + (stu ? '클래스' : '교수진'), sb.no + ' · ' + sb.owner + ' · 소속 없음 → ' + to); });
    if (n) writeTeams_(all);
  } finally { lock.releaseLock(); }
  return n;
}
/** 12-03 사용자: 회원관리에서 회비가 납부로 바뀌면(또는 풀리면) 그 사람이 든 접수만 바로 다시 셈 (하루 한 번 다시 셈을 기다리지 않게).
 *  was = 맞추기 전 명단의 납부 여부 { 't_교사ID' | '학생ID': true/false } · 처음 맞춤(was 비었음)은 건너뜀 */
function duesChangedReprice_(was, T, S) {
  if (!Object.keys(was).length) return 0;
  const now = {}; T.forEach(r => now['t_' + r[0]] = !!r[6]); S.forEach(r => now[String(r[0])] = !!r[8]);
  const ch = {}; Object.keys(now).forEach(k => { if (k in was && was[k] !== now[k]) ch[k] = 1; });
  if (!Object.keys(ch).length) return 0;
  const lock = lock_(); let n = 0;
  try {
    loadSubs_().forEach(sb => { if (n >= 40 || !sb.form || !sb.ppl.some(p => p.status !== '취소')) return;
      const hit = sb.ppl.some(p => { const k = p.id.slice(sb.no.length + 1); return ch[k] || ch[lnk_(sb, k)]; }); if (!hit) return;
      const sig = () => JSON.stringify(sb.ppl.map(p => [p.fee, p.lesson, p.dues, p.room, p.rnd])), before = sig();
      try { recalc_(sb); } catch (e) { return; } if (sig() !== before) { writeSub_(sb); n++; } });
  } finally { lock.releaseLock(); }
  if (n) log_('회원관리 연동', '회비 바뀐 접수 다시 셈', n + '건 · ' + Object.keys(ch).join(', ').slice(0, 300));
  return n;
}
/* 11-25 회원관리 명단 5분 맞춤이 멈춰 있으면(트리거 없음) 다시 켬 · 한 시간에 한 번만 봄 */
function memberTrigOk_() {
  try { if (!memberSrcId_()) return; const C = CacheService.getScriptCache(); if (C.get('mtrig')) return; C.put('mtrig', '1', 3600);
    if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'memberSyncTick')) { ScriptApp.newTrigger('memberSyncTick').timeBased().everyMinutes(5).create(); log_('회원관리 연동', '5분 맞춤 다시 켬', ''); }
  } catch (e) { }
}
function memberSyncTick() { try { repriceTick_(); } catch (e) { Logger.log('차수 다시 셈: ' + e.message); } try { noacadClass_(); } catch (e) { Logger.log('소속 없음 학생 접수 → 클래스: ' + e.message); } try { memberSync_(false); } catch (e) { Logger.log('회원관리 연동: ' + e.message); try { const C = CacheService.getScriptCache(); if (!C.get('msyncErr')) { C.put('msyncErr', '1', 3600); log_('회원관리 연동', '명단 맞춤 실패', String(e.message).slice(0, 200)); } } catch (x) { } } try { memberReport_(); } catch (e) { Logger.log('회원관리 보고: ' + e.message); } try { if (newStuAutoLink_().n) memberReport_(); } catch (e) { Logger.log('새 학생 자동 연결: ' + e.message); } try { campRegister_(); } catch (e) { Logger.log('회원관리 캠프 등록: ' + e.message); } try { jfPromoteAll_(); } catch (e) { Logger.log('제이폼 옮기기: ' + e.message); } }
/** 회원관리 설정 「캠프 시트」에 이 캠프 접수 시트를 적어 둠 (11-01) → 회원관리 통장 탭이 캠프 행사(27W)를 저절로 연결. 바뀐 때만 씀 */
function campRegister_() {
  const mid = memberSheetId_(); if (!mid) return { skip: true };
  const sh = SpreadsheetApp.openById(mid).getSheetByName('설정'); if (!sh) return { skip: true };
  const me = SpreadsheetApp.getActive().getId(), v = sh.getDataRange().getDisplayValues(), i = v.findIndex(r => String(r[0]).trim() === '캠프 시트');
  if (i >= 0 && String(v[i][1]).trim() === me) return { same: true };
  if (i >= 0) sh.getRange(i + 1, 2).setValue(me); else sh.appendRow(['캠프 시트', me, '캠프 접수 시트 ID — 캠프가 회원관리와 연동할 때 저절로 적음 (통장 › 캠프 입금 맞추기)']);
  return { set: me };
}
/** 관리자(총관리자): 지금 불러오기 + 5분마다 자동 켜기 */
function memberSyncNow(token) {
  const a = adm_(token); needSup_(a);
  try { if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'memberSyncTick')) ScriptApp.newTrigger('memberSyncTick').timeBased().everyMinutes(5).create(); } catch (e) { }
  const r = memberSync_(true); if (r.skip) throw new Error(r.msg);
  try { r.report = memberReport_(); } catch (e) { r.report = { err: e.message }; }
  try { r.autoLink = newStuAutoLink_(); if (r.autoLink.n) r.report = memberReport_(); } catch (e) { r.autoLink = { err: e.message }; }
  try { r.camp = campRegister_(); } catch (e) { r.camp = { err: e.message }; }
  return Object.assign({ ok: true }, r, memberData(token));
}
function memberInfo_() { const P = PropertiesService.getScriptProperties(); return { src: !!memberSrcId_(), stamp: P.getProperty('memberStamp') || '', at: P.getProperty('memberSyncAt') || '', rep: !!memberSheetId_(), repAt: P.getProperty('memberRepAt') || '', repN: +(P.getProperty('memberRepN') || 0) }; }
/* ---------------- 캠프 → 회원관리 보고 (10-31) ----------------
 * 5분마다(memberSyncTick) 이번 캠프의 참가 · 연회비 입금 확인을 회원관리 시트 「행사보고」 탭에 줄로 보냄. 회원관리는 그 줄을 읽어
 * 「참가이력」 · 「연회비」에 반영함(행사 앱은 회원관리 표를 직접 고치지 않음). 보낸 내용은 이 시트 「회원관리보고」에 남겨 두고, 바뀐 것만 다시 보냄.
 *  - 참가: 회원 번호가 있는 사람(교사 T · 외부인 X · 학생 S)만. 상태 = 참가 · 취소 요청 · 취소 · 빠짐(접수에서 지움)
 *  - 회비: 연회비가 붙은 사람의 입금이 확인되면(입금확인액 > 0) 그 연회비 금액 · 입금일. 확인을 지우면 「취소」로 다시 보냄.
 *  - 캠프에서 받은 연회비는 회원관리에 납부로 남아도 이 접수의 청구액에서 빼지 않음(recalc_ 가 이 표를 봄 → 차액 환불이 생기지 않게). */
const REP_SH = '회원관리보고', REP_HEAD = ['키', '종류', '대상', 'ID', '이름', '값', '보낸 때'];
const INBOX = '행사보고', INBOX_HEAD = ['보고ID', '보낸때', '보낸곳', '종류', '대상', 'ID', '이름', '값', '처리', '처리일', '처리메모'];
function memKey_(k) { let m = String(k || '').match(/^t_([TX]\d{4,})$/); if (m) return { t: '교사', id: m[1] }; m = String(k || '').match(/^(S\d{4,})$/); return m ? { t: '학생', id: m[1] } : null; }
function repSent_() {
  const o = {}; rows_(REP_SH).forEach(r => { const k = String(r['키'] || ''); if (k) o[k] = { kind: String(r['종류']), t: String(r['대상']), id: String(r['ID']), name: String(r['이름']), val: String(r['값'] || ''), at: String(r['보낸 때'] || ''), row: r._row }; });
  return o;
}
/** 캠프가 받은 연회비(회원관리에 보낸 것) — 참가자ID 목록. recalc_ 에서 이 사람은 회원관리에 납부로 보여도 연회비를 그대로 둠 */
function duesViaCamp_() { const o = {}; try { Object.values(repSent_()).forEach(x => { if (x.kind !== '회비') return; try { const v = JSON.parse(x.val); if (!v.취소 && v.참가자ID) o[v.참가자ID] = 1; } catch (e) { } }); } catch (e) { } return o; }
/* 12-22 사용자: 보호자(f…)로 접수했다가 학생으로 바뀐 사람도 「명단에 없는 학생」(x…)처럼 회원관리에 자동 등록 · 번호 연결.
 *  악기 · 권수 · 담당 교사 · 출생연도가 다 채워진 뒤에만 (「미정」이면 기다림) */
function newStuKey_(sb, k, p) {
  if (/^x\d/.test(k)) return true;
  if (!/^f\d/.test(k) || !['학생', '회원의 악기하는 자녀'].includes(String(p.type || '')) || ((sb.form || {}).fam || []).some(x => x && x.id === k)) return false;
  const i = (((sb.form || {}).info) || {})[k] || {}, has = v => { const t = String(v || '').trim(); return !!t && t !== '미정'; };
  return has(p.inst || i.inst) && has(i.prog) && has(i.teacher) && /^(19|20)\d\d$/.test(String(i.by || '').trim());
}
function repWant_() {
  const c = camp_(), ev = (c.base.name || CAMP_NAME) + ' (' + (c.base.id || CAMP_ID) + ')', yr = String(c.base.start || '').slice(0, 4), per = c.base.start + '~' + c.base.end, out = {};
  /* 12-04 사용자: 소속 없는 선생님이 「이름 클래스」로 접수하면 회원관리 학원에 그 클래스를 바로 등록 (원장 = 그 선생님 · 확인 필요) */
  const TS = teachers_().filter(t => !/대기|탈퇴|반려/.test(t.state)), tby = {}; TS.forEach(t => (tby[t.name] = tby[t.name] || []).push(t));
  loadSubs_().forEach(sb => { if (sb.fake || !sb.owner || sb.acad !== sb.owner + ' 클래스' || !sb.ppl.some(p => p.status !== '취소')) return;
    const L = tby[sb.owner] || []; if (L.length !== 1 || L[0].acads.includes(sb.acad)) return;
    out['새클래스|' + L[0].id] = { kind: '새 클래스', t: '교사', id: L[0].id, name: sb.owner, v: { 학원명: sb.acad, 교사ID: L[0].id, 이름: sb.owner, 접수번호: sb.no } }; });
  loadSubs_().forEach(sb => { if (sb.fake || sb.acad === GUEST_ACAD) return; (sb.ppl || []).forEach(p => {
    const k0 = p.id.slice(sb.no.length + 1);
    /* 12-01 사용자: 캠프에서 「명단에 없는 학생」으로 넣은 학생 → 회원관리 학생 명단에 「확인 필요」로 자동 추가 (회원관리가 같은 학원 · 같은 이름이면 건너뜀) */
    if (newStuKey_(sb, k0, p) && lnk_(sb, k0) === k0 && p.status !== '취소' && sb.acad && !/^(관계자|해외)/.test(sb.acad)) { const i = (((sb.form || {}).info) || {})[k0] || {}, ty = p.type || i.type || '';
      if (['학생', '회원의 악기하는 자녀'].includes(ty)) out['새학생|' + p.id] = { kind: '새 학생', t: '학생', id: '', name: p.name, v: { 학원: sb.acad, 이름: p.name, ...(i.nolnk ? { 다른학생: true } : {}), 전공: String(p.inst || i.inst || ''), 출생연도: String(i.by || ''), 성별: String(i.gender || ''), 담당교사: String(i.teacher || ''), 시작: String(i.start || ''), 권수: String(i.prog || ''), 접수번호: sb.no, 참가자ID: p.id } }; }
    const m = memKey_(lnk_(sb, k0)); if (!m) return;
    const st = p.status === '취소' ? '취소' : p.status === '취소요청' ? '취소 요청' : '참가', pk = '참가|' + m.t + '|' + m.id, cur = out[pk];
    if (!cur || (cur.v.상태 !== '참가' && st === '참가')) out[pk] = { kind: '참가', t: m.t, id: m.id, name: p.name, v: { 행사: ev, 년도: yr, 기간: per, 역할: p.type || '', 상태: st, 메모: sb.no + ' · ' + sb.acad } };
    if ((+p.dues || 0) > 0 && (+p.paidAmt || 0) > 0 && !(/^f\d/.test(k0) && (+p.paidAmt || 0) < (+p.fee || 0) + (+p.lesson || 0) + (+p.dues || 0) + (+p.room || 0))) out['회비|' + m.t + '|' + m.id] = { kind: '회비', t: m.t, id: m.id, name: p.name, v: { 행사: ev, 금액: +p.dues, 입금일: (p.rep && p.rep.ok) || today_(), 접수번호: sb.no, 참가자ID: p.id } };
  }); });
  return out;
}
/* 12-07 사용자: 「명단에 없는 학생」(x…)이 회원관리에 학생으로 들어가면 그 학생 번호(S…)를 접수에 저절로 이음 (관리자 「명단 학생으로 연결」과 같음)
 *  → 입금 확인되면 연회비가 회원관리 「납부 · 캠프」로 넘어감. 회원관리 「행사보고」 탭에서 이 캠프가 보낸 「새 학생」 줄 중 처리 = 완료 · 처리메모에 S… 가 있는 것
 *  (새로 만든 학생 「새 학생 S…」 · 같은 학원에 이미 있던 학생 「이미 명단에 있어요: S…」). 이미 이었거나 · 관리자가 연결을 풀었거나(noauto) · 취소된 사람 ·
 *  그 학생이 다른 접수에 이미 있으면 건너뜀. 5분마다(memberSyncTick) 돌고, 처음 돌 때 이미 들어간 학생들도 한꺼번에 이어짐 */
function newStuAutoLink_() {
  const mid = memberSheetId_(); if (!mid) return { skip: true };
  const ib = SpreadsheetApp.openById(mid).getSheetByName(INBOX); if (!ib || ib.getLastRow() < 2) return { n: 0 };
  const V = ib.getDataRange().getValues(), c = {}; V[0].forEach((h, i) => { c[String(h)] = i; });
  if ([ '보낸곳', '종류', '값', '처리', '처리메모' ].some(h => c[h] == null)) return { n: 0 };
  const from = '캠프 ' + (camp_().base.id || CAMP_ID), map = {};
  V.slice(1).forEach(r => { if (String(r[c['보낸곳']]) !== from || String(r[c['종류']]) !== '새 학생' || String(r[c['처리']]) !== '완료') return;
    const m = String(r[c['처리메모']] || '').match(/\b(S\d{4,})\b/); if (!m) return;
    let v = {}; try { v = JSON.parse(r[c['값']] || '{}'); } catch (e) { return; }
    if (v.참가자ID) map[String(v.참가자ID)] = m[1]; });   /* 같은 참가자가 여러 줄이면 나중 줄 */
  if (!Object.keys(map).length) return { n: 0 };
  const lock = lock_(), done = [], bad = [];
  try {
    const all = loadSubs_(), used = {};
    all.forEach(x => x.ppl.forEach(q => { if (q.status !== '정상' && q.status !== '취소요청') return; const k = lnk_(x, q.id.slice(x.no.length + 1)); if (/^S\d/.test(k)) used[k] = x.no; }));
    all.forEach(sb => {
      if (sb.fake) return; const add = [];
      sb.ppl.forEach(p => { const sid = map[p.id]; if (!sid || p.status === '취소') return; const k = p.id.slice(sb.no.length + 1);
        if (!newStuKey_(sb, k, p) || lnk_(sb, k) !== k || ((((sb.form || {}).info) || {})[k] || {}).noauto || used[sid]) return;
        add.push({ k, sid, p }); });
      if (!add.length) return;
      const F = sb.form = sb.form || {}, keep = JSON.stringify(F.link || null); F.link = F.link || {}; add.forEach(x => { F.link[x.k] = x.sid; });
      try { recalc_(sb); writeSub_(sb); add.forEach(x => { used[x.sid] = sb.no; done.push(x.p.id + ' ' + x.p.name + ' → ' + x.sid); }); }
      catch (e) { const o = JSON.parse(keep); if (o) F.link = o; else delete F.link; bad.push(sb.no + ' ' + String(e.message || e).slice(0, 80)); }
    });
  } finally { lock.releaseLock(); }
  if (done.length) log_('회원관리 연동', '새 학생 자동 연결', done.length + '명 · ' + done.join(', ').slice(0, 900));
  if (bad.length) log_('회원관리 연동', '새 학생 자동 연결 못 함', bad.join(' / ').slice(0, 900));
  return { n: done.length, done, bad };
}
function memberReport_() {
  const mid = memberSheetId_(); if (!mid) return { skip: true };
  const lock = lock_();
  try {
    const want = repWant_(), sent = repSent_(), send = [];
    Object.keys(want).forEach(k => { const w = want[k], val = JSON.stringify(w.v); if (!sent[k] || sent[k].val !== val) send.push({ k, kind: w.kind, t: w.t, id: w.id, name: w.name, val }); });
    Object.keys(sent).forEach(k => { if (want[k]) return; const x = sent[k]; let v = {}; try { v = JSON.parse(x.val); } catch (e) { }
      if (x.kind === '회비') { if (v.취소) return; v.취소 = true; } else if (x.kind === '새 학생' || x.kind === '새 클래스') return; else { if (v.상태 === '빠짐') return; v.상태 = '빠짐'; }   /* 새 학생은 접수에서 빠져도 명단은 그대로 (다시 보내지 않음) */
      send.push({ k, kind: x.kind, t: x.t, id: x.id, name: x.name, val: JSON.stringify(v) }); });
    if (!send.length) return { n: 0 };
    const at = stamp_(), from = '캠프 ' + (camp_().base.id || CAMP_ID);
    const mf = SpreadsheetApp.openById(mid); let ib = mf.getSheetByName(INBOX);
    if (!ib) { ib = mf.insertSheet(INBOX); ib.getRange(1, 1, 1, INBOX_HEAD.length).setValues([INBOX_HEAD]).setFontWeight('bold').setBackground('#e9eef0'); ib.setFrozenRows(1); }
    const rows = send.map((x, i) => ['R' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + String(Math.floor(Math.random() * 900) + 100) + String(i).padStart(3, '0'), at, from, x.kind, x.t, x.id, x.name, x.val, '', '', '']);
    ib.getRange(ib.getLastRow() + 1, 1, rows.length, INBOX_HEAD.length).setNumberFormat('@').setValues(rows);
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(REP_SH);
    if (!sh) { sh = ss.insertSheet(REP_SH); sh.getRange(1, 1, 1, REP_HEAD.length).setValues([REP_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); }
    const add = [];
    send.forEach(x => { const r = [x.k, x.kind, x.t, x.id, x.name, x.val, at]; if (sent[x.k]) sh.getRange(sent[x.k].row, 1, 1, REP_HEAD.length).setNumberFormat('@').setValues([r]); else add.push(r); });
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, REP_HEAD.length).setNumberFormat('@').setValues(add);
    const P = PropertiesService.getScriptProperties(); P.setProperty('memberRepAt', at); P.setProperty('memberRepN', String(Object.keys(want).length));
    log_('회원관리 보고', '보냄', send.length + '줄 (참가 ' + send.filter(x => x.kind === '참가').length + ' · 회비 ' + send.filter(x => x.kind === '회비').length + ' · 새 학생 ' + send.filter(x => x.kind === '새 학생').length + ' · 새 클래스 ' + send.filter(x => x.kind === '새 클래스').length + ')');
    return { n: send.length };
  } finally { lock.releaseLock(); }
}
/** 설정 › 회원 명단: 명단_교사 · 명단_학생 전체 + 이번 캠프 접수 여부 (취소 뺌). 휴대전화 · 생일 같은 건 보내지 않음 */
function memberData(token) {
  const a = adm_(token); if (!a.sup && !a.perms.mem) throw new Error('회원 명단을 볼 권한이 없어요.');
  const on = {}; loadSubs_().forEach(sb => sb.ppl.forEach(p => { if (p.status === '취소') return; const k = p.id.slice(sb.no.length + 1); on[k] = on[k] || { no: sb.no, type: p.type || '', acad: sb.acad }; }));
  const T = teachers_().map(t => ({ id: t.id, name: t.name, acad: t.acads.join(', '), inst: t.inst, role: t.role, state: t.state, on: on['t_' + t.id] || null }));
  const S_ = rows_(SH.S).filter(r => r['ID']).map(r => ({ id: String(r['ID']), name: String(r['이름']), acad: String(r['학원'] || ''), inst: String(r['악기'] || ''), teacher: String(r['담당 교사'] || ''), on: on[String(r['ID'])] || null }));
  return { teachers: T, students: S_, sync: memberInfo_() };
}
/* ---------------- 테스트용 가상 접수 (총관리자 · 캠프 설정 맨 아래 버튼) ----------------
 * 「가상○○스즈키」 학원으로 교사 · 학생 접수를 만듦. 이름은 무작위 조합(실제 회원 아님) · 입금 전 · 연회비 없음. sb.fake = true
 * 지우기: fake 표시가 있는 접수와 그 참가자 줄만 지움 (진짜 접수는 건드리지 않음) */
function devFakeSubs(token, nT, nS) {
  const a = adm_(token); needSup_(a);
  nT = Math.max(0, Math.min(200, +nT || 0)); nS = Math.max(0, Math.min(600, +nS || 0));
  const NA = ['하늘', '바다', '숲', '별', '달', '구름', '나무', '강', '산', '들', '해', '빛', '꽃', '봄', '솔', '샘', '물', '돌', '길', '섬'];
  const per = 3, nA = Math.max(1, Math.ceil(nT / per));
  let seed = Date.now() % 2147483647; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647; const pick = L => L[Math.floor(rnd() * L.length)];
  const SUR = '김이박최정강조윤장임한오서신권황안송류전홍고문양손배'.split(''), G = '가나다라마바사아자서민지수현준윤하은도예시유채소연태주우진건희아린결온솔별빛봄'.split('');
  const used = {}; const nm = () => { for (let i = 0; i < 500; i++) { const n = pick(SUR) + pick(G) + pick(G); if (!used[n]) { used[n] = 1; return n; } } return '가상' + Date.now(); };
  const INST = ['바이올린', '바이올린', '바이올린', '첼로', '플루트'];
  const PROG = { 바이올린: ['Pre-Twinkle', '1권A 작은별 변주곡 ~ 무궁동', '1권B 알레그레토 ~', '2권A ~ 헨델 부레', '2권B 두 사람의 척탄병 ~', '3권', '4권A ~ 자이츠 5번 3악장', '4권B 비발디 협주곡 가단조 ~', '5권', '6권', '7권', '8권 전체', '9권', '10권 이상'], 첼로: ['1권', '2권', '3권', '4권', '5권', '6권 이상'], 플루트: ['1권', '2권', '3권', '4권 이상'] };
  const prof = profs_().filter(p => p.on && p.lesson);
  const lock = lock_(); const made = [];
  try {
    const all = loadSubs_(); let n = all.reduce((m, x) => Math.max(m, +String(x.no).split('-')[1] || 0), 0);
    let tLeft = nT, sLeft = nS;
    for (let ai = 0; ai < nA; ai++) {
      const acad = '가상' + NA[ai % NA.length] + (ai >= NA.length ? Math.floor(ai / NA.length) + 1 : '') + '스즈키';
      const tc = Math.min(per, tLeft), sc = ai === nA - 1 ? sLeft : Math.min(sLeft, Math.ceil(nS / nA)); tLeft -= tc; sLeft -= sc;
      if (!tc && !sc) continue;
      n++; const no = camp_().base.id + '-' + String(n).padStart(3, '0'), at = stamp_();
      const info = {}, picked = {}, ppl = [];
      const T = []; for (let k = 0; k < Math.max(1, tc); k++) T.push({ n: nm(), inst: k === 0 ? '바이올린' : pick(INST) });
      if (tc) T.forEach((t, k) => { const key = 't_fk' + n + '_' + k; picked[key] = true; info[key] = { type: '교사', gender: rnd() < .8 ? '여' : '남', concert: '없음' };
        ppl.push({ id: no + '_' + key, name: t.n, kind: '교사', type: '교사', inst: t.inst, status: '정상', addAt: at, batch: 1 }); });
      for (let k = 0; k < sc; k++) { const t = T[k % T.length], key = 'fk' + n + '_' + k, P = PROG[t.inst] || PROG['바이올린'];
        const pp = prof.filter(p => p.inst === t.inst).map(p => p.name), les = pp.length && rnd() < .45 ? 1 + Math.floor(rnd() * 3) : 0;
        picked[key] = true; info[key] = { type: '학생', gender: rnd() < .5 ? '여' : '남', by: String(2012 + Math.floor(rnd() * 9)), teacher: t.n, prog: pick(P), lessons: les, p1: les ? pick(pp) : '', p2: les && rnd() < .5 ? pick(pp) : '', concert: rnd() < .25 ? '오후' : '없음' };
        ppl.push({ id: no + '_' + key, name: nm(), kind: '학생', type: '학생', inst: t.inst, status: '정상', addAt: at, batch: 1 }); }
      const sb = { no, acad, owner: T[0].n, fake: true, createdAt: at, date: at.slice(0, 10), email: '', rev: 1, form: { ri: 0, picked, info, extra: [], fam: [], room: {}, join: {}, ens: { on: false } }, ppl };
      sb.ppl.forEach(p => { p.pay = '전'; p.paidAmt = 0; });
      recalc_(sb); sb.ppl.forEach(p => p.dues = 0);   /* 가상 회원은 연회비 없음 */
      writeSub_(sb, true); made.push(no);
    }
    log_(a.name, '가상 접수 만듦', made.join(', '));
  } finally { lock.releaseLock(); }
  return { ok: true, made, adm: adminData(token) };
}
/** STG 예시 (11-14): 가상 접수(fake)에 방 요청 예시를 넣음 — 일반 방 요청(rnote) 절반쯤 · 가족방이 있으면 가족방 요청(rreq) 절반쯤. 진짜 접수는 건드리지 않음 */
function devFakeRoomReq(token) {
  const a = adm_(token); needSup_(a);
  let seed = Date.now() % 2147483647; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647; const pick = L => L[Math.floor(rnd() * L.length)];
  const GEN = ['{A}와 같은 층으로 붙여 주세요', '침대방 꼭 부탁드려요. 저학년이 많아요', '남학생 3명은 남학생끼리 방 주세요', '{A} 선생님들과 옆방이면 좋겠어요', '선생님 방은 학생 방 가까이 반드시 붙여 주세요',
    '엘리베이터 가까운 낮은 층이면 좋겠어요', '조용한 방 부탁드립니다', '작년처럼 {A}와 같이 쓰고 싶어요', '여학생 방은 온돌방이면 좋겠어요', '{A}와 꼭 같은 층 부탁드려요. 연습을 같이 해요'];
  const FAM = ['아기 침대 꼭 필요해요', '{A} 가족과 같은 층이면 좋겠어요', '할머니가 다리가 불편하셔서 낮은 층 반드시 부탁드려요', '침대방 원해요', '유모차 때문에 엘리베이터 가까운 방이면 좋겠어요',
    '15개월 아기가 있어서 조용한 방 부탁드려요', '{A} 가족과 옆방 꼭 부탁드려요', '온돌방이면 좋겠어요'];
  const lock = lock_(); let nG = 0, nF = 0;
  try {
    const all = loadSubs_(), fk = all.filter(sb => sb.fake && sb.ppl.some(p => p.status !== '취소'));
    if (!fk.length) return { ok: false, msg: '가상 접수가 없어요. 설정 › 시험 도구에서 「여름캠프 규모로 가상 접수」를 먼저 만들어 주세요 (가족방도 같이 생겨요).' };
    const acads = [...new Set(fk.map(sb => sb.acad))];
    const other = me => { const L = acads.filter(x => x !== me); return L.length ? pick(L) : me; };
    fk.forEach(sb => {
      const f = sb.form = sb.form || {}; let ch = false;
      if (rnd() < 0.55) { f.rnote = pick(GEN).replace('{A}', other(sb.acad)); nG++; ch = true; }
      const rooms = Object.keys(f.room || {}).filter(k => f.room[k]);
      if (rooms.length) { f.rreq = f.rreq || {}; rooms.forEach(k => { if (rnd() < 0.6) { f.rreq[k] = pick(FAM).replace('{A}', other(sb.acad)); nF++; ch = true; } }); }
      if (ch) { sb.rev = (+sb.rev || 0) + 1; recalc_(sb); writeSubRow_(sb, false); }
    });
    log_(a.name, '방 요청 예시 넣음', '일반 ' + nG + ' · 가족방 ' + nF);
  } finally { lock.releaseLock(); }
  return { ok: true, nG, nF, adm: adminData(token) };
}
function devFakeClear(token) {
  const a = adm_(token); needSup_(a);
  const lock = lock_(); let k = 0;
  try {
    const fk = loadSubs_().filter(sb => sb.fake).map(sb => sb.no); if (!fk.length) return { ok: true, n: 0, adm: adminData(token) };
    const ss = SpreadsheetApp.getActive();
    [[SH.SUB, '접수번호'], [SH.P, '접수번호']].forEach(([name, col]) => { const sh = ss.getSheetByName(name); rows_(name).filter(r => fk.includes(String(r[col]))).map(r => r._row).sort((x, y) => y - x).forEach(r => { sh.deleteRow(r); k++; }); });
    log_(a.name, '가상 접수 지움', fk.join(', '));
  } finally { lock.releaseLock(); }
  return { ok: true, n: k, adm: adminData(token) };
}
/** 여름캠프 규모 가상 접수 (11-03, STG 시험용): 2026 여름캠프 입금확인 자료의 학원 수 · 학원별 인원 · 비율을 따라
 *  가상 학원 68곳 · 약 530명(교사 23% · 학생 59% · 가족 18%)을 만듦. 악기 · 진도 · 음악회 · 레슨 · 마스터클래스 · 가족방 · 차수 · 입금(확인 · 신고 · 전) · 취소를 섞음.
 *  모두 가상 표시(sb.fake · sb.summer) → 「가상 접수 모두 지우기」로 지움. 이름은 무작위(실제 회원 아님) */
function devSummer(token) {
  const a = adm_(token); needSup_(a);
  if (!String(setting_('테스트 로그인') || '').trim()) throw new Error('여름캠프 규모 가상 접수는 STG(설정 「테스트 로그인」이 있는 곳)에서만 만들 수 있어요.');
  if (loadSubs_().some(sb => sb.summer)) throw new Error('여름캠프 규모 가상 접수가 이미 있어요. 「가상 접수 모두 지우기」 뒤 다시 만들어 주세요.');
  const SIZES = [54, 42, 30, 25, 22, 22, 18, 18, 13, 13, 13, 13, 12, 12, 12, 11, 9, 9, 9, 9, 9, 8, 8, 8, 7, 7, 7, 6, 6, 6, 6, 6, 5, 5, 5, 4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  const NA = ['하늘', '바다', '숲', '별', '달', '구름', '나무', '강', '산', '들', '해', '빛', '꽃', '봄', '솔', '샘', '물', '돌', '길', '섬', '노을', '바람', '이슬', '여름'];
  let seed = 20260704; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = L => L[Math.floor(rnd() * L.length)];
  const SUR = '김이박최정강조윤장임한오서신권황안송류전홍고문양손배'.split(''), G = '가나다라마바사아자서민지수현준윤하은도예시유채소연태주우진건희아린결온솔별빛봄'.split('');
  const used = {}; const nm = () => { for (let i = 0; i < 800; i++) { const n = pick(SUR) + pick(G) + pick(G); if (!used[n]) { used[n] = 1; return n; } } return '가상' + Math.floor(rnd() * 1e6); };
  const PROG = { 바이올린: ['Pre-Twinkle', '1권A 작은별 변주곡 ~ 무궁동', '1권B 알레그레토 ~', '2권A ~ 헨델 부레', '2권B 두 사람의 척탄병 ~', '3권', '4권A ~ 자이츠 5번 3악장', '4권B 비발디 협주곡 가단조 ~', '4권A ~ 자이츠 5번 3악장', '5권', '6권', '7권', '8권 전체', '10권 이상'], 첼로: ['1권', '2권', '3권', '4권', '5권', '6권'], 플루트: ['1권', '2권', '3권', '4권'] };
  const instOf = () => { const r = rnd(); return r < .8 ? '바이올린' : r < .95 ? '첼로' : '플루트'; };
  const prof = profs_().filter(p => p.on && p.lesson), mcs = mcList_(), C = camp_(), nR = (C.rounds || []).length || 1;
  const days = ['2026-10-0', '2026-10-1', '2026-10-2'], dt = () => { const d = 1 + Math.floor(rnd() * 31); return d <= 31 ? '2026-10-' + String(d).padStart(2, '0') : '2026-11-01'; };
  const chg = p => (+p.fee || 0) + (+p.lesson || 0) + (+p.dues || 0) + (+p.room || 0);
  const lock = lock_(); const made = [], conf = {}; let nPeople = 0;
  try {
    const all = loadSubs_(); let n = all.reduce((m, x) => Math.max(m, +String(x.no).split('-')[1] || 0), 0);
    SIZES.forEach((N, ai) => {
      const acad = '가상' + NA[ai % NA.length] + (ai >= NA.length ? String(Math.floor(ai / NA.length) + 1) : '') + '스즈키';
      const tN = Math.max(1, Math.round(N * .23)), fN = N >= 4 ? Math.round(N * .18) : 0, sN = Math.max(0, N - tN - fN);
      const T = []; for (let k = 0; k < tN; k++) T.push({ name: nm(), inst: k === 0 ? '바이올린' : instOf(), type: rnd() < .17 ? '연수생' : '교사' });
      /* 교사마다 한 접수: 그 교사 + 맡은 학생 + 그 학생 가족 */
      const groups = T.map(t => ({ t, st: [] })); for (let k = 0; k < sN; k++) groups[k % groups.length].st.push(k);
      let famLeft = fN;
      groups.forEach((g, gi) => {
        n++; const no = C.base.id + '-' + String(n).padStart(3, '0'), date = dt(), at = date + ' ' + String(9 + Math.floor(rnd() * 12)).padStart(2, '0') + ':' + String(Math.floor(rnd() * 60)).padStart(2, '0') + ':00';
        const info = {}, picked = {}, ppl = [], fam = [], room = {};
        const tk = 't_sm' + n; picked[tk] = true; info[tk] = { type: g.t.type, gender: rnd() < .85 ? '여' : '남', concert: '없음', inst: g.t.inst };
        ppl.push({ id: no + '_' + tk, name: g.t.name, kind: '교사', type: g.t.type, inst: g.t.inst, status: '정상', addAt: at, batch: 1 });
        g.st.forEach((k, j) => {
          const key = 'sm' + n + '_' + j, inst = rnd() < .7 ? g.t.inst : instOf(), pp = prof.filter(p => p.inst === inst).map(p => p.name);
          const les = pp.length && rnd() < .1 ? 1 + Math.floor(rnd() * 3) : 0, cr = rnd(), con = cr < .6 ? '오후' : cr < .64 ? '이브닝' : cr < .68 ? '트와일라잇' : '없음';
          picked[key] = true; info[key] = { type: '학생', gender: rnd() < .55 ? '여' : '남', by: String(2012 + Math.floor(rnd() * 10)), teacher: g.t.name, prog: pick(PROG[inst] || PROG['바이올린']), lessons: les, p1: les ? pick(pp) : '', p2: les && rnd() < .4 ? pick(pp) : '', mc: inst === '바이올린' && mcs.length && rnd() < .04 ? [pick(mcs).n] : [], concert: con, inst };
          const sname = nm(); ppl.push({ id: no + '_' + key, name: sname, kind: '학생', type: '학생', inst, status: '정상', addAt: at, batch: 1 });
          /* 가족: 학생 하나에 보호자(+동반가족 · 아기), 절반은 가족방 */
          if (famLeft > 0 && rnd() < .5) { const sur = sname[0], list = [['회원의 첫번째 보호자', sur + pick(G) + pick(G)]];
            if (famLeft > 1 && rnd() < .35) list.push(['회원의 그외 악기 안하는 동반가족', sur + pick(G) + pick(G)]);
            if (famLeft > 2 && rnd() < .05) list.push(['동반가족 중 15개월 미만', sur + pick(G) + pick(G)]);
            list.forEach(([type, fname], fi) => { const fk = 'fs' + n + '_' + j + '_' + fi; fam.push({ id: fk, type, name: fname, link: key }); info[fk] = { type, gender: fi === 0 ? '여' : pick(['여', '남']) };
              ppl.push({ id: no + '_' + fk, name: fname, kind: '가족', type, inst: '', status: '정상', addAt: at, batch: 1 }); famLeft--; });
            if (rnd() < .5) room[key] = true; }
        });
        const ri = rnd() < .87 ? 0 : rnd() < .75 ? Math.min(1, nR - 1) : Math.min(2, nR - 1);
        const sb = { no, acad, owner: g.t.name, fake: true, summer: true, createdAt: at, date, email: '', rev: 1, ppl, form: { ri, picked, info, extra: [], fam, room, join: {}, ens: { on: false } } };
        sb.ppl.forEach(p => { p.pay = '전'; p.paidAmt = 0; });
        recalc_(sb); sb.ppl.forEach(p => { if (p.kind !== '가족') p.dues = 0; });   /* 가상 회원은 연회비 없음 */
        /* 취소 4% (입금 전) */
        sb.ppl.forEach(p => { if (p.kind === '학생' && rnd() < .04) { p.status = '취소'; p.cxAt = at; } });
        recalc_(sb); sb.ppl.forEach(p => { if (p.kind !== '가족') p.dues = 0; });
        const live = sb.ppl.filter(p => p.status === '정상'), pr = rnd(), who = rnd() < .5 ? g.t.name : acad, rdate = date;
        if (pr < .8 && live.length) { const rows = {}; let sum = 0; live.forEach(p => { rows[p.id] = { name: who, date: rdate, a: chg(p) }; sum += chg(p); });
          const r = { id: 'R' + (Date.now() + Math.floor(rnd() * 1e6)).toString(36) + n, name: who, date: rdate, amt: sum, memo: '', ids: live.map(p => p.id), rows }; live.forEach(p => { p.pay = '신고'; p.rep = r; });
          if (pr < .65) live.forEach(p => conf[p.id] = [rdate, chg(p), '가상 (여름 규모)']); }
        writeSub_(sb, true); made.push(no); nPeople += sb.ppl.length;
      });
    });
    /* 입금 확인은 한 번에 씀 */
    const sh = SpreadsheetApp.getActive().getSheetByName(SH.P), R = rows_(SH.P), c0 = P_HEAD.indexOf(ADMIN_COLS[0]) + 1, ci = P_HEAD.indexOf('입금 상태') + 1;
    if (R.length) { const last = R[R.length - 1]._row, A = sh.getRange(2, c0, last - 1, 3).getValues(), B = ci > 0 ? sh.getRange(2, ci, last - 1, 1).getValues() : null;
      R.forEach(r => { const v = conf[String(r['참가자ID'])]; if (!v) return; A[r._row - 2] = v; if (B) B[r._row - 2] = ['확인']; });
      sh.getRange(2, c0, last - 1, 3).setValues(A); if (B) sh.getRange(2, ci, last - 1, 1).setValues(B); }
    const subs = loadSubs_(); subs.filter(x => x.summer).forEach(x => writeSubRow_(x));
    log_(a.name, '여름캠프 규모 가상 접수', made.length + '건 · ' + nPeople + '명');
  } finally { lock.releaseLock(); }
  return { ok: true, made, n: nPeople, adm: adminData(token) };
}
/** 가상스즈키 연습 접수 30건 (11-01, STG 연습용): 회원관리에서 만든 「가상스즈키」 명단으로 회원 접수 22 · 비회원 5 · 관계자 3.
 *  입금 신고 · 확인 · 부족 · 과납 · 취소 · 환불 · 이름 다름 · 날짜 다름 · 나눠 입금 · 신고 없는 입금 등을 섞고, 맞춰 볼 통장 내역을 새 구글시트로 만듦 */
const VACAD = '가상스즈키';
function devScenario(token) {
  const a = adm_(token); needSup_(a);
  if (!String(setting_('테스트 로그인') || '').trim()) throw new Error('연습 접수는 STG(설정 「테스트 로그인」이 있는 곳)에서만 만들 수 있어요.');
  const T = rows_(SH.T).filter(r => String(r['소속 학원'] || '').split(',').map(s => s.trim()).includes(VACAD)).sort((x, y) => String(x['ID']).localeCompare(String(y['ID'])));
  const ST = rows_(SH.S).filter(r => String(r['학원']) === VACAD).sort((x, y) => String(x['ID']).localeCompare(String(y['ID'])));
  if (T.length < 6 || ST.length < 60) throw new Error('캠프 명단에 가상스즈키가 아직 없어요 (교사 ' + T.length + ' · 학생 ' + ST.length + '). 회원관리 STG 「설정 › 가상스즈키 만들기」 뒤 「회원 명단 › 회원관리에서 지금 가져오기」를 눌러 주세요.');
  if (loadSubs_().some(sb => sb.vscen)) throw new Error('가상스즈키 연습 접수가 이미 있어요. 「가상 접수 모두 지우기」 뒤 다시 만들어 주세요.');
  const ok = setting_('접수 가능 학원'); if (ok !== '전체' && ok.split(',').map(s => s.trim()).indexOf(VACAD) < 0) { const sh = SpreadsheetApp.getActive().getSheetByName('설정'), r = rows_('설정').find(x => String(x['항목']) === '접수 가능 학원'); if (r) sh.getRange(r._row, 2).setValues([[ok ? ok + ', ' + VACAD : VACAD]]); }
  const PROG = { 바이올린: ['1권A 작은별 변주곡 ~ 무궁동', '2권A ~ 헨델 부레', '3권', '4권A ~ 자이츠 5번 3악장', '5권'], 첼로: ['1권', '2권', '3권'], 플루트: ['1권', '2권', '3권'] };
  const prof = profs_().filter(p => p.on && p.lesson), mcs = mcList_();
  const at = stamp_(), C = camp_(), ri = curRound_(C), bank = [], made = [], conf = [];
  const tN = i => String(T[i]['이름']), tid = i => 't_' + String(T[i]['ID']);
  const lock = lock_();
  try {
    const all = loadSubs_(); let n = all.reduce((m, x) => Math.max(m, +String(x.no).split('-')[1] || 0), 0);
    const mk = (acad, owner, list, extra) => {
      n++; const no = C.base.id + '-' + String(n).padStart(3, '0'), info = {}, picked = {}, ppl = [], fam = [], room = {};
      list.forEach((x, j) => {
        const key = x.key, inst = x.inst || '';
        info[key] = Object.assign({ type: x.type, gender: x.g || (j % 2 ? '남' : '여'), by: x.by || '', teacher: x.teacher || '', prog: x.prog || '', lessons: x.les || 0, p1: '', p2: '', mc: x.mc || [], concert: '없음', inst }, x.info || {});
        if (x.les) { const pp = prof.filter(p => p.inst === (inst || '바이올린')); info[key].p1 = pp.length ? pp[0].name : ''; if (!pp.length) info[key].lessons = 0; }
        if (x.fam) fam.push({ id: key, type: x.type, name: x.name, link: x.fam }); else picked[key] = true;
        if (x.room) room[key] = true;
        ppl.push({ id: no + '_' + key, name: x.name, dtag: '', inst, kind: x.fam ? '가족' : (/^t_|^me_/.test(key) ? '교사' : '학생'), type: x.type, status: '정상', pay: '전', paidAmt: 0, batch: 1, addAt: at });
      });
      const sb = Object.assign({ no, acad, owner, vscen: true, fake: true, createdAt: at, date: at.slice(0, 10), rev: 1, ppl, form: { ri, picked, info, extra: [], fam, room, join: {}, ens: { on: false } } }, extra || {});
      recalc_(sb); return sb;
    };
    const chg = p => (+p.fee || 0) + (+p.lesson || 0) + (+p.dues || 0) + (+p.room || 0);
    const rep = (sb, ps, name, date, adj) => { const rows = {}; let sum = 0; ps.forEach((p, j) => { const v = chg(p) + (j === 0 ? (adj || 0) : 0); rows[p.id] = { name, date, a: v }; sum += v; });
      const r = { id: 'R' + (Date.now() + Math.floor(Math.random() * 1e6)).toString(36), name, date, amt: sum, memo: adj ? (adj < 0 ? '일부만 먼저 보냄 (가상)' : '더 보냄 (가상)') : '', ids: ps.map(p => p.id), rows };
      ps.forEach(p => { p.pay = '신고'; p.rep = r; }); return sum; };
    const dep = (date, time, who, amt) => bank.push([date + ' ' + time + ':00', who, '', amt]);
    const out = (date, time, who, amt) => bank.push([date + ' ' + time + ':00', who, amt, '']);
    const S = i => { const r = ST[i]; return { key: String(r['ID']), name: String(r['이름']), type: '학생', inst: String(r['악기'] || '바이올린'), by: String(r['출생연도'] || '2015'), teacher: String(r['담당 교사'] || ''), prog: (PROG[String(r['악기'])] || PROG['바이올린'])[i % 3] }; };
    const Ss = (a0, a1) => { const L = []; for (let i = a0; i <= a1; i++) L.push(S(i)); return L; };
    const TT = (i, type) => ({ key: tid(i), name: tN(i), type: type || '교사', inst: String(T[i]['악기'] || '바이올린') });
    const save = (sb, note) => { writeSub_(sb, true); all.push(sb); made.push(sb.no + ' ' + note); return sb; };
    const live = sb => sb.ppl.filter(p => p.status !== '취소');
    let sb, s;
    // 1 원장 + 6명: 신고 → 통장 같음 → 캠프 확인까지 끝
    sb = mk(VACAD, tN(0), [TT(0)].concat(Ss(0, 5))); s = rep(sb, sb.ppl, VACAD, '2026-10-05'); dep('2026-10-05', '10:12', VACAD, s); save(sb, '신고 · 입금 · 확인 끝'); sb.ppl.forEach(p => conf.push([p.id, '2026-10-05', chg(p)]));
    // 2 서이든 + 4명: 신고 · 입금 같음 · 확인 전
    sb = mk(VACAD, tN(1), [TT(1)].concat(Ss(6, 9))); s = rep(sb, sb.ppl, tN(1), '2026-10-06'); dep('2026-10-06', '14:30', tN(1), s); save(sb, '신고 · 입금 같음 · 확인 전');
    // 3 문하율(첼로) + 3명: 같은 날 학생회비 2명(회원관리 신고 10-08)과 같이 입금
    sb = mk(VACAD, tN(2), [TT(2)].concat(Ss(10, 12))); s = rep(sb, sb.ppl, tN(2), '2026-10-08'); dep('2026-10-08', '09:41', tN(2), s + 60000); save(sb, '캠프 + 학생회비 2명 섞어 입금');
    // 4 배시온(플루트, 교사 회비 미납 → 교사 회비 같이 청구) + 2명
    sb = mk(VACAD, tN(3), [TT(3)].concat(Ss(13, 14))); s = rep(sb, sb.ppl, tN(3), '2026-10-10'); dep('2026-10-10', '11:05', tN(3), s); save(sb, '교사 회비 포함 청구');
    // 5 윤채아 10명 신청 · 5명 신고 · 6명분 입금
    sb = mk(VACAD, tN(4), Ss(15, 24)); s = rep(sb, sb.ppl.slice(0, 5), tN(4), '2026-10-12'); dep('2026-10-12', '16:20', tN(4), s + chg(sb.ppl[5])); save(sb, '10명 · 5명 신고 · 6명분 입금');
    // 6 원장: 학생 2 + 가족(보호자 · 동반가족 · 15개월 미만) + 가족방, 보호자 이름으로 신고 · 입금
    const k25 = String(ST[25]['ID']);
    sb = mk(VACAD, tN(0), Ss(25, 26).map((x, j) => j === 0 ? Object.assign(x, { room: true }) : x).concat([{ key: 'fv1', name: '가부모', type: '회원의 첫번째 보호자', fam: k25 }, { key: 'fv2', name: '가동생', type: '회원의 그외 악기 안하는 동반가족', fam: k25 }, { key: 'fv3', name: '가아기', type: '동반가족 중 15개월 미만', fam: k25 }]));
    s = rep(sb, sb.ppl, '가부모', '2026-10-14'); dep('2026-10-14', '20:03', '가부모', s); save(sb, '가족 · 가족방 · 보호자 이름 입금');
    // 7 서이든: 개인레슨 3번 + 마스터클래스
    sb = mk(VACAD, tN(1), [Object.assign(S(27), { les: 3, mc: mcs.length ? [mcs[0].n] : [] })]); s = rep(sb, sb.ppl, tN(1), '2026-10-15'); dep('2026-10-15', '13:15', tN(1), s); save(sb, '레슨 · 마스터클래스');
    // 8 문하율: 부족 신고(5만 원 덜)
    sb = mk(VACAD, tN(2), [S(28)]); s = rep(sb, sb.ppl, tN(2), '2026-10-16', -50000); dep('2026-10-16', '10:00', tN(2), s); save(sb, '부족 입금');
    // 9 오다인(연수생) 본인: 신고 · 입금 · 확인
    sb = mk(VACAD, tN(5), [TT(5, '연수생')]); s = rep(sb, sb.ppl, tN(5), '2026-10-17'); dep('2026-10-17', '12:40', tN(5), s); save(sb, '연수생 · 확인 끝'); sb.ppl.forEach(p => conf.push([p.id, '2026-10-17', chg(p)]));
    // 10 윤채아: 과납(2만 원 더)
    sb = mk(VACAD, tN(4), Ss(29, 30)); s = rep(sb, sb.ppl, tN(4), '2026-10-18', 20000); dep('2026-10-18', '15:55', tN(4), s); save(sb, '과납');
    // 11 원장: 신고 없이 학원 이름으로 입금 (주인 모르는 입금)
    sb = mk(VACAD, tN(0), Ss(31, 33)); dep('2026-10-19', '09:20', VACAD, live(sb).reduce((t, p) => t + chg(p), 0)); save(sb, '신고 없이 입금');
    // 12 서이든: 신고일 10-20, 통장은 10-21
    sb = mk(VACAD, tN(1), [S(34)]); s = rep(sb, sb.ppl, tN(1), '2026-10-20'); dep('2026-10-21', '08:30', tN(1), s); save(sb, '신고일과 입금일 다름');
    // 13 문하율: 신고 입금자명 「하율맘」, 통장에는 「김하율」
    sb = mk(VACAD, tN(2), Ss(35, 36)); s = rep(sb, sb.ppl, '하율맘', '2026-10-21'); dep('2026-10-21', '19:10', '김하율', s); save(sb, '입금자명 다름');
    // 14 배시온: 캠프에서 확인했는데 통장에 없음
    sb = mk(VACAD, tN(3), [S(37)]); s = rep(sb, sb.ppl, tN(3), '2026-10-22'); save(sb, '확인됐는데 통장 없음'); sb.ppl.forEach(p => conf.push([p.id, '2026-10-22', chg(p)]));
    // 15 윤채아: 1명은 입금 전 취소, 1명 신고 · 입금
    sb = mk(VACAD, tN(4), Ss(38, 39)); sb.ppl[1].status = '취소'; sb.ppl[1].cxAt = at; recalc_(sb); s = rep(sb, [sb.ppl[0]], tN(4), '2026-10-22'); dep('2026-10-22', '17:45', tN(4), s); save(sb, '1명 입금 전 취소');
    // 16 원장: 입금 · 확인 뒤 취소 요청 (환불 대기)
    sb = mk(VACAD, tN(0), [S(40)]); s = rep(sb, sb.ppl, VACAD, '2026-10-23'); dep('2026-10-23', '10:50', VACAD, s); sb.ppl[0].status = '취소요청'; sb.ppl[0].cxAt = at; sb.ppl[0].cxWhy = '독감 (가상)'; save(sb, '입금 뒤 취소 요청'); conf.push([sb.ppl[0].id, '2026-10-23', s]);
    cxRow_(sb, sb.ppl[0], '독감 (가상)', s, '');
    // 17 서이든: 입금 · 확인 뒤 취소 · 환불 끝 (통장 출금)
    sb = mk(VACAD, tN(1), [S(41)]); s = rep(sb, sb.ppl, tN(1), '2026-10-24'); dep('2026-10-24', '11:11', tN(1), s); const rf = Math.round(s * 0.9 / 1000) * 1000;
    sb.ppl[0].status = '취소'; sb.ppl[0].refund = { amt: rf, okAt: '2026-10-27', date: '2026-10-28' }; save(sb, '취소 · 환불 끝'); conf.push([sb.ppl[0].id, '2026-10-24', s]); out('2026-10-28', '14:00', tN(1) + ' 환불', rf);
    cxRow_(sb, sb.ppl[0], '이사 (가상)', rf, '환불 완료');
    // 18 문하율: 3명 미입금
    sb = mk(VACAD, tN(2), Ss(42, 44)); save(sb, '미입금');
    // 19 윤채아: 신고 한 번, 통장은 두 번에 나눠 입금
    sb = mk(VACAD, tN(4), Ss(45, 46)); s = rep(sb, sb.ppl, tN(4), '2026-10-26'); dep('2026-10-26', '09:00', tN(4), chg(sb.ppl[0])); dep('2026-10-26', '09:02', tN(4), s - chg(sb.ppl[0])); save(sb, '두 번에 나눠 입금');
    // 20 원장: 평범 (맞는 것 모두 잇기용)
    sb = mk(VACAD, tN(0), Ss(47, 48)); s = rep(sb, sb.ppl, VACAD, '2026-10-27'); dep('2026-10-27', '13:33', VACAD, s); save(sb, '평범');
    // 21 오다인: 회비 없는 학생 3명 (캠프에서 연회비 같이 청구)
    sb = mk(VACAD, tN(5), Ss(54, 56)); s = rep(sb, sb.ppl, tN(5), '2026-10-28'); dep('2026-10-28', '10:10', tN(5), s); save(sb, '연회비 같이 청구');
    // 22 서이든: 회비 없는 학생 3명, 신고만 (입금 아직)
    sb = mk(VACAD, tN(1), Ss(57, 59)); rep(sb, sb.ppl, tN(1), '2026-10-29'); save(sb, '신고만 · 입금 아직');
    // 비회원(학부모) 5건
    const G = (nm, ph, list, f) => { const g = mk(GUEST_ACAD, nm + '(' + ph + ')', list, { contact: '010-0000-' + ph }); f && f(g); return g; };
    const gs = (k, nm, inst) => ({ key: k, name: nm, type: '비회원 학생', inst: inst || '바이올린', by: '2016', prog: PROG['바이올린'][0] });
    const gp = (k, nm, link) => ({ key: k, name: nm, type: '비회원 보호자', fam: link });
    sb = G('가보호', '9001', [gs('gv1', '가손님'), gp('gp1', '가보호', 'gv1')]); s = rep(sb, sb.ppl, '가보호', '2026-10-09'); dep('2026-10-09', '21:00', '가보호', s); save(sb, '비회원 · 신고 · 입금');
    sb = G('나보호', '9002', [gs('gv2', '나손님'), gs('gv3', '나동생', '첼로'), gp('gp2', '나보호', 'gv2')]); dep('2026-10-13', '07:50', '나보호', live(sb).reduce((t, p) => t + chg(p), 0)); save(sb, '비회원 · 신고 없이 입금');
    sb = G('다보호', '9003', [gs('gv4', '다손님')]); s = rep(sb, sb.ppl, '다보호', '2026-10-16'); dep('2026-10-16', '18:18', '다손님', s); save(sb, '비회원 · 아이 이름으로 입금');
    sb = G('라보호', '9004', [gs('gv5', '라손님'), gp('gp4', '라보호', 'gv5')]); save(sb, '비회원 · 미입금');
    sb = G('마보호', '9005', [gs('gv6', '마손님')]); s = rep(sb, sb.ppl, '마보호', '2026-10-25', -100000); dep('2026-10-25', '12:00', '마보호', s); save(sb, '비회원 · 부족 입금');
    // 관계자 3건 (운영진 대신 등록)
    const R = (list, memo) => mk(STAFF_ACAD, '운영진', list, { proxy: a.name, memo });
    sb = R([{ key: 'me_v1', name: '가반주', type: '반주자', inst: '피아노' }], '가상 반주자'); save(sb, '관계자 · 반주자');
    sb = R([{ key: 'me_v2', name: '가교수', type: '초빙교수', inst: '바이올린' }, { key: 'fsv20', name: '가교수가족', type: STAFF_FAM[0], fam: 'me_v2' }], '가상 초빙교수 + 가족');
    s = live(sb).reduce((t, p) => t + chg(p), 0); if (s) dep('2026-10-20', '15:00', '가교수', s); save(sb, '관계자 · 초빙교수 + 가족');
    sb = R([{ key: 'me_v3', name: '가스텝', type: '스태프', inst: '' }], '가상 스태프'); save(sb, '관계자 · 스태프');
    /* 섞인 거래: 카드 · 공과금 · 학생회비 따로 입금(회원관리 신고 10-30) · 강사료 */
    dep('2026-10-30', '10:00', VACAD, 30000); out('2026-10-05', '00:10', 'KB카드출금', 532190); out('2026-10-10', '20:59', '건강보험연금', 171570); out('2026-10-31', '17:00', tN(1) + ' 강사료', 290100);
    conf.forEach(c => setAdminCols_(c[0], [c[1], c[2], '가상 연습']));
    const subs = loadSubs_(); subs.filter(x => x.vscen).forEach(x => writeSubRow_(x));
    writeTeams_(subs);
    log_(a.name, '가상스즈키 연습 접수', made.length + '건');
  } finally { lock.releaseLock(); }
  bank.sort((x, y) => String(x[0]).localeCompare(String(y[0])));
  const ss = SpreadsheetApp.create('[STG] 가상스즈키 연습 통장 ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MMdd HHmm'));
  const sh0 = ss.getSheets()[0], sh = sh0 || ss.insertSheet('가상 통장'); if (sh0) sh.setName('가상 통장');
  const rows = [['거래일시', '보낸분/받는분', '출금액', '입금액', '잔액', '내통장표시', '적요', '처리점']].concat(bank.map(r => [r[0], r[1], r[2], r[3], '', '', '전자금융', '가상']));
  sh.getRange(1, 1, rows.length, 8).setNumberFormat('@').setValues(rows.map(r => r.map(x => String(x))));
  return { ok: true, made, bankUrl: ss.getUrl(), bankN: bank.length, adm: adminData(token) };
}
function cxRow_(sb, p, why, amt, st) {
  ensureHead_(SH.CX, CX_HEAD); const sh = SpreadsheetApp.getActive().getSheetByName(SH.CX);
  const o = { '요청 일시': stamp_(), '접수번호': sb.no, '학원': sb.acad, '요청 교사': sb.owner, '참가자': p.name, '사유': why, '환불 예정액': amt, '처리': st, '처리일': st ? '2026-10-28' : '', '메모': '가상 연습', '참가자ID': p.id, '신청액': (+p.fee || 0) + (+p.lesson || 0) + (+p.dues || 0) + (+p.room || 0), '입금액': amt, '적용 규정': '', '접수일': sb.date };
  sh.appendRow(CX_HEAD.map(k => o[k] == null ? '' : o[k]));
}
/** 관리자 화면에 필요한 것: 모든 접수 · 운영진 칸 · 환불 요청 · 앙상블 팀 */
/* ====== 통장 잇기 (11-01): 회원관리 정산 파일의 「통장」(입금) · 「통장상세」 · 「프로젝트」를 읽고, 입금 확인 때 그 입금을 사람별 줄로 이음 ======
 * 회원관리 설정 「정산 정보 시트」 → 그 파일. 캠프 시트와 같은 계정이어야 열림. 못 열면 통장 표시 없이 지금처럼 확인만 */
function bankBook_() {
  const mid = memberSheetId_(); if (!mid) return null;
  try { const v = SpreadsheetApp.openById(mid).getSheetByName('설정').getDataRange().getDisplayValues(), r = v.find(x => String(x[0]).trim() === '정산 정보 시트'), id = r ? String(r[1]).trim() : '';
    return id ? SpreadsheetApp.openById(id) : null; } catch (e) { return null; }
}
function bankTab_(ss, name) { const sh = ss.getSheetByName(name); if (!sh) return null; const v = sh.getDataRange().getDisplayValues(), h = (v.shift() || []).map(String); return { sh, h, v: v.filter(r => r.some(x => x !== '')), c: k => h.indexOf(k) }; }
function bankNum_(x) { return +String(x || '').replace(/[^\d]/g, '') || 0; }
/** 관리자 입금 신고 화면: 캠프 입금 기간의 통장 입금 (이미 사람별로 이어진 것 포함) */
function adminBank(token) {
  see_(adm_(token), ['subs', 'rp', 'bset', 'bplan']); const ss = bankBook_(); if (!ss) return { ok: true, none: true };
  const B = bankTab_(ss, '통장'); if (!B) return { ok: true, none: true };
  const D = bankTab_(ss, '통장상세'), K = bankTab_(ss, '통장목록'), C = camp_(), from = setting_('입금 시작일') || '2026-10-01';
  const to = (() => { const m = String(C.base.end || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 60)).toISOString().slice(0, 10) : '9999'; })();
  const lines = {}; if (D) D.v.forEach(r => { const id = r[D.c('거래ID')]; (lines[id] = lines[id] || []).push({ t: r[D.c('대상')], id: r[D.c('ID')], a: bankNum_(r[D.c('금액')]) }); });
  const an = {}; if (K) K.v.forEach(r => an[r[0]] = r[1]);
  const tx = []; B.v.forEach(r => { const at = String(r[B.c('거래일시')] || ''), d = at.slice(0, 10), inn = bankNum_(r[B.c('입금')]); if (!inn || d < from || d > to) return;
    const id = r[B.c('거래ID')], L = lines[id] || []; tx.push({ id, at: at.slice(0, 16), who: String(r[B.c('보낸분받는분')] || ''), amt: inn, k: String(r[B.c('구분')] || ''), ac: an[r[B.c('통장ID')]] || '', used: L.reduce((t, x) => t + x.a, 0), pids: L.filter(x => x.t === '캠프').map(x => x.id) }); });
  return { ok: true, tx: tx.slice(-2000) };
}
/** 12-02 사용자: 입금 탭 금액 카드에 통장 입금 — 회원관리 통장에서 이 캠프(27W) 행사로 체크된 입금 · 행사가 비었으면 「스즈키캠프」 구분 + 캠프 입금 기간. 보기만 */
function adminBankSum(token) {
  see_(adm_(token), ['rp']); const ss = bankBook_(); if (!ss) return { ok: true, none: true, why: '회원관리 정산 파일을 못 열었어요' };
  const B = bankTab_(ss, '통장'); if (!B) return { ok: true, none: true, why: '통장 탭이 없어요' };
  const D = bankTab_(ss, '통장상세'), P = bankTab_(ss, '프로젝트'), C = camp_(), from = setting_('입금 시작일') || '2026-10-01';
  const to = (() => { const m = String(C.base.end || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 60)).toISOString().slice(0, 10) : '9999'; })();
  const prow = P && P.c('캠프ID') >= 0 ? P.v.find(r => r[P.c('캠프ID')] === C.base.id) : null, pid = prow ? prow[0] : '', pname = prow && P.c('이름') >= 0 ? prow[P.c('이름')] : '';
  const used = {}; if (D) D.v.forEach(r => { const id = r[D.c('거래ID')]; used[id] = (used[id] || 0) + bankNum_(r[D.c('금액')]); });
  const cp = B.c('프로젝트ID'), tx = [];
  B.v.forEach(r => { const inn = bankNum_(r[B.c('입금')]); if (!inn) return; const at = String(r[B.c('거래일시')] || ''), d = at.slice(0, 10), pj = cp >= 0 ? String(r[cp] || '') : '', k = String(r[B.c('구분')] || '');
    const mine = pid ? pj === pid || (!pj && /^스즈키캠프/.test(k) && d >= from && d <= to) : /^스즈키캠프/.test(k) && d >= from && d <= to; if (!mine) return;
    const id = r[B.c('거래ID')]; tx.push({ id, at: at.slice(0, 16), who: String(r[B.c('보낸분받는분')] || ''), amt: inn, k, used: Math.min(inn, used[id] || 0) }); });
  /* 12-03 사용자: 「통장 밖 확인」이 누구인지 — 통장상세에서 캠프 사람별로 이어진 줄 (사람ID → 이어진 금액 · 이 캠프 입금 줄인지) */
  const tid = {}; tx.forEach(t => tid[t.id] = t); const lk = {};
  if (D && D.c('대상') >= 0) D.v.forEach(r => { if (r[D.c('대상')] !== '캠프') return; const p = String(r[D.c('ID')] || ''), t = r[D.c('거래ID')]; if (!p) return; const o = lk[p] = lk[p] || { a: 0, mine: 0 }; o.a += bankNum_(r[D.c('금액')]); if (tid[t]) { o.mine += bankNum_(r[D.c('금액')]); const d = String(tid[t].at || '').slice(0, 10); if (d && (!o.d || d > o.d)) o.d = d; } });   /* 12-09 사용자: 통장에 나눠진 입금일 (입금 확인을 한 번에) */
  /* 12-12 사용자 「통장에서 이어짐이 58만원 · 3만원 55만원 두 번 냈어요」: 회비를 학생회비 · 교사회비 줄(대상 학생 · 교사)로 나눈 것도 사람별로 — 캠프 입금 기간의 입금만 · in = 이 캠프 입금 줄 안 · out = 다른 입금 줄 */
  const bAt = {}; B.v.forEach(r => { bAt[r[B.c('거래ID')]] = String(r[B.c('거래일시')] || '').slice(0, 10); }); const dl = {};
  if (D && D.c('대상') >= 0) D.v.forEach(r => { const g = r[D.c('대상')]; if (g !== '학생' && g !== '교사') return; const id = String(r[D.c('ID')] || ''), t = r[D.c('거래ID')], d = bAt[t] || ''; if (!id || !d || d < from || d > to) return;
    const k = g === '교사' ? 't_' + id : id, o = dl[k] = dl[k] || { in: 0, out: 0 }; o[tid[t] ? 'in' : 'out'] += bankNum_(r[D.c('금액')]); });
  return { ok: true, pid, pname, tx, lk, dl };
}
/* 12-12 사용자: 청구(참가비 + 레슨 + 회비 + 방)와 그 가운데 회비 몫 — 입금이 청구에서 회비를 뺀 것보다 많으면 넘는 만큼(회비까지)이 회비 */
function campBill_(p) { return amt_(p); }
function campDuesPart_(x) { const d = +x.dues || 0, a = +x.amt || 0; if (!(d > 0) || !(a > 0)) return 0; const b = +x.bill || 0; return Math.max(0, Math.min(d, a, b ? a - (b - d) : d)); }
/** 12-12 사용자 「진행」: 예전에 캠프비와 회비를 한 줄(참가비)로 이은 사람 → 참가비 줄에서 회비만큼 떼어 회비 줄로. apply 없으면 미리보기만 */
function adminBankDuesSplit(token, apply) {
  const a = adm_(token); need_(a, 'rp'); const ss = bankBook_(); if (!ss) return { ok: false, msg: '회원관리 정산 파일을 못 열었어요' };
  const D = bankTab_(ss, '통장상세'); if (!D) return { ok: false, msg: '통장상세 탭이 없어요' };
  const c = k => D.c(k), rows = D.v.map(r => r.slice()), by = {}, mem = {};
  rows.forEach((r, i) => { const g = r[c('대상')], id = String(r[c('ID')] || ''); if (g === '캠프') (by[id] = by[id] || []).push(i); else if ((g === '학생' || g === '교사') && /회비/.test(r[c('구분')] || '')) mem[(g === '교사' ? 't_' : '') + id] = 1; });
  const list = []; const lock = apply ? lock_() : null;
  try {
    loadSubs_().forEach(sb => sb.ppl.forEach(p => { if (p.status === '취소' || !(+p.dues > 0) || !(+p.paidAmt > 0)) return; const I = by[p.id] || []; if (!I.length) return;
      const k = String(p.id).slice(String(sb.no).length + 1); if (mem[lnk_(sb, k)] || mem[k]) return;
      if (I.some(i => /회비$/.test(rows[i][c('구분')] || '') || /연회비 뺌/.test(rows[i][c('메모')] || ''))) return;
      const sum = I.reduce((t, i) => t + bankNum_(rows[i][c('금액')]), 0), dp = campDuesPart_({ dues: p.dues, amt: sum, bill: amt_(p) }); if (!(dp > 0)) return;
      const i0 = I.filter(i => rows[i][c('구분')] === '스즈키캠프 › 참가비').sort((x, y) => bankNum_(rows[y][c('금액')]) - bankNum_(rows[x][c('금액')]))[0]; if (i0 == null || bankNum_(rows[i0][c('금액')]) <= dp) return;
      list.push({ no: sb.no, name: p.name, acad: sb.acad, tx: rows[i0][c('거래ID')], was: bankNum_(rows[i0][c('금액')]), dues: dp, tch: /교사|연수/.test(p.type || ''), i0, pid: p.id });
    }));
    if (apply && list.length) { const stamp = stamp_(), add = {};
      list.forEach(x => { const r = rows[x.i0]; r[c('금액')] = String(x.was - x.dues); r[c('수정일')] = stamp; r[c('수정자')] = a.name + ' (회비 줄 나눔)';
        const y = D.h.map(() => ''); const set = (k, v) => { if (c(k) >= 0) y[c(k)] = String(v); };
        set('거래ID', x.tx); set('순번', (rows.filter(q => q[c('거래ID')] === x.tx).length + (add[x.tx] = (add[x.tx] || 0) + 1))); set('대상', '캠프'); set('ID', x.pid); set('이름', r[c('이름')]); set('금액', x.dues); set('메모', x.no + ' · 연회비'); set('수정일', stamp); set('수정자', a.name + ' (회비 줄 나눔)'); set('구분', x.tch ? '교사회비' : '학생회비');
        (x.add = y); });
      const out = []; rows.forEach((r, i) => { out.push(r); list.filter(x => x.i0 === i).forEach(x => out.push(x.add)); });
      D.sh.getRange(2, 1, out.length, D.h.length).setNumberFormat('@').setValues(out);
      log_('관리자 ' + a.name, '통장 회비 줄 나눔', list.length + '명 · ' + list.map(x => x.name + ' ' + x.dues).join(', ')); }
  } finally { if (lock) lock.releaseLock(); }
  return { ok: true, applied: !!apply, list: list.map(x => ({ no: x.no, name: x.name, acad: x.acad, was: x.was, dues: x.dues })) };
}
/** 입금 확인한 사람들을 그 통장 입금에 사람별 줄로 이음 (확인 취소면 그 사람 줄을 뺌) */
function bankLinkCamp_(byTx, unlink, who) {
  const ss = bankBook_(); if (!ss) return { skip: true };
  const B = bankTab_(ss, '통장'), D = bankTab_(ss, '통장상세'), P = bankTab_(ss, '프로젝트'); if (!B || !D) return { skip: true };
  const stamp = stamp_(), C = camp_(), pid = P && P.c('캠프ID') >= 0 ? ((P.v.find(r => r[P.c('캠프ID')] === C.base.id) || [])[0] || '') : '';
  const drop = {}; Object.keys(byTx).forEach(t => byTx[t].forEach(x => drop[t + '|' + x.pid] = 1)); (unlink || []).forEach(p => drop['*|' + p] = 1);
  const keep = D.v.filter(r => { const t = r[D.c('거래ID')], id = r[D.c('ID')]; return !(r[D.c('대상')] === '캠프' && (drop[t + '|' + id] || drop['*|' + id])); });
  const mk = o => D.h.map(k => o[k] == null ? '' : String(o[k]));
  Object.keys(byTx).forEach(t => { let n = keep.filter(r => r[D.c('거래ID')] === t).length;
    byTx[t].forEach(x => { const dp = campDuesPart_(x);   /* 12-12 사용자 「인원수대로 나눌 때 캠프비와 회비를 구분해야죠」: 청구에 붙은 회비는 따로 줄 (회원관리 사람별 나누기와 같은 모양) */
      keep.push(mk({ '거래ID': t, '순번': ++n, '대상': '캠프', 'ID': x.pid, '이름': x.name, '금액': x.amt - dp, '메모': x.no, '수정일': stamp, '수정자': who, '구분': '스즈키캠프 › 참가비' }));
      if (dp > 0) keep.push(mk({ '거래ID': t, '순번': ++n, '대상': '캠프', 'ID': x.pid, '이름': x.name, '금액': dp, '메모': x.no + ' · 연회비', '수정일': stamp, '수정자': who, '구분': x.tch ? '교사회비' : '학생회비' })); }); });
  if (D.v.length) D.sh.getRange(2, 1, D.v.length, D.h.length).clearContent();
  if (keep.length) D.sh.getRange(2, 1, keep.length, D.h.length).setNumberFormat('@').setValues(keep);
  Object.keys(byTx).forEach(t => { const i = B.v.findIndex(r => r[B.c('거래ID')] === t); if (i < 0) return; const row = B.v[i].slice(), set = (k, v) => { const c = B.c(k); if (c >= 0) row[c] = v; };
    if (!/^스즈키캠프/.test(row[B.c('구분')] || '')) set('구분', '스즈키캠프 › 참가비'); if (pid) set('프로젝트ID', pid); if (row[B.c('상태')] !== '연결') set('상태', '확정'); set('수정일', stamp); set('수정자', who + ' (캠프 입금 확인)');
    B.sh.getRange(i + 2, 1, 1, B.h.length).setValues([row]); });
  return { ok: true };
}
/** 12-01 사용자: 참가자격 「소속없는 중급연수생」 없앰 → 이미 그렇게 접수한 사람을 「교사」로 (한 번만 · 금액은 그대로) */
function midTypeMerge_() { const P = PropertiesService.getScriptProperties(); if (P.getProperty('MID_TYPE_MERGE') === '12-01') return 0;
  const lock = lock_(); let n = 0; const names = [];
  try { loadSubs_().forEach(sb => { const info = (sb.form || {}).info || {}; let ch = false;
      sb.ppl.forEach(p => { const k = String(p.id).slice(String(sb.no).length + 1), i = info[k]; if (p.type === '소속없는 중급연수생' || (i && i.type === '소속없는 중급연수생')) { p.type = '교사'; if (i) i.type = '교사'; ch = true; n++; names.push(p.name); } });
      if (ch) writeSub_(sb); });
    P.setProperty('MID_TYPE_MERGE', '12-01'); log_('시스템', '참가자격 소속없는 중급연수생 → 교사', n + '명' + (names.length ? ' · ' + names.slice(0, 40).join(', ') : '')); } finally { lock.releaseLock(); }
  return n; }
function adminData(token) {
  const me = adm_(token);
  try { midTypeMerge_(); } catch (e) { log_('시스템', '중급연수생 합침 실패', String(e && e.message || e)); }
  const subs = loadSubs_();
  const admin = adminMap_();
  ensureHead_(SH.CX, CX_HEAD);
  const cx = rows_(SH.CX).filter(r => r['접수번호']).map(r => ({ row: r._row, at: String(r['요청 일시']), no: String(r['접수번호']), acad: String(r['학원']), by: String(r['요청 교사']),
    names: String(r['참가자']), why: String(r['사유']), amt: +r['환불 예정액'] || 0, bank: String(r['은행'] || ''), acct: String(r['계좌번호'] || ''), holder: String(r['예금주'] || ''),
    doc: String(r['진단서'] || ''), state: String(r['처리'] || '요청'), done: dstr_(r['처리일']), memo: String(r['메모'] || ''), ids: String(r['참가자ID'] || '').split(',').filter(Boolean), base: +r['신청액'] || 0, paid: +r['입금액'] || 0, rule: String(r['적용 규정'] || ''), okAt: dstr_(r['접수일']), okf: String(r['회장님 승인'] || '') }));
  // 통계용: 예전 접수라 사람마다 악기가 비어 있으면 명단에서 채워서 보냄 (시트에는 안 씀)
  const inst = {}; teachers_().forEach(t => inst['t_' + t.id] = t.inst); rows_(SH.S).forEach(r => inst[String(r['ID'])] = String(r['악기'] || ''));
  subs.forEach(sb => sb.ppl.forEach(p => { if (!p.inst) { const k = p.id.slice(sb.no.length + 1), i = (sb.form && sb.form.info && sb.form.info[k]) || {}; p.inst = i.inst || inst[k] || ''; } }));
  let mail = null; try { mail = mailStatus_(); } catch (e) {}
  let songsDef = {}, progsDef = {}; try { songsDef = songDef_(); progsDef = progDef_(); } catch (e) {}
  let nr = null; try { nr = nrgState_(); } catch (e) {}
  let joined = null; try { joined = joinedTids_(); } catch (e) {}
  return { joined, nr, today: today_(), subs, admin, cx, teams: teams_(subs), issues: issues_(), duty: { map: dutyMap_(), names: dutyNames_() }, profs: profs_(), profRm: profRoomInfo_(), me: me_(me), camp: campPublic_(), scholar: scholTiers_(), mail, songsDef, progsDef };
}
function setAdminCols_(pid, vals) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SH.P);
  const R = rows_(SH.P).filter(x => String(x['참가자ID']) === pid), r = R.find(x => String(x['상태'] || '') !== '취소') || R[0];   /* 12-12: 같은 ID 두 줄이면 정상 줄에 */
  if (!r) throw new Error('참가자 줄을 찾지 못했어요: ' + pid);
  const c0 = P_HEAD.indexOf(ADMIN_COLS[0]) + 1;
  sh.getRange(r._row, c0, 1, 3).setValues([vals]);
  const ci = P_HEAD.indexOf('입금 상태') + 1;
  sh.getRange(r._row, ci, 1, 1).setValues([[vals[1] ? '확인' : '']]);
}
/** 입금 확인 (날짜 필수). amt를 비우면 확인 취소 */
function adminConfirm(token, items) {
  const a = adm_(token); need_(a, 'rp'); items = items || [];
  const lock = lock_();
  try {
    items.forEach(it => {
      if (it.amt > 0 && !/^\d{4}-\d{2}-\d{2}$/.test(it.date || '')) throw new Error('입금일을 선택해 주세요.');
      setAdminCols_(it.pid, it.amt > 0 ? [it.date, it.amt, it.memo || ''] : ['', '', it.memo || '']);
      log_('관리자 ' + a.name, it.amt > 0 ? '입금 확인' : '입금 확인 취소', it.pid + (it.amt > 0 ? ' · ' + it.date + ' · ' + it.amt : '') + (it.tx ? ' · 통장 ' + it.tx : ''));
    });
    /* 통장 잇기: 고른 통장 입금에 사람별 줄로 (확인 취소면 그 사람 줄을 뺌) */
    const byTx = {}, un = [];
    if (items.some(it => it.tx || !(it.amt > 0))) {
      const nm = {}; loadSubs_().forEach(sb => sb.ppl.forEach(p => nm[p.id] = { name: p.name, no: sb.no, dues: +p.dues || 0, bill: campBill_(p), tch: /교사|연수/.test(p.type || '') }));
      items.forEach(it => { const q = nm[it.pid] || {}; if (it.amt > 0 && it.tx) (byTx[it.tx] = byTx[it.tx] || []).push({ pid: it.pid, amt: it.repAmt || it.amt, name: q.name || it.pid, no: q.no || '', dues: q.dues || 0, bill: q.bill || 0, tch: !!q.tch }); else if (!(it.amt > 0)) un.push(it.pid); });
      try { bankLinkCamp_(byTx, un, a.name); } catch (e) { log_('관리자 ' + a.name, '통장 잇기 실패', e.message); }
    }
    // 접수 탭 합계 다시 쓰기
    const subs = loadSubs_(); const nos = [...new Set(items.map(it => it.pid.split('_')[0]))];
    subs.filter(sb => nos.includes(sb.no)).forEach(sb => { try { recalc_(sb); writeSub_(sb); } catch (e) { writeSubRow_(sb); } });   /* 입금일로 차수가 정해지므로 금액 다시 셈 (11-04) */
  } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 입금 신고 반려: 그 사람은 다시 「입금 전」, 선생님 화면에 사유 표시 */
/** 입금 신고 반려 (한 명 또는 여러 명: pid 자리에 배열) */
function adminRejectReport(token, pid, reason) {
  const a = adm_(token); need_(a, 'rp');
  const pids = Array.isArray(pid) ? pid : [pid];
  if (!pids.length) throw new Error('반려할 사람을 골라 주세요.');
  const lock = lock_();
  try {
    const all = loadSubs_(), touched = [];
    pids.forEach(id => {
      const sb = all.find(x => id.indexOf(x.no + '_') === 0); if (!sb) throw new Error('접수를 찾지 못했어요.');
      const p = sb.ppl.find(x => x.id === id);
      if (!p || p.pay !== '신고' || !p.rep) throw new Error((p ? p.name : id) + ' 은(는) 입금 신고 상태가 아니에요. 새로 불러와 주세요.');
      const row = p.rep.rows && p.rep.rows[p.id] || {};
      p.rejected = (p.rejected || []).concat([{ id: p.rep.id, at: stamp_(), why: reason || '' }]);
      p.pay = '전'; delete p.rep;
      if (!touched.includes(sb)) touched.push(sb);
      SpreadsheetApp.getActive().getSheetByName(SH.RP).appendRow([stamp_(), p.rejected.slice(-1)[0].id, sb.no, sb.acad, '관리자 ' + a.name, p.name, row.name || '', row.date || '', row.a || '', reason || '', '반려']);
      log_('관리자 ' + a.name, '입금 신고 반려', id + ' · ' + (reason || ''));
    });
    touched.forEach(sb => { try { recalc_(sb); } catch (e) { } writeSub_(sb, false); });   /* 반려 = 그 날짜 차수가 풀림 → 지금 차수 금액 (11-04) */
  } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 관리자: 앙상블 팀 정보 고치기 (팀 이름·함께하는 학원·곡·시간·운영진 메모) */
function adminSaveEns(token, no, patch) {
  const a = adm_(token); need_(a, 'ens');
  const lock = lock_();
  try {
    const all = loadSubs_(); const sb = all.find(x => x.no === no);
    if (!sb || !sb.form || !sb.form.ens || !sb.form.ens.on) throw new Error('앙상블 팀 접수를 찾지 못했어요. 새로 불러와 주세요.');
    const e = sb.form.ens, t = s => String(s == null ? '' : s).trim().slice(0, 200);
    if (!t(patch.group)) throw new Error('팀 이름을 넣어 주세요.');
    const before = JSON.stringify(e);
    e.group = t(patch.group);
    e.acads = [...new Set((patch.acads || []).map(t).filter(x => x && x !== sb.acad))];
    ['k1', 'c1', 'o1', 'k2', 'c2', 'o2', 'adminMemo'].forEach(k => e[k] = t(patch[k]));
    ['acc1', 'video1', 'acc2', 'video2'].forEach(k => e[k] = !!patch[k]);
    ['bj1', 'bj2'].forEach((k, i) => { const n = i + 1; e[k] = patch[k] !== undefined ? bjNorm_(patch[k]) : (e['c' + n] ? ([e['acc' + n] && '반주자', e['video' + n] && '영상'].filter(Boolean).join(',') || '없음') : ''); });   /* 12-02 반주: 관리자 화면 체크(acc · video)와 맞춤 */ ['d1', 'd2'].forEach(k => { if (patch[k] !== undefined) e[k] = String(parseInt(patch[k], 10) || '').slice(0, 2); });
    if (patch.vc !== undefined) e.vc = ['1', '2'].includes(String(patch.vc)) ? String(patch.vc) : '';   /* 12-07 첼로 도움연주 */
    e.tm = String(Math.min(99, Math.max(0, parseInt(patch.tm, 10) || 0)) || ''); e.ts = String(Math.min(59, Math.max(0, parseInt(patch.ts, 10) || 0)) || '');
    if (JSON.stringify(e) === before) return adminData(token);
    ensMates_(e.acads, teams_(all.filter(x => x.no !== no)), no);
    e.adminEdited = stamp_() + ' ' + a.name;
    sb.rev = (+sb.rev || 0) + 1;
    writeSub_(sb, false); writeTeams_(all);
    log_('관리자 ' + a.name, '앙상블 수정', no + ' · ' + e.group);
  } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 11-22 앙상블 › 리허설 시간: 팀마다 시각(직접) → 접수(form.ens.reh)에 저장 + 교사 일정 「앙상블 … 리허설」 칸의 세부 순서(설명)로 */
function ensRehEvents_() { try { return actEvents_().filter(e => /앙상블|ensemble/i.test(e.title || '') && (e.stage === '리허설' || /리허설/.test(e.title || ''))).map(e => { const c = actCfg_(); return { id: e.id, label: ((c.days || [])[e.d] || '') + ' ' + e.s + '~' + e.e + ' · ' + e.title + (e.stage && e.stage !== '본공연' ? ' ' + e.stage : '') + (e.room ? ' · ' + e.room : '') }; }); } catch (x) { return []; } }
/* 11-22 모듈별 인쇄에서 칸 항목 고르기: 그 칸(일정)의 모든 조각(끄기 · 순서 없이) · 저장 = 교사 일정 「칸설정」 칸 */
const pstyClean_ = s => { const o = {}; Object.keys(s || {}).slice(0, 40).forEach(k => { const v = s[k]; if (!v || typeof v !== 'object') return; const x = {}; if (v.b === 0 || v.b === 1) x.b = v.b; if (v.z != null && v.z !== '') x.z = Math.max(60, Math.min(160, Math.round(+v.z || 100))); if (Object.keys(x).length) o[String(k).slice(0, 30)] = x; }); return o; };
function bookCellInfo(token, eid) {
  const a = adm_(token); bookPerm_(a, true);
  const c = actCfg_(), e = actEvents_().find(x => String(x.id) === String(eid)); if (!e) throw new Error('교사 일정에서 이 칸을 찾지 못했어요. 새로 불러와 주세요.');
  const ppl = actPeople_(c.people), nm = {}; ppl.forEach(p => nm[p.id] = p.n); const nameOf = id => nm[id] || String(id).replace(/^[CP]:/, '');
  const Q = cellSeg_(Object.assign({}, e, { po: [], pord: [] }), c, nameOf).map(q => [q[0], q[1], q[2], q[3] || '', q[4] || []]);
  return { id: e.id, title: e.title || '', day: e.d, s: e.s, e: e.e, room: e.room || '', Q, po: e.po || [], pord: e.pord || [], psty: e.psty || {} };
}
function bookCellSave(token, eid, po, pord, psty) {
  const a = adm_(token); bookPerm_(a, true);
  const t = (s, n) => String(s == null ? '' : s).slice(0, n || 200);
  const lock = lock_();
  try {
    const sh = actSheets_(), head = sh.ev.getRange(1, 1, 1, sh.ev.getLastColumn()).getValues()[0], ci = head.indexOf('칸설정') + 1, ii = head.indexOf('ID') + 1;
    if (ci < 1) throw new Error('교사 일정 시트에 「칸설정」 칸이 없어요. 스케줄관리에서 한 번 저장해 주세요.');
    const ids = sh.ev.getLastRow() > 1 ? sh.ev.getRange(2, ii, sh.ev.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : [], ri = ids.indexOf(String(eid));
    if (ri < 0) throw new Error('교사 일정에서 이 칸을 찾지 못했어요. 새로 불러와 주세요.');
    let old = {}; try { old = JSON.parse(String(sh.ev.getRange(ri + 2, ci).getValue() || '{}')) || {}; } catch (x) {}
    const o = (po || []).slice(0, 40).map(x => t(x, 30)), p = (pord || []).slice(0, 40).map(x => t(x, 30)), m = t(old.m || '', 120), ps = pstyClean_(psty === undefined ? old.s : psty);
    sh.ev.getRange(ri + 2, ci).setValue(o.length || m || p.length || Object.keys(ps).length ? JSON.stringify(Object.assign({ o, m }, p.length ? { p } : {}, Object.keys(ps).length ? { s: ps } : {})) : '');
    const cur = rows_(SH.ACTCFG), r = cur.find(x => String(x['항목']) === 'rev'), nr = (+((r || {})['값']) || 0) + 1;
    if (r) sh.cfg.getRange(r._row, 2).setValue(JSON.stringify(nr)); else sh.cfg.appendRow(['rev', JSON.stringify(nr)]);
    sh.log.appendRow([stamp_(), a.name, '인쇄에서 칸 항목 고침: ' + eid]);
  } finally { lock.releaseLock(); }
  return { ok: true };
}
/* 칸 글자 모양(모든 칸) 저장 — 모듈별 인쇄에서 */
function bookCellStySave(token, sty) {
  const a = adm_(token); bookPerm_(a, true);
  const o = {}; ['title', 'tg', 'sub', 'd', 'r', 'a', 'en'].forEach(k => { const v = (sty || {})[k]; if (v && typeof v === 'object') o[k] = { b: v.b ? 1 : 0, z: Math.max(60, Math.min(160, Math.round(+v.z || 100))) }; });
  const lock = lock_();
  try {
    const sh = actSheets_(), cur = rows_(SH.ACTCFG), put = (k, v) => { const r = cur.find(x => String(x['항목']) === k); if (r) sh.cfg.getRange(r._row, 2).setValue(JSON.stringify(v)); else sh.cfg.appendRow([k, JSON.stringify(v)]); };
    put('cellSty', o); const r = cur.find(x => String(x['항목']) === 'rev'); put('rev', (+((r || {})['값']) || 0) + 1);
    sh.log.appendRow([stamp_(), a.name, '칸 글자 모양 고침 (인쇄)']);
  } finally { lock.releaseLock(); }
  return { ok: true, cellSty: o };
}
function adminEnsRehInfo(token) { const a = adm_(token); need_(a, 'ens'); return { events: ensRehEvents_() }; }
function adminEnsReh(token, list, evId) {
  const a = adm_(token); need_(a, 'ens');
  const lock = lock_(); let msg = '';
  try {
    const all = loadSubs_(), hm = v => { const m = String(v || '').trim().match(/^(\d{1,2}):?(\d{2})$/); return m && +m[1] < 24 && +m[2] < 60 ? ('0' + m[1]).slice(-2) + ':' + m[2] : ''; };
    const M = {}; (list || []).forEach(x => M[String(x.no)] = hm(x.t));
    all.forEach(sb => { const e = sb.form && sb.form.ens; if (!e || !e.on || !(sb.no in M)) return; if ((e.reh || '') === M[sb.no]) return; e.reh = M[sb.no]; sb.rev = (+sb.rev || 0) + 1; writeSub_(sb, false); });
    if (evId) {
      const L = all.filter(sb => sb.form && sb.form.ens && sb.form.ens.on && sb.form.ens.reh && (sb.ppl || []).some(p => p.status !== '취소')).map(sb => ({ t: sb.form.ens.reh, n: sb.form.ens.group || sb.acad })).sort((x, y) => x.t.localeCompare(y.t)).map(x => x.t + '~' + x.n);
      const sh = actSheets_(), head = sh.ev.getRange(1, 1, 1, sh.ev.getLastColumn()).getValues()[0], ci = head.indexOf('설명') + 1, ii = head.indexOf('ID') + 1;
      const ids = sh.ev.getLastRow() > 1 ? sh.ev.getRange(2, ii, sh.ev.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : [], ri = ids.indexOf(String(evId));
      if (ri < 0 || ci < 1) throw new Error('교사 일정에서 그 리허설 칸을 찾지 못했어요. 새로 불러와 주세요.');
      sh.ev.getRange(ri + 2, ci).setValue(L.join('\n'));
      const cur = rows_(SH.ACTCFG), r = cur.find(x => String(x['항목']) === 'rev'), nr = (+((r || {})['값']) || 0) + 1;
      if (r) sh.cfg.getRange(r._row, 2).setValue(JSON.stringify(nr)); else sh.cfg.appendRow(['rev', JSON.stringify(nr)]);
      sh.log.appendRow([stamp_(), a.name, '앙상블 리허설 시간 → 세부 순서 ' + L.length + '줄']);
      msg = L.length + '팀을 교사 일정 리허설 칸에 넣었어요';
    }
    log_('관리자 ' + a.name, '앙상블 리허설 시간', (list || []).length + '팀');
  } finally { lock.releaseLock(); }
  return Object.assign(adminData(token), { ensRehMsg: msg });
}
/** 관리자: 교수진 목록 저장 (전체를 새로 씀) */
function adminSaveProfs(token, list) {
  const a = adm_(token); need_(a, 'prof');
  const t = (s, n) => String(s == null ? '' : s).trim().slice(0, n || 60);
  const L = (list || []).map(p => ({ name: t(p.name, 40), inst: t(p.inst, 20), lesson: !!p.lesson, mc: !!p.mc, min: Math.max(0, Math.min(240, +p.min || 0)), fee: Math.max(0, Math.min(5000000, +String(p.fee || 0).replace(/[^\d]/g, '') || 0)), org: t(p.org, 40), on: p.on !== false, memo: t(p.memo, 200), room: t(p.room, 30),
    book: ['협회', '초청'].includes(String(p.book || '')) ? String(p.book) : '', bgrp: t(p.bgrp, 40), en: t(p.en, 80), title: t(p.title, 60), bio: String(p.bio == null ? '' : p.bio).trim().slice(0, 2000), bord: Math.max(0, Math.min(999, Math.round(+p.bord || 0))), usd: Math.max(0, Math.min(10000, Math.round((+String(p.usd || 0).replace(/[^\d.]/g, '') || 0) * 100) / 100)),
    alias: (Array.isArray(p.alias) ? p.alias : String(p.alias || '').split(/[,，]/)).concat(p.was && t(p.was, 40) !== t(p.name, 40) ? [t(p.was, 40)] : []).map(x => t(x, 40)).filter((x, i, A) => x && x !== t(p.name, 40) && A.indexOf(x) === i).slice(0, 6), cap: Math.max(0, Math.min(999, parseInt(String(p.cap == null ? '' : p.cap).replace(/[^\d]/g, ''), 10) || 0)) })).filter(p => p.name);
  const seen = {};
  L.forEach(p => {
    if (!p.inst) throw new Error(p.name + ': 악기를 골라 주세요.');
    p.inst = p.inst.replace(/[|,]/g, ' ').trim().slice(0, 12);
    const k = p.name + '|' + p.inst; if (seen[k]) throw new Error(p.name + '(' + p.inst + ')이(가) 두 번 있어요.'); seen[k] = 1;
    if (p.mc && !p.fee) throw new Error(p.name + ': 마스터클래스 금액을 넣어 주세요.');
    if (!p.lesson && !p.mc && !p.book) throw new Error(p.name + ': 레슨 · 마스터클래스 · 책자(협회/초청) 중 하나는 골라 주세요.');
  });
  const lock = lock_();
  try {
    const sh = profSheet_(); const last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, PROF_HEAD.length).clearContent();
    if (L.length) sh.getRange(2, 1, L.length, PROF_HEAD.length).setValues(L.map(p => [p.name, p.inst, p.lesson ? '예' : '아니오', p.mc ? '예' : '아니오', p.mc ? (p.min || '') : '', p.mc ? p.fee : '', p.org, p.on ? '예' : '아니오', p.memo, p.room, p.book, p.bgrp, p.en, p.title, p.bio, p.bord || '', p.mc ? (p.usd || '') : '', p.alias.join(', '), p.mc ? (p.cap || '') : '']));
    PROF_CACHE = null;
    log_('관리자 ' + a.name, '교수진 저장', L.length + '명');
  } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 다른 캠프(지난 캠프) DB 시트의 「교수진」에서 책자 프로필(책자 · 묶음 · 영문 · 직함 · 약력 · 순서) 읽기 — 화면이 이름으로 맞춰 넣고 「저장」은 사람이 (11-05) */
function adminProfImport(token, url) {
  const a = adm_(token); need_(a, 'prof');
  const m = String(url || '').match(/[-\w]{25,}/); if (!m) throw new Error('지난 캠프 시트 주소를 넣어 주세요.');
  let sh; try { sh = SpreadsheetApp.openById(m[0]).getSheetByName(SH.PROF); } catch (x) { throw new Error('그 시트를 열지 못했어요 · 주소와 공유를 확인해 주세요.'); }
  if (!sh) throw new Error('그 시트에 「교수진」 탭이 없어요.');
  const v = sh.getDataRange().getDisplayValues(), h = v[0].map(String), ix = k => h.indexOf(k);
  const out = v.slice(1).filter(r => String(r[ix('이름')] || '').trim()).map(r => { const g = k => ix(k) >= 0 ? String(r[ix(k)] || '') : '';
    return { name: g('이름').trim(), inst: g('악기').trim(), book: g('책자').trim(), bgrp: g('책자 묶음').trim(), en: g('영문 이름').trim(), title: g('직함').trim(), bio: g('약력'), bord: +g('책자 순서') || 0, org: g('소속') }; });
  log_('관리자 ' + a.name, '교수진 약력 가져오기', out.length + '명');
  return { ok: true, list: out };
}
/** 환불 요청 처리: 완료(환불한 날 필수) / 반려 */
/** 환불 처리는 두 단계: ① 접수(승인) — 참가 취소·환불 예정 금액 확정  ② 환불 완료 — 실제로 돈을 보낸 날짜(필수)
 *  action: '접수' | '완료' | '반려'   (환불액 0원이면 '접수' = 취소 확정, 송금 단계 없음) */
function adminRefund(token, row, action, date, memo, amt) {
  const a = adm_(token); need_(a, 'cx');
  if (action === '완료' && !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('환불한(돈을 보낸) 날짜를 선택해 주세요.');
  const lock = lock_();
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(SH.CX);
    ensureHead_(SH.CX, CX_HEAD);
    const r = rows_(SH.CX).find(x => x._row === row); if (!r) throw new Error('요청 줄을 찾지 못했어요.');
    const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const set = (k, v) => sh.getRange(row, h.indexOf(k) + 1).setValues([[v]]);
    const st = String(r['처리'] || '요청');
    if (action === '접수' && st !== '요청') throw new Error('이미 처리한 요청이에요. 새로 불러와 주세요.');
    if (action === '완료' && !['요청', '환불 예정'].includes(st)) throw new Error('이미 처리한 요청이에요. 새로 불러와 주세요.');   // 12-15 사용자: 접수 대기에서 바로 「환불 완료」(취소 접수 + 송금 한 번에)
    const quick = action === '완료' && st === '요청';
    if (action === '반려' && !['요청', '환불 예정'].includes(st)) throw new Error('이미 끝난 요청이에요.');
    const money = (amt !== undefined && amt !== '') ? +amt || 0 : +r['환불 예정액'] || 0;
    const ov = String(r['사유']) === '차액 환불';
    let newSt = action === '반려' ? '반려' : action === '완료' ? '환불 완료' : (money > 0 ? '환불 예정' : (ov ? '반려' : '취소 확정'));
    set('처리', newSt); set('메모', memo || String(r['메모'] || ''));
    if (action === '접수') { set('접수일', today_()); set('환불 예정액', money); set('처리일', money > 0 ? '' : today_()); }
    else set('처리일', action === '완료' ? date : today_());
    if (quick) { set('접수일', today_()); set('환불 예정액', money); }
    const ids = String(r['참가자ID'] || '').split(',').filter(Boolean);
    const all = loadSubs_(); const sb = all.find(x => x.no === String(r['접수번호']));
    if (sb && ov) {
      const am = adminMap_(), hits = sb.ppl.filter(p => ids.includes(p.id));
      const want = hits.reduce((t, p) => t + (p.ovReq ? +p.ovReq.amt : 0), 0), total = (amt !== undefined && amt !== '') ? +amt || 0 : (+r['환불 예정액'] || want);
      hits.forEach((p, i) => {
        if (action === '접수') { if (p.ovReq) p.ovReq.ok = today_(); }
        else if (action === '완료') {
          // 사람마다 요청한 금액만큼 (운영진이 합계를 바꿨으면 마지막 사람에게 차이를 붙임)
          let give = p.ovReq ? +p.ovReq.amt : 0; if (i === hits.length - 1) give += total - want;
          const a0 = am[p.id] || { date: '', amt: +p.paidAmt || 0, memo: '' };
          const left = Math.max(0, a0.amt - give);
          setAdminCols_(p.id, [a0.date || date, left, (a0.memo ? a0.memo + ' / ' : '') + '차액 환불 ' + give + '원 ' + date]);
          p.paidAmt = left; p.ovDone = (p.ovDone || []).concat([{ date, amt: give }]); delete p.ovReq;
        } else { p.ovRejected = { at: stamp_(), why: memo || '' }; delete p.ovReq; }
      });
      writeSub_(sb, false);
    } else if (sb) {
      let preCx = false;
      sb.ppl.forEach(p => {
        const hit = ids.length ? ids.includes(p.id) : String(r['참가자']).split(', ').includes(p.name) && p.status === '취소요청';
        if (!hit) return;
        /* 01-01 입금 전 교사 취소 요청: 접수하면 예전 「입금 전 바로 취소」와 같게 (수수료는 요청한 날 기준) */
        const pre = /^입금 전 취소/.test(String(r['적용 규정'] || '')) && !(money > 0) && !(+((adminMap_()[p.id] || {}).amt) > 0);
        if (action === '접수' && pre) { const m = String(r['적용 규정']).match(/수수료 (\d+)원 청구 \((.*)\)?/); p.status = '취소'; p.cxAt = stamp_(); p.cxWhy = String(r['사유'] || '').slice(0, 40); delete p.refund; if (m && +m[1] > 0) { p.cxFee = +m[1]; p.cxRule = m[2].replace(/\)$/, ''); } else { delete p.cxFee; delete p.cxRule; } preCx = true; }
        else if (action === '접수') { p.status = '취소'; p.refund = { amt: money, okAt: today_(), date: '' }; }
        else if (action === '완료') { p.status = '취소'; p.refund = Object.assign({ okAt: today_() }, p.refund || {}, { amt: money, date }); }
        else { p.status = '정상'; delete p.refund; p.cxRejected = stamp_(); p.cxWhy = memo || ''; }
      });
      writeSub_(sb, false); writeTeams_(all); if (preCx) famSync_();
    }
    const rmId = (ids.find(x => /^ROOM:/.test(x)) || '').slice(5);   /* 12-20 가족방 함께 취소: 접수 · 완료 → 방 취소 (대표 청구에서 빠짐) · 완료 → 대표 입금액에서 환불액 뺌 · 반려 → 방 그대로 */
    if (rmId) { const fsh = famSheet_(), rm = famRooms_().find(x => x.id === rmId);
      if (rm) { if (action === '반려') { if (rm.st === '취소요청') { rm.st = '정상'; famWrite_(fsh, rm); } }
        else { if (action === '완료' && money > 0) { const am = adminMap_(), a0 = am[rm.rep]; if (a0) setAdminCols_(rm.rep, [a0.date || date, Math.max(0, (+a0.amt || 0) - money), (a0.memo ? a0.memo + ' / ' : '') + '가족방 환불 ' + money + '원 ' + date]); }
          if (rm.st !== '취소') { rm.st = '취소'; famWrite_(fsh, rm); } famSync_(); } } }
    log_('관리자 ' + a.name, { 접수: money > 0 ? '취소 접수' : '취소 확정', 완료: quick ? '취소 접수 + 환불 완료(송금)' : '환불 완료(송금)', 반려: '환불 요청 반려' }[action], String(r['접수번호']) + ' · ' + r['참가자'] + ' · ' + money + (date ? ' · ' + date : ''));
  } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 12-19 사용자: 관리자가 환불 계좌(은행 · 계좌번호 · 예금주)를 넣거나 고침 — 송금 대기 · 접수 대기 줄만 */
function adminCxAcct(token, row, bank, acct, holder) {
  const a = adm_(token); need_(a, 'cx');
  const t = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  bank = t(bank, 20); acct = t(acct, 30).replace(/[^\d-]/g, ''); holder = t(holder, 20);
  if (!bank || acct.replace(/-/g, '').length < 6 || !holder) throw new Error('은행 · 계좌번호 · 예금주를 모두 넣어 주세요.');
  const lock = lock_();
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(SH.CX);
    ensureHead_(SH.CX, CX_HEAD);
    const r = rows_(SH.CX).find(x => x._row === row); if (!r) throw new Error('요청 줄을 찾지 못했어요.');
    if (!['요청', '환불 예정'].includes(String(r['처리'] || '요청'))) throw new Error('이미 끝난 요청이에요. 새로 불러와 주세요.');
    const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const set = (k, v) => sh.getRange(row, h.indexOf(k) + 1).setValues([[v]]);
    set('은행', bank); set('계좌번호', "'" + acct); set('예금주', holder);
    log_(a.name, '환불 계좌 입력', String(r['접수번호']) + ' · ' + String(r['참가자']));
  } finally { lock.releaseLock(); }
  return adminData(token);
}

/* ---------------- 메일 보내기 (11-15) ----------------
 * 하루 보낼 수 있는 수: 일반 Gmail 100명 · Google Workspace 1,500명 (받는 사람 기준, 첫 메일부터 24시간).
 * 협회 Workspace 계정이 생기면 그 계정의 「메일 보내기」 스크립트(gas/camp/MailRelay.gs.txt)를 웹앱으로 배포하고,
 * 이 스크립트 속성에 MAIL_RELAY_URL · MAIL_RELAY_KEY 를 넣으면 그 계정으로 보냄(키는 GitHub 에 두지 않음).
 * 둘 다 못 보내면 시트 「못 보낸 메일」에 남김 → 관리자 한눈에서 다시 보내기. */
function mailProps_() { const P = PropertiesService.getScriptProperties(); return { url: String(P.getProperty('MAIL_RELAY_URL') || '').trim(), key: String(P.getProperty('MAIL_RELAY_KEY') || '').trim() }; }
function relaySend_(m) {
  const R = mailProps_(); if (!R.url || !R.key) return { ok: false, msg: 'no relay' };
  try { const res = UrlFetchApp.fetch(R.url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, followRedirects: true, payload: JSON.stringify({ key: R.key, op: m ? 'send' : 'quota', mail: m || null }) });
    const o = JSON.parse(res.getContentText() || '{}'); return o && typeof o === 'object' ? o : { ok: false, msg: 'bad reply' }; } catch (e) { return { ok: false, msg: e.message }; }
}
function mailFailSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName('못 보낸 메일'); if (!sh) { sh = ss.insertSheet('못 보낸 메일'); sh.appendRow(['때', '종류', '받는 사람', '제목', '내용', '보내는 이름', '까닭', '다시 보낸 때']); sh.setFrozenRows(1); } return sh; }
function sendMail_(m) {
  const to = String(m.to || '').trim(); if (!to) return false;
  const mail = { to, subject: String(m.subject || '').slice(0, 250), body: String(m.body || ''), name: m.name || '한국스즈키음악협회' };
  if (m.html) mail.htmlBody = String(m.html);   /* 12-04: 꾸민 메일 (못 읽는 메일 앱은 body 글자로) */
  let why = '';
  const r = relaySend_(mail); if (r.ok) return true; if (r.msg !== 'no relay') why = '대신 보내기: ' + r.msg + ' · ';
  try { if (MailApp.getRemainingDailyQuota() > 0) { MailApp.sendEmail(mail); return true; } why += '오늘 보낼 수 있는 수를 다 씀'; } catch (e) { why += e.message; }
  try { mailFailSheet_().appendRow([stamp_(), m.kind || '', to, mail.subject, mail.body, mail.name, why, '']); } catch (e) {}
  return false;
}
/** 관리자 한눈에: 오늘 남은 수 · 보내는 계정 · 못 보낸 메일 */
function mailStatus_() {
  /* 12-01 새 서버(Supabase): 오늘 보낸 메일 기록으로 셈 (예전엔 남은 수가 늘 1500) · 못 보낸 메일은 「협회 메일 보내기」 앱 시트에 남음 */
  let st = null; try { if (typeof MailApp.supaStat === 'function') st = MailApp.supaStat(); } catch (e) {}
  if (st) return { via: '협회 메일 보내기', left: Math.max(0, st.limit - st.sent), own: null, sent: st.sent, limit: st.limit, fail: 0, failToday: st.fail, relay: true, supa: true };
  let left = null, via = 'Apps Script 계정', rl = null;
  const R = mailProps_(); if (R.url && R.key) { rl = relaySend_(null); if (rl.ok) { via = rl.from ? rl.from + ' (대신 보내기)' : '협회 계정 (대신 보내기)'; left = rl.left; } else via = '대신 보내기 안 됨: ' + rl.msg + ' → Apps Script 계정'; }
  let own = null; try { own = MailApp.getRemainingDailyQuota(); } catch (e) {}
  let fail = 0; try { const sh = SpreadsheetApp.getActive().getSheetByName('못 보낸 메일'); if (sh && sh.getLastRow() > 1) fail = sh.getRange(2, 8, sh.getLastRow() - 1, 1).getValues().filter(v => !String(v[0]).trim()).length; } catch (e) {}
  return { via, left: left != null ? left : own, own, fail, relay: !!(R.url && R.key) };
}
/** 못 보낸 메일 다시 보내기 (관리자) */
function mailRetry(token) {
  need_(adm_(token), ['subs', 'rp', 'cx']); const sh = SpreadsheetApp.getActive().getSheetByName('못 보낸 메일'); if (!sh || sh.getLastRow() < 2) return { ok: true, sent: 0, left: 0, mail: mailStatus_() };
  const V = sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues(); let sent = 0, left = 0;
  V.forEach((r, i) => { if (String(r[7]).trim()) return; const mail = { to: String(r[2]), subject: String(r[3]), body: String(r[4]), name: String(r[5] || '한국스즈키음악협회') };
    let ok = relaySend_(mail).ok; if (!ok) { try { if (MailApp.getRemainingDailyQuota() > 0) { MailApp.sendEmail(mail); ok = true; } } catch (e) {} }
    if (ok) { sh.getRange(i + 2, 8).setValue(stamp_()); sent++; } else left++; });
  return { ok: true, sent, left, mail: mailStatus_() };
}
/* ---------------- 알림·기록 ---------------- */
function mail_(sb, u) {
  try {
    const live = sb.ppl.filter(p => p.status === '정상'), m = firstMail_(sb, u);
    if (sb.email) sendMail_({ kind: '접수 완료', to: sb.email, subject: `[${camp_().base.name}] 접수 완료 ${sb.no}`, body: m.body, html: m.html, name: '한국스즈키음악협회' });
    if (ADMIN_EMAIL) sendMail_({ kind: '관리자 알림', to: ADMIN_EMAIL, subject: `[캠프 접수] ${sb.acad} ${sb.no} · ${live.length}명`, body: m.body, html: m.html, name: '한국스즈키음악협회' });
  } catch (e) { log_('시스템', '메일 실패', String(e)); }
}
/* 접수 변경 메일 (12-04 사용자): 선생님이 직접 고쳐 저장할 때마다 → 접수한 선생님에게만. 이번에 바뀐 것 · 금액 · 지금까지 바뀐 기록.
   관리자 화면에서 고친 것은 보내지 않음. 바뀐 것이 없으면 안 보냄. 기록은 sb.hist (30번까지, 서버 값만 씀) */
const W_ = n => (+n || 0).toLocaleString('ko-KR') + '원';
const billOf_ = sb => sb.ppl.filter(p => p.status === '정상').reduce((t, p) => t + amt_(p), 0) + sb.ppl.reduce((t, p) => t + (p.status === '취소' && !(+p.paidAmt > 0) ? +p.cxFee || 0 : 0), 0);
/* 사람별 신청 내역 한 줄: 권수 · 진도곡 · 추가 레슨 · 마스터클래스 · 음악회(오후 · 이브닝)와 곡 · 가족방 */
function pDetail_(sb, p) {
  const f = sb.form || {}, k = p.id.slice(sb.no.length + 1), i = (f.info || {})[k] || {}, L = [];
  const pg = String(i.prog || '').trim(), stu = !!pg;   /* 학생(권수 있음)은 신청 안 한 것도 「안 함」으로 보여 줌 (12-04 사용자) */
  if (stu) { const m = pg.match(/^(\S+)\s*(.*)$/), kw = m ? m[1] : pg, sg = m ? m[2].replace(/^~\s*|\s*~$/g, '').trim() : ''; L.push('권수 ' + kw); if (sg) L.push('진도곡 ' + sg); }
  if (+i.lessons > 0 || stu) L.push('추가 레슨 ' + (+i.lessons || 0) + '회');
  if (Array.isArray(i.mc) && i.mc.length) L.push('마스터클래스 ' + i.mc.join(', '));   /* 신청했을 때만 (12-04 사용자) */
  if (i.concert && i.concert !== '없음') { const sg = i.other ? (String(i.oc || '') + ' ' + String(i.ot || '')).trim() : String(i.song || '').replace(/^[A-Z]\d+-\d+\s*/, ''); L.push(i.concert + (sg ? ' 「' + sg + '」' : '')); } else if (stu) L.push('음악회 안 함');
  const R = f.room || {}, J = f.join || {}, head = R[k] ? k : (J[k] && R[J[k]]) ? J[k] : (() => { const x = (f.fam || []).find(y => y.id === k); if (!x) return ''; return R[x.link] ? x.link : (J[x.link] && R[J[x.link]]) ? J[x.link] : ''; })();
  if (head) { const hp = sb.ppl.find(q => q.id.slice(sb.no.length + 1) === head); L.push(head === k ? '가족방 대표' : '가족방 (' + (hp ? hp.name : '대표') + ' 방)'); }
  return L;
}
/* 사람별 비용 내역: 참가비 + 레슨 + 연회비 + 가족방 = 합계 */
function pCost_(sb, p) {
  const i = (((sb.form || {}).info || {})[p.id.slice(sb.no.length + 1)]) || {}, mc = Array.isArray(i.mc) && i.mc.length;
  const P = [['참가비', p.fee], [mc ? '레슨 · 마스터클래스' : '추가 레슨', p.lesson], ['연회비', p.dues], ['가족방', p.room]].filter(x => +x[1] > 0).map(x => x[0] + ' ' + W_(x[1]));
  return P.length > 1 ? P.join(' + ') + ' = ' + W_(amt_(p)) : P.length ? P[0] : W_(0);
}
function subDiff_(cur, sb) {
  const L = [], M = {}, who = p => p.name + ' (' + pKind_(p) + ')';
  if (cur.round !== sb.round && cur.round && sb.round) L.push('차수: ' + cur.round + ' → ' + sb.round);
  const AM = [['fee', '참가비'], ['lesson', '레슨'], ['dues', '연회비'], ['room', '가족방']];
  sb.ppl.forEach(p => {
    const c = cur.ppl.find(x => x.id === p.id);
    if (!c) { if (p.status === '정상') { M[p.id] = 'add'; L.push('추가: ' + who(p) + ' ' + W_(amt_(p))); } return; }
    if (c.status !== p.status) {
      if (p.status === '취소') { M[p.id] = 'cx'; L.push('취소: ' + c.name + (+p.cxFee > 0 ? ' (취소 수수료 ' + W_(p.cxFee) + ')' : '')); return; }
      if (p.status === '취소요청') { M[p.id] = 'cx'; L.push('취소 요청: ' + c.name); return; }
      if (p.status === '정상') { M[p.id] = 'add'; L.push('다시 참가: ' + who(p) + ' ' + W_(amt_(p))); return; }
    }
    if (p.status !== '정상') return;
    const ch = [];
    if (c.name !== p.name) ch.push('이름 ' + c.name + ' → ' + p.name);
    if ((c.inst || '') !== (p.inst || '')) ch.push('악기 ' + (instAb_(c.inst) || '-') + ' → ' + (instAb_(p.inst) || '-'));
    if ((c.type || '') !== (p.type || '')) ch.push('구분 ' + (c.type || '-') + ' → ' + (p.type || '-'));
    { const d0 = pDetail_(cur, c), d1 = pDetail_(sb, p), gone = d0.filter(x => !d1.includes(x)), came = d1.filter(x => !d0.includes(x));
      if (gone.length || came.length) ch.push(gone.length && came.length ? gone.join(' · ') + ' → ' + came.join(' · ') : came.length ? came.join(' · ') + ' 추가' : gone.join(' · ') + ' 뺌'); }
    { const inf = s => (((s.form || {}).info || {})[p.id.slice(sb.no.length + 1)]) || {}, a0 = inf(cur), a1 = inf(sb), pp = i => [i.p1, i.p2].filter(Boolean).join(' / ') || '-';   /* 12-27 개인레슨 알림용 */
      if (pp(a0) !== pp(a1)) ch.push('선호 교수 ' + pp(a0) + ' → ' + pp(a1)); if (!!a0.noBase !== !!a1.noBase) ch.push('기본 레슨 ' + (a0.noBase ? '안 받음' : '받음') + ' → ' + (a1.noBase ? '안 받음' : '받음')); }
    AM.forEach(([k, n]) => { if ((+c[k] || 0) !== (+p[k] || 0)) ch.push(n + ' ' + W_(c[k]) + ' → ' + W_(p[k])); });
    if (ch.length) { M[p.id] = 'chg'; L.push(p.name + ': ' + ch.join(', ')); }
    if (p.pay === '신고' && !(c.pay === '신고' && c.rep && p.rep && c.rep.id === p.rep.id)) { const r = p.rep && p.rep.rows && p.rep.rows[p.id] || {}; L.push('입금 신고: ' + p.name + (+r.a > 0 ? ' ' + W_(r.a) : '')); }
  });
  cur.ppl.forEach(c => { if (!sb.ppl.some(p => p.id === c.id) && c.status === '정상') L.push('빠짐: ' + c.name); });
  const F0 = cur.form || {}, F1 = sb.form || {};
  if ((F0.rnote || '') !== (F1.rnote || '')) L.push('방 요청: ' + (F1.rnote ? F1.rnote.slice(0, 60) : '지움'));
  if (JSON.stringify(F0.rreq || {}) !== JSON.stringify(F1.rreq || {})) L.push('가족방 요청을 고쳤어요');
  if ((F0.note || '') !== (F1.note || '')) L.push('메모: ' + (F1.note ? F1.note.slice(0, 60) : '지움'));
  if (JSON.stringify(F0.ens || {}) !== JSON.stringify(F1.ens || {})) L.push('앙상블 신청을 고쳤어요');
  const out = L.slice(0, 40); out.mark = M; return out;
}
/* 메일 공통 (12-04): 사람 한 명 — 글자판 · 꾸민판. t = '' | '추가' | '수정' */
const mE_ = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/* 악기 줄임 (12-04 사용자: 메일에서는 무조건 VN · VC …) */
const INST_AB_ = { '바이올린': 'Vn', '비올라': 'Va', '첼로': 'Vc', '플루트': 'Fl', '기타': 'Gt', '피아노': 'Pf' };   /* 접수 화면 IAB 와 같게 */
const instAb_ = x => INST_AB_[String(x || '').trim()] || String(x || '');
const pKind_ = p => [p.type || p.kind, instAb_(p.inst)].filter(Boolean).join(' · ');
function pTxt_(sb, p, t, ex) { return (t ? '● ' : '- ') + (p.inst ? instAb_(p.inst) + ' ' : '') + p.name + (pAge_(sb, p) ? ' ' + pAge_(sb, p) : '') + ' (' + (p.type || p.kind) + ') ' + W_(amt_(p)) + (p.rndN ? ' · ' + p.rndN : '') + (t ? ' [' + t + ']' : '') + pDetail_(sb, p).concat(['비용: ' + pCost_(sb, p)], ex || []).map(x => '\n    · ' + x).join('') + '\n'; }
/* 메일 칩 (12-04 사용자): 참가 구분만 색 칩 — 접수 화면 .kind 와 같은 색 (연주하는 사람 청록 · 보호자 · 동반가족 등 주황). 악기는 글자 그대로 */
const NOPLAY_ = ['보호자', '첫번째 보호자', '동반가족', '15개월 미만'];
function pChips_(p) {
  const ty = String(p.type || p.kind || ''), np = String(p.kind || '') === '가족' || NOPLAY_.includes(ty) || /보호자|동반가족|15개월|아기/.test(ty);   /* 12-04: 「회원의 첫번째 보호자」 같은 긴 이름도 주황 */
  return `<span style="display:inline-block;padding:1px 9px;margin-left:4px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;color:${np ? '#B26A00' : '#0B6F6C'};background:${np ? '#FFF4E0' : '#E3F3F2'}">${mE_(ty)}</span>` ;
}
/* 학생 나이 (12-04 사용자: 이름 옆에 꼭) — 출생연도로 셈(올해 − 출생연도). 신청서 값 → 직접 추가한 학생 → 학생 명단 순서로 찾음 */
let AGE_ROS_ = null;
function pAge_(sb, p) {
  if (!/학생|자녀/.test(String(p.type || p.kind || ''))) return '';
  const f = sb.form || {}, k = p.id.slice(sb.no.length + 1), i = (f.info || {})[k] || {};
  let by = String(i.by || ((f.extra || []).find(x => x.id === k) || {}).birth || '').replace(/\D/g, '');
  if (!by) { try { if (!AGE_ROS_) { AGE_ROS_ = {}; rows_(SH.S).forEach(r => AGE_ROS_[String(r['ID'])] = String(r['출생연도'] || '')); } by = String(AGE_ROS_[k] || '').replace(/\D/g, ''); } catch (e) {} }
  if (!/^(19|20)\d\d$/.test(by)) return '';
  const age = +String(today_()).slice(0, 4) - +by; return age >= 1 && age < 100 ? age + '세' : '';   /* 0세(출생연도 = 올해, 대개 빈 값)는 안 보임 */
}
/* 화면 「한눈에」용 카드 (12-04 사용자: 상자 · PC · 휴대폰 모두 1열, 인쇄만 2열) — 메일은 표(pRow_) 그대로 */
function pCard_(sb, p, t, ex) {
  const E = mE_, c = t === '추가' ? '#137a3a' : '#d62d2d', d = pDetail_(sb, p), bg = t ? (t === '추가' ? '#eef9f1' : '#fdf0f0') : '#fff', age = pAge_(sb, p);
  return `<div style="break-inside:avoid;page-break-inside:avoid;text-align:left;background:${bg};border:1px solid #dfe5ea;border-radius:12px;padding:10px 12px;word-break:keep-all">` +
    `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div style="min-width:0">${t ? `<b style="color:${c}">●</b> ` : ''}${p.inst ? `<span style="color:#6b7280;font-size:13px;font-weight:700;margin-right:5px">${E(instAb_(p.inst))}</span>` : ''}<b>${E(p.name)}</b>${age ? ` <span style="font-size:13px">${E(age)}</span>` : ''}${pChips_(p)}</div>` +
    `<div style="text-align:right;white-space:nowrap;font-weight:700">${E(W_(amt_(p)))}${p.rndN ? `<div style="line-height:1">${rndChip_(p.rndN)}</div>` : ''}</div></div>` +
    `<div style="color:#444;font-size:13px;line-height:1.65;margin-top:4px">${d.concat(['비용: ' + pCost_(sb, p)], ex || []).map(x => `<div style="padding-left:11px;text-indent:-11px">· ${E(x)}</div>`).join('')}</div></div>`;
}
/* 차수 칩 (12-04 사용자: 금액 밑 오른쪽에 1차 · 2차 …) */
const RND_COL_ = [['#1f5fd1', '#e8f0fe'], ['#b26a00', '#fff1d6'], ['#7a3fd1', '#f1eafd'], ['#444', '#eceff3']];
function rndChip_(n) { const k = Math.max(0, (parseInt(String(n), 10) || 1) - 1), c = RND_COL_[Math.min(k, RND_COL_.length - 1)]; return `<span style="display:inline-block;margin-top:2px;padding:0 6px;border-radius:999px;font-size:11px;font-weight:700;color:${c[0]};background:${c[1]};white-space:nowrap">${mE_(n)}</span>`; }
function pRow_(sb, p, t, ex) {
  const E = mE_, c = t === '추가' ? '#137a3a' : '#d62d2d', d = pDetail_(sb, p), bg = t ? (t === '추가' ? '#eef9f1' : '#fdf0f0') : '#fff';   /* 금액은 이름 줄에만 → 아래 내역은 너비를 다 씀 */
  return `<tbody style="break-inside:avoid;page-break-inside:avoid"><tr style="background:${bg}"><td style="padding:8px 10px 0;vertical-align:top;word-break:keep-all">` +
    `${t ? `<b style="color:${c}">●</b> ` : ''}${p.inst ? `<span style="color:#6b7280;font-size:13px;font-weight:700;margin-right:5px">${E(instAb_(p.inst))}</span>` : ''}<b>${E(p.name)}</b>${pAge_(sb, p) ? ` <span style="font-size:13px">${E(pAge_(sb, p))}</span>` : ''}${pChips_(p)}${t ? ` <span style="color:${c};font-size:12px;font-weight:700">${t}</span>` : ''}` +
    `</td><td style="padding:8px 10px 0;text-align:right;white-space:nowrap;vertical-align:top;font-weight:700">${E(W_(amt_(p)))}${p.rndN ? `<div style="line-height:1">${rndChip_(p.rndN)}</div>` : ''}</td></tr>` +
    `<tr style="background:${bg}"><td colspan="2" style="padding:2px 10px 8px 22px;border-bottom:1px solid #e3e6ea;color:#444;font-size:13px;line-height:1.7;word-break:keep-all">${d.concat(['비용: ' + pCost_(sb, p)], ex || []).map(x => `<div style="padding-left:11px;text-indent:-11px">· ${E(x)}</div>`).join('')}</td></tr></tbody>`;   /* 인쇄 때 한 사람이 두 쪽으로 안 나뉘게 · 12-04: 낱말 중간에서 안 끊기게 · 넘친 줄은 점 뒤에 맞춤 */
}
const mH2_ = t => `<div style="font-size:14px;font-weight:700;color:#1f5fd1;margin:22px 0 8px">${t}</div>`;
/* 자동 발송 / 요청하신 메일 구분 (12-04 사용자) */
const MAIL_KIND_ = { auto: ['자동 발송', '#0B6F6C', '#E3F3F2'], req: ['요청하신 메일', '#6b21a8', '#f3e8ff'] };
const mBadge_ = k => { const b = MAIL_KIND_[k]; return b ? `<div style="margin:0 0 8px"><span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:700;color:${b[1]};background:${b[2]}">${b[0]}</span></div>` : ''; };
const mWrap_ = (to, title, sub, inner, kind) => `<div style="font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:600px;color:#1b1d21;font-size:15px;line-height:1.6"><div style="margin:0 0 18px;text-align:center"><img src="https:\/\/app.suzukimusickorea.org/camp/mail-logo.jpg" alt="SUZUKI MUSIC KOREA" width="236" height="52" style="display:block;margin:0 auto;border:0"></div><div style="font-size:15px;margin-bottom:10px">${mE_(to)}께</div>${mBadge_(kind)}<div style="font-size:18px;font-weight:700">${mE_(title)}</div><div style="color:#6b7280;font-size:13px">${mE_(sub)}</div>${inner}</div>`;
const campUrl_ = () => 'https:\/\/app.suzukimusickorea.org/camp/' + (String(setting_('테스트 로그인') || '').trim() ? '?test' : '');
/* 12-04 사용자: 메일 안에 전체 내역 — 바뀐 사람을 맨 위에 빨간 점으로, 나머지는 그 아래 모두 (펼치기는 메일 앱에서 안 돼서 다 펼쳐 둠) */
function changeMail_(cur, sb, h) {
  const C = camp_().base.name, b0 = billOf_(cur), b1 = billOf_(sb), M = h.mark || {}, E = mE_, url = campUrl_();
  const live = sb.ppl.filter(p => p.status === '정상'), gone = sb.ppl.filter(p => M[p.id] === 'cx');
  const top = live.filter(p => M[p.id]), rest = live.filter(p => !M[p.id]);
  const money = b0 !== b1 ? `${W_(b0)} → ${W_(b1)} (${b1 > b0 ? '+' : '−'}${W_(Math.abs(b1 - b0))})` : `${W_(b1)} (그대로)`;
  const old = (sb.hist || []).slice(0, -1).slice(-5), hist = [`${String(sb.createdAt || '').slice(5, 16)} 접수 완료`].concat(old.map(x => String(x.at).slice(5, 16) + ' ' + x.lines.length + '건 고침'), [h.at.slice(5, 16) + ' 이번 변경 ' + h.lines.length + '건']);
  const tag = p => M[p.id] === 'add' ? '추가' : M[p.id] === 'chg' ? '수정' : '';
  const to = `${sb.acad} ${sb.owner} 선생님`;   /* 받는 사람 = 접수한 선생님 (12-04 사용자) */
  const body = `${to}께\n\n[자동 발송] 접수를 고쳐 저장하면 자동으로 보내지는 메일이에요.\n\n${C} 접수가 바뀌었어요.\n고친 사람: ${h.by} 선생님 · ${h.at.slice(0, 16)}\n\n` +
    `■ 이번에 바뀐 것 (${h.lines.length}건)\n` + h.lines.map(x => '- ' + x).join('\n') +
    `\n\n■ 입금하실 금액\n${money}` +
    `\n\n■ 전체 명단 ${live.length}명` + (top.length ? ' (● = 이번에 바뀐 사람, 맨 위)' : '') + '\n' + top.concat(rest).map(p => pTxt_(sb, p, tag(p))).join('\n') +
    (gone.length ? '\n\n■ 취소\n' + gone.map(p => '- ' + p.name + ' (' + pKind_(p) + ')').join('\n') : '') +
    `\n\n■ 바뀐 기록\n` + hist.map(x => '- ' + x).join('\n') +
    `\n\n입금 신고 · 고치기는 접수 화면 「내 접수」에서 해 주세요.\n${url}`;
  const html = mWrap_(to, `${C} 접수가 바뀌었어요`, `고친 사람: ${h.by} 선생님 · ${h.at.slice(0, 16)}`,
    mH2_(`이번에 바뀐 것 (${h.lines.length}건)`) + h.lines.map(x => `<div style="padding:6px 10px;margin-bottom:4px;background:#fff7e6;border-radius:6px">${E(x)}</div>`).join('') +
    mH2_('입금하실 금액') + `<div style="font-size:20px;font-weight:700;padding:12px 16px;border:1px solid #cfe0fb;background:#f3f7ff;border-radius:12px">${E(money)}</div>` +
    mH2_(`전체 명단 ${live.length}명` + (top.length ? ` <span style="font-weight:400;color:#6b7280;font-size:12px"><b style="color:#d62d2d">●</b> 이번에 바뀐 사람 (맨 위)</span>` : '')) +
    `<table style="width:100%;border-collapse:collapse;font-size:14px">${top.concat(rest).map(p => pRow_(sb, p, tag(p))).join('')}</table>` +
    (gone.length ? mH2_('취소') + `<div style="color:#6b7280;font-size:14px">${gone.map(p => `<s>${E(p.name)}</s> (${E(pKind_(p))})`).join('<br>')}</div>` : '') +
    mH2_('바뀐 기록') + `<div style="color:#6b7280;font-size:13px">${hist.map(E).join('<br>')}</div>` +
    `<div style="margin:22px 0 0;font-size:13px;color:#6b7280">입금 신고 · 고치기는 접수 화면 「내 접수」에서 해 주세요.<br><a href="${url}" style="color:#1f5fd1">${E(url)}</a></div>`, 'auto');
  return { body, html };
}
/* 처음 접수 메일 (12-04 사용자: 변경 메일과 같은 모양 — 사람마다 내역 · 비용) */
function firstMail_(sb, u) {
  const C = camp_().base.name, E = mE_, url = campUrl_(), live = sb.ppl.filter(p => p.status === '정상'), bill = billOf_(sb), at = String(sb.createdAt || stamp_()).slice(0, 16);
  const to = `${sb.acad} ${u.name} 선생님`;
  const body = `${to}께\n\n[자동 발송] 접수를 마치면 자동으로 보내지는 메일이에요.\n\n${C} 접수가 완료되었어요.\n접수한 때: ${at}\n\n접수번호: ${sb.no}\n차수: ${sb.round}\n인원: ${live.length}명\n\n■ 입금하실 금액\n${W_(bill)}` +
    `\n\n■ 전체 명단 ${live.length}명\n` + live.map(p => pTxt_(sb, p, '')).join('\n') +
    `\n\n입금한 뒤 접수 화면의 「내 접수」에서 사람별로 입금 신고를 해 주세요.\n${url}`;
  const html = mWrap_(to, `${C} 접수가 완료되었어요`, `접수한 때: ${at}`,
    `<div style="margin-top:12px;font-size:14px;color:#444">접수번호 ${E(sb.no)} · ${E(sb.round || '')} · ${live.length}명</div>` +
    mH2_('입금하실 금액') + `<div style="font-size:20px;font-weight:700;padding:12px 16px;border:1px solid #cfe0fb;background:#f3f7ff;border-radius:12px">${E(W_(bill))}</div>` +
    mH2_(`전체 명단 ${live.length}명`) + `<table style="width:100%;border-collapse:collapse;font-size:14px">${live.map(p => pRow_(sb, p, '')).join('')}</table>` +
    `<div style="margin:22px 0 0;font-size:13px;color:#6b7280">입금한 뒤 접수 화면의 「내 접수」에서 사람별로 입금 신고를 해 주세요.<br><a href="${url}" style="color:#1f5fd1">${E(url)}</a></div>`, 'auto');
  return { body, html };
}
function chgMail_(u) {
  const J = CHG_MAIL; CHG_MAIL = [];
  J.forEach(({ cur, sb, h }) => {
    const to = (u.name === sb.owner && u.tid ? acctEmail_(u.tid) : '') || String(cur.email || sb.email || '').trim();   /* 접수한 선생님에게만 */
    if (!to) return;
    sendMail_({ kind: '접수 변경', to, subject: `[${camp_().base.name}] 접수 변경 ${sb.no} (${(sb.hist || []).length}번째)`, ...changeMail_(cur, sb, h), name: '한국스즈키음악협회' });
  });
}
/* ---------------- 게시판 게시판 (「문의」 시트) ----------------
   글은 시트 한 줄(칸 13개)이라 용량 걱정 없음. 사진은 드라이브 「캠프 문의 사진」 폴더에(5MB까지). */
const ISS = '문의';
const ISS_HEAD = ['번호', '일시', '이름', '연락처 뒤4자리', '학원', '화면', '내용', '사진', '상태', '답변', '처리일', '처리자', '환경', '교사ID', '이메일', '분류', '답글들', '읽음', '담당'];   /* 01-01 담당 = 직접 고른 답변 담당 (비면 저절로) */   /* 12-01 답글들 = [{k:a|t, by, at, text}] 시간순 · 읽음 = 선생님이 답글을 본 때 */   // 이메일 (11-15): 해외 게시판(로그인 없이 이름 · 이메일)   // 교사ID (11-11): 회원 계정으로 로그인해 쓴 글 → 회원관리 문의와 연결
const ISS_STATES = ['미해결', '해결 중', '해결'];
function issSheet_() {
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(ISS);
  if (!sh) { sh = ss.insertSheet(ISS); sh.appendRow(ISS_HEAD); sh.setFrozenRows(1); sh.getRange('A:A').setNumberFormat('@'); }
  else { const h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String); let n = h.filter(String).length; ['교사ID', '이메일', '분류', '답글들', '읽음', '담당'].forEach(k => { if (h.indexOf(k) < 0) sh.getRange(1, ++n).setValue(k); }); }
  return sh;
}
/* 12-01 사용자: 답글을 덮어쓰지 않고 시간순으로 쌓음 (예전 답변 한 개는 첫 답글로) */
function issRps_(r) { let L = []; try { L = JSON.parse(String(r['답글들'] || '[]')); } catch (e) { L = []; } if (!Array.isArray(L)) L = [];
  if (!L.length && String(r['답변'] || '').trim()) L = [{ k: 'a', by: String(r['처리자'] || '운영진'), at: dstr_(r['처리일']) || '', text: String(r['답변']), old: 1 }];
  return L.filter(x => x && x.text).map(x => Object.assign({ k: x.k === 't' ? 't' : 'a', by: String(x.by || ''), at: String(x.at || ''), text: String(x.text), old: x.old ? 1 : 0 }, x.ed ? { ed: String(x.ed), eb: String(x.eb || '') } : {})); }   /* 12-16 ed · eb = 관리자가 고친 때 · 사람 */
function issPush_(sh, row, r, rp) { const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), c = h.indexOf('답글들'); if (c < 0) return;
  const L = issRps_(r).map(x => { const o = Object.assign({}, x); if (!o.old) delete o.old; return o; }).concat([rp]).slice(-60); sh.getRange(row, c + 1).setValues([[JSON.stringify(L)]]); }
/* 01-01 사용자: 문의마다 답변 담당 — 숙박 정찬양 · 개인레슨/마클/협연 최서희 · 오후음악회 박정연 · 악보 황선경 · 전체 스케쥴 김가현 · 입금/취소 · 공문/증명서 조진의 (설정 「문의 답변 담당」에서 바꿈 · 글마다 직접 고를 수도) */
const DUTY_KEYS = ['room', 'lesson', 'con', 'score', 'sched', 'pay', 'doc', 'etc'];
const DUTY_DEF = { room: '정찬양', lesson: '최서희', con: '박정연', score: '황선경', sched: '김가현', pay: '조진의', doc: '조진의' };
function dutyMap_() { let m = null; try { m = JSON.parse(String(setting_('문의 답변 담당') || 'null')); } catch (e) {} return m && typeof m === 'object' && !Array.isArray(m) ? Object.assign({}, DUTY_DEF, m) : DUTY_DEF; }
function dutyKey_(cat, text) {
  const t = String(text || ''), oh = /오후\s*음악/.test(t);
  if (cat === '가족방 · 숙소') return 'room';
  if (/공문|증명서|확인서|결석|(초등|중|고등)학교.{0,12}학년/.test(t)) return 'doc';
  if (cat === '입금 · 금액') return 'pay';
  if (/악보/.test(t)) return 'score';
  if (!oh && /오케|그룹\s*(레슨|수업)|스케[쥴줄]|일정|시간표/.test(t) && !/교수님?\s*레슨|개인\s*레슨|마스터|마클|협연|이브닝/.test(t)) return 'sched';
  if (cat === '음악회 · 곡') return !oh && /협연|이브닝|오디션|마스터|마클/.test(t) ? 'lesson' : 'con';
  if (cat === '레슨') return oh && !/레슨|마스터|마클|협연|이브닝/.test(t) ? 'con' : 'lesson';
  return 'etc';
}
const dutyWait_ = x => x.state === '미해결' || (x.state !== '해결' && x.rps.length > 0 && x.rps[x.rps.length - 1].k === 't');
/* 담당자(관리자 권한)로 등록된 선생님 + 답변 담당으로 정해 둔 이름 */
function dutyNames_() { const M = dutyMap_(); return [...new Set(staff_().filter(x => x.on).map(x => x.name).concat(Object.keys(M).map(k => String(M[k] || '')), Object.keys(DUTY_DEF).map(k => DUTY_DEF[k])).filter(Boolean))]; }
/** 관리자: 글 하나의 담당 바꾸기 (name 비면 저절로 · '-' = 담당 없음) */
function adminIssDuty(token, row, name) {
  const a = adm_(token); need_(a, ['q', 'room']); name = String(name || '').trim();
  if (name && name !== '-' && !dutyNames_().includes(name)) throw new Error('담당자로 등록된 선생님만 고를 수 있어요.');
  const lock = lock_();
  try { const sh = issSheet_(), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), r = rows_(ISS).find(x => x._row === row); if (!r || !r['번호']) throw new Error('글을 찾지 못했어요. 새로 불러와 주세요.');
    sh.getRange(row, h.indexOf('담당') + 1).setValues([[name]]); log_('관리자 ' + a.name, '문의 담당 ' + (name === '-' ? '없음' : name || '저절로'), String(r['번호'])); } finally { lock.releaseLock(); }
  return adminData(token);
}
/** 관리자: 종류마다 답변 담당 정하기 */
function adminDutySave(token, m) {
  const a = adm_(token); need_(a, 'q'); const ok = dutyNames_(), o = {};
  DUTY_KEYS.forEach(k => { const v = String((m || {})[k] || '').trim(); if (v && !ok.includes(v)) throw new Error('담당자로 등록된 선생님만 고를 수 있어요.'); o[k] = v; });
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정'), r = rows_('설정').find(x => String(x['항목']) === '문의 답변 담당');
  if (r) sh.getRange(r._row, 2).setValues([[JSON.stringify(o)]]); else sh.appendRow(['문의 답변 담당', JSON.stringify(o), '문의 종류마다 답변 담당 (문의사항 › 답변 담당 정하기)']);
  log_('관리자 ' + a.name, '문의 답변 담당', JSON.stringify(o)); return adminData(token);
}
/** 선생님(접수 화면): 내가 답변 담당인 기다리는 문의 */
function dutyIss(token) {
  const u = who_(token); if (!u || !u.tid || u.admin) return { ok: true, list: [] };
  const s = staff_().find(x => x.on && x.tid === u.tid) || (dutyNames_().includes(u.name) && teachers_().filter(t => t.name === u.name).length === 1 ? { name: u.name } : null); if (!s) return { ok: true, list: [] };
  return { ok: true, list: issues_().filter(x => x.duty === s.name && dutyWait_(x)).reverse().map(x => ({ no: x.no, at: x.at, name: x.name, acad: x.acad, text: x.text.slice(0, 160) })) };
}
function issues_() {
  issSheet_(); const DM = dutyMap_();
  return rows_(ISS).filter(r => r['번호']).map(r => ({ row: r._row, no: String(r['번호']), at: pdt_(r['일시']), name: String(r['이름']), p4: String(r['연락처 뒤4자리'] || ''), acad: String(r['학원'] || ''),
    where: String(r['화면'] || ''), text: String(r['내용'] || ''), pic: String(r['사진'] || ''), state: String(r['상태'] || '미해결'), reply: String(r['답변'] || ''),
    done: dstr_(r['처리일']), by: String(r['처리자'] || ''), env: String(r['환경'] || ''), tid: String(r['교사ID'] || ''), email: String(r['이메일'] || ''), cat: String(r['분류'] || '') || issCat_(r['내용'], r['화면'], r['환경']),
    rps: issRps_(r), seen: String(r['읽음'] || ''), dutyM: String(r['담당'] || '').trim() })).map(x => Object.assign(x, { need: !x.rps.length || x.rps[x.rps.length - 1].k === 't', duty: x.dutyM === '-' ? '' : x.dutyM || String(DM[dutyKey_(x.cat, x.text)] || '') })).map(x => Object.assign(x, { wait: dutyWait_(x) }));
}
/* 안 되는 것 알리기 · 게시판 글 저절로 분류 (11-16 사용자). 낱말 + 화면 기준 · 관리자가 바꿀 수 있음 */
const ISS_WHERE = ['접수가 안 돼요', '방 요청', '입금 · 취소 · 환불', '앙상블 · 레슨 · 시간표', '질문'];   /* 12-16 접수 화면 게시판 「어떤 글인가요」(Q_W) — 관리자가 바꿀 수 있음 */
const ISS_W2CAT = { '방 요청': '가족방 · 숙소', '입금 · 취소 · 환불': '입금 · 금액', '앙상블 · 레슨 · 시간표': '레슨', '접수가 안 돼요': '화면 오류' };
const ISS_CATS = ['로그인', '명단 · 학생', '가족방 · 숙소', '레슨', '음악회 · 곡', '입금 · 금액', '화면 오류', '기타'];
function issCat_(text, where, env) {
  const t = String(text || '') + ' ' + String(where || ''), e = String(env || '');
  const R = [['로그인', /로그인|비번|비밀번호|인증|PIN|핀번호|가입|아이디/i], ['가족방 · 숙소', /가족방|숙소|방 ?배정|방 ?요청|객실|침대/], ['레슨', /레슨|마스터 ?클래스|그룹 ?수업|시간표/],
    ['음악회 · 곡', /음악회|연주곡|곡 |곡을|곡이|음원|오디션|트와일|이브닝|앙상블/], ['입금 · 금액', /입금|금액|참가비|환불|취소|계좌|영수증|원이|만원|할인|연회비/],
    ['명단 · 학생', /명단|학생|자녀|보호자|동반|가족|나이|생년|권수|진도|이름/], ['화면 오류', /버튼|화면|안 ?눌|멈|오류|에러|느려|로딩|하얗|깨져|안 ?떠|안 ?보여|넘어가지|안 ?넘어/]];
  for (const [k, re] of R) if (re.test(t)) return k;
  const m = /화면 form\/(\d)/.exec(e); if (m) return { 1: '로그인', 2: '명단 · 학생', 3: '명단 · 학생', 4: '음악회 · 곡', 5: '입금 · 금액' }[m[1]] || '기타';
  return '기타';
}
/** 선생님: 글 쓰기 — 로그인한 사람만 (11-11 사용자 결정. 로그인이 안 되는 경우는 카카오톡 채널로) */
function submitIssue(token, d) {
  d = d || {};
  let u = null; try { if (token) u = who_(token); } catch (e) {}
  const name = String(u ? u.name : d.name || '').trim().slice(0, 20);
  const p4 = String(d.phone || '').replace(/\D/g, '').slice(-4);
  const text = String(d.text || '').trim();
  if (!u) throw new Error('로그인한 뒤 남길 수 있어요. 로그인이 안 되면 카카오톡 채널 「suzukimusickorea」로 알려 주세요.');   /* 11-11: 로그인한 사람만 (누가 썼는지 알 수 있게) */
  if (!name) throw new Error('이름을 넣어 주세요.');
  if (!u && p4.length < 4) throw new Error('휴대전화 번호를 넣어 주세요 (답을 드릴 때 써요).');
  if (text.length < 2) throw new Error('어떤 문제인지 적어 주세요.');
  if (text.length > 2000) throw new Error('2000자까지 적을 수 있어요.');
  const C = CacheService.getScriptCache(), k = 'iss_' + (name + p4).replace(/\s/g, '');
  if (C.get(k)) throw new Error('방금 글을 올렸어요. 1분 뒤에 다시 올려 주세요.');
  let pic = '';
  if (d.file && d.file.data) {
    if (String(d.file.data).length > 7000000) throw new Error('사진은 5MB까지 올릴 수 있어요.');
    if (!/^image\//.test(d.file.type || '')) throw new Error('사진(이미지) 파일만 올릴 수 있어요.');
    pic = drivePut_('문의 사진', today_().replace(/-/g, '') + '-' + fnv_(d.file.data) + '-' + name + '-' + String(d.file.name || 'pic').slice(-40), d.file.type, d.file.data, false).url;   /* 12-03 다리 */
  }
  const lock = lock_();
  let no;
  try {
    const sh = issSheet_();
    const n = rows_(ISS).reduce((m, r) => Math.max(m, +String(r['번호']).replace(/\D/g, '') || 0), 0) + 1;
    no = 'Q' + String(n).padStart(3, '0');
    const acad = u ? (u.acads || []).join(', ') : String(d.acad || '').slice(0, 40);
    const H = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), row = new Array(H.length).fill('');
    const put = (k, v) => { const j = H.indexOf(k); if (j >= 0) row[j] = v; };
    put('번호', no); put('일시', stamp_()); put('이름', name); put('연락처 뒤4자리', p4 ? "'" + p4 : ''); put('학원', acad); put('화면', String(d.where || '').slice(0, 40)); put('내용', text); put('사진', pic); put('상태', '미해결'); put('환경', String(d.env || '').slice(0, 300)); put('교사ID', u && u.tid ? u.tid : ''); put('분류', issCat_(text, d.where, d.env));
    sh.appendRow(row);
    C.put(k, '1', 60);
  } finally { lock.releaseLock(); }
  log_(name, '문의', no);
  return { ok: true, no, mine: u ? myIssues_(u) : [] };
}
function myIssues_(u) { return issues_().filter(x => (x.tid && u.tid ? x.tid === u.tid : x.name === u.name) || (!!u.admin && (u.acads || []).some(a => a && String(x.acad || '').split(',').map(y => y.trim()).includes(a))))   /* 12-05 관리자로 학원 화면을 열면 그 학원 선생님들 문의도 */   /* 교사ID 있으면 교사ID로, 예전 글 · 비회원은 이름으로 */.reverse().map(x => ({ no: x.no, at: x.at, where: x.where, text: x.text, pic: !!x.pic, state: x.state, reply: x.reply, done: x.done, cat: x.cat, con: cpEnv_(x.env), rps: x.rps, unread: x.rps.filter(p => p.k === 'a' && !p.old && String(p.at) > String(x.seen || '')).length })); }
/** 12-01 사용자: 선생님이 내 글에 답글 더 달기 · 답글 읽음 표시 */
function issueReply(token, no, text) { const u = who_(token); text = String(text || '').trim(); if (text.length < 1) throw new Error('답글을 적어 주세요.'); if (text.length > 2000) throw new Error('2000자까지 적을 수 있어요.');
  const lock = lock_(); try { const sh = issSheet_(), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), r = rows_(ISS).find(x => String(x['번호']) === String(no));
    if (!r || !(String(r['교사ID'] || '') && u.tid ? String(r['교사ID']) === u.tid : String(r['이름']) === u.name)) throw new Error('내가 올린 글이 아니에요.');
    issPush_(sh, r._row, r, { k: 't', by: u.name, at: stamp_().slice(0, 16), text });
    if (String(r['상태']) === '해결') sh.getRange(r._row, h.indexOf('상태') + 1).setValues([['해결 중']]);
    log_(u.name, '게시판 답글', String(no)); } finally { lock.releaseLock(); }
  return { ok: true, mine: myIssues_(u) }; }
function issueSeen(token) { const u = who_(token), sh = issSheet_(), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), c = h.indexOf('읽음'); if (c < 0) return { ok: true };
  const now = stamp_().slice(0, 16); rows_(ISS).filter(r => (String(r['교사ID'] || '') && u.tid ? String(r['교사ID']) === u.tid : String(r['이름']) === u.name)).forEach(r => { const L = issRps_(r); if (L.some(p => p.k === 'a' && !p.old && p.at > String(r['읽음'] || ''))) sh.getRange(r._row, c + 1).setValues([[now]]); });
  return { ok: true, mine: myIssues_(u) }; }
/* 앙상블 팀 상자 (12-04 사용자): 학원 단위 — 어느 팀 · 만든 학원 · 함께하는 학원 · 곡(최대 2곡) */
function ensInfo_(all, acads) {
  try { return teams_(all).filter(t => acads.some(a => t.rep === a || t.acads.includes(a))).map(t => { const e = ((all.find(sb => sb.no === t.no) || {}).form || {}).ens || {};
    const songs = [1, 2].map(i => { const bj = String(e['bj' + i] || ''); return { k: String(e['k' + i] || '').trim(), c: String(e['c' + i] || '').trim(), d: +e['d' + i] || 0, acc: /반주자/.test(bj) || !!e['acc' + i], v: /영상/.test(bj) || !!e['video' + i] }; }).filter(x => x.c || x.k);   /* supa: bj = 반주자 · 영상 · 없음, d = 연주 분 */
    const mins = songs.reduce((t, x) => t + x.d, 0) || +e.tm || 0;
    return { name: t.name, rep: t.rep, mates: t.acads.filter(a => a !== t.rep), songs, time: mins ? mins + '분' : '' }; }); } catch (e) { return []; }
}
function ensTxt_(T) { return T.map(t => `■ 앙상블 팀: ${t.name}\n만든 학원: ${t.rep}\n함께하는 학원: ${t.mates.join(', ') || '없음'}\n` + (t.songs.length ? t.songs.map((x, i) => `곡${i + 1}: ${[x.k, x.c].filter(Boolean).join(' · ')}${x.d ? ' ' + x.d + '분' : ''}${x.acc ? ' · 반주자' : ''}${x.v ? ' · 영상 사용' : ''}`).join('\n') : '곡: 아직 안 넣음') + (t.time ? `\n연주 시간: ${t.time}` : '')).join('\n\n'); }
function ensBox_(T) {
  const E = mE_;
  return T.map(t => `<div style="padding:12px 16px;border:1px solid #d8b4fe;background:#faf5ff;border-radius:12px;font-size:14px;line-height:1.65;word-break:keep-all">` +
    `<div style="font-size:12px;font-weight:700;color:#6b21a8">앙상블 팀</div><div style="font-size:17px;font-weight:700;margin:0 0 4px">${E(t.name)}</div>` +
    `<div><span style="color:#6b7280">만든 학원</span> ${E(t.rep)}</div><div><span style="color:#6b7280">함께하는 학원</span> ${E(t.mates.join(', ') || '없음')}</div>` +
    (t.songs.length ? t.songs.map((x, i) => `<div style="padding-left:11px;text-indent:-11px">· <span style="color:#6b7280">곡${i + 1}</span> ${E([x.k, x.c].filter(Boolean).join(' · '))}${x.d ? ' <small style="color:#6b7280">' + x.d + '분</small>' : ''}${x.acc ? ' <small style="color:#6b7280">반주자</small>' : ''}${x.v ? ' <small style="color:#137a3a">영상 사용</small>' : ''}</div>`).join('') : '<div style="color:#b26a00">곡을 아직 넣지 않았어요</div>') +
    (t.time ? `<div><span style="color:#6b7280">연주 시간</span> ${E(t.time)}</div>` : '') + `</div>`).join('<div style="height:8px"></div>');
}
/* 12-11 사용자 「한눈에 지금 결과에 가족방 박스도」: 내 접수 사람이 든 가족방 — 접수 안 가족방(옛 방식) + 가족방신청(새 방식). 화면 · 인쇄 · 메일 같이 */
function famInfo_(L) {
  const R = [], ids = new Set(), old = new Set();
  L.forEach(sb => { sb.ppl.forEach(p => { if (p.status === '정상') ids.add(p.id); });
    const f = sb.form || {}, room = f.room || {}, join = f.join || {}, fam = f.fam || [], P = k => sb.ppl.find(q => q.id === sb.no + '_' + k);
    Object.keys(room).filter(k => room[k]).forEach(k => { const rep = P(k); if (!rep || rep.status !== '정상') return;
      const heads = [k].concat(Object.keys(join).filter(j => join[j] === k)), mem = heads.concat(fam.filter(x => heads.includes(x.link)).map(x => x.id)).map(P).filter(x => x && x.status === '정상');
      old.add(rep.id); R.push({ rep: rep.name, mem: mem.map(p => p.name), amt: mem.reduce((t, p) => t + (+p.room || 0), 0), empty: 0, pay: '', memo: '' }); }); });
  try { famRooms_().filter(r => r.st !== '취소' && !old.has(r.rep) && (ids.has(r.rep) || r.mem.some(m => ids.has(m.id))))
    .forEach(r => R.push({ rep: r.repName, mem: r.mem.map(m => m.name), amt: r.amt, empty: r.empty, pay: r.amt ? (r.pay === '확인' ? '입금 확인' : r.pay === '신고' ? '입금 신고 · 확인 중' : '입금 전') : '', memo: r.memo })); } catch (e) {}
  return R;
}
function famTxt_(R) { return R.map(r => `■ 가족방: ${r.rep} 가족방 · ${r.mem.length}명\n함께 묵는 사람: ${r.mem.join(', ')}\n추가 금액: ${r.amt ? W_(r.amt) + (r.empty ? ' (빈자리 ' + r.empty + '자리)' : '') : '없음'}` + (r.pay ? `\n입금: ${r.pay}` : '') + (r.memo ? `\n요청: ${r.memo}` : '')).join('\n\n'); }
function famBox_(R) {
  const E = mE_, g = '<span style="color:#6b7280">';
  return R.map(r => `<div data-fam="1" style="padding:12px 16px;border:1px solid #fed7aa;background:#fff7ed;border-radius:12px;font-size:14px;line-height:1.65;word-break:keep-all">` +
    `<div style="font-size:12px;font-weight:700;color:#9a3412">가족방</div><div style="font-size:17px;font-weight:700;margin:0 0 4px">${E(r.rep)} 가족방 <small style="font-size:13px;font-weight:500;color:#6b7280">${r.mem.length}명</small></div>` +
    `<div>${g}함께 묵는 사람</span> ${E(r.mem.join(', '))}</div>` +
    `<div>${g}추가 금액</span> ${r.amt ? '<b>' + E(W_(r.amt)) + '</b>' + (r.empty ? ' <small style="color:#6b7280">빈자리 ' + r.empty + '자리</small>' : '') : '없음'}</div>` +
    (r.pay ? `<div>${g}입금</span> <span style="color:${r.pay === '입금 확인' ? '#137a3a' : '#b26a00'}">${E(r.pay)}</span></div>` : '') +
    (r.memo ? `<div>${g}요청</span> ${E(r.memo)}</div>` : '') + `</div>`).join('<div style="height:8px"></div>');
}
/* 내 접수 한눈에 (12-04 사용자): 화면 「한눈에」 탭과 「내 접수 내역」 메일이 똑같은 내용 — 금액 · 사람마다 내역 · 비용 · 입금 상태 · 바뀐 기록 */
function mineView_(u, L, all) {
  const cam = camp_().base.name, E = mE_, url = campUrl_(), W = W_;
  let bill = 0, paid = 0, n = 0; const cx = [];
  const st = p => { const a = amt_(p), pd = +p.paidAmt || 0; return pd >= a && a > 0 ? '입금 확인' : pd > 0 ? '입금 ' + W(pd) + ' (남은 ' + W(a - pd) + ')' : p.pay === '신고' ? '입금 신고 · 확인 중' : '입금 필요'; };
  L.forEach(sb => { sb.ppl.filter(p => p.status !== '정상').forEach(p => cx.push({ p, s: p.status })); sb.ppl.filter(p => p.status === '정상').forEach(p => { bill += amt_(p); paid += +p.paidAmt || 0; n++; }); });
  const acads = [...new Set(L.map(sb => sb.acad))], to = (acads.length === 1 ? acads[0] + ' ' : '') + u.name + ' 선생님', at = stamp_().slice(0, 16), left = Math.max(0, bill - paid);
  const ENS_T = ensTxt_(ensInfo_(all || L, acads));
  const FAMI = famInfo_(L), FAM_T = famTxt_(FAMI);
  const head = sb => `${sb.acad} · ${String(sb.createdAt || sb.date || '').slice(0, 16)} 접수 · ${sb.ppl.filter(p => p.status === '정상').length}명`;
  const hist = sb => [String(sb.createdAt || sb.date || '').slice(5, 16) + ' 접수 완료'].concat((Array.isArray(sb.hist) ? sb.hist : []).map(h => String(h.at).slice(5, 16) + ' ' + h.by + ' 선생님 · ' + h.lines.join(' / ')));
  const body = `${to}께\n\n[요청하신 메일] 「내 접수 내역 메일로 받기」를 눌러 요청하신 메일이에요.\n\n${cam} 접수 내역이에요. (${at} 기준)\n\n■ 금액\n청구 합계: ${W(bill)}\n입금 확인: ${W(paid)}\n남은 금액: ${W(left)}\n` + (ENS_T ? '\n' + ENS_T + '\n' : '') + (FAM_T ? '\n' + FAM_T + '\n' : '') +
    L.map(sb => `\n■ ${head(sb)}\n` + sb.ppl.filter(p => p.status === '정상').map(p => pTxt_(sb, p, '', ['입금: ' + st(p)])).join('\n') + '\n바뀐 기록\n' + hist(sb).map(x => '- ' + x).join('\n')).join('\n') +
    (cx.length ? '\n\n■ 취소 · 취소 요청\n' + cx.map(x => '- ' + x.p.name + ' (' + x.s + ')').join('\n') : '') +
    `\n\n고치거나 입금 신고는 접수 화면 「내 접수」에서 해 주세요.\n${url}`;
  let HB = sb => `<div style="margin:10px 0 0;padding:8px 12px;background:#f7f8fa;border-radius:8px;font-size:13px;color:#555;line-height:1.7;word-break:keep-all"><b style="color:#333">바뀐 기록</b>${hist(sb).map(x => `<div style="padding-left:11px;text-indent:-11px">· ${E(x)}</div>`).join('')}</div>`;   /* 메일에만 (화면은 「변경 기록」 보기로 따로) */
  const box = (k, v, c) => `<tr><td style="padding:3px 0;color:#444">${k}</td><td style="padding:3px 0;text-align:right;font-weight:700;color:${c || '#1b1d21'}">${E(v)}</td></tr>`;
  const ENS = ensInfo_(all || L, acads), money = `<div style="padding:12px 16px;border:1px solid #cfe0fb;background:#f3f7ff;border-radius:12px"><div style="font-size:12px;font-weight:700;color:#1f5fd1">금액</div><table style="width:100%;border-collapse:collapse;font-size:15px">${box('청구 합계', W(bill))}${box('입금 확인', W(paid), '#137a3a')}${box('남은 금액', W(left), left > 0 ? '#d62d2d' : '#137a3a')}</table></div>`;
  const col = x => `<div style="display:inline-block;vertical-align:top;width:48%;min-width:280px;margin:0 1% 8px 0;box-sizing:border-box">${x}</div>`;   /* 두 칸 · 좁으면 아래로 */
  const mk = (card) => `<div style="margin-top:16px">` + (ENS.length || FAMI.length ? col(money) + (ENS.length ? col(ensBox_(ENS)) : '') + (FAMI.length ? col(famBox_(FAMI)) : '') : money) + `</div>` +
    L.map(sb => mH2_(E(head(sb))) + (card ? `<div style="display:grid;grid-template-columns:1fr;gap:8px">${sb.ppl.filter(p => p.status === '정상').map(p => pCard_(sb, p, '', ['입금: ' + st(p)])).join('')}</div>` : `<table style="width:100%;border-collapse:collapse;font-size:14px">${sb.ppl.filter(p => p.status === '정상').map(p => pRow_(sb, p, '', ['입금: ' + st(p)])).join('')}</table>`) + HB(sb)).join('') +
    (cx.length ? mH2_('취소 · 취소 요청') + `<div style="color:#6b7280;font-size:14px">${cx.map(x => `<s>${E(x.p.name)}</s> (${E(x.s)})`).join('<br>')}</div>` : '');
  const inner = mk(false); HB = () => ''; const screen = mk(true);
  /* 변경 기록 보기 (12-04 사용자: 화면 「한눈에」 안에서 「지금 결과」(기본) ↔ 「변경 기록」) — 최근 것이 위 */
  const histView = L.map(sb => mH2_(E(head(sb))) + `<div style="border-left:3px solid #E3F3F2;margin-left:6px;padding-left:14px">` +
    [{ at: String(sb.createdAt || sb.date || ''), by: sb.owner, lines: ['접수 완료'] }].concat(Array.isArray(sb.hist) ? sb.hist : []).slice().reverse().map(h =>
      `<div style="margin:0 0 14px"><div style="font-size:13px;color:#6b7280"><b style="color:#0B6F6C">${E(String(h.at).slice(0, 16))}</b> · ${E(h.by)} 선생님</div>` +
      `<div style="font-size:14px;line-height:1.7;word-break:keep-all">${h.lines.map(x => `<div style="padding-left:11px;text-indent:-11px">· ${E(x)}</div>`).join('')}</div></div>`).join('') + `</div>`).join('');
  const html = mWrap_(to, `${cam} 접수 내역`, `${at} 기준 · ${n}명`, inner + `<div style="margin:22px 0 0;font-size:13px;color:#6b7280">고치거나 입금 신고는 접수 화면 「내 접수」에서 해 주세요.<br><a href="${url}" style="color:#1f5fd1">${E(url)}</a></div>`, 'req');
  const wrapV = x => `<div style="font-family:inherit;color:#1b1d21;font-size:15px;line-height:1.6;max-width:720px">${x}</div>`;
  return { cam, n, body, html, view: wrapV(screen), hist: wrapV(histView) };
}
/** 선생님 화면 「내 접수 › 한눈에」: 메일과 같은 내용 (보기만) */
/* 12-05 사용자 「관리자로 학원 화면 열면 낸 접수가 없어요」: 내 접수 = 내가 낸 것 + 원장 · 관리자로 연 학원의 접수 */
function mineHas_(u, sb) { if (!sb || sb.fake) return false; const ac = u.acads || [];
  if (sb.owner === u.name) return !ac.length || ac.includes(sb.acad);
  return ((u.heads || []).includes(sb.acad) || (!!u.admin && ac.includes(sb.acad))) && sb.acad !== GUEST_ACAD && sb.acad !== STAFF_ACAD && sb.acad !== NOACAD; }
function mineView(token) {
  const u = who_(token), ALL = loadSubs_(), L = ALL.filter(sb => mineHas_(u, sb));
  if (!L.length) return { ok: true, html: '', hist: '' };
  const v = mineView_(u, L, ALL); return { ok: true, html: v.view, hist: v.hist };
}
/** 내 접수 내역 메일로 받기 (11-16 사용자): 내가 낸 접수 전체를 한 통으로. 하루 5번까지 */
function mineMail(token, email) {
  const u = who_(token); email = String(email || '').trim().toLowerCase().slice(0, 80);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('받을 이메일을 확인해 주세요.');
  const C = CacheService.getScriptCache(), ck = 'mm_' + (u.tid || u.name), k = +(C.get(ck) || 0);
  if (k >= 5) throw new Error('오늘은 5번까지 보낼 수 있어요. 내일 다시 눌러 주세요.');
  const ALL = loadSubs_(), L = ALL.filter(sb => mineHas_(u, sb));
  if (!L.length) throw new Error('아직 낸 접수가 없어요.');
  const v = mineView_(u, L, ALL), cam = v.cam, n = v.n, body = v.body, html = v.html;
  const r = sendMail_({ kind: '내 접수 내역', to: email, subject: '[' + cam + '] (요청) ' + u.name + ' 선생님 접수 내역 (' + n + '명)', body, html, name: '한국스즈키음악협회' });
  C.put(ck, String(k + 1), 21600); log_(u.name, '내 접수 메일', n + '명');
  return { ok: true, n, sent: !!r };
}
/* 12-15 학교 제출용 (참가) 공문: 신청자가 「내 접수」에서 신청(회원관리 시트 「공문요청」) → 관리자가 검토 · 발행 → 완성 화면(「공문받기」)을 신청자가 받기.
   관리자가 직접 만든 공문도 같은 상자에 「발행 완료」로 보임. 그 학생의 접수를 낸 선생님 · 같은 학원 원장 · 보호자(비회원)만 */
const GMR_HEAD = ['요청ID', '요청일', '캠프ID', '접수번호', '참가자ID', '참가자', '학원', '요청자', '학교', '학년반', '공문이름', '메모', '상태', '반려사유', '공문ID', '처리일', '처리자'];
function gmMine_(u) { const subs = {}; loadSubs_().forEach(sb => { if (canEdit_(u, sb)) subs[sb.no] = sb; }); return { subs, ok: (no, pid, nm) => { const sb = subs[no]; return !!sb && (sb.ppl || []).some(p => p.status !== '취소' && ((pid && p.id === pid) || p.name === nm)); } }; }
function gmMemberSs_() { const mid = memberSheetId_(); if (!mid) return null; try { return SpreadsheetApp.openById(mid); } catch (e) { return null; } }
function gmRows_(sh) { if (!sh || sh.getLastRow() < 2) return []; const v = sh.getDataRange().getDisplayValues(), h = v.shift().map(String); return v.map((r, i) => { const o = { _row: i + 2 }; h.forEach((k, j) => o[k] = r[j]); return o; }); }
function gmDocsOf_(u, M, ss) {
  M = M || gmMine_(u); ss = ss || gmMemberSs_(); if (!ss) return [];
  return gmRows_(ss.getSheetByName('공문받기')).map(r => ({ id: r['공문ID'], docNo: r['문서번호'], no: r['접수번호'], pid: r['참가자ID'], nm: r['이름'], title: r['제목'], at: r['저장일'], _f: r['파일'] })).filter(x => x.id && M.ok(x.no, x.pid, x.nm));
}
function gmReqsOf_(u, M, ss) {
  M = M || gmMine_(u); ss = ss || gmMemberSs_(); if (!ss) return [];
  return gmRows_(ss.getSheetByName('공문요청')).filter(r => r['요청ID'] && r['상태'] !== '취소' && M.ok(r['접수번호'], r['참가자ID'], r['참가자']))
    .map(r => ({ id: r['요청ID'], at: r['요청일'], no: r['접수번호'], pid: r['참가자ID'], nm: r['참가자'], school: r['학교'], cls: r['학년반'], name: r['공문이름'], memo: r['메모'], st: r['상태'] || '신청', why: r['반려사유'], gid: r['공문ID'], by: r['요청자'] })).reverse();
}
function myGmDocs(token) {
  const u = who_(token), M = gmMine_(u), ss = gmMemberSs_();
  const ppl = []; Object.values(M.subs).forEach(sb => (sb.ppl || []).forEach(p => { if (p.status !== '취소' && p.kind !== '가족') ppl.push({ no: sb.no, pid: p.id, nm: p.name, acad: sb.acad, kind: p.kind || '' }); }));
  return { ok: true, list: gmDocsOf_(u, M, ss).map(x => { const o = Object.assign({}, x); delete o._f; return o; }), reqs: gmReqsOf_(u, M, ss), ppl: ppl.sort((a, b) => String(a.nm).localeCompare(String(b.nm), 'ko')), on: !!ss };
}
function myGmDoc(token, id) { const u = who_(token), x = gmDocsOf_(u).find(d => d.id === String(id || '')); if (!x) return { ok: false, msg: '그 공문을 찾지 못했어요. 화면을 새로 고쳐 주세요.' }; log_(u.name, '공문 받기', x.docNo + ' · ' + x.nm); return { ok: true, title: x.title, html: x._f }; }
function myGmReq(token, x) {
  const u = who_(token); x = x || {}; const t = (v, n) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, n || 60);
  const no = t(x.no), pid = t(x.pid), school = t(x.school, 60), cls = t(x.cls, 30), name = t(x.name, 60), memo = t(x.memo, 200);
  if (!school) return { ok: false, msg: '학교 이름을 넣어 주세요.' }; if (!name) return { ok: false, msg: '공문에 나갈 학생 이름을 넣어 주세요.' };
  const M = gmMine_(u), sb = M.subs[no], p = sb && (sb.ppl || []).find(q => q.id === pid && q.status !== '취소');
  if (!p) return { ok: false, msg: '그 학생을 내 접수에서 찾지 못했어요. 화면을 새로 고쳐 주세요.' };
  const ss = gmMemberSs_(); if (!ss) return { ok: false, msg: '지금은 공문 신청을 받을 수 없어요. 협회에 문의해 주세요.' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    let sh = ss.getSheetByName('공문요청'); if (!sh) { sh = ss.insertSheet('공문요청'); sh.appendRow(GMR_HEAD); }
    const R = gmRows_(sh); if (R.some(r => r['참가자ID'] === pid && r['접수번호'] === no && (r['상태'] === '신청' || r['상태'] === '검토중'))) return { ok: false, msg: p.name + ' 학생은 이미 신청돼 있어요. 협회가 확인하는 중이에요.' };
    const n = R.reduce((m, r) => Math.max(m, +String(r['요청ID']).replace(/\D/g, '') || 0), 0) + 1, id = 'R' + String(n).padStart(4, '0');
    const o = { '요청ID': id, '요청일': stamp_(), '캠프ID': (() => { try { const c = camp_(); return (c.base && c.base.id) || c.id || ''; } catch (e) { return ''; } })(), '접수번호': no, '참가자ID': pid, '참가자': p.name, '학원': sb.acad, '요청자': u.name, '학교': school, '학년반': cls, '공문이름': name, '메모': memo, '상태': '신청' };
    const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(String); sh.appendRow(h.map(k => o[k] == null ? '' : String(o[k])));
    log_(u.name, '참가 공문 신청', id + ' · ' + p.name + ' · ' + school);
  } finally { lock.releaseLock(); }
  return myGmDocs(token);
}
function myGmReqCancel(token, id) {
  const u = who_(token), ss = gmMemberSs_(); if (!ss) return { ok: false, msg: '지금은 처리할 수 없어요.' };
  const sh = ss.getSheetByName('공문요청'), M = gmMine_(u), r = gmRows_(sh).find(q => q['요청ID'] === String(id || ''));
  if (!r || !M.ok(r['접수번호'], r['참가자ID'], r['참가자'])) return { ok: false, msg: '그 신청을 찾지 못했어요.' };
  if (r['상태'] !== '신청' && r['상태'] !== '반려') return { ok: false, msg: '협회가 이미 검토하고 있어서 취소할 수 없어요. 협회에 문의해 주세요.' };
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(String); sh.getRange(r._row, h.indexOf('상태') + 1).setValue('취소');
  log_(u.name, '참가 공문 신청 취소', r['요청ID'] + ' · ' + r['참가자']); return myGmDocs(token);
}
/** 12-16 사용자 「공문 수정 기능도 필요」: 아직 「신청 중」인 참가 공문 신청의 학교 · 학년반 · 공문 이름 · 메모 고치기 (검토 시작 뒤엔 협회에 문의) */
function myGmReqEdit(token, id, x) {
  const u = who_(token); x = x || {}; const t = (v, n) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, n || 60);
  const school = t(x.school, 60), cls = t(x.cls, 30), name = t(x.name, 60), memo = t(x.memo, 200);
  if (!school) return { ok: false, msg: '학교 이름을 넣어 주세요.' }; if (!name) return { ok: false, msg: '공문에 나갈 학생 이름을 넣어 주세요.' };
  const ss = gmMemberSs_(); if (!ss) return { ok: false, msg: '지금은 처리할 수 없어요.' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = ss.getSheetByName('공문요청'), M = gmMine_(u), r = gmRows_(sh).find(q => q['요청ID'] === String(id || ''));
    if (!r || r['상태'] === '취소' || !M.ok(r['접수번호'], r['참가자ID'], r['참가자'])) return { ok: false, msg: '그 신청을 찾지 못했어요. 화면을 새로 고쳐 주세요.' };
    if (r['상태'] !== '신청') return { ok: false, msg: '협회가 이미 검토하고 있어서 고칠 수 없어요. 협회에 문의해 주세요.' };
    const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(String), v = { '학교': school, '학년반': cls, '공문이름': name, '메모': memo };
    Object.keys(v).forEach(k => { const c = h.indexOf(k); if (c >= 0) sh.getRange(r._row, c + 1).setValue(v[k]); });
    log_(u.name, '참가 공문 신청 고침', r['요청ID'] + ' · ' + r['참가자'] + ' · ' + school);
  } finally { lock.releaseLock(); }
  return myGmDocs(token);
}
function myIssues(token) { const u = who_(token); return { ok: true, mine: myIssues_(u) }; }
/* ---- 해외 게시판 (11-15 사용자: 외국인 전용 · 이름과 이메일만 적어도 글 쓰기) — 「문의」 시트에 화면 「해외 게시판」으로 쌓임, 답하면 그 이메일로 영어 메일 ---- */
const intlMail = e => String(e || '').trim().toLowerCase();
function intlMine_(name, email) { const n = String(name || '').trim().toLowerCase(), m = intlMail(email); if (!n || !m) return [];
  return issues_().filter(x => intlMail(x.email) === m && x.name.trim().toLowerCase() === n).reverse().map(x => ({ no: x.no, at: x.at, text: x.text, state: x.state, reply: x.reply, done: x.done })); }
function intlAsk(d) {
  d = d || {}; if (String(d.hp || '')) return { ok: true, mine: [] };   // 로봇 칸
  const name = String(d.name || '').trim().replace(/\s+/g, ' ').slice(0, 40), email = intlMail(d.email), text = String(d.text || '').trim();
  if (name.length < 2) return { ok: false, msg: 'Please enter your name.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 80) return { ok: false, msg: 'Please check your email address.' };
  if (text.length < 2) return { ok: false, msg: 'Please write your question.' };
  if (text.length > 2000) return { ok: false, msg: 'Up to 2,000 characters, please.' };
  const Cc = CacheService.getScriptCache(), k1 = 'iqa1_' + email, k2 = 'iqad_' + email + '_' + today_();
  if (Cc.get(k1)) return { ok: false, msg: 'You just posted. Please wait a minute.' };
  const nday = +(Cc.get(k2) || 0); if (nday >= 10) return { ok: false, msg: 'Too many posts today. Please email us instead.' };
  const lock = lock_(); let no;
  try { const sh = issSheet_(); const n = rows_(ISS).reduce((m, r) => Math.max(m, +String(r['번호']).replace(/\D/g, '') || 0), 0) + 1; no = 'Q' + String(n).padStart(3, '0');
    const H = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), row = new Array(H.length).fill(''); const put = (k, v) => { const j = H.indexOf(k); if (j >= 0) row[j] = v; };
    put('번호', no); put('일시', stamp_()); put('이름', name); put('학원', '해외'); put('화면', '해외 게시판'); put('내용', text); put('상태', '미해결'); put('환경', String(d.env || '').slice(0, 120)); put('이메일', email);
    sh.appendRow(row); Cc.put(k1, '1', 60); Cc.put(k2, String(nday + 1), 21600); } finally { lock.releaseLock(); }
  log_(name, '해외 게시판', no);
  return { ok: true, no, mine: intlMine_(name, email) };
}
function intlMine(name, email) { return { ok: true, mine: intlMine_(name, email) }; }
/** 관리자: 상태·답변 */
function adminSetIssue(token, row, state, reply, cat, where) {   /* 12-16 where = 글쓴이가 고른 글 종류(「화면」 칸) 관리자가 바꾸기 */
  const a = adm_(token); need_(a, ['q', 'room']);   // 가족방 요청 글은 방 배정 담당도 답할 수 있음
  if (!ISS_STATES.includes(state)) throw new Error('상태를 골라 주세요.');
  const lock = lock_();
  try {
    const sh = issSheet_(), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const r = rows_(ISS).find(x => x._row === row); if (!r) throw new Error('글을 찾지 못했어요. 새로 불러와 주세요.');
    const set = (k, v) => sh.getRange(row, h.indexOf(k) + 1).setValues([[v]]);
    const oldW = String(r['화면'] || ''), oldCat = String(r['분류'] || '') || issCat_(r['내용'], r['화면'], r['환경']);
    const wCh = where != null && ISS_WHERE.includes(where) && where !== oldW && h.indexOf('화면') >= 0;
    if (wCh) set('화면', where);
    if (wCh && (!ISS_CATS.includes(cat) || cat === oldCat) && ISS_W2CAT[where] && h.indexOf('분류') >= 0) set('분류', ISS_W2CAT[where]);   /* 종류만 바꾸면 분류도 따라감 */
    else if (cat != null && ISS_CATS.includes(cat) && h.indexOf('분류') >= 0) set('분류', cat);
    const rp = String(reply || '').trim().slice(0, 2000), old = issRps_(r), lastA = old.filter(x => x.k === 'a').slice(-1)[0];
    const isNew = rp && !(lastA && lastA.text.trim() === rp);   /* 예전 화면이 지난 답을 그대로 보내도 겹쳐 쌓이지 않게 */
    set('상태', state); if (isNew) { issPush_(sh, row, r, { k: 'a', by: a.name, at: stamp_().slice(0, 16), text: rp }); set('답변', rp); } set('처리일', state === '미해결' ? '' : today_()); set('처리자', a.name);
    log_('관리자 ' + a.name, '문의 ' + state + (isNew ? ' · 답글' : '') + (wCh ? ' · 종류 ' + oldW + ' → ' + where : ''), String(r['번호']));
    /* 해외 게시판 글에 답하면 그 이메일로 알림 (새 답글일 때만) */
    const em = intlMail(r['이메일']);
    if (em && isNew) sendMail_({ kind: '해외 게시판 답', to: em, name: 'Suzuki Association of Korea', subject: '[Suzuki Winter Music Camp] Reply to your question ' + r['번호'],
      body: 'Dear ' + r['이름'] + ',\n\nYour question:\n' + String(r['내용'] || '') + '\n\nOur reply:\n' + rp + '\n\nYou can also see it at https:\/\/app.suzukimusickorea.org/camp/intl.html (Questions › My questions) with the same name and email.\n\nKorea Suzuki Music Association' });
  } finally { lock.releaseLock(); }
  return adminData(token);
}

/** 12-16 사용자: 관리자가 단 답글 고치기 (i = 답글들 순서, 관리자 답글만) */
function adminEditReply(token, row, i, text) {
  const a = adm_(token); need_(a, ['q', 'room']);
  text = String(text || '').trim(); if (!text) throw new Error('답글을 적어 주세요.'); if (text.length > 2000) throw new Error('2000자까지 적을 수 있어요.');
  const lock = lock_();
  try {
    const sh = issSheet_(), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), c = h.indexOf('답글들');
    const r = rows_(ISS).find(x => x._row === row); if (!r || c < 0) throw new Error('글을 찾지 못했어요. 새로 불러와 주세요.');
    const L = issRps_(r), p = L[+i]; if (!p || p.k !== 'a') throw new Error('고칠 답글을 찾지 못했어요. 새로 불러와 주세요.');
    if (p.text === text) return adminData(token);
    const was = p.text; p.text = text; p.ed = stamp_().slice(0, 16); p.eb = a.name;
    sh.getRange(row, c + 1).setValues([[JSON.stringify(L.map(x => { const o = Object.assign({}, x); if (!o.old) delete o.old; return o; }))]]);
    const lastA = L.map((x, j) => x.k === 'a' ? j : -1).filter(j => j >= 0).pop(); if (lastA === +i && h.indexOf('답변') >= 0) sh.getRange(row, h.indexOf('답변') + 1).setValues([[text]]);
    log_('관리자 ' + a.name, '문의 답글 고침', String(r['번호']) + ' · ' + was.slice(0, 60) + ' → ' + text.slice(0, 60));
  } finally { lock.releaseLock(); }
  return adminData(token);
}

function log_(who, what, detail) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SH.LOG);
  if (sh) sh.appendRow([stamp_(), who, what, detail]);
}

/* ---------------- 시험용 마포스즈키 명단 (setup에서 시트로 옮긴 뒤에는 시트가 원본) ---------------- */
const MAPO = { acad: "마포스즈키", teachers: [], students: [], paid: {} }; /* 명단은 접수 DB 시트(명단_교사·명단_학생)에 있음. 코드에는 개인정보를 넣지 않음 */

/* ================= 교사 일정 =================
 * 「교사일정」: 한 줄 = 일정 하나 (ID · 날짜(0부터) · 시작 · 끝 · 장소 · 이름 · 종류 · 설명 · 사람(JSON) · 사람(이름, 보기용))
 * 「일정설정」: 항목 · 값(JSON) — days · rooms · meals · rows · people · unav · req · target · rev
 * 「일정기록」: 일시 · 관리자 · 내용 */
const ACT_HEAD = ['ID', '날짜', '시작', '끝', '장소', '이름', '종류', '설명', '사람', '사람(이름)', '세부', '대상', '단계', '가져온 일정ID', '역할메모', '칸설정', '묶음'];   // 본공연이 어느 리허설에서 가져왔는지   // 이름 = 행사 종류(관리자 목록), 세부 = 반 이름 등
/** 행사 구분 = 공연 · 레슨 · 업무 (고정) → 종류(관리자 입력) → 공연은 단계(본공연·리허설·무대 세팅 …, 관리자 입력) → 사람마다 역할(구분별 목록, 관리자 입력)
 *  link = 학생이 연주하는 음악회 → 오후음악회 탭(연주 순서·리허설)에 이어짐 */
const ACT_CATS = ['공연', '레슨', '업무'];   // 11-22: Orch A~D 는 레슨 종류 (Orch 수업 구분 없앰)
const ACT_KINDS = [['Orch A', '레슨'], ['Orch B', '레슨'], ['Orch C', '레슨'], ['Orch D', '레슨'], ['Welcome Concert', '공연'], ['Ensemble Concert', '공연'], ['Evening Concert', '공연', 1], ['Afternoon Concert', '공연', 1], ['Twilight Concert', '공연', 1],
  ['그룹레슨', '레슨'], ['교사연수', '레슨'], ['마스터클래스', '레슨'], ['식당', '업무']].map(([n, c, l]) => ({ n, c, link: !!l }));
const ACT_STAGES = ['본공연', '리허설', '대기', '무대 세팅'];   // 대기 (11-05): 오케 · 그룹 리허설 전 대기 자리 — 책자 「리허설 대기 및 진행」
const ACT_ROLESETS = { '공연': ['지휘', '악장', 'Vln 1', 'Vln 2', 'Vla', 'Vc', 'D.B', '악보계', '반주자', '통역', '객석정리', '무대', '연주', '세팅', '진행', '사회'], '레슨': ['수업', '보조', '통역', '지휘', 'Orch 보조', '연수 보조교사'], '업무': ['문지기', '배식', '안내'] };
/** 대상 칩 { Vn:{b:[권], x:[지정학생…], m:메모}, Vc, Fl } → 시트에는 JSON (빈 악기는 뺌) */
function tgClean_(tg) { const o = {}; ['Vn', 'Vc', 'Fl'].forEach(k => { const v = (tg || {})[k]; if (!v) return; const b = (v.b || []).map(x => String(x).slice(0, 6)).filter(x => /^(Pre|\d{1,2})[AB]{0,2}[+-]?$/.test(x)).slice(0, 20), x = (v.x || []).map(y => String(y).slice(0, 10)).slice(0, 6), m = String(v.m || '').slice(0, 60), sg = (v.s || []).map(y => String(y).slice(0, 40)).slice(0, 12); if (b.length || x.length || m || sg.length) o[k] = { b, x, m, s: sg }; }); const ag = (tg || {}).ag; if (ag && typeof ag === 'object') { const lo = Math.max(0, Math.min(30, +ag.lo || 0)), hi = Math.max(0, Math.min(30, +ag.hi || 0)); if (lo || hi) o.ag = Object.assign({}, lo ? { lo } : {}, hi ? { hi } : {}); } return Object.keys(o).length ? JSON.stringify(o) : ''; }
const evName_ = e => e.title + (e.stage && e.stage !== '본공연' ? ' ' + e.stage : '') + (e.sub ? ' · ' + e.sub : '');
const ACT_KEYS = ['days', 'rooms', 'meals', 'rows', 'people', 'unav', 'att', 'attx', 'attp', 'attn', 'hreq', 'attm', 'attc', 'req', 'target', 'kinds', 'stages', 'roleSets', 'tgSongs', 'en', 'bookDesc', 'dayNotes', 'roleShort', 'orchParts', 'cellSty', 'orRos', 'rev'];
function actSheets_() {
  const ss = SpreadsheetApp.getActive();
  const mk = (n, h) => { let sh = ss.getSheetByName(n); if (!sh) { sh = ss.insertSheet(n); sh.appendRow(h); } return sh; };
  return { ev: mk(SH.ACT, ACT_HEAD), cfg: mk(SH.ACTCFG, ['항목', '값']), log: mk(SH.ACTLOG, ['일시', '관리자', '내용']) };
}
function actCfg_() {
  actSheets_(); const o = {};
  rows_(SH.ACTCFG).forEach(r => { const k = String(r['항목'] || ''); if (!k) return; try { o[k] = JSON.parse(String(r['값'] || 'null')); } catch (x) { o[k] = null; } });
  /* 12-03 사용자: 「1일째」 대신 「11일(월)」 — 이름을 따로 안 붙인 날은 캠프 시작일로 */
  if (Array.isArray(o.days)) { let m = null; try { m = String(camp_().base.start || '').match(/^(\d{4})-(\d{2})-(\d{2})/); } catch (e) {}
    if (m) o.days = o.days.map((x, i) => { if (!/^\s*(\d+\s*일째)?\s*$/.test(String(x || ''))) return x; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + i)); return d.getUTCDate() + '일(' + '일월화수목금토'[d.getUTCDay()] + ')'; }); }
  return o;
}
const hm_ = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'HH:mm') : (/^\d{1,2}:\d{2}/.test(String(v)) ? String(v).replace(/^(\d):/, '0$1:').slice(0, 5) : String(v || ''));
function actEvents_() {
  actSheets_();
  return rows_(SH.ACT).filter(r => String(r['ID'] || '')).map(r => {
    let ppl = []; try { ppl = JSON.parse(String(r['사람'] || '[]')); } catch (x) {}
    return { id: String(r['ID']), d: +r['날짜'] || 0, s: hm_(r['시작']), e: hm_(r['끝']), room: String(r['장소'] || ''), title: String(r['이름'] || ''), sub: String(r['세부'] || ''), stage: String(r['단계'] || ''), main: String(r['가져온 일정ID'] || r['본공연ID'] || ''), tg: (() => { try { return JSON.parse(String(r['대상'] || '{}')) || {}; } catch (x) { return {}; } })(), type: String(r['종류'] || '레슨'),
      desc: String(r['설명'] || '').split('\n').map(x => x.trim()).filter(Boolean), ppl: Array.isArray(ppl) ? ppl : [], pm: (() => { try { const o = JSON.parse(String(r['역할메모'] || '{}')); return o && typeof o === 'object' ? o : {}; } catch (x) { return {}; } })(), ...(() => { try { const o = JSON.parse(String(r['칸설정'] || '{}')) || {}; return { po: Array.isArray(o.o) ? o.o : [], memo: String(o.m || ''), pord: Array.isArray(o.p) ? o.p : [], psty: o.s && typeof o.s === 'object' ? o.s : {} }; } catch (x) { return { po: [], memo: '' }; } })(),
      ...(() => { const m = String(r['묶음'] || '').match(/^([^|]+)(\|1)?$/); return m ? Object.assign({ grp: m[1] }, m[2] ? { gpo: 1 } : {}) : {}; })() };   /* 12-29 묶음 일정 (「|1」 = 교사는 일정마다 따로) — 저장이 안 돼 새로 열면 풀리던 것 */
  });
}
/** 일정에 넣을 수 있는 사람 = 캠프에 접수한 교사(교사·연수생·소속없는 중급연수생) + 교수진(사용 중)
 *  접수 취소(환불 접수 · 입금 전 바로 취소)된 교사는 cx=true → 화면에서 이름 흐리게 「(취소)」, 횟수·통계에서 빠짐
 *  예전에 넣었는데 지금은 명단에 없는 사람은 out=true 로 남겨 둠 (일정 칸에 이미 들어 있으면 보이게) */
function actPeople_(saved) {
  const nm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
  const TT = ['교사', '연수생', '소속없는 중급연수생', '해외 교사'];   /* 11-28 해외 교사도 교사 일정에 */
  const M = {};
  loadSubs_().forEach(sb => sb.ppl.forEach(p => {
    const k = p.id.slice(sb.no.length + 1); const i = (sb.form && sb.form.info && sb.form.info[k]) || {};
    const type = p.type || i.type || ''; if (!TT.includes(type)) return;
    const id = 'C:' + k; const cx = p.status === '취소';
    if (M[id] && !M[id].cx) return;   // 다른 접수에서 살아 있으면 그쪽
    M[id] = { id, n: p.name, acad: sb.acad, inst: p.inst || i.inst || '', kind: type === '교사' || type === '해외 교사' ? '교사' : '연수생', tid: /^t_/.test(k) ? k.slice(2) : '', cx, as: type === '교사' && /^t_/.test(k) ? 1 : 0 };   /* 12-01 as = 협회 소속 (회원 교사 · 책자 「협회」 교수) */
  }));
  const L = Object.values(M);
  try { profs_().filter(p => p.on).forEach(p => {
    const same = L.find(x => nm(x.n) === nm(p.name));
    if (same) { same.kind = '교수'; same.cx = false; if (!same.inst) same.inst = p.inst; if (p.book === '협회') same.as = 1; return; }   // 교수로 등록된 분은 접수 취소와 상관없이 넣을 수 있음
    L.push({ id: 'P:' + p.name, n: p.name, acad: p.org || '교수진', inst: p.inst, kind: '교수', as: p.book === '협회' ? 1 : 0 });
  }); } catch (x) {}
  const have = new Set(L.map(p => p.id));
  (saved || []).forEach(p => { if (!have.has(p.id)) L.push(Object.assign({}, p, { out: true })); });
  return L;
}
/** 예전에 저장한 공연 역할 목록에 오케 파트를 한 번만 넣어 줌 (그다음 저장부터는 관리자가 지우면 그대로) */
function orchMerge_(rs, done) {
  if (done) return rs; const o = Object.assign({}, rs), L = (o['공연'] || []).slice(), at = Math.max(0, L.indexOf('지휘') + 1);
  ORCH_PARTS.filter(r => !L.includes(r)).reverse().forEach(r => L.splice(r === '지휘' ? 0 : at, 0, r)); o['공연'] = L; return o;
}
function schedData(token) {
  see_(adm_(token), ['act', 'tt', 'book', 'con', 'mcs', 'ens', 'room']);
  const c = actCfg_();
  const log = rows_(SH.ACTLOG).slice(-300).reverse().map(r => ({ at: String(r['일시'] instanceof Date ? Utilities.formatDate(r['일시'], TZ, 'M/d HH:mm') : r['일시']).replace(/^\d{4}-0?(\d+)-0?(\d+)/, '$1/$2'), t: (r['관리자'] ? r['관리자'] + ' · ' : '') + String(r['내용'] || '') }));
  let mcs = []; try { mcs = mcSlots_(c); } catch (e) {}
  return { mcs, days: c.days || [], rooms: c.rooms || {}, meals: Array.isArray(c.meals) ? c.meals : mealGen_(camp_().meals, (c.days || []).length), rows: c.rows || {}, people: actPeople_(c.people), unav: c.unav || {}, att: c.att || {}, attx: Array.isArray(c.attx) ? c.attx : [], attp: Array.isArray(c.attp) ? c.attp : [], attn: c.attn && typeof c.attn === 'object' ? c.attn : {}, hreq: c.hreq && typeof c.hreq === 'object' ? c.hreq : {}, attm: c.attm && typeof c.attm === 'object' ? c.attm : {}, attc: c.attc && typeof c.attc === 'object' ? c.attc : {}, req: c.req || {}, target: c.target || { min: 2, max: 6 }, kinds: Array.isArray(c.kinds) && c.kinds.length ? c.kinds : ACT_KINDS, stages: Array.isArray(c.stages) && c.stages.length ? c.stages : ACT_STAGES, roleSets: c.roleSets && typeof c.roleSets === 'object' ? orchMerge_(c.roleSets, c.orchParts) : ACT_ROLESETS, tgSongs: c.tgSongs && typeof c.tgSongs === 'object' ? c.tgSongs : null, en: c.en || ACT_EN, bookDesc: c.bookDesc || ACT_BOOKDESC, dayNotes: c.dayNotes || [], roleShort: c.roleShort || {}, cellSty: c.cellSty || {}, orRos: c.orRos || {}, pvHide: c.pvHide || {}, rev: +c.rev || 0, events: actEvents_(), log, lessons: (() => { try { return lessons_().map(x => ({ d: x.d, t: x.t, pr: x.pr, len: x.len })); } catch (e) { return []; } })() };
}
function schedSave(token, b) {
  const a = adm_(token); need_(a, 'act');
  if (!b || !Array.isArray(b.events) || !Array.isArray(b.days)) throw new Error('보낸 내용이 비어 있어요. 새로 불러와 주세요.');
  if (b.events.length > 3000) throw new Error('일정이 너무 많아요.');
  const lock = lock_();
  try {
    const sh = actSheets_(); const c = actCfg_();
    if ((+c.rev || 0) !== (+b.rev || 0)) { lock.releaseLock(); return Object.assign({ conflict: true, msg: '다른 관리자 화면에서 먼저 고쳤어요. 최신 내용으로 다시 불러왔어요. 방금 고친 것은 한 번 더 해 주세요.' }, schedData(token)); }
    const t = (s, n) => String(s == null ? '' : s).slice(0, n || 200);
    const okT = s => /^\d{2}:\d{2}$/.test(String(s));
    /* 12-19 사용자: 인쇄 「칸 항목 고르기」로 저장한 것이 스케줄관리 저장 때 옛것으로 풀리던 것 — 화면이 poEd(이 화면에서 인쇄 항목을 고친 일정 ID)를 보내면, 나머지 일정의 「칸설정」은 시트에 있는 그대로 둠 */
    const KEEP = Array.isArray(b.poEd) ? (() => { const ed = new Set(b.poEd.map(String)), o = {}; rows_(SH.ACT).forEach(r => { const id = String(r['ID'] || ''); if (id && !ed.has(id)) o[id] = String(r['칸설정'] == null ? '' : r['칸설정']); }); return o; })() : null;
    const P = {}; (b.people || []).forEach(p => P[p.id] = p);
    const rows = b.events.map(e => {
      if (!okT(e.s) || !okT(e.e)) throw new Error('시간 형식이 잘못된 일정이 있어요: ' + t(e.title, 30));
      const ppl = (e.ppl || []).map(p => ({ n: t(p.n, 40), r: t(p.r, 12) })).filter(p => p.n);
      return [t(e.id, 40), +e.d || 0, "'" + e.s, "'" + e.e, t(e.room, 60), t(e.title, 120), t(e.type, 20), (e.desc || []).map(x => t(x, 200)).join('\n'), JSON.stringify(ppl), ppl.map(p => ((P[p.n] || {}).n || p.n) + '(' + p.r + ')').join(', '), t(e.sub, 120), tgClean_(e.tg), t(e.stage, 20), t(e.main, 40), (() => { const o = {}; Object.keys(e.pm || {}).slice(0, 12).forEach(k => { const v = t(e.pm[k], 41).trim(); if (v) o[t(k, 12)] = v; }); return Object.keys(o).length ? JSON.stringify(o) : ''; })(), (() => { const o = (e.po || []).slice(0, 40).map(x => t(x, 30)), m = t(e.memo || '', 120).trim(), p = (e.pord || []).slice(0, 40).map(x => t(x, 30)), ps = pstyClean_(e.psty); return o.length || m || p.length || Object.keys(ps).length ? JSON.stringify(Object.assign({ o, m }, p.length ? { p } : {}, Object.keys(ps).length ? { s: ps } : {})) : ''; })(), e.grp ? t(e.grp, 45).replace(/\|/g, '') + (e.gpo ? '|1' : '') : ''];
    });
    if (KEEP) { const ci = ACT_HEAD.indexOf('칸설정'); rows.forEach(r => { if (Object.prototype.hasOwnProperty.call(KEEP, r[0])) r[ci] = KEEP[r[0]]; }); }
    const last = sh.ev.getLastRow();
    sh.ev.getRange(1, 1, 1, ACT_HEAD.length).setValues([ACT_HEAD]);   // 머리줄 (「세부」 칸이 없던 시트도 맞춤)
    if (last > 1) sh.ev.getRange(2, 1, last - 1, ACT_HEAD.length).clearContent();
    if (rows.length) sh.ev.getRange(2, 1, rows.length, ACT_HEAD.length).setValues(rows);
    const val = { orRos: (() => { const o = {}; Object.keys(b.orRos || {}).slice(0, 12).forEach(k => { const L = b.orRos[k]; if (Array.isArray(L)) o[t(k, 40)] = L.slice(0, 80).map(p => ({ n: t(p && p.n, 40), r: t(p && p.r, 12) })).filter(p => p.n); }); return o; })(), days: b.days.map(x => t(x, 30)), rooms: b.rooms || {}, meals: b.meals || [], rows: b.rows || {}, people: (b.people || []).map(p => ({ id: t(p.id, 40), n: t(p.n, 60), acad: t(p.acad, 120), inst: t(p.inst, 20), kind: t(p.kind, 10), tid: p.tid ? t(p.tid, 20) : undefined })), unav: b.unav || {}, att: (() => { const o = {}; Object.keys(b.att || {}).slice(0, 600).forEach(id => { const x = b.att[id], y = {}; if (x && typeof x === 'object') Object.keys(x).slice(0, 20).forEach(k => { if (k === 'pre' || /^\d{1,2}$/.test(k)) { const v = String(x[k] || '').replace(/[^apbldsBLD]/g, '').slice(0, 8); if (v) y[k] = v; } }); if (Object.keys(y).length) o[t(id, 40)] = y; }); return o; })(), attx: (Array.isArray(b.attx) ? b.attx : []).slice(0, 200).map(x => ({ id: t(x && x.id, 30), n: t(x && x.n, 30).trim(), k: t(x && x.k, 10), m: t(x && x.m, 60) })).filter(x => x.id && x.n), attp: [...new Set((Array.isArray(b.attp) ? b.attp : []).map(x => t(x, 40)).filter(Boolean))].slice(0, 300), attn: (() => { const o = {}; Object.keys(b.attn || {}).slice(0, 200).forEach(k => { if (!/^(pre|\d{1,2})[blds]$/.test(k)) return; const x = b.attn[k], y = {}; if (x && typeof x === 'object') ['선발대', '외부 방문', '기타'].forEach(z => { const v = Math.max(0, Math.min(999, Math.round(+x[z] || 0))); if (v) y[z] = v; }); if (Object.keys(y).length) o[k] = y; }); return o; })(), hreq: (() => { const o = {}; Object.keys(b.hreq || {}).slice(0, 200).forEach(k => { if (!/^(pre|\d{1,2})[blds]$/.test(k)) return; const v = Math.max(0, Math.min(999, Math.round(+b.hreq[k] || 0))); if (v) o[k] = v; }); return o; })(), attm: (() => { const o = {}; Object.keys(b.attm || {}).slice(0, 600).forEach(id => { const v = t(b.attm[id], 100).trim(); if (v) o[t(id, 40)] = v; }); return o; })(), attc: (() => { const o = {}; Object.keys(b.attc || {}).slice(0, 80).forEach(k => { if (!/^(pre|\d{1,2})[bld]$/.test(k)) return; const L = Array.isArray(b.attc[k]) ? [...new Set(b.attc[k].map(x => t(x, 40)).filter(Boolean))].slice(0, 300) : []; if (L.length) o[k] = L; }); return o; })(), req: b.req || {}, target: b.target || { min: 2, max: 6 }, en: (() => { const o = {}; Object.keys(b.en || {}).slice(0, 300).forEach(k => { o[t(k, 40)] = t(b.en[k], 80); }); return o; })(), bookDesc: (() => { const o = {}; ['Vn', 'Vc', 'Fl'].forEach(k => { o[k] = {}; Object.keys((b.bookDesc || {})[k] || {}).slice(0, 40).forEach(x => { const v = b.bookDesc[k][x]; if (Array.isArray(v)) o[k][t(x, 6)] = [t(v[0], 60), t(v[1], 80)]; }); }); return o; })(), dayNotes: (b.dayNotes || []).map(x => t(x, 300)).slice(0, 20), cellSty: (() => { const o = {}; ['title', 'tg', 'sub', 'd', 'r', 'a', 'en'].forEach(k => { const v = (b.cellSty || {})[k]; if (v && typeof v === 'object') o[k] = { b: v.b ? 1 : 0, z: Math.max(60, Math.min(160, Math.round(+v.z || 100))) }; }); return o; })(), roleShort: (() => { const o = {}; Object.keys(b.roleShort || {}).slice(0, 100).forEach(k => { const v = t(b.roleShort[k], 6).trim(); if (v) o[t(k, 12)] = v; }); return o; })(), meals: (b.meals || []).map(m => Object.assign({ d: +m.d || 0, s: t(m.s, 5), e: t(m.e, 5), t: t(m.t, 200) }, m.k ? { k: t(m.k, 10) } : {})).filter(m => /^\d{2}:\d{2}$/.test(m.s)).slice(0, 80), tgSongs: (() => { const o = {}; ['Vn', 'Vc', 'Fl'].forEach(k => { const L = (b.tgSongs || {})[k]; o[k] = (Array.isArray(L) ? L : []).map(x => t(x, 40).trim()).filter(Boolean).slice(0, 40); }); return o; })(), stages: (Array.isArray(b.stages) && b.stages.length ? b.stages : ACT_STAGES).map(x => t(x, 20).trim()).filter(Boolean).slice(0, 20), roleSets: (() => { const o = {}; ACT_CATS.forEach(c => { const L = ((b.roleSets || {})[c] || ACT_ROLESETS[c]); o[c] = (Array.isArray(L) ? L : []).map(x => t(x, 12).trim()).filter(Boolean).slice(0, 40); }); return o; })(), kinds: (Array.isArray(b.kinds) ? b.kinds : ACT_KINDS).map(k => Object.assign({ n: t(k.n, 40).trim(), c: ACT_CATS.includes(k.c) ? k.c : '레슨', link: !!k.link, off: !!k.off }, k.ko ? { ko: t(k.ko, 12).replace(/[|,]/g, ' ').trim() } : {})).filter(k => k.n).slice(0, 80), orchParts: 1, rev: (+c.rev || 0) + 1 };
    const cur = rows_(SH.ACTCFG);
    ACT_KEYS.forEach(k => {
      const s = JSON.stringify(val[k]); if (s.length > 45000) throw new Error(k + ' 내용이 너무 길어요.');
      const r = cur.find(x => String(x['항목']) === k);
      if (r) sh.cfg.getRange(r._row, 2).setValues([[s]]); else sh.cfg.appendRow([k, s]);
    });
    try { consSync_(val.kinds); } catch (e) {}
    /* 12-06 사용자: 홀 설정에서 장소 이름을 바꾸면 연주 순서(리허설 · 본 공연 장소) · 마스터클래스 순서 장소도 같이 */
    try { const R = b.ren && typeof b.ren === 'object' ? b.ren : {}, ks = Object.keys(R).filter(k => k && R[k] && k !== R[k]); if (ks.length) { const c2 = actCfg_(), cur2 = rows_(SH.ACTCFG), put2 = (k, v) => { const r = cur2.find(x => String(x['항목']) === k); if (r) sh.cfg.getRange(r._row, 2).setValues([[JSON.stringify(v)]]); };
      if (Array.isArray(c2.concerts)) { let n = 0; c2.concerts.forEach(x => ['room', 'hall'].forEach(f => { if (R[x[f]]) { x[f] = t(R[x[f]], 40); n++; } })); if (n) put2('concerts', c2.concerts); }
      if (c2.mcOrder && Array.isArray(c2.mcOrder.s)) { let n = 0; c2.mcOrder.s.forEach(x => { if (x && R[x.room]) { x.room = t(R[x.room], 40); n++; } }); if (n) put2('mcOrder', c2.mcOrder); } } } catch (e) {}
    (b.log || []).slice(0, 50).forEach(x => sh.log.appendRow([stamp_(), a.name, t(x, 300)]));
    return { ok: true, rev: val.rev };
  } finally { try { lock.releaseLock(); } catch (x) {} }
}

/* ================= 개인레슨 시간표 =================
 * 「개인레슨」: 한 줄 = 30분 칸 하나 (날짜(0부터) · 시간 · 교수 · 참가자ID · 학생 · 학원 · 접수번호 · 악기 · 배정 일시 · 관리자)
 * 날짜는 「일정설정」 days(교사 일정과 같은 날짜), 교수는 「교수진」에서 레슨 교수 */
const LES_HEAD = ['날짜', '시간', '교수', '참가자ID', '학생', '학원', '접수번호', '악기', '배정 일시', '관리자', '길이'];   /* 12-29 사용자: 길이 = 30 · 45분 (빈칸 = 30) */
function lesSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(SH.LES); if (!sh) { sh = ss.insertSheet(SH.LES); sh.appendRow(LES_HEAD); } return sh; }
const lesMin_ = t => { const q = String(t).split(':'); return +q[0] * 60 + +q[1]; };
const lesEnd_ = (t, n) => { const m = lesMin_(t) + n; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); };
function lessons_() { lesSheet_(); return rows_(SH.LES).filter(r => String(r['교수'] || '') && String(r['참가자ID'] || '')).map(r => ({ d: +r['날짜'] || 0, t: String(hm_(r['시간'])).replace(/^'+/, ''), pr: String(r['교수']), pid: String(r['참가자ID']), len: +r['길이'] === 45 ? 45 : 30, _row: r._row })).map(x => Object.assign(x, { e: x.len === 45 ? lesEnd_(x.t, 45) : '' })); }   /* e = 45분 레슨만 끝나는 시각 */
const lesOut_ = () => lessons_().map(x => ({ d: x.d, t: x.t, pr: x.pr, pid: x.pid, len: x.len }));
/** 12-06 사용자: 교사 일정 「못 오는 날」(unav, 사람 id → 날짜 번호) 을 이름(띄어쓰기 빼고 소문자) 기준으로 — 개인레슨 · 마스터클래스가 씀 */
function offByName_(c) { const o = {}; try { c = c || actCfg_(); const U = c.unav || {}, nm = {}; actPeople_(c.people).forEach(p => nm[p.id] = p.n);
  Object.keys(U).forEach(id => { const L = (Array.isArray(U[id]) ? U[id] : []).map(v => /^\d+$/.test(String(v)) ? Number(v) : String(v)).filter(v => v !== '');   /* 12-07: 오전 · 오후 'd:a' · 'd:p' 도 */ if (!L.length) return; const n = String(nm[id] || String(id).replace(/^[CP]:/, '')).replace(/\s+/g, '').toLowerCase(); o[n] = [...new Set((o[n] || []).concat(L))]; }); } catch (x) {} return o; }
/** 12-07 못 오는 날 오전 · 오후: 하루(d) 또는 'd:a'(12시 전 시작) · 'd:p'(12시 넘어 끝남). t = 'HH:MM' 30분 레슨 */
function offHit_(L, d, t, len) { L = L || []; const has = k => L.includes(k); if (has(d)) return true; const a = has(d + ':a'), p = has(d + ':p'); if (a && p) return true; if (!t) return false;
  const q = String(t).split(':'), s = +q[0] * 60 + +q[1]; return (a && s < 720) || (p && s + (len || 30) > 720); }
function lessonData(token) {
  see_(adm_(token), ['tt', 'mcs', 'act', 'book']);
  let days = []; try { days = actCfg_().days || []; } catch (x) {}
  let acts = []; try { acts = actEvents_().map(e => ({ d: e.d, s: e.s, e: e.e, room: e.room, title: e.title + (e.stage && e.stage !== '본공연' ? ' ' + e.stage : ''), ppl: e.ppl }));   /* 개인레슨 칸에는 활동(이름 · 단계)과 장소만 — 곡명(세부)은 뺌 */ } catch (x) {}
  let people = []; try { people = actPeople_(actCfg_().people).map(p => ({ id: p.id, n: p.n })); } catch (x) {}
  let open = false; try { open = setting_('시간표 공개') === '예'; } catch (x) {}
  let nr = null; try { nr = nrgState_(); } catch (x) {}
  return { nr, days, rows: lesOut_(), trows: lesRowsCfg_(), tpr: lesTPro_(), acts, people, open, off: offByName_() };
}
/** 칸 하나 배정/비우기: op = {d, t, pr, pid(빈 값이면 비우기), len(30 · 45)} */
function lessonSet(token, op) {
  const a = adm_(token); need_(a, 'tt');
  if (!op || !/^\d{2}:\d{2}$/.test(String(op.t)) || !op.pr) throw new Error('칸 정보가 잘못됐어요. 새로 불러와 주세요.');
  const lock = lock_();
  try {
    const sh = lesSheet_(); const L = lessons_();
    const d = +op.d || 0, t = String(op.t), pr = String(op.pr);
    const cur = L.find(x => x.d === d && x.t === t && x.pr === pr);
    if (op.pid) {
      const len = +(op.len || (cur && cur.pid === op.pid && cur.len) || 30); if (len !== 30 && len !== 45) throw new Error('레슨 길이는 30분 · 45분만 돼요.');
      if (len === 45 && !LES_TPR.test(pr) && !(cur && cur.len === 45)) throw new Error('45분 레슨은 부샤츠 · 하르톡 교수님만 넣을 수 있어요.');
      const hit = x => x !== cur && x.d === d && lesMin_(x.t) < lesMin_(t) + len && lesMin_(t) < lesMin_(x.t) + x.len;   /* 12-29: 길이까지 보고 겹침 확인 */
      const other = L.find(x => hit(x) && x.pid === op.pid && x.pr !== pr);
      if (other) throw new Error('이 학생은 같은 시간에 ' + other.pr + ' 교수 레슨이 있어요.');
      const near = L.find(x => hit(x) && x.pr === pr);
      if (near) throw new Error(pr + ' 교수님은 ' + near.t + ' 레슨과 시간이 겹쳐요. 새로 불러와 주세요.');
      if (offHit_(offByName_()[pr.replace(/\s+/g, '').toLowerCase()], d, t, len)) throw new Error(pr + ' 교수님은 이때 「못 오는 날(오전 · 오후)」이라 레슨을 넣을 수 없어요 (교사 일정 › 교사별 횟수).');
      { const c = actCfg_(), ppl = actPeople_(c.people), nm = {}; ppl.forEach(p => nm[p.id] = p.n); const mm = v => { const q = String(v).split(':'); return +q[0] * 60 + +q[1]; };
        const ev = actEvents_().find(e => e.d === d && e.ppl.some(p => (nm[p.n] || String(p.n).replace(/^[CP]:/, '')) === pr) && mm(e.s) < mm(t) + len && mm(t) < mm(e.e));
        if (ev) throw new Error(pr + ' 교수님은 이 시간에 교사 일정 「' + ev.title + (ev.stage && ev.stage !== '본공연' ? ' ' + ev.stage : '') + '」 ' + ev.s + '~' + ev.e + ' ' + ev.room + '이(가) 있어서 레슨을 넣을 수 없어요.'); }
      let info = { name: '', acad: '', no: '', inst: '' };
      const sb = loadSubs_().find(x => String(op.pid).indexOf(x.no + '_') === 0);
      const p = sb && sb.ppl.find(q => q.id === op.pid);
      if (!p || p.status === '취소') throw new Error('참가자를 찾지 못했거나 취소된 사람이에요. 새로 불러와 주세요.');
      info = { name: p.name, acad: sb.acad, no: sb.no, inst: p.inst || '' };
      { const k = p.id.slice(sb.no.length + 1), i = ((sb.form || {}).info || {})[k] || {}, req = (NRG_LES_T.includes(p.type || i.type || '') && !i.noBase ? lesFree_(p.inst || i.inst, i.prog) : 0) + (+i.lessons || 0);   /* 12-28 사용자: 기본 1회도 셈 — 추가레슨만 세어 1회 학생 배정이 막히던 것 (화면 · 접수 처리 현황과 같은 셈) */
        const have = L.filter(x => x.pid === op.pid && !(x.d === d && x.t === t && x.pr === pr)).length;
        if (!req) throw new Error(p.name + ' 학생은 개인레슨을 신청하지 않았어요.');
        if (have >= req) throw new Error(p.name + ' 학생은 신청한 ' + req + '회를 이미 다 배정했어요.'); }
      const row = [d, "'" + t, pr, op.pid, info.name, info.acad, info.no, info.inst, stamp_(), a.name, len];
      if (sh.getLastColumn() < LES_HEAD.length) sh.getRange(1, 1, 1, LES_HEAD.length).setValues([LES_HEAD]);
      if (cur) sh.getRange(cur._row, 1, 1, LES_HEAD.length).setValues([row]); else sh.appendRow(row);
      log_('관리자 ' + a.name, '개인레슨 배정', d + '일 ' + t + ' ' + pr + ' · ' + info.name + ' · ' + len + '분');
    } else if (cur) {
      sh.deleteRow(cur._row);
      log_('관리자 ' + a.name, '개인레슨 비움', d + '일 ' + t + ' ' + pr);
    }
  } finally { lock.releaseLock(); }
  return { ok: true, rows: lesOut_() };
}
/* 12-29 사용자: 개인레슨 시간 줄 (전체 스케쥴처럼 넣기 · 빼기 · 다른 날짜에 복사) — 「일정설정」 lesRows = {날짜 번호: ['09:00', …]}, 없는 날은 9시~17시 반 30분마다 */
/* 12-30 사용자: 45분 레슨은 부샤츠 · 하르톡 교수만 */
const LES_TPR = /buschatz|hartog|부샤츠|하르톡/i;
function lesTPro_() { try { return profs_().map(p => p.name).filter(n => LES_TPR.test(n)); } catch (e) { return []; } }
function lesRowsCfg_() { try { const o = actCfg_().lesRows; return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
function lessonRows(token, op) {
  const a = adm_(token); need_(a, 'tt'); op = op || {};
  const lock = lock_();
  try {
    const c = actCfg_(), n = (c.days || []).length, R = lesRowsCfg_(), base = []; for (let m = 540; m < 1080; m += 30) base.push(lesEnd_('00:00', m));
    const of = d => Array.isArray(R[d]) && R[d].length ? R[d].slice() : base.slice(), d = +op.d || 0, t = String(op.t || '');
    if (d < 0 || d >= n) throw new Error('날짜가 잘못됐어요. 새로 불러와 주세요.');
    if (op.k !== 'copy' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error('시간이 잘못됐어요.');
    const put = (i, L) => { R[i] = [...new Set(L)].sort(); }; let what = '';
    if (op.k === 'add') { for (let i = 0; i < n; i++) if (op.all || i === d) put(i, of(i).concat(t)); what = '시간 줄 넣음: ' + (op.all ? '모든 날짜' : c.days[d]) + ' ' + t; }
    else if (op.k === 'del') { if (lessons_().some(x => x.d === d && x.t === t)) throw new Error(t + '에 시작하는 레슨이 있어서 줄을 뺄 수 없어요.'); const L = of(d).filter(x => x !== t); if (!L.length) throw new Error('마지막 줄은 뺄 수 없어요.'); put(d, L); what = '시간 줄 뺌: ' + c.days[d] + ' ' + t; }
    else if (op.k === 'copy') { const L = of(d); for (let i = 0; i < n; i++) if (i !== d) put(i, of(i).concat(L)); what = '시간 줄 복사: ' + c.days[d] + ' → 다른 날짜'; }
    else throw new Error('요청이 잘못됐어요.');
    const sh = SpreadsheetApp.getActive().getSheetByName(SH.ACTCFG), r = rows_(SH.ACTCFG).find(x => String(x['항목']) === 'lesRows'), v = JSON.stringify(R);
    if (r) sh.getRange(r._row, 2).setValues([[v]]); else sh.appendRow(['lesRows', v]);
    log_('관리자 ' + a.name, '개인레슨 시간 줄', what);
    return { ok: true, trows: R };
  } finally { lock.releaseLock(); }
}

/* ================= 선생님 「내 시간표」 =================
 * 설정 「시간표 공개」 = 예 일 때만: 내 일정(교사 일정) + (교수면) 내 개인레슨 + 우리 학생 레슨 */
/* 그룹레슨 (11-03): 교사 일정의 「그룹레슨」 반 대상 권수(예: Vn 4B · 7+)와 학생 진도를 맞춰 자동으로 찾음. groupsOf(악기, 진도) → [{d, s, e, room, sub}] */
function grpMatch_() {
const GL = actEvents_().filter(e => e.title === '그룹레슨');
const INS = { '바이올린': 'Vn', '첼로': 'Vc', '플루트': 'Fl' };
const ordOf = (bk, pt) => (bk === 'Pre' ? 0 : +bk * 2 - 1) + (pt === 'B' ? 1 : 0);
const stuBk = prog => { const g = String(prog || ''); if (/^pre/i.test(g)) return { bk: 'Pre', pt: '' }; const m = g.match(/(\d+)\s*권\s*([AB])?/); return m ? { bk: String(Math.min(10, +m[1])), pt: m[2] || '' } : null; };
const hit = (tok, sbk) => { const m = String(tok).match(/^(Pre|\d+)([AB]*)([+-]?)$/); if (!m) return false;
  if (m[3] === '-') return ordOf(sbk.bk, sbk.pt || 'A') <= ordOf(m[1], m[2] === 'A' ? 'A' : 'B');
  if (m[3]) return ordOf(sbk.bk, sbk.pt || 'A') >= ordOf(m[1], m[2] === 'B' ? 'B' : 'A') || (m[1] === sbk.bk && !m[2]);
  return m[1] === sbk.bk && (!m[2] || !sbk.pt || m[2].includes(sbk.pt)); };
const groupsOf = (inst, prog) => { const k = INS[inst], sbk = stuBk(prog); if (!k || !sbk) return [];
  return GL.filter(e => ((e.tg || {})[k] && ((e.tg[k].b) || []).some(t => hit(t, sbk)))).map(e => ({ id: e.id, d: e.d, s: e.s, e: e.e, room: e.room, sub: e.sub || '' })); };
  return groupsOf;
}
/* ---------------- 캠프 일정 찾기 (11-03): 로그인 없이 학생 이름으로 그 아이 일정 (길 잃은 아이를 누구나 찾아 줄 수 있게) ----------------
 * 열리는 때: 설정 「시간표 공개」 = 예 이고, 캠프 시작 하루 전 ~ 끝나는 날. 설정 「일정 찾기」 = 예 이면 「시간표 공개」 · 기간과 상관없이 늘 열림 (12-28 사용자), 아니오면 닫힘.
 * 보이는 것: 이름 · 학원 · 악기 · 담당 교사 · 그룹레슨 · 개인레슨 · 음악회 종류. 연락처 · 금액 · 출생연도는 안 보임. */
function findGate_() {
  const C = camp_(), name = String(C.base.name || CAMP_NAME), force = setting_('일정 찾기');
  const today = today_(), st = String(C.base.start || ''), en = String(C.base.end || '');
  const d0 = /^\d{4}-\d{2}-\d{2}$/.test(st) ? Utilities.formatDate(new Date(new Date(st + 'T00:00:00+09:00').getTime() - 86400000), TZ, 'yyyy-MM-dd') : '';
  const inPeriod = force === '예' || (force !== '아니오' && d0 && today >= d0 && (!en || today <= en));
  if (!inPeriod) return { ok: true, open: false, name, msg: '일정 찾기는 캠프 기간에만 열려요' + (st ? ' (' + st + ' ~ ' + en + ')' : '') + '.' };
  if (force !== '예' && setting_('시간표 공개') !== '예') return { ok: true, open: false, name, msg: '아직 시간표가 정해지지 않았어요. 조금 뒤에 다시 찾아 주세요.' };
  return { ok: true, open: true, name, start: st };   /* 12-23 「오늘」 셈 (날짜가 「11일(월)」 모양이라 달을 모름) */
}
/** 캠프 페이지 회원 로그인 (11-03): 회원관리 이메일 · 비밀번호 → 이름 · 번호 뒤 4자리로 같은 열쇠 */
function findLoginPw(email, pw, agree) {
  const G0 = findGate_(); if (!G0.open) return G0;
  if (agree !== true) return { ok: false, msg: '확인 체크를 해 주세요.' };
  let t; try { t = acctCheck_(email, pw); } catch (e) { return { ok: false, msg: e.message }; }
  const tok = Utilities.getUuid(); CacheService.getScriptCache().put('fk_' + tok, t.name + '|' + (t.p4 || '0000') + '|T', 21600);
  log_(t.name + ' (회원)', '캠프 페이지 들어감', '');
  return Object.assign(G0, { tok, who: t.name, teacher: true });
}
/* 일정 찾기 들어가기 (11-03): 이름 · 휴대전화 · 확인 체크 → 「기록」에 남기고 6시간 쓰는 열쇠를 줌 */
function findAccess(name, phone, agree) {
  const G0 = findGate_(); if (!G0.open) return G0;
  const nm = String(name || '').trim().slice(0, 20), ph = String(phone || '').replace(/\D/g, '');
  if (!nm || ph.length < 10) return { ok: false, msg: '이름과 휴대전화를 넣어 주세요.' };
  if (agree !== true) return { ok: false, msg: '확인 체크를 해 주세요.' };
  const C = CacheService.getScriptCache(), lk = 'fa_' + ph; const n = +(C.get(lk) || 0); if (n > 30) return { ok: false, msg: '잠시 뒤 다시 해 주세요.' }; C.put(lk, String(n + 1), 3600);
  const tok = Utilities.getUuid(); C.put('fk_' + tok, nm + '|' + ph.slice(-4), 21600);
  log_(nm + ' (' + ph.slice(-4) + ')', '일정 찾기 들어감', '');
  return Object.assign(G0, { tok });
}
/* 11-29 사용자: 일정 찾기는 로그인 없이 (학생 · 학부모가 휴대폰으로 바로) — 방문자 열쇠. 문의 · 분실물 올리기만 이름 · 휴대전화 */
function findOpen() {
  const G0 = findGate_(); if (!G0.open) return G0;
  const tok = Utilities.getUuid(); CacheService.getScriptCache().put('fk_' + tok, '방문자|0000|A', 21600);
  return Object.assign(G0, { tok, anon: true });
}
function findTok_(tok) { const v = tok && CacheService.getScriptCache().get('fk_' + tok); if (!v) throw new Error('NEEDIN'); return v; }
/* 학원 방 (일정 찾기용): 공개된 방만, 비밀번호 · 다른 사람 이름은 빼고 */
function acadRooms_(acad) {
  try { const cfg = roomCfg_(), live = roomPubNow_(cfg); let days = []; try { days = actCfg_().days || []; } catch (x) {}
    return rooms_().filter(r => (live || r.pub) && r.occ.some(o => (o.k === 'acad' || o.k === 'fam') && (o.a || o.v) === acad)).map(r => ({ no: r.no, bld: r.bld, fl: r.fl, type: r.type,
      days: (r.days.length ? r.days : days.map((_, i) => i)).map(d => days[d] || (d + 1) + '일') })); } catch (x) { return []; }
}
/* 학생 명단 (일정 찾기용): 이름 · 학원 · 악기 · 담당 · 진도 · 음악회 */
function findStudents_() { const all = [];
  loadSubs_().forEach(sb => sb.ppl.forEach(p => { if (p.status === '취소') return; const k = p.id.slice(sb.no.length + 1), i = (sb.form && sb.form.info && sb.form.info[k]) || {};
    const type = p.type || i.type || ''; if (!['학생', '회원의 악기하는 자녀', '비회원 학생', '해외 학생', MCD_T].includes(type)) return;
    all.push({ id: p.id, name: p.name, acad: sb.acad, owner: String(sb.owner || ''), by: String(i.by || ''), mc: Array.isArray(i.mc) ? i.mc : [], inst: p.inst || i.inst || '', teacher: i.teacher || '', prog: i.prog || '', concert: i.concert && i.concert !== '없음' ? i.concert : '' }); }));
  return all; }
/* 12-28 사용자: 개인레슨 칸의 이름 찾기 — 학생 + 개인레슨을 신청한 선생님 · 연수생 */
function lesPpl_(all) { const o = {}; (all || findStudents_()).forEach(x => o[x.id] = x);
  loadSubs_().forEach(sb => sb.ppl.forEach(p => { if (p.status === '취소' || o[p.id]) return; const i = ((sb.form || {}).info || {})[p.id.slice(sb.no.length + 1)] || {}; if (+i.lessons > 0) o[p.id] = { id: p.id, name: p.name, acad: sb.acad, inst: p.inst || i.inst || '', prog: i.prog || '' }; }));
  return o; }
/* 12-28 사용자: 선생님 · 연수생이 받는 개인레슨 → 본인 스케쥴에 (ids = 교사 일정의 사람 번호 'C:…' · 참가자ID = 접수번호_…) */
function lesMine_(L, ids) { return L.filter(l => ids.includes('C:' + String(l.pid).replace(/^[^_]+_/, ''))).map(l => ({ d: l.d, t: String(l.t).replace(/^'+/, ''), e: l.e || '', pr: l.pr })); }
/* 학생 한 명의 캠프 일정 카드 (일정 찾기 · 우리 아이 공통): 그룹레슨 · 개인레슨 · 마스터클래스 · 음악회 · 학원 방 */
function kidCtx_() { const c = actCfg_(), days = c.days || [], P = profs_(), evs = actEvents_(); const pn = id => ((c.people || []).find(p => p.id === id) || { n: String(id).replace(/^[CP]:/, '') }).n;
  return { days, dl: d => String(days[d] || ''), groupsOf: grpMatch_(), L: lessons_(), roomOf: n => (P.find(p => p.name === n) || {}).room || '',
    mcs: evs.filter(e => e.title === '마스터클래스').map(e => ({ id: e.id, who: [e.sub].concat(e.ppl.map(p => pn(p.n))).filter(Boolean), d: e.d, s: e.s, e: e.e, room: e.room })) }; }
function kidCard_(x, K) {
  const G = {}; K.groupsOf(x.inst, x.prog).forEach(g => { const kk = g.sub + '|' + g.room + '|' + g.s + '|' + g.e; (G[kk] = G[kk] || { id: g.id, sub: g.sub, room: g.room, s: g.s, e: g.e, d: [] }).d.push(g.d); });
  const nz = v => String(v || '').replace(/\s+/g, '');
  const mc = (x.mc || []).map(m => ({ pr: m, at: K.mcs.filter(e => e.who.some(w => nz(w).includes(nz(m)) || nz(m).includes(nz(w)))).map(e => ({ id: e.id, d: e.d, day: K.dl(e.d), t: e.s, e: e.e, room: e.room })) }));
  return { name: x.name, acad: x.acad, inst: x.inst, teacher: x.teacher, by: x.by, prog: x.prog, concert: x.concert, rooms: K.rm ? (K.rm[x.acad] = K.rm[x.acad] || acadRooms_(x.acad)) : acadRooms_(x.acad),
    grp: Object.values(G).map(g => ({ id: g.id, sub: g.sub, room: g.room, time: g.s + (g.e ? '~' + g.e : ''), days: g.d.sort((a, b) => a - b).map(K.dl), d: g.d.slice().sort((a, b) => a - b), s: g.s, e: g.e })),
    les: K.L.filter(l => l.pid === x.id).sort((a, b) => a.d - b.d || String(a.t).localeCompare(String(b.t))).map(l => ({ d: l.d, day: K.dl(l.d), t: l.t, e: l.e || '', pr: l.pr, room: K.roomOf(l.pr) })), mc };
}
function findWho_(tok) { const v = String(findTok_(tok)).split('|'); return { nm: v[0] || '', p4: v[1] || '', anon: v[2] === 'A' }; }
/** 우리 아이: 보호자가 넣은 [{name, by(출생연도)}] + 비회원 보호자로 접수한 아이(이름 · 번호 뒤 4자리가 같으면 자동) */
function findMyKids(list, tok) {
  const G0 = findGate_(); if (!G0.open) return G0; let me; try { me = findWho_(tok); } catch (e) { return { ok: false, needIn: true, msg: '처음 화면에서 이름 · 휴대전화를 넣어 주세요.' }; }
  const nz = v => String(v || '').replace(/\s+/g, ''), all = findStudents_(), K = kidCtx_(), out = [], seen = {}, miss = [];
  const push = (x, how) => { if (seen[x.id]) return; seen[x.id] = 1; out.push(Object.assign(kidCard_(x, K), { how, q: x.q })); };
  all.filter(x => x.acad === GUEST_ACAD && nz(x.owner) === nz(me.nm) + '(' + me.p4 + ')').forEach(x => push(x, 'auto'));
  (Array.isArray(list) ? list : []).slice(0, 8).forEach(q => { const n = nz(q && q.name); if (n.length < 2) return;
    let H = all.filter(x => nz(x.name) === n); if (!H.length) H = all.filter(x => nz(x.name).includes(n)).slice(0, 5);   /* 이름만 (출생연도 안 받음, 11-03) */
    if (!H.length) miss.push({ name: q.name }); H.forEach(x => push(Object.assign({}, x), 'add')); });
  return Object.assign(G0, { ok: true, kids: out, miss });
}
/** 12-22 사용자 「모든게 개인스케쥴」: 음악회 하나의 출연 학생 — 신청한 무대 + 「직접 넣기」 줄(m:…)에 연결된 학생(pi = S:참가자) + 추가 연주자(a) · 번호는 책자와 같게 (그룹 이름 · 오케스트라 줄은 번호 없음) */
function conHomeList_(ord, M, inf) {
  M = M || {}; const X = M.x || {}, on = pid => inf[pid] && !inf[pid].x, L = []; let no = 0;
  const ids = (ord || []).filter(k => /^m:/.test(k) ? !!X[k] : on(k));
  conStages_(ids, M).forEach(st => { const m0 = /^m:/.test(st.ids[0]) ? X[st.ids[0]] : null, n = m0 && (m0.h || m0.or) ? '' : ++no, seen = {};
    const add = (pid, song) => { if (!on(pid) || seen[pid]) return; seen[pid] = 1; const v = inf[pid]; L.push({ n, name: v.name, acad: v.acad, inst: v.inst, song: song || v.song }); };
    st.ids.forEach(k => { if (!/^m:/.test(k)) { add(k); return; } const m = X[k]; if (m.h) return; (Array.isArray(m.pi) ? m.pi : []).forEach(p => { p = String(p || ''); if (/^S:/.test(p)) add(p.slice(2), String(m.ko || '')); }); });
    ((M.a || {})[st.key] || []).forEach(o => add(String((o || {}).k || ''), inf[st.ids[0]] ? inf[st.ids[0]].song : '')); });
  return L;
}
/** 캠프 페이지 첫 화면 정보: 공지 · 식사 · 장소 · 연락처 · 음악회 순서 */
function campHome(tok) {
  const G0 = findGate_(); if (!G0.open) return G0; try { findTok_(tok); } catch (e) { return { ok: false, needIn: true, msg: '처음 화면에서 이름 · 휴대전화를 넣어 주세요.' }; }
  const c = actCfg_(), days = c.days || [];
  const places = {}; Object.keys(c.rooms || {}).forEach(d => (c.rooms[d] || []).forEach(r => { if (r[0] && !places[r[0]]) places[r[0]] = r[1] || ''; }));
  const info = ['운영실', '운영실 연락처', '의무실', '의무실 연락처', '식당', '주차', '와이파이'].map(k => ({ k, v: setting_(k) })).filter(x => x.v);
  const evs = actEvents_(), linked = (Array.isArray(c.kinds) ? c.kinds : ACT_KINDS).filter(k => k.link).map(k => k.n);
  const concerts = conList_(c, evs).filter(x => !x.orph);
  const order0 = c.conorder || {}, needInf = concerts.some(x => (order0[x.id] || []).length);
  const inf = {}; if (needInf) loadSubs_().forEach(sb => sb.ppl.forEach(p => { const k = p.id.slice(sb.no.length + 1), i = (sb.form && sb.form.info && sb.form.info[k]) || {}; inf[p.id] = { name: p.name, acad: sb.acad, inst: p.inst || i.inst || '', song: i.other ? String((i.oc || '') + ' ' + (i.ot || '')).trim() : String(i.song || ''), x: p.status === '취소' }; }));
  const order = c.conorder || {};
  /* 공지사항: 시트 「공지사항」(날짜 · 제목 · 내용 · 맨 위) — 운영진이 줄을 더하면 바로 보임, 최근 것 먼저 */
  let notices = []; try { ntcSheet_();
    notices = rows_('공지사항').filter(r => String(r['제목'] || r['내용'] || '').trim()).map(r => ({ at: r['날짜'] instanceof Date ? Utilities.formatDate(r['날짜'], TZ, 'M/d HH:mm') : String(r['날짜'] || ''), title: String(r['제목'] || ''), body: String(r['내용'] || ''), top: /^(예|y|o|1|true)$/i.test(String(r['맨 위'] || '').trim()), files: (() => { try { return ntcFiles_(r['파일']); } catch (e) { return []; } })() })).reverse(); } catch (x) {}
  const share = setting_('공유주소') || 'https:\/\/app.suzukimusickorea.org/camp/';
  return Object.assign(G0, { ok: true, days, notices, notice: setting_('공지'), teacherUrl: share + (setting_('테스트 로그인') ? (share.indexOf('?') < 0 ? '?test' : '&test') : ''), meals: (c.meals || []).map(m => ({ d: m.d, day: String(days[m.d] || ''), s: m.s, e: m.e, t: m.t, k: m.k })), menu: (() => { try { return menuRows_(); } catch (x) { return []; } })(),
    places: Object.keys(places).map(n => ({ name: n, loc: places[n] })), info,
    concerts: concerts.map(x => ({ name: x.name, d: x.d, day: String(days[x.d] || ''), cs: x.cs, room: x.room, list: conHomeList_(order[x.id], (c.conmeta || {})[x.id], inf) })).filter(x => x.list.length) });   /* 11-28 번호 = 무대 */
}
/* 12-23 사용자: 캠프포털 「개인레슨 스케쥴」 — 교수별 · 시간별 학생 (이름 · 학원만) */
function campLessons(tok) {
  const G0 = findGate_(); if (!G0.open) return G0; try { findTok_(tok); } catch (e) { return { ok: false, needIn: true, msg: '처음 화면에서 이름 · 휴대전화를 넣어 주세요.' }; }
  const days = actCfg_().days || [], by = lesPpl_();
  const rows = lessons_().filter(l => by[l.pid]).map(l => ({ d: l.d, t: String(l.t).replace(/^'+/, ''), e: l.e || '', pr: l.pr, n: by[l.pid].name, a: by[l.pid].acad }));
  return Object.assign(G0, { days, rows, profs: profs_().filter(p => p.on && p.lesson).map(p => ({ n: p.name, i: p.inst, room: p.room || '' })) });
}
/* 12-23 사용자: 캠프포털에 회원 로그인한 선생님 — 내 스케쥴 · 우리 학원 선생님 · 학생 · 방 · 우리 학원이 들어간 일정 표시 (로그인한 본인 학원 것만) */
function findMine(tok) {
  const G0 = findGate_(); if (!G0.open) return G0; let v; try { v = String(findTok_(tok)).split('|'); } catch (e) { return { ok: false, needIn: true, msg: '처음 화면에서 이름 · 휴대전화를 넣어 주세요.' }; }
  if (v[2] !== 'T') return Object.assign(G0, { ok: true, teacher: false });
  const nm = x => String(x || '').replace(/\s+/g, '').toLowerCase();
  const t = teachers_().find(x => nm(x.name) === nm(v[0]) && (x.p4 || '0000') === v[1]); if (!t) return Object.assign(G0, { ok: true, teacher: false });
  const c = actCfg_(), days = c.days || [], evs = actEvents_(), ppl = actPeople_(c.people).filter(p => !p.cx), P = profs_(), L = lessons_(), all = findStudents_(), K = kidCtx_(); K.rm = {};
  const inA = a => t.acads.includes(a), dl = d => String(days[d] || ''), roomOf = n => (P.find(p => p.name === n) || {}).room || '';
  const sById = lesPpl_(all);
  const isMe = p => p.tid ? p.tid === t.id : nm(p.n) === nm(t.name), meP = ppl.filter(isMe), prof = P.find(p => p.on && p.lesson && nm(p.name) === nm(t.name));
  const items = (ids, pr) => { const it = evs.filter(e => e.ppl.some(x => ids.includes(x.n))).map(e => ({ id: e.id, d: e.d, t: e.s, e: e.e, room: e.room, title: evName_(e), role: (e.ppl.find(x => ids.includes(x.n)) || {}).r || '' }));
    if (pr) L.filter(l => nm(l.pr) === nm(pr)).forEach(l => { const x = sById[l.pid]; it.push({ id: 'L|' + l.pr + '|' + l.d, d: l.d, t: l.t, e: l.e || '', room: roomOf(l.pr) || '레슨실', title: '개인레슨', role: x ? x.name + ' (' + x.acad + ')' + (bkShort_(x.prog) ? ' · ' + bkShort_(x.prog) : '') : '' }); });
    lesMine_(L, ids).forEach(l => it.push({ id: 'L|' + l.pr + '|' + l.d, d: l.d, t: l.t, e: l.e || '', room: roomOf(l.pr) || '레슨실', title: '개인레슨', role: l.pr + ' 교수' }));
    return it.sort((a, b) => a.d - b.d || String(a.t).localeCompare(String(b.t))).map(x => Object.assign(x, { day: dl(x.d) })); };
  const mates = ppl.filter(p => inA(p.acad) && !meP.includes(p)), studs = all.filter(x => inA(x.acad));
  /* ev[일정ID] = {me: 내 역할, t: [우리 학원 선생님], s: [우리 학원 학생]} */
  const ev = {}, E = id => ev[id] || (ev[id] = { me: '', t: [], s: [] }), addS = (id, n) => { const o = E(id); if (!o.s.includes(n)) o.s.push(n); };
  evs.forEach(e => e.ppl.forEach(x => { if (meP.some(p => p.id === x.n)) E(e.id).me = x.r || '내 일정'; else { const m = mates.find(p => p.id === x.n); if (m && !E(e.id).t.includes(m.n)) E(e.id).t.push(m.n); } }));
  const mine = x => nm(x.teacher) === nm(t.name) ? 1 : 0;
  studs.sort((a, b) => mine(b) - mine(a) || String(a.acad).localeCompare(String(b.acad)) || String(a.name).localeCompare(String(b.name)));
  studs.forEach(x => K.groupsOf(x.inst, x.prog).forEach(g => addS(g.id, x.name)));
  const ord = c.conorder || {}, meta = c.conmeta || {};
  try { conList_(c, evs).filter(x => !x.orph && (ord[x.id] || []).length).forEach(x => { const M = (meta[x.id] || {}), ids = new Set((ord[x.id] || []).map(String)); Object.values(M.x || {}).forEach(m => (Array.isArray(m.pi) ? m.pi : []).forEach(q => ids.add(String(q || '').replace(/^S:/, '')))); Object.values(M.a || {}).forEach(A => (A || []).forEach(o => ids.add(String((o || {}).k || ''))));
    const h = evs.find(e => e.id === x.ev); if (!h) return; studs.filter(z => ids.has(z.id)).forEach(z => evs.filter(e => e.title === h.title && e.d === h.d).forEach(e => addS(e.id, z.name))); }); } catch (e) {}
  let mc = []; try { mc = mcSlots_(c).map(x => ({ me: nm(x.prof) === nm(t.name) ? '교수' : '', t: [], s: studs.filter(z => (x.pids || []).includes(z.id)).map(z => z.name) })); } catch (e) {}
  let rooms = []; try { rooms = myRooms_({ name: t.name, acads: t.acads }).map(r => ({ no: r.no, bld: r.bld, fl: r.fl, type: r.type, days: r.days, who: r.occ.filter(o => o.mine).map(o => o.v).join(', ') })); } catch (e) {}
  return Object.assign(G0, { ok: true, teacher: true, who: t.name, acads: t.acads, inst: t.inst, prof: prof ? { room: prof.room || '' } : null, mine: items(meP.map(p => p.id), prof ? prof.name : ''),
    staff: mates.map(p => ({ name: p.n, acad: p.acad, inst: p.inst, prof: p.kind === '교수', items: items([p.id], p.kind === '교수' ? p.n : '') })), kids: studs.map(x => Object.assign(kidCard_(x, K), { mine: mine(x) })), ev, mc, rooms });
}
/** 캠프 페이지 요청 · 문의: 일정 찾기 이름 · 번호로 글쓰기 / 내 글 보기 */
function findIssue(d, tok) { let me; try { me = findWho_(tok); } catch (e) { return { ok: false, needIn: true, msg: '처음 화면에서 이름 · 휴대전화를 넣어 주세요.' }; }
  if (me.anon) return { ok: false, needName: true, msg: '문의는 이름 · 휴대전화를 넣고 보내요.' };
  d = d || {}; const r = submitIssue('', { name: me.nm, phone: me.p4, text: d.text, where: '캠프 페이지' + (d.where ? ' · ' + String(d.where).slice(0, 20) : ''), file: d.file, acad: d.acad || '' });
  return Object.assign({ ok: true }, r || {}, { mine: findMyIssues_(me) }); }
function findMyIssues_(me) { return issues_().filter(x => x.name === me.nm && x.p4 === me.p4).reverse().map(x => ({ no: x.no, at: x.at, where: x.where, text: x.text, state: x.state, reply: x.reply })); }
function findMyIssues(tok) { let me; try { me = findWho_(tok); } catch (e) { return { ok: false, needIn: true }; } if (me.anon) return { ok: true, anon: true, mine: [] }; return { ok: true, mine: findMyIssues_(me) }; }
/** 이름으로 찾기: 학생이면 그 아이 일정, 교사 · 교수면 그 사람 스케줄 (누가 누군지 서로 알게, 11-03) */
function findKid(q, tok) {
  const G0 = findGate_(); if (!G0.open) return G0; const name = G0.name; try { findTok_(tok); } catch (e) { return { ok: false, needIn: true, msg: '처음 화면에서 이름 · 휴대전화를 넣어 주세요.' }; }
  const nq = String(q || '').replace(/\s+/g, ''); if (nq.length < 2) return { ok: false, msg: '이름을 두 글자 이상 넣어 주세요.' };
  const c = actCfg_(), days = c.days || [], groupsOf = grpMatch_(), L = lessons_(), P = profs_();
  const roomOf = n => (P.find(p => p.name === n) || {}).room || '';
  const nm = s => String(s || '').replace(/\s+/g, '');
  const pick = arr => { let h = arr.filter(x => nm(x.name) === nq); if (!h.length) h = arr.filter(x => nm(x.name).includes(nq)); return h; };
  const dl = d => String(days[d] || '');
  const all = findStudents_(), hits = pick(all);
  const K = kidCtx_(), kids = hits.slice(0, 20).map(x => kidCard_(x, K));
  /* 교사 · 교수 */
  const ppl = (c.people || []).map(p => ({ id: p.id, name: p.n, acad: p.acad || p.a || '', inst: p.inst || p.i || '' }));
  const sById = lesPpl_(all);
  const evs = actEvents_();
  const staff = pick(ppl).slice(0, 20).map(p => {
    const it = evs.filter(e => e.ppl.some(x => x.n === p.id)).map(e => ({ id: e.id, d: e.d, t: e.s, e: e.e, room: e.room, title: evName_(e), role: (e.ppl.find(x => x.n === p.id) || {}).r || '' }));
    L.filter(l => nm(l.pr) === nm(p.name)).forEach(l => { const s = sById[l.pid]; it.push({ id: 'L|' + l.pr + '|' + l.d, d: l.d, t: l.t, e: l.e || '', room: roomOf(l.pr), title: '개인레슨', role: s ? s.name + ' (' + s.acad + ')' : '' }); });
    lesMine_(L, [p.id]).forEach(l => it.push({ id: 'L|' + l.pr + '|' + l.d, d: l.d, t: l.t, e: l.e || '', room: roomOf(l.pr) || '레슨실', title: '개인레슨', role: l.pr + ' 교수' }));
    it.sort((a, b) => a.d - b.d || String(a.t).localeCompare(String(b.t)));
    return { name: p.name, acad: p.acad, inst: p.inst, prof: P.some(x => nm(x.name) === nm(p.name)), items: it.map(x => Object.assign(x, { day: dl(x.d) })) }; });
  /* 학원 이름으로 찾으면 그 학원 방 */
  const acNames = [...new Set(all.map(s => s.acad))]; let ah = acNames.filter(a => nm(a) === nq); if (!ah.length) ah = acNames.filter(a => nm(a).includes(nq));
  const acads = ah.slice(0, 5).map(a => ({ acad: a, n: all.filter(s => s.acad === a).length, rooms: acadRooms_(a) }));
  return { ok: true, open: true, name, more: hits.length > 20, kids, staff, acads };
}
/** 시간표 (교실 · 시간): 날마다 일정 목록. 개인레슨은 교수마다 그날 한 줄로 묶음 */
function campBoard(tok) {
  const G0 = findGate_(); if (!G0.open) return G0; try { findTok_(tok); } catch (e) { return { ok: false, needIn: true, msg: '처음 화면에서 이름 · 휴대전화를 넣어 주세요.' }; }
  return campBoard_(G0);
}
function campBoard_(G0) {
  const c = actCfg_(), days = c.days || [], L = lessons_(), P = profs_();
  const roomOf = n => (P.find(p => p.name === n) || {}).room || '';
  // 12-19 수업표 목록에 선생님 이름도 (캠프포털)
  const ppl = (() => { try { return actPeople_(c.people); } catch (x) { return c.people || []; } })(), pn = x => (ppl.find(p => p.id === x) || { n: String(x).replace(/^[CP]:/, '') }).n;
  const items = actEvents_().map(e => ({ id: e.id, d: e.d, s: e.s, e: e.e, room: e.room, title: evName_(e), kind: e.title, n: e.ppl.length, t: e.ppl.map(x => pn(x.n)).filter(Boolean).join(', '),
    // 12-19 캠프포털 수업표 목록: 대상(악기 · 권 · 나이) · 설명 첫 줄
    tg: Object.keys(e.tg || {}).map(k => { if (k === 'ag') { const g = e.tg.ag || {}; return g.lo && g.hi ? g.lo + '~' + g.hi + '세' : g.lo ? g.lo + '세 이상' : g.hi ? g.hi + '세 이하' : ''; } let x = ''; try { x = tgTok_((e.tg[k] || {}).b).txt; } catch (z) {} return x ? k + ' ' + x : ''; }).filter(Boolean).join(' · '),
    desc: (e.desc || [])[0] || '',
    // 12-23 사용자: 캠프포털 「전체 스케쥴」 (관리자 휴대전화 화면과 같은 모양) — 종류 · 단계 · 칸에 쓰는 짧은 이름
    cat: e.type, st: e.stage && e.stage !== '본공연' ? e.stage : '', sub: e.sub || '',
    lab: e.type === '레슨' && /그룹/.test(e.title) ? (['Vn', 'Vc', 'Fl'].map(k => { const t = (e.tg || {})[k]; if (!t) return ''; if ((t.s || []).length) return t.s[0]; const x = tgTok_(t.b).txt; return x ? k + ' ' + x.replace(/Pre-Twinkle/g, 'Pre') : (t.x || []).length ? k + ' ' + t.x[0] : ''; }).filter(Boolean).join(' ') || e.sub || e.title) : e.title }));
  const LB = {}; L.forEach(l => { const k = l.pr + '|' + l.d; const o = LB[k] || (LB[k] = { id: 'L|' + k, d: l.d, s: l.t, e: l.t, room: roomOf(l.pr) || '레슨실', title: '개인레슨 · ' + l.pr, kind: '개인레슨', n: 0 }); o.n++; if (String(l.t) < String(o.s)) o.s = l.t; if (String(l.t) > String(o.e)) o.e = l.t; });
  let mcs = []; try { mcs = mcSlots_(c).map(x => ({ d: x.d, s: x.s, e: x.e, room: x.room, prof: x.prof })); } catch (x) {}
  let meals = []; try { meals = (Array.isArray(c.meals) ? c.meals : mealGen_(camp_().meals, days.length)).map(m => ({ d: m.d, s: m.s, e: m.e, t: m.t })); } catch (x) {}
  return Object.assign(G0, { days, rooms: c.rooms || {}, mcs, meals, items: items.concat(Object.values(LB)).sort((a, b) => a.d - b.d || String(a.s).localeCompare(String(b.s)) || String(a.room).localeCompare(String(b.room))) });
}
/** 일정 하나를 누르면: 와야 할 사람 (교사 · 역할, 그룹레슨이면 권수가 맞는 학생, 개인레슨이면 시간별 학생) */
function campEventPeople(id, tok) {
  const G0 = findGate_(); if (!G0.open) return G0; try { findTok_(tok); } catch (e) { return { ok: false, needIn: true, msg: '처음 화면에서 이름 · 휴대전화를 넣어 주세요.' }; }
  return campEventPeople_(id);
}
function campEventPeople_(id) {
  const c = actCfg_(), ppl = (() => { try { return actPeople_(c.people); } catch (x) { return c.people || []; } })(), pn = x => (ppl.find(p => p.id === x) || { n: String(x).replace(/^[CP]:/, '') }).n;
  const all = findStudents_();
  if (/^L\|/.test(String(id))) { const [, pr, d] = String(id).split('|'); const sById = lesPpl_(all);
    return { ok: true, open: true, staff: [{ name: pr, role: '교수' }], students: lessons_().filter(l => l.pr === pr && String(l.d) === d).sort((a, b) => String(a.t).localeCompare(String(b.t))).map(l => { const s = sById[l.pid] || {}; return { name: s.name || '', acad: s.acad || '', note: l.t + (l.e ? '~' + l.e : '') }; }) }; }
  const e = actEvents_().find(x => x.id === String(id)); if (!e) return { ok: false, msg: '그 일정을 찾지 못했어요. 새로 고쳐 주세요.' };
  const staff = e.ppl.map(x => ({ name: pn(x.n), role: x.r || '' }));
  let students = [];
  const ck = camp_().cons.find(n => String(e.title).indexOf(n) >= 0) || (/afternoon|오후/i.test(e.title) ? '오후' : /twilight|트와일라잇/i.test(e.title) ? '트와일라잇' : /evening|이브닝/i.test(e.title) ? '이브닝' : '');
  if (ck && (!e.stage || e.stage === '본공연')) students = all.filter(s => s.concert === ck).map(s => ({ name: s.name, acad: s.acad, note: s.inst })).sort((a, b) => a.acad.localeCompare(b.acad) || a.name.localeCompare(b.name));
  if (e.title === '그룹레슨') { const groupsOf = grpMatch_(); students = all.filter(s => groupsOf(s.inst, s.prog).some(g => g.id === e.id)).map(s => ({ name: s.name, acad: s.acad, note: s.inst })).sort((a, b) => a.acad.localeCompare(b.acad) || a.name.localeCompare(b.name)); }
  return { ok: true, open: true, staff, students };
}
/** 교사 화면 「시간표 → 전체 일정」: 로그인한 교사, 「시간표 공개」=예일 때 */
function ttBoard(token) { const u = who_(token); if (setting_('시간표 공개') !== '예') return { ok: true, open: false, msg: '아직 시간표가 공개되지 않았어요.' };
  const B = campBoard_({ ok: true, open: true });
  try { const c = actCfg_(), ppl = actPeople_(c.people), T = teachers_().find(t => t.name === u.name && t.acads.some(a => u.acads.includes(a)));
    const nm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
    const me = {}; ppl.filter(p => (T && p.tid === T.id) || (!p.tid && nm(p.n) === nm(u.name))).forEach(p => me[p.id] = 1);
    const E = {}; actEvents_().forEach(e => E[e.id] = e);
    B.items.forEach(x => { const e = E[x.id]; if (e) { const r = e.ppl.find(p => me[p.n]); if (r) { x.mine = 1; x.role = r.r || ''; } } else if (/^L\|/.test(x.id) && nm(x.id.split('|')[1]) === nm(u.name)) x.mine = 1; });
    B.rooms = c.rooms || {}; } catch (x) {}
  return B; }
function ttEventPeople(token, id) { who_(token); if (setting_('시간표 공개') !== '예') return { ok: false, msg: '아직 시간표가 공개되지 않았어요.' }; return campEventPeople_(id); }
/** 진도 → 권수만 짧게 (12-23 사용자): 5권A ~ 비발디 … → 5권A · Pre-Twinkle 은 그대로 (관리자 화면 bkShort 와 같은 규칙) */
function bkShort_(v) { const g = String(v || '').trim(); if (/^pre/i.test(g)) return g; const m = g.match(/^(\d+)\s*권\s*(이상|[AB](?![A-Za-z]))?/); return m ? m[1] + '권' + (m[2] === '이상' ? ' 이상' : m[2] || '') : ''; }
function myTimetable(token) {
  const u = who_(token);
  if (setting_('시간표 공개') !== '예') return { open: false, rooms: myRooms_(u) };
  const c = actCfg_(); const days = c.days || [];
  const ppl = actPeople_(c.people); const T = teachers_().find(t => t.name === u.name && t.acads.some(a => u.acads.includes(a)));
  const nm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
  const meIds = ppl.filter(p => (T && p.tid === T.id) || (!p.tid && nm(p.n) === nm(u.name))).map(p => p.id);
  const pn = id => (ppl.find(p => p.id === id) || { n: id }).n;
  const roomLoc = (d, r) => (((c.rooms || {})[d] || []).find(x => x[0] === r) || [])[1] || '';
  const mine = [];
  actEvents_().forEach(e => { const me = e.ppl.find(p => meIds.includes(p.n)); if (!me) return;
    mine.push({ d: e.d, t: e.s, e: e.e, what: me.r, title: evName_(e), where: e.room, loc: roomLoc(e.d, e.room), tg: Object.keys(e.tg || {}).map(k => { if (k === 'ag') { const g = e.tg.ag || {}; return g.lo && g.hi ? g.lo + '~' + g.hi + '세' : g.lo ? g.lo + '세 이상' : g.hi ? g.hi + '세 이하' : ''; } const x = tgTok_((e.tg[k] || {}).b).txt; return x ? k + ' ' + x : ''; }).filter(Boolean).join(' · '), with: e.ppl.filter(p => !meIds.includes(p.n)).map(p => pn(p.n) + '(' + p.r + ')').join(', ') }); });
  /* 12-06 사용자: 음악회 연주 순서 「교사 추가」로 넣은 교사 → 내 시간표에 그 공연(리허설 · 본 공연) · pi = T:회원번호 · P:교수 이름 · N:이름 */
  try { const keyOk = k => { k = String(k || ''); if (T && k === 'T:' + T.id) return true; if (/^[PN]:/.test(k)) return nm(k.slice(2)) === nm(u.name); return false; };
    const bare = n => String(n || '').replace(/^(Solo|1st|2nd|3rd|Vn|Va|Vc|지휘|Pf\.)\s+/, '');
    conList_(c).filter(x => !x.orph).forEach(x => { const X = ((c.conmeta || {})[x.id] || {}).x || {}; const songs = [];
      ((c.conorder || {})[x.id] || []).forEach(k => { const v = X[k]; if (!/^m:/.test(k) || !v || v.h) return; const pl = Array.isArray(v.pl) ? v.pl : [], pi = Array.isArray(v.pi) ? v.pi : [];
        const i = pl.findIndex((n, j) => keyOk(pi[j]) || (!pi[j] && nm(bare(n)) === nm(u.name))); if (i >= 0) songs.push({ ko: v.ko || '', me: pl[i], w: pl.filter((_, j) => j !== i).join(' ') }); });
      if (!songs.length) return; const what = songs.map(z => z.ko || '연주').join(' · '), withs = songs.map(z => z.w).filter(Boolean).join(' / ');
      if (!x.norh && x.rs) mine.push({ d: x.d, t: x.rs, e: x.re || '', what: '리허설', title: x.name + ' 리허설', where: x.room || '', loc: roomLoc(x.d, x.room), tg: what, with: withs });
      if (x.cs) mine.push({ d: x.d, t: x.cs, e: x.ce || '', what: '연주', title: x.name, where: x.hall || x.room || '', loc: roomLoc(x.d, x.hall || x.room), tg: what, with: withs }); }); } catch (e) { }
  const prof = profs_().find(p => p.on && p.lesson && nm(p.name) === nm(u.name));
  const subs = loadSubs_(); const byPid = {};
  subs.forEach(sb => sb.ppl.forEach(p => { if (p.status !== '취소') { const k = p.id.slice(sb.no.length + 1); byPid[p.id] = { p, sb, i: (sb.form && sb.form.info && sb.form.info[k]) || {} }; } }));
  const L = lessons_(); const roomOf = n => (profs_().find(p => p.name === n) || {}).room || '';
  if (prof) L.filter(x => x.pr === prof.name).forEach(x => { const s = byPid[x.pid]; if (!s) return; mine.push({ d: x.d, t: x.t, e: x.e || '', what: '개인레슨', title: '개인레슨', where: prof.room || '레슨실', loc: '', with: s.p.name + ' (' + s.sb.acad + ')' + (bkShort_(s.i.prog) ? ' · ' + bkShort_(s.i.prog) : '') }); });
  lesMine_(L, meIds).forEach(l => mine.push({ d: l.d, t: l.t, e: l.e || '', what: '개인레슨', title: '개인레슨', where: roomOf(l.pr) || '레슨실', loc: '', with: l.pr + ' 교수' }));
  const stu = [];
  const groupsOf = grpMatch_();
  Object.keys(byPid).forEach(id => { const s = byPid[id]; const type = s.p.type || s.i.type || '';
    if (!['학생', '회원의 악기하는 자녀', '비회원 학생', '해외 학생', MCD_T].includes(type)) return;   /* 11-28 해외 학생도 개인레슨 */
    const mineSub = s.sb.owner === u.name, myPupil = nm(s.i.teacher) === nm(u.name) && u.acads.includes(s.sb.acad), sameAcad = u.acads.includes(s.sb.acad);
    if (!mineSub && !myPupil && !sameAcad) return;
    const inst = s.p.inst || s.i.inst || '';
    stu.push({ name: s.p.name, acad: s.sb.acad, inst, teacher: s.i.teacher || '', req: (['학생', '회원의 악기하는 자녀', '비회원 학생', '해외 학생', MCD_T].includes(s.i.type) && !s.i.noBase ? lesFree_(inst, s.i.prog) : 0) + (+s.i.lessons || 0), mine: mineSub || myPupil, prog: s.i.prog || '', mc: Array.isArray(s.i.mc) ? s.i.mc : (s.i.mc ? [String(s.i.mc)] : []), grp: groupsOf(inst, s.i.prog), lessons: L.filter(x => x.pid === id).map(x => ({ d: x.d, t: x.t, pr: x.pr, room: roomOf(x.pr) })) }); });
  stu.sort((a, b) => a.acad.localeCompare(b.acad) || a.name.localeCompare(b.name));
  /* 마스터클래스 일정 (11-03): 교사 일정 종류 「마스터클래스」, 교수 = 그 일정 사람 · 세부 이름 */
  const mcs = actEvents_().filter(e => e.title === '마스터클래스').map(e => ({ who: [e.sub].concat(e.ppl.map(p => pn(p.n))).filter(Boolean), d: e.d, s: e.s, e: e.e, room: e.room }));
  return { open: true, days, mine, prof: prof ? { name: prof.name, room: prof.room } : null, students: stu, rooms: myRooms_(u), mcs };
}
/** 관리자: 설정 한 줄 바꾸기 (시간표 공개 등 허용된 항목만) */
function adminSetSetting(token, key, val) {
  const a = adm_(token); need_(a, key === '시간표 공개' ? 'tt' : ['ntc', 'tt']);
  if (!['시간표 공개', '공지', '운영실', '운영실 연락처', '의무실', '의무실 연락처', '식당', '주차', '와이파이'].includes(key)) throw new Error('바꿀 수 없는 설정이에요.');
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정');
  const r = rows_('설정').find(x => String(x['항목']) === key);
  if (r) sh.getRange(r._row, 2).setValues([[String(val)]]); else sh.appendRow([key, String(val), '']);
  log_('관리자 ' + a.name, '설정 바꿈', key + ' = ' + val); setMemoClear_();
  return { ok: true, val: setting_(key) };
}
/** 캠프 설정 › 입금 안내 통장: 회원관리 › 통장에 등록한 통장 목록 + 지금 쓰는 계좌 (11-01) */
function campBankAccts(token) {
  see_(adm_(token), ['camp', 'subs', 'rp', 'bset']); const list = [];
  try { const ss = bankBook_(), A = ss && bankTab_(ss, '통장목록'); if (A) A.v.filter(r => r[A.c('사용')] !== '안씀' && r[A.c('계좌번호')]).forEach(r => list.push({ id: r[A.c('통장ID')], name: r[A.c('이름')], bank: r[A.c('은행')], acct: r[A.c('계좌번호')], holder: r[A.c('예금주')] })); } catch (e) { }
  const b = bankInfo_(); return { list, cur: { bank: b.bank, acct: b.acct, holder: b.holder, auto: !setting_('입금 계좌번호') } };
}
function adminSetBankAcct(token, id) {
  const a = adm_(token); needCamp_(a);
  const x = campBankAccts(token).list.find(y => y.id === id); if (!x) throw new Error('통장을 찾지 못했어요. 회원관리 › 통장 › 설정을 확인해 주세요.');
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정');
  [['입금 은행', x.bank], ['입금 계좌번호', x.acct], ['예금주', x.holder]].forEach(([k, v]) => { const r = rows_('설정').find(q => String(q['항목']) === k); if (r) sh.getRange(r._row, 2).setNumberFormat('@').setValue(String(v)); else sh.appendRow([k, String(v), '']); });
  CacheService.getScriptCache().remove('bankAcct'); log_('관리자 ' + a.name, '입금 안내 통장', x.name + ' · ' + x.bank + ' ' + x.acct);
  return campBankAccts(token);
}
function adminGetSetting(token, key) { const a = adm_(token); needSup_(a); if (/비밀번호|키|토큰|token|key/i.test(String(key || ''))) throw new Error('이 설정은 화면으로 볼 수 없어요.'); return { val: setting_(key) }; }

/* ================= 방 배정 =================
 * 「방배정」: 한 줄 = 방 하나. 처음 열 때 겨울 숙소 객실 목록(Stay Tower S · Plex Tower P, 406실)으로 채움
 * 정원 기본: 18평 3명 · 23평 4명 · 27평 5명 · 표시 없음 5명 (방마다 고칠 수 있음) */
const ROOM_HEAD = ['방번호', '건물', '층', '타입', '정원', '방종류', '메인학원', '메인 인원', '보조학원', '보조 인원', '비번 수신자', '교수', '메모', '고친 일시', '관리자', '배정', '사용 날짜', '공개', '색', '평수', '침대', '방 특징', '방장'];   /* 12-20 사용자: 방장 — 개별 체크인 때 「누구를 찾아라」 */
/* 배정(JSON) = 방을 쓰는 묶음 목록 [{k, v, n, a, days, tm, no}] — 맨 앞이 메인
 *   k: acad 학원 · grp 관리자가 만든 이름(본부방 · 애플방 …) · name 개인(교수 · 연수교사 …) · fam 가족방 신청 가족(no = 접수번호)
 *   n: 그 묶음이 자는 인원 · a: 인원을 셀 학원 · days: 쓰는 날짜(빈 값 = 방 사용 날짜 전부) · tm: 시간 메모(예: 14:00 이후)
 * 사용 날짜 = 방을 쓰는 날짜 번호(교사 일정 날짜), 빈 값 = 모든 날짜 · 공개 = 예면 일괄 공개 전이라도 그 방은 선생님 화면에 보임
 * 메인학원 · 메인 인원 · 보조학원 · 보조 인원 · 교수 칸은 시트에서 보기 쉽게 배정에서 다시 채움 */
const ROOM_KINDS = ['클래스방', '가족방', '교수방', '여교사방', '남교사방', '레슨방', '본부방'];
const ROOM_KINDS_FIXED = ['가족방', '교수방'];   /* 넣을 수 있는 사람이 정해진 종류 · 지우지 못함 */
/** 방종류 목록 (11-17): 설정 「방종류 목록」(관리자가 추가 · 삭제) · 비면 기본 7개 */
function roomKinds_() { let L = []; try { L = JSON.parse(setting_('방종류 목록') || '[]'); } catch (x) {} if (!Array.isArray(L) || !L.length) L = ROOM_KINDS.slice();
  L = L.map(x => String(x || '').trim().slice(0, 20)).filter(Boolean); ROOM_KINDS_FIXED.forEach(k => { if (!L.includes(k)) L.push(k); }); return [...new Set(L)]; }
const ROOM_INV = 'S101:;S102:;S103:;S105:;S106:;S107:;S108:;S109:;S117:;S118:;S119:;S121:;S122:;S123:;S125:;S126:;S127:;S128:;S129:;S130:;S201:;S202:;S203:;S205:;S206:;S207:;S208:;S209:;S210:;S211:;S212:;S213:;S215:;S216:;S217:;S218:;S219:;S220:;S221:;S222:;S223:;S225:;S226:;S227:;S228:;S229:;S230:;S231:;S232:;S233:;S236:;S237:;S238:;S239:;S240:;S241:;S301:;S302:;S303:;S305:;S306:;S307:;S308:;S309:;S310:23C;S311:23C;S312:23C;S313:23C;S315:23C;S316:23C;S317:23C;S318:23C;S319:23C;S320:;S321:;S322:;S323:;S325:;S326:;S327:;S328:;S329:;S330:;S331:;S332:;S333:;S336:;S338:;S339:;S340:;S341:;S401:;S402:;S403:;S405:;S406:;S407:;S408:;S409:;S410:;S411:;S412:;S413:;S415:;S416:;S417:;S418:;S419:;S420:;S421:;S422:;S423:;S425:;S426:;S427:;S428:;S429:;S430:;S431:;S432:;S433:;S435:;S501:27H;S502:27H;S503:27H;S505:27H;S506:27H;S507:27H;S508:27H;S509:18C;S510:;S511:;S512:;S513:;S515:;S516:;S517:;S518:;S519:;S520:27H;S521:18C;S522:;S523:;S525:27H;S526:27H;S527:27H;S528:27H;S529:27H;S530:27H;S531:27H;S532:27H;S533:27H;S535:;S601:27H;S602:27H;S603:27H;S605:27H;S606:27H;S607:27H;S608:27H;S609:18H;S610:;S611:;S612:;S613:;S615:;S616:;S617:;S618:;S619:;S620:27H;S621:18H;S622:18H;S623:18H;S625:;S626:;S627:;S628:;S629:;S630:;S631:;S632:;S633:;S635:;S701:27H;S702:27H;S703:27H;S705:27H;S706:27H;S707:27H;S708:27H;S709:18T;S710:27H;S711:27H;S712:27H;S713:27H;S715:27H;S716:27H;S717:27H;S718:27H;S719:27H;S720:27H;S721:18T;S722:18T;S723:18T;S725:27H;S726:27H;S727:27H;S728:27H;S729:27H;S730:27H;S731:27H;S732:27H;S733:27H;S735:;S801:23H;S802:23H;S803:;S805:;S806:;S807:;S808:;S809:18H;S810:;S811:;S812:;S813:;S815:23H;S816:23H;S817:23H;S818:23H;S819:23H;S820:27H;S821:18H;S822:18H;S823:18H;S825:23H;S826:23H;S827:23H;S828:23H;S829:23H;S830:23H;S831:27H;S833:;S901:23T;S902:23T;S903:23T;S905:23T;S906:23T;S907:23T;S908:23T;S909:18T;S910:23T;S911:23T;S912:23T;S913:23T;S915:23T;S916:23T;S917:23T;S918:23T;S919:23T;S920:27H;S921:18T;S922:18T;S923:18T;S925:23T;S926:23T;S927:23T;S928:23T;S929:23T;S930:23T;S931:27H;P201:;P202:;P203:;P205:;P206:;P207:;P208:;P209:;P210:;P211:;P212:;P213:;P215:;P216:;P217:;P218:;P219:;P301:;P302:;P303:;P305:;P306:;P307:;P308:;P309:;P310:;P311:;P312:;P313:;P315:;P316:;P317:;P318:;P319:;P320:;P321:;P322:;P323:;P325:;P326:;P327:;P401:;P402:;P403:;P405:;P406:;P407:;P408:;P409:;P410:;P411:;P412:;P413:;P415:;P416:;P417:;P418:;P419:;P420:;P421:;P422:;P423:;P425:;P426:;P427:;P501:;P502:;P503:;P505:;P506:;P507:;P508:;P509:;P510:;P511:;P512:;P513:;P515:;P516:;P517:;P518:;P519:;P520:;P601:;P602:;P603:;P605:;P606:;P607:;P608:;P609:;P610:;P611:;P612:;P613:;P615:;P616:;P617:;P618:;P619:;P620:;P701:;P702:;P703:;P705:;P706:;P707:;P708:;P709:;P710:;P711:;P712:;P713:;P715:;P716:;P717:;P718:;P719:;P720:;P801:;P802:;P803:;P805:;P806:;P807:;P808:;P809:;P810:;P811:;P812:;P813:;P815:;P816:;P817:';
function roomSheet_() {
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(SH.ROOM);
  if (!sh) {
    sh = ss.insertSheet(SH.ROOM); sh.appendRow(ROOM_HEAD);
    const cap = { '18': 3, '23': 4, '27': 5 };
    const rows = ROOM_INV.split(';').filter(Boolean).map(x => { const [no, type] = x.split(':'); return [no, no[0] === 'S' ? 'Stay Tower' : 'Plex Tower', no.slice(1, -2) + 'F', type || '', cap[String(type || '').slice(0, 2)] || 5, '', '', '', '', '', '', '', '', '', '']; });
    sh.getRange(2, 1, rows.length, ROOM_HEAD.length).setValues(rows.map(r => r.concat(Array(ROOM_HEAD.length).fill('')).slice(0, ROOM_HEAD.length)));
  } else ensureHead_(SH.ROOM, ROOM_HEAD);
  return sh;
}
/** 예전 줄(배정 칸 없음) → 메인 · 보조 · 교수로 배정 목록 만들기 */
function roomOcc_(r) {
  if (r.occ && r.occ.length) return r.occ;
  const L = [];
  if (r.prof) L.push({ k: 'name', v: r.prof, n: 1, a: '교수진', days: [], tm: '' });
  if (r.main && r.main !== r.prof) L.push({ k: ['본부', '교수진'].includes(r.main) ? 'grp' : 'acad', v: r.main, n: r.mn || 0, a: r.main, days: [], tm: '' });
  if (r.sub) L.push({ k: 'acad', v: r.sub, n: r.sn || 0, a: r.sub, days: [], tm: '' });
  return L;
}
function rooms_() {
  roomSheet_();
  return rows_(SH.ROOM).filter(r => String(r['방번호'] || '')).map(r => ({ no: String(r['방번호']), bld: bldName_(r['건물']), fl: String(r['층'] || ''), type: String(r['타입'] || ''), cap: +r['정원'] || 0,
    kind: String(r['방종류'] || '').replace(/^\d인가족방$/, '가족방'), main: String(r['메인학원'] || ''), mn: +r['메인 인원'] || 0, sub: String(r['보조학원'] || ''), sn: +r['보조 인원'] || 0, pw: String(r['비번 수신자'] || ''), prof: String(r['교수'] || ''), memo: String(r['메모'] || ''), _row: r._row,
    occ: (() => { try { const o = JSON.parse(String(r['배정'] || '[]')); return Array.isArray(o) ? o : []; } catch (x) { return []; } })(),
    days: String(r['사용 날짜'] == null ? '' : r['사용 날짜']).split(',').map(x => x.trim()).filter(x => /^\d+$/.test(x)).map(Number), pub: String(r['공개'] || '') === '예', color: /^#[0-9a-f]{6}$/i.test(String(r['색'] || '')) ? String(r['색']) : '', size: String(r['평수'] || ''), beds: r['침대'] === '' || r['침대'] == null ? '' : +r['침대'], feat: String(r['방 특징'] || ''), lead: String(r['방장'] || '') }))
    .map(r => Object.assign(r, { occ: roomOcc_(r) }));
}
/** 방 설정: 일괄 공개 · 공개 시각 · 메인에 고를 수 있는 이름(본부방 · 애플방 …) */
function roomCfg_() {
  let names = []; try { names = JSON.parse(setting_('방 이름 목록') || '[]'); } catch (x) {}
  if (!Array.isArray(names) || !names.length) names = ['본부방', '교수진'];
  let colors = {}; try { colors = JSON.parse(setting_('방 색') || '{}') || {}; } catch (x) {}
  let tcol = {}; try { tcol = JSON.parse(setting_('방 타입 색') || '{}') || {}; } catch (x) {}
  let types = []; try { types = JSON.parse(setting_('방 타입 목록') || '[]') || []; } catch (x) {} if (!Array.isArray(types)) types = [];
  let pos = {}; try { pos = JSON.parse(setting_('방 도면 자리') || '{}') || {}; } catch (x) {}
  return { types, pos, typeColors: tcol, layoutSrc: String(setting_('배치도 시트') || ''), pubAll: setting_('방 공개') === '예', pubAt: String(setting_('방 공개 시각') || '').replace(/^'/, ''), names, colors: { mode: colors.mode === 'main' ? 'main' : 'kind', kind: colors.kind || {}, main: colors.main || {} } };
}
function roomPubNow_(cfg) { if (!cfg.pubAll) return false; if (!cfg.pubAt) return true; const t = new Date(cfg.pubAt.replace(' ', 'T') + ':00+09:00'); return isNaN(t) ? true : Date.now() >= t.getTime(); }
function roomCfgSave(token, b) {
  const a = adm_(token); need_(a, 'room');
  const at = String((b && b.pubAt) || '').trim(); if (at && !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(at)) throw new Error('공개 시각을 2027-01-05 18:00 꼴로 넣어 주세요.');
  const names = [...new Set(((b && b.names) || []).map(x => String(x).trim().slice(0, 30)).filter(Boolean))].slice(0, 30);
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정');
  const put = (k, v, d) => { const r = rows_('설정').find(x => String(x['항목']) === k); if (r) sh.getRange(r._row, 2).setValues([[v]]); else sh.appendRow([k, v, d]); };
  put('방 공개', b && b.pubAll ? '예' : '아니오', '「예」면 공개 시각부터 선생님 화면 「우리 방」에 방이 보여요 (방마다 따로 공개도 가능)');
  put('방 공개 시각', at ? "'" + at.replace('T', ' ') : '', '비우면 바로 공개 · 예) 2027-01-05 18:00');
  put('방 이름 목록', JSON.stringify(names), '방배정 메인에 학원 대신 고를 수 있는 이름');
  if (b && b.layoutSrc !== undefined) { const v = String(b.layoutSrc || '').split(/\s*\n\s*/).map(x => x.trim()).filter(Boolean).join('\n'); const ids = v.split('\n').filter(Boolean).map(x => { if (!/\/d\/[a-zA-Z0-9_-]{20,}|^[a-zA-Z0-9_-]{20,}$/.test(x)) throw new Error('구글 시트 주소를 그대로 붙여 넣어 주세요 (https://docs.google.com/spreadsheets/d/…).'); return (x.match(/\/d\/([a-zA-Z0-9_-]{20,})/) || x.match(/^([a-zA-Z0-9_-]{20,})$/))[1]; }); if (ids.some(x => x !== ids[0])) throw new Error('층 주소는 모두 같은 구글 시트의 탭이어야 해요. 한 시트에 층마다 탭을 만들어 주세요.');
    put('배치도 시트', v, '방배정 도면을 그린 구글 시트 주소 (비우면 이 시트 · 주소에 gid가 있으면 그 탭 하나만)'); try { CacheService.getScriptCache().remove('lytabs_' + (layoutSrcId_() || 'here') + '_' + layoutGid_()); } catch (x) {} }
  if (b && Array.isArray(b.kinds)) { const L = [...new Set(b.kinds.slice(0, 30).map(x => String(x || '').trim().slice(0, 20)).filter(Boolean))]; ROOM_KINDS_FIXED.forEach(k => { if (!L.includes(k)) L.push(k); });
    put('방종류 목록', JSON.stringify(L), '방배정 방종류 (관리자가 추가 · 삭제 · 가족방 · 교수방은 늘 있음)'); }
  if (b && Array.isArray(b.types)) { const seen = {}; const L = b.types.slice(0, 40).map(x => ({ no: String(x && x.no || '').trim().slice(0, 10), desc: String(x && x.desc || '').trim().slice(0, 60), color: /^#[0-9a-f]{6}$/i.test(String(x && x.color || '')) ? String(x.color).toLowerCase() : '' })).filter(x => x.no && !seen[x.no] && (seen[x.no] = 1));
    put('방 타입 목록', JSON.stringify(L), '관리자가 넣은 방 타입: 타입번호 · 구성 · 색 (방마다 타입을 고르면 도면 방번호 칸이 그 색)'); }
  if (b && b.pos && typeof b.pos === 'object') { const o = {}; Object.keys(b.pos).slice(0, 800).forEach(k => { const v = b.pos[k]; if (/^[A-Z]{0,2}\d{3,4}$/.test(k) && Array.isArray(v) && v.length === 2 && v.every(n => Number.isInteger(+n) && +n >= 1 && +n <= 40)) o[k] = [+v[0], +v[1]]; });
    put('방 도면 자리', JSON.stringify(o), '간단 도면에서 관리자가 옮긴 방 자리 {방번호: [열, 줄]}'); }
  if (b && b.typeColors) { const o = {}; Object.keys(b.typeColors).slice(0, 40).forEach(k => { if (/^#[0-9a-f]{6}$/i.test(k)) { const v = String(b.typeColors[k] || '').trim().slice(0, 40); if (v) o[k.toLowerCase()] = v; } });
    put('방 타입 색', JSON.stringify(o), '도면 방번호 칸 색 → 방 타입 이름 (배치도 위 범례)'); }
  if (b && b.colors) { const hx = v => /^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : ''; const cl = o => { const r = {}; Object.keys(o || {}).slice(0, 200).forEach(k => { const v = hx(o[k]); if (v) r[String(k).slice(0, 40)] = v; }); return r; };
    put('방 색', JSON.stringify({ mode: b.colors.mode === 'main' ? 'main' : 'kind', kind: cl(b.colors.kind), main: cl(b.colors.main) }), '배치도 배정 칸 색: mode = kind(방종류별) · main(메인별)'); }
  log_('관리자 ' + a.name, '방 공개 설정', (b && b.pubAll ? '일괄 공개 ' + (at || '바로') : '일괄 공개 안 함') + ' · 이름 ' + names.join(', '));
  return roomData(token);
}
/* 11-28 사용자: 방배정에서 교수방에 교수를 넣으면 교수진 「레슨실」 = 그 방번호 (옮기면 새 방 · 빼면 비움)
 * 자동으로 넣은 값은 설정 「레슨실 자동」 {교수: 방번호}에 기록 → 레슨실이 그 값과 다르면 「손으로 적은 값」으로 보고, 화면에서 확인(profOk)한 교수만 덮어씀 */
const nmP_ = s => String(s || '').replace(/\s+/g, '');
function profAutoRooms_() { try { const o = JSON.parse(setting_('레슨실 자동') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (x) { return {}; } }
/** 교수마다 들어가 있는 교수방 목록 · 자동 기록 · 지금 레슨실 */
function profRoomInfo_(over) {
  const P = profs_(), M = {};
  rooms_().forEach(r => { const rr = over && over.no === r.no ? over : r; if (rr.kind !== '교수방') return; (rr.occ || []).forEach(o => { if (o.k !== 'name') return; const p = P.find(q => nmP_(q.name) === nmP_(o.v)); if (p) (M[p.name] = M[p.name] || []).includes(r.no) || M[p.name].push(r.no); }); });
  const auto = profAutoRooms_(), out = {};
  [...new Set(P.map(p => p.name))].forEach(n => { out[n] = { rooms: M[n] || [], auto: auto[n] || '', room: (P.find(p => p.name === n) || {}).room || '' }; });
  return out;
}
function profRoomSync_(who, names, ok, over) {
  const P = profs_(); if (!P.length) return;
  const want = [...new Set((names || []).map(v => (P.find(p => nmP_(p.name) === nmP_(v)) || {}).name).filter(Boolean))]; if (!want.length) return;
  const info = profRoomInfo_(over), auto = profAutoRooms_(), sh = profSheet_(), col = PROF_HEAD.indexOf('레슨실') + 1;
  const rows = rows_(SH.PROF); let n = 0;
  want.forEach(name => {
    const I = info[name] || { rooms: [] }, cur = I.room, a = auto[name] || '', manual = !!cur && cur !== a;
    const target = I.rooms.includes(over.no) && over.kind === '교수방' ? over.no : (I.rooms[0] || '');
    if (target === cur) { if (target) auto[name] = target; else delete auto[name]; return; }
    if (manual && !(target && ok.some(v => nmP_(v) === nmP_(name)))) return;   /* 손으로 적은 값: 확인한 경우만 바꿈 · 빼도 안 지움 */
    rows.filter(r => String(r['이름'] || '').trim() === name).forEach(r => { sh.getRange(r._row, col).setValue(target); n++; });
    if (target) auto[name] = target; else delete auto[name];
  });
  ensureSettings_(); const ss = SpreadsheetApp.getActive().getSheetByName('설정'), cur = rows_('설정').find(x => String(x['항목']) === '레슨실 자동'), v = JSON.stringify(auto);
  if (cur) ss.getRange(cur._row, 2).setValues([[v]]); else ss.appendRow(['레슨실 자동', v, '방배정 교수방에서 자동으로 넣은 교수진 레슨실 (손으로 고치면 그 교수는 자동으로 안 바뀜)']);
  setMemoClear_(); PROF_CACHE = null;
  if (n) log_('관리자 ' + who, '레슨실 자동', want.join(', '));
}
/* ================= 11-29 새 접수 경고 (방배정 · 개인레슨) =================
 * 「배정 완료(기준 잡기)」를 누르면 그때 사람 목록을 시트 「배정기준」에 남김 (종류 room = 참가 중인 사람 · lesson = 학생마다 레슨 횟수)
 * 그 뒤 기준에 없는 사람(새로 들어옴) · 기준에 있었는데 취소한 사람 · 레슨 횟수가 바뀐 사람 = 새 접수
 * 방은 담당자가 「처리 완료」를 눌러야 끝 (종류 roomOk · 키 = 참가자ID|add 또는 |cx) · 레슨은 배정 칸 수로 자동 판단 */
const NRG_SH = '배정기준', NRG_HEAD = ['종류', '키', '값', '일시', '관리자'];
const NRG_LES_T = ['학생', '회원의 악기하는 자녀', '비회원 학생', '해외 학생', MCD_T];
function nrgSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(NRG_SH);
  if (!sh) { sh = ss.insertSheet(NRG_SH); sh.getRange(1, 1, 1, NRG_HEAD.length).setValues([NRG_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), NRG_HEAD.length).setNumberFormat('@'); try { sh.hideSheet(); } catch (x) {} }
  return sh; }
const nrgT_ = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss') : String(v || '');
function nrgState_() {
  const out = { base: { room: null, lesson: null }, snap: { room: {}, lesson: {} }, ok: {}, lcnt: {}, rd: {}, chg: {}, fam: [] };
  rows_(NRG_SH).forEach(r => { const k = String(r['종류'] || ''), key = String(r['키'] || '');
    if (k === 'base' && (key === 'room' || key === 'lesson')) out.base[key] = { at: nrgT_(r['일시']), by: String(r['관리자'] || '') };
    else if (k === 'room' || k === 'lesson') out.snap[k][key] = k === 'lesson' ? +r['값'] || 0 : 1;
    else if (k === 'roomOk') out.ok[key] = { at: nrgT_(r['일시']), by: String(r['관리자'] || '') };
    else if (k === 'chgOk') out.chg[key] = 1;
    else if (k === 'famEv') { try { const o = JSON.parse(String(r['값'] || '')); out.fam.push({ id: key, k: o.k, t: o.t, a: o.a, n: o.n, at: nrgT_(r['일시']), by: String(r['관리자'] || '') }); } catch (e) {} }
    else if (k === 'reqRead') out.rd[key] = { at: nrgT_(r['일시']), by: String(r['관리자'] || '') }; });
  if (!out.base.room) out.snap.room = {}; if (!out.base.lesson) out.snap.lesson = {};
  try { lessons_().forEach(x => out.lcnt[x.pid] = (out.lcnt[x.pid] || 0) + 1); } catch (x) {}
  return out;
}
/** 01-02 사용자: 무료 개인레슨 — 바이올린 · 첼로 7권 이상은 총 2회, 나머지 1회 (유료 추가레슨 · 금액은 그대로) */
function lesFree_(inst, prog) { const m = String(prog || '').match(/^\s*(\d+)\s*권/); return /^(바이올린|첼로)/.test(String(inst || '')) && m && +m[1] >= 7 ? 2 : 1; }
/** 학생 한 명의 개인레슨 횟수 = 기본(lesFree_ · 안 받으면 0) + 추가 (관리자 개인레슨 화면과 같은 셈) */
function nrgReq_(sb, p) { const k = p.id.slice(sb.no.length + 1), i = (sb.form && sb.form.info && sb.form.info[k]) || {}, ty = p.type || i.type || '';
  if (!NRG_LES_T.includes(ty)) return +i.lessons || -1; return (i.noBase ? 0 : lesFree_(p.inst || i.inst, i.prog)) + (+i.lessons || 0); }
/** 기준 잡기: w = room | lesson · keep = 아직 미처리라 계속 새 접수로 남길 것 [{pid, ev}] */
function nrgBase(token, w, keep) {
  const a = adm_(token); if (w !== 'room' && w !== 'lesson') throw new Error('잘못된 요청이에요.'); need_(a, w === 'room' ? 'room' : 'tt');
  const K = {}; (Array.isArray(keep) ? keep : []).slice(0, 3000).forEach(x => { if (x && x.pid) K[String(x.pid)] = String(x.ev || ''); });
  const lock = lock_();
  try {
    const sh = nrgSheet_(), at = stamp_(), old = nrgState_(), subs = loadSubs_(), rows = [];
    subs.forEach(sb => (sb.ppl || []).forEach(p => {
      const live = p.status !== '취소', kp = K[p.id];
      if (w === 'room') { if (live ? kp !== 'add' : kp === 'cx') rows.push(['room', p.id, 1, at, a.name]); }
      else { const req = nrgReq_(sb, p); if (req < 0 && !(p.id in old.snap.lesson)) return;
        if (kp === 'add') return; if (kp === 'chg' || kp === 'cx') { if (p.id in old.snap.lesson) rows.push(['lesson', p.id, old.snap.lesson[p.id], at, a.name]); return; }
        if (live && req > 0) rows.push(['lesson', p.id, req, at, a.name]); }
    }));
    nrgClear_(sh, x => x === w || (x === 'roomOk' && w === 'room') || x === 'base:' + w);
    rows.push(['base', w, '', at, a.name]);
    if (w === 'room') Object.keys(K).forEach(pid => { const key = pid + '|' + K[pid]; if (old.ok[key]) rows.push(['roomOk', key, '처리', old.ok[key].at, old.ok[key].by]); });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, NRG_HEAD.length).setValues(rows.map(r => r.map(String)));
    log_('관리자 ' + a.name, w === 'room' ? '방 배정 완료 기준' : '개인레슨 배정 완료 기준', at + ' · 남긴 미처리 ' + Object.keys(K).length);
  } finally { lock.releaseLock(); }
  return nrgState_();
}
/** 줄 지우기: test(종류) 가 참인 줄 (base 줄은 'base:room' 꼴로 물음) */
function nrgClear_(sh, test) {
  const v = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, NRG_HEAD.length).getValues() : [];
  const keep = v.filter(r => { const k = String(r[0]); return !test(k === 'base' ? 'base:' + r[1] : k); });
  if (v.length) sh.getRange(2, 1, v.length, NRG_HEAD.length).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, NRG_HEAD.length).setValues(keep.map(r => r.map(nrgT_)));
}
function nrgUnbase(token, w) {
  const a = adm_(token); if (w !== 'room' && w !== 'lesson') throw new Error('잘못된 요청이에요.'); need_(a, w === 'room' ? 'room' : 'tt');
  const lock = lock_(); try { nrgClear_(nrgSheet_(), x => x === w || (x === 'roomOk' && w === 'room') || x === 'base:' + w); log_('관리자 ' + a.name, '배정 완료 기준 풂', w); } finally { lock.releaseLock(); }
  return nrgState_();
}
/* 12-27 사용자: 개인레슨 · 방배정 「바뀐 신청 모아 보기」 확인 — w = lesson | room · keys = w|접수번호|일시|글 지문 */
function chgSeen(token, w, keys) {
  const a = adm_(token); if (w !== 'room' && w !== 'lesson') throw new Error('잘못된 요청이에요.'); need_(a, w === 'room' ? 'room' : 'tt');
  const L = [...new Set((Array.isArray(keys) ? keys : []).map(String).filter(k => k.length <= 90 && /^(lesson|room)\|[^|]{3,20}\|[0-9: -]{16,19}\|[a-z0-9]{1,16}$/.test(k) && k.indexOf(w + '|') === 0))].slice(0, 500);
  if (!L.length) throw new Error('확인할 내용이 없어요.');
  const lock = lock_();
  try { const sh = nrgSheet_(), at = stamp_(), had = nrgState_().chg, N = L.filter(k => !had[k]);
    if (N.length) sh.getRange(sh.getLastRow() + 1, 1, N.length, NRG_HEAD.length).setValues(N.map(k => ['chgOk', k, '확인', at, a.name]));
  } finally { lock.releaseLock(); }
  return nrgState_();
}
/** 12-01 사용자: 방배정 › 신청서 방 요청 메모 「읽음」 표시 · 풀기 (keys = 접수번호|글 지문 · 글을 고치면 지문이 바뀌어 다시 안 읽음) */
function reqRead(token, keys, on) {
  const a = adm_(token); need_(a, 'room');
  const L = [...new Set((Array.isArray(keys) ? keys : []).map(String).filter(k => /^[^|]{3,40}\|[a-z0-9]{1,16}$/.test(k)))].slice(0, 500);
  if (!L.length) throw new Error('표시할 요청이 없어요.');
  const lock = lock_();
  try { const sh = nrgSheet_(), at = stamp_();
    const v = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, NRG_HEAD.length).getValues() : [];
    const keep = v.filter(r => !(String(r[0]) === 'reqRead' && L.includes(String(r[1]))));
    if (on) L.forEach(k => keep.push(['reqRead', k, '읽음', at, a.name]));
    if (v.length) sh.getRange(2, 1, v.length, NRG_HEAD.length).clearContent();
    if (keep.length) sh.getRange(2, 1, keep.length, NRG_HEAD.length).setValues(keep.map(r => r.map(nrgT_)));
  } finally { lock.releaseLock(); }
  return nrgState_();
}
/** 방 처리 완료 표시 · 풀기: keys = ['참가자ID|add' …] */
function nrgOk(token, keys, on) {
  const a = adm_(token); need_(a, 'room');
  const L = [...new Set((Array.isArray(keys) ? keys : []).map(String).filter(k => /^[^|]{3,80}\|(add|cx)$/.test(k)))].slice(0, 500);
  if (!L.length) throw new Error('처리할 접수가 없어요.');
  const lock = lock_();
  try { const sh = nrgSheet_(), at = stamp_();
    const v = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, NRG_HEAD.length).getValues() : [];
    const keep = v.filter(r => !(String(r[0]) === 'roomOk' && L.includes(String(r[1]))));
    if (on) L.forEach(k => keep.push(['roomOk', k, '처리', at, a.name]));
    if (v.length) sh.getRange(2, 1, v.length, NRG_HEAD.length).clearContent();
    if (keep.length) sh.getRange(2, 1, keep.length, NRG_HEAD.length).setValues(keep.map(r => r.map(nrgT_)));
    log_('관리자 ' + a.name, on ? '방 처리 완료' : '방 처리 완료 풂', L.join(', ').slice(0, 300));
  } finally { lock.releaseLock(); }
  return nrgState_();
}
function roomData(token) {
  see_(adm_(token), ['room', 'fam']); let open = false; try { open = setting_('시간표 공개') === '예'; } catch (x) {}
  let days = []; try { days = actCfg_().days || []; } catch (x) {}
  const cfg = roomCfg_();
  let nr = null; try { nr = nrgState_(); } catch (x) {}
  return { nr, profRm: profRoomInfo_(), rooms: rooms_().map(r => { const o = Object.assign({}, r); delete o._row; return o; }), kinds: roomKinds_(), kindsFixed: ROOM_KINDS_FIXED, open, days, bund: roomBund_(), cfg: Object.assign({}, cfg, { live: roomPubNow_(cfg) }), layout: [], layoutTabs: [], layoutErr: '' };   /* 11-17: 시트 도면은 안 씀 → 다른 구글 시트를 여는 일(느림)을 뺌 */
}

/* ---------------- 객실배치도 (도면) ----------------
 * 접수 DB 시트에 「배치도 …」로 시작하는 탭을 층마다 하나씩 그림 (예: 배치도 Stay 1F · 배치도 Flex 3F)
 * 관리자 방배정 › 배치도 › 「도면 불러오기」 → 탭마다 칸 크기 · 병합 · 색 · 글자 · 테두리를 읽어 「배치도_데이터」에 저장 (탭 순서 = 층 버튼 순서)
 * 방번호 = S101 · P302 꼴 글자가 든 칸, 그 바로 아래 칸(병합 영역) = 올해 배정이 보이는 칸
 * 도면에 새로 생긴 방은 「방배정」에 줄을 더하고, 도면에서 사라진 방은 지우지 않고 알려 줌 */
const LAYOUT_SH = '배치도_데이터';
const LAYOUT_HEAD = ['탭', '건물', '층', '도면', '방 수', '불러온 일시', '관리자', '원본'];
/* (탭 이름에 「배치도」가 들어 있으면 도면 탭: 배치도 Stay 1F · 객실배치도 · 스테이 2층 배치도 …) */
const ROOM_NO_RX = /^([A-Z]{1,2}\d{3,4})(?![0-9])/;
/** 도면을 그린 스프레드시트: 설정 「배치도 시트」(주소나 ID) · 비우면 이 접수 DB 시트 */
function layoutSrcId_() { const v = String(setting_('배치도 시트') || '').trim(); const m = v.match(/\/d\/([a-zA-Z0-9_-]{20,})/) || v.match(/^([a-zA-Z0-9_-]{20,})$/); return m ? m[1] : ''; }
/** 주소에 gid(탭 번호)가 있으면 그 탭 하나만 읽음 */
function layoutGids_() { return [...String(setting_('배치도 시트') || '').matchAll(/[#&?]gid=(\d+)/g)].map(m => m[1]).filter((v, i, a) => a.indexOf(v) === i); }   /* 11-17: 층마다 주소 한 줄 (줄마다 gid) */
function layoutGid_() { return layoutGids_().join(','); }
function layoutSS_() { const id = layoutSrcId_(); return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive(); }
const isLayoutTab_ = n => n !== LAYOUT_SH && (/배치도/.test(n) || /(stay|flex|plex|스테이|플렉스)\s*\d+\s*(f|층)/i.test(n));
function layoutTabs_(fresh) {
  const C = CacheService.getScriptCache(), key = 'lytabs_' + (layoutSrcId_() || 'here') + '_' + layoutGid_();
  if (!fresh) { const v = C.get(key); if (v) try { return JSON.parse(v); } catch (x) {} }
  const gids = layoutGids_();
  let L = []; try { const SH_ = layoutSS_().getSheets(); L = gids.length ? gids.map(g => SH_.find(s => String(s.getSheetId()) === g)).filter(Boolean).map(s => s.getName()) : SH_.filter(s => { try { return !s.isSheetHidden(); } catch (x) { return true; } }).map(s => s.getName()).filter(isLayoutTab_); /* 숨긴 탭은 안 읽음 */ } catch (x) { return { err: '도면 시트를 열지 못했어요 · 주소와 공유(관리자 계정에 보기 권한)를 확인해 주세요.' }; }
  C.put(key, JSON.stringify(L), 600); return L;
}
function layout_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(LAYOUT_SH); if (!sh) return [];
  const T = layoutTabs_(), tabs = Array.isArray(T) ? T : [], src = layoutSrcId_() || 'here';
  return rows_(LAYOUT_SH).filter(r => r['탭'] && String(r['원본'] || 'here') === src && (!Array.isArray(T) || tabs.includes(String(r['탭'])))).map(r => { try { return Object.assign(JSON.parse(String(r['도면'])), { tab: String(r['탭']), bld: bldName_(r['건물']), fl: String(r['층']), at: String(r['불러온 일시'] || '') }); } catch (x) { return null; } })
    .filter(Boolean).sort((a, b) => tabs.indexOf(a.tab) - tabs.indexOf(b.tab));
}
/** 건물 정식 이름 (11-17): Stay Tower · Plex Tower */
function bldName_(b) { const v = String(b || '').trim(); return /stay|스테이/i.test(v) ? 'Stay Tower' : /flex|plex|플렉스/i.test(v) ? 'Plex Tower' : v; }
function bldOf_(tab, nos) { const t = tab.replace(/^.*배치도\s*/, '').replace(/\s*\d+\s*F\b.*$/i, '').trim();
  if (/^stay/i.test(t) || /스테이/.test(tab)) return 'Stay Tower'; if (/^(flex|plex)/i.test(t) || /플렉스/.test(tab)) return 'Plex Tower';
  const p = (nos || []).map(n => n[0]); const S_ = p.filter(x => x === 'S').length, P_ = p.filter(x => x === 'P').length;
  return S_ || P_ ? (S_ >= P_ ? 'Stay Tower' : 'Plex Tower') : (t || '건물'); }
/** 탭 하나 읽기 → { cw, rh, cells: [[r, c, rs, cs, 글, 바탕, 글자색, 굵게, 크기, 테두리(위오아왼 0/1/2/3), 가로, 세로]], rooms: {방번호: [r, c, [아래 칸 r, c]]} } */
function layoutRead_(sh) {
  const lr = Math.min(Math.max(sh.getLastRow(), 1), 120), lc = Math.min(Math.max(sh.getLastColumn(), 1), 80);
  const rg = sh.getRange(1, 1, lr, lc);
  const V = rg.getDisplayValues(), BG = rg.getBackgrounds(), FC = rg.getFontColors(), FW = rg.getFontWeights(), FS = rg.getFontSizes(), HA = rg.getHorizontalAlignments(), VA = rg.getVerticalAlignments();
  const M = rg.getMergedRanges().map(m => [m.getRow() - 1, m.getColumn() - 1, m.getNumRows(), m.getNumColumns()]);
  const anchor = {}, cover = {}; M.forEach(([r, c, rs, cs]) => { anchor[r + ',' + c] = [rs, cs]; for (let i = r; i < r + rs; i++) for (let j = c; j < c + cs; j++) if (i !== r || j !== c) cover[i + ',' + j] = 1; });
  // 실제로 그린 범위 (글 · 색 · 병합이 있는 곳)
  let R1 = 0, C1 = 0; const white = x => !x || /^#ffffff$/i.test(x);
  for (let i = 0; i < lr; i++) for (let j = 0; j < lc; j++) if (V[i][j] !== '' || !white(BG[i][j]) || anchor[i + ',' + j]) { R1 = Math.max(R1, i + 1); C1 = Math.max(C1, j + 1); }
  M.forEach(([r, c, rs, cs]) => { R1 = Math.max(R1, r + rs); C1 = Math.max(C1, c + cs); });
  R1 = Math.min(lr, R1 + 1); C1 = Math.min(lc, C1 + 1);
  const bw = st => { const s = String(st || ''); return !s || /NONE/.test(s) ? '0' : /THICK|DOUBLE/.test(s) ? '3' : /MEDIUM/.test(s) ? '2' : '1'; };
  let canB = true; const bd = (i, j) => { if (!canB) return null; try { const b = sh.getRange(i + 1, j + 1).getBorder(); if (!b) return '0000'; const one = x => { try { return x ? bw(x.getBorderStyle()) : '0'; } catch (e) { return '0'; } }; return one(b.getTop()) + one(b.getRight()) + one(b.getBottom()) + one(b.getLeft()); } catch (e) { canB = false; return null; } };
  const cells = [];
  for (let i = 0; i < R1; i++) for (let j = 0; j < C1; j++) {
    if (cover[i + ',' + j]) continue;
    const a = anchor[i + ',' + j] || [1, 1], has = V[i][j] !== '' || !white(BG[i][j]) || anchor[i + ',' + j];
    let b = bd(i, j); if (b == null) b = has ? '1111' : '0000';
    if (!has && b === '0000') continue;
    const ha = String(HA[i][j] || ''), va = String(VA[i][j] || '');
    cells.push([i, j, a[0], a[1], V[i][j], white(BG[i][j]) ? '' : BG[i][j], FC[i][j] || '', FW[i][j] === 'bold' ? 1 : 0, +FS[i][j] || 10, b, /center/.test(ha) ? 'C' : /right/.test(ha) ? 'R' : 'L', /top/.test(va) ? 'T' : /bottom/.test(va) ? 'B' : 'M']);
  }
  const rooms = {};
  cells.forEach(x => { const m = String(x[4]).trim().match(ROOM_NO_RX); if (!m) return; const below = x[0] + x[2];
    const lab = cells.find(y => y[0] === below && y[1] === x[1] && !ROOM_NO_RX.test(String(y[4]).trim())); rooms[m[1]] = [x[0], x[1], lab ? [lab[0], lab[1]] : (below < R1 ? [below, x[1]] : null)]; });
  // 아래 칸이 비어 있어 cells에 없으면 빈 칸으로 넣어 줌 (배정이 보일 자리)
  Object.values(rooms).forEach(v => { if (v[2] && !cells.some(y => y[0] === v[2][0] && y[1] === v[2][1])) cells.push([v[2][0], v[2][1], 1, 1, '', '', '', 0, 10, '1111', 'C', 'M']); });
  const cw = [], rh = []; for (let j = 0; j < C1; j++) cw.push(sh.getColumnWidth(j + 1)); for (let i = 0; i < R1; i++) rh.push(sh.getRowHeight(i + 1));
  return { cw, rh, cells, rooms, borders: canB ? 'sheet' : 'guess' };
}
/** 도면 불러오기 (탭 하나씩 — 클라이언트가 탭마다 부름) */
function layoutImport(token, tab) {
  const a = adm_(token); need_(a, 'room');
  const ss = SpreadsheetApp.getActive(); let src; try { src = layoutSS_(); } catch (x) { throw new Error('도면 시트를 열지 못했어요 · 주소와 공유를 확인해 주세요.'); }
  const sh = src.getSheetByName(String(tab || ''));
  if (!sh || !(isLayoutTab_(sh.getName()) || layoutGids_().includes(String(sh.getSheetId())))) throw new Error('도면 탭을 찾지 못했어요: ' + tab);
  const L = layoutRead_(sh), name = sh.getName(); const nos = Object.keys(L.rooms), bld = bldOf_(name, nos);
  const flm = name.match(/(\d+)\s*F\b/i) || name.match(/(\d+)\s*층/);
  const fl = flm ? flm[1] + 'F' : (nos[0] ? nos[0].replace(/^[A-Z]+/, '').slice(0, -2) + 'F' : '');
  const lock = lock_();
  let added = [], missing = [];
  try {
    let ls = ss.getSheetByName(LAYOUT_SH); if (!ls) { ls = ss.insertSheet(LAYOUT_SH); ls.appendRow(LAYOUT_HEAD); try { ls.hideSheet(); } catch (x) {} }
    const json = JSON.stringify({ cw: L.cw, rh: L.rh, cells: L.cells, rooms: L.rooms, borders: L.borders });
    if (json.length > 49000) throw new Error(name + ' 도면이 너무 커요. 쓰지 않는 칸을 지우거나 층을 나눠 주세요.');
    ensureHead_(LAYOUT_SH, LAYOUT_HEAD); const srcKey = layoutSrcId_() || 'here';
    const ex = rows_(LAYOUT_SH).find(r => String(r['탭']) === name && String(r['원본'] || 'here') === srcKey), row = [name, bld, fl, json, nos.length, stamp_(), a.name, srcKey];
    if (ex) ls.getRange(ex._row, 1, 1, LAYOUT_HEAD.length).setValues([row]); else ls.appendRow(row);
    // 방 목록 맞추기
    const rs = roomSheet_(), have = rooms_(), H = ROOM_HEAD.length;
    added = nos.filter(n => !have.some(r => r.no === n));
    if (added.length) rs.getRange(rs.getLastRow() + 1, 1, added.length, H).setValues(added.map(n => [n, bld, fl, '', 6].concat(Array(H - 5).fill(''))));
    missing = have.filter(r => r.bld === bld && r.fl === fl && !nos.includes(r.no)).map(r => ({ no: r.no, used: r.occ.length > 0 }));
    log_('관리자 ' + a.name, '도면 불러오기', name + ' · 방 ' + nos.length + (added.length ? ' · 새 방 ' + added.join(',') : ''));
  } finally { lock.releaseLock(); }
  return { ok: true, tab: name, rooms: nos.length, added, missing, borders: L.borders };
}
/** 방 타입 색 바꾸기 (11-17): from 색 방번호 칸을 모두 to 색으로 — 불러온 도면 · 타입 이름 · (되면) 원본 도면 시트 칸도 같이 */
function layoutRecolor(token, from, to) {
  const a = adm_(token); need_(a, 'room');
  const f = String(from || '').toLowerCase(), t = String(to || '').toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(f) || !/^#[0-9a-f]{6}$/.test(t)) throw new Error('색을 확인해 주세요.');
  if (f === t) return roomData(token);
  const lock = lock_(); let n = 0, sheetOk = true;
  try {
    const ls = SpreadsheetApp.getActive().getSheetByName(LAYOUT_SH); if (!ls) throw new Error('먼저 도면을 불러와 주세요.');
    const srcKey = layoutSrcId_() || 'here'; let src = null; try { src = layoutSS_(); } catch (x) { sheetOk = false; }
    rows_(LAYOUT_SH).filter(r => r['탭'] && String(r['원본'] || 'here') === srcKey).forEach(r => {
      let L; try { L = JSON.parse(String(r['도면'])); } catch (x) { return; }
      const hit = [];
      Object.values(L.rooms || {}).forEach(v => { const c = (L.cells || []).find(x => x[0] === v[0] && x[1] === v[1]); if (c && String(c[5] || '').toLowerCase() === f) { c[5] = t; hit.push(c); } });
      if (!hit.length) return; n += hit.length;
      ls.getRange(r._row, 4).setValue(JSON.stringify(L));
      if (src && sheetOk) { try { const sh = src.getSheetByName(String(r['탭'])); if (sh) hit.forEach(c => sh.getRange(c[0] + 1, c[1] + 1, c[2] || 1, c[3] || 1).setBackground(t)); } catch (x) { sheetOk = false; } }
    });
    const sh = SpreadsheetApp.getActive().getSheetByName('설정'), rr = rows_('설정').find(x => String(x['항목']) === '방 타입 색');
    if (rr) { let o = {}; try { o = JSON.parse(String(rr['값'] || '{}')); } catch (x) {} if (o[f] && !o[t]) { o[t] = o[f]; } delete o[f]; sh.getRange(rr._row, 2).setValue(JSON.stringify(o)); }
    log_('관리자 ' + a.name, '방 타입 색 바꿈', f + ' → ' + t + ' · 방 ' + n + (sheetOk ? '' : ' (원본 시트는 못 바꿈)'));
  } finally { lock.releaseLock(); }
  return Object.assign(roomData(token), { recolored: n, sheetOk });
}
/** 방 타입 일괄 저장 (11-17): {방번호: 타입번호('' = 없음)} */
function roomTypesSave(token, map) {
  const a = adm_(token); need_(a, 'room');
  const M = map && typeof map === 'object' ? map : {}, keys = Object.keys(M).slice(0, 600);
  const lock = lock_(); let n = 0;
  try {
    const sh = roomSheet_(), L = rooms_(), col = ROOM_HEAD.indexOf('타입') + 1;
    const last = sh.getLastRow(); if (last < 2) return roomData(token);
    const rg = sh.getRange(2, col, last - 1, 1), V = rg.getValues();   /* 한 번에 읽고 한 번에 씀 (방마다 쓰면 느려서 시간 초과) */
    keys.forEach(k => { const r = L.find(x => x.no === k); if (!r || r._row < 2 || r._row > last) return; V[r._row - 2][0] = String(M[k] || '').trim().slice(0, 10); n++; });
    rg.setValues(V);
    log_('관리자 ' + a.name, '방 타입 일괄 저장', n + '곳');
  } finally { lock.releaseLock(); }
  return roomData(token);
}
/** 방 호수 직접 넣기 (11-17): 건물 · 층 · 호수 여럿 → 방배정 시트에 줄 더함 (이미 있으면 건너뜀) */
function roomAddMany(token, bld, fl, nos) {
  const a = adm_(token); need_(a, 'room');
  const B = bldName_(String(bld || '').trim().slice(0, 30)), F = String(fl || '').trim().slice(0, 6);
  if (!B || !F) throw new Error('건물과 층을 넣어 주세요.');
  const L = [...new Set((Array.isArray(nos) ? nos : []).map(x => String(x || '').trim().toUpperCase()).filter(Boolean))].slice(0, 80);
  const bad = L.filter(x => !/^[A-Z]{0,2}\d{3,4}$/.test(x)); if (bad.length) throw new Error('호수 모양을 확인해 주세요: ' + bad.join(', ') + ' (예: S401)');
  const lock = lock_(); let added = [];
  try {
    const rs = roomSheet_(), have = rooms_().map(r => r.no), H = ROOM_HEAD.length;
    added = L.filter(n => !have.includes(n));
    if (added.length) rs.getRange(rs.getLastRow() + 1, 1, added.length, H).setValues(added.map(n => [n, B, F, '', 6].concat(Array(H - 5).fill(''))));
    log_('관리자 ' + a.name, '방 호수 넣기', B + ' ' + F + ' · ' + added.join(','));
  } finally { lock.releaseLock(); }
  return Object.assign(roomData(token), { added: added.length, skipped: L.length - added.length });
}
/** 방번호를 바꿨을 때: from 방의 배정을 to(빈 방)로 옮김 */
function roomMove(token, from, to) {
  const a = adm_(token); need_(a, 'room');
  const lock = lock_();
  try {
    const sh = roomSheet_(), L = rooms_(), f = L.find(r => r.no === String(from)), t = L.find(r => r.no === String(to));
    if (!f || !t) throw new Error('방을 찾지 못했어요.'); if (t.occ.length) throw new Error(t.no + ' 방에 이미 배정이 있어요. 먼저 비워 주세요.');
    const H = ROOM_HEAD, fr = sh.getRange(f._row, 1, 1, H.length).getValues()[0], tr = sh.getRange(t._row, 1, 1, H.length).getValues()[0];
    const keep = ['방번호', '건물', '층', '타입', '정원', '평수', '침대', '방 특징'];
    const nr = H.map((h, i) => keep.includes(h) ? tr[i] : h === '고친 일시' ? stamp_() : h === '관리자' ? a.name : fr[i]);
    const er = H.map((h, i) => keep.includes(h) ? fr[i] : h === '고친 일시' ? stamp_() : h === '관리자' ? a.name : '');
    sh.getRange(t._row, 1, 1, H.length).setValues([nr]); sh.getRange(f._row, 1, 1, H.length).setValues([er]);
    log_('관리자 ' + a.name, '방 배정 옮김', f.no + ' → ' + t.no);
  } finally { lock.releaseLock(); }
  return roomData(token);
}
/** 방 하나 저장: 배정 목록(occ)이 비면 방을 비움 · 날짜마다 인원 합계가 정원을 넘으면 막음 */
/* 12-09 사용자: 방 묶음 — 접수 확인(학원별)에서 가족방 밖 사람을 골라 한 방 후보로 묶어 둠 → 방배정에서 후보로 골라 넣음. 설정 「방 묶음」 JSON */
function roomBund_() { let L = []; try { L = JSON.parse(setting_('방 묶음') || '[]'); } catch (x) {} return Array.isArray(L) ? L : []; }
function roomBundOut_(L) { let R = []; try { R = rooms_(); } catch (x) {} return L.map(b => Object.assign({}, b, { rooms: R.filter(r => (r.occ || []).some(o => o.no === 'B:' + b.id)).map(r => ({ no: r.no, names: r.occ.filter(o => o.no === 'B:' + b.id).map(o => o.v) })) })); }
function roomBund(token) { see_(adm_(token), ['subs', 'room']); return roomBundOut_(roomBund_()); }
function roomBundSave(token, op) {
  const a = adm_(token); need_(a, ['subs', 'room']);
  const t = (s, n) => String(s == null ? '' : s).trim().slice(0, n || 40);
  const lock = lock_();
  try {
    setMemoClear_(); let L = roomBund_();
    const pp = A => (Array.isArray(A) ? A : []).slice(0, 12).map(p => ({ id: t(p.id, 60), name: t(p.name, 30), ty: t(p.ty, 20), sx: t(p.sx, 2) })).filter(p => p.id);
    if (op && op.del) L = L.filter(b => b.id !== t(op.del, 20));
    else if (op && op.upd) {
      const b = L.find(y => y.id === t(op.upd.id, 20)); if (!b) throw new Error('묶음을 찾지 못했어요 · 새로 불러와 주세요.');
      if (op.upd.name !== undefined) b.name = t(op.upd.name, 30) || b.name;
      if (op.upd.ppl !== undefined) { const P = pp(op.upd.ppl), used = {}; L.forEach(y => { if (y !== b) (y.pids || []).forEach(p => { used[p] = y.name; }); });
        const dup = P.filter(p => used[p.id]); if (dup.length) throw new Error(dup.map(p => p.name).join(', ') + ' 은(는) 이미 「' + used[dup[0].id] + '」 묶음에 있어요.');
        if (!P.length) L = L.filter(y => y !== b); else { b.ppl = P; b.pids = P.map(p => p.id); } }
      b.at = stamp_(); b.by = a.name;
    }
    else if (op && op.add) {
      const x = op.add, used = {}; L.forEach(b => (b.pids || []).forEach(p => { used[p] = b.name; }));
      const P = pp(x.ppl);
      if (!P.length) throw new Error('묶을 사람을 골라 주세요.');
      const dup = P.filter(p => used[p.id]); if (dup.length) throw new Error(dup.map(p => p.name).join(', ') + ' 은(는) 이미 「' + used[dup[0].id] + '」 묶음에 있어요.');
      const acad = t(x.acad, 40); let id = 'b' + Date.now().toString(36); while (L.some(b => b.id === id)) id += 'x';
      const nth = L.filter(b => b.acad === acad).length + 1;
      L.push({ id, acad, name: t(x.name, 30) || (acad.replace(/스즈키/g, '').trim() || acad) + ' 묶음 ' + nth, pids: P.map(p => p.id), ppl: P, at: stamp_(), by: a.name });
    } else throw new Error('바꿀 내용이 없어요.');
    ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정');
    const r = rows_('설정').find(y => String(y['항목']) === '방 묶음'), v = JSON.stringify(L);
    if (r) sh.getRange(r._row, 2).setValues([[v]]); else sh.appendRow(['방 묶음', v, '접수 확인에서 만든 방 묶음 (방배정 후보)']);
    setMemoClear_(); log_('관리자 ' + a.name, '방 묶음', op.del ? '지움 ' + op.del : op.upd ? '고침 ' + op.upd.id : '만듦 ' + L[L.length - 1].name + ' ' + L[L.length - 1].ppl.length + '명');
    return roomBundOut_(L);
  } finally { lock.releaseLock(); }
}
/* 12-24 사용자: 방 요청 글을 묶음으로 정리 (같은 층 · 같은 방 · 방 조건) — 방배정 화면이 지켜짐 / 아직 / 어긋남을 셈. 이름이 들어가므로 깃허브가 아니라 「설정」 시트에만 저장 */
function roomWish_() { let L = []; try { L = JSON.parse(setting_('방 요청 묶음') || '[]'); } catch (x) {} return Array.isArray(L) ? L : []; }
function roomWish(token) { see_(adm_(token), ['room']); return roomWish_(); }
function roomWishSave(token, op) {
  const a = adm_(token); need_(a, 'room'); op = op || {};
  const t = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
  const cl = x => ({ k: ['near', 'same', 'room'].includes(x.k) ? x.k : 'near', t: t(x.t, 60), m: (Array.isArray(x.m) ? x.m : []).slice(0, 40).map(m => ({ k: m && m.k === 'acad' ? 'acad' : 'p', v: t(m && m.v, 60), n: t(m && m.n, 40) })).filter(m => m.v), bed: !!x.bed, ond: !!x.ond, tw: ['Stay', 'Plex'].includes(x.tw) ? x.tw : '', memo: t(x.memo, 300), q: t(x.q, 200), ok: !!x.ok });
  const lock = lock_();
  try {
    setMemoClear_(); let L = roomWish_(), did = '';
    if (op.del) { const n0 = L.length; L = L.filter(w => w.id !== String(op.del)); if (L.length === n0) throw new Error('요청 묶음을 찾지 못했어요 · 새로 불러와 주세요.'); did = '지움'; }
    else if (op.upd) { const i = L.findIndex(w => w.id === String(op.upd.id)); if (i < 0) throw new Error('요청 묶음을 찾지 못했어요 · 새로 불러와 주세요.'); L[i] = Object.assign(cl(Object.assign({}, L[i], op.upd)), { id: L[i].id, at: stamp_(), by: a.name }); if (!L[i].m.length) throw new Error('학원이나 사람을 넣어 주세요.'); did = '고침 ' + L[i].t; }
    else if (op.add) { const A = [].concat(op.add).slice(0, 60).map(cl).filter(w => w.m.length); if (!A.length) throw new Error('학원이나 사람을 넣어 주세요.'); if (L.length + A.length > 200) throw new Error('요청 묶음은 200개까지예요.');
      const base = Date.now().toString(36); A.forEach((w, i) => { let id = 'w' + base + i.toString(36); while (L.some(y => y.id === id)) id += 'x'; L.push(Object.assign(w, { id, at: stamp_(), by: a.name })); }); did = '만듦 ' + A.length + '개'; }
    else throw new Error('바꿀 내용이 없어요.');
    ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정');
    const r = rows_('설정').find(y => String(y['항목']) === '방 요청 묶음'), v = JSON.stringify(L);
    if (r) sh.getRange(r._row, 2).setValues([[v]]); else sh.appendRow(['방 요청 묶음', v, '방배정 › 방 요청 글에서 정리한 요청 묶음']);
    setMemoClear_(); log_('관리자 ' + a.name, '방 요청 묶음', did);
    return L;
  } finally { lock.releaseLock(); }
}
function roomSave(token, x) {
  const a = adm_(token); need_(a, 'room');
  const t = (s, n) => String(s == null ? '' : s).trim().slice(0, n || 60);
  const n = v => Math.max(0, Math.min(30, Math.floor(+v || 0)));
  const lock = lock_();
  try {
    const sh = roomSheet_(); const r = rooms_().find(y => y.no === t(x.no, 10));
    if (!r) throw new Error('방을 찾지 못했어요: ' + x.no);
    let kind = t(x.kind, 20).replace(/^\d인가족방$/, '가족방'); if (kind && !roomKinds_().includes(kind)) throw new Error('방종류를 골라 주세요.');
    let nd = 0; try { nd = (actCfg_().days || []).length; } catch (e) {}
    const dl = L => [...new Set((Array.isArray(L) ? L : []).map(Number).filter(d => d >= 0 && d < Math.max(nd, 1) && Number.isInteger(d)))].sort((p, q) => p - q);
    if ((!Array.isArray(x.occ) || !x.occ.length) && (x.main || x.prof || x.sub)) x.occ = roomOcc_({ main: t(x.main, 40), mn: +x.mn || 0, sub: t(x.sub, 40), sn: +x.sn || 0, prof: t(x.prof, 40) });   // 예전 방식(메인 · 보조 · 교수)으로 보낸 것
    const occ = (Array.isArray(x.occ) ? x.occ : []).slice(0, 12).map(o => Object.assign({ k: ['acad', 'grp', 'name', 'fam'].includes(o.k) ? o.k : 'name', v: t(o.v, 40), n: n(o.n), a: t(o.a, 40), days: dl(o.days), tm: t(o.tm, 30), no: t(o.no, 20) }, Array.isArray(o.names) && o.names.length ? { names: o.names.slice(0, 10).map(y => t(y, 30)) } : {})).filter(o => o.v);
    const days = dl(x.days), cap = n(x.cap) || r.cap, clear = !occ.length;
    if (occ.some(o => o.k === 'fam') && occ.some(o => o.k !== 'fam') && !(() => { const B = {}; famRooms_().forEach(q => { if (q.kind === '묶음') B[q.id] = 1; }); return occ.every(o => o.k !== 'fam' || B[o.no]); })()) /* 01-02 사용자: 묶음방에는 다른 학원 · 사람도 같이 */ throw new Error(r.no + ' 방: 가족방에는 학원 · 사람 · 이름을 같이 넣을 수 없어요.');
    if (occ.some(o => o.k === 'fam')) kind = '가족방'; /* 가족을 넣은 방은 방종류 = 가족방 */
    const all = nd ? [...Array(nd).keys()] : [0], use = days.length ? days : all;
    use.forEach(d => { const sum = occ.filter(o => !o.days.length || o.days.includes(d)).reduce((s2, o) => s2 + o.n, 0); if (sum > cap) throw new Error(`${r.no} 방: ${d + 1}번째 날 인원 ${sum}명이 정원 ${cap}명보다 많아요.`); });
    const pqOld = r.kind === '교수방' ? r.occ.filter(o => o.k === 'name').map(o => o.v) : [];   /* 11-28 교수방 → 교수진 레슨실 */
    const m = occ[0] || {}, sub = occ.slice(1).find(o => o.k === 'acad' || o.k === 'grp'), pr = occ.find(o => o.k === 'name' && kind === '교수방');
    const row = [r.no, r.bld, r.fl, x.type !== undefined ? t(x.type, 10) : r.type, cap, clear ? '' : kind, clear ? '' : (m.v || ''), clear ? '' : m.n, clear ? '' : (sub ? sub.v : ''), clear ? '' : (sub ? sub.n : ''), clear ? '' : t(x.pw, 40), clear ? '' : (pr ? pr.v : ''), t(x.memo, 200), stamp_(), a.name,
      clear ? '' : JSON.stringify(occ), days.length && days.length < all.length ? days.join(',') : '', x.pub && !clear ? '예' : '', /^#[0-9a-f]{6}$/i.test(String(x.color || '')) && !clear ? String(x.color) : '', t(x.size, 12), x.beds === '' || x.beds == null ? '' : n(x.beds), t(x.feat, 40), clear ? '' : (x.lead !== undefined ? t(x.lead, 30) : (r.lead || ''))];
    sh.getRange(r._row, 1, 1, ROOM_HEAD.length).setValues([row]);
    try { profRoomSync_(a.name, pqOld.concat(!clear && kind === '교수방' ? occ.filter(o => o.k === 'name').map(o => o.v) : []), Array.isArray(x.profOk) ? x.profOk.map(String) : [], { no: r.no, kind: clear ? '' : kind, occ: clear ? [] : occ }); } catch (e) { log_('시스템', '레슨실 맞추기 실패', String(e)); }
    log_('관리자 ' + a.name, clear ? '방 비움' : '방 배정', r.no + (clear ? '' : ' · ' + occ.map(o => o.v + ' ' + o.n).join(', ') + ' ' + kind));
  } finally { lock.releaseLock(); }
  return roomData(token);
}
/** 선생님 「내 시간표」에 보일 우리 학원 방 */
function myRooms_(u) {
  try {
    const cfg = roomCfg_(), live = roomPubNow_(cfg); let days = []; try { days = actCfg_().days || []; } catch (x) {}
    const nm = s => String(s || '').replace(/\s+/g, '');
    const mine = o => (o.k === 'acad' || o.k === 'fam') && u.acads.includes(o.a || o.v) || (o.k === 'name' && nm(o.v) === nm(u.name)) || (o.k === 'fam' && (o.names || []).some(v => nm(v) === nm(u.name))) || (o.k === 'acad' && u.acads.includes(o.v));   /* 01-02 묶음방에 든 다른 학원 선생님도 자기 방이 보이게 */
    return rooms_().filter(r => (live || r.pub) && r.occ.some(mine)).map(r => ({ no: r.no, bld: r.bld, fl: r.fl, type: r.type, kind: r.kind, pw: r.pw,
      days: (r.days.length ? r.days : days.map((_, i) => i)).map(d => days[d] || (d + 1) + '일'),
      occ: r.occ.map(o => ({ v: mine(o) ? o.v : (o.k === 'name' ? '다른 분' : o.v), n: o.n, mine: !!mine(o), days: o.days.map(d => days[d] || (d + 1) + '일'), tm: o.tm })),
      main: r.main, sub: r.sub, mn: r.mn, sn: r.sn, prof: r.prof }));
  } catch (x) { return []; }
}

/* ================= 오후음악회 연주 순서 · 리허설 =================
 * 「일정설정」 concerts = [{id, name, d, cs(공연 시작), rs(리허설 시작), room(리허설 장소), min(1인 리허설 분)}], conorder = {공연id: [참가자ID…]}, conrev
 * 「음악회순서」: 보기용 (공연 · 순서 · 리허설 · 이름 · 학원 · 악기 · 진도 · 곡) — 저장할 때마다 새로 씀 */
const CON_HEAD = ['공연', '날짜', '공연 시작', '순서', '리허설', '리허설 장소', '참가자ID', '이름', '학원', '악기', '진도', '곡', '무대', '시간(분)', '연주 시작'];   /* 11-28 뒤 3칸: 함께 연주 무대 번호 · 무대 시간 · 연주 시작 */
/* ---------------- 음원 제출 · 심사 (11-04) ----------------
 * 신청자: 「내 접수」에서 음원 주소를 추가만 함(고치기 · 지우기 없음), 음악회마다 「음원 받기」가 켜져 있고 마감일까지.
 * 관리자(스케줄관리 › 음원 심사): 주소를 눌러 듣고 승인 · 비승인 · 보류. 결과는 「결과 공개」를 켠 음악회만 신청자에게 보임(그 전엔 「심사 중」).
 * 접수 때 넣은 주소(form.info.video)는 시트에 없으면 「접수 때 넣은 주소」로 같이 보여 주고, 심사하면 그때 시트에 줄이 생김. */
const AUD = '음원';
const AUD_HEAD = ['음원ID', '제출일시', '접수번호', '참가자ID', '이름', '학원', '음악회', '주소', '제출자', '상태', '심사자', '심사일', '메모', '학생ID', '작곡가', '곡명', '악기', '소요시간', '전달', '무대'];   /* 12-04 「무대」 = 승인 때 이브닝 1 · 이브닝 2 · 기타 */   /* 12-01 「전달」 = 비승인 사유 (접수한 선생님에게 바로 보임) */   /* 11-25 소요시간(분) · 뒤 4칸 = 접수 전 「음원 먼저 내기」 (11-12) */
/* 음악회 목록은 캠프 설정 cons (11-12) */
const AUD_ST = ['심사 전', '승인', '비승인', '보류'];
const audFix_ = u => { u = String(u == null ? '' : u).trim(); return /^((((www|m|music)\.)?(youtube\.com|youtu\.be)|(drive|docs)\.google\.com)\/)/i.test(u) ? 'https:' + '//' + u : u; };   /* 12-02 사용자: https 없이 붙여 넣은 유튜브 · 드라이브 주소도 받음 → 앞에 https 붙임 */
const audUrlOk_ = u => /^https?:\/\/(((www|m|music)\.)?(youtube\.com|youtu\.be)|(drive|docs)\.google\.com)\/\S+$/i.test(u) && u.length <= 500;   /* 11-29 사용자: 음원은 유튜브 · 구글 드라이브 주소만 */
function audCfg_() {
  const c = camp_(), A = c.aud || {}, pub = String(setting_('음원 결과 공개') || '').split(',').map(x => x.trim()).filter(Boolean), o = {};
  const lastDay = c.base && c.base.start ? (() => { const d = new Date(c.base.start + 'T00:00:00'); d.setDate(d.getDate() - 1); return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); })() : '';
  const shut = preShut_(c);
  camp_().cons.forEach(k => { const x = /오후/.test(k) ? {} : (A[k] || {}); o[k] = { on: !!x.on,   /* 오후 음악회는 음원 없음 (11-16) */ pre: false && !!x.on && !!x.pre && !shut,   /* 11-29 23:32 사용자: 「음원 먼저 내기」 없앰 (12/1 접수 때 신청서에서만 냄) · 이미 먼저 낸 줄은 접수 때 그대로 이어짐 */ due: x.due || '', end: x.due || lastDay, redue: x.redue || '', reShut: !!x.redue && today_() > x.redue, pub: pub.includes(k) }; });
  return o;
}
/** 11-29 캠프 접수 시작일(base.open, 없으면 1차 시작)이 되면 true — 「음원 먼저 내기」 닫고 낸 음원 잠금 */
function preShut_(c) { c = c || camp_(); const o = String((c.base || {}).open || ((c.rounds || [])[0] || {}).from || ''); return /^\d{4}-\d{2}-\d{2}$/.test(o) && today_() >= o; }
function audRows_() {
  return rows_(AUD).filter(r => r['음원ID']).map(r => ({ id: String(r['음원ID']), at: dstr_(r['제출일시']).slice(0, 16) || String(r['제출일시']).slice(0, 16), no: String(r['접수번호']), pid: String(r['참가자ID']),
    name: String(r['이름']), acad: String(r['학원']), con: String(r['음악회']), url: String(r['주소']).replace(/^'/, '').trim(), by: String(r['제출자']), st: String(r['상태'] || '심사 전'),
    rv: String(r['심사자'] || ''), rd: dstr_(r['심사일']), memo: String(r['메모'] || ''), sid: String(r['학생ID'] || ''), comp: String(r['작곡가'] || ''), title: String(r['곡명'] || ''), rinst: String(r['악기'] || ''), dur: String(r['소요시간'] || ''), fb: String(r['전달'] || ''), stage: String(r['무대'] || ''), _row: r._row }));
}
/** 접수 → 음원 목록 (시트 줄 + 접수 때 넣은 주소). 정상 참가자 · 받는 음악회만 */
/** 12-01 사용자: 음원 심사에 연주시간 — 신청 때 넣은 소요시간(분) → 없으면 곡목록 「시간(분)」 */
function audDur_(d, i) { const n = parseInt(String(d || '').replace(/[^\d]/g, ''), 10); if (n > 0) return String(n); try { if (i && !i.other && i.song) { const x = songMeta_()[String(i.song).trim()]; if (x && +x.mn > 0) return String(+x.mn); } } catch (e) {} return ''; }
function audAll_(subs, acads) {
  const C = audCfg_(), R0 = audRows_(), PRE = R0.filter(r => !r.pid && r.sid), R = R0.filter(r => r.pid || !r.sid), out = [], used = {};
  subs.forEach(sb => { const info = ((sb.form || {}).info) || {};
    sb.ppl.forEach(p => { if (p.status === '취소') return; const k = p.id.slice(sb.no.length + 1), i = info[k] || {}, con = String(i.concert || '');
      /* 접수 전에 낸 음원 → 이 참가자에게 붙임 (11-29 다시 봄): 학생ID가 같거나, 이름이 같고(띄어쓰기 무시) 「명단에 없는 학생」으로 냈거나 이 참가자가 직접 입력한 사람일 때 · 같은 학원(비회원 접수는 같이 가는 학원) */
      const k0 = p.id.slice(sb.no.length + 1), nmz = x => String(x || '').replace(/\s+/g, ''), direct = /^(x|f|t_n)\d/.test(k0), aOk = r => r.acad === sb.acad || (sb.acad === GUEST_ACAD && String(i.w || '') === r.acad);
      const pre = p.kind === '가족' ? [] : PRE.filter(r => !used[r.id] && aOk(r) && (r.sid === k0 || (nmz(r.name) === nmz(p.name) && (/^N:/.test(r.sid) || direct))));
      pre.forEach(r => used[r.id] = 1);
      const early = r => Object.assign({}, r, { pid: p.id, no: sb.no, early: true, owner: sb.owner, inst: String(p.inst || i.inst || r.rinst), prog: String(i.prog || ''), song: (r.comp + ' ' + r.title).trim(), dur: audDur_(r.dur, i) });
      /* 12-19 사용자 (광교힐 김태연): 낸 음원의 음악회와 지금 음악회가 다르면(이브닝 비승인 → 오후로 옮김 등) 그 음원은 낸 음악회 이름 그대로 남기고 「옮김」 표시 */
      R.filter(r => r.pid === p.id && r.con && r.con !== con).forEach(r => out.push(Object.assign({}, r, { owner: sb.owner, moved: con || '음악회 없음', inst: String(p.inst || i.inst || ''), prog: String(i.prog || ''), song: (r.comp + ' ' + r.title).trim() || '-', dur: audDur_(r.dur, {}) })));
      if (!C[con] || !C[con].on) { pre.forEach(r => out.push(early(r))); return; }
      pre.filter(r => r.con !== con).forEach(r => out.push(early(r)));   /* 다른 음악회로 먼저 낸 음원은 그 음악회 이름 그대로 */
      const mine = R.filter(r => r.pid === p.id && (!r.con || r.con === con)).concat(pre.filter(r => r.con === con).map(r => Object.assign({}, r, { pid: p.id, no: sb.no, early: true }))), v = String(i.video || '').trim();
      if (v && !mine.some(r => r.url === v)) out.push({ id: 'V:' + p.id, at: '', no: sb.no, pid: p.id, name: p.name, acad: sb.acad, owner: sb.owner, con, url: v, by: sb.owner, st: '심사 전', rv: '', rd: '', memo: '', first: true, inst: String(p.inst || i.inst || ''), prog: String(i.prog || ''), song: (i.other ? (String(i.oc || '') + ' ' + String(i.ot || '')).trim() : String(i.song || '')), dur: audDur_(i.dur, i)  });
      mine.forEach(r => out.push(Object.assign({}, r, { owner: sb.owner, con, inst: String(p.inst || i.inst || ''), prog: String(i.prog || ''), song: (i.other ? (String(i.oc || '') + ' ' + String(i.ot || '')).trim() : String(i.song || '')), dur: audDur_(i.dur || r.dur, i)  })));   /* 12-01 음원 줄에 적은 소요시간도 씀 */
      if (!v && !mine.length) out.push({ id: '', no: sb.no, pid: p.id, name: p.name, acad: sb.acad, owner: sb.owner, con, url: '', st: '', none: true, inst: String(p.inst || i.inst || ''), prog: String(i.prog || ''), song: (i.other ? (String(i.oc || '') + ' ' + String(i.ot || '')).trim() : String(i.song || '')), dur: audDur_(i.dur, i)  });
    }); });
  PRE.forEach(r => { if (used[r.id] || (acads && !acads.includes(r.acad))) return; out.push(Object.assign({}, r, { no: '', pid: '', owner: r.by, pre: true, early: true, inst: r.rinst, prog: '', song: (r.comp + ' ' + r.title).trim(), dur: audDur_(r.dur, {}) })); });
  return out;
}
/** 11-29 사용자: 이브닝 음원 필수 — 이번에 이브닝을 새로 고른 사람(새 사람 · 다른 음악회에서 바꾼 사람)만 검사.
 *  이미 이브닝으로 접수돼 있던 사람 · 「음원 먼저 내기」로 낸 학생 · 「내 접수」에서 이미 넣은 사람은 통과. 음원을 받지 않는 설정이면 검사 안 함 */
function eveAudChk_(cur, sb) {
  const C = audCfg_(), info = ((sb.form || {}).info) || {}, oi = cur ? (((cur.form || {}).info) || {}) : {}, nmz = x => String(x || '').replace(/\s+/g, '');
  let R0 = null; const rows = () => R0 || (R0 = audRows_());
  sb.ppl.forEach(p => {
    if (p.status === '취소') return;
    const k = p.id.slice(sb.no.length + 1), i = info[k] || {}, con = String(i.concert || '');
    const v = String(i.video || '').trim(), ov = String((oi[k] || {}).video || '').trim();
    if (cur && ov && v !== ov && (v || String((oi[k] || {}).concert || '') === con) && cur.ppl.some(c => c.id === p.id)) throw new Error(p.name + ': 낸 음원은 바꿀 수 없어요. 바꾸려면 협회에 문의해 주세요.');   /* 11-29 사용자 · 12-16: 다른 음악회로 옮기면(이브닝 탈락 → 오후) 음원 칸이 비어 와도 막지 않음 */
    if (v && rows().some(r => !r.pid && r.sid && r.acad === sb.acad && (r.sid === k || nmz(r.name) === nmz(p.name)) && r.url !== v)) throw new Error(p.name + ': 「음원 먼저 내기」로 낸 음원이 있어요. 바꾸려면 협회에 문의해 주세요.');
    if (v && v !== ov && !audUrlOk_(v)) throw new Error(p.name + ': 음원은 유튜브 또는 구글 드라이브 주소만 넣을 수 있어요.');   /* 새로 넣거나 바꾼 주소만 */
    if (!/이브닝/.test(con) || !C[con] || !C[con].on || v) return;
    if (cur && String((oi[k] || {}).concert || '') === con && cur.ppl.some(c => c.id === p.id && c.status !== '취소')) return;
    if (rows().some(r => r.pid === p.id || (!r.pid && r.sid && r.acad === sb.acad && (r.sid === k || nmz(r.name) === nmz(p.name))))) return;
    throw new Error(p.name + ': 이브닝 음악회는 음원 주소를 꼭 넣어 주세요. (유튜브 또는 구글 드라이브)');
  });
}
/** 신청자 화면용: 참가자ID → [{at, url, st}] · 결과 공개 전이면 st = 「심사 중」 */
function audMine_(subs) {
  const C = audCfg_(), M = {};
  audAll_(subs, []).forEach(x => { if (x.none) { M[x.pid] = M[x.pid] || []; return; } (M[x.pid] = M[x.pid] || []).push(x.st === '비승인' && x.fb && !(C[x.con] && C[x.con].reShut) ? { at: x.at, url: x.url, first: !!x.first, st: '다시 내 주세요', fb: x.fb, con: x.con, redue: (C[x.con] || {}).redue || '' } : { at: x.at, url: x.url, first: !!x.first, st: C[x.con] && C[x.con].pub ? x.st : '심사 중' }); });   /* 12-01 비승인 + 사유 = 결과 공개 전이라도 바로 「다시 내 주세요」 */   /* 결과 공개 뒤: 접수한 선생님 · 직접 접수한 비회원 보호자가 봄 (11-04 사용자 확인) */
  return { cfg: C, today: today_(), list: M };
}
/* ===== 접수 전 「음원 먼저 내기」 (11-12): 회원 선생님이 우리 학원 학생(회원 명단)을 골라 음악회 · 곡 · 주소만 냄.
   음악회마다 「접수 전에도 받기」(aud.k.pre)를 켠 곳만. 12/1 접수에서 그 학생을 담으면 같은 학생ID로 이 음원이 붙고, 신청서에 음악회 · 곡 · 주소가 미리 채워짐 ===== */
function audPreMap_(acads) {
  const M = {}; audRows_().filter(r => !r.pid && r.sid && acads.includes(r.acad)).forEach(r => { M[r.sid] = { con: r.con, comp: r.comp, title: r.title, dur: r.dur, url: r.url, at: r.at }; }); return M;
}
/** 11-23 새 접수 첫 화면(로그인 전) 보라 「음원 먼저 내기」 상자: 지금 먼저 받는 음악회 이름 · 마감일만 (개인정보 없음) */
function audPreOpen() { const C = audCfg_(), td = today_(); return Object.keys(C).filter(k => C[k].pre && (!C[k].end || td <= C[k].end)).map(k => ({ name: k, end: C[k].end || '' })); }
function audPreList(token) {
  const u = who_(token), C = audCfg_(), cons = Object.keys(C).filter(k => C[k].pre), td = today_();
  const stu = rows_(SH.S).filter(r => r['ID'] && u.acads.includes(String(r['학원']))).map(r => ({ id: String(r['ID']), name: String(r['이름']), acad: String(r['학원']), inst: String(r['악기'] || ''), tag: String(r['구분 표시'] || '') }));
  const rows = audRows_().filter(r => !r.pid && r.sid && u.acads.includes(r.acad)).map(r => ({ id: r.id, at: r.at, sid: r.sid, name: r.name, acad: r.acad, con: r.con, url: r.url, comp: r.comp, title: r.title, dur: r.dur, inst: r.rinst, by: r.by, st: C[r.con] && C[r.con].pub ? r.st : '심사 중', ed: audPreCanEdit_(r, C, td) }));
  return { ok: true, today: td, acads: u.acads, cons: cons.map(k => ({ name: k, end: C[k].end, open: !C[k].end || td <= C[k].end })), stu, rows };
}
/** 고치기 · 지우기 (11-12): 우리 학원 줄 · 음악회 마감 전 · 아직 심사 전(심사자 없음)일 때만 */
function audPreCanEdit_(r, C, td) { const c = C[r.con]; return !!(c && c.pre && !r.rv && (r.st === '심사 전' || !r.st)); }   /* 11-29: 접수 시작(12/1)부터 잠금 · 마감일은 안 봄 */
function audPreFind_(u, id) {
  const r = audRows_().find(x => x.id === String(id || '') && !x.pid && x.sid);
  if (!r || !u.acads.includes(r.acad)) throw new Error('고칠 음원을 찾지 못했어요. 화면을 새로 고쳐 주세요.');
  if (!audPreCanEdit_(r, audCfg_(), today_())) throw new Error('캠프 접수가 시작됐거나 심사가 시작돼서 고칠 수 없어요. 협회에 문의해 주세요.');
  return r;
}
/* 11-25 소요시간: 분 · 숫자만 (1~60) */
function durOf_(v) { const t = String(v == null ? '' : v).replace(/[^0-9]/g, ''); return t && +t >= 1 && +t <= 60 ? String(+t) : ''; }
function audPreEdit(token, id, o) {
  const u = who_(token); o = o || {}; const url = audFix_(o.url), con = String(o.con || ''), comp = String(o.comp || '').trim().slice(0, 60), title = String(o.title || '').trim().slice(0, 120);
  if (!audUrlOk_(url)) throw new Error('음원은 유튜브 또는 구글 드라이브 주소만 넣을 수 있어요.');
  if (!title) throw new Error('곡명을 넣어 주세요.');
  const dur = durOf_(o.dur); if (!dur) throw new Error('소요시간을 분으로 넣어 주세요 (숫자만).');
  const C = audCfg_()[con]; if (!C || !C.pre) throw new Error(preShut_() ? '캠프 접수가 시작돼서 「음원 먼저 내기」는 닫혔어요. 캠프 접수 신청서에서 넣어 주세요.' : (con || '그') + ' 음악회는 지금 음원을 받지 않아요.');
  const lock = lock_();
  try {
    const r = audPreFind_(u, id), sh = SpreadsheetApp.getActive().getSheetByName(AUD), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const set = (h, v) => { const c = head.indexOf(h); if (c >= 0) sh.getRange(r._row, c + 1).setValue(v); };
    set('음악회', con); set('주소', "'" + url); set('작곡가', comp); set('곡명', title); if (head.indexOf('소요시간') < 0) { ensureHead_(AUD, AUD_HEAD); head.push('소요시간'); } set('소요시간', "'" + dur); set('메모', ('고침 ' + stamp_() + ' ' + u.name + ' ' + (r.memo || '')).slice(0, 300));
    log_(u.name, '음원 먼저 내기 고침', r.name + ' · ' + r.id);
  } finally { lock.releaseLock(); }
  return audPreList(token);
}
function audPreDel(token, id) {
  const u = who_(token), lock = lock_();
  try {
    const r = audPreFind_(u, id); SpreadsheetApp.getActive().getSheetByName(AUD).deleteRow(r._row);
    log_(u.name, '음원 먼저 내기 지움', r.name + ' · ' + r.con + ' · ' + r.id);
  } finally { lock.releaseLock(); }
  return audPreList(token);
}
function audPreAdd(token, o) { return audPreAddMany(token, [o]); }
/** 여러 학생 한꺼번에 (11-12). 명단에 없는 학생은 o.nw = {name, inst, acad} → 학생ID 'N:이름' (캠프 접수 때 같은 학원 · 같은 이름에 붙음). 하나라도 틀리면 아무것도 안 냄 */
function audPreAddMany(token, items) {
  const u = who_(token); items = (Array.isArray(items) ? items : []).slice(0, 40);
  if (!items.length) throw new Error('낼 음원이 없어요.');
  const CF = audCfg_(), td = today_(), S0 = rows_(SH.S), out = [];
  items.forEach((o, n) => { o = o || {};
    const url = audFix_(o.url), con = String(o.con || ''), comp = String(o.comp || '').trim().slice(0, 60), title = String(o.title || '').trim().slice(0, 120);
    let sid = String(o.sid || ''), name, acad, inst;
    if (o.nw) {
      name = String(o.nw.name || '').trim().replace(/\s+/g, ' '); acad = String(o.nw.acad || u.acads[0] || ''); inst = String(o.nw.inst || '').slice(0, 20);
      if (name.length < 2 || name.length > 20) throw new Error((n + 1) + '번째: 학생 이름을 2~20자로 넣어 주세요.');
      if (!u.acads.includes(acad)) throw new Error(name + ': 우리 학원만 고를 수 있어요.');
      const same = S0.find(r => String(r['이름']) === name && String(r['학원']) === acad);
      sid = same ? String(same['ID']) : 'N:' + name; if (same) inst = String(same['악기'] || inst);
    } else {
      const st = S0.find(r => String(r['ID']) === sid && u.acads.includes(String(r['학원'])));
      if (!st) throw new Error('우리 학원 명단에 있는 학생만 낼 수 있어요.');
      name = String(st['이름']); acad = String(st['학원']); inst = String(st['악기'] || '');
    }
    const who = name + ': ';
    if (!audUrlOk_(url)) throw new Error(who + '음원은 유튜브(일부 공개) 또는 구글 드라이브 주소만 넣을 수 있어요.');
    if (!title) throw new Error(who + '곡명을 넣어 주세요.');
    const dur = durOf_(o.dur); if (!dur) throw new Error(who + '소요시간을 분으로 넣어 주세요 (숫자만).');
    const C = CF[con]; if (!C || !C.pre) throw new Error(preShut_() ? '캠프 접수가 시작돼서 「음원 먼저 내기」는 닫혔어요. 캠프 접수 신청서에서 넣어 주세요.' : who + (con || '그') + ' 음악회는 지금 음원을 받지 않아요.');
    out.push({ sid, name, acad, inst, con, url, comp, title, dur });
  });
  const lock = lock_();
  try {
    const R0 = audRows_().filter(r => !r.pid && r.sid);
    out.forEach(x => { const R = R0.filter(r => r.sid === x.sid && r.acad === x.acad);
      if (R.some(r => r.url === x.url && r.con === x.con)) throw new Error(x.name + ': 이미 낸 주소예요.');
      if (R.length >= 10) throw new Error(x.name + ': 한 학생에 음원은 10개까지 낼 수 있어요.'); });
    ensureHead_(AUD, AUD_HEAD);
    const sh = SpreadsheetApp.getActive().getSheetByName(AUD), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const rows = out.map((x, i) => { const v = { '음원ID': 'U' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + String(10 + i).slice(-2) + Math.floor(Math.random() * 9), '제출일시': stamp_(), '접수번호': '', '참가자ID': '', '이름': x.name, '학원': x.acad, '음악회': x.con, '주소': "'" + x.url, '제출자': u.name, '상태': '심사 전', '학생ID': x.sid, '작곡가': x.comp, '곡명': x.title, '악기': x.inst, '소요시간': "'" + x.dur };
      return head.map(h => v[h] == null ? '' : v[h]); });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, head.length).setValues(rows);
    log_(u.name, '음원 먼저 내기', out.map(x => x.name + '(' + x.con + ')').join(', '));
  } finally { lock.releaseLock(); }
  return audPreList(token);
}
function audAdd(token, pid, url) {
  const u = who_(token); url = audFix_(url);
  if (!audUrlOk_(url)) throw new Error('음원은 유튜브(일부 공개) 또는 구글 드라이브 주소만 넣을 수 있어요.');
  const lock = lock_();
  try {
    const sb = loadSubs_().find(x => pid.indexOf(x.no + '_') === 0);
    if (!canEdit_(u, sb) || !u.acads.includes(sb.acad)) throw new Error('이 접수에는 음원을 넣을 수 없어요.');
    const p = sb.ppl.find(x => x.id === pid); if (!p || p.status !== '정상') throw new Error('참가 중인 사람에게만 음원을 넣을 수 있어요.');
    const i = (((sb.form || {}).info) || {})[pid.slice(sb.no.length + 1)] || {}, con = String(i.concert || ''), C = audCfg_()[con];
    if (!C || !C.on) throw new Error((con || '이') + ' 음악회는 음원을 받지 않아요.');
    { const L0 = (audMine_([sb]).list || {})[pid] || []; if (L0.length && L0[L0.length - 1].st !== '다시 내 주세요') throw new Error(C.reShut ? '다시 내기 마감(' + C.redue + ')이 지났어요. 협회에 문의해 주세요.' : '이미 낸 음원이 있어요. 바꾸려면 협회에 문의해 주세요.'); }   /* 12-01: 「다시 내 주세요」면 새 주소를 넣을 수 있음 */   /* 11-29 사용자: 한 학생 음원 하나 · 낸 뒤엔 못 바꿈 · 마감일은 안 봄 */
    const R = audRows_().filter(r => r.pid === pid);
    if (R.some(r => r.url === url) || String(i.video || '').trim() === url) throw new Error('이미 넣은 주소예요.');
    if (R.length >= 10) throw new Error('한 사람에 음원은 10개까지 넣을 수 있어요.');
    ensureHead_(AUD, AUD_HEAD);
    const sh = SpreadsheetApp.getActive().getSheetByName(AUD);
    sh.appendRow(['U' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10), stamp_(), sb.no, pid, p.name, sb.acad, con, "'" + url, u.name, '심사 전', '', '', '']);
    log_(u.name, '음원 추가', pid + ' · ' + con);
    return { ok: true, aud: audMine_([sb]) };
  } finally { lock.releaseLock(); }
}
function audList(token) {
  const a = adm_(token); if (!a.sup && !['보기', '편집'].includes(a.perms.aud)) throw new Error('음원 심사 권한이 없어요.');
  return { cfg: audCfg_(), rows: audAll_(loadSubs_()).map(x => { const o = Object.assign({}, x); delete o._row; return o; }) };
}
function audSet(token, id, st, memo, fb, stage) {   /* 12-21 사용자(송가연): 음악회 순서에서 이브닝 A ↔ B 옮기면 승인 무대도 같이 바꿈 */
  const a = adm_(token); need_(a, 'aud');
  audSet_(a.name || '총관리자', '관리자 ' + (a.name || ''), id, st, memo, fb, stage);
  return audList(token);
}
/* 12-01 관리자 · 심사위원 공통: 음원 한 줄의 상태 · 메모 저장 */
const AUD_STAGE = ['이브닝 1', '이브닝 2', '기타'];   /* 12-04 사용자: 승인을 무대별로 */
function audSet_(who, logWho, id, st, memo, fb, stage) {
  if (!AUD_ST.includes(st)) throw new Error('상태를 확인해 주세요.');
  if (stage !== undefined && stage !== null && stage !== '' && !AUD_STAGE.includes(stage)) throw new Error('무대를 확인해 주세요.');
  const lock = lock_();
  try {
    ensureHead_(AUD, AUD_HEAD); const sh = SpreadsheetApp.getActive().getSheetByName(AUD);
    let r = audRows_().find(x => x.id === id);
    if (!r && /^V:/.test(id)) {   /* 접수 때 넣은 주소: 처음 심사할 때 시트에 줄을 만듦 */
      const pid = id.slice(2), sb = loadSubs_().find(x => pid.indexOf(x.no + '_') === 0), p = sb && sb.ppl.find(x => x.id === pid);
      const i = sb ? (((sb.form || {}).info) || {})[pid.slice(sb.no.length + 1)] || {} : {};
      if (!p || !String(i.video || '').trim()) throw new Error('그 음원을 찾지 못했어요. 새로 불러와 주세요.');
      sh.appendRow(['U' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10), sb.date || stamp_(), sb.no, pid, p.name, sb.acad, String(i.concert || ''), "'" + String(i.video).trim(), sb.owner + ' (접수 때)', '심사 전', '', '', '']);
      r = audRows_().find(x => x.pid === pid && x.url === String(i.video).trim());
    }
    if (!r) throw new Error('그 음원을 찾지 못했어요. 새로 불러와 주세요.');
    const c = AUD_HEAD.indexOf('상태') + 1;
    sh.getRange(r._row, c, 1, 4).setValues([[st, st === '심사 전' ? '' : who, st === '심사 전' ? '' : today_(), String(memo == null ? r.memo : memo).slice(0, 200)]]);
    if (fb !== undefined || st !== '비승인') { const fc = AUD_HEAD.indexOf('전달') + 1; sh.getRange(r._row, fc, 1, 1).setValues([[st === '비승인' ? String(fb == null ? r.fb : fb).slice(0, 300) : '']]); }   /* 비승인 아니면 사유 지움 */
    { const sc = AUD_HEAD.indexOf('무대') + 1, sv = st !== '승인' ? '' : (stage == null ? r.stage : String(stage)); if (sv !== r.stage) sh.getRange(r._row, sc, 1, 1).setValues([[sv]]); }   /* 승인 아니면 무대 지움 · 메모만 고칠 땐 그대로 */
    log_(logWho, '음원 심사', r.pid + ' · ' + r.con + ' · ' + st + (st === '승인' && stage ? ' · ' + stage : ''));
  } finally { lock.releaseLock(); }
}
/** 관리자 음원 고치기 · 지우기 (11-12): 시트에 있는 줄만 (접수 때 넣은 주소 「V:」는 신청서에서 고침) */
function audEdit(token, id, o) {
  const a = adm_(token); need_(a, 'aud'); o = o || {};
  const url = audFix_(o.url), comp = String(o.comp || '').trim().slice(0, 60), title = String(o.title || '').trim().slice(0, 120), con = String(o.con || '');
  if (!audUrlOk_(url)) throw new Error('음원은 유튜브 또는 구글 드라이브 주소만 넣을 수 있어요.');
  const lock = lock_();
  try {
    const r = audRows_().find(x => x.id === String(id || '')); if (!r) throw new Error('시트에 없는 음원이에요(접수 때 넣은 주소는 신청서에서 고쳐요). 새로 불러와 주세요.');
    const sh = SpreadsheetApp.getActive().getSheetByName(AUD), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const set = (h, v) => { const c = head.indexOf(h); if (c >= 0) sh.getRange(r._row, c + 1).setValue(v); };
    set('주소', "'" + url); set('작곡가', comp); set('곡명', title);
    if (con && !r.pid) { if (!audCfg_()[con]) throw new Error('음악회를 확인해 주세요.'); set('음악회', con); }
    log_('관리자 ' + (a.name || ''), '음원 고침', r.name + ' · ' + r.id);
  } finally { lock.releaseLock(); }
  return audList(token);
}
function audDel(token, id) {
  const a = adm_(token); need_(a, 'aud'); const lock = lock_();
  try {
    const r = audRows_().find(x => x.id === String(id || '')); if (!r) throw new Error('시트에 없는 음원이에요(접수 때 넣은 주소는 신청서에서 지워요). 새로 불러와 주세요.');
    SpreadsheetApp.getActive().getSheetByName(AUD).deleteRow(r._row);
    log_('관리자 ' + (a.name || ''), '음원 지움', r.name + ' · ' + r.con + ' · ' + r.url);
  } finally { lock.releaseLock(); }
  return audList(token);
}
/** 가상 음원 (11-04, STG 시험용): 가상 접수 학생 몇 명에게 음악회(음원 받는 곳)를 정하고 음원 주소를 상태별로 넣음. 지우기는 「(가상)」 줄만 */
function devAud(token, n) {
  const a = adm_(token); needSup_(a);
  if (!String(setting_('테스트 로그인') || '').trim()) throw new Error('테스트(STG)에서만 쓸 수 있어요.');
  const C = audCfg_(), cons = camp_().cons.filter(k => C[k] && C[k].on); if (!cons.length) throw new Error('먼저 「캠프 설정 › 음악회 음원 제출」에서 음원 받기를 켜 주세요.');
  n = Math.max(3, Math.min(20, +n || 8));
  const SONGS = [['A. Vivaldi', 'Violin Concerto in A minor, RV 356 1st mvt'], ['J. S. Bach', 'Concerto for Two Violins in D minor, BWV 1043 1st mvt'], ['F. Seitz', 'Pupil\'s Concerto No. 2, Op. 13 1st mvt'], ['G. Fauré', 'Élégie, Op. 24'], ['C. Saint-Saëns', 'The Swan'], ['J. Haydn', 'Cello Concerto in C major 1st mvt']];
  const lock = lock_(); const made = [];
  try {
    const all = loadSubs_(), pool = [];
    all.filter(sb => sb.fake || sb.vscen).concat(all.filter(sb => !sb.fake && !sb.vscen)).forEach(sb => sb.ppl.forEach(p => { if (p.status !== '정상' || p.kind === '교사' || p.kind === '가족') return; pool.push({ sb, p }); }));
    if (!pool.length) throw new Error('학생이 들어 있는 접수가 없어요. 「캠프 설정 › 테스트용 가상 접수」를 먼저 만들어 주세요.');
    const pick = pool.slice(0, n), touched = {};
    ensureHead_(AUD, AUD_HEAD); const sh = SpreadsheetApp.getActive().getSheetByName(AUD), rows = [];
    let seq = 0; const id = () => 'U' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + String(++seq).padStart(2, '0');
    const url = () => 'https:' + '//www.youtube.com/watch?v=GAsang' + Math.random().toString(36).slice(2, 7);
    pick.forEach(({ sb, p }, j) => {
      const k = p.id.slice(sb.no.length + 1), info = (sb.form = sb.form || {}).info = sb.form.info || {}, i = info[k] = info[k] || {};
      i.concert = cons[j % cons.length]; if (!String(i.song || '').trim() && !String(i.ot || '').trim()) { const s2 = SONGS[j % SONGS.length]; i.other = true; i.oc = s2[0]; i.ot = s2[1]; }
      if (j === 0) i.video = url();   /* 접수 때 넣은 주소 */
      touched[sb.no] = sb;
      const plan = [[], ['보류', '심사 전'], ['승인'], ['비승인'], ['심사 전'], ['심사 전', '심사 전'], ['승인'], []][j % 8];
      plan.forEach((st, q) => rows.push([id(), Utilities.formatDate(new Date(Date.now() - (n - j) * 3600e3 - q * 600e3), TZ, 'yyyy-MM-dd HH:mm:ss'), sb.no, p.id, p.name, sb.acad, i.concert, url(), sb.owner + ' (가상)', st, st === '심사 전' ? '' : a.name || '총관리자', st === '심사 전' ? '' : today_(), '가상']));
      made.push(p.name + '(' + i.concert + ')');
    });
    Object.keys(touched).forEach(no => writeSub_(touched[no], false));
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, AUD_HEAD.length).setNumberFormat('@').setValues(rows);
    log_(a.name, '가상 음원', made.join(', '));
  } finally { lock.releaseLock(); }
  return Object.assign({ made }, audList(token));
}
/** 12-02 사용자: STG 시험용 — 오후음악회 「학생 추가」 더미. 음악회를 안 고른 가상 학생 n명을 「오후」로 (악기 · 진도 · 곡 · 생년 채움) + 몇 명은 이브닝 음원 「비승인」으로 */
function devCon(token, n) {
  const a = adm_(token); needSup_(a);
  if (!String(setting_('테스트 로그인') || '').trim()) throw new Error('테스트(STG)에서만 쓸 수 있어요.');
  n = Math.max(5, Math.min(80, +n || 30));
  const SL = songList_() || {}, made = [], lock = lock_();
  try {
    const all = loadSubs_(), pool = [];
    all.filter(sb => sb.fake || sb.vscen).forEach(sb => sb.ppl.forEach(p => { if (p.status !== '정상' || !['학생', '회원의 악기하는 자녀', '비회원 학생'].includes(p.type)) return; const k = p.id.slice(sb.no.length + 1), i = (((sb.form || {}).info) || {})[k] || {}; if (i.concert && i.concert !== '없음') return; pool.push({ sb, p, k }); }));
    if (!pool.length) throw new Error('음악회를 안 고른 가상 학생이 없어요. 「캠프 설정 › 테스트용 가상 접수」를 먼저 만들어 주세요.');
    const pick = pool.slice(0, n), touched = {}, eve = Math.min(4, Math.floor(pick.length / 6)), rows = [];
    let seq = 0; const id = () => 'U' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + String(++seq).padStart(2, '0');
    pick.forEach(({ sb, p, k }, j) => {
      const info = (sb.form = sb.form || {}).info = sb.form.info || {}, i = info[k] = info[k] || {};
      const inst = String(p.inst || i.inst || (j % 5 === 4 ? '첼로' : '바이올린')), L = SL[inst] || SL['바이올린'] || [], bk = 1 + (j * 7) % 6, inBk = L.filter(x => +String(x).slice(1, 3) === bk), song = (inBk.length ? inBk : L)[j % Math.max(1, (inBk.length ? inBk : L).length)] || '';
      if (!p.inst && !i.inst) i.inst = inst; i.prog = i.prog || (bk + '권' + (j % 2 ? 'B' : 'A')); i.by = i.by || (2020 - bk - (j % 2)) + '-0' + (1 + j % 9) + '-15';
      i.song = song; i.other = false; i.oc = ''; i.ot = '';
      const ev = j >= pick.length - eve; i.concert = ev ? '이브닝' : '오후';
      if (ev) rows.push([id(), Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'), sb.no, p.id, p.name, sb.acad, '이브닝', 'https://www.youtube.com/watch?v=GAsang' + Math.random().toString(36).slice(2, 7), sb.owner + ' (가상)', '비승인', a.name || '총관리자', today_(), '가상']);
      touched[sb.no] = sb; made.push(p.name + (ev ? '(이브닝 비승인)' : ''));
    });
    Object.keys(touched).forEach(no => writeSub_(touched[no], false));
    if (rows.length) { ensureHead_(AUD, AUD_HEAD); const sh = SpreadsheetApp.getActive().getSheetByName(AUD); sh.getRange(sh.getLastRow() + 1, 1, rows.length, AUD_HEAD.length).setNumberFormat('@').setValues(rows); }
    log_(a.name, '가상 오후음악회 학생', made.length + '명');
  } finally { lock.releaseLock(); }
  return { n: made.length, eve: made.filter(x => /비승인/.test(x)).length };
}
function devAudClear(token) {
  const a = adm_(token); needSup_(a);
  const lock = lock_(); let k = 0;
  try { const sh = SpreadsheetApp.getActive().getSheetByName(AUD); if (sh) audRows_().filter(r => / \(가상\)$/.test(r.by)).map(r => r._row).sort((x, y) => y - x).forEach(r => { sh.deleteRow(r); k++; }); log_(a.name, '가상 음원 지움', k + '줄'); }
  finally { lock.releaseLock(); }
  return Object.assign({ n: k }, audList(token));
}
function audPub(token, con, on) {
  const a = adm_(token); need_(a, 'aud');
  if (!camp_().cons.includes(con)) throw new Error('음악회를 확인해 주세요.');
  const cur = String(setting_('음원 결과 공개') || '').split(',').map(x => x.trim()).filter(x => camp_().cons.includes(x) && x !== con);
  if (on) cur.push(con);
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정'), row = rows_('설정').find(x => String(x['항목']) === '음원 결과 공개');
  if (row) sh.getRange(row._row, 2).setValue(cur.join(', ')); else sh.appendRow(['음원 결과 공개', cur.join(', '), '음원 심사 결과를 신청자에게 보여 줄 음악회']);
  setMemoClear_(); log_('관리자 ' + (a.name || ''), '음원 결과 공개', con + ' = ' + (on ? '공개' : '숨김'));
  return audList(token);
}
/* 12-06 사용자: 음악회 날짜 · 시간 · 장소는 교사 일정(전체 스케줄)에서만 — 연주 순서는 정해진 공연을 받아 순서만 넣음.
 * 교사 일정의 공연(종류 공연 · 단계 본공연, Orch 빼고) = 공연 하나(이름 + 날짜 + 세부, 개회 · 폐회 · 앙상블은 날마다 하나).
 * 저장된 연주 순서 공연과 짝: ev(일정 ID) → 'c'+일정ID → 같은 종류 · 같은 날. 짝 없는 저장 공연은 orph=1 로 남김(순서 잃지 않게). */
const CON_KO_ = [[/evening|이브닝/i, '이브닝 음악회', 'eve'], [/twilight|트와일라잇/i, '트와일라잇 음악회', 'twi'], [/ensemble|앙상블/i, '앙상블 음악회', 'ens'], [/farewell|폐회/i, '폐회 음악회', 'fare'], [/opening|개회|오프닝/i, '개회 음악회', 'open'], [/welcome|환영|웰컴/i, '개회 음악회', 'open'], [/afternoon|오후/i, '오후음악회', 'aft']];
function conKind_(t) { t = String(t || ''); const m = CON_KO_.find(([r]) => r.test(t)); return m ? m[2] : t.replace(/\s+/g, '').toLowerCase(); }
function conList_(c, evs) {
  evs = evs || actEvents_(); const saved = Array.isArray(c.concerts) ? c.concerts : [], days = c.days || [], EN = c.en || {};
  /* 12-06 공연 종류 중 음악회 = 신청서 이름이 있거나 이름 · English 에 음악회 · Concert 가 든 것 (교수 앙상블 같은 건 빠짐) · 공연 하나 = 종류 이름 + 날짜 */
  const KS = (Array.isArray(c.kinds) ? c.kinds : ACT_KINDS).filter(k => k.c === '공연' || k.c === undefined), isConK = n => { const k = KS.find(x => x.n === n); return (k && (k.ko || k.link)) || /concert|음악회|콘서트/i.test(n + ' ' + (EN[n] || '')); };
  const isCon = e => (!e.stage || e.stage === '본공연') && !/^orch|오케스트라/i.test(e.title || '') && (e.type === '공연' || e.type === '오후음악회' || e.type === '음악회') && isConK(e.title);
  const G = {}; evs.filter(isCon).forEach(e => { const gk = e.title + '|' + e.d; (G[gk] = G[gk] || []).push(e); });
  const D = Object.keys(G).map(gk => { const L = G[gk].slice().sort((a, b) => a.s.localeCompare(b.s)), e = L[0];
    return { ev: e.id, evs: L.map(x => x.id), kind: conKind_(e.title), d: e.d, cs: e.s || '', ce: L.map(x => x.e || '').sort().slice(-1)[0] || '', hall: e.room || '', base: e.title }; })
    .sort((a, b) => a.d - b.d || a.cs.localeCompare(b.cs) || a.hall.localeCompare(b.hall));
  const multi = {}; D.forEach(x => multi[x.base] = (multi[x.base] || 0) + 1);
  const used = new Set(), out = [], sp = v => String(v || '').replace(/\s+/g, '');
  D.forEach(x => { const free = y => !used.has(y.id); let s = saved.find(y => free(y) && y.ev && x.evs.includes(y.ev)) || saved.find(y => free(y) && x.evs.some(id => 'c' + id === y.id))
      || saved.find(y => free(y) && !y.ev && +y.d === x.d && sp(y.name).indexOf(sp(x.base)) === 0) || saved.find(y => free(y) && !y.ev && +y.d === x.d && conKind_(y.name) === x.kind);
    if (s) used.add(s.id);
    const nm = multi[x.base] > 1 ? x.base + ' ' + String(days[x.d] || '').replace(/\s*\(.\)\s*$/, '').replace(/^.*?(\d+일)$/, '$1') : x.base;
    out.push(Object.assign({ rs: '', room: '', min: 5, gap: 30, rgap: 30, re: '', norh: 0 }, s || {}, { id: s ? s.id : 'c' + x.ev, ev: x.ev, name: (s && s.name) || nm, d: x.d, cs: x.cs, ce: x.ce, hall: x.hall, grp: multi[x.base] > 1 ? x.base : '', orph: 0 })); });
  saved.filter(y => !used.has(y.id) && ((c.conorder || {})[y.id] || []).length).forEach(y => out.push(Object.assign({}, y, { orph: 1 })));
  return out;
}
function conGet(token) {
  see_(adm_(token), ['con', 'book', 'aud']);
  const c = actCfg_();
  const concerts = conList_(c);
  /* 12-02 사용자: 이브닝 음원 「비승인」(마지막 심사 기준)은 오후음악회로 자동으로 넘어옴 · 장소는 홀 설정의 그날 장소에서 고름 */
  let eveOut = []; try { const M = {}; audAll_(loadSubs_(), []).forEach(x => { if (x.none || x.con !== '이브닝') return; const o = M[x.pid]; if (!o || String(x.at || '') >= String(o.at || '')) M[x.pid] = x; }); eveOut = Object.keys(M).filter(k => M[k].st === '비승인'); } catch (e) {}
  /* 12-06 사용자: 앙상블 신청 팀 · 곡 (연주 순서 「앙상블 팀 불러오기」) — k 작곡가 · c 곡명 · o 원어 · d 분 */
  let ens = []; try { const all = loadSubs_(); ens = teams_(all).map(t => { const sb = all.find(s => s.no === t.no), e = (sb && sb.form && sb.form.ens) || {}; return { no: t.no, n: t.name, a: [t.rep].concat((t.acads || []).filter(x => x !== t.rep)).filter(Boolean), s: [1, 2].map(i => ({ k: String(e['k' + i] || '').trim(), c: String(e['c' + i] || '').trim(), o: String(e['o' + i] || '').trim(), d: +e['d' + i] || '' })).filter(x => x.k || x.c) }; }); } catch (x) { }
  /* 12-06 사용자: 폐회 오케스트라 = 교사 일정의 오케스트라(이름 Orch · 오케스트라 …) · 지휘(역할에 지휘) 불러오기 */
  let orch = []; try { const PP = actPeople_(c.people), pk = id => { const p = PP.find(q => q.id === id); if (!p) return null; return { n: p.n, k: p.tid ? 'T:' + p.tid : /^P:/.test(p.id) ? p.id : 'N:' + p.n }; }; const G = {};
    actEvents_().filter(e => /^orch|오케스트라/i.test(e.title || '')).forEach(e => { (G[e.title] = G[e.title] || []).push(e); });
    orch = Object.keys(G).sort((a, b) => b.localeCompare(a)).map(k => { const L = G[k], cond = []; L.forEach(e => e.ppl.forEach(p => { if (/지휘|cond/i.test(String(p.r || ''))) { const x = pk(p.n); if (x && !cond.some(y => y.k === x.k)) cond.push(x); } }));
      const main = L.find(e => !e.stage || e.stage === '본공연') || L[0]; return { k, sub: String((main && main.sub) || ''), cond }; }); } catch (x) { }
  return { days: c.days || [], concerts, order: c.conorder || {}, meta: c.conmeta || {}, rev: +c.conrev || 0, rooms: c.rooms || {}, eveOut, ens, orch, songClose: String(c.songClose || '') };
}
/* 12-21 사용자: 오후음악회 곡 고치기 마감은 안내용 — 날짜를 넣으면 공지사항에 「중요 · 팝업」으로 올리고(이미 있으면 고침), 지우면 그 공지도 지움. 고치기는 막지 않음(바뀐 곡은 「바뀐 곡 모아 보기」로) */
const SONG_NTC_ = '오후음악회 곡 마감 안내';
function songCloseNotice_(sc, by) {
  const sh = ntcSheet_(), r = rows_('공지사항').find(x => String(x['제목'] || '').indexOf(SONG_NTC_) === 0);
  if (!sc) { if (r) sh.deleteRow(r._row); log_('관리자 ' + by, '곡 마감 공지 지움', ''); return; }
  const m = +sc.slice(5, 7), d = +sc.slice(8), wd = '일월화수목금토'[new Date(Date.UTC(+sc.slice(0, 4), m - 1, d)).getUTCDay()];
  const title = SONG_NTC_ + ' (' + m + '월 ' + d + '일)', body = '오후음악회 연주곡은 ' + m + '월 ' + d + '일(' + wd + ')까지 확정해 주세요.\n이날 이후 행사 책자 · 프로그램 인쇄를 준비해요. 그 뒤에도 접수 화면에서 곡을 고칠 수는 있지만, 인쇄물에 반영되지 않을 수 있으니 바꾸셨다면 운영진에게 꼭 알려 주세요.';
  if (r) sh.getRange(r._row, 2, 1, 5).setValues([[title, body, '예', by, '예']]); else sh.appendRow([stamp_(), title, body, '예', by, '예', '']);
  log_('관리자 ' + by, r ? '곡 마감 공지 고침' : '곡 마감 공지 올림', title);
}
/* ================= 12-23 사용자: 오후음악회 순서 공개 · 신청자 확인 · 의견 =================
 * 관리자가 「공개」를 누른 때의 순서(공개본)만 신청자에게 보임 — 고친 뒤에는 「다시 공개」.
 * 시트 「음악회공개」: 키(공연 ID · _pos = 사람마다 지금 자리와 바뀌기 전 자리 · _close = 의견 마감일) · 공개 · 내용(JSON) · 일시 · 사람
 * 시트 「음악회확인」: 참가자ID · 자리(확인한 때의 자리 — 지금 자리와 다르면 다시 확인) · 일시 · 사람
 * 의견은 「문의」 시트에 그대로 (화면 = CP_W · 환경 = con:공연ID|참가자ID) → 답글 · 알림은 「나의 문의」와 같음 */
const CP_SH = '음악회공개', CP_HEAD = ['키', '공개', '내용', '일시', '사람'], CPA_SH = '음악회확인', CPA_HEAD = ['참가자ID', '자리', '일시', '사람'];
const CP_W = '오후음악회 순서', CP_KIND = ['곡명 · 이름 · 악기가 틀려요', '날짜 · 순서를 바꾸고 싶어요', '기타'];
function cpEnv_(e) { const m = /^con:([^|\s]+)\|(\S+)/.exec(String(e || '')); return m ? { c: m[1], p: m[2] } : null; }
function cpSh_(name, head) { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(name); if (!sh) { sh = ss.insertSheet(name); sh.appendRow(head); sh.setFrozenRows(1); } return sh; }
function cpRows_() { const o = {}; rows_(CP_SH).forEach(r => { let v = null; try { v = JSON.parse(String(r['내용'] || 'null')); } catch (e) {} o[String(r['키'])] = { row: r._row, on: String(r['공개']) === '예', v, at: pdt_(r['일시']), by: String(r['사람'] || '') }; }); return o; }
function cpPut_(k, on, v, by) { const sh = cpSh_(CP_SH, CP_HEAD), r = rows_(CP_SH).find(x => String(x['키']) === k), row = [k, on ? '예' : '아니오', JSON.stringify(v), stamp_(), by]; if (r) sh.getRange(r._row, 1, 1, row.length).setValues([row]); else sh.appendRow(row); }
/** 지금 연주 순서로 만든 오후음악회 (공개본과 같은 모양) */
function cpBuild_() {
  const c = actCfg_(), C = camp_(), evs = actEvents_(), nm = {}; actPeople_(c.people).forEach(p => nm[p.id] = p.n);
  const start = String(C.base.start || ''), dt0 = /^\d{4}-\d{2}-\d{2}$/.test(start) ? new Date(start + 'T00:00:00+09:00') : null;
  return progConcerts_(c, C, evs, id => nm[id] || String(id).replace(/^[CP]:/, ''), d => dt0 ? new Date(dt0.getTime() + d * 864e5) : null)
    .filter(x => /오후|afternoon/i.test(x.name)).map(x => ({ id: x.id, name: x.name.replace(/\s*\d+일$/, '') || x.name, d: x.d, day: String((c.days || [])[x.d] || ''), t: x.book.meta.t, room: x.book.meta.room, loc: x.book.meta.loc,
      items: x.book.items.map((it, i) => ({ no: it.no, cont: it.cont, h: it.h, ko: it.ko, en: it.en, lines: it.lines, ids: x.pids[i] })) }));
}
/** 사람마다 자리 { 참가자ID: [{ c, no, ko, t }] } — 한 사람이 여러 번 나올 수 있음 */
function cpPosOf_(L) { const P = {}; L.forEach(x => { let no = ''; x.items.forEach(it => { if (it.no) no = it.no; it.ids.forEach(id => (P[id] = P[id] || []).push({ c: x.id, no, ko: it.ko, t: x.day + ' ' + x.name + (no ? ' ' + no + '번째' : '') })); }); }); return P; }
const cpKey_ = L => (L || []).map(z => z.t).join(' / ');
/** 공개본이 바뀐 뒤: 사람마다 지금 자리(c) · 바뀌기 전 자리(p) 다시 셈 */
function cpPosSave_(by) {
  const R = cpRows_(), old = (R._pos && R._pos.v) || {}, now = cpPosOf_(Object.keys(R).filter(k => k[0] !== '_' && R[k].on && R[k].v).map(k => R[k].v)), o = {};
  new Set(Object.keys(old).concat(Object.keys(now))).forEach(id => { const w = old[id] || { c: '', p: '' }, c = cpKey_(now[id]); let p = c === w.c ? w.p : (w.c || w.p); if (p === c) p = ''; if (c || p) o[id] = { c, p }; });
  cpPut_('_pos', false, o, by); return o;
}
const cpAck_ = () => { const o = {}; rows_(CPA_SH).forEach(r => o[String(r['참가자ID'])] = String(r['자리'] || '')); return o; };
const cpClose_ = R => { const v = R._close && R._close.v; return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : ''; };
/** 관리자: 공연마다 공개 상태 · 공개 뒤 바뀐 것 · 확인한 사람 수 */
function conPubGet(token) {
  see_(adm_(token), ['con']);
  const R = cpRows_(), pos = (R._pos && R._pos.v) || {}, ack = cpAck_(), who = {}; loadSubs_().forEach(sb => sb.ppl.forEach(p => { if (p.status !== '취소') who[p.id] = { n: p.name, a: sb.acad === GUEST_ACAD ? sb.owner : sb.acad }; }));
  const list = cpBuild_().map(x => { const r = R[x.id], on = !!(r && r.on && r.v), ids = on ? [...new Set(r.v.items.reduce((a, it) => a.concat(it.ids), []))].filter(id => who[id]) : [];
    return { id: x.id, name: x.name, day: x.day, n: x.items.filter(it => it.no).length, on, at: on ? r.at : '', by: on ? r.by : '', diff: on && JSON.stringify(r.v) !== JSON.stringify(x), tot: ids.length, ok: ids.filter(id => ack[id] && ack[id] === (pos[id] || {}).c).length }; });
  const G = {}; Object.keys(pos).forEach(id => { if (who[id] && pos[id].c && ack[id] !== pos[id].c) (G[who[id].a] = G[who[id].a] || []).push(who[id].n); });
  return { ok: true, list, close: cpClose_(R), wait: Object.keys(G).sort((a, b) => a.localeCompare(b, 'ko')).map(a => ({ a, L: G[a] })) };
}
/** 관리자: 공개 · 다시 공개(on) · 내리기 */
function conPub(token, ids, on) {
  const a = adm_(token); need_(a, 'con'); ids = (Array.isArray(ids) ? ids : []).map(String); const lock = lock_();
  try { const R = cpRows_(), L = on ? cpBuild_() : [];
    if (on) { const T = L.filter(x => ids.includes(x.id) && x.items.length); if (!T.length) throw new Error('공개할 순서가 없어요. 연주 순서를 먼저 정해 주세요.'); T.forEach(x => cpPut_(x.id, true, x, a.name)); }
    else ids.forEach(k => { if (k[0] !== '_' && R[k]) cpPut_(k, false, R[k].v, a.name); });
    cpPosSave_(a.name); log_('관리자 ' + a.name, on ? '오후음악회 순서 공개' : '오후음악회 순서 내림', ids.length + '개');
  } finally { lock.releaseLock(); }
  return conPubGet(token);
}
/** 관리자: 의견 마감일 (빈칸 = 마감 없음) */
function conPubClose(token, d) {
  const a = adm_(token); need_(a, 'con'); d = String(d || ''); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('날짜를 확인해 주세요.');
  const lock = lock_(); try { cpPut_('_close', false, d, a.name); log_('관리자 ' + a.name, '오후음악회 의견 마감', d || '없음'); } finally { lock.releaseLock(); }
  return conPubGet(token);
}
/** 내가 볼 수 있는 참가자: 내가 낸 접수 · 우리 학원 접수 (비회원은 자기 접수만) */
function cpMine_(u) { const o = {}; loadSubs_().forEach(sb => { if (!canEdit_(u, sb)) return; sb.ppl.forEach(p => { if (p.status === '취소') return; const i = (sb.form && sb.form.info && sb.form.info[p.id.slice(sb.no.length + 1)]) || {}; o[p.id] = { n: p.name, a: sb.acad, inst: INST_PF[p.inst || i.inst] || '', con: String(i.concert || '') }; }); }); return o; }
/** 신청자: 공개된 오후음악회 전체 + 내 학생 자리 + 내가 남긴 의견. 다른 학생의 참가자 ID 는 보내지 않음 */
function myCon(token) {
  const u = who_(token), R = cpRows_(), M = cpMine_(u), pos = (R._pos && R._pos.v) || {}, ack = cpAck_();
  const L = Object.keys(R).filter(k => k[0] !== '_' && R[k].on && R[k].v).map(k => Object.assign({ at: R[k].at }, R[k].v)).sort((a, b) => a.d - b.d || String(a.t).localeCompare(String(b.t)) || a.name.localeCompare(b.name, 'ko')), P = cpPosOf_(L);
  const close = cpClose_(R);
  return { ok: true, close, shut: !!close && today_() > close, kinds: CP_KIND,
    list: L.map(x => Object.assign({}, x, { items: x.items.map(it => { const o = Object.assign({}, it, { me: it.ids.filter(id => M[id]) }); delete o.ids; return o; }) })),
    mine: Object.keys(M).filter(id => P[id] || (pos[id] || {}).p || (L.length && /오후/.test(M[id].con))).map(id => { const q = pos[id] || { c: '', p: '' }; return { id, n: M[id].n, a: M[id].a, inst: M[id].inst, at: P[id] || [], was: ack[id] ? (ack[id] === q.c ? '' : ack[id]) : q.p, ok: !!q.c && ack[id] === q.c }; }).sort((a, b) => a.a.localeCompare(b.a, 'ko') || a.n.localeCompare(b.n, 'ko')),
    iss: myIssues_(u).filter(x => x.con) };
}
/** 신청자: 「확인했어요」 — 지금 자리를 확인한 것으로 */
function conAck(token, ids) {
  const u = who_(token); if (u.admin) throw new Error('관리자로 연 화면에서는 대신 확인할 수 없어요.');
  const lock = lock_();
  try { const M = cpMine_(u), R = cpRows_(), pos = (R._pos && R._pos.v) || {}, sh = cpSh_(CPA_SH, CPA_HEAD), old = {}; rows_(CPA_SH).forEach(r => old[String(r['참가자ID'])] = r._row);
    [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(id => M[id] && pos[id] && pos[id].c).forEach(id => { const row = [id, pos[id].c, stamp_(), u.name]; if (old[id]) sh.getRange(old[id], 1, 1, row.length).setValues([row]); else sh.appendRow(row); });
  } finally { lock.releaseLock(); }
  return myCon(token);
}
/** 신청자: 순서를 보고 의견 남기기 → 「문의」 시트 */
function submitConIssue(token, d) {
  const u = who_(token); d = d || {}; const text = String(d.text || '').trim(), id = String(d.pid || ''), cid = String(d.cid || ''), kind = String(d.kind || '');
  if (!CP_KIND.includes(kind)) throw new Error('어떤 의견인지 골라 주세요.'); if (text.length < 2) throw new Error('의견을 적어 주세요.'); if (text.length > 1500) throw new Error('1500자까지 적을 수 있어요.');
  const me = cpMine_(u)[id]; if (!me) throw new Error('내가 신청한 학생만 의견을 남길 수 있어요.');
  const R = cpRows_(), close = cpClose_(R); if (close && today_() > close) throw new Error('의견 받는 기간이 끝났어요.');
  const x = R[cid] && R[cid].on && R[cid].v, z = x && (cpPosOf_([x])[id] || [])[0]; if (!z) throw new Error('순서가 바뀌었어요. 새로 불러와 확인해 주세요.');
  const C = CacheService.getScriptCache(), ck = 'cpi_' + [u.name, id, kind, text].join('|').replace(/\s/g, '').slice(0, 220); if (C.get(ck)) throw new Error('방금 같은 의견을 남겼어요.');
  const lock = lock_(); let no;
  try { const sh = issSheet_(), H = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), row = new Array(H.length).fill(''), put = (k, v) => { const j = H.indexOf(k); if (j >= 0) row[j] = v; };
    no = 'Q' + String(rows_(ISS).reduce((m, r) => Math.max(m, +String(r['번호']).replace(/\D/g, '') || 0), 0) + 1).padStart(3, '0');
    put('번호', no); put('일시', stamp_()); put('이름', u.name); put('학원', me.a); put('화면', CP_W); put('내용', z.t + ' · ' + me.n + ' · ' + z.ko + '\n[' + kind + ']\n' + text); put('상태', '미해결'); put('환경', 'con:' + cid + '|' + id); put('교사ID', u.tid || ''); put('분류', '음악회 · 곡');
    sh.appendRow(row); C.put(ck, '1', 60);
  } finally { lock.releaseLock(); }
  log_(u.name, '문의', no + ' · ' + CP_W);
  return Object.assign(myCon(token), { no });
}
function conSave(token, b) {
  const a = adm_(token); need_(a, 'con');
  const lock = lock_();
  try {
    const c = actCfg_(); const sh = actSheets_();
    if ((+c.conrev || 0) !== (+b.rev || 0)) { lock.releaseLock(); return Object.assign({ conflict: true, msg: '다른 관리자 화면에서 먼저 고쳤어요. 최신 내용으로 다시 불러왔어요.' }, conGet(token)); }
    const t = (s, n) => String(s == null ? '' : s).trim().slice(0, n || 80);
    const okT = s => !s || /^\d{2}:\d{2}$/.test(String(s));
    const concerts = (b.concerts || []).slice(0, 40).map(x => ({ id: t(x.id, 30), name: t(x.name, 60), d: +x.d || 0, cs: t(x.cs, 5), rs: t(x.rs, 5), room: t(x.room, 40), hall: t(x.hall, 40), re: t(x.re, 5), rgap: x.rgap === '' || x.rgap == null ? 30 : Math.max(0, Math.min(600, Math.round(+x.rgap) || 0)), min: Math.max(1, Math.min(60, +x.min || 5)), gap: x.gap === '' || x.gap == null ? 30 : Math.max(0, Math.min(600, Math.round(+x.gap) || 0)), ce: t(x.ce, 5), norh: x.norh ? 1 : 0, grp: t(x.grp, 60), ev: t(x.ev, 40), rsch: x.rsch === 0 || x.rsch === '0' ? 0 : x.rsch ? 1 : '', rl: (Array.isArray(x.rl) ? x.rl : []).slice(0, 80).map(r => [t((r || [])[0], 8), t((r || [])[1], 80)]).filter(r => r[0] && r[1]) }));   /* 12-06 rl = 리허설 순서 [시각, 팀 · 이름] → 전체 스케줄 리허설 칸 */   /* 12-06 ev = 교사 일정 공연 ID */
    { const M = conList_(Object.assign({}, c, { concerts, conorder: b.order || {} })); concerts.forEach(x => { const m = M.find(y => y.id === x.id); if (m && !m.orph) Object.assign(x, { ev: m.ev, d: m.d, cs: m.cs, ce: m.ce, hall: m.hall, grp: m.grp }); }); }   /* 12-06 grp = 오후음악회 여러 날 묶음 */   /* 12-06 리허설 없음 */   /* 11-28 gap = 무대 사이(초) · ce = 공연 끝 */
    concerts.forEach(x => { if (!okT(x.cs) || !okT(x.rs) || !okT(x.ce) || !okT(x.re)) throw new Error(x.name + ': 시간은 09:00 처럼 넣어 주세요.'); });
    const order = {}; concerts.forEach(x => order[x.id] = ((b.order || {})[x.id] || []).map(p => t(p, 60)).filter(Boolean));
    const seen = {}; Object.keys(order).forEach(k => order[k] = order[k].filter(p => seen[p] ? false : (seen[p] = 1)));
    /* 11-28 함께 연주 묶음 · 무대 시간: { 공연id: { g: {참가자: 묶음}, m: {무대키: 분} } } — 순서에 있는 사람만 · 혼자 남은 묶음은 풂 */
    const meta = {}; concerts.forEach(x => { const M = ((b.meta || {})[x.id]) || {}, g = {}, m = {};
      order[x.id].forEach(p => { const v = t((M.g || {})[p], 20); if (v) g[p] = v; });
      Object.keys(g).forEach(p => { if (order[x.id].filter(q => g[q] === g[p]).length < 2) delete g[p]; });
      const keys = new Set(conStages_(order[x.id], { g }).map(st => st.key));
      Object.keys(M.m || {}).forEach(k => { const v = M.m[k]; if (keys.has(k) && v !== '' && v != null && isFinite(+v)) m[k] = Math.max(0, Math.min(60, Math.round(+v * 2) / 2)); });
      const X = {}; order[x.id].filter(p => /^m:/.test(p)).forEach(p => { const v = (M.x || {})[p] || {}; X[p] = { h: v.h ? 1 : 0, ko: t(v.ko, 300), en: t(v.en, 300), pl: (Array.isArray(v.pl) ? v.pl : []).slice(0, 300).map(n => t(n, 60)).filter(Boolean), pi: (Array.isArray(v.pl) ? v.pl : []).slice(0, 300).map((n, i) => t(n, 60) ? t((Array.isArray(v.pi) ? v.pi : [])[i], 80) : null).filter(k => k !== null), si: v.si ? 1 : 0, sa: v.sa ? 1 : 0, gp: Array.isArray(v.gp) && !v.or ? v.gp.slice(0, 60).map(g => [t((g || [])[0], 8), Math.max(0, Math.min(300, Math.round(+(g || [])[1]) || 0))]) : undefined, gx: v.gx ? 1 : undefined,   /* 12-26 연주그룹 · 이 곡만 연주자 따로 */ pp: Array.isArray(v.pl) ? ((v.si || v.sa || Array.isArray(v.gp)) && v.pp ? t(v.pp, 8000) : (v.pl || []).slice(0, 300).map(n => t(n, 60)).filter(Boolean).join(' ').slice(0, 8000)) : t(v.pp, 200),   /* 12-06 악기 · 나이 보이기면 화면이 만든 글 */ tm: t(v.tm, 200), ac: t(v.ac, 300), nt: v.nt ? 1 : 0, sac: v.sac ? 1 : 0, osg: t(v.osg, 80), ens: t(v.ens, 40), or: v.or ? 1 : 0, ok: t(v.ok, 60), cond: t(v.cond, 120), mv: (Array.isArray(v.mv) ? v.mv : []).slice(0, 12).map(z => t(z, 200)).filter(Boolean), min: v.min === '' || v.min == null || !isFinite(+v.min) ? '' : Math.max(0, Math.min(60, Math.round(+v.min * 2) / 2)), cnt: v.cnt === '' || v.cnt == null || !isFinite(+v.cnt) ? '' : String(Math.max(0, Math.min(999, Math.round(+v.cnt)))) }; });   /* 12-06 직접 넣은 줄 · 12-20 앙상블 인원수(cnt)도 저장 */   /* 12-24 사용자: 한 줄 연주자가 40명에서 잘려 책자 인쇄에 뒤 이름이 빠지던 것(바흐 투 바이올린 56명) → 300명까지 */
      const SO = {}; order[x.id].filter(p => !/^m:/.test(p)).forEach(p => { const v = (M.s || {})[p] || {}, ko = t(v.ko, 200), en = t(v.en, 200); if (ko || en) SO[p] = { ko, en }; });   /* 12-15 사용자: 학생마다 책자 한글 · 원어 곡명 (비우면 신청 곡 · 곡 목록) */
      const TM = {}; Object.keys(M.t || {}).forEach(k => { const v = +M.t[k]; if (keys.has(k) && !/^m:/.test(k) && isFinite(v) && v > 0) TM[k] = Math.min(60, Math.round(v * 2) / 2); });   /* 12-29 사용자: 손으로 고친 연주 시간(분) */
      const R = {}; Object.keys(M.r || {}).forEach(k => { const v = +M.r[k]; if (keys.has(k) && isFinite(v) && v > 0) R[k] = Math.min(3600, Math.round(v)); });   /* 12-16 사용자: 곡마다 리허설 길이(초) — 비우면 기본 시간 + 곡 사이 */
      const SB = {}; order[x.id].filter(p => !/^m:/.test(p)).forEach(p => { const v = (M.sb || {})[p]; if (v != null) SB[p] = t(v, 160); });   /* 12-21 사용자: 오후음악회 순서 정할 때(확인할 때) 곡 = 기준 → 바뀌면 「바뀐 곡 모아 보기」 */
      const OUT = (Array.isArray(M.out) ? M.out : []).slice(-60).map(o => ({ pid: t((o || {}).pid, 60), n: t(o.n, 40), a: t(o.a, 60), no: Math.max(0, Math.min(999, +o.no || 0)) || '', sg: t(o.sg, 160), why: t(o.why, 60), at: t(o.at, 20) })).filter(o => o.pid);   /* 12-21 순서에서 저절로 빠진 사람 기록 */
      const B = {}; Object.keys(M.b || {}).forEach(k => { const v = +M.b[k]; if (keys.has(k) && isFinite(v) && v > 0) B[k] = Math.min(3600, Math.round(v)); });   /* 12-21 리허설 쉬는 시간(초) — 화면은 있었는데 저장이 빠졌던 것 */
      const AD = {}; Object.keys(M.a || {}).forEach(k => { if (!keys.has(k) || /^m:/.test(k)) return; const L = (Array.isArray(M.a[k]) ? M.a[k] : []).slice(0, 20).map(o => ({ k: t((o || {}).k, 60), p: ['1st', '2nd'].includes((o || {}).p) ? o.p : '' })).filter(o => o.k && !/^m:/.test(o.k)); if (L.length) AD[k] = L; });   /* 12-21 사용자: 함께 연주 무대에 신청 안 한 추가 연주자 (바흐 투바 1st · 2nd 맞추기) — 다른 무대 · 오후 안 하는 학생도 */
      if (Object.keys(g).length || Object.keys(m).length || Object.keys(X).length || Object.keys(SO).length || Object.keys(R).length || Object.keys(SB).length || OUT.length || Object.keys(B).length || Object.keys(AD).length || Object.keys(TM).length) meta[x.id] = { g, m, t: TM, x: X, s: SO, r: R, sb: SB, out: OUT, b: B, a: AD }; });
    [concerts, order, meta].forEach(v => { if (JSON.stringify(v).length > 400000) throw new Error('내용이 너무 길어요.'); });   /* 12-24 한도 넘으면 순서만 저장되고 내용은 빠지던 것 — 쓰기 전에 모두 확인 · DB라 한도 늘림 */
    const put = (k, v) => { const s = JSON.stringify(v); const r = rows_(SH.ACTCFG).find(x => String(x['항목']) === k); if (r) sh.cfg.getRange(r._row, 2).setValues([[s]]); else sh.cfg.appendRow([k, s]); };
    put('concerts', concerts); put('conorder', order); put('conmeta', meta); if (b.songClose !== undefined) { const sc = /^\d{4}-\d{2}-\d{2}$/.test(String(b.songClose || '')) ? String(b.songClose) : ''; put('songClose', sc); if (sc !== String(c.songClose || '')) songCloseNotice_(sc, a.name); }   /* 12-21 곡 고치기 마감 = 안내용(막지 않음) · 공지사항 「중요 · 팝업」 자동 */ put('conrev', (+c.conrev || 0) + 1);
    // 보기용 시트
    const ss = SpreadsheetApp.getActive(); let cs = ss.getSheetByName(SH.CON); if (!cs) { cs = ss.insertSheet(SH.CON); cs.appendRow(CON_HEAD); }
    const info = {}; loadSubs_().forEach(sb => sb.ppl.forEach(p => { const k = p.id.slice(sb.no.length + 1); const i = (sb.form && sb.form.info && sb.form.info[k]) || {}; info[p.id] = { p, sb, i }; }));
    const days = c.days || []; const hm = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
    const fmt = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
    const rows = [];
    const fs = n => fmt(Math.floor(n / 60)) + (n % 60 ? ':' + String(n % 60).padStart(2, '0') : '');
    concerts.forEach(x => { const live = order[x.id].filter(pid => info[pid] && info[pid].p.status !== '취소'), ST = conStages_(live, meta[x.id]), at = {}; let cur = x.cs ? hm(x.cs) * 60 : null;
      ST.forEach((st, i) => { const mn = conStageMin_(st, meta[x.id], st.ids.map(p => info[p])); st.ids.forEach(pid => at[pid] = { no: i + 1, mn, t: cur == null ? '' : "'" + fs(cur), r: x.rs ? "'" + fmt(hm(x.rs) + i * x.min) : '' }); if (cur != null) cur += Math.round(mn * 60) + (i < ST.length - 1 ? x.gap : 0); });
      order[x.id].forEach((pid, idx) => { if (/^m:/.test(pid)) return; const s = info[pid]; const gone = !s || s.p.status === '취소', A = at[pid] || {};
      rows.push([x.name, days[x.d] || '', "'" + (x.cs || ''), idx + 1, gone ? '(취소)' : A.r || '', x.room, pid, s ? s.p.name : '', s ? s.sb.acad : '', s ? (s.p.inst || s.i.inst || '') : '', s ? s.i.prog || '' : '', s ? (s.i.other ? [s.i.oc, s.i.ot].filter(Boolean).join(' · ') : s.i.song || '') : '', gone ? '' : A.no || '', gone ? '' : A.mn || '', gone ? '' : A.t || '']); }); });
    const last = cs.getLastRow(); if (last > 1) cs.getRange(2, 1, last - 1, CON_HEAD.length).clearContent();
    if (rows.length) cs.getRange(2, 1, rows.length, CON_HEAD.length).setValues(rows);
    try { const hr = cs.getRange(1, 1, 1, CON_HEAD.length); if (String(cs.getRange(1, CON_HEAD.length).getValue()) !== CON_HEAD[CON_HEAD.length - 1]) hr.setValues([CON_HEAD]); } catch (e) {}
    log_('관리자 ' + a.name, '음악회 순서 저장', concerts.length + '개 공연 · ' + rows.length + '명');
    return { ok: true, rev: (+c.conrev || 0) + 1 };
  } finally { try { lock.releaseLock(); } catch (x) {} }
}

/* ================= 예산 · 결산 =================
 * 시트 「예산결산」: 항목 · 값(JSON) · 설명. 값이 길면 plan, plan2 … 로 45,000자씩 나눠 저장 + rev(동시 수정 막기)
 * plan = { base, mix, inc, lines }
 *   base: n 예상 인원(유료 참가자) · rmix 차수 비율 [1차, 2차 …] (참가비 금액은 캠프 설정 참가비표에서 불러옴) · fx 환율 {USD, JPY} · cut 수입에서 떼는 몫 {pct, parts:[[이름, %]…]}
 *         hotelFix 인원별 손익에서 호텔(객실·식사·홀)을 계약대로 고정할지 · sMin/sMax/sStep 인원표 범위
 *   mix:  참가자격별 인원 비율(평균 참가비 계산용) {참가자격: 인원}
 *   inc:  참가비 밖 수입 줄 { id, name, amt(예산), cur, scale, sys(접수 입금에 이미 들어감), act(실제), memo }
 *   lines: 지출 줄 { id, cat, name, unit, qty, times, cur, scale('fixed'|'person'), guar(보증 최소 수량), auto, conf(확정·견적), paid(지급), date, how, memo }
 * 권한: 메뉴 bplan(예산 계획) · bset(결산). 보기 = budData, 편집 = budSave */
const BUD_SH = '예산결산';
const BUD_CATS = ['room', 'meal', 'hall', 'prof', 'teach', 'staff', 'print', 'equip', 'ad', 'bus', 'schol', 'etc'];
const BUD_CUR = ['KRW', 'USD', 'JPY'];
const BUD_HOW = ['', '통장', '카드', '현금', '달러', '엔화', '기타'];
function budSeed_() {
  let k = 0; const L = o => Object.assign({ id: 'l' + (++k), unit: 0, qty: 1, times: 1, cur: 'KRW', scale: 'fixed', guar: '', auto: '', conf: '', paid: '', date: '', how: '', memo: '' }, o);
  let j = 0; const I = o => Object.assign({ id: 'i' + (++j), amt: 0, cur: 'KRW', scale: 'fixed', sys: false, act: '', memo: '' }, o);
  return {
    base: { n: 600, rmix: [474, 39, 7], fx: { USD: 1450, JPY: 9.5 }, cut: { pct: 10, parts: [['7%', 7], ['3%', 3]] }, hotelFix: true, sMin: 350, sMax: 700, sStep: 25 },
    mix: { '학생': 266, '교사': 95, '연수생': 26, '회원의 악기하는 자녀': 20, '회원의 첫번째 보호자': 69, '회원의 그외 악기 안하는 동반가족': 29, '동반가족 중 15개월 미만': 1, '비회원 학생': 2, '비회원 보호자': 2 },
    inc: [
      I({ name: '추가 레슨 · 마스터클래스', amt: 4200000, scale: 'person', sys: true, memo: '26 여름: 추가 레슨 24명 · 마스터클래스 9명 · 접수 입금에 함께 들어옴' }),
      I({ name: '해외 참가 달러 수입', amt: 0, cur: 'USD', memo: '26 겨울 $29,495 (통장 밖 · 환전 25,000,000원)' }),
      I({ name: '기타 수입 (식비 · 티켓 등)', amt: 0, memo: '26 여름 식비 270,000 · 티켓 260,000' })],
    lines: [
      L({ cat: 'room', name: '객실 S25 · S30 (4인실)', unit: 135000, qty: 200, times: 4, scale: 'person', memo: '스플라스 리솜 견적 26.10.21 · 600명 기준 · 4박' }),
      L({ cat: 'meal', name: '조식 (자율배식)', unit: 12000, qty: 540, times: 4, scale: 'person', auto: 'meal', memo: '1/12~15 · 보증인원 = 비용 (메뉴 변경 3일 전까지)' }),
      L({ cat: 'meal', name: '중식 · 석식 (자율배식)', unit: 12000, qty: 640, times: 7, scale: 'person', auto: 'meal', memo: '1/11 석식 ~ 1/14 석식' }),
      L({ cat: 'hall', name: '연회장 7곳 일괄 (그랜드홀 · 루비노홀 · 스페이스 · 스튜디오)', unit: 3000000, memo: '빔프로젝터 · 인터넷 포함' }),
      L({ cat: 'prof', name: '내국 교수진', unit: 26950000, memo: '26 겨울 실지출' }),
      L({ cat: 'prof', name: '외국 교수진', unit: 14300000, memo: '26 겨울 실지출 ($7,895 + ¥297,000)' }),
      L({ cat: 'teach', name: '교사 수당', unit: 200000, qty: 95, scale: 'person', auto: 'teach', memo: '26 겨울 실지출 19,000,000' }),
      L({ cat: 'staff', name: '스텝', unit: 2650000, memo: '26 겨울 실지출' }),
      L({ cat: 'staff', name: '외부 연주자', unit: 10000000, memo: '26 겨울 실지출 (예산 900,000에서 크게 늘었던 항목)' }),
      L({ cat: 'print', name: '프로그램북', unit: 1266000 }),
      L({ cat: 'print', name: '악보', unit: 300000 }),
      L({ cat: 'equip', name: '피아노 대여 · 조율', unit: 1650000, memo: '그랜드1 · 업라이트2' }),
      L({ cat: 'ad', name: '잡지 광고', unit: 1000000 }),
      L({ cat: 'bus', name: '버스비 지원', unit: 3700000 }),
      L({ cat: 'schol', name: '장학금', unit: 5900000, auto: 'schol', memo: '학생 30명↑ 120만 · 20명↑ 80만 · 10명↑ 40만 + 첼로 지원' }),
      L({ cat: 'etc', name: '호텔 기타 (음료 · 추가 침구 등)', unit: 2000000 }),
      L({ cat: 'etc', name: '잡비', unit: 1500000 })]
  };
}
function budRead_() {
  const R = rows_(BUD_SH); let rev = 0; const parts = [];
  R.forEach(r => { const k = String(r['항목'] || ''), v = String(r['값'] == null ? '' : r['값']);
    if (k === 'rev') rev = +v || 0; else { const m = k.match(/^plan(\d*)$/); if (m) parts.push([+(m[1] || 1), v]); } });
  if (!parts.length) return { plan: null, rev };
  try { return { plan: JSON.parse(retype_(parts.sort((a, b) => a[0] - b[0]).map(x => x[1]).join(''))), rev }; } catch (x) { return { plan: null, rev, err: '예산결산 시트의 값을 읽지 못했어요.' }; }
}
function budCanSee_(a) { if (!a.sup && !['bplan', 'bset'].some(k => a.perms[k] === '보기' || a.perms[k] === '편집')) throw new Error('예산 · 결산을 볼 권한이 없어요.'); }
function budData(token) {
  const a = adm_(token); budCanSee_(a);
  const r = budRead_();
  let schol = 0, scholN = 0; try { scholRows_().forEach(x => { if (x.state === '해당 없음') return; const v = x.amt === '' || x.amt == null ? +x.base || 0 : +x.amt || 0; schol += v; if (v) scholN++; }); } catch (x) {}
  let lessons = 0; try { lessons = lessons_().length; } catch (x) {}
  let rooms = 0; try { rooms = rooms_().filter(x => (x.occ || []).length).length; } catch (x) {}
  const c = camp_();
  let pay = null; try { pay = payData_(); } catch (x) { pay = { err: x.message }; }
  return { plan: r.plan || budSeed_(), rev: r.rev, seeded: !r.plan, err: r.err || '', auto: { schol, scholN, lessons, rooms }, fees: c.fees, rounds: c.rounds.map(x => x.n), camp: c.base, pay };
}
/** 결산 › 교사 · 교수 정산: 교사 일정 역할 횟수 · 개인레슨 칸 수 · 마스터클래스 신청 학생 수 (단가 · 세금은 화면 + 예산결산 plan.pay) */
function payData_() {
  const c = actCfg_(), ppl = actPeople_(c.people), evs = actEvents_();
  const cnt = {}, reh = {}, roles = {};
  evs.forEach(e => {
    if (e.title === '마스터클래스') return;   // 마스터클래스는 교수 레슨비(신청 학생 수)로
    const cat0 = ACT_CATS.includes(e.type) ? e.type : (e.type === '리허설' ? '공연' : '레슨'), cat = cat0 === 'Orch 수업' || (cat0 === '레슨' && /^orch/i.test(e.title || '')) ? '공연' : cat0;   /* 11-21: 정산 묶음(공연|악장 …)은 예전 그대로 */
    const main = cat !== '공연' || !e.stage || e.stage === '본공연';
    e.ppl.forEach(z => { if (!z || !z.n) return; const k = cat + '|' + (z.r || '수업'); roles[k] = 1; const T = main ? cnt : reh; (T[z.n] = T[z.n] || {})[k] = ((T[z.n] || {})[k] || 0) + 1; });
  });
  const les = {}; try { lessons_().forEach(x => { les[x.pr] = (les[x.pr] || 0) + 1; }); } catch (x) {}
  const mc = {}; try { loadSubs_().forEach(sb => sb.ppl.forEach(p => { if (p.status === '취소') return; const i = (sb.form && sb.form.info && sb.form.info[p.id.slice(sb.no.length + 1)]) || {}; (i.mc || []).forEach(m => { mc[m] = (mc[m] || 0) + 1; }); })); } catch (x) {}
  const profs = profs_().filter(p => p.on || les[p.name] || mc[p.name]).map(p => ({ n: p.name, inst: p.inst, org: p.org, fee: p.fee, lesson: p.lesson, mc: p.mc }));
  const TS = teachers_(), byId = {}, byNm = {}; TS.forEach(t => { byId[t.id] = t; const k = t.name.replace(/\s/g, ''); (byNm[k] = byNm[k] || []).push(t); });
  const mem = (tid, n) => { const t = (tid && byId[tid]) || ((byNm[String(n).replace(/\s/g, '')] || []).length === 1 ? byNm[String(n).replace(/\s/g, '')][0] : null); return t ? { tid: t.id, acct: t.acct, rrn: t.rrn, inc: t.inc } : { tid: '', acct: false, rrn: false, inc: '' }; };
  return { ppl: ppl.map(p => Object.assign({ id: p.id, n: p.n, kind: p.kind, acad: p.acad || '', inst: p.inst || '', cx: !!p.cx, out: !!p.out }, mem(p.tid, p.n))), cnt, reh, roles: Object.keys(roles).sort(), les, mc,
    profs: profs.map(p => Object.assign(p, mem('', p.n))), sent: (() => { const sh = SpreadsheetApp.getActive().getSheetByName('정산'); return sh ? String(sh.getRange(1, 8).getNote() || '') : ''; })() };
}
/** 결산 › 「회원관리로 보내기」: 사람별 지급액 · 세율을 이 시트 「정산」 탭에 통째로 씀 → 회원관리 통장 › 지급 › 「캠프 정산 불러오기」 (계좌 · 주민번호는 회원관리에만) */
function paySend(token, rows) {
  const a = adm_(token); need_(a, ['bset']);
  const L = (rows || []).slice(0, 800).map(r => [String(r.tid || '').slice(0, 20), String(r.n || '').slice(0, 40), String(r.what || '').slice(0, 60), Math.max(0, Math.round(+r.g || 0)), ['3.3', '8.8', '0'].includes(String(r.rate)) ? String(r.rate) : '3.3', String(r.memo || '').slice(0, 200)]).filter(r => r[1] && r[3] > 0);
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName('정산'); if (!sh) sh = ss.insertSheet('정산');
    sh.clearContents(); const head = ['교사ID', '이름', '내용', '지급액', '세율', '메모'];
    sh.getRange(1, 1, L.length + 1, head.length).setNumberFormat('@').setValues([head].concat(L.map(r => r.map(String)))); sh.setFrozenRows(1); sh.getRange(1, 1, 1, head.length).setFontWeight('bold');
    const at = stamp_(); sh.getRange(1, 8).setValue('보낸 때').setNote(at + ' · ' + a.name + ' · ' + L.length + '명');
    log_('관리자 ' + a.name, '정산 보내기', L.length + '명 · ' + L.reduce((t, r) => t + r[3], 0) + '원');
    return { n: L.length, at: at + ' · ' + a.name + ' · ' + L.length + '명' };
  } finally { lock.releaseLock(); }
}
/** 선생님 화면 「내 수당」 (숨김 · 설정 「수당 공개」 = 예일 때만): 「정산」 탭에서 내 줄 */
function myPay_(tid, name) {
  if (setting_('수당 공개') !== '예') return null;
  const sh = SpreadsheetApp.getActive().getSheetByName('정산'); if (!sh || sh.getLastRow() < 2) return null;
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getDisplayValues();
  const L = v.filter(r => (tid && r[0] === tid) || (!r[0] && r[1] === name)).map(r => ({ what: r[2], g: +r[3] || 0, rate: r[4], memo: r[5] }));
  return L.length ? L : null;
}
function budSave(token, plan, rev) {
  const a = adm_(token); need_(a, ['bplan', 'bset']);
  const n = v => { const x = Math.round((+v || 0) * 100) / 100; return isFinite(x) ? x : 0; }, opt = v => v === '' || v == null ? '' : n(v);
  const s = (v, m) => String(v == null ? '' : v).trim().slice(0, m || 120), okD = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
  const p = plan || {}, b = p.base || {}, fx = b.fx || {}, cut = b.cut || {};
  const base = { n: Math.max(1, Math.round(+b.n || 0)), rmix: (Array.isArray(b.rmix) ? b.rmix : []).slice(0, 6).map(v => Math.max(0, n(v))), fx: { USD: Math.max(0, n(fx.USD)), JPY: Math.max(0, n(fx.JPY)) },
    cut: { pct: Math.max(0, Math.min(100, n(cut.pct))), parts: (cut.parts || []).slice(0, 6).map(x => [s(x[0], 20), Math.max(0, Math.min(100, n(x[1])))]).filter(x => x[0]) },
    hotelFix: !!b.hotelFix, sMin: Math.max(1, Math.round(+b.sMin || 300)), sMax: Math.max(1, Math.round(+b.sMax || 700)), sStep: Math.max(1, Math.round(+b.sStep || 25)) };
  if (base.sMax <= base.sMin) throw new Error('인원표의 끝 인원을 시작 인원보다 크게 넣어 주세요.');
  if ((base.sMax - base.sMin) / base.sStep > 80) throw new Error('인원표 줄이 너무 많아요. 간격을 넓혀 주세요.');
  const mix = {}; FEE_TYPES.forEach(t => { const v = Math.max(0, Math.round(+((p.mix || {})[t]) || 0)); if (v) mix[t] = v; });
  const ids = {}; const uid = (x, pre) => { let id = s(x, 20) || pre + Utilities.getUuid().slice(0, 6); while (ids[id]) id = pre + Utilities.getUuid().slice(0, 6); ids[id] = 1; return id; };
  const inc = (p.inc || []).slice(0, 60).map(x => ({ id: uid(x.id, 'i'), name: s(x.name, 60), amt: n(x.amt), cur: BUD_CUR.includes(x.cur) ? x.cur : 'KRW', scale: x.scale === 'person' ? 'person' : 'fixed', sys: !!x.sys, act: opt(x.act), memo: s(x.memo, 300) })).filter(x => x.name);
  const lines = (p.lines || []).slice(0, 200).map(x => ({ id: uid(x.id, 'l'), cat: BUD_CATS.includes(x.cat) ? x.cat : 'etc', name: s(x.name, 80), unit: n(x.unit), qty: n(x.qty === '' || x.qty == null ? 1 : x.qty), times: n(x.times === '' || x.times == null ? 1 : x.times),
    cur: BUD_CUR.includes(x.cur) ? x.cur : 'KRW', scale: x.scale === 'person' ? 'person' : 'fixed', guar: opt(x.guar), auto: ['schol', 'teach', 'meal', 'room', 'plesson'].includes(x.auto) ? x.auto : '',
    conf: opt(x.conf), paid: opt(x.paid), date: okD(x.date), how: BUD_HOW.includes(x.how) ? x.how : '', memo: s(x.memo, 300) })).filter(x => x.name);
  const py = p.pay || {}, per = {}, sn = v => { const x = opt(v); return x === '' ? '' : x; };
  const items = (Array.isArray(py.items) ? py.items : []).slice(0, 30).map(x => ({ id: s(x.id, 16) || 'i' + Utilities.getUuid().slice(0, 5), name: s(x.name, 20) || '항목', rate: Math.max(0, n(x.rate)), rule: ['count', 'once', 'max'].includes(x.rule) ? x.rule : 'count',
    n: Math.max(1, Math.min(20, Math.round(+x.n || 1))), train: !!x.train, roles: (Array.isArray(x.roles) ? x.roles : []).slice(0, 60).map(k => s(k, 60)).filter(Boolean) }));
  Object.keys(py.per || {}).slice(0, 800).forEach(k => { const x = py.per[k] || {}, o = { adj: sn(x.adj), fin: sn(x.fin), les: sn(x.les), mc: sn(x.mc), why: s(x.why, 120), inc: ['3.3', '8.8', '0'].includes(String(x.inc)) ? String(x.inc) : '', noLes: !!x.noLes, cur: ['USD', 'JPY'].includes(String(x.cur)) ? String(x.cur) : '' };   /* 12-21 사용자: 외국교수 달러 · 엔화 금액 */
    o.fa = o.cur ? sn(x.fa) : ''; if (!o.cur) delete o.cur; if (o.fa === '') delete o.fa;
    if (o.adj !== '' || o.fin !== '' || o.les !== '' || o.mc !== '' || o.why || o.inc || o.noLes || o.cur) per[s(k, 80)] = o; });
  const pay = { items, reh: !!py.reh, lesRate: Math.max(0, n(py.lesRate == null ? 50000 : py.lesRate)), mcRate: Math.max(0, n(py.mcRate)), mcFee: !!py.mcFee, free: Math.max(0, n(py.free == null ? 50000 : py.free)), what: s(py.what, 40), per };
  const json = JSON.stringify({ base, mix, inc, lines, pay });
  const lock = lock_();
  try {
    const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(BUD_SH);
    if (!sh) { sh = ss.insertSheet(BUD_SH); sh.getRange(1, 1, 1, 3).setValues([['항목', '값', '설명']]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('B:B').setNumberFormat('@'); }
    const cur = budRead_();
    if ((+rev || 0) !== (cur.rev || 0)) throw new Error('다른 분이 먼저 예산 · 결산을 바꿨어요. 새로 불러온 뒤 다시 해 주세요.');
    const vals = []; for (let i = 0; i * JSON_CHUNK < json.length; i++) vals.push(['plan' + (i ? i + 1 : ''), json.slice(i * JSON_CHUNK, (i + 1) * JSON_CHUNK), i ? '앞 줄에 이어짐' : '예산 계획 · 결산 (관리자 예산 · 결산 메뉴에서 바꿈 · 직접 고치지 마세요)']);
    vals.push(['rev', String((cur.rev || 0) + 1), '바꾼 횟수 (건드리지 마세요)']);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).clearContent();
    sh.getRange(2, 1, vals.length, 3).setValues(vals);
    log_('관리자 ' + a.name, '예산 · 결산 저장', '수입 줄 ' + inc.length + ' · 지출 줄 ' + lines.length + ' · 예상 인원 ' + base.n);
  } finally { lock.releaseLock(); }
  return budData(token);
}

/* ---------- 공유 미리보기(OG) 11-01: 깃허브 공유 페이지(app.suzukimusickorea.org)의 og 태그 · 이미지를 관리자 화면에서 고침 ----------
 * 토큰: 스크립트 속성 GITHUB_TOKEN (관리자 화면 「깃허브 토큰 등록」, redica1/suzuki 「Contents: Read and write」만 준 fine-grained 토큰)
 * 매니페스트에 https://www.googleapis.com/auth/script.external_request 가 있어야 함 */
const OG_PAGES = { camp: 'camp/index.html', intl: 'camp/intl.html', new: 'camp/new.html', parent: 'camp/parent.html', mapo: 'camp/p/mapo.html', misa: 'camp/p/misa.html' };   /* 11-24 학원별 학부모 신청 주소도 (camp/p/학원.html · 그림 camp/p/og-학원.jpg) */
const OG_REPO = 'redica1/suzuki', OG_BASE = 'https://app.suzukimusickorea.org/';
/** 편집기에서 한 번 실행 → 「외부 서비스에 연결」 권한 허용 창이 떠요 (OG 저장 권한 오류 고치기) */
function ogAuth() { const r = UrlFetchApp.fetch('https://api.github.com/repos/' + OG_REPO, { muteHttpExceptions: true }); Logger.log('깃허브 연결 ' + r.getResponseCode() + ' · 이제 배포 관리 › 새 버전으로 다시 배포하세요'); }
function ogTok_() { return PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN') || ''; }
function ogGh_(method, path, body) {
  const tok = ogTok_(); if (!tok) throw new Error('깃허브 토큰이 아직 없어요. 아래 「깃허브 토큰 등록」을 먼저 해 주세요.');
  const o = { method, headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, muteHttpExceptions: true };
  if (body) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch('https://api.github.com/repos/' + OG_REPO + (path ? '/contents/' + path : ''), o), c = r.getResponseCode();
  if (c === 404 && method === 'get') return null;
  if (c >= 300) throw new Error('깃허브가 거절했어요 (' + c + '). 토큰 권한(Contents 쓰기)을 확인해 주세요. ' + r.getContentText().slice(0, 160));
  return JSON.parse(r.getContentText());
}
const ogEsc_ = s => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ogDec_ = s => String(s || '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function ogMeta_(html, attr, key) { const m = html.match(new RegExp('<meta ' + attr + '="' + key.replace(/[.:]/g, '\\$&') + '" content="([^"]*)"[^>]*>')); return m ? ogDec_(m[1]) : ''; }
function ogSet_(html, attr, key, val, after) {
  const re = new RegExp('<meta ' + attr + '="' + key.replace(/[.:]/g, '\\$&') + '" content="[^"]*"[^>]*>'), tag = '<meta ' + attr + '="' + key + '" content="' + ogEsc_(val) + '">';
  if (re.test(html)) return html.replace(re, tag);
  const a = after && html.match(new RegExp('<meta [^>]*' + after.replace(/[.:]/g, '\\$&') + '[^>]*>'));
  return a ? html.replace(a[0], a[0] + '\n' + tag) : html.replace('</head>', tag + '\n</head>');
}
function ogPage_(key) { const p = OG_PAGES[key]; if (!p) throw new Error('고칠 수 없는 페이지예요.'); return p; }
function ogGet(token, key) {
  const a = adm_(token); needCamp_(a, 1);
  const path = ogPage_(key), has = !!ogTok_();
  let html = '';
  try { if (has) { const f = ogGh_('get', path); html = f ? Utilities.newBlob(Utilities.base64Decode(f.content.replace(/\n/g, ''))).getDataAsString('UTF-8') : ''; }
        else html = UrlFetchApp.fetch('https://raw.githubusercontent.com/' + OG_REPO + '/main/' + path + '?t=' + Date.now(), { muteHttpExceptions: true }).getContentText('UTF-8'); }
  catch (e) { return { ok: true, hasToken: has, err: e.message, url: OG_BASE + path.replace(/index\.html$/, '') }; }
  return { ok: true, hasToken: has, url: OG_BASE + path.replace(/index\.html$/, ''), title: ogMeta_(html, 'property', 'og:title'), desc: ogMeta_(html, 'property', 'og:description'), image: ogMeta_(html, 'property', 'og:image') };
}
function ogToken(token, tok) {
  const a = adm_(token); needCamp_(a);
  tok = String(tok || '').trim(); if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(tok)) throw new Error('깃허브 토큰 모양이 아니에요 (github_pat_… 로 시작).');
  const r = UrlFetchApp.fetch('https://api.github.com/repos/' + OG_REPO, { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('이 토큰으로 ' + OG_REPO + ' 저장소를 열 수 없어요 (' + r.getResponseCode() + ').');
  const j = JSON.parse(r.getContentText()); if (j.permissions && j.permissions.push === false) throw new Error('이 토큰은 쓰기 권한이 없어요. 「Contents: Read and write」로 다시 만들어 주세요.');
  PropertiesService.getScriptProperties().setProperty('GITHUB_TOKEN', tok);
  return { ok: true };
}
function ogSave(token, key, d) {
  const a = adm_(token); needCamp_(a); d = d || {};
  const path = ogPage_(key), dir = path.replace(/[^/]*$/, ''), title = String(d.title || '').trim().slice(0, 90), desc = String(d.desc || '').trim().slice(0, 200);
  if (!title) throw new Error('제목을 넣어 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    let img = '';
    if (d.img) {
      const m = String(d.img).match(/^data:image\/(png|jpeg);base64,(.+)$/); if (!m) throw new Error('이미지는 PNG · JPG 만 돼요.');
      if (m[2].length > 2800000) throw new Error('이미지가 너무 커요 (2MB 까지).');
      const ip = dir + 'og-' + key + '.' + (m[1] === 'png' ? 'png' : 'jpg'), old = ogGh_('get', ip);
      ogGh_('put', ip, { message: 'OG 이미지 바꿈 · ' + key + ' (관리자 ' + a.name + ')', content: m[2], sha: old ? old.sha : undefined });
      img = OG_BASE + ip + '?v=' + Date.now().toString(36);
    }
    if (!img && d.pick) { const pk = String(d.pick); if (!/^camp\/[\w\-\/]+\.(png|jpe?g)$/.test(pk) || /\.\./.test(pk)) throw new Error('고를 수 없는 그림이에요.'); img = OG_BASE + pk + '?v=' + Date.now().toString(36); }   /* 11-24 만들어 둔 그림 쓰기 */
    const f = ogGh_('get', path); if (!f) throw new Error('페이지 파일을 찾지 못했어요: ' + path);
    let html = Utilities.newBlob(Utilities.base64Decode(f.content.replace(/\n/g, ''))).getDataAsString('UTF-8');
    html = ogSet_(html, 'property', 'og:title', title, 'og:type');
    html = ogSet_(html, 'property', 'og:description', desc, 'og:title');
    html = ogSet_(html, 'name', 'description', desc, 'viewport');
    if (img) { html = ogSet_(html, 'property', 'og:image', img, 'og:url'); html = ogSet_(html, 'name', 'twitter:card', 'summary_large_image', 'og:image'); }
    ogGh_('put', path, { message: 'OG 바꿈 · ' + key + ' (관리자 ' + a.name + ')', content: Utilities.base64Encode(html, Utilities.Charset.UTF_8), sha: f.sha });
  } finally { lock.releaseLock(); }
  return ogGet(token, key);
}


/* ================= 분실물 (11-03) =================
 * 누구나 올림: 로그인한 선생님 또는 「일정 찾기」에 이름 · 휴대전화로 들어온 사람.
 * 「제 거예요」는 각자 알아서(운영진 확인 없음). 주인이 누르면 「주인 찾음」, 누른 사람이나 올린 사람이 되돌릴 수 있음.
 * 사진: 화면에서 줄여서 보냄 → 큰 사진은 드라이브 「캠프 분실물 사진 (캠프ID)」(비공개), 작은 사진은 시트 칸에 글자로. 화면에는 서버를 거쳐서만 보임 */
const LOST = '분실물', LOST_HEAD = ['번호', '등록일시', '등록자', '등록자 구분', '찾은 곳', '설명', '사진ID', '작은사진', '상태', '주인', '주인 구분', '찾은일시', '본인키', '주인키', '보관 장소'];
function lostSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(LOST); if (!sh) { sh = ss.insertSheet(LOST); sh.appendRow(LOST_HEAD); } else { const h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0]; if (h.indexOf('보관 장소') < 0) sh.getRange(1, h.filter(String).length + 1).setValue('보관 장소'); } return sh; }
function lostFolder_() { const n = '캠프 분실물 사진 ' + camp_().base.id, it = DriveApp.getFoldersByName(n); return it.hasNext() ? it.next() : DriveApp.createFolder(n); }
function lostApiT(token, req) { const u = who_(token); return lost_({ key: 'T:' + u.name, name: u.name, kind: '선생님' }, req || {}); }
function lostApiF(req, tok) { const G0 = findGate_(); if (!G0.open) return G0; let v; try { v = findTok_(tok); } catch (e) { return { ok: false, needIn: true, msg: '처음 화면에서 이름 · 휴대전화를 넣어 주세요.' }; }
  const [nm, p4, an] = String(v).split('|'); const op = String((req || {}).op || 'list');
  if (an === 'A' && op !== 'list' && op !== 'photo') return { ok: false, needName: true, msg: '분실물을 올리거나 「제 거예요」를 누르려면 이름 · 휴대전화를 넣어 주세요. (메뉴 아래 「이름 넣기」)' };   /* 11-29 방문자는 보기만 */
  return lost_({ key: 'F:' + nm + '|' + p4, name: nm, kind: '참가자' }, req || {}); }
function lost_(me, req) {
  const op = String(req.op || 'list'), a = req.a || {};
  const rows = () => rows_(LOST).filter(r => String(r['번호'] || ''));
  const mask = n => { n = String(n || ''); return n.length <= 1 ? n : n.length === 2 ? n[0] + '*' : n[0] + '*'.repeat(n.length - 2) + n.slice(-1); };
  const ts = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'M/d HH:mm') : String(v || '').replace(/^\d{4}-0?(\d+)-0?(\d+)\s+(\d+:\d+).*$/, '$1/$2 $3');
  const out = r => ({ id: String(r['번호']), at: ts(r['등록일시']), by: mask(r['등록자']), byKind: String(r['등록자 구분'] || ''), where: String(r['찾은 곳'] || ''), desc: String(r['설명'] || ''), th: String(r['작은사진'] || ''), pic: !!String(r['사진ID'] || ''),
    keep: String(r['보관 장소'] || ''), st: String(r['상태'] || '보관 중'), owner: mask(r['주인']), ownAt: ts(r['찾은일시']), mine: String(r['본인키']) === me.key, myClaim: String(r['주인키']) === me.key });
  if (op === 'list') { lostSheet_(); return { ok: true, me: me.name, items: rows().filter(r => String(r['상태']) !== '삭제').map(out).reverse() }; }
  if (op === 'photo') { const r = rows().find(x => String(x['번호']) === String(a.id)); if (!r || !r['사진ID']) return { ok: false, msg: '사진이 없어요.' };
    try { const b = driveRelay_('get', { id: String(r['사진ID']) }); return { ok: true, img: 'data:' + b.mime + ';base64,' + b.b64 }; } catch (e) { return { ok: false, msg: '사진을 불러오지 못했어요.' }; } }
  const C = CacheService.getScriptCache(), rk = 'lost_' + me.key; if (op === 'add' && C.get(rk)) return { ok: false, msg: '방금 올렸어요. 20초 뒤에 다시 올려 주세요.' };
  const lock = lock_();
  try {
    const sh = lostSheet_();
    if (op === 'add') {
      const where = String(a.where || '').trim().slice(0, 40), desc = String(a.desc || '').trim().slice(0, 200), th = String(a.th || '');
      if (!a.img && !desc) return { ok: false, msg: '사진이나 설명을 넣어 주세요.' };
      if (th.length > 45000) return { ok: false, msg: '작은 사진이 너무 커요. 다시 골라 주세요.' };
      if (a.img && String(a.img).length > 1500000) return { ok: false, msg: '사진이 너무 커요. 다시 골라 주세요.' };
      let pid = ''; if (a.img) { const m = String(a.img).match(/^data:(image\/\w+);base64,(.+)$/); if (!m) return { ok: false, msg: '사진 파일만 올릴 수 있어요.' };
        pid = drivePut_('분실물 사진', today_().slice(5).replace('-', '') + '-' + fnv_(m[2]) + '.jpg', m[1], m[2], false).id; }   /* 12-03 다리 */
      const n = rows().reduce((m, r) => Math.max(m, +String(r['번호']).replace(/\D/g, '') || 0), 0) + 1;
      sh.appendRow(['L' + String(n).padStart(3, '0'), stamp_(), me.name, me.kind, where, desc, pid, th, '보관 중', '', '', '', me.key, '', String(a.keep || '').trim().slice(0, 40)]);
      C.put(rk, '1', 20); log_(me.name, '분실물 올림', where + ' ' + desc.slice(0, 30));
    } else {
      const r = rows().find(x => String(x['번호']) === String(a.id)); if (!r) return { ok: false, msg: '그 분실물을 찾지 못했어요. 새로 고쳐 주세요.' };
      const H = LOST_HEAD, set = (k, v) => sh.getRange(r._row, H.indexOf(k) + 1).setValue(v);
      if (op === 'claim') { if (String(r['상태']) !== '보관 중') return { ok: false, msg: '이미 주인이 찾아갔어요.' }; set('상태', '주인 찾음'); set('주인', me.name); set('주인 구분', me.kind); set('찾은일시', stamp_()); set('주인키', me.key); log_(me.name, '분실물 제 거예요', r['번호']); }
      else if (op === 'undo') { if (String(r['주인키']) !== me.key && String(r['본인키']) !== me.key) return { ok: false, msg: '찾은 사람이나 올린 사람만 되돌릴 수 있어요.' }; set('상태', '보관 중'); set('주인', ''); set('주인 구분', ''); set('찾은일시', ''); set('주인키', ''); log_(me.name, '분실물 되돌림', r['번호']); }
      else if (op === 'keep') { if (String(r['본인키']) !== me.key) return { ok: false, msg: '올린 사람만 바꿀 수 있어요.' }; set('보관 장소', String(a.keep || '').trim().slice(0, 40)); }
      else if (op === 'del') { if (String(r['본인키']) !== me.key) return { ok: false, msg: '올린 사람만 지울 수 있어요.' }; set('상태', '삭제'); log_(me.name, '분실물 지움', r['번호']); }
      else return { ok: false, msg: '알 수 없는 요청이에요.' };
    }
  } finally { lock.releaseLock(); }
  return lost_(me, { op: 'list' });
}

/* ================= 공지사항 (11-03): 캠프 페이지 「공지사항」 · 관리자 「공지사항」 탭 =================
 * 시트 「공지사항」: 날짜 · 제목 · 내용 · 맨 위(예) · 쓴 사람. 맨 위 띠 한 줄은 설정 「공지」 */
function ntcSheet_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName('공지사항'); if (!sh) { sh = ss.insertSheet('공지사항'); sh.appendRow(['날짜', '제목', '내용', '맨 위', '쓴 사람', '팝업', '파일']); } else ensureHead_('공지사항', ['날짜', '제목', '내용', '맨 위', '쓴 사람', '팝업', '파일']); return sh; }
/* 12-05 공지에 붙인 자료실 파일 (자료실 ID 쉼표) → 이름 · 주소 */
function ntcFiles_(v, F) { const ids = String(v || '').split(',').map(x => x.trim()).filter(Boolean); if (!ids.length) return []; F = F || orfList_(); return ids.map(id => F.find(f => f.id === id)).filter(Boolean).map(f => ({ id: f.id, name: f.name, url: f.url, kind: f.kind, au: !!f.au, size: f.size, o: f.o })); }   /* 12-05 팝업 칸 */
const NTC_YES_ = v => /^(예|y|o|1|true)$/i.test(String(v || '').trim());
function adminNotices(token) { const a = adm_(token); if (!a.sup && !['ntc', 'tt'].some(t => a.perms[t] === '편집' || a.perms[t] === '보기')) throw new Error('공지사항 권한이 있어야 볼 수 있어요.'); ntcSheet_();
  const L = rows_('공지사항').filter(r => String(r['제목'] || r['내용'] || '').trim()).map(r => ({ row: r._row, at: r['날짜'] instanceof Date ? Utilities.formatDate(r['날짜'], TZ, 'yyyy-MM-dd HH:mm') : String(r['날짜'] || ''), title: String(r['제목'] || ''), body: String(r['내용'] || ''), top: /^(예|y|o|1|true)$/i.test(String(r['맨 위'] || '').trim()), pop: NTC_YES_(r['팝업']), files: String(r['파일'] || '').split(',').map(x => x.trim()).filter(Boolean), by: String(r['쓴 사람'] || '') })).reverse();
  return Object.assign({ ok: true, list: L, banner: setting_('공지') }, menuCtx_()); }
/* 식단표 (11-03): 시트 「식단표」 날짜번호 · 식사 · 메뉴(한 줄에 하나) · 메모(원산지 등) — 관리자 「공지사항」 탭에서 넣고, 캠프 페이지 「식사 · 장소」에 날짜별로 보임 */
const MENU_SH = '식단표';
function menuRows_() { const ss = SpreadsheetApp.getActive(); if (!ss.getSheetByName(MENU_SH)) return [];
  return rows_(MENU_SH).filter(r => String(r['식사'] || '').trim()).map(r => ({ d: +r['날짜번호'] || 0, k: String(r['식사']).trim(), items: String(r['메뉴'] || '').split('\n').map(x => x.trim()).filter(Boolean), memo: String(r['메모'] || '') })); }
function menuCtx_() { const c = actCfg_(), days = c.days || [];
  const meals = (Array.isArray(c.meals) ? c.meals : mealGen_(camp_().meals, days.length)).filter(m => m.k || MEAL_RX.test(String(m.t || ''))).map(m => ({ d: m.d, k: String(m.k || m.t || ''), s: m.s, e: m.e })).filter(m => m.k);
  return { days, meals, menu: menuRows_() }; }
function adminMenuSave(token, list) { const a = adm_(token); need_(a, ['ntc', 'tt']);
  const L = (list || []).slice(0, 200).map(x => [Math.max(0, Math.round(+x.d || 0)), String(x.k || '').trim().slice(0, 20), (Array.isArray(x.items) ? x.items : String(x.items || '').split('\n')).map(v => String(v).trim().slice(0, 60)).filter(Boolean).slice(0, 40).join('\n'), String(x.memo || '').trim().slice(0, 300)]).filter(r => r[1] && (r[2] || r[3]));
  const lock = lock_(); try { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(MENU_SH); if (!sh) sh = ss.insertSheet(MENU_SH);
    sh.clearContents(); const head = ['날짜번호', '식사', '메뉴', '메모']; sh.getRange(1, 1, L.length + 1, 4).setValues([head].concat(L)); sh.setFrozenRows(1); sh.getRange(1, 1, 1, 4).setFontWeight('bold');
    log_('관리자 ' + a.name, '식단표 저장', L.length + '끼'); } finally { lock.releaseLock(); }
  return Object.assign({ ok: true }, menuCtx_()); }
function adminNoticeSave(token, d) { const a = adm_(token); need_(a, ['ntc', 'tt']); d = d || {};
  const lock = lock_(); try { const sh = ntcSheet_();
    if (d.del && d.row) { sh.deleteRow(+d.row); log_('관리자 ' + a.name, '공지 지움', String(d.title || '')); }
    else { const title = String(d.title || '').trim().slice(0, 80), body = String(d.body || '').trim().slice(0, 2000); if (!title && !body) throw new Error('제목이나 내용을 넣어 주세요.');
      const fl = [].concat(d.files || []).map(String).filter(x => /^[A-Za-z0-9]+$/.test(x)).slice(0, 20).join(',');
      if (d.row) sh.getRange(+d.row, 2, 1, 6).setValues([[title, body, d.top ? '예' : '', a.name, d.pop ? '예' : '', fl]]); else sh.appendRow([stamp_(), title, body, d.top ? '예' : '', a.name, d.pop ? '예' : '', fl]);   /* 12-05 팝업 · 붙인 파일 */
      log_('관리자 ' + a.name, d.row ? '공지 고침' : '공지 올림', title); }
  } finally { lock.releaseLock(); }
  return adminNotices(token); }
/** 12-05 사용자: 접수 화면 「공지사항」 · 팝업 (로그인한 사람 · 최근 것 먼저 · 맨 위 먼저) */
function campNotices(token) { who_(token); ntcSheet_(); const F = orfList_();
  return rows_('공지사항').filter(r => String(r['제목'] || r['내용'] || '').trim()).map(r => { const at = r['날짜'] instanceof Date ? Utilities.formatDate(r['날짜'], TZ, 'yyyy-MM-dd HH:mm') : String(r['날짜'] || ''); return { at, title: String(r['제목'] || ''), body: String(r['내용'] || ''), top: NTC_YES_(r['맨 위']), pop: NTC_YES_(r['팝업']), files: ntcFiles_(r['파일'], F), k: at + '|' + String(r['제목'] || '') }; }).reverse(); }
/* 12-10 사용자: 학원별 입금 결과 알림 — 관리자 「입금 › 학원별 합계」에서 학원을 골라 보내면 그 학원 선생님 접수창에 팝업(완료 · 모자람 · 남음 + 자세히 보기).
 * 금액은 접수창이 지금 입금 자료로 다시 셈 · 시트에는 보낸 때 · 상태 · 차이 · 읽은 사람(JSON 이름→시각)만 */
const PAYNT_ = '입금결과알림', PAYNT_H_ = ['날짜', '학원', '보낸 사람', '상태', '차이', '읽음'];
const payNtAt_ = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm') : String(v || '').slice(0, 16);
function payNtList_() { const sh = SpreadsheetApp.getActive().getSheetByName(PAYNT_); if (!sh) return [];
  return rows_(PAYNT_).filter(r => String(r['학원'] || '').trim()).map(r => { let rd = {}; try { rd = JSON.parse(String(r['읽음'] || '') || '{}') || {}; } catch (e) {}
    return { row: r._row, at: payNtAt_(r['날짜']), acad: String(r['학원']).trim(), by: String(r['보낸 사람'] || ''), st: String(r['상태'] || ''), df: +r['차이'] || 0, rd }; }); }
function adminPayNotices(token) { see_(adm_(token), ['rp']); const o = {}; payNtList_().forEach(x => { o[x.acad] = { at: x.at, st: x.st, rd: x.rd }; }); return o; }
function adminPayNoticeSend(token, list) { const a = adm_(token); need_(a, ['rp']);
  list = [].concat(list || []).filter(x => x && String(x.acad || '').trim()).slice(0, 300); if (!list.length) throw new Error('보낼 학원을 골라 주세요.');
  const lock = lock_(); try { ensureHead_(PAYNT_, PAYNT_H_); const sh = SpreadsheetApp.getActive().getSheetByName(PAYNT_), at = stamp_();
    list.forEach(x => sh.appendRow([at, String(x.acad).trim(), a.name, String(x.st || '').slice(0, 20), +x.df || 0, '']));
    log_('관리자 ' + a.name, '입금 결과 알림', list.length + '곳 · ' + list.map(x => x.acad).join(', ').slice(0, 300)); } finally { lock.releaseLock(); }
  return adminPayNotices(token); }
/** 선생님: 내 학원에 온 마지막 알림 (학원마다 하나) */
function payNotice(token) { const u = who_(token), A = u.acads || [], o = {};
  payNtList_().filter(x => A.includes(x.acad)).forEach(x => { o[x.acad] = { k: x.at + '|' + x.acad, at: x.at, acad: x.acad, read: !!x.rd[u.name] }; });
  return Object.values(o); }
/** 선생님이 팝업 · 자세히 보기를 열면 「읽음」 (관리자 알림 칸에 보임) */
function payNoticeRead(token, k) { const u = who_(token); k = String(k || '');
  const lock = lock_(); try { const x = payNtList_().filter(y => y.at + '|' + y.acad === k && (u.acads || []).includes(y.acad)).pop(); if (!x || x.rd[u.name]) return { ok: true };
    x.rd[u.name] = stamp_().slice(5, 16); SpreadsheetApp.getActive().getSheetByName(PAYNT_).getRange(x.row, PAYNT_H_.indexOf('읽음') + 1).setValue(JSON.stringify(x.rd)); } finally { lock.releaseLock(); }
  return { ok: true }; }
/* 12-21 사용자: 이브닝 협연비 청구서 — 관리자 「정산 › 협연비」에서 연주자마다 금액 · 받은 금액을 넣고, 통장 · 마감일을 정해 「청구서 보내기」.
 * 보내면 그 학원 원장(해외는 단체 대표 화면)에게 첫 화면 카드 + 팝업 · 입금 신고. 캠프 참가비와 따로.
 * 시트 「협연비」 한 줄 = 연주자 한 명 (함께 연주 팀도 사람마다 따로) · 설정 「협연비 설정」 = {bank, acct, owner, due, pub, at, by} */
const EVF_ = '협연비', EVF_H_ = ['키', '공연', '날짜', '시간', '학원', '연주자', '곡', '금액', '받은 금액', '신고', '메모', '해외', '순서', '빠짐', '입금일'];   /* 12-27 사용자: 입금일 칸 */
const evfCfg_ = () => { try { return JSON.parse(setting_('협연비 설정') || '{}') || {}; } catch (e) { return {}; } };
function evfCfgPut_(o) { ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정'), row = rows_('설정').find(x => String(x['항목']) === '협연비 설정'), v = JSON.stringify(o);
  if (row) sh.getRange(row._row, 2).setValue(v); else sh.appendRow(['협연비 설정', v, '이브닝 협연비 청구서 통장 · 마감 · 보냄']); setMemoClear_(); }
/* 12-27 사용자: 협연비 공연 이름은 「이브닝1 · 이브닝2」 (예전 A · B 도 같이 바꿔 보여 줌) */
const evfCon_ = v => String(v || '').replace(/^\s*이브닝\s*(?:음악회)?\s*([12AB])\s*$/i, (_, x) => '이브닝' + (/[1A]/i.test(x) ? '1' : '2'));
function evfRows_() { const sh = SpreadsheetApp.getActive().getSheetByName(EVF_); if (!sh) return [];
  return rows_(EVF_).filter(r => String(r['키'] || '').trim()).map(r => { let rep = []; try { rep = JSON.parse(String(r['신고'] || '') || '[]') || []; } catch (e) {} if (!Array.isArray(rep)) rep = [rep];
    return { row: r._row, k: String(r['키']).trim(), con: evfCon_(r['공연']), d: String(r['날짜'] || ''), t: String(r['시간'] || '').replace(/^'/, ''), acad: String(r['학원'] || ''), who: String(r['연주자'] || ''), song: String(r['곡'] || ''),
      amt: +r['금액'] || 0, paid: +r['받은 금액'] || 0, rep, memo: String(r['메모'] || ''), intl: String(r['해외'] || '') === '예', ord: +r['순서'] || 0, out: String(r['빠짐'] || '') === '예', pdt: dstr_(r['입금일']).replace(/^'/, '').slice(0, 10) }; })
    .sort((a, b) => a.ord - b.ord); }
function evfWrite_(L) { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(EVF_); if (!sh) { sh = ss.insertSheet(EVF_); sh.appendRow(EVF_H_); }
  sh.getRange(1, 1, 1, EVF_H_.length).setValues([EVF_H_]);   /* 12-27 새 칸(입금일)이 머리줄에 없으면 채움 */
  const last = sh.getLastRow(); if (last > 1) sh.getRange(2, 1, last - 1, EVF_H_.length).clearContent();
  if (L.length) sh.getRange(2, 1, L.length, EVF_H_.length).setValues(L.map(x => [x.k, x.con, x.d, "'" + (x.t || ''), x.acad, x.who, x.song, +x.amt || 0, +x.paid || 0, x.rep && x.rep.length ? JSON.stringify(x.rep) : '', x.memo || '', x.intl ? '예' : '', x.ord, x.out ? '예' : '', x.pdt ? "'" + x.pdt : ''])); }
const evfPub_ = c => ({ bank: c.bank || '', acct: c.acct || '', owner: c.owner || '', due: c.due || '' });
const evfLine_ = x => ({ k: x.k, con: x.con, d: x.d, t: x.t, acad: x.acad, who: x.who, song: x.song, amt: x.amt, paid: x.paid, rep: x.rep, memo: x.memo, intl: x.intl, out: x.out, pdt: x.pdt || '' });
/** 관리자: 협연비 화면 */
function evfData(token) { const a = adm_(token); see_(a, ['evf', 'bset', 'bpay']);
  const c = evfCfg_(); return { cfg: Object.assign(evfPub_(c), { pub: !!c.pub, at: c.at || '', by: c.by || '' }), rows: evfRows_().map(evfLine_), edit: a.sup || ['evf', 'bset'].some(t => a.perms[t] === '편집') }; }
/** 음악회 순서(이브닝 공연)에서 불러오기 — 사람마다 한 줄 · 넣어 둔 금액 · 받은 금액 · 신고는 그대로 · 순서에서 빠진 사람은 돈 기록이 있으면 「빠짐」으로 남기고 없으면 지움 */
function evfImport(token) { const a = adm_(token); need_(a, ['evf', 'bset']);
  const lock = lock_(); try {
    const c = actCfg_(), days = c.days || [], order = c.conorder || {}, info = {}, old = {}, out = [];
    evfRows_().forEach(x => old[x.k] = x);
    loadSubs_().forEach(sb => sb.ppl.forEach(p => { const k = p.id.slice(sb.no.length + 1); info[p.id] = { p, sb, i: (sb.form && sb.form.info && sb.form.info[k]) || {} }; }));
    let ord = 0, add = 0; const seen = {};
    conList_(c).filter(x => (x.kind || conKind_(x.name)) === 'eve' && !x.orph)   /* 12-21 conList_ 줄에는 kind 가 없어서 0명 → 이름으로 판별 */.forEach(x => (order[x.id] || []).forEach(pid => { if (/^m:/.test(pid) || seen[pid]) return; const s = info[pid]; if (!s || s.p.status === '취소') return; seen[pid] = 1;
      const o = old[pid], song = s.i.other ? [s.i.oc, s.i.ot].filter(Boolean).join(' · ') : String(s.i.song || '');
      if (!o) add++;
      out.push({ k: pid, con: x.name, d: String(days[x.d] || ''), t: x.cs || '', acad: s.sb.acad, who: s.p.name, song, amt: o ? o.amt : 0, paid: o ? o.paid : 0, rep: o ? o.rep : [], memo: o ? o.memo : '', intl: !!s.sb.intl, ord: ++ord, out: false, pdt: o ? o.pdt : '' }); }));
    let gone = 0; Object.values(old).forEach(o => { if (seen[o.k]) return; gone++; if (o.paid || (o.rep || []).length) out.push(Object.assign({}, o, { ord: ++ord, out: true })); });
    evfWrite_(out); log_('관리자 ' + a.name, '협연비 불러오기', out.length + '줄 · 새로 ' + add + ' · 빠짐 ' + gone);
    return Object.assign(evfData(token), { add, gone });
  } finally { lock.releaseLock(); } }
/** 관리자: 금액 · 받은 금액 · 메모 고침(list = [{k, amt, paid, memo, rmRep}]) · 설정(cfg) · 보내기/거두기(pub) */
function evfSave(token, list, cfg) { const a = adm_(token); need_(a, ['evf', 'bset']);
  const lock = lock_(); try {
    const L = evfRows_(), M = {}; L.forEach(x => M[x.k] = x); let n = 0;
    [].concat(list || []).slice(0, 500).forEach(v => { const x = v && M[String(v.k || '')]; if (!x) return;
      if (v.amt != null) x.amt = Math.max(0, Math.round(+v.amt || 0)); if (v.paid != null) x.paid = Math.max(0, Math.round(+v.paid || 0)); if (v.memo != null) x.memo = String(v.memo).slice(0, 200);
      if (v.pdt != null) x.pdt = /^\d{4}-\d{2}-\d{2}$/.test(String(v.pdt)) ? String(v.pdt) : '';
      if (v.del) { x.del = 1; } n++; });
    if (n) evfWrite_(L.filter(x => !x.del));
    if (cfg) { const c = evfCfg_(), t = (s, k) => String(s == null ? '' : s).trim().slice(0, k);
      const o = { bank: t(cfg.bank != null ? cfg.bank : c.bank, 40), acct: t(cfg.acct != null ? cfg.acct : c.acct, 60), owner: t(cfg.owner != null ? cfg.owner : c.owner, 60), due: /^\d{4}-\d{2}-\d{2}$/.test(String(cfg.due != null ? cfg.due : c.due || '')) ? String(cfg.due != null ? cfg.due : c.due) : '', pub: cfg.pub != null ? !!cfg.pub : !!c.pub, at: c.at || '', by: c.by || '' };
      if (o.pub && !c.pub) { if (!o.bank || !o.acct) throw new Error('통장(은행 · 계좌번호)을 먼저 넣어 주세요.'); o.at = stamp_().slice(0, 16); o.by = a.name; }
      evfCfgPut_(o); if (!!o.pub !== !!c.pub) log_('관리자 ' + a.name, o.pub ? '협연비 청구서 보냄' : '협연비 청구서 거둠', ''); }
    if (n) log_('관리자 ' + a.name, '협연비 고침', n + '줄');
  } finally { lock.releaseLock(); }
  return evfData(token); }
/** 12-27 사용자: 접수관리 › 입금에서 협연비도 같이 처리 — 줄 보기 · 입금 확인(받은 금액 · 입금일). 정산 › 협연비와 같은 시트 */
function evfPayList(token) { const a = adm_(token); see_(a, ['rp', 'subs', 'evf', 'bset']); return evfRows_().map(evfLine_); }
function evfPaySave(token, list) { const a = adm_(token); need_(a, ['rp', 'subs', 'evf', 'bset']);
  const lock = lock_(); try { const L = evfRows_(), M = {}, did = []; L.forEach(x => M[x.k] = x);
    [].concat(list || []).slice(0, 200).forEach(v => { const x = v && M[String(v.k || '')]; if (!x) return; const n = Math.max(0, Math.round(+v.paid || 0)), d = String(v.pdt || '');
      if (n && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(x.who + ' 님의 입금일을 넣어 주세요.');
      x.paid = n; x.pdt = n ? d : ''; did.push(x.who + ' ' + n.toLocaleString('ko-KR') + (n ? ' (' + d + ')' : '')); });
    if (!did.length) throw new Error('협연비 줄을 찾지 못했어요. 새로 불러온 뒤 해 주세요.');
    evfWrite_(L); log_('관리자 ' + a.name, '협연비 입금 확인', did.join(' · ')); return L.map(evfLine_);
  } finally { lock.releaseLock(); } }
/** 원장(또는 관리자가 학원 화면으로 연 것): 우리 학원 청구서 — 보낸 뒤에만 · 금액 0 인 줄은 뺌 */
function evfMine_(acads) { const c = evfCfg_(); if (!c.pub || !acads.length) return null;
  const rows = evfRows_().filter(x => !x.out && x.amt > 0 && acads.includes(x.acad)).map(evfLine_); if (!rows.length) return null;
  return Object.assign(evfPub_(c), { rows }); }
function evfMine(token) { const u = who_(token); return evfMine_(u.heads || []); }
function evfReport_(rows, acads, keys, r, by) { const L = evfRows_(), K = [].concat(keys || []).map(String), at = stamp_().slice(0, 16);
  const name = String((r || {}).name || '').trim().slice(0, 40), date = String((r || {}).date || '').slice(0, 10), m = Math.max(0, Math.round(+String((r || {}).amt || '').replace(/[^\d]/g, '') || 0));
  if (!name) throw new Error('입금자명을 넣어 주세요.'); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('입금한 날을 넣어 주세요.'); if (!m) throw new Error('금액을 넣어 주세요.');
  const T = L.filter(x => K.includes(x.k) && acads.includes(x.acad) && !x.out); if (!T.length) throw new Error('신고할 연주자를 골라 주세요.');
  const left = T.reduce((t, x) => t + Math.max(0, x.amt - x.paid), 0) || 1; let rest = m;
  T.forEach((x, i) => { const part = i === T.length - 1 ? rest : Math.round(m * Math.max(0, x.amt - x.paid) / left); rest -= part; x.rep = (x.rep || []).concat([{ n: name, d: date, m: part, at, by }]).slice(-10); });
  evfWrite_(L); log_(by, '협연비 입금 신고', T.map(x => x.who).join(', ') + ' · ' + m.toLocaleString('ko-KR') + '원');
  return T.length; }
function evfReport(token, keys, r) { const u = who_(token), A = u.heads || []; if (!A.length) throw new Error('협연비 입금 신고는 원장님만 할 수 있어요.');
  const lock = lock_(); try { evfReport_(null, A, keys, r, u.name + (u.admin ? ' (관리자 ' + u.admin + ')' : '')); } finally { lock.releaseLock(); }
  return evfMine_(A); }
/** 해외 단체 대표 */
function intlEvf(token) { const u = intlWho_(token), g = intlGroups_().find(x => x.id === u.id); return g ? evfMine_([intlAcad_(g)]) : null; }
function intlEvfReport(token, keys, r) { const u = intlWho_(token), g = intlGroups_().find(x => x.id === u.id); if (!g) throw new Error('Group not found.');
  const lock = lock_(); try { evfReport_(null, [intlAcad_(g)], keys, r, '해외 ' + g.name); } finally { lock.releaseLock(); }
  return evfMine_([intlAcad_(g)]); }
/** 12-05 사용자: 접수 화면 「자료실」 — 로그인한 선생님은 Orch A~D 악보 · 음원 · 영상 모두 */
function libFiles(token) { const u = who_(token); if (!u.tid && !u.admin) return []; return libAll_(); }
/** 01-02 사용자: 외국인(해외 단체) 화면에도 자료실 똑같이 */
function intlLibList(token) { intlWho_(token); return libAll_(); }
/** 01-02 사용자: 외국인은 로그인 없이 — 설정 「해외 자료실 링크」 열쇠가 맞으면 자료실 목록만 (명단 · 접수는 그대로 로그인). 값을 바꾸면 옛 링크는 닫힘 */
function intlLibLinkList(key) { const k = String(setting_('해외 자료실 링크') || '').trim(); if (k.length < 16 || String(key || '').trim() !== k) return { ok: false }; return { ok: true, lib: libAll_() }; }
function libAll_() {
  const F = orfList_().filter(f => f.o !== NTC_ATT_), G = {}; F.forEach(f => { (G[f.o] = G[f.o] || []).push({ name: f.name, part: f.part, size: f.size, at: f.at, kind: f.kind, au: !!f.au, url: f.url }); });
  return libFolders_(F).filter(o => G[o]).map(o => ({ o, files: G[o] })); }
/** 12-05 자료실 폴더: 오케스트라 명단 이름 · 올린 파일 폴더 · 설정 「자료실 폴더」 · 「공통 안내」 */
const NTC_ATT_ = '공지 첨부';   /* 12-05 사용자: 공지에 바로 올린 파일 — 자료실에는 안 보임 */
function libFolders_(F) { let ros = []; try { ros = Object.keys(actCfg_().orRos || {}); } catch (e) {}
  const extra = String(setting_('자료실 폴더') || '').split(',').map(x => x.trim()).filter(Boolean), have = (F || orfList_()).map(f => f.o).filter(Boolean);
  const all = [...new Set(ros.concat(have, extra))].filter(x => x !== NTC_ATT_).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  return all.filter(x => x !== '공통 안내').concat('공통 안내'); }
function libAdmin(token) { see_(adm_(token), ['act', 'book', 'con', 'tt', 'ntc']); const F = orfList_(); return { files: F.map(x => { const y = Object.assign({}, x); delete y._row; return y; }), folders: libFolders_(F) }; }
/** 12-05 사용자: 자료실 파일 고치기 — 보일 이름 · 폴더 · 악기 (파일은 그대로 · 공지에 붙은 것도 그대로) */
function libEdit(token, id, d) { const a = adm_(token); need_(a, ['act', 'ntc']); d = d || {};
  const r = orfList_().find(x => x.id === String(id)); if (!r) throw new Error('파일을 찾지 못했어요. 새로 고쳐 주세요.');
  let name = String(d.name || '').trim().slice(0, 120) || r.name; const ex = (r.name.match(/\.[a-z0-9]{2,4}$/i) || [])[0]; if (r.kind === 'file' && ex && !/\.[a-z0-9]{2,4}$/i.test(name)) name += ex;   /* 끝 이름(.mp3 · .pdf)은 지키기 */
  const o = String(d.o || r.o).trim().slice(0, 40) || r.o, part = ['전체', '바이올린', '비올라', '첼로', '플루트'].includes(d.part) ? d.part : '전체';
  const sh = orfSheet_(), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), set = (k, v) => { const c = h.indexOf(k); if (c >= 0) sh.getRange(r._row, c + 1).setNumberFormat('@').setValue(v); };
  set('이름', name); set('오케', o); set('악기', /^orch/i.test(o) ? part : '전체');
  log_('관리자 ' + a.name, '자료 고침', r.o + ' · ' + r.name + ' → ' + o + ' · ' + name); return orchFiles(token); }
function libFolderAdd(token, name) { const a = adm_(token); need_(a, ['act', 'ntc']); name = String(name || '').replace(/,/g, ' ').trim().slice(0, 30); if (!name) throw new Error('폴더 이름을 넣어 주세요.');
  const cur = String(setting_('자료실 폴더') || '').split(',').map(x => x.trim()).filter(Boolean); if (!cur.includes(name)) cur.push(name);
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정'), row = rows_('설정').find(q => String(q['항목']) === '자료실 폴더');
  if (row) sh.getRange(row._row, 2).setNumberFormat('@').setValue(cur.join(',')); else sh.appendRow(['자료실 폴더', cur.join(','), '']);
  try { CacheService.getScriptCache().remove('setMemoJ'); } catch (e) {} SET_MEMO = null; log_('관리자 ' + a.name, '자료실 폴더', name); return libAdmin(token); }


/* ================= 식권 QR (11-04): 2026 여름에 따로 쓰던 「식권 QR」 앱스크립트를 캠프에 합침 =================
 * 그대로 둔 것 (여름 HANDOFF): 수거 방식 · 유효시간 검사 없음(표시만) · 스캔하면 판정 없이 「제출 완료」, 발급 기록에 없는 번호만 「등록되지 않은 QR」
 *   · 고유번호 {식사코드 1~4}-{이용 시작일 YYMMDD}-{6자리} · 식사구분 아침 1 / 점심 2 / 저녁 3 / 공연 4 · 티켓 50mm × 74.5mm, A4 에 4 × 3 = 12장
 * 바뀐 것: 번호를 서버가 한 번에 만들어 시트에 씀(예전엔 한 장마다 따로 보냄) · QR 에는 고유번호만(라벨은 그림에만 · 인식이 쉬움)
 *   · 식사 목록 = 캠프 설정 「식사 시간」 × 교사 일정 날짜 · 스캐너 = ?page=meal (새로 고치지 않고 바로 다음 스캔)
 * 시트 「식권발급」 고유번호 · 식사구분 · 라벨 · 발급일시 · 이용시작 · 이용마감 · 묶음 · 발급자 / 「식권제출」 고유번호 · 식사구분 · 라벨 · 제출시각 · 묶음 · 스캐너 */
const MEAL_ISS = '식권발급', MEAL_SUB = '식권제출';
const MEAL_ISS_HEAD = ['고유번호', '식사구분', '라벨', '발급일시', '이용시작', '이용마감', '묶음', '발급자'];
const MEAL_SUB_HEAD = ['고유번호', '식사구분', '라벨', '제출시각', '묶음', '스캐너'];
const MEAL_KINDS = { '1': '아침', '2': '점심', '3': '저녁', '4': '공연' };
const MEAL_RX_NO = /([1-4]-\d{6}-\d{6})/;
function mealSh_(name, head) { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange('A:A').setNumberFormat('@'); }
  return sh; }
function mealVals_(name, head) { const sh = mealSh_(name, head), n = sh.getLastRow(); return n < 2 ? [] : sh.getRange(2, 1, n - 1, head.length).getDisplayValues(); }
function mealPerm_(a, edit) { if (a.sup) return; const p = a.perms.meal; if (edit ? p !== '편집' : !['보기', '편집'].includes(p)) throw new Error(edit ? '식권 「편집」 권한이 있어야 해요.' : '식권 권한이 있어야 볼 수 있어요.'); }
function mealAddDays_(ymd, n) { const [y, m, d] = String(ymd).split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); }
/* 12-03 식사 확인 — 명찰 QR(참가자ID) 스캔 · 직접 입력(학원 + 이름) · 게스트(학원 고름 · 이름 · 전화 → 입금 안내)
   식권(판매용 · 식권발급/식권제출)과 따로 · 탭 「식사확인」 한 줄 = 한 번 확인 · 같은 날 같은 끼니는 한 사람 한 번 */
const EAT_SH = '식사확인', EAT_HEAD = ['시각', '날짜', '끼니', '참가자ID', '이름', '학원', '구분', '방법', '전화', '상태', '메모'];
function eatSlots_() { const C = camp_(), ctx = menuCtx_(); return ctx.meals.map(m => ({ date: mealAddDays_(C.base.start, m.d), k: m.k, s: hm_(m.s), e: hm_(m.e) })); }
function eatPeople_() { const L = []; loadSubs_().forEach(sb => { if (!sb) return; (sb.ppl || []).forEach(p => { if (p.status === '취소') return; L.push({ id: p.id, n: String(p.name || ''), a: String(sb.acad || ''), k: String(p.type || p.kind || ''), baby: /15개월/.test(String(p.type || '')) }); }); }); return L; }
function eatSlot_(date, k) { const s = eatSlots_().find(x => x.date === String(date) && x.k === String(k)); if (!s) throw new Error('식사 날짜 · 끼니를 다시 골라 주세요.'); return s; }
function eatSh_() { const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(EAT_SH);
  if (!sh) { sh = ss.insertSheet(EAT_SH); sh.getRange(1, 1, 1, EAT_HEAD.length).setValues([EAT_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), EAT_HEAD.length).setNumberFormat('@'); }
  return sh; }
const eatD_ = v => { const m = String(v || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : String(v || ''); };
/* 12-25 사용자: 지금까지 식사 횟수 (사람마다 「확인」 줄 수) · 연습 스캔은 읽기만 (저장 없음) */
function eatAll_() { const sh = eatSh_(), n = sh.getLastRow(); return n < 2 ? [] : sh.getRange(2, 1, n - 1, EAT_HEAD.length).getDisplayValues(); }
const eatCnt_ = (A, id) => A.filter(r => r[3] === id && r[9] === '확인').length;
function eatPeek(token, v) {
  const a = adm_(token); mealPerm_(a, false);
  v = String(v || '').trim(); const m = v.match(/\d{2}[A-Z]{1,3}-\d{3}_[A-Za-z0-9_]+/), id = m ? m[0] : v;
  const t = Utilities.formatDate(new Date(), TZ, 'HH:mm:ss'), p = eatPeople_().find(x => x.id === id);
  if (!p) return { st: 'err', t, v: v.slice(0, 60) };
  return { st: p.baby ? 'baby' : 'test', t, p, c: eatCnt_(eatAll_(), id) };
}
function eatRows_(date, k, all) { return (all || eatAll_()).filter(r => eatD_(r[1]) === date && r[2] === k).map(r => ({ t: r[0], id: r[3], n: r[4], a: r[5], k: r[6], how: r[7], ph: r[8], st: r[9] })); }
function eatFee_() { return Math.max(0, +String(setting_('게스트 식사 금액') || 0).replace(/[^\d]/g, '') || 0); }
function eatInit(token) {
  const a = adm_(token); mealPerm_(a, false);
  const P = eatPeople_(); let acads = []; try { acads = guestAcads_(); } catch (e) {}
  P.forEach(p => { if (p.a && !acads.includes(p.a)) acads.push(p.a); }); acads.sort((x, y) => x.localeCompare(y, 'ko'));
  const b = bankInfo_() || {};
  const cn = {}; eatAll_().forEach(r => { if (r[3] && r[9] === '확인') cn[r[3]] = (cn[r[3]] || 0) + 1; });   /* 12-25 찍는 즉시 식사 횟수까지 */
  return { slots: eatSlots_(), people: P, cn, acads, bank: { bank: b.bank || '', acct: b.acct || '', holder: b.holder || '' }, fee: eatFee_(),
    now: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), edit: !!(a.sup || a.perms.meal === '편집') };
}
/* 12-25 사용자: 큐알 전체 통계 — 끼니마다 찍은 곳별 인원 (읽기만) */
function eatStat(token) {
  const a = adm_(token); mealPerm_(a, false);
  const M = {}, sum = {}, who = new Set(), rows = eatSlots_().map(x => (M[x.date + '|' + x.k] = { date: x.date, k: x.k, c: {} }));
  const P = eatPeople_().filter(p => !p.baby), ids = new Set(P.map(p => p.id));
  eatAll_().forEach(r => {
    if (r[9] !== '확인' && r[9] !== '입금 전') return;
    const h = String(r[7] || ''), s = h === '게스트' || r[6] === '게스트' ? '게스트' : h === '직접 입력' ? '직접 입력' : (h.match(/[1-9]번$/) || ['번호 없이'])[0], d = eatD_(r[1]), q = d + '|' + r[2];
    if (!M[q]) { M[q] = { date: d, k: String(r[2]), c: {} }; rows.push(M[q]); }
    M[q].c[s] = (M[q].c[s] || 0) + 1; sum[s] = (sum[s] || 0) + 1; if (ids.has(r[3])) who.add(r[3]);
  });
  return { rows, sum, who: who.size, all: P.length };
}
function eatLog(token, date, k) { const a = adm_(token); mealPerm_(a, false); eatSlot_(date, k); const A = eatAll_(), C = {}; A.forEach(r => { if (r[9] === '확인') C[r[3]] = (C[r[3]] || 0) + 1; }); return eatRows_(date, k, A).map(r => Object.assign(r, { c: C[r.id] || 0 })); }
function eatAdd(token, date, k, v, how) {
  const a = adm_(token); mealPerm_(a, false); eatSlot_(date, k);
  v = String(v || '').trim(); const m = v.match(/\d{2}[A-Z]{1,3}-\d{3}_[A-Za-z0-9_]+/), id = m ? m[0] : v;
  const t = Utilities.formatDate(new Date(), TZ, 'HH:mm:ss');
  const p = eatPeople_().find(x => x.id === id);
  if (!p) return { st: 'err', t, v: v.slice(0, 60) };
  if (p.baby) return { st: 'baby', t, p };
  const lock = lock_(); let cnt = 0;
  try {
    const A = eatAll_(), old = eatRows_(date, k, A).find(r => r.id === id && r.st !== '취소'); cnt = eatCnt_(A, id);
    if (old) return { st: 'dup', t, at: old.t, p, c: cnt };
    eatSh_().appendRow([t, date, k, p.id, p.n, p.a, p.k, how === 'self' ? '직접 입력' : /^q[1-9]$/.test(String(how)) ? 'QR · ' + String(how)[1] + '번' : 'QR', '', '확인', '']);
  } finally { lock.releaseLock(); }
  return { st: 'ok', t, p, c: cnt + 1 };
}
function eatGuest(token, date, k, acad, name, phone) {
  const a = adm_(token); mealPerm_(a, false); eatSlot_(date, k);
  acad = String(acad || '').trim(); name = String(name || '').trim().slice(0, 30); phone = String(phone || '').replace(/[^\d-]/g, '').slice(0, 20);
  let acads = []; try { acads = guestAcads_(); } catch (e) {} eatPeople_().forEach(p => { if (p.a && !acads.includes(p.a)) acads.push(p.a); });
  if (acad !== '비회원' && !acads.includes(acad)) throw new Error('소속 학원을 목록에서 골라 주세요.');   /* 12-23 사용자: 게스트 비회원 */
  if (!name) throw new Error('이름을 넣어 주세요.');
  if (phone.replace(/\D/g, '').length < 9) throw new Error('전화번호를 확인해 주세요.');
  const t = Utilities.formatDate(new Date(), TZ, 'HH:mm:ss'), fee = eatFee_();
  const lock = lock_(); try { eatSh_().appendRow([t, date, k, '', name, acad, '게스트', '게스트', phone, '입금 전', fee ? fee + '원' : '']); } finally { lock.releaseLock(); }
  const b = bankInfo_() || {};
  return { ok: true, t, fee, bank: { bank: b.bank || '', acct: b.acct || '', holder: b.holder || '' } };
}
function eatFeeSave(token, n) {
  const a = adm_(token); mealPerm_(a, true); const v = String(Math.max(0, Math.round(+String(n || 0).replace(/[^\d]/g, '') || 0)));
  ensureSettings_(); const sh = SpreadsheetApp.getActive().getSheetByName('설정'), row = rows_('설정').find(q => String(q['항목']) === '게스트 식사 금액');
  if (row) sh.getRange(row._row, 2).setNumberFormat('@').setValue(v); else sh.appendRow(['게스트 식사 금액', v, '식사 확인 · 게스트 한 끼 금액(원)']);
  CacheService.getScriptCache().remove('setMemoJ'); SET_MEMO = null; log_('관리자 ' + a.name, '게스트 식사 금액', v);
  return { fee: +v };
}
function mealScanUrl_() { let stg = false; try { stg = !!setting_('테스트 로그인'); } catch (x) {}
  let exec = ''; try { exec = ScriptApp.getService().getUrl(); } catch (x) {}
  return { pretty: 'https://app.suzukimusickorea.org/camp/meal.html' + (stg ? '?test' : ''), exec: exec ? exec + '?page=meal' : '' }; }

/** 관리자 「식권」 탭: 식사 목록(날짜 × 식사) · 만든 묶음(발급 · 제출 · 중복) · 최근 스캔 */
function mealAdmin(token) {
  const a = adm_(token); mealPerm_(a, false);
  const C = camp_(), start = C.base.start, ctx = menuCtx_();
  const meals = ctx.meals.map(m => ({ d: m.d, date: mealAddDays_(start, m.d), day: String(ctx.days[m.d] || ''), k: m.k, s: hm_(m.s), e: hm_(m.e) }));
  const iss = mealVals_(MEAL_ISS, MEAL_ISS_HEAD), sub = mealVals_(MEAL_SUB, MEAL_SUB_HEAD);
  const B = {}, of = {};
  iss.forEach(r => { const id = r[6] || '(묶음 없음)'; of[r[0]] = id;
    const b = B[id] || (B[id] = { id, kind: r[1], label: r[2], at: r[3], s: r[4], e: r[5], by: r[7], n: 0, sub: 0, dup: 0, last: '' }); b.n++; });
  const seen = {};
  sub.forEach(r => { const id = r[4] || of[r[0]]; const b = B[id]; if (!b) return; if (seen[r[0]]) b.dup++; else { seen[r[0]] = 1; b.sub++; } if (r[3] > b.last) b.last = r[3]; });
  const batches = Object.keys(B).map(k => B[k]).sort((x, y) => String(x.s).localeCompare(String(y.s)) || x.label.localeCompare(y.label));
  const recent = sub.slice(-30).reverse().map(r => ({ no: r[0], kind: r[1], label: r[2], at: r[3], dev: r[5], dup: 0 }));
  return { ok: true, camp: C.base.name, start, days: ctx.days, meals, batches, recent, total: { iss: iss.length, sub: Object.keys(seen).length, scans: sub.length },
    url: mealScanUrl_(), sheet: SpreadsheetApp.getActive().getUrl() };
}

/** 식권 만들기: list = [{label, kind(1~4), sdate, stime, edate, etime, n}] → 묶음마다 고유번호 n개 (서버가 겹치지 않게 만듦) */
function mealIssue(token, list) {
  const a = adm_(token); mealPerm_(a, true);
  const L = (Array.isArray(list) ? list : []).slice(0, 40).map(x => {
    const kind = String(x.kind || ''), label = String(x.label || '').trim().slice(0, 30), n = Math.round(+x.n || 0);
    const ok = v => /^\d{4}-\d{2}-\d{2}$/.test(v), okT = v => /^\d{2}:\d{2}$/.test(v);
    if (!MEAL_KINDS[kind]) throw new Error('식사 구분이 맞지 않아요.');
    if (!label) throw new Error('라벨을 넣어 주세요.');
    if (!ok(x.sdate) || !ok(x.edate) || !okT(x.stime) || !okT(x.etime)) throw new Error(label + ': 이용 날짜 · 시간을 확인해 주세요.');
    if (x.sdate + x.stime >= x.edate + x.etime) throw new Error(label + ': 마감이 시작보다 나중이어야 해요.');
    if (n < 1 || n > 1500) throw new Error(label + ': 매수는 1 ~ 1,500장이에요.');
    return { kind, label, s: x.sdate + ' ' + x.stime, e: x.edate + ' ' + x.etime, sdate: x.sdate, n };
  });
  if (!L.length) throw new Error('만들 식권을 골라 주세요.');
  const tot = L.reduce((t, x) => t + x.n, 0); if (tot > 8000) throw new Error('한 번에 8,000장까지 만들 수 있어요. 나눠서 만들어 주세요.');
  const lock = lock_(); const made = [];
  try {
    const sh = mealSh_(MEAL_ISS, MEAL_ISS_HEAD), have = {}; mealVals_(MEAL_ISS, MEAL_ISS_HEAD).forEach(r => have[r[0]] = 1);
    const now = stamp_(), base = 'M' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss'), rows = [];
    L.forEach((x, i) => { const id = base + '-' + (i + 1), dp = x.sdate.slice(2).replace(/-/g, '');
      for (let k = 0; k < x.n; k++) { let no, t = 0; do { no = x.kind + '-' + dp + '-' + (100000 + Math.floor(Math.random() * 900000)); } while (have[no] && ++t < 50); if (have[no]) throw new Error('고유번호를 만들지 못했어요. 다시 해 주세요.'); have[no] = 1;
        rows.push([no, MEAL_KINDS[x.kind], x.label, "'" + now, "'" + x.s, "'" + x.e, id, a.name]); }
      made.push(id); });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, MEAL_ISS_HEAD.length).setValues(rows);
    log_('관리자 ' + a.name, '식권 만듦', L.map(x => x.label + ' ' + x.n + '장').join(', '));
  } finally { lock.releaseLock(); }
  return Object.assign(mealAdmin(token), { made });
}

/** 인쇄용: 묶음 id 들의 고유번호 목록 */
function mealTickets(token, ids) {
  const a = adm_(token); mealPerm_(a, false); const want = {}; [].concat(ids || []).forEach(i => want[i] = 1);
  const B = {}; mealVals_(MEAL_ISS, MEAL_ISS_HEAD).forEach(r => { if (!want[r[6]]) return; const b = B[r[6]] || (B[r[6]] = { id: r[6], kind: r[1], label: r[2], s: r[4], e: r[5], nos: [] }); b.nos.push(r[0]); });
  return { ok: true, camp: camp_().base.name, list: [].concat(ids || []).map(i => B[i]).filter(Boolean) };
}

/** 묶음 지우기: 아직 한 장도 제출되지 않은 묶음만 (잘못 만들었을 때) */
function mealDel(token, id) {
  const a = adm_(token); mealPerm_(a, true);
  const lock = lock_();
  try {
    const sh = mealSh_(MEAL_ISS, MEAL_ISS_HEAD), v = mealVals_(MEAL_ISS, MEAL_ISS_HEAD), mine = {};
    v.forEach(r => { if (r[6] === id) mine[r[0]] = 1; });
    if (!Object.keys(mine).length) throw new Error('그 묶음을 찾지 못했어요.');
    if (mealVals_(MEAL_SUB, MEAL_SUB_HEAD).some(r => mine[r[0]])) throw new Error('이미 제출된 식권이 있어서 지울 수 없어요.');
    const keep = v.filter(r => r[6] !== id), n = v.length - keep.length;
    sh.getRange(2, 1, v.length, MEAL_ISS_HEAD.length).clearContent();
    if (keep.length) sh.getRange(2, 1, keep.length, MEAL_ISS_HEAD.length).setValues(keep.map(r => r.map((c, j) => (j >= 3 && j <= 5) ? "'" + c : c)));
    log_('관리자 ' + a.name, '식권 묶음 지움', id + ' · ' + n + '장');
  } finally { lock.releaseLock(); }
  return mealAdmin(token);
}

/** 스캐너 화면 처음: 캠프 이름 */
function mealHello() { let name = CAMP_NAME; try { name = camp_().base.name; } catch (x) {} return { ok: true, camp: name }; }

/** 스캔 (로그인 없음 · 스캐너 화면 ?page=meal): 판정 없이 제출 기록. 발급 기록에 없으면 found:false */
function mealScan(raw, dev) {
  const m = String(raw || '').match(MEAL_RX_NO); if (!m) return { ok: true, found: false, no: String(raw || '').slice(0, 40), at: stamp_(), bad: true };
  const no = m[1], iss = mealSh_(MEAL_ISS, MEAL_ISS_HEAD);
  const cell = iss.getRange('A:A').createTextFinder(no).matchEntireCell(true).findNext();
  const at = stamp_();
  if (!cell || cell.getRow() < 2) return { ok: true, found: false, no, at };
  const r = iss.getRange(cell.getRow(), 1, 1, MEAL_ISS_HEAD.length).getDisplayValues()[0];
  const lock = lock_(); let before = 0;
  try {
    const sub = mealSh_(MEAL_SUB, MEAL_SUB_HEAD);
    before = sub.getRange('A:A').createTextFinder(no).matchEntireCell(true).findAll().length;
    sub.appendRow([no, r[1], r[2], "'" + at, r[6], String(dev || '').slice(0, 30)]);
  } finally { lock.releaseLock(); }
  return { ok: true, found: true, no, kind: r[1], label: r[2], at, before };
}


/* ---------- STG 시험 체크 (11-14): 할 일 50개(아래 QA_TASKS)를 시험하는 사람마다 모두 · 「잘 됨 / 문제 있음」 · 메모.
 *  결과는 시트 「시험 결과」에 (번호 · 이름)마다 한 줄. STG(설정 「테스트 로그인」 있음)에서만 ---------- */
const QA_SH = '시험 결과', QA_HEAD = ['번호', '이름', '결과', '메모', '적은 시각', '운영 답', '답 시각'];   /* 운영 답 (11-14): 운영진이 메모에 다는 답 · 결과는 건드리지 않음 */
const QA_TASKS = [["1-01", "1. 회원 선생님 접수", "시험 선생님으로 로그인 · 동의", "STG 접수 화면 › 「STG 시험 선생님」 카드로 들어가 개인정보 동의까지. 막히는 곳 · 이상한 문구를 적어 주세요."], ["1-02", "1. 회원 선생님 접수", "본인 + 학생 3명 담기", "학생 추가에서 3명을 고르고, 학생회비가 확인 안 된 학생에게 연회비가 붙는지."], ["1-03", "1. 회원 선생님 접수", "필수 칸 빠뜨리고 다음", "학생 1명의 권수를 비우고 「다음」 → 무엇이 빠졌는지 알려 주고 그 칸으로 가는지."], ["1-04", "1. 회원 선생님 접수", "추가레슨 2회 + 선호 교수 1 · 2", "금액이 30분당 금액 × 2로 더해지는지, 선호 교수 2는 1을 고른 뒤에만 열리는지."], ["1-05", "1. 회원 선생님 접수", "추가레슨 없이 선호 교수만", "추가레슨 「신청 안 함」에서도 선호 교수 1 · 2가 골라지고 저장되는지."], ["1-06", "1. 회원 선생님 접수", "마스터클래스 신청", "교수님 · 시간이 나오고 금액이 합계에 더해지는지."], ["1-07", "1. 회원 선생님 접수", "신청 확인 금액 검산", "사람별 금액(참가비 · 레슨 · 마스터클래스 · 연회비)을 손으로 더해 합계와 같은지."], ["1-08", "1. 회원 선생님 접수", "접수하기 → 접수번호", "접수번호가 나오고 「내 접수」에 방금 사람들이 보이는지."], ["1-09", "1. 회원 선생님 접수", "방 요청 사항 (일반 방)", "참가 정보 맨 아래 「방 요청 사항」에 「○○학원과 같은 층으로 붙여 주세요 · 침대방 꼭」처럼 적고 접수 → 내 접수에서 고쳐도 남는지. (관리자 › 방배정 › 방 요청에 보이는지는 관리자 담당과 함께)"], ["2-01", "2. 가족 · 가족방", "가족 추가 3종", "학생 1명에 보호자 · 동반가족 · 「15개월 미만」 추가. 이름 · 참가비가 맞는지."], ["2-02", "2. 가족 · 가족방", "가족방 4명", "학생 + 가족 3명으로 가족방 신청 → 가족방 추가 금액 0원."], ["2-03", "2. 가족 · 가족방", "가족방 3명", "3명으로 신청 → 빈 자리 1개 140,000원이 붙는지."], ["2-04", "2. 가족 · 가족방", "가족방 5명 · 7명", "5명은 추가 금액 0원으로 넘어가고, 7명이면 「한 방은 최대 6명」으로 다음 단계가 막히는지."], ["2-05", "2. 가족 · 가족방", "형제 연결", "이미 접수된 학생을 「+ 형제」로 같은 가족방에 묶기."], ["2-06", "2. 가족 · 가족방", "가족방 현황 · 가족방만 취소", "내 접수 › 가족방 현황 표 확인 → 「가족방만 취소」(입금 전) → 가족방 금액만 빠지는지."], ["2-07", "2. 가족 · 가족방", "가족 1명 취소", "가족방 가족 1명 취소 때 「가족방은 그대로」와 빈 자리 추가 청구 안내가 나오는지."], ["2-08", "2. 가족 · 가족방", "대표 취소 → 새 대표", "대표 학생을 취소하면 새 대표를 고르게 하고, 후보에 보호자 · 동반가족이 없는지."], ["2-09", "2. 가족 · 가족방", "가족방 가족 모두 취소", "「가족방 가족 모두 취소」를 고르면 남은 가족이 함께 선택되는지."], ["2-10", "2. 가족 · 가족방", "가족방 요청 사항", "「가족방 신청」에 체크하면 아래 「가족방 요청 사항」 칸이 열리는지 · 「아기 침대 꼭」처럼 적고 접수 → 내 접수에서 다시 보이는지."], ["3-01", "3. 입금 · 환불", "입금 신고", "내 접수 › 입금 신고에서 입금자명 · 날짜 · 금액을 넣고 신고."], ["3-02", "3. 입금 · 환불", "「입금 확인 중」 표시", "신고한 사람 줄에 「입금 확인 중 · 날짜 금액」이 보이는지."], ["3-03", "3. 입금 · 환불", "관리자 확인 → 입금 확인", "STG 관리자 › 입금 신고에서 확인 → 선생님 화면이 「입금 확인」으로 바뀌는지."], ["3-04", "3. 입금 · 환불", "더 많이 신고 → 차액 돌려받기", "청구보다 많이 확인된 경우 「돌려받기 요청」이 나오고 계좌를 받는지."], ["3-05", "3. 입금 · 환불", "차수 마감 금액 안내", "입금 전인 사람 청구 칸에 마감일별 금액(12/7까지 · 12/18까지 · 이후)이 보이는지."], ["3-06", "3. 입금 · 환불", "환불 규정 표", "내 접수 아래 「취소 · 환불 규정」에서 진단서 미제출 / 진단서 제출 두 칸이 맞는지."], ["3-07", "3. 입금 · 환불", "입금된 사람 취소 요청", "입금 확인된 1명 취소 → 환불 예정 금액 · 계좌 → 요청. STG 관리자 › 환불 요청에도 보이는지."], ["3-08", "3. 입금 · 환불", "취소 요청 거두기", "방금 요청을 「취소 요청 철회」 → 다시 「정상」이 되는지."], ["3-09", "3. 입금 · 환불", "계좌 기억", "두 번째 취소 · 차액 요청 때 지난번 계좌가 미리 채워지는지."], ["4-01", "4. 원장 · 고치기", "원장 계정 로그인", "직급이 「원장」인 시험 선생님으로 로그인 (원장이 아니면 메모)."], ["4-02", "4. 원장 · 고치기", "우리 학원 전체", "다른 선생님 접수가 보이고 「접수 교사」 칸이 있는지."], ["4-03", "4. 원장 · 고치기", "다른 선생님 접수 고치기", "체크 → 「선택한 n명 정보 수정」 → 저장. 접수 교사 이름이 그대로인지."], ["4-04", "4. 원장 · 고치기", "다른 선생님 접수 취소", "입금 전 1명을 원장이 취소할 수 있는지."], ["4-05", "4. 원장 · 고치기", "선생님별 보기 · 전체 선택", "위 표 선생님 줄을 누르면 그 접수만 보이고 「전체 선택」이 그 목록만 고르는지."], ["4-06", "4. 원장 · 고치기", "일반 선생님에게는 안 보임", "원장이 아닌 시험 선생님으로 들어가 「우리 학원 전체」 탭이 없고, 다른 선생님 · 관리자가 낸 접수가 하나도 안 보이는지."], ["4-07", "4. 원장 · 고치기", "인원 추가", "「＋ 인원 추가」로 1명 더하기 → 더한 날의 차수 금액인지."], ["4-08", "4. 원장 · 고치기", "레슨 · 진도 탭 · 엑셀", "레슨 · 학생 진도 탭이 맞게 나오고 「엑셀로 받기」 파일이 열리는지."], ["5-01", "5. 음악회 · 앙상블", "오후음악회 신청 · 곡명", "학생 1명 오후음악회 신청 → 곡 목록에서 고르기 · 곡명이 「신청 확인」에 그대로."], ["5-02", "5. 음악회 · 앙상블", "곡명 빼고 신청", "오후음악회를 고르고 곡명을 비우면 어떻게 안내하는지."], ["5-03", "5. 음악회 · 앙상블", "이브닝 신청 + 음원", "이브닝 신청 후 유튜브 주소를 넣는 곳 · 마감일 안내가 나오는지."], ["5-04", "5. 음악회 · 앙상블", "트와일라잇 신청", "트와일라잇 신청과 곡 입력이 되는지."], ["5-05", "5. 음악회 · 앙상블", "음원 먼저 내기", "첫 화면 「음원 먼저 내기」로 유튜브 주소 넣기 → 내 접수에 보이는지."], ["5-06", "5. 음악회 · 앙상블", "유튜브가 아닌 주소", "엉뚱한 주소를 넣으면 막거나 안내하는지."], ["5-07", "5. 음악회 · 앙상블", "내 접수 › 음악회 탭", "음악회별로 신청한 학생 · 곡이 맞게 나오는지."], ["5-08", "5. 음악회 · 앙상블", "앙상블 신청", "대표 학원으로 앙상블 신청 · 함께하는 학원 넣기 · 다른 학원에서 보이는지."], ["6-01", "6. 비회원 · 관계자 · 안내 · 휴대폰", "비회원(학부모) 접수", "보호자 이름 · 휴대전화로 들어가 아이 1명 접수."], ["6-02", "6. 비회원 · 관계자 · 안내 · 휴대폰", "비회원 다시 들어오기", "같은 이름 · 휴대전화로 다시 들어오면 내 접수가 보이는지."], ["6-03", "6. 비회원 · 관계자 · 안내 · 휴대폰", "관계자 접수", "관계자 시험 계정으로 역할을 고르고 접수."], ["6-04", "6. 비회원 · 관계자 · 안내 · 휴대폰", "영어(해외) 화면", "STG 영어 화면에서 시험 로그인 → 접수 한 번."], ["6-05", "6. 비회원 · 관계자 · 안내 · 휴대폰", "캠프 접수 안내 13장", "「캠프 접수 안내 · 사용법」 13장을 모두 넘겨 보기. 틀린 설명 메모."], ["6-06", "6. 비회원 · 관계자 · 안내 · 휴대폰", "상담하기 질문 5개", "오른쪽 아래 「상담하기」에 직접 질문 5개. 엉뚱한 답은 질문과 함께 메모."], ["6-07", "6. 비회원 · 관계자 · 안내 · 휴대폰", "게시판 · 일정 찾기", "게시판에 글 남기기, 일정 찾기(find)에서 이름으로 찾기."], ["6-08", "6. 비회원 · 관계자 · 안내 · 휴대폰", "휴대폰 화면", "휴대폰에서 첫 화면 · 접수 단계 · 내 접수가 화면에 맞는지 (기종을 같이 적어 주세요)."]];
/** 새 접수 미리보기 (11-20, STG만): 미사스즈키 명단 · 교수진 — 화면에서 고른 것은 저장 안 함 */
function newPreview() {
  if (!qaOn_()) throw new Error('STG에서만 열려요.');
  const A = '미사스즈키', ts = teachers_().filter(t => t.acads.includes(A));
  const head = ts.find(t => t.role === '원장') || ts[0];
  const st = rows_(SH.S).filter(r => String(r['학원']) === A && r['ID']).map(r => ({ n: String(r['이름']), i: String(r['악기'] || ''), y: String(r['출생연도'] || ''), t: String(r['담당 교사'] || ''), g: String(r['성별'] || ''), p: dstr_(r['회비 납부일']) || '' }));
  let profs = []; try { profs = profPublic_().map(p => ({ n: p.n, i: p.i, mc: !!p.mc })); } catch (x) {}
  return { head: head ? head.name : '', teachers: ts.map(t => ({ n: t.name, r: t.role, i: t.inst, p: t.paidDate || '' })), students: st, profs };
}
/** 새 접수 (11-21): 필수 동의 항목 번호 (STG 새 화면 로그인 때 함께 보냄) */
function newConsentIds() { /* 11-24 메인에서도 (STG 전용으로 막혀 있어 메인 동의가 안 넘어가던 문제) */ return (camp_().consent.items || []).filter(x => x.on).map(x => x.id); }
/** 새 접수 미리보기: STG 「테스트 선생님」 이름과 학원 (명단은 화면이 가상으로 만듦) */
function newTestList() {
  if (!qaOn_()) throw new Error('STG에서만 열려요.');
  let names = []; try { names = String(setting_('테스트 선생님') || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean).slice(0, 6); } catch (x) {}
  const ts = teachers_();
  return names.map(n => { const t = ts.find(x => x.name === n); return [n, t && t.acads[0] || '미사스즈키']; });
}
/* 11-23 점검 중: 설정 「점검 중」 = 시각(예 23:45 → 그때까지) 또는 「예」(지울 때까지). 관리자 화면은 그대로 열림 */
function maint_() { let v = ''; try { v = String(setting_('점검 중') || '').trim(); } catch (e) { return null; } if (!v || /^(아니오|아니요|no|0|끔)$/i.test(v)) return null;
  const m = v.match(/(\d{1,2}):(\d{2})/); if (m) { const now = Utilities.formatDate(new Date(), TZ, 'HH:mm'), until = ('0' + m[1]).slice(-2) + ':' + m[2]; return now < until ? { until } : null; }
  return /^(예|네|켬|on|1|yes)$/i.test(v) ? { until: '' } : null; }
function maintHtml_(mt) { return '<!doctype html><meta charset="utf-8"><style>body{margin:0;font:16px/1.6 -apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;background:#F2F8F8;color:#18232B;display:grid;place-items:center;min-height:100vh;padding:16px;box-sizing:border-box}.b{background:#fff;border:1px solid #D5E6E6;border-radius:18px;padding:28px 24px;max-width:420px;text-align:center}h1{font-size:21px;margin:0 0 8px;color:#0B6F6C}p{margin:4px 0;color:#5B6B73}</style><div class="b"><h1>잠시 업데이트 중이에요</h1><p>더 편하게 쓰실 수 있게 고치고 있어요.</p><p><b>' + (mt.until ? mt.until + '쯤 다시 열려요.' : '조금 뒤 다시 열려요.') + '</b></p><p>그때 새로 고침해 주세요. 이미 저장한 내용은 그대로예요.</p></div>'; }
function newUiOn_() { try { return /^(켬|켜짐|on|1|예|yes)$/i.test(String(setting_('새 접수 화면') || '').trim()); } catch (e) { return false; } }
/* 11-30 Supabase: 옛 접수 화면(Index · 안내 ?guide · 게시판 ?board · 비회원 옛 신청서 등)을 정적 페이지로 열 때 처음 값 (앱스크립트 doGet 이 템플릿에 넣던 것) */
function oldBoot() {
  let camp = null, loginPw = '', memberUrl = '', testLogin = '', testNames = '';
  try { camp = campPublic_(); } catch (x) {}
  try { ensureSettingsLazy_(); loginPw = { pw: '1', both: '2' }[loginMode_()] || ''; memberUrl = setting_('회원관리 주소') || ''; testLogin = setting_('테스트 로그인') || ''; testNames = testLogin ? (setting_('테스트 선생님') || '') : ''; } catch (x) {}
  return { camp, loginPw, memberUrl, testLogin, testNames };
}
function newPage_(cname, as) {   /* as=member: 회원관리 「행사 참여」에서 오면 새 화면 회원 로그인 칸으로 바로 (11-26) */
  const t = HtmlService.createTemplateFromFile('New'); let stg = false, share = '', mem = ''; try { ensureSettingsLazy_(); stg = qaOn_(); share = setting_('공유주소'); mem = setting_('회원관리 주소') || ''; } catch (x) {}
  t.env = JSON.stringify({ stg, share, as: as || '', mem }); 
  return t.evaluate().setTitle((stg ? '[STG] ' : '') + cname + ' 접수').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
function qaOn_() { try { return !!String(setting_('테스트 로그인') || '').trim(); } catch (e) { return false; } }
function qaSheet_() {
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(QA_SH);
  if (!sh) { sh = ss.insertSheet(QA_SH); sh.getRange(1, 1, 1, QA_HEAD.length).setValues([QA_HEAD]).setFontWeight('bold'); sh.getRange(2, 1, 2000, QA_HEAD.length).setNumberFormat('@'); sh.setFrozenRows(1); sh.setColumnWidth(4, 420); }
  if (sh.getLastColumn() < QA_HEAD.length) sh.getRange(1, 1, 1, QA_HEAD.length).setValues([QA_HEAD]).setFontWeight('bold');
  return sh;
}
function qaList() {
  if (!qaOn_()) return { ok: false, msg: 'STG에서만 써요.' };
  const sh = qaSheet_(), n = sh.getLastRow(), v = n > 1 ? sh.getRange(2, 1, n - 1, QA_HEAD.length).getDisplayValues() : [];
  return { ok: true, tasks: QA_TASKS.map(r => ({ id: r[0], grp: r[1], task: r[2], how: r[3] })), res: v.filter(r => r[0] && r[1]).map(r => ({ id: r[0], by: r[1], res: r[2], memo: r[3], at: r[4], reply: r[5] || '', rat: r[6] || '' })) };
}
/** 운영 답: (번호 · 이름) 줄의 메모에 답만 달기 — 결과 · 메모는 그대로 */
function qaReply(q) {
  if (!qaOn_()) return { ok: false, msg: 'STG에서만 써요.' };
  q = q || {};
  const id = String(q.id || ''), by = String(q.by || '').trim().slice(0, 20), reply = String(q.reply || '').slice(0, 2000);
  const safe = x => /^[=+\-@]/.test(x) ? "'" + x : x;
  const l = lock_();
  try {
    const sh = qaSheet_(), n = sh.getLastRow(), v = n > 1 ? sh.getRange(2, 1, n - 1, 2).getDisplayValues() : [];
    const i = v.findIndex(r => r[0] === id && r[1] === by); if (i < 0) return { ok: false, msg: '그 메모를 찾지 못했어요. 새로 고쳐 주세요.' };
    const at = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd HH:mm');
    sh.getRange(i + 2, 6, 1, 2).setValues([[safe(reply), reply ? at : '']]);
    return { ok: true, at: reply ? at : '' };
  } finally { l.releaseLock(); }
}
function qaSave(q) {
  if (!qaOn_()) return { ok: false, msg: 'STG에서만 써요.' };
  q = q || {};
  const safe = x => /^[=+\-@]/.test(x) ? "'" + x : x;
  const id = String(q.id || ''), res = ['', '잘 됨', '문제 있음'].indexOf(String(q.res || '')) >= 0 ? String(q.res || '') : '';
  const memo = String(q.memo || '').slice(0, 2000), by = String(q.by || '').trim().slice(0, 20);
  if (!QA_TASKS.some(r => r[0] === id)) return { ok: false, msg: '없는 번호예요. 새로 고쳐 주세요.' };
  if (!by) return { ok: false, msg: '이름을 먼저 적어 주세요.' };
  const l = lock_();
  try {
    const sh = qaSheet_(), n = sh.getLastRow(), v = n > 1 ? sh.getRange(2, 1, n - 1, 2).getDisplayValues() : [];
    const i = v.findIndex(r => r[0] === id && r[1] === by), at = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd HH:mm');
    const row = [id, safe(by), res, safe(memo), at];   /* 운영 답(6 · 7칸)은 그대로 둠 */
    if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]); else sh.getRange(n + 1, 1, 1, row.length).setValues([row]);
    return { ok: true, at };
  } finally { l.releaseLock(); }
}

/* ---------------- 12-01 접수 통계 (공개 · 숫자만) ----------------
 * camp/stats.html 이 1분마다 부름. 이름 · 연락처 · 금액은 보내지 않음. */
function liveStats() {
  const AB = { '바이올린': 'Vn', '첼로': 'Vc', '비올라': 'Va' }, ab = v => AB[String(v || '').trim()] || (String(v || '').trim() ? '기타' : '미정');
  const live = rows_(SH.P).filter(r => r['참가자ID'] && String(r['상태'] || '정상') === '정상');
  const roleOf = {}; try { teachers_().forEach(t => t.acads.concat(['']).forEach(a => roleOf[t.name + '|' + a] = t.role)); } catch (e) {}
  const day = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v || '').slice(0, 10);
  const td = today_(), inc = (o, k, n) => { o[k] = (o[k] || 0) + (n === undefined ? 1 : n); };
  const kind = { 교사: 0, 학생: 0, 가족: 0 }, inst = {}, prog = {}, tch = {}, acad = {}, pay = { 전: 0, 신고: 0, 확인: 0 }, mc = {};
  let todayN = 0, aft = 0, eve = 0, les = 0, rooms = 0;
  live.forEach(r => {
    const k = String(r['구분'] || '') === '교사' ? '교사' : String(r['구분'] || '') === '가족' ? '가족' : '학생', a = String(r['학원'] || '-'), i = ab(r['악기']);
    kind[k]++; if (day(r['추가 일시']) === td) todayN++;
    acad[a] = acad[a] || { t: 0, s: 0, f: 0 }; acad[a][k === '교사' ? 't' : k === '학생' ? 's' : 'f']++;
    if (k !== '가족') { inst[i] = inst[i] || { s: 0, t: 0 }; inst[i][k === '교사' ? 't' : 's']++; }
    if (k === '학생') { const m = String(r['현재 진도'] || '').match(/(\d+)\s*권/); const g = m ? (+m[1] >= 10 ? '10권 이상' : m[1] + '권') : '미정'; prog[g] = prog[g] || {}; inc(prog[g], i); }
    if (k === '교사') { const ty = String(r['참가 구분'] || ''), nm = String(r['이름'] || ''); const role = /연수/.test(ty) ? '연수생' : /원장/.test(roleOf[nm + '|' + a] || roleOf[nm + '|'] || '') ? '원장' : '선생님'; tch[role] = tch[role] || {}; inc(tch[role], i); }
    const p = String(r['입금 상태'] || '전'); pay[p in pay ? p : '전']++;
    const c = String(r['음악회'] || ''); if (/오후/.test(c)) aft++; if (/이브닝/.test(c)) eve++;
    les += +String(r['추가 레슨'] || '').replace(/[^\d]/g, '') || 0;
    String(r['마스터클래스'] || '').split(/[,·]/).map(x => x.trim()).filter(Boolean).forEach(n => inc(mc, n));
    if (/^대표/.test(String(r['가족방'] || ''))) rooms++;
  });
  let ens = 0; try { ens = teams_(loadSubs_()).length; } catch (e) {}
  let camp = {}; try { const c = camp_().base || {}; camp = { name: c.name || '', start: c.start || '', end: c.end || '' }; } catch (e) {}
  return { at: Utilities.formatDate(nowD_(), TZ, 'yyyy-MM-dd HH:mm'), camp, total: live.length, acadN: Object.keys(acad).length, today: todayN, kind, inst, prog, tch, pay,
    acad: Object.keys(acad).map(n => Object.assign({ n }, acad[n])).sort((x, y) => (y.t + y.s + y.f) - (x.t + x.s + x.f) || x.n.localeCompare(y.n, 'ko')),
    aft, eve, les, mc: Object.keys(mc).map(n => ({ n, c: mc[n] })).sort((x, y) => y.c - x.c || x.n.localeCompare(y.n, 'ko')), rooms, ens };
}

/* ---------------- 12-01 심사위원용 음원 심사 (이브닝 · 악기마다 링크 하나) ----------------
 * 바이올린 링크 = 바이올린 + 비올라, 첼로 링크 = 첼로. 로그인 없이 링크의 열쇠로 들어옴. 결과는 관리자 「음원 심사」와 같은 줄에 씀. */
const JUDGE_G = { all: { label: '바이올린 · 비올라 · 첼로', ok: () => true }, vn: { label: '바이올린', ok: i => /바이올린|비올라/.test(i) }, vc: { label: '첼로', ok: i => /첼로/.test(i) } };   /* 12-01 사용자: 한 페이지에서 바이올린 · 첼로 모두 (all) — 악기별 링크도 그대로 둠 */
function judgeKey_(g, make) {
  const P = PropertiesService.getScriptProperties(), k = 'JUDGE_' + g.toUpperCase();
  let v = P.getProperty(k);
  if (!v && make) { v = Utilities.getUuid().replace(/-/g, '').slice(0, 20); P.setProperty(k, v); }
  return v || '';
}
function judgeGroup_(key) {
  key = String(key || '').trim(); if (key.length < 12) throw new Error('심사 링크가 맞지 않아요. 협회에서 받은 링크로 다시 열어 주세요.');
  const g = Object.keys(JUDGE_G).find(x => judgeKey_(x, false) === key);
  if (!g) throw new Error('심사 링크가 맞지 않아요. 협회에서 받은 링크로 다시 열어 주세요.');
  return g;
}
/** 관리자: 심사위원 링크 (없으면 열쇠를 만듦) */
function judgeLinks(token) {
  const a = adm_(token); if (!a.sup && a.perms.aud !== '편집') throw new Error('음원 심사 「편집」 권한이 있어야 해요.');
  let stg = false; try { stg = !!setting_('테스트 로그인'); } catch (x) {}
  const base = 'https://app.suzukimusickorea.org/camp/judge.html?k=';
  return Object.keys(JUDGE_G).map(g => ({ g, label: JUDGE_G[g].label + (g === 'vn' ? ' · 비올라' : ''), url: base + judgeKey_(g, true) + (stg ? '&test' : '') }));
}
/** 심사위원 화면: 이브닝 음원 목록 (자기 악기만) */
function judgeIo_(i) { i = String(i || ''); return /바이올린/.test(i) ? 0 : /비올라/.test(i) ? 1 : /첼로/.test(i) ? 2 : 3; }
function judgeList(key) {
  const g = judgeGroup_(key), C = audCfg_(), subs = loadSubs_(), age = {};
  subs.forEach(sb => { const info = ((sb.form || {}).info) || {}; sb.ppl.forEach(p => { const i = info[p.id.slice(sb.no.length + 1)] || {}; age[p.id] = i.age || ''; }); });
  const rows = audAll_(subs).filter(x => /이브닝/.test(x.con) && C[x.con] && C[x.con].on && !x.pre && JUDGE_G[g].ok(String(x.inst || '')))
    .map(x => ({ id: x.id, pid: x.pid, name: x.name, acad: x.acad, inst: x.inst, prog: x.prog, age: age[x.pid] || '', song: (x.song || '') + (x.dur ? ' · 연주 ' + x.dur + '분' : ''), dur: x.dur || '', url: x.url, at: x.at, st: x.none ? '' : (x.st || '심사 전'), none: !!x.none, rv: x.rv || '', rd: x.rd || '', memo: x.memo || '', fb: x.fb || '', stage: x.none ? '' : (x.stage || ''), con: x.con }))
    .sort((a, b) => (g === 'all' ? judgeIo_(a.inst) - judgeIo_(b.inst) : 0) || String(a.acad).localeCompare(String(b.acad), 'ko') || String(a.name).localeCompare(String(b.name), 'ko') || String(a.at).localeCompare(String(b.at)));
  const con = Object.keys(C).find(k => /이브닝/.test(k) && C[k].on) || '';
  return { g, label: JUDGE_G[g].label + (g === 'vn' ? ' · 비올라' : ''), con, end: con ? C[con].end : '', rows };
}
/** 심사위원: 승인 · 보류 · 비승인 (같은 걸 다시 누르면 심사 전) · 메모 */
function judgeSet(key, id, st, memo, fb, stage) {
  const g = judgeGroup_(key), L = judgeList(key);
  const cur = L.rows.find(x => x.id === id); if (!cur) throw new Error('이 링크로 심사할 수 없는 음원이에요. 새로 불러와 주세요.');
  if (st === '비승인' && cur.st !== '비승인' && !String(fb || '').trim()) throw new Error('비승인 사유를 골라 주세요.');
  audSet_('심사위원(' + (g === 'all' ? String(cur.inst || '').replace(/\s.*$/, '') || '전체' : JUDGE_G[g].label) + ')', '심사위원 ' + JUDGE_G[g].label, id, st, memo, fb, stage);
  return judgeList(key);
}

/* ---------------- 12-18 사용자: 당일 체크인 (학원 · 대표자 단위) ----------------
 * 시트 「체크인」 한 줄 = 학원(또는 접수 번호) 하나. 상태: 승인 · 미승인 · (빈칸 = 대기)
 * 방키 · 명찰책자 = 예/빈칸 · 현장입금 = 현장에서 받은 금액(원) · 정식 입금 확인은 「입금」 메뉴에서 따로 */
const CHK = '체크인', CHK_HEAD = ['학원', '상태', '방키', '명찰책자', '현장입금', '메모', '처리자', '시각', '키 받은 사람'];   /* 12-18 사용자: 방 체크인 — 키 받은 사람 (그 방에 배정된 사람 중에서) */
function chkRows_() { ensureHead_(CHK, CHK_HEAD); return rows_(CHK).filter(r => String(r['학원'] || '').trim()); }
function chkList(token) {
  const a = adm_(token); see_(a, ['subs']);
  return { rows: chkRows_().map(r => ({ k: String(r['학원']), st: String(r['상태'] || ''), key: String(r['방키'] || '') === '예', tag: String(r['명찰책자'] || '') === '예', cash: +String(r['현장입금'] || '').replace(/[^\d]/g, '') || 0, memo: String(r['메모'] || ''), by: String(r['처리자'] || ''), at: String(r['시각'] || ''), who: String(r['키 받은 사람'] || '') })) };
}
function chkSet(token, k, o) {
  const a = adm_(token); need_(a, ['subs']); o = o || {};
  k = String(k || '').trim().slice(0, 60); if (!k) throw new Error('학원을 확인해 주세요.');
  const lock = lock_();
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(CHK), R = chkRows_(), r = R.find(x => String(x['학원']) === k);
    const cur = r ? { st: String(r['상태'] || ''), key: String(r['방키'] || ''), tag: String(r['명찰책자'] || ''), cash: String(r['현장입금'] || ''), memo: String(r['메모'] || ''), who: String(r['키 받은 사람'] || '') } : { st: '', key: '', tag: '', cash: '', memo: '', who: '' };
    if ('st' in o) cur.st = ['승인', '미승인', ''].includes(String(o.st)) ? String(o.st) : cur.st;
    if ('key' in o) cur.key = o.key ? '예' : '';
    if ('tag' in o) cur.tag = o.tag ? '예' : '';
    if ('cash' in o) cur.cash = String(Math.max(0, Math.min(100000000, +String(o.cash || 0).replace(/[^\d]/g, '') || 0)) || '');
    if ('memo' in o) cur.memo = String(o.memo == null ? '' : o.memo).slice(0, 200);
    if ('who' in o) cur.who = String(o.who == null ? '' : o.who).trim().slice(0, 40);
    const vals = [k, cur.st, cur.key, cur.tag, cur.cash, cur.memo, a.name || '총관리자', stamp_(), cur.who];
    if (r) sh.getRange(r._row, 1, 1, CHK_HEAD.length).setValues([vals]); else sh.appendRow(vals);
    log_('관리자 ' + (a.name || ''), '체크인', k + ' · ' + (cur.st || '대기') + (cur.cash ? ' · 현장입금 ' + cur.cash : ''));
  } finally { lock.releaseLock(); }
  return chkList(token);
}


/* ================= 12-19 사용자: 당일 마스터클래스 (학원별 링크) =================
 *  camp/mcday.html?a=suji (수지스즈키) · ?a=blackcat (블랙캣스즈키) — 그 학원 원장이 회원관리 계정(이메일 · 비밀번호)으로 들어와 학생 1명을 신청
 *  · 마스터클래스 교수 2명 (45분 · 15만 원씩) · 개인레슨은 원장이 같은 링크에서 추가 (45분 · 15만 원씩)
 *  · 참가비 · 회비 · 방 없음 · 날짜는 관리자가 마스터클래스 순서 · 개인레슨 시간표에서 배정
 *  · 학원당 1명 · 쓸 수 있는 학원 = 설정 「당일 마스터클래스 학원」(쉼표) · 없으면 수지스즈키 · 블랙캣스즈키 */
const MCD_SLUG = { suji: '수지스즈키', blackcat: '블랙캣스즈키', beulraekkaet: '블랙캣스즈키' };  // 12-22 사용자: 블랙캣 주소 blackcat (예전 주소도 열림)
function mcdAcads_() { let v = ''; try { v = String(setting_('당일 마스터클래스 학원') || '').trim(); } catch (e) {} return v ? v.split(/[,，]/).map(x => x.trim()).filter(Boolean) : ['수지스즈키', '블랙캣스즈키']; }
function mcdAcad_(a) { a = String(a || '').trim(); const n = MCD_SLUG[a] || a; if (!mcdAcads_().includes(n)) throw new Error('이 링크로는 신청할 수 없어요. 협회에 문의해 주세요.'); return n; }
function mcdSub_(acad, all) { return (all || loadSubs_()).find(sb => sb.acad === acad && sb.mcday && sb.ppl.some(p => p.status !== '취소')) || null; }
function mcdWho_(tok) { const v = CacheService.getScriptCache().get('mcd_' + String(tok || '').replace(/\W/g, '')); if (!v) throw new Error('로그인이 끝났어요. 다시 로그인해 주세요.'); return JSON.parse(v); }
function mcdView_(sb) {
  if (!sb) return null; const p = sb.ppl.find(x => x.status !== '취소'), k = p.id.slice(sb.no.length + 1), i = sb.form.info[k] || {};
  const L = lessons_().filter(x => x.pid === p.id).map(x => ({ d: x.d, t: x.t, pr: x.pr }));
  return { name: p.name, inst: p.inst || '', by: (sb.mcday || {}).by || '', mc: i.mc || [], lessons: +i.lessons || 0, total: (+p.fee || 0) + (+p.lesson || 0), paid: +p.paidAmt || 0, pay: p.pay || '', when: L };
}
/** 화면 처음: 학원 · 교수 목록 (개인정보 없음) */
function mcdayInfo(a) {
  const acad = mcdAcad_(a), C = camp_(), LF = mcLeft_();
  const mcs = profs_().filter(p => p.on && p.mc).map(p => ({ n: p.name, i: p.inst, left: LF[p.name] == null ? null : LF[p.name] }));
  return { acad, stg: qaOn_(), fee: MCD_FEE, lessonMax: OPT.lessonMax, mcs, camp: { name: C.base.name, start: C.base.start, end: C.base.end, place: C.base.place }, bank: (() => { const b = acadBank_(acad); return b && b.bank ? { bank: b.bank, acct: b.acct, holder: b.holder } : null; })() };
}
/** 로그인: 회원관리 계정(이메일 · 비밀번호) · 그 학원 원장만 */
function mcdayLogin(a, email, pw) {
  const acad = mcdAcad_(a), t = acctCheck_(email, pw);
  if (!(t.role === '원장' && (t.acads || []).includes(acad))) throw new Error(acad + ' 원장님 계정으로만 들어올 수 있어요.');
  const tok = Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('mcd_' + tok, JSON.stringify({ acad, name: t.name, id: String(t.id || '') }), 21600);
  log_(t.name, '당일 마스터클래스 로그인', acad);
  return { ok: true, tok, name: t.name, me: mcdView_(mcdSub_(acad)) };
}
/** STG 시험 (12-19 사용자: 비번 없이 테스트로) — 설정 「테스트 로그인」이 있는 STG 에서만 · 「시험 원장」으로 들어감 */
function mcdayTest(a) {
  const acad = mcdAcad_(a); if (!qaOn_()) throw new Error('시험 로그인은 테스트(STG)에서만 돼요.');
  const tok = Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('mcd_' + tok, JSON.stringify({ acad, name: '시험 원장', id: '' }), 21600);
  return { ok: true, tok, name: '시험 원장', me: mcdView_(mcdSub_(acad)) };
}
/** 신청: d = { name 학생, inst 악기, age 나이(만), gender, mc: [교수 2명] } (12-19 사용자: 출생연도 → 나이) */
function mcdayApply(tok, d) {
  const u = mcdWho_(tok), acad = u.acad; d = d || {}; const t = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const age = parseInt(String(d.age == null ? '' : d.age).replace(/\D/g, ''), 10), birth = age >= 2 && age <= 30 ? String(+today_().slice(0, 4) - age) : '', name = t(d.name, 20), inst = t(d.inst, 10), gender = d.gender === '여' ? '여' : d.gender === '남' ? '남' : '';
  if (!name) throw new Error('학생 이름을 넣어 주세요.');
  if (!inst) throw new Error('악기를 골라 주세요.');
  if (!birth) throw new Error('나이를 넣어 주세요.');
  if (!gender) throw new Error('성별을 골라 주세요.');
  const names = mcList_().map(m => m.n), mc = (Array.isArray(d.mc) ? d.mc : []).map(x => t(x, 30)).filter((x, i, A) => x && A.indexOf(x) === i && names.includes(x));
  if (mc.length !== 2) throw new Error('마스터클래스 교수님을 2명 골라 주세요.');
  const lock = lock_();
  try {
    const all = loadSubs_(); if (mcdSub_(acad, all)) throw new Error(acad + ' 학원은 이미 1명이 신청했어요. 바꾸려면 협회에 말씀해 주세요.');
    const key = 'x' + Date.now(), at = stamp_();
    const F = { picked: {}, extra: [{ id: key, name, birth, inst, start: '-', teacher: u.name }], fam: [], info: {}, room: {}, join: {}, ens: {}, note: null, ri: 0, src: '당일 마스터클래스' };
    F.info[key] = { by: birth, man: String(age), gender, teacher: u.name, type: MCD_T, prog: '', pref: false, p1: '', p2: '', lessons: 0, noBase: true, mc, move: '', concert: '없음', song: '', other: false, oc: '', ot: '', dur: '', video: '' };
    const sb = { no: subNoNext_(), owner: u.name, acad, round: '', date: at.slice(0, 10), createdAt: at, rev: 1, mcday: { by: u.name, tid: u.id },
      ppl: [{ id: '', name, dtag: '', inst, kind: '학생', type: MCD_T, fee: 0, lesson: 0, dues: 0, room: 0, status: '정상', pay: '전', paidAmt: 0, batch: 1, addAt: at }], form: F };
    sb.ppl[0].id = sb.no + '_' + key;
    recalc_(sb); mcCapChk_(all, [sb]);
    writeSub_(sb, 'append');
    log_(u.name, '당일 마스터클래스 신청', acad + ' · ' + name + ' · ' + mc.join(', '));
    return { ok: true, me: mcdView_(sb) };
  } finally { lock.releaseLock(); }
}
/** 개인레슨 횟수 (원장이 넣음 · 45분 15만 원씩) */
function mcdayLessons(tok, n) {
  const u = mcdWho_(tok), acad = u.acad; n = Math.max(0, Math.min(OPT.lessonMax, parseInt(n, 10) || 0));
  const lock = lock_();
  try {
    const sb = mcdSub_(acad); if (!sb) throw new Error('먼저 신청해 주세요.');
    const p = sb.ppl.find(x => x.status !== '취소'), k = p.id.slice(sb.no.length + 1), i = sb.form.info[k];
    const had = lessons_().filter(x => x.pid === p.id).length; if (n < had) throw new Error('이미 ' + had + '번 시간이 배정돼 있어요. 줄이려면 협회에 말씀해 주세요.');
    const before = +i.lessons || 0; i.lessons = n; recalc_(sb); sb.rev = (+sb.rev || 0) + 1; writeSub_(sb);
    if (before !== n) log_(u.name, '당일 마스터클래스 개인레슨', acad + ' · ' + p.name + ' ' + before + '회 → ' + n + '회');
    return { ok: true, me: mcdView_(sb) };
  } finally { lock.releaseLock(); }
}
