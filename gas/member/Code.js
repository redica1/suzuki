/* build: 20261215-002110 */
/**
 * 스즈키 회원관리 (앱스크립트 웹 앱) — 학원 · 교사 · 학생 · 연회비
 *
 * 코드 원본: 깃허브 redica1/suzuki 의 gas/member/ (공개 저장소 — 개인정보 넣지 않음. 명단은 시트에만)
 * 시트(이 스크립트가 붙은 시트): 학원 · 교사 · 학생 · 연회비 · 설정 · 기록
 *   - 한 표에 한 종류, 한 줄에 한 건. 모든 사람·학원에 바뀌지 않는 번호(A0001 · T0001 · S0001).
 *   - 주민등록번호 · 계좌 · 집 주소는 이 시트에 두지 않음 (원본에서도 읽지 않음).
 * 처음: 함수 setup 실행 → 탭이 만들어지고 설정 탭에 관리자 비밀번호 칸이 생김 → 관리자 화면 「설정 › 원본 명단 불러오기」
 */

const SRC_ID = '1CsIOTl_N7HlETEUJFLqklgYJOC1fYfTVdfuvUUkfDPs';   // [2026]스즈키교사 연회비납부명단 (읽기만)
const CUR_Y = '2026';
/* 학생회원 자격 (10-28 정함)
   · 12개월. 이미 자격이 있고 그 뒤로 계속 재원이면 끝난 다음 달부터 이어 붙임(늦게 내도 끊김 없이 소급).
   · 처음 내거나 퇴원 뒤 다시 등록했으면 재원 시작 다음 달부터(입금이 늦어도 소급). 재원 시작을 모르면 입금 다음 달.
   · RULE2_FROM 앞에 낸 기록(예전 방식)은 입금 다음 달부터 · 앞 자격과 이어 붙이기만.
   · 2026년 이전 기록은 셈하지 않고, 가장 빨라도 2026-04 시작(기존 학생 전환). 휴원은 멈추지 않음. */
const MEM_FROM = '2026-04', RULE2_FROM = '2026-10-29';
const SEASON1_PAY_TO = '2026-12-31', SEASON1_END = '2027-03';   /* 11-29 사용자: 올해까지 낸 회비는 모두 내년 3월 31일까지 유효 */
function addMon_(ym, n) { const y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; return (y + Math.floor(m / 12)) + '-' + ('0' + ((m % 12 + 12) % 12 + 1)).slice(-2); }
function memTerms_(rows, st) {
  st = st || {}; const ev = (st.events || []).filter(e => e.d).sort((a, b) => String(a.d).localeCompare(String(b.d)));
  const out = {}; let prev = '', prevS = '';
  /* 11-29 사용자: 낸 금액은 있는데 납부일이 없으면(원본 불러오기 때 날짜 없던 줄) 그 해 1월 1일 납부로 보고 자격을 셈 */
  rows = rows.map(r => +r.paid > 0 && !/^\d{4}-\d{2}-\d{2}/.test(String(r.date || '')) && /^\d{4}$/.test(String(r.year)) ? Object.assign({}, r, { date: String(r.year) + '-01-01' }) : r);
  rows.filter(r => +r.paid > 0 && /^\d{4}-\d{2}-\d{2}/.test(String(r.date || '')) && String(r.year) >= MEM_FROM.slice(0, 4))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .forEach(r => {
      const pd = String(r.date); let s = /^\d{4}-\d{2}$/.test(String(r.start || '')) ? String(r.start) : '';
      if (!s) {
        const pm = addMon_(pd.slice(0, 7), 1);
        if (pd < RULE2_FROM) { s = pm; if (prev && addMon_(prev, 1) > s) s = addMon_(prev, 1); }
        else {
          const outs = ev.filter(e => e.s === '퇴원' && String(e.d) <= pd), lastOut = outs.length ? String(outs[outs.length - 1].d) : '';
          const cont = prev && !(lastOut && lastOut.slice(0, 7) >= prevS);
          if (cont) s = addMon_(prev, 1);
          else {
            const ins = ev.filter(e => e.s === '재원' && (!lastOut || String(e.d) > lastOut)), en = ins.length ? String(ins[0].d) : (!lastOut ? String(st.start0 || '') : '');
            s = /^\d{4}-\d{2}/.test(en) ? addMon_(en.slice(0, 7), 1) : pm;
          }
        }
        if (MEM_FROM > s) s = MEM_FROM;
      }
      const e = pd <= SEASON1_PAY_TO ? SEASON1_END : addMon_(s, 11); out[r.year] = { start: s > e ? e : s, end: e }; prev = e; prevS = s;   /* 11-29 사용자: 2026년(올해)에 낸 회비는 언제 냈든 2027-03-31까지 */
    });
  return out;
}
function memOf_(sid, all, st) {
  const rows = (all || tbl_('연회비').v).filter(d => d[0] === '학생' && d[1] === sid && d[11] !== '신고' && d[11] !== '반려').map(d => ({ year: String(d[2]), paid: d[4], date: d[5], start: d[10] }));
  if (!st) { const S2 = tbl_('학생'), i = S2.find('학생ID', sid); st = { start0: i >= 0 ? String(S2.get(i, '시작월') || '') : '', events: statesOf_(sid).map(h => ({ s: h['상태'], d: String(h['날짜'] || '') })) }; }
  const t = memTerms_(rows, st); let last = null; Object.keys(t).forEach(y => { if (!last || t[y].end > last.end) last = t[y]; }); return { terms: t, last };
}
/** 관리자: 학생 회원 자격 기간(년도별) */
function memView(who, sid) { return { terms: memOf_(String(sid || '')).terms }; }
const HEAD = {
  '학원': ['학원ID', '학원명', '구분', '상태', '원장교사ID', '원장명', '교실대표번호', '이메일', '교습과목', '시도', '시군구', '우편번호', '주소', '상세주소', '개원일', '계약체결일', '확인', '확인메모', '메모', '원본', '수정일', '수정자', '졸업연주지역', '사업자번호', '교육청인가번호', '공동원장ID', '계약문서ID', '대표번호원장'],
  '교사': ['교사ID', '이름', '구분글자', '원래이름', '휴대전화', '이메일', '학원1', '학원2', '학원3', '직급', '전공', '회원구분', '명단자격', '명단취득', '회비구분', '캠프교수', '내부외부', '상태', '확인', '확인메모', '메모', '원본', '수정일', '수정자', '영문이름', '본인자격', '회비납부방법', '강사료대상', '계약체결', '계약일', '성별', '하는일', '소속기관', '계약문서ID'],   // 하는일 · 소속기관 = 외부인(관계자) 정보 (10-31)
  '학생': ['학생ID', '학원ID', '이름', '구분글자', '원래이름', '출생연도', '출생연도추정', '전공', '시작월', '상태', '담당교사ID', '확인', '확인메모', '메모', '원본', '수정일', '수정자', '상태일', '성별'],
  '연회비': ['대상', 'ID', '년도', '부과', '납부', '납부일', '방식', '메모', '수정일', '수정자', '자격시작', '확인', '신고일', '신고자', '확인일', '확인자'],
  '인쇄행사': ['행사ID', '이름', '종류', '상태', '메모', '만든날', '수정일', '수정자'],
  '인쇄요청': ['행사ID', '교사ID', '공문', '포스터', '메모', '수정일', '수정자'],
  '자격증신청': ['신청ID', '신청일', '교사ID', '이름', '영문이름', '악기', '레벨', '발급날짜', '상태', '수정일', '처리일', '처리자'],   // 2027-01-03 교사자격증 정보 기입 (상태 접수 · 완료 · 취소)
  '설정': ['항목', '값', '설명'],
  '기록': ['일시', '누가', '표', 'ID', '동작', '내용'],
  '참가이력': ['이력ID', '대상', 'ID', '행사', '년도', '기간', '역할', '상태', '메모', '수정일', '수정자'],   // 행사 참여 기록 (10-28): 캠프·졸업연주 등이 끝나면 여기에 모음
  '공문요청': ['요청ID', '요청일', '캠프ID', '접수번호', '참가자ID', '참가자', '학원', '요청자', '학교', '학년반', '공문이름', '메모', '상태', '반려사유', '공문ID', '처리일', '처리자'],   // 12-15 신청자가 캠프 「내 접수」에서 낸 참가 공문 신청 (상태 신청 · 검토중 · 반려 · 발행완료 · 취소)
  '공문받기': ['공문ID', '문서번호', '캠프ID', '접수번호', '참가자ID', '이름', '학원', '제목', '파일', '저장일', '저장자'],   // 12-15 신청자 다운로드: 발행한 공문(캠프 참가자에 연결)의 완성 화면. 캠프 「내 접수」가 읽음
  '공문그림': ['그림ID', '이름', '종류', '데이터', '저장일', '저장자'],   // 공문 그림 (12-06): 로고 · 직인 · 그림, 데이터 = data URL
  '공문': ['공문ID', '구분', '행사', '제목', '문서번호', '시행일', '수신', '참조', '상태', '내용', '발행일', '발행자', '수정일', '수정자'],   // 공문 대장 (11-10): 상태 = 작성 중 · 발행. 발행하면 문서번호를 매기고 내용을 고정
  '문의': ['문의ID', '작성일', '교사ID', '이름', '휴대전화', '이메일', '분류', '제목', '내용', '상태', '처리일', '처리자', '수정일'],   // 문의·요청 게시판 (10-28): 상태 = 접수 · 처리중 · 완료
  '댓글': ['댓글ID', '문의ID', '작성일', '쓴사람', '이름', '내용'],   // 쓴사람 = 관리자 · 작성자
  '사진': ['교사ID', '사진', '수정일'],
  '담당': ['담당ID', '학생ID', '교사ID', '시작', '종료', '수정일', '수정자'],   // 학생 담당 선생님 이력 (10-28): 시작 · 종료 YYYY-MM, 종료 비면 지금
  '재원이력': ['이력ID', '학생ID', '상태', '날짜', '메모', '수정일', '수정자'],   // 재원 · 휴원 · 퇴원 (10-28): 날짜 YYYY-MM-DD 또는 YYYY-MM
  '회비기준': ['기준ID', '대상', '회원종류', '시작', '종료', '금액', '메모', '수정일', '수정자'],   // 기간별 회비 (10-28): 시작 · 종료 = YYYY-MM, 종료 비면 계속, 회원종류 비면 전체
  '학원서류': ['서류ID', '학원ID', '종류', '파일ID', '파일명', '형식', '크기', '올린날', '올린사람'],   // 학원 서류 (10-28): 파일은 관리자 전용 드라이브 폴더, 여기는 목록만   // 회원 사진 (10-28): 줄인 JPEG 를 data URL 로 (한 칸 5만 자 안)
  '근무이력': ['이력ID', '근무ID', '교사ID', '학원ID', '상태', '날짜', '메모', '수정일', '수정자'],
  '근무': ['근무ID', '교사ID', '학원ID', '학원명', '시작', '종료', '주근무', '출처', '메모', '수정일', '수정자', '상태', '상태일'],   // 소속 학원 이력 (10-28): 한 줄 = 한 소속 학원, 종료가 비면 지금 근무 중
  '행사보고': ['보고ID', '보낸때', '보낸곳', '종류', '대상', 'ID', '이름', '값', '처리', '처리일', '처리메모'],   // 행사 앱(캠프 등)이 보내는 줄 (10-31): 5분마다 참가이력 · 연회비로 옮김
  '계정': ['이메일', '교사ID', '비번해시', '솔트', '상태', '경로', '만든날', '처리일', '마지막로그인', '메모'],
  '요청': ['요청ID', '종류', '교사ID', '이름', '휴대전화', '이메일', '내용', '상태', '신청일', '처리일', '처리자', '메모'],
  '학원비학생': ['학생ID', '학원ID', '보호자', '보호자전화', '영수증', '영수증번호', '학생비율', '수정일', '수정자'],   // 학원비 (12-02): 학생마다 학원비만의 칸. 영수증 = 안 함 · 폰 · 사업자, 학생비율 = 비면 선생님 비율표
  '학원비설정': ['학원ID', '교사ID', '비율', '기본급', '수정일', '수정자'],   // 비율 = 1~10권 · 11권 이상 교사 % JSON, 기본급 = 매달 기본값
  '학원비월': ['월', '학생ID', '학원ID', '교사ID', '학원비', '권수', '휴강', '비율', '교사몫', '학원몫', '수정일', '수정자'],   // 한 줄 = 그 달 한 학생. 비율은 저장할 때 고정(이번 달부터만 다시 계산)
  '학원비정산': ['월', '학원ID', '교사ID', '서울페이', '공제', '기본급', '송금일', '송금액', '수정일', '수정자'],   // 공제 = [{amt, memo}] JSON, 기본급 비면 학원비설정 값
  '학원비쉬는날': ['학원ID', '날짜', '메모', '수정일', '수정자'],   // 출석부 빈칸(평일). YYYY-MM-00 = 그 달 저장 표시
  '학원비유지': ['토큰', '교사ID', '이메일', '시험', '만료', '만든날'],
  '학원비새학생': ['학생ID', '학원ID', '교사ID', '방법', '추가일', '확인일', '확인자'],   // 선생님이 넣은 학생 → 원장 알림 (확인일 = 원장이 봄)
  '학원비출석': ['월', '학생ID', '학원ID', '교사ID', '출석', '수정일', '수정자'],   // 선생님 기록용 (출석 JSON {일: o|x}). 교육청 출석부와 따로   // 로그인 유지 30일 (토큰은 해시만)
  '정산': ['교사ID', '은행', '계좌번호', '예금주', '우편번호', '주소', '상세주소', '수정일', '이메일', '집우편번호', '집주소', '집상세주소', '주민번호암호', '주민번호표시', '주민번호동의일', '소득구분'],   // 우편번호·주소·상세주소 = 우편물 받을 주소
};
const KEY = { '학원': '학원ID', '교사': '교사ID', '학생': '학생ID' };
/* 화면에서 고칠 수 있는 칸 (나머지는 서버가 정함) */
const EDIT = {
  '학원': ['학원명', '구분', '상태', '원장교사ID', '공동원장ID', '대표번호원장', '교실대표번호', '이메일', '교습과목', '시도', '시군구', '우편번호', '주소', '상세주소', '개원일', '계약체결일', '졸업연주지역', '사업자번호', '교육청인가번호', '확인', '확인메모', '메모'],
  '교사': ['이름', '구분글자', '휴대전화', '이메일', '학원1', '학원2', '학원3', '직급', '전공', '회원구분', '본인자격', '회비구분', '회비납부방법', '강사료대상', '캠프교수', '계약체결', '계약일', '성별', '상태', '확인', '확인메모', '메모', '하는일', '소속기관'],
  '학생': ['학원ID', '이름', '구분글자', '성별', '출생연도', '전공', '시작월', '상태', '담당교사ID', '확인', '확인메모', '메모'],
};
const SETTINGS = [
  ['관리자 아이디', 'admin', '관리자 화면 아이디'],
  ['관리자 비밀번호', '', '8자 이상으로 직접 적어 주세요 (노란 칸)'],
  ['테스트 표시', '아니오', 'STG 시트만 「예」 → 화면 위에 테스트 띠'],
  ['테스트 선생님', '최서희, 박정연, 김가현, 정찬양, 최승아, 황선경', 'STG(테스트 표시 = 예)에서만: 로그인 화면에 비밀번호 없이 이 선생님으로 들어가는 버튼 (쉼표로 · 캠프 STG 와 같은 명단)'],
  ['관리자 자동 로그인', '아니오', 'STG 시험용. 「예」면 비밀번호 없이 들어감 (메인에서는 꼭 아니오)'],
  ['원본 시트', SRC_ID, '처음 불러올 연회비 명단 시트 ID'],
  ['보내는 이름', '한국스즈키음악협회', '인증·안내 메일의 보내는 사람 이름'],
  ['인증 코드 화면 표시', '아니오', 'STG 시험용. 「예」면 메일과 함께 화면에도 인증 코드를 보여 줌 (메인에서는 꼭 아니오)'],
  ['정산 정보 시트', '', 'setup 이 만드는 관리자 전용 파일 ID (계좌·우편물 주소). 공유하지 마세요'],
  ['지난 회비 원본', '', '설정 › 지난 해 교사 회비 불러오기에 마지막으로 넣은 시트 ID'],
  ['공문 번호 형식', 'KSA 제{년}-{번호}호', '공문을 발행할 때 매기는 문서번호 모양. {년} = 시행 년도, {번호} = 그 해 발행 순서(3자리). 예) KSA 제{년}-{번호}호 → KSA 제2026-001호'],
  ['행사 명단 시트', '', '캠프 · 졸업연주가 읽는 「행사용 명단」 파일 ID. 바뀌면 5분 안에(그리고 매시간) 자동으로 새로 씀 (주민번호 · 계좌 · 주소 없음). 공유하지 마세요'],
  ['서류 폴더', '', '학원 서류(사업자등록증 · 인가증 · 임대계약서)를 넣는 관리자 전용 구글 드라이브 폴더 주소(또는 ID). 12-03 파일 저장 다리로 저장 · 폴더 안에 학원별 폴더'],
];

/* ====================== 웹 앱 ====================== */
function doGet(e) {
  const admin = e && e.parameter && e.parameter.page === 'admin';
  return HtmlService.createTemplateFromFile(admin ? 'Index' : 'Teacher').evaluate()
    .setTitle((function () { try { return settings_()['테스트 표시'] === '예' ? '[STG] ' : ''; } catch (x) { return ''; } })() + (admin ? '스즈키 회원관리' : '스즈키 교사 회원'))
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
function include(n) { return HtmlService.createTemplateFromFile(n).getRawContent(); }   // 공통 라이브러리(UiLib)처럼 자바스크립트 파일을 그대로 붙임

function api(name, args) {
  const open = { login, hello, tHello, tTestLogin, tEvents, tLookup, tStart, tResend, tVerify, tCreate, tLogin, tForgot, tReset, tPwChange, tMe, tEditWork, tDelWork, tSavePay, tSavePart, tSaveInfo, tSavePhoto, tAcad, tSaveAcad, tDocUp, tDocGet, tSaveStu, tSaveStus, tStuDetail, tStuSave, tStuTutor, tStuTutorDel, tStuState, tStuStateDel, tMyStu, tMyStuDetail, tMyStuPay, tTchSaves, tTchEnd, tTchFind, tTchAdd, tTchNew, tTchEvent, tTchAssign, tTchStart, tSaveRrn, tSaveInc, tPoster, tPosterSave, tPosterCancel, tCert, tCertSave, tCertCancel, tAddWork, tClassCreate, tEndWork, tMainWork, tLogout, bPost, bMine, bReply, hkHello, hkTestLogin, hkResume, hkForget, hkKeep, hkInit, hkStu, hkStuState, hkFee, hkSettle, hkRates, hkHol, hkNewOk, hkAtt };
  const fns = { printEvents, printEvSave, printData, printSet, printCopy, printExport, ogGet, ogSave, ogToken, boot, saveRow, setCheck, logs, importRoster, saveDues, delDues, duesBulk, stuSheets, reqs, reqDo, delAcad, delTch, mergeTch, payView, payAddrSet, bulkSet, saveWorks, importPastDues, importPayInfo, gmList, gmGet, gmSave, gmIssue, gmCopy, gmDel, gmImgList, gmImgPut, gmCampPeople, gmSnap, gmSnapInfo, gmTplSet, gmFromTpl, gmReqs, gmReqSet, certList, certSet, bList, bSet, bComment, bCat, photoGet, photoDel, fillRegions, saveRates, docList, docUp, docGet, docDel, docFolderGet, docFolderSave, payList, payOk, payOkMany, payNo, memView, rosterNow, inputStatus, inboxDone, acctReset, classFromStudents, delStus, asTeacher, bankImport, bankList: bankListTop, bankSet, bankDues, bankFromSheet, bankMeta, bankSplitSave, bankPay, bankCamp, bankCampPay, bankPayList, gmProjects, gmCamp, gmNewCamp, gmCampSync, devVirtual };
  try {
    if (open[name]) return Object.assign({ ok: true }, open[name].apply(null, args || []));
    if (!fns[name]) throw new UserError('알 수 없는 요청이에요.');
    const who = sess_(args && args[0]);
    return Object.assign({ ok: true }, fns[name].apply(null, [who].concat((args || []).slice(1))));
  } catch (e) {
    if (e instanceof UserError) return { ok: false, msg: e.message };
    console.error(name, e && e.stack || e);
    return { ok: false, msg: '잠시 문제가 생겼어요: ' + (e && e.message || e) };
  }
}
class UserError extends Error {}
const fail = m => { throw new UserError(m); };

/* ---------- 로그인 ---------- */
function hello() {
  const s = settings_();
  return { test: s['테스트 표시'] === '예', auto: s['관리자 자동 로그인'] === '예', ready: !!s['관리자 비밀번호'] || s['관리자 자동 로그인'] === '예' };
}
function login(id, pw, auto) {
  const s = settings_();
  if (auto) { if (s['관리자 자동 로그인'] !== '예') fail('자동 로그인이 꺼져 있어요.'); }
  else {
    limit_('lg', 10, 900, '여러 번 틀렸어요. 15분 뒤 다시 해 주세요.');
    if (!s['관리자 비밀번호'] || String(s['관리자 비밀번호']).length < 8) fail('설정 탭에 관리자 비밀번호(8자 이상)를 먼저 적어 주세요.');
    if (String(id).trim() !== String(s['관리자 아이디'] || 'admin') || String(pw) !== String(s['관리자 비밀번호'])) fail('아이디나 비밀번호가 맞지 않아요.');
  }
  const t = Utilities.getUuid();
  CacheService.getScriptCache().put('ss:' + t, JSON.stringify({ name: '관리자', at: now_() }), 6 * 3600);
  rosterTrigOk_();
  return { sess: t };
}
function sess_(t) {
  const v = t && CacheService.getScriptCache().get('ss:' + t);
  if (!v) fail('LOGIN 로그인 시간이 지났어요. 다시 로그인해 주세요.');
  CacheService.getScriptCache().put('ss:' + t, v, 6 * 3600);
  return JSON.parse(v);
}

/* ---------- 읽기 ---------- */
/** 12-01 사용자: 회원구분 「중급 연수」 없앰 → 이미 중급 연수인 선생님을 정식 교사로 (한 번만) */
function midKindMerge_() { if (settings_()['중급연수 합침'] === '12-01') return 0;
  const lock = LockService.getScriptLock(); lock.waitLock(20000); let n = 0, names = [];
  try { const T = tbl_('교사'), c = T.h.indexOf('회원구분'); if (c < 0) return 0;
    T.v.forEach((r, i) => { if (String(r[c]) === '중급 연수') { T.set(i, { '회원구분': '정식 교사' }); n++; names.push(T.get(i, '이름')); } });
    setSetting_('중급연수 합침', '12-01'); log_('시스템', '교사', '-', '중급 연수 → 정식 교사', n + '명' + (names.length ? ' · ' + names.slice(0, 40).join(', ') : '')); } finally { lock.releaseLock(); }
  return n; }
function boot(who) {
  try { midKindMerge_(); } catch (e) {}
  const out = {};
  ['학원', '교사', '학생', '연회비'].forEach(n => { const T = tbl_(n); out[n] = { h: T.h, rows: T.v }; });
  out.test = settings_()['테스트 표시'] === '예';
  const acc = {}; tbl_('계정').v.forEach(r => { if (r[1]) acc[r[1]] = r[4]; }); out.acc = acc;
  out.reqN = tbl_('요청').v.filter(r => r[7] === '대기').length;
  out.payN = tbl_('연회비').v.filter(r => r[0] === '학생' && r[11] === '신고').length;
  out.pdSrc = String(settings_()['지난 회비 원본'] || '');
  { const R = tbl_('회비기준'); out.rates = { h: R.h, rows: R.v }; }
  out.bN = tbl_('문의').v.filter(r => r[9] === '접수').length;
  try { out.mailLeft = MailApp.getRemainingDailyQuota(); } catch (e) { out.mailLeft = -1; }   /* 오늘 보낼 수 있는 메일 남은 수 (10-28) */
  { const W = tbl_('근무'); out['근무'] = { h: W.h, rows: W.v }; }
  const pf = {}; try { const P = payTbl_(), c = col_(P); P.v.forEach(r => { pf[r[0]] = { a: !!r[c['계좌번호']], h: !!r[c['집주소']], m: !!r[c['주소']], r: !!r[c['주민번호암호']] }; }); } catch (e) {}
  out.pay = pf;   // 있음/없음만 (값은 「내용 보기」로)
  out.empty = !out['학원'].rows.length && !out['교사'].rows.length;
  out.now = now_();
  return out;
}
function logs(who) {
  const T = tbl_('기록'); return { h: T.h, rows: T.v.slice(-300).reverse() };
}

/* ---------- 쓰기 ---------- */
function saveRow(who, table, obj, base) {
  if (!KEY[table]) fail('고칠 수 없는 표예요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_(table), k = KEY[table];
    const o = clean_(table, obj || {});
    let i = obj[k] ? T.find(k, obj[k]) : -1;
    if (obj[k] && i < 0) fail('그 번호를 찾지 못했어요. 새로 고침해 주세요.');
    if (i >= 0 && base && String(T.get(i, '수정일')) !== String(base)) fail('다른 사람이 먼저 고쳤어요 (' + T.get(i, '수정일') + '). 새로 고침 뒤 다시 해 주세요.');
    const stamp = now_();
    if (table === '학원') {   /* 「대표번호 = 원장 번호」면 원장 휴대전화를 대표번호로 (10-31) */
      const flag = '대표번호원장' in o ? o['대표번호원장'] : (i >= 0 ? T.get(i, '대표번호원장') : '');
      if (flag === '예') { const hid = '원장교사ID' in o ? o['원장교사ID'] : (i >= 0 ? T.get(i, '원장교사ID') : ''); const ph = hid ? headPhone_(hid) : '';
        if (!ph) fail(hid ? '대표 선생님 휴대전화가 비어 있어요. 교사정보에서 먼저 넣어 주세요.' : '「대표 휴대전화로」는 대표를 먼저 골라 주세요.'); o['교실대표번호'] = ph; }
    }
    let id = obj[k], diff = [];
    if (i < 0) {
      id = nextId_(T, k, { '학원': 'A', '교사': 'T', '학생': 'S' }[table]);
      const row = Object.assign({}, o, { [k]: id, '원본': '새로 추가', '수정일': stamp, '수정자': who.name });
      if (table === '학생' && !row['상태']) row['상태'] = '재원';
      if (table === '교사' && !row['상태']) row['상태'] = '활동';
      if (table === '학원' && !row['상태']) row['상태'] = '운영';
      T.append(row); diff = ['새로 추가'];
    } else {
      EDIT[table].forEach(c => { if (c in o && String(o[c]) !== String(T.get(i, c))) diff.push(c + ': ' + T.get(i, c) + ' → ' + o[c]); });
      if (!diff.length) return { row: T.rowObj(i), same: true };
      T.set(i, Object.assign({}, o, { '수정일': stamp, '수정자': who.name }));
    }
    if (table === '교사' && '휴대전화' in o) headPhoneSync_(id, o['휴대전화'], who.name);
    if (table === '교사') try { tState_(id, true); } catch (e) { }
    log_(who.name, table, id, i < 0 ? '추가' : '수정', diff.join(' · ').slice(0, 1000));
    if (table === '학원' || table === '교사') try { roleSyncAll_(who.name); } catch (e) { }
    const T2 = tbl_(table); return { row: T2.rowObj(T2.find(k, id)) };
  } finally { lock.releaseLock(); }
}
/** 잘못 넣은 학원 지우기 — 소속 교사·학생·원장이 연결돼 있으면 막음 (그럴 땐 상태를 「탈퇴」로) */
function delAcad(who, id) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const A = tbl_('학원'), i = A.find('학원ID', id); if (i < 0) fail('학원을 찾지 못했어요.');
    const name = A.get(i, '학원명');
    const T = tbl_('교사'), tc = col_(T), nT = T.v.filter(r => [r[tc['학원1']], r[tc['학원2']], r[tc['학원3']]].indexOf(id) >= 0).length;
    const S = tbl_('학생'), sc = col_(S), nS = S.v.filter(r => r[sc['학원ID']] === id).length;
    if (nT || nS) fail(name + ' 에 소속 교사 ' + nT + '명 · 학생 ' + nS + '명이 있어 지울 수 없어요. 먼저 옮기거나, 상태를 「탈퇴」로 바꿔 주세요.');
    A.sh.deleteRow(i + 2);
    log_(who.name, '학원', id, '삭제', name);
    return { ok2: true };
  } finally { lock.releaseLock(); }
}
/** 11-29 사용자: 관리자 교사 지우기 — 교사 줄 · 근무 · 계정 · 담당 · 사진 · (낸 돈 없는) 연회비 줄을 함께 지움.
 *  학원 대표(원장 · 공동대표)로 지정된 선생님은 먼저 대표를 바꿔야 지울 수 있음. 낸 연회비 줄 · 참가이력 · 기록은 남김(돈 · 행사 기록) */
function delTch(who, id) {
  id = String(id || ''); if (!id) fail('지울 선생님을 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const T = tbl_('교사'), i = T.find('교사ID', id); if (i < 0) fail('선생님을 찾지 못했어요. 새로 고침해 주세요.');
    const name = T.get(i, '이름');
    const A = tbl_('학원'), heads = A.v.filter((r, j) => isHeadOf_(A.get(j, '원장교사ID'), A.get(j, '공동원장ID'), id)).map((r, j) => r[1]);
    if (heads.length) fail(name + ' 선생님은 ' + heads.join(', ') + ' 대표로 지정돼 있어요. 학원 정보에서 대표를 먼저 바꿔 주세요.');
    T.sh.deleteRow(i + 2);
    const drop = (n, col, keep) => { try { const R = tbl_(n), c = R.h.indexOf(col); if (c < 0) return 0; const L = R.v.map((r, k) => String(r[c]) === id && !(keep && keep(r)) ? k : -1).filter(k => k >= 0).sort((a, b) => b - a); L.forEach(k => R.sh.deleteRow(k + 2)); if (L.length) dirty_(n); return L.length; } catch (e) { return 0; } };
    const n = { 근무: drop('근무', '교사ID'), 계정: drop('계정', '교사ID'), 담당: drop('담당', '교사ID'), 사진: drop('사진', '교사ID') };
    { const D = tbl_('연회비'), L = D.v.map((r, k) => r[0] === '교사' && String(r[1]) === id && !(+r[4] > 0) ? k : -1).filter(k => k >= 0).sort((a, b) => b - a); L.forEach(k => D.sh.deleteRow(k + 2)); n.연회비 = L.length; }
    dirty_('교사'); log_(who.name, '교사', id, '삭제', name + ' · ' + Object.keys(n).filter(k => n[k]).map(k => k + ' ' + n[k]).join(' · '));
    return { ok2: true, name };
  } finally { lock.releaseLock(); }
}
/** 12-13 사용자: 관리자 「중복 합치기」 — 같은 선생님이 두 번 들어간 기록을 하나로.
 *  남길 기록(keep)에 합칠 기록(drop)의 근무 · 계정 · 요청 · 문의 · 담당 · 학원 대표 · 학생 담당 · 연회비 · 참가이력 · 학원비 · 통장 · 정산 정보를 옮김.
 *  keep 칸이 비어 있으면 drop 값으로 채움. drop 줄은 지우지 않고 「탈퇴」 + 확인메모 「중복 → keep 로 합침」 */
function mergeTch(who, keep, drop) {
  keep = String(keep || ''); drop = String(drop || '');
  if (!keep || !drop) fail('남길 선생님과 합칠 선생님을 골라 주세요.');
  if (keep === drop) fail('같은 선생님을 두 번 골랐어요.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const stamp = now_(), by = who.name, n = {};
    const add = (k, x) => { if (x) n[k] = (n[k] || 0) + x; };
    let T = tbl_('교사'); const ki = T.find('교사ID', keep), di = T.find('교사ID', drop);
    if (ki < 0 || di < 0) fail('선생님을 찾지 못했어요. 새로 고침해 주세요.');
    if (/^중복 → /.test(String(T.get(di, '확인메모') || ''))) fail(T.get(di, '이름') + ' 기록은 이미 합쳤어요.');
    const kName = T.get(ki, '이름'), dName = T.get(di, '이름');
    /* 1) 남길 기록의 빈 칸을 채움 */
    const FILL = ['이메일', '영문이름', '성별', '휴대전화', '본인자격', '명단자격', '명단취득', '회비납부방법', '강사료대상', '계약체결', '계약일', '계약문서ID', '하는일', '소속기관', '전공'];
    const up = {}; FILL.forEach(k => { if (T.h.indexOf(k) >= 0 && !String(T.get(ki, k) || '').trim() && String(T.get(di, k) || '').trim()) up[k] = T.get(di, k); });
    if (/^[A-Za-z]/.test(dName) && !String(T.get(ki, '영문이름') || '').trim()) up['영문이름'] = dName;
    up['메모'] = [T.get(ki, '메모'), '합침: ' + dName + '(' + drop + ') ' + stamp.slice(0, 10)].filter(Boolean).join(' · ').slice(0, 500);
    T.set(ki, Object.assign(up, { '수정일': stamp, '수정자': by }));
    n['빈 칸 채움'] = Object.keys(up).length - 1;
    /* 2) 교사ID 칸만 있는 표: 그대로 옮김 */
    const mv = (name, col) => { try { const R = tbl_(name), c = R.h.indexOf(col); if (c < 0) return 0; let m = 0;
      R.v.forEach((r, i) => { if (String(r[c]) === drop) { R.sh.getRange(i + 2, c + 1).setValue(keep); r[c] = keep; m++; } }); if (m) dirty_(name); return m; } catch (e) { return 0; } };
    ['근무이력', '계정', '요청', '문의', '인쇄요청', '학원비설정', '학원비월', '학원비정산', '학원비유지', '학원비새학생', '학원비출석', '학원비학생'].forEach(nm => add(nm, mv(nm, '교사ID')));
    add('학생 담당', mv('학생', '담당교사ID'));
    add('담당 이력', mv('담당', '교사ID'));
    { const P = tbl_('사진'); if (P.find('교사ID', keep) < 0) add('사진', mv('사진', '교사ID')); }
    /* 3) 근무: 같은 학원이 이미 있으면(지금 근무 중) drop 줄은 지움, 아니면 옮김 */
    { const W = tbl_('근무'), c = col_(W), open = {}; W.v.forEach(r => { if (r[c['교사ID']] === keep && !r[c['종료']]) open[r[c['학원ID']]] = 1; });
      const del = []; let m = 0;
      W.v.forEach((r, i) => { if (r[c['교사ID']] !== drop) return; if (!r[c['종료']] && r[c['학원ID']] && open[r[c['학원ID']]]) del.push(i); else { W.set(i, { '교사ID': keep, '주근무': '', '수정일': stamp, '수정자': by }); m++; if (!r[c['종료']]) open[r[c['학원ID']]] = 1; } });
      del.sort((a, b) => b - a).forEach(i => W.sh.deleteRow(i + 2)); if (del.length) dirty_('근무'); add('근무', m); }
    /* 4) 학원 대표 · 공동대표 */
    { const A = tbl_('학원'), c = col_(A); let m = 0;
      A.v.forEach((r, i) => { const o = {};
        if (r[c['원장교사ID']] === drop) { o['원장교사ID'] = keep; o['원장명'] = kName; }
        if (c['공동원장ID'] != null) { const co = String(r[c['공동원장ID']] || '').split(/[,\s]+/).filter(Boolean); if (co.indexOf(drop) >= 0) o['공동원장ID'] = co.map(x => x === drop ? keep : x).filter((x, k, a) => a.indexOf(x) === k && x !== (o['원장교사ID'] || r[c['원장교사ID']])).join(', '); }
        if (Object.keys(o).length) { A.set(i, Object.assign(o, { '수정일': stamp, '수정자': by })); m++; } });
      add('학원 대표', m); }
    /* 5) 연회비: 같은 해에 둘 다 있으면 낸 쪽을 남김 */
    { const D = tbl_('연회비'), paid = r => +r[4] > 0, kRow = {}, del = []; let m = 0;
      D.v.forEach((r, i) => { if (r[0] === '교사' && String(r[1]) === keep) kRow[r[2]] = i; });
      D.v.forEach((r, i) => { if (r[0] !== '교사' || String(r[1]) !== drop) return; const k = kRow[r[2]];
        if (k == null) { D.set(i, { 'ID': keep, '수정일': stamp, '수정자': by }); m++; return; }
        if (paid(r) && !paid(D.v[k])) { del.push(k); D.set(i, { 'ID': keep, '수정일': stamp, '수정자': by }); m++; }
        else if (paid(r) && paid(D.v[k])) { D.set(i, { 'ID': keep, '메모': [r[7], '합침 ' + drop].filter(Boolean).join(' · '), '수정일': stamp, '수정자': by }); m++; }
        else del.push(i); });
      del.sort((a, b) => b - a).forEach(i => D.sh.deleteRow(i + 2)); add('연회비', m); if (del.length) n['연회비 겹친 줄 지움'] = del.length; }
    /* 6) 참가이력 (대상 교사) */
    { const P = tbl_('참가이력'); let m = 0; P.v.forEach((r, i) => { if (P.get(i, '대상') === '교사' && String(P.get(i, 'ID')) === drop) { P.set(i, { 'ID': keep }); m++; } }); add('참가이력', m); }
    /* 7) 정산 정보(별도 파일): 남길 쪽에 없을 때만 옮김 */
    try { const P = payTbl_(), j = P.find('교사ID', drop); if (j >= 0 && P.find('교사ID', keep) < 0) { P.set(j, { '교사ID': keep }); add('정산 정보', 1); } } catch (e) { }
    /* 8) 통장 · 통장상세 · 지급 (별도 파일) */
    try { const B = bankTbl_(), c = B.c('교사ID'); let m = 0; if (c >= 0) B.v.forEach((r, i) => { if (r[c] === drop) { B.set(i, { '교사ID': keep }); m++; } }); add('통장', m); } catch (e) { }
    try { const B = bankSheet_('통장상세', BANK_SPLIT_HEAD), cd = B.c('대상'), ci = B.c('ID'); let m = 0; B.v.forEach((r, i) => { if (r[cd] === '교사' && r[ci] === drop) { B.set(i, { 'ID': keep }); m++; } }); add('통장 나누기', m); } catch (e) { }
    try { const B = bankSheet_('지급', BANK_PAY_HEAD), c = B.c('교사ID'); let m = 0; B.v.forEach((r, i) => { if (r[c] === drop) { B.set(i, { '교사ID': keep }); m++; } }); add('지급', m); } catch (e) { }
    /* 9) 합친 기록은 탈퇴로 (지우지 않음) · 학원칸 다시 맞춤 */
    T = tbl_('교사'); const d2 = T.find('교사ID', drop);
    if (d2 >= 0) T.set(d2, { '상태': '탈퇴', '확인': '확인', '확인메모': ('중복 → ' + keep + ' 로 합침 · ' + stamp.slice(0, 10)).slice(0, 200), '이메일': '', '수정일': stamp, '수정자': by });
    syncAcads_(keep); syncAcads_(drop);
    dirty_('교사');
    const what = Object.keys(n).filter(k => n[k]).map(k => k + ' ' + n[k]).join(' · ');
    log_(by, '교사', keep, '중복 합치기', dName + '(' + drop + ') → ' + kName + '(' + keep + ')' + (what ? ' · ' + what : ''));
    return { keep, drop, keepName: kName, dropName: dName, n };
  } finally { lock.releaseLock(); }
}
/** 관리자: 잘못 넣은 학생 지우기 (11-01). 회비를 낸 기록이나 행사 참가 이력이 있으면 지우지 않고 「퇴원」을 권함.
 *  지우면 그 학생의 담당 · 재원 이력 · (납부 없는) 연회비 줄도 함께 지움 */
function delStus(who, ids) {
  ids = (ids || []).map(String).filter((x, k, a) => x && a.indexOf(x) === k).slice(0, 500); if (!ids.length) fail('지울 학생을 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const S2 = tbl_('학생'), D = tbl_('연회비'), P = tbl_('참가이력'), paid = {}, part = {};
    D.v.forEach(r => { if (r[0] === '학생' && +r[4] > 0) paid[r[1]] = 1; });
    P.v.forEach((r, i) => { if (P.get(i, '대상') === '학생') part[P.get(i, 'ID')] = 1; });
    const del = [], keep = [], gone = {}, names = [];
    ids.forEach(id => { const i = S2.find('학생ID', id); if (i < 0) return; if (paid[id] || part[id]) keep.push(S2.get(i, '이름')); else { del.push(i); gone[id] = 1; names.push(S2.get(i, '이름') + '(' + id + ')'); } });
    del.sort((a, b) => b - a).forEach(i => S2.sh.deleteRow(i + 2));
    ['담당', '재원이력'].forEach(n => { const R = tbl_(n), c = R.h.indexOf('학생ID'); R.v.map((r, i) => gone[r[c]] ? i : -1).filter(i => i >= 0).sort((a, b) => b - a).forEach(i => R.sh.deleteRow(i + 2)); });
    { const D2 = tbl_('연회비'); D2.v.map((r, i) => r[0] === '학생' && gone[r[1]] ? i : -1).filter(i => i >= 0).sort((a, b) => b - a).forEach(i => D2.sh.deleteRow(i + 2)); }
    if (del.length) { dirty_('학생'); log_(who.name, '학생', '-', '삭제', names.join(', ').slice(0, 1000)); }
    return { n: del.length, ids: Object.keys(gone), keep };
  } finally { lock.releaseLock(); }
}
/** 관리자: 교사 여러 명에게 직급 · 캠프교수 · 회비면제 한꺼번에 (10-28) */
function bulkSet(who, ids, ch) {
  ch = ch || {}; const ok = { '회원구분': TCH_KINDS_.concat(['확인 전'], NONMEM_), '캠프교수': ['예', '아니오'], '회비구분': ['납부', '면제'] };   /* 직급은 자동 (11-01) */
  const upd = {}; Object.keys(ok).forEach(k => { if (k in ch) { if (ok[k].indexOf(ch[k]) < 0) fail(k + ' 값이 틀렸어요.'); upd[k] = ch[k]; } });
  if (!Object.keys(upd).length) fail('바꿀 것을 골라 주세요.');
  if (NONMEM_.indexOf(upd['회원구분']) >= 0) upd['회비구분'] = '면제';   /* 비회원 · 외국인 = 연회비 면제 */
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('교사'), stamp = now_(); let n = 0;
    (ids || []).forEach(id => { const i = T.find('교사ID', id); if (i < 0) return; T.set(i, Object.assign({}, upd, { '수정일': stamp, '수정자': who.name })); n++; });
    log_(who.name, '교사', (ids || []).slice(0, 20).join(','), '한꺼번에 바꾸기', Object.keys(upd).map(k => k + '=' + (upd[k] || '없음')).join(' · ') + ' · ' + n + '명');
    return { n, stamp, upd };
  } finally { lock.releaseLock(); }
}
function setCheck(who, table, ids, val) {
  if (!KEY[table]) fail('표 이름이 틀렸어요.');
  if (['확인 전', '확인', '확인 필요'].indexOf(val) < 0) fail('확인 값이 틀렸어요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_(table), k = KEY[table], col = T.h.indexOf('확인') + 1, ucol = T.h.indexOf('수정일') + 1, wcol = T.h.indexOf('수정자') + 1, stamp = now_();
    let n = 0;
    (ids || []).forEach(id => { const i = T.find(k, id); if (i < 0) return;
      T.sh.getRange(i + 2, col).setValue(val); T.sh.getRange(i + 2, ucol).setValue(stamp); T.sh.getRange(i + 2, wcol).setValue(who.name); n++; });
    log_(who.name, table, (ids || []).slice(0, 20).join(',') + ((ids || []).length > 20 ? ' …' : ''), '확인 표시', val + ' ' + n + '건');
    return { n, stamp };
  } finally { lock.releaseLock(); }
}
function saveDues(who, d) {
  d = d || {};
  if (['교사', '학생'].indexOf(d['대상']) < 0) fail('대상이 틀렸어요.');
  if (!/^\d{4}$/.test(String(d['년도']))) fail('년도를 확인해 주세요.');
  const due = num_(d['부과']), paid = num_(d['납부']);
  if (due < 0 || paid < 0 || due > 5000000 || paid > 5000000) fail('금액을 확인해 주세요.');
  if (paid > 0 && !/^\d{4}-\d{2}-\d{2}$/.test(String(d['납부일'] || ''))) fail('납부일을 골라 주세요.');
  const ms = String(d['자격시작'] || '').trim(); if (ms && !/^\d{4}-(0[1-9]|1[0-2])$/.test(ms)) fail('자격 시작은 2026-04 처럼 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('연회비'); const stamp = now_();
    const i = T.v.findIndex(r => r[0] === d['대상'] && String(r[1]) === String(d.ID) && String(r[2]) === String(d['년도']));
    const row = { '대상': d['대상'], 'ID': d.ID, '년도': String(d['년도']), '부과': due, '납부': paid, '납부일': String(d['납부일'] || ''), '방식': String(d['방식'] || '').slice(0, 20), '메모': String(d['메모'] || '').slice(0, 200), '수정일': stamp, '수정자': who.name, '자격시작': d['대상'] === '학생' ? ms : '', '확인': paid > 0 ? '확인' : '', '확인일': paid > 0 ? stamp : '', '확인자': paid > 0 ? who.name : '' };
    if (i < 0) T.append(row); else T.set(i, row);
    log_(who.name, '연회비', d.ID, i < 0 ? '추가' : '수정', d['년도'] + ' 부과 ' + due + ' · 납부 ' + paid + ' ' + (d['납부일'] || ''));
    return { rows: tbl_('연회비').v };
  } finally { lock.releaseLock(); }
}
/** 관리자: 한 학원 재원 학생의 그해 회비를 한꺼번에 「납부 · 확인」으로 (11-29 사용자) — apply 없으면 명단만, apply 면 고른 학생만 넣음 · 이미 낸 학생은 건너뜀 */
function duesBulk(who, aid, year, date, amt, ids, apply) {
  year = String(year || ''); if (!/^\d{4}$/.test(year)) fail('년도를 확인해 주세요.');
  aid = String(aid || ''); if (!aid) fail('학원을 골라 주세요.');
  const read = () => {
    const S2 = tbl_('학생'), sc = col_(S2), D = tbl_('연회비'), has = {};
    D.v.forEach((r, i) => { if (r[0] === '학생' && String(r[2]) === year) has[r[1]] = { i, paid: num_(r[4]), st: String(r[11] || '') }; });
    const list = S2.v.filter(r => String(r[sc['학원ID']]) === aid && (String(r[sc['상태']] || '재원') === '재원')).map(r => {
      const id = String(r[sc['학생ID']]), h = has[id], paid = !!(h && h.paid > 0 && h.st !== '신고' && h.st !== '반려');
      return { id, name: String(r[sc['이름']]) + (r[sc['구분글자']] ? ' ' + r[sc['구분글자']] : ''), inst: String(r[sc['전공']] || ''), st: paid ? '납부' : h && h.st === '신고' ? '신고 중' : '미납', row: h ? h.i : -1 };
    }).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    return { D, list };
  };
  if (!apply) return { list: read().list.map(x => ({ id: x.id, name: x.name, inst: x.inst, st: x.st })) };
  date = String(date || '').trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('납부일을 골라 주세요.');
  const a = num_(amt); if (!(a > 0) || a > 5000000) fail('금액을 확인해 주세요.');
  const pick = {}; (ids || []).forEach(x => pick[String(x)] = 1);
  const lock = LockService.getScriptLock(); lock.waitLock(30000); let n = 0, u = 0, skip = 0;
  try {
    const { D, list } = read(), stamp = now_(), add = [];
    const base = { '부과': a, '납부': a, '납부일': date, '방식': '일괄', '수정일': stamp, '수정자': who.name, '확인': '확인', '확인일': stamp, '확인자': who.name };
    list.forEach(x => {
      if (!pick[x.id]) return; if (x.st === '납부') { skip++; return; }
      if (x.row >= 0) { const m = String(D.v[x.row][7] || ''); D.set(x.row, Object.assign({}, base, { '메모': (m ? m + ' · ' : '') + '학원 일괄 납부 ' + stamp.slice(0, 10) })); u++; }
      else add.push(Object.assign({ '대상': '학생', 'ID': x.id, '년도': year, '메모': '학원 일괄 납부 ' + stamp.slice(0, 10), '자격시작': '' }, base));
    });
    if (add.length) { dirty_('연회비'); D.sh.getRange(D.v.length + 2, 1, add.length, D.h.length).setNumberFormat('@').setValues(add.map(o => D.h.map(k => o[k] == null ? '' : String(o[k])))); n = add.length; }
    log_(who.name, '연회비', aid, '학원 일괄 납부', year + ' · ' + date + ' · ' + a + '원 · 새로 ' + n + ' · 고침 ' + u + (skip ? ' · 이미 납부 ' + skip : ''));
  } finally { lock.releaseLock(); }
  return { n, u, skip, list: read().list.map(x => ({ id: x.id, name: x.name, inst: x.inst, st: x.st })) };
}
function delDues(who, target, id, y) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('연회비'); const i = T.v.findIndex(r => r[0] === target && String(r[1]) === String(id) && String(r[2]) === String(y));
    if (i >= 0) { T.sh.deleteRow(i + 2); log_(who.name, '연회비', id, '삭제', y); }
    return { rows: tbl_('연회비').v };
  } finally { lock.releaseLock(); }
}

function clean_(table, o) {
  const r = {};
  EDIT[table].forEach(c => { if (c in o) r[c] = String(o[c] == null ? '' : o[c]).trim().slice(0, 300); });
  if ('휴대전화' in r) r['휴대전화'] = digits_(r['휴대전화']);
  if (table === '교사' && '회원구분' in r) { if (r['회원구분'] && KIND_ALL_.indexOf(r['회원구분']) < 0) fail('회원 종류를 골라 주세요.'); if (NONMEM_.concat(['외부인']).indexOf(r['회원구분']) >= 0) r['회비구분'] = '면제'; }
  if ('교실대표번호' in r) { r['교실대표번호'] = digits_(r['교실대표번호']); if (r['교실대표번호'] && !TEL_RE.test(r['교실대표번호'])) fail('교실 대표 번호를 확인해 주세요.'); }
  if (table === '학원' && '학원명' in r && !r['학원명']) fail('학원명을 넣어 주세요.');
  if ('대표번호원장' in r) r['대표번호원장'] = r['대표번호원장'] === '예' ? '예' : '';
  if (table === '교사' && '이름' in r && !r['이름']) fail('이름을 넣어 주세요.');
  if (table === '학생') {
    if ('이름' in r && !r['이름']) fail('학생 이름을 넣어 주세요.');
    if (r['출생연도'] && !/^(19|20)\d{2}$/.test(r['출생연도'])) fail('출생연도는 4자리로 넣어 주세요.');
  }
  if ('성별' in r && ['', '남', '여'].indexOf(r['성별']) < 0) fail('성별은 남 · 여 중에 골라 주세요.');
  if (r['확인'] && ['확인 전', '확인', '확인 필요'].indexOf(r['확인']) < 0) r['확인'] = '확인 전';
  if ('계약체결' in r && ['', '예', '아니오'].indexOf(r['계약체결']) < 0) r['계약체결'] = '';
  if ('졸업연주지역' in r && r['졸업연주지역'] && REGIONS.indexOf(r['졸업연주지역']) < 0) fail('졸업연주 지역을 골라 주세요.');
  if ('사업자번호' in r) r['사업자번호'] = bizNo_(r['사업자번호']);
  if ('교육청인가번호' in r) r['교육청인가번호'] = r['교육청인가번호'].slice(0, 40);
  if ('교습과목' in r) r['교습과목'] = r['교습과목'].split(/[,，、]/).map(x => x.trim()).filter((x, k, a) => x && a.indexOf(x) === k).join(', ');
  if (r['계약일'] && !/^\d{4}-\d{2}-\d{2}$/.test(r['계약일'])) fail('계약일은 2026-03-01 처럼 넣어 주세요.');
  if (r['계약체결'] === '아니오') r['계약일'] = '';
  return r;
}

/* ====================== 처음 설정 · 원본 불러오기 ====================== */
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(HEAD).filter(n => n !== '정산').forEach(n => ensure_(ss, n));   // 정산은 별도 파일에만
  const stray = ss.getSheetByName('정산'); if (stray && stray.getLastRow() <= 1 && ss.getSheets().length > 1) ss.deleteSheet(stray);
  const sh = ss.getSheetByName('설정'); const have = sh.getDataRange().getDisplayValues().map(r => r[0]);
  SETTINGS.forEach(r => { if (have.indexOf(r[0]) < 0) sh.appendRow(r); });
  const pwRow = sh.getDataRange().getDisplayValues().findIndex(r => r[0] === '관리자 비밀번호');
  if (pwRow >= 0) sh.getRange(pwRow + 1, 2).setBackground('#fff2a8');
  rrnKey_();   // 주민번호 암호화 열쇠 (스크립트 속성, 시트에는 없음)
  const P = settings_();
  if (!P['정산 정보 시트']) {
    const f = SpreadsheetApp.create((P['테스트 표시'] === '예' ? '[STG] ' : '') + '스즈키 회원관리 – 정산 정보 (관리자 전용)');
    f.getSheets()[0].setName('정산'); ensure_(f, '정산');
    setSetting_('정산 정보 시트', f.getId());
  }
  try { ScriptApp.getProjectTriggers().filter(t => ['rosterHourly', 'rosterTick'].indexOf(t.getHandlerFunction()) >= 0).forEach(t => ScriptApp.deleteTrigger(t)); ScriptApp.newTrigger('rosterHourly').timeBased().everyHours(1).create(); ScriptApp.newTrigger('rosterTick').timeBased().everyMinutes(5).create(); } catch (e) { Logger.log('행사용 명단 자동 갱신을 켜지 못했어요(매니페스트 script.scriptapp 권한 확인): ' + e.message); }
  try { rosterBuild_(); } catch (e) { Logger.log('행사용 명단: ' + e.message); }
  const d = ss.getSheetByName('시트1') || ss.getSheetByName('Sheet1'); if (d && d.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(d);
  try { SpreadsheetApp.getUi().alert('탭을 준비했어요. 「설정」 탭 관리자 비밀번호(노란 칸)를 적고 관리자 화면에서 원본 명단을 불러와 주세요.'); } catch (e) {}
}
/* ====================== 행사용 명단 (캠프 · 졸업연주가 읽기만) ======================
   별도 파일에 학원 · 교사 · 학생 · 갱신 탭을 통째로 새로 씀. 주민번호 · 계좌 · 주소 · 학생 연락처 없음. */
const ROSTER_HEAD = {
  '학원': ['학원ID', '학원명', '구분', '상태', '원장교사ID', '원장명', '시도', '시군구', '졸업연주지역', '교습과목'],
  '교사': ['교사ID', '이름', '구분글자', '성별', '휴대전화', '회원구분', '직급', '전공', '자격', '캠프교수', '회비구분', '학원1', '학원2', '학원3', '상태', '올해회비', '올해납부일', '올해부과', '계좌', '주민번호', '소득구분'],
  '학생': ['학생ID', '학원ID', '학원명', '이름', '구분글자', '성별', '출생연도', '전공', '상태', '상태일', '담당교사ID', '담당교사명', '재원시작', '자격시작', '자격끝', '자격상태', '회비확인대기', '올해납부일', '회비신고일'],
  '갱신': ['만든 때', '학원', '교사', '학생', '메모']
};
function rosterHourly() { try { rosterBuild_(); } catch (e) { Logger.log(e.message); } }
/** 5분마다: 바뀐 게 있으면 행사용 명단을 새로 씀 (캠프 접수 중 원장이 고친 내용이 5분 안에 반영) */
/** 직급은 손으로 넣지 않고 자동 (11-01, 11-24 고침 · 11-29 사용자: 교사는 원장 아니면 강사 — 소속이 없어도 강사): 스즈키 「학원」의 대표(공동대표)만 원장 · 그 밖 교사 모두 강사. 관계자(외부인)는 비움 */
function roleSyncAll_(by) {
  const A = tbl_('학원'), T = tbl_('교사'), heads = {};
  A.v.forEach((r, i) => { if (A.get(i, '상태') === '탈퇴' || A.get(i, '구분') !== '학원') return; [A.get(i, '원장교사ID')].concat(String(A.get(i, '공동원장ID') || '').split(/[,\s]+/)).filter(Boolean).forEach(t => heads[t] = 1); });
  let n = 0;
  T.v.forEach((r, i) => {
    const id = T.get(i, '교사ID'); if (!id) return;
    const want = T.get(i, '회원구분') === '외부인' ? '' : heads[id] ? '원장' : '강사';
    if (String(T.get(i, '직급') || '') !== want) { T.set(i, { '직급': want }); n++; }
  });
  try { const nm = {}; T.v.forEach((r, i) => { const id = T.get(i, '교사ID'); if (id) nm[id] = T.get(i, '이름'); });   /* 11-26 대표를 바꾸면 원장명 글자도 그 선생님 이름으로 */
    let m = 0; A.v.forEach((r, i) => { const h = A.get(i, '원장교사ID'); if (h && nm[h] && String(A.get(i, '원장명') || '') !== nm[h]) { A.set(i, { '원장명': nm[h] }); m++; } });
    if (m) { log_(by || '자동', '학원', '-', '원장명 맞춤', m + '곳'); try { PropertiesService.getScriptProperties().setProperty('rosterDirty', String(Date.now())); } catch (e) { } } } catch (e) { Logger.log('원장명: ' + e.message); }
  if (n) log_(by || '자동', '교사', '-', '직급 자동 맞춤', n + '명');
  return n;
}
/* 11-26 자동 실행이 꺼져 있으면 다시 켬 (STG 회원관리가 11-01부터 행사용 명단을 안 만들던 일) · 관리자 로그인 때 */
function rosterTrigOk_() {
  try { const H = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction());
    if (H.indexOf('rosterTick') < 0) ScriptApp.newTrigger('rosterTick').timeBased().everyMinutes(5).create();
    if (H.indexOf('rosterHourly') < 0) ScriptApp.newTrigger('rosterHourly').timeBased().everyHours(1).create(); } catch (e) { Logger.log('자동 실행: ' + e.message); }
}
function rosterTick() {
  try { inboxRun_(); } catch (e) { Logger.log('행사보고: ' + e.message); }
  try { roleSyncAll_('자동'); } catch (e) { Logger.log('직급: ' + e.message); }
  classAddrSync_();
  const P = PropertiesService.getScriptProperties(), d = P.getProperty('rosterDirty'); if (!d) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return;
  try { P.deleteProperty('rosterDirty'); rosterBuild_(); } catch (e) { P.setProperty('rosterDirty', d); Logger.log(e.message); } finally { lock.releaseLock(); }
}
function rosterNow(who) { try { roleSyncAll_(who.name); } catch (e) { } const r = rosterBuild_(); log_(who.name, '행사명단', '', '지금 만들기', JSON.stringify(r)); return r; }
function rosterBuild_() {
  const P = settings_(); let f;
  if (P['행사 명단 시트']) { try { f = SpreadsheetApp.openById(P['행사 명단 시트']); } catch (e) { f = null; } }
  if (!f) { f = SpreadsheetApp.create((P['테스트 표시'] === '예' ? '[STG] ' : '') + '스즈키 회원관리 – 행사용 명단 (읽기 전용 · 자동)'); setSetting_('행사 명단 시트', f.getId()); }
  const an = acadNames_(), today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM'), cy = CUR_Y;
  const A = tbl_('학원'), ac = col_(A), T = tbl_('교사'), tc = col_(T), S2 = tbl_('학생'), sc = col_(S2), DV = tbl_('연회비').v;
  const tdu = {}; DV.forEach(d => { if (d[0] === '교사' && String(d[2]) === cy) tdu[d[1]] = d; });
  const sdu = {}; DV.forEach(d => { if (d[0] === '학생' && String(d[2]) === cy) sdu[d[1]] = d; });
  const tn = {}; T.v.forEach(r => tn[r[tc['교사ID']]] = r[tc['이름']]);
  const cur = {}; rowsOf_('담당').list.forEach(r => { if (!r['종료']) cur[r['학생ID']] = r['교사ID']; });
  const evs = {}; rowsOf_('재원이력').list.forEach(h => { (evs[h['학생ID']] = evs[h['학생ID']] || []).push({ s: h['상태'], d: String(h['날짜'] || '') }); });
  const rows = {};
  const stuN = {}; S2.v.forEach(r => { if ((r[sc['상태']] || '재원') === '재원') stuN[r[sc['학원ID']]] = (stuN[r[sc['학원ID']]] || 0) + 1; });
  const tWork = {}; T.v.forEach(r => { if (r[tc['상태']] !== '탈퇴') ['학원1', '학원2', '학원3'].forEach(k => { const a = r[tc[k]]; if (a) tWork[a] = 1; }); });   /* 12-04 학생이 아직 없어도 선생님이 소속된 클래스는 내보냄 (캠프 「이름 클래스」 접수가 그 선생님 소속으로 묶이게) */
  rows['학원'] = A.v.filter(r => r[ac['구분']] !== '클래스' || stuN[r[ac['학원ID']]] || tWork[r[ac['학원ID']]]).map(r => ROSTER_HEAD['학원'].map(k => k === '교습과목' || k in ac ? String(r[ac[k]] || '') : ''));
  const pf = {}; try { const P = payTbl_(), c = col_(P); P.v.forEach(r => { pf[r[0]] = { a: r[c['계좌번호']] ? '있음' : '', r: r[c['주민번호암호']] ? '있음' : '', i: c['소득구분'] != null ? r[c['소득구분']] || '' : '' }; }); } catch (e) {}   /* 값은 넣지 않고 있음 · 없음만 (11-03) */
  rows['교사'] = T.v.filter(r => r[tc['상태']] !== '탈퇴').map(r => { const id = r[tc['교사ID']], d = tdu[id] || [], free = r[tc['회비구분']] === '면제', pp = pf[id] || {};
    const o = { '계좌': pp.a || '', '주민번호': pp.r || '', '소득구분': pp.i || '', '교사ID': id, '이름': r[tc['이름']], '구분글자': r[tc['구분글자']], '성별': r[tc['성별']], '휴대전화': r[tc['휴대전화']], '회원구분': r[tc['회원구분']], '직급': r[tc['직급']], '전공': r[tc['전공']], '자격': r[tc['본인자격']] || r[tc['명단자격']], '캠프교수': r[tc['캠프교수']], '회비구분': r[tc['회비구분']], '학원1': r[tc['학원1']], '학원2': r[tc['학원2']], '학원3': r[tc['학원3']], '상태': r[tc['상태']],
      '올해회비': free ? '면제' : (+d[4] > 0 && (+d[4] >= +d[3] || !+d[3]) ? '납부' : +d[4] > 0 ? '일부' : '미납'), '올해납부일': d[5] || '', '올해부과': d[3] || '' };
    return ROSTER_HEAD['교사'].map(k => String(o[k] == null ? '' : o[k])); });
  rows['학생'] = S2.v.filter(r => r[sc['학원ID']]).map(r => { const id = r[sc['학생ID']], d = sdu[id] || [], tid = cur[id] || r[sc['담당교사ID']] || '';
    const m = memOf_(id, DV, { start0: String(r[sc['시작월']] || ''), events: evs[id] || [] }).last;
    const st = !m ? '없음' : m.start > today ? '시작 전' : m.end < today ? '만료' : '유효';
    const o = { '학생ID': id, '학원ID': r[sc['학원ID']], '학원명': an[r[sc['학원ID']]] || '', '이름': r[sc['이름']], '구분글자': r[sc['구분글자']], '성별': r[sc['성별']], '출생연도': r[sc['출생연도']], '전공': r[sc['전공']], '상태': r[sc['상태']] || '재원', '상태일': r[sc['상태일']], '담당교사ID': tid, '담당교사명': tn[tid] || '', '재원시작': r[sc['시작월']],
      '자격시작': m ? m.start : '', '자격끝': m ? m.end : '', '자격상태': st, '회비확인대기': d[11] === '신고' ? '예' : '', '올해납부일': d[11] === '신고' || d[11] === '반려' ? '' : (d[5] || ''), '회비신고일': d[11] === '신고' ? String(d[12] || '').slice(0, 10) : '' };
    return ROSTER_HEAD['학생'].map(k => String(o[k] == null ? '' : o[k])); });
  const stamp = now_();
  rows['갱신'] = [[stamp, String(rows['학원'].length), String(rows['교사'].length), String(rows['학생'].length), '회원관리가 자동으로 씀 · 고치지 마세요 (고쳐도 다음 갱신 때 지워짐)']];
  Object.keys(ROSTER_HEAD).forEach(n => {
    let sh = f.getSheetByName(n); if (!sh) sh = f.insertSheet(n);
    const h = ROSTER_HEAD[n], data = [h].concat(rows[n]);
    sh.clearContents(); sh.getRange(1, 1, data.length, h.length).setNumberFormat('@').setValues(data); sh.getRange(1, 1, 1, h.length).setFontWeight('bold').setBackground('#e9eef0'); sh.setFrozenRows(1);
  });
  const s1 = f.getSheetByName('시트1') || f.getSheetByName('Sheet1'); if (s1 && f.getSheets().length > 1) f.deleteSheet(s1);
  return { at: stamp, acad: rows['학원'].length, tch: rows['교사'].length, stu: rows['학생'].length, id: f.getId(), url: f.getUrl() };
}
/* ====================== 행사 참여 (10-31): 내가 신청할 수 있는 행사 + 내 참가 기록 ======================
   who: member = 교사회원 · 연수교사, ext = 외부인(관계자). 설정 「행사 목록」에 같은 모양의 JSON 을 넣으면 그것을 씀. path: 공유 주소 뒤쪽(null = 준비 중) */
const EVENTS_ = [
  { id: '27W', name: '2027 스즈키 겨울 음악제 (캠프)', when: '2027. 1. 11.(월) ~ 15.(금)', apply: '접수 2026. 12. 1. ~ 12. 28.', who: ['member', 'ext'], path: 'camp/', note: '회원 선생님은 학원 학생과 함께, 관계자는 본인 · 가족 접수' },
  { id: '26FT', name: '26가을 스즈키 교사연수', when: '2026. 11. 20.(금) 서울 · 21.(토) 대전', apply: '신청 중', who: ['member'], path: '', note: '교사회원 · 연수교사' },
  { id: '27GR', name: '2027 대구 졸업연주', when: '2027년 1월', apply: '준비 중', who: ['member'], path: null, note: '회원 학생 졸업연주' }
];
function tEvents(sess) {
  const u = tsess_(sess), T = tbl_('교사'), i = T.find('교사ID', u.tid), ext = i >= 0 && T.get(i, '회원구분') === '외부인';
  const P = settings_(), test = P['테스트 표시'] === '예', base = 'https://app.suzukimusickorea.org/';
  let ev = EVENTS_; try { const x = JSON.parse(P['행사 목록'] || 'null'); if (Array.isArray(x) && x.length) ev = x; } catch (e) { }
  const list = ev.map(e => ({ id: e.id, name: e.name, when: e.when || '', apply: e.apply || '', note: e.note || '', can: (e.who || []).indexOf(ext ? 'ext' : 'member') >= 0,
    url: e.path === null || e.path === undefined ? '' : base + e.path + '?' + [test ? 'test' : '', 'as=' + (ext ? 'staff' : 'member')].filter(Boolean).join('&'), as: ext ? '관계자' : '회원' }));
  const hist = rowsOf_('참가이력').list.filter(r => String(r['ID']) === u.tid).map(r => ({ ev: r['행사'], year: r['년도'], period: r['기간'], role: r['역할'], state: r['상태'] })).reverse();
  return { list, hist, ext };
}
/* ====================== 행사보고 → 참가이력 · 연회비 (10-31) ======================
   캠프 같은 행사 앱은 회원관리 표를 직접 고치지 않고 「행사보고」 탭에 줄만 보냄. 여기서 5분마다(rosterTick) 읽어 옮기고 「처리」를 적음.
   - 참가: 참가이력(대상 · ID · 행사 한 줄)을 만들거나 고침. 상태 = 참가 · 취소 요청 · 취소 · 빠짐
   - 회비: 행사에서 받은 연회비(그 행사 운영진이 입금 확인) → 올해 연회비 줄을 「확인」 · 방식 「캠프」로. 이미 다른 길로 확인된 회비가 있거나
     원장 입금 신고가 확인 대기면 고치지 않고 「확인 필요」로 남김(겹친 입금을 관리자가 봄). 취소가 오면 그 행사가 넣은 줄만 되돌림. */
function inboxRun_() {
  const I = tbl_('행사보고'), c = col_(I), todo = [];
  I.v.forEach((r, i) => { if (!r[c['처리']] && r[c['보고ID']]) todo.push(i); });
  if (!todo.length) return 0;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return 0;
  try {
    const X = { T: tbl_('교사'), S: tbl_('학생'), H: tbl_('참가이력'), D: tbl_('연회비') }, t0 = Date.now(), at = now_();   /* 표는 한 번만 읽고 돌려 씀 */
    todo.slice(0, 500).forEach(i => { if (Date.now() - t0 > 240000) return; let res; try { res = inboxOne_(I.v[i], c, X); } catch (e) { res = ['확인 필요', (e && e.message) || String(e)]; }
      I.v[i][c['처리']] = res[0]; I.v[i][c['처리일']] = at; I.v[i][c['처리메모']] = String(res[1] || '').slice(0, 300); });
    const c0 = c['처리'];   /* 처리 · 처리일 · 처리메모 세 칸을 한 번에 씀 */
    I.sh.getRange(2, c0 + 1, I.v.length, 3).setNumberFormat('@').setValues(I.v.map(r => [r[c0], r[c0 + 1], r[c0 + 2]]));
  } finally { lock.releaseLock(); }
  return todo.length;
}
/** 12-01 사용자: 행사(캠프)에서 「명단에 없는 학생」으로 넣은 학생 → 학생 명단에 「확인 필요」로 추가. 같은 학원에 같은 이름이 있으면 넣지 않음 */
function inboxNewStu_(v, from, X) {
  const nm = String(v.이름 || '').trim().replace(/\s+/g, ' '); if (!nm) return ['확인 필요', '이름이 없어요'];
  const A = tbl_('학원'), ac = col_(A), ar = A.v.find(x => normA_(x[ac['학원명']]) === normA_(v.학원));
  if (!ar) return ['확인 필요', '학원을 찾지 못했어요: ' + (v.학원 || '') + ' · ' + nm + ' (' + (v.접수번호 || '') + ')'];
  const aid = ar[ac['학원ID']], S2 = X.S, sc = col_(S2);
  /* 12-04 같은 이름 · 다른 학생(캠프 관리자가 「괜찮아요」 = 다른학생, 또는 출생연도가 다름)이면 새로 넣음. 같은 접수에서 이미 넣은 줄은 다시 안 넣음 */
  const by0 = (String(v.출생연도 || '').match(/(19|20)\d{2}/) || [''])[0], tag0 = (v.접수번호 || '') + ' 접수에서 추가';
  const dup = S2.v.find(x => x[sc['학원ID']] === aid && normN_(x[sc['이름']]) === normN_(nm) && (String(x[sc['확인메모']] || '').indexOf(tag0) >= 0 && !!v.접수번호
    || (!v.다른학생 && !(by0 && x[sc['출생연도']] && String(x[sc['출생연도']]) !== by0))));
  if (dup) return ['완료', '이미 명단에 있어요: ' + dup[sc['학생ID']] + ' ' + nm];
  const T = X.T, tc = col_(T), tr = v.담당교사 ? T.v.find(x => normN_(x[tc['이름']]) === normN_(v.담당교사) && [x[tc['학원1']], x[tc['학원2']], x[tc['학원3']]].indexOf(aid) >= 0) : null;
  const by = (String(v.출생연도 || '').match(/(19|20)\d{2}/) || [''])[0], st = (String(v.시작 || '').match(/((?:19|20)\d{2})[.\-/](\d{1,2})/) || []);
  const id = nextId_(S2, '학생ID', 'S'), tag = from + ' ' + (v.접수번호 || '');
  S2.append({ '학생ID': id, '학원ID': aid, '이름': nm, '원래이름': nm, '성별': /^(남|여)$/.test(v.성별) ? v.성별 : '', '출생연도': by, '전공': INSTS_.indexOf(v.전공) >= 0 ? v.전공 : '', '시작월': st[1] ? st[1] + '-' + String(st[2]).padStart(2, '0') : '', '상태': '재원', '담당교사ID': tr ? tr[tc['교사ID']] : '',
    '확인': '확인 필요', '확인메모': (tag + ' 접수에서 추가' + (v.담당교사 && !tr ? ' · 담당 ' + v.담당교사 : '') + (v.권수 ? ' · ' + v.권수 : '')).slice(0, 200), '원본': '캠프', '수정일': now_(), '수정자': from });
  tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': id, '상태': '재원', '날짜': st[1] ? st[1] + '-' + String(st[2]).padStart(2, '0') : '', '메모': tag + ' 접수에서 추가', '수정일': now_(), '수정자': from });
  log_(from, '학생', id, '행사에서 새 학생', v.학원 + ' ' + nm);
  return ['완료', '새 학생 ' + id + ' ' + nm];
}
/* 12-04 사용자: 행사(캠프)에서 소속 없는 선생님이 「이름 클래스」로 접수 → 학원 탭에 그 클래스를 바로 등록(구분 클래스 · 운영 · 원장 = 그 선생님 · 확인 필요)
   + 그 선생님 근무 줄. 이미 같은 이름 학원이 있으면 근무만 맞춤. 나중에 관리자가 고치면 됨 */
function inboxNewClass_(v, from, X) {
  const tid = String(v.교사ID || ''), cname = String(v.학원명 || '').trim().replace(/\s+/g, ' ');
  if (!tid || !cname) return ['확인 필요', '교사 번호나 클래스 이름이 없어요'];
  const ti = X.T.find('교사ID', tid); if (ti < 0) return ['확인 필요', '회원관리 명단에 없는 교사예요: ' + tid];
  const tname = X.T.get(ti, '이름'), stamp = now_(), tag = from + ' ' + (v.접수번호 || '');
  const A = tbl_('학원'), ac = col_(A); let ar = A.v.find(x => normA_(x[ac['학원명']]) === normA_(cname)), id, made = false;
  if (ar) id = ar[ac['학원ID']];
  else { id = nextId_(A, '학원ID', 'A'); made = true;
    A.append({ '학원ID': id, '학원명': cname, '구분': '클래스', '상태': '운영', '원장교사ID': tid, '원장명': tname, '확인': '확인 필요', '확인메모': (tag + ' 접수에서 자동 등록').slice(0, 200), '원본': '캠프', '수정일': stamp, '수정자': from }); }
  const has = worksOf_(tid).some(w => w['학원ID'] === id && !w['종료']);
  if (!has) { const W = tbl_('근무'); W.append({ '근무ID': nextWid_(W), '교사ID': tid, '학원ID': id, '학원명': '', '시작': '', '종료': '', '주근무': worksOf_(tid).some(w => !w['종료'] && w['학원ID']) ? '' : '예', '출처': '캠프', '메모': tag + ' 접수에서 자동', '수정일': stamp, '수정자': from });
    syncAcads_(tid); const T2 = tbl_('교사'), j = T2.find('교사ID', tid); if (j >= 0) X.T.v[ti] = T2.v[j].slice(); }   /* 같은 배치에서 X.T 가 예전 학원칸으로 덮어쓰지 않게 */
  if (!made && has) return ['완료', '이미 있어요: ' + id + ' ' + cname];
  log_(from, '학원', id, made ? '행사에서 새 클래스' : '행사에서 클래스 근무 추가', cname + ' · ' + tname);
  return ['완료', (made ? '새 클래스 ' : '근무 추가 ') + id + ' ' + cname];
}
function inboxOne_(r, c, X) {
  const kind = r[c['종류']], t = r[c['대상']], id = String(r[c['ID']] || ''), from = String(r[c['보낸곳']] || '행사');
  let v; try { v = JSON.parse(r[c['값']] || '{}'); } catch (e) { return ['확인 필요', '값을 읽지 못했어요']; }
  if (kind === '새 학생') return inboxNewStu_(v, from, X);
  if (kind === '새 클래스') return inboxNewClass_(v, from, X);
  const T = t === '학생' ? X.S : X.T; if (T.find(t === '학생' ? '학생ID' : '교사ID', id) < 0) return ['확인 필요', '회원관리 명단에 없는 번호예요: ' + id];
  if (kind === '참가') {
    const H = X.H, hc = col_(H), j = H.v.findIndex(x => x[hc['대상']] === t && String(x[hc['ID']]) === id && x[hc['행사']] === v.행사);
    const o = { '대상': t, 'ID': id, '행사': v.행사 || '', '년도': v.년도 || '', '기간': v.기간 || '', '역할': v.역할 || '', '상태': v.상태 || '', '메모': v.메모 || '', '수정일': now_(), '수정자': from };
    if (j >= 0) H.set(j, o); else H.append(Object.assign({ '이력ID': rid_('H') }, o));
    return ['완료', '참가이력 ' + (v.상태 || '')];
  }
  if (kind !== '회비') return ['확인 필요', '알 수 없는 종류: ' + kind];
  const D = X.D, dc = col_(D), j = D.v.findIndex(x => x[dc['대상']] === t && String(x[dc['ID']]) === id && String(x[dc['년도']]) === CUR_Y);
  const old = j >= 0 ? D.v[j] : null, tag = from + ' ' + (v.참가자ID || v.접수번호 || ''), mine = !!old && String(old[dc['메모']] || '').indexOf(tag) >= 0;
  if (v.취소) {
    if (!mine || old[dc['방식']] !== '캠프') return ['확인 필요', from + '에서 회비 입금 확인을 지웠어요. ' + CUR_Y + ' 연회비 줄을 확인해 주세요.'];
    D.set(j, { '납부': '', '납부일': '', '방식': '', '확인': '', '확인일': '', '확인자': '', '메모': (tag + ' 입금 확인 취소 · ' + String(old[dc['메모']] || '')).slice(0, 200), '수정일': now_(), '수정자': from });
    log_(from, '연회비', id, '행사 회비 취소', CUR_Y);
    return ['완료', '연회비 되돌림'];
  }
  if (old && !mine && old[dc['확인']] === '신고') return ['확인 필요', '원장 입금 신고(' + old[dc['납부']] + '원 ' + old[dc['납부일']] + ')가 확인 대기인데 ' + from + '에서도 ' + v.금액 + '원을 받았어요. 겹친 입금인지 확인해 주세요.'];
  if (old && !mine && +old[dc['납부']] > 0 && old[dc['확인']] !== '반려') return ['확인 필요', '이미 납부된 ' + CUR_Y + ' 회비(' + old[dc['납부']] + '원 ' + old[dc['납부일']] + ')가 있는데 ' + from + '에서도 ' + v.금액 + '원을 받았어요. 겹친 금액을 확인해 주세요.'];
  const o = { '납부': +v.금액 || 0, '납부일': v.입금일 || Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'), '방식': '캠프', '확인': '확인', '확인일': now_(), '확인자': from + ' 운영진',
    '메모': [tag + ' 입금 확인', old && !mine ? String(old[dc['메모']] || '') : ''].filter(Boolean).join(' · ').slice(0, 200), '수정일': now_(), '수정자': from };
  if (j >= 0) D.set(j, o); else D.append(Object.assign({ '대상': t, 'ID': id, '년도': CUR_Y, '부과': '' }, o));
  log_(from, '연회비', id, '행사 회비 확인', CUR_Y + ' ' + o.납부 + '원 ' + o.납부일);
  return ['완료', '연회비 ' + o.납부 + '원 확인'];
}
function inboxDone(who, rid) {
  const I = tbl_('행사보고'), i = I.find('보고ID', rid); if (i < 0) fail('그 줄을 찾지 못했어요.');
  I.set(i, { '처리': '확인함', '처리일': now_(), '처리메모': (String(I.get(i, '처리메모') || '') + ' · ' + who.name + ' 확인').slice(0, 300) });
  log_(who.name, '행사보고', rid, '확인함', ''); return inputStatus(who);
}
function inboxView_() {
  const I = tbl_('행사보고'), c = col_(I), need = [], cnt = { 완료: 0, wait: 0 };
  I.v.forEach(r => { const st = r[c['처리']]; if (st === '확인 필요') need.push({ rid: r[c['보고ID']], at: r[c['보낸때']], from: r[c['보낸곳']], kind: r[c['종류']], t: r[c['대상']], id: r[c['ID']], name: r[c['이름']], memo: r[c['처리메모']] }); else if (!st) cnt.wait++; else cnt.완료++; });
  return { need: need.reverse().slice(0, 100), done: cnt.완료, wait: cnt.wait, last: I.v.length ? I.v[I.v.length - 1][c['보낸때']] : '' };
}
/* ====================== 원장 입력 현황 (관리자) ====================== */
function inputStatus(who) {
  const A = tbl_('학원'), ac = col_(A), S2 = tbl_('학생'), sc = col_(S2), acc = {}; acctAll_().forEach(a => { if (a.tid && a.state === '사용') acc[a.tid] = 1; });
  const docs = {}; tbl_('학원서류').v.forEach(r => { (docs[r[1]] = docs[r[1]] || {})[/임대|등기/.test(r[2]) ? '임대' : r[2]] = 1; });
  const tch = {}; workObjs_().list.forEach(w => { if (!w['종료'] && w['학원ID']) tch[w['학원ID']] = (tch[w['학원ID']] || 0) + 1; });
  const cur = {}; rowsOf_('담당').list.forEach(r => { if (!r['종료']) cur[r['학생ID']] = r['교사ID']; });
  const pend = {}; tbl_('연회비').v.forEach(d => { if (d[0] === '학생' && d[11] === '신고') pend[d[1]] = 1; });
  const by = {}; S2.v.forEach(r => { const a = r[sc['학원ID']]; if (!a || (r[sc['상태']] || '재원') !== '재원') return; const o = by[a] = by[a] || { n: 0, sex: 0, tutor: 0, start: 0, pend: 0, edit: '' };
    o.n++; if (!r[sc['성별']]) o.sex++; if (!(cur[r[sc['학생ID']]] || r[sc['담당교사ID']])) o.tutor++; if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r[sc['시작월']] || ''))) o.start++; if (pend[r[sc['학생ID']]]) o.pend++;
    if (String(r[sc['수정자']] || '').indexOf('(원장)') >= 0 && String(r[sc['수정일']] || '') > o.edit) o.edit = String(r[sc['수정일']]); });
  const list = A.v.filter(r => (!r[ac['상태']] || r[ac['상태']] === '운영') && r[ac['구분']] !== '협회').map(r => { const id = r[ac['학원ID']], o = by[id] || { n: 0, sex: 0, tutor: 0, start: 0, pend: 0, edit: '' }, dd = docs[id] || {}, head = r[ac['원장교사ID']] || '';
    return { id, name: r[ac['학원명']], kind: r[ac['구분']], head, headName: r[ac['원장명']], headAcc: !!acc[head], acadEdit: String(r[ac['수정자']] || '').indexOf('(원장)') >= 0 ? String(r[ac['수정일']] || '') : '', docs: ['사업자등록증', '교육청인가증', '임대'].filter(k => dd[k]).length, contract: !!r[ac['계약체결일']], tch: tch[id] || 0, stu: o.n, noSex: o.sex, noTutor: o.tutor, noStart: o.start, pend: o.pend, stuEdit: o.edit }; });
  let inbox = null; try { inbox = inboxView_(); } catch (e) { }
  return { list, at: now_(), inbox };
}
function ensure_(ss, name) {
  let sh = ss.getSheetByName(name); if (!sh) sh = ss.insertSheet(name);
  const h = HEAD[name];
  sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), h.length).setNumberFormat('@');
  sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#e9eef0');
  sh.setFrozenRows(1);
  return sh;
}

/** 연회비 명단 → 학원 · 교사 · 학생 · 연회비. 표가 비어 있을 때만 (STG 는 「지우고 다시」 가능). 주민번호·계좌·집 주소 칸은 읽지 않음. */
function importRoster(who, replace) {
  const ss = SpreadsheetApp.getActive(), s = settings_();
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const has = ['학원', '교사', '학생'].some(n => tbl_(n).v.length);
    if (has && !(replace && s['테스트 표시'] === '예')) fail('이미 명단이 들어 있어요. (지우고 다시 불러오기는 STG 에서만)');
    const src = SpreadsheetApp.openById(String(s['원본 시트'] || SRC_ID));
    const A = readSrc_(src, '학원정보DB', '학원명', ['운영', '구분', '지역1', '지역2', '학원명', '원장명', '교실대표번호', '이메일', '이메일주소', '주소', '학원주소', '계약서작성일', '개원일', '개설일', '교습과목', '우편번호', '상세주소']);
    const Tt = readSrc_(src, '교사정보DB', '교사명', ['소속스즈키', '내부외부', '회비기준', '지역1', '지역2', '학원1', '학원2', '학원3', '직급', '전공', '캠프기준', '교사명', '보유자격증1', '자격취득년도', '전화번호', '이메일', '납부방식', '납부연도', '교사부과회비', 'CMS이체', '직접이체', '환불금액', '교사미납회비', '납부일']);
    const St = readSrc_(src, '학생정보DB', '학생명', ['운영', '구분', '지역1', '지역2', '학원명', '원장명', '학생명', '출생년도', '전공', '시작월', '학생부과회비', '학생납부회비', '학생미납회비', '납부연도', '납부일']);
    const stamp = now_(), by = who.name + ' (원본 불러오기)';
    /* 학원 */
    const acads = [], byName = {}, skipped = {};
    /* 이름에 「스즈키」가 들어간 곳만 학원 (10-28 결정). 협회 이름은 학원이 아님 */
    const isAcad = n => /스즈키/.test(n) && !/스즈키\s*음악\s*협회/.test(n);
    const addAcad = (o) => { const id = 'A' + String(acads.length + 1).padStart(4, '0'); o['학원ID'] = id; acads.push(o); byName[normA_(o['학원명'])] = id; return id; };
    A.rows.forEach(r => {
      const name = String(r['학원명'] || '').trim(); if (!name) return;
      if (!isAcad(name)) { skipped[name] = (skipped[name] || 0) + 1; return; }
      const kind = String(r['구분'] || '').trim(), phone = digits_(r['교실대표번호']);
      r['이메일'] = r['이메일'] || r['이메일주소']; r['주소'] = r['주소'] || r['학원주소']; r['개원일'] = r['개원일'] || r['개설일'];
      const notes = [];
      if (kind && ['학원', '클래스'].indexOf(kind) < 0) notes.push('구분 칸이 「' + kind + '」 — 열 밀림 의심');
      if (/[시군구]\s|로\s?\d|길\s?\d|동\s?\d/.test(name) && name.length > 12) notes.push('학원명 칸이 주소처럼 보여요');
      if (r['지역2'] && /@/.test(r['지역2'])) notes.push('지역2 칸에 이메일 — 열 밀림 의심');
      if (byName[normA_(name)]) notes.push('같은 이름 학원이 또 있어요');
      const addr = String(r['주소'] || '').trim();
      addAcad({ '학원명': name, '구분': ['학원', '클래스'].indexOf(kind) >= 0 ? kind : (/클래스$/.test(name) ? '클래스' : '학원'), '상태': /휴|폐|^no$|^n$|아니/i.test(String(r['운영']).trim()) ? '휴원' : '운영',
        '원장교사ID': '', '원장명': String(r['원장명'] || '').trim(), '교실대표번호': phone, '이메일': String(r['이메일'] || '').trim(), '교습과목': String(r['교습과목'] || '').trim(),
        '시도': String(r['지역1'] || '').trim() || addr.split(' ')[0] || '', '시군구': String(r['지역2'] || '').trim() || addr.split(' ')[1] || '', '우편번호': String(r['우편번호'] || '').trim(), '주소': addr, '상세주소': String(r['상세주소'] || '').trim(),
        '개원일': ymd_(r['개원일']), '계약체결일': ymd_(r['계약서작성일']), '확인': notes.length ? '확인 필요' : '확인 전', '확인메모': notes.join(' · '), '메모': '', '원본': '학원정보DB ' + r._row + '행', '수정일': stamp, '수정자': by });
    });
    const acadId = (name, from) => { name = String(name || '').trim(); if (!name) return ''; if (!isAcad(name)) { skipped[name] = (skipped[name] || 0) + 1; return ''; } const k = normA_(name); if (byName[k]) return byName[k];
      return addAcad({ '학원명': name, '구분': /클래스$/.test(name) ? '클래스' : '학원', '상태': '운영', '원장교사ID': '', '원장명': '', '교실대표번호': '', '이메일': '', '교습과목': '', '시도': '', '시군구': '', '우편번호': '', '주소': '', '상세주소': '', '개원일': '', '계약체결일': '',
        '확인': '확인 필요', '확인메모': '학원정보DB 에 없고 ' + from + ' 에만 있는 학원', '메모': '', '원본': from, '수정일': stamp, '수정자': by }); };
    /* 교사 */
    const teachers = [], dues = [];
    Tt.rows.forEach(r => {
      const raw = String(r['교사명'] || '').trim(); if (!raw) return;
      const id = 'T' + String(teachers.length + 1).padStart(4, '0');
      const nm = splitName_(raw);
      const rawAc = [...new Set([r['학원1'], r['학원2'], r['학원3']].map(x => String(x || '').trim()).filter(Boolean))];
      const ac = rawAc.map(x => acadId(x, '교사정보DB')).filter(Boolean);
      const notes = [];
      const outAc = rawAc.filter(x => !isAcad(x)); if (outAc.length) notes.push('스즈키 학원이 아닌 소속 「' + outAc.join(', ') + '」은 뺐어요');
      if (nm.tag) notes.push('이름 끝 구분 글자 「' + nm.tag + '」를 따로 뺐어요');
      if (!digits_(r['전화번호'])) notes.push('휴대전화 없음');
      const onlyName = !r['회비기준'] && !r['전공'] && !r['학원1'] && !r['보유자격증1'];
      if (onlyName) notes.push('이름 말고 다른 칸이 비어 있어요');
      const fee = num_(r['교사부과회비']), unpaid = num_(r['교사미납회비']);
      /* 회비 납부 방법 (10-28): 납부방식 글자보다 실제 금액 칸(CMS이체 · 직접이체)을 봄 */
      const cms = num_(r['CMS이체']), dir = num_(r['직접이체']), ref = num_(r['환불금액']), pm = String(r['납부방식'] || '').trim();
      const payWay = pm === '교수제외' ? '면제' : pm === '단체납부' ? '단체납부' : pm === 'CMS' ? '자동이체' : dir ? '직접입금' : cms ? '자동이체' : '';
      const paidAmt = (cms || dir || ref) ? Math.max(0, cms + dir - ref) : Math.max(0, fee - unpaid);
      const way = cms && dir ? '자동이체+직접입금' : cms ? '자동이체' : dir ? (pm === '단체납부' ? '단체납부' : '직접입금') : '';
      const dRaw = String(r['납부일'] || '').trim(), dYmd = /\d{4}\D+\d{1,2}/.test(dRaw) ? ymd_(dRaw) : '';
      const dMemo = ['원본에서'].concat(pm && pm !== 'CMS' ? ['납부방식 ' + pm] : []).concat(ref ? ['환불 ' + ref.toLocaleString() + '원'] : []).concat(dRaw && !dYmd ? ['납부일 칸: ' + dRaw] : []).join(' · ');
      teachers.push({ '교사ID': id, '이름': nm.name, '구분글자': nm.tag, '원래이름': raw, '휴대전화': digits_(r['전화번호']), '이메일': String(r['이메일'] || '').trim(),
        '학원1': ac[0] || '', '학원2': ac[1] || '', '학원3': ac[2] || '', '직급': String(r['직급'] || '').trim(), '전공': inst_(r['전공']),
        '회원구분': '확인 전', '명단자격': String(r['보유자격증1'] || '').trim(), '명단취득': String(r['자격취득년도'] || '').trim(),
        '회비구분': String(r['회비기준']).trim() === '교수' ? '면제' : '납부', '캠프교수': String(r['캠프기준']).trim() === '교수' ? '예' : '아니오', '내부외부': String(r['내부외부'] || '').trim(), '회비납부방법': payWay,
        '상태': '활동', '확인': onlyName || outAc.length ? '확인 필요' : '확인 전', '확인메모': notes.join(' · '), '메모': '', '원본': '교사정보DB ' + r._row + '행', '수정일': stamp, '수정자': by });
      if (fee || unpaid || cms || dir || dRaw) dues.push({ '대상': '교사', 'ID': id, '년도': String(r['납부연도'] || CUR_Y).replace(/\D/g, '').slice(0, 4) || CUR_Y, '부과': fee, '납부': paidAmt, '납부일': dYmd, '방식': way, '메모': dMemo, '수정일': stamp, '수정자': by });
    });
    /* 원장 연결: 학원 원장명 = 그 학원 소속 교사 이름 */
    acads.forEach(a => { if (!a['원장명']) return; const n = normN_(a['원장명']);
      const t = teachers.find(t => normN_(t['이름']) === n && [t['학원1'], t['학원2'], t['학원3']].indexOf(a['학원ID']) >= 0) || teachers.filter(t => normN_(t['이름']) === n).length === 1 && teachers.find(t => normN_(t['이름']) === n);
      if (t) a['원장교사ID'] = t['교사ID']; else { a['확인'] = '확인 필요'; a['확인메모'] = [a['확인메모'], '원장 「' + a['원장명'] + '」을 교사 명단에서 못 찾음'].filter(Boolean).join(' · '); } });
    /* 학생 */
    const students = [];
    St.rows.forEach(r => {
      const raw = String(r['학생명'] || '').trim(); if (!raw) return;
      const id = 'S' + String(students.length + 1).padStart(4, '0');
      const nm = splitName_(raw), by_ = birth_(r['출생년도']);
      const rawA = String(r['학원명'] || '').trim(), sid = acadId(rawA, '학생정보DB');
      const notes = []; if (!sid) notes.push(rawA ? '스즈키 학원이 아닌 「' + rawA + '」 — 학원을 정해 주세요' : '학원 없음'); if (nm.tag) notes.push('이름의 「' + nm.tag + '」를 따로 뺐어요'); if (!by_.y) notes.push('출생연도 없음'); if (by_.guess) notes.push('출생연도를 나이(' + r['출생년도'] + ')로 계산');
      const ins = inst_(r['전공']); if (r['전공'] && !ins) notes.push('전공 「' + r['전공'] + '」');
      students.push({ '학생ID': id, '학원ID': sid, '이름': nm.name, '구분글자': nm.tag, '원래이름': raw, '출생연도': by_.y, '출생연도추정': by_.guess ? '예' : '',
        '전공': ins || String(r['전공'] || '').trim(), '시작월': String(r['시작월'] || '').trim(), '상태': '재원', '담당교사ID': '', '확인': sid ? '확인 전' : '확인 필요', '확인메모': notes.join(' · '), '메모': '', '원본': '학생정보DB ' + r._row + '행', '수정일': stamp, '수정자': by });
      const due = num_(r['학생부과회비']), paid = num_(r['학생납부회비']);
      if (due || paid || r['납부일']) dues.push({ '대상': '학생', 'ID': id, '년도': String(r['납부연도'] || CUR_Y).replace(/\D/g, '').slice(0, 4) || CUR_Y, '부과': due, '납부': paid, '납부일': ymd_(r['납부일']), '방식': '', '메모': '원본에서', '수정일': stamp, '수정자': by });
    });
    /* 쓰기 */
    const put = (name, objs) => { const sh = ensure_(ss, name); if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
      if (objs.length) sh.getRange(2, 1, objs.length, HEAD[name].length).setValues(objs.map(o => HEAD[name].map(k => o[k] == null ? '' : String(o[k])))); };
    const works = []; teachers.forEach(t => [t['학원1'], t['학원2'], t['학원3']].filter(Boolean).forEach((a, k) => works.push({ '근무ID': 'W' + String(works.length + 1).padStart(5, '0'), '교사ID': t['교사ID'], '학원ID': a, '시작': '', '종료': '', '주근무': k === 0 ? '예' : '', '출처': '원본', '수정일': stamp, '수정자': by })));
    put('학원', acads); put('교사', teachers); put('학생', students); put('연회비', dues); put('근무', works);
    const sk = Object.keys(skipped);
    const msg = '학원 ' + acads.length + '곳 · 교사 ' + teachers.length + '명 · 학생 ' + students.length + '명 · 연회비 ' + dues.length + '줄' + (sk.length ? ' · 스즈키가 아니라 학원에서 뺀 이름 ' + sk.length + '개: ' + sk.slice(0, 15).join(', ') + (sk.length > 15 ? ' …' : '') : '');
    log_(who.name, '전체', '', '원본 불러오기', msg);
    return { msg };
  } finally { lock.releaseLock(); }
}
/** 원본 시트에서 머리글 이름으로 필요한 칸만 읽음 (주민번호·계좌·주소 칸은 이름을 적지 않았으므로 읽지 않음) */
/** 지난 해 교사 회비 불러오기 (10-28). 그 해 교사정보DB 의 이름·전화·납부 칸만 읽어 교사 번호에 맞춰 연회비 탭에 넣음.
 *  맞추는 순서: 휴대전화(한 명) → 휴대전화가 같은 사람 중 이름 → 이름(한 명). 다시 돌리면 그 해 교사 줄을 새로 씀. */
function importPastDues(who, src, year) {
  const id = (String(src || '').match(/\/d\/([\w-]{20,})/) || [])[1] || String(src || '').trim();
  if (!/^[\w-]{20,}$/.test(id)) fail('구글 시트 주소를 넣어 주세요.');
  year = String(year || ''); if (!/^20\d{2}$/.test(year)) fail('년도를 골라 주세요.');
  if (year >= Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy')) fail('올해 회비는 「원본에서 불러오기」로 들어와요. 지난 해만 골라 주세요.');
  let ss; try { ss = SpreadsheetApp.openById(id); } catch (e) { fail('그 시트를 열지 못했어요. 이 앱을 만든 계정에 보기 권한이 있어야 해요.'); }
  const { rows } = readSrc_(ss, '교사정보DB', '교사명', ['교사명', '전화번호', '납부방식', '납부연도', '교사부과회비', '교사납부회비', '납부일']);
  const T = tbl_('교사'), c = col_(T), byP = {}, byN = {};
  T.v.forEach(r => { const tid = r[c['교사ID']], p = digits_(r[c['휴대전화']]); if (p) (byP[p] = byP[p] || []).push(tid);
    [r[c['이름']], String(r[c['원래이름']] || '').replace(/[A-Za-z()\s]+$/, '')].map(x => String(x || '').replace(/\s+/g, '')).filter(Boolean).forEach(n => { byN[n] = byN[n] || []; if (byN[n].indexOf(tid) < 0) byN[n].push(tid); }); });
  const nm = r => String(r['교사명'] || '').replace(/\s+/g, '').replace(/(?<=[가-힣])[A-Za-z()]+$/, '');
  const won = v => +String(v || '').replace(/[^\d-]/g, '') || 0;
  const ymd = v => { const m = String(v || '').match(/(20\d{2})\D+(\d{1,2})\D+(\d{1,2})/); return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : ''; };
  const got = {}, un = [], how = { '전화': 0, '전화+이름': 0, '이름': 0 }, nameOnly = [];
  rows.forEach(r => {
    const n = nm(r); if (!n || /^\d+$/.test(n)) return;
    if (String(r['납부연도'] || year).replace(/\D/g, '').slice(0, 4) !== year) return;
    const due = won(r['교사부과회비']), paid = won(r['교사납부회비']); if (!due && !paid) return;
    const p = digits_(r['전화번호']); let tid = '', h = '';
    if (p && byP[p] && byP[p].length === 1) { tid = byP[p][0]; h = '전화'; }
    else if (p && byP[p]) { const x = byP[p].filter(t => (byN[n] || []).indexOf(t) >= 0); if (x.length === 1) { tid = x[0]; h = '전화+이름'; } }
    if (!tid && (byN[n] || []).length === 1) { tid = byN[n][0]; h = '이름'; }
    if (!tid) { un.push(String(r['교사명']).trim() + (p ? ' (' + p.slice(-4) + ')' : '') + ' ' + due.toLocaleString() + '/' + paid.toLocaleString() + ((byN[n] || []).length > 1 ? ' · 같은 이름 ' + byN[n].length + '명' : '')); return; }
    const way = paid ? (/CMS/i.test(r['납부방식']) ? '자동이체' : /직접/.test(r['납부방식']) ? '직접입금' : String(r['납부방식'] || '').trim()) : '';
    const row = { '대상': '교사', 'ID': tid, '년도': year, '부과': due, '납부': paid, '납부일': ymd(r['납부일']), '방식': way, '메모': year + ' 교사정보DB에서 불러옴' + (h === '이름' ? ' · 이름으로 맞춤(전화 ' + (p ? '다름' : '없음') + ')' : ''), '수정일': now_(), '수정자': who.name };
    if (got[tid]) { const o = got[tid]; const keep = o._h !== '이름' ? o : row, other = keep === o ? row : o; keep['메모'] += ' · 원본에 같은 사람 줄이 하나 더 있음(' + other['부과'] + '/' + other['납부'] + (other['납부일'] ? ' ' + other['납부일'] : '') + ')'; keep._h = keep === o ? o._h : h; got[tid] = keep; return; }
    row._h = h; got[tid] = row; how[h]++; if (h === '이름') nameOnly.push(String(r['교사명']).trim() + ' → ' + tid);
  });
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const D = tbl_('연회비'), dc = col_(D);
    const keep = D.v.filter(r => !(r[dc['대상']] === '교사' && String(r[dc['년도']]) === year && got[r[dc['ID']]]));
    const add = Object.keys(got).map(t => D.h.map(k => got[t][k] == null ? '' : got[t][k]));
    const all = keep.concat(add), sh = D.sh;
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, D.h.length).clearContent();
    if (all.length) sh.getRange(2, 1, all.length, D.h.length).setValues(all);
    setSetting_('지난 회비 원본', id);
    log_(who.name, '연회비', year, '지난 회비 불러오기', '맞춘 ' + add.length + '명 · 못 맞춘 ' + un.length + '줄');
    return { year, n: add.length, how, un, nameOnly, dues: { h: D.h, rows: tbl_('연회비').v } };
  } finally { lock.releaseLock(); }
}
/** 관리자: 원본 「교사정보DB」의 계좌 · 주소 · 주민번호를 정산 파일로 옮김 (11-09 사용자 지시: 다 옮기고 주민번호는 암호화)
 *  교사 탭 · 행사용 명단에는 넣지 않음. 이미 값이 있는 칸은 덮어쓰지 않음(선생님이 직접 넣은 것 우선). 원본 값은 기록에 남기지 않음 */
function importPayInfo(who, src) {
  const id = (String(src || '').match(/\/d\/([\w-]{20,})/) || [])[1] || String(src || '').trim() || settings_()['원본 시트'];
  if (!/^[\w-]{20,}$/.test(id)) fail('원본 시트 주소를 넣어 주세요.');
  let ss; try { ss = SpreadsheetApp.openById(id); } catch (e) { fail('원본 시트를 열지 못했어요. 이 앱을 만든 계정에 보기 권한이 있어야 해요.'); }
  const { rows } = readSrc_(ss, '교사정보DB', '교사명', ['교사명', '전화번호', '주민번호', '집주소', '우편번호', '우편물주소', '상세주소', '은행명', '계좌번호']);
  const T = tbl_('교사'), c = col_(T), byP = {}, byN = {};
  T.v.forEach(r => { const tid = r[c['교사ID']], p = digits_(r[c['휴대전화']]); if (p) (byP[p] = byP[p] || []).push(tid);
    [r[c['이름']], String(r[c['원래이름']] || '').replace(/[A-Za-z()\s]+$/, '')].map(x => String(x || '').replace(/\s+/g, '')).filter(Boolean).forEach(n => { byN[n] = byN[n] || []; if (byN[n].indexOf(tid) < 0) byN[n].push(tid); }); });
  const nm = r => String(r['교사명'] || '').replace(/\s+/g, '').replace(/(?<=[가-힣])[A-Za-z()]+$/, '');
  const tname = {}; T.v.forEach(r => tname[r[c['교사ID']]] = r[c['이름']]);
  const got = {}, un = [];
  rows.forEach(r => {
    const n = nm(r); if (!n || /^\d+$/.test(n)) return;
    const has = ['주민번호', '집주소', '우편물주소', '은행명', '계좌번호'].some(k => String(r[k] || '').trim()); if (!has) return;
    const p = digits_(r['전화번호']); let tid = '';
    if (p && byP[p] && byP[p].length === 1) tid = byP[p][0];
    else if (p && byP[p]) { const x = byP[p].filter(t => (byN[n] || []).indexOf(t) >= 0); if (x.length === 1) tid = x[0]; }
    if (!tid && (byN[n] || []).length === 1) tid = byN[n][0];
    if (!tid) { un.push(String(r['교사명']).trim() + (p ? ' (' + p.slice(-4) + ')' : '') + ((byN[n] || []).length > 1 ? ' · 같은 이름 ' + byN[n].length + '명' : ' · 명단에 없음')); return; }
    if (!got[tid]) got[tid] = r; else { const o = got[tid]; Object.keys(r).forEach(k => { if (!String(o[k] || '').trim() && String(r[k] || '').trim()) o[k] = r[k]; }); }
  });
  const cnt = { teachers: 0, acct: 0, home: 0, mail: 0, rrn: 0, rrnBad: 0, kept: 0 }, bad = [];
  const lock = LockService.getScriptLock(); lock.waitLock(60000);
  try {
    const P = payTbl_(), h = P.h, ci = k => h.indexOf(k), now = now_();
    Object.keys(got).forEach(tid => {
      const r = got[tid], t = s => String(r[s] || '').trim(); let j = P.find('교사ID', tid);
      if (j < 0) { P.v.push(h.map(k => k === '교사ID' ? tid : '')); j = P.v.length - 1; }
      const row = P.v[j], empty = k => !String(row[ci(k)] || '').trim(), put = (k, v) => { if (v && empty(k)) { row[ci(k)] = v; return 1; } if (v && !empty(k)) cnt.kept++; return 0; };
      let ch = 0;
      if (t('계좌번호')) { const a = put('은행', t('은행명')) + put('계좌번호', t('계좌번호')) + put('예금주', String(tname[tid] || r['교사명']).trim()); if (a) { cnt.acct++; ch++; } }
      if (t('집주소')) { if (put('집주소', t('집주소')) + (!t('우편물주소') ? put('집우편번호', t('우편번호')) : 0)) { cnt.home++; ch++; } }
      const mailAddr = t('우편물주소') || t('집주소');
      if (mailAddr) { const m = put('주소', mailAddr) + put('우편번호', t('우편번호')) + (t('우편물주소') ? put('상세주소', t('상세주소')) : 0); if (m) { cnt.mail++; ch++; } }
      if (t('주민번호') && empty('주민번호암호')) {
        const v = t('주민번호').replace(/\s/g, ''), m = v.match(/^(\d{2})(\d{2})(\d{2})-?([1-8])(\d{6})$/);
        if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) { const plain = m[1] + m[2] + m[3] + '-' + m[4] + m[5]; row[ci('주민번호암호')] = enc_(plain); row[ci('주민번호표시')] = plain.slice(0, 8) + '******'; row[ci('주민번호동의일')] = '원본에서 옮김 ' + now; cnt.rrn++; ch++; }
        else { cnt.rrnBad++; bad.push(String(tname[tid] || r['교사명']).trim() + ' (' + tid + ')'); }
      }
      if (ch) { row[ci('수정일')] = now; cnt.teachers++; }
    });
    if (P.v.length) P.sh.getRange(2, 1, P.v.length, h.length).setNumberFormat('@').setValues(P.v.map(r => { const x = r.slice(0, h.length); while (x.length < h.length) x.push(''); return x; }));
    log_(who.name, '정산', '', '원본 계좌 · 주소 · 주민번호 옮김', '선생님 ' + cnt.teachers + '명 · 계좌 ' + cnt.acct + ' · 집 주소 ' + cnt.home + ' · 우편물 ' + cnt.mail + ' · 주민번호 ' + cnt.rrn + ' (형식 틀림 ' + cnt.rrnBad + ') · 못 맞춘 ' + un.length + '줄 (값은 기록하지 않음)');
  } finally { lock.releaseLock(); }
  return { cnt, un, bad, matched: Object.keys(got).length };
}
/* ====================== 공문 대장 (11-10) ======================
 * 모든 공문을 한곳에: 일반(회원 공지 등) · 여름캠프 · 겨울캠프 · 졸업연주(서울/대구/대전) · 교사연수 · 기타.
 * 「작성 중」은 고칠 수 있고, 「발행」하면 문서번호를 매기고 내용을 고정(바꿀 일이 생기면 「복사해서 새로」 = 변경 공문). */
/* 공문 종류 (11-11): 캠프 · 졸업연주 · 기타. 예전 값(일반 · 여름캠프 …)은 그대로 둠 */
const GM_KINDS = ['캠프', '졸업연주', '대외', '기타', '일반', '여름캠프', '겨울캠프', '졸업연주 서울', '졸업연주 대구', '졸업연주 대전', '교사연수'];
function gmRow_(r, h, full) { const o = {}; h.forEach((k, i) => { if (k !== '내용' || full) o[k] = r[i]; }); return o; }
function gmList(who) { const T = tbl_('공문'); return { list: T.v.map(r => gmRow_(r, T.h, false)).sort((a, b) => String(b['수정일']).localeCompare(String(a['수정일']))), kinds: GM_KINDS, tpl: gmTplInfo_(T), tpls: gmTpls_(T) }; }
/* 12-15 학교 제출용 공문 양식 (반복 발행): 설정 「학교 공문 양식」 = 공문ID. 「+ 학교 공문」이 이 양식을 복사해 학교 · 학년반 · 이름 · 신청자 연결을 채움 */
/* 12-15 양식은 캠프마다: 설정 「학교 공문 양식」 = {"27W":"G0005", ...} (예전 공문ID 한 개 = 모든 캠프) */
function gmTplMap_() { const v = String(settings_()['학교 공문 양식'] || '').trim(); if (!v) return {}; if (v.charAt(0) === '{') { try { const m = JSON.parse(v); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } } return { '*': v }; }
function gmTplOne_(T, id, camp) { const i = T.find('공문ID', id); return i < 0 ? null : { id, camp, title: T.get(i, '제목'), ref: T.get(i, '참조'), no: T.get(i, '문서번호') }; }
function gmTplInfo_(T, camp) { const m = gmTplMap_(), id = (camp && m[camp]) || m['*'] || (camp ? '' : Object.keys(m).map(k => m[k])[0]) || ''; return id ? gmTplOne_(T, id, camp && m[camp] ? camp : '*') : null; }
function gmTpls_(T) { const m = gmTplMap_(); return Object.keys(m).map(k => gmTplOne_(T, m[k], k)).filter(Boolean); }
function gmTplSet(who, id, camp) {
  const T = tbl_('공문'); camp = String(camp || '').trim().toUpperCase().slice(0, 10); if (id) { const i = T.find('공문ID', id); if (i < 0) fail('공문을 찾지 못했어요.'); if (T.get(i, '구분') === '캠프') fail('캠프 공문은 학교 공문 양식으로 쓸 수 없어요.'); if (!camp) fail('어느 캠프 양식인지 골라 주세요.'); }
  const m = gmTplMap_(); if (id) m[camp] = String(id); else Object.keys(m).forEach(k => { if (camp ? k === camp : true) delete m[k]; });
  setSetting_('학교 공문 양식', Object.keys(m).length ? JSON.stringify(m) : ''); log_(who.name, '공문', String(id || ''), '학교 공문 양식', (id ? '정함 ' : '해제 ') + (camp || '전체')); return gmList(who);
}
function gmFromTpl(who, x) {
  x = x || {}; const T = tbl_('공문');
  const t = v => String(v == null ? '' : v).trim().slice(0, 80), w = x.who || {}, school = t(x.school), cls = t(x.cls), nm = t(x.nm) || t(w.nm);
  if (x.req && !w.no) { const R = tbl_('공문요청'), k = R.find('요청ID', x.req); if (k >= 0) { const g2 = n => R.get(k, n); Object.assign(w, { camp: g2('캠프ID'), no: g2('접수번호'), pid: g2('참가자ID'), nm: g2('참가자'), acad: g2('학원'), by: g2('요청자') }); } }
  const info = gmTplInfo_(T, String(w.camp || '').toUpperCase()); if (!info) fail((w.camp ? w.camp + ' ' : '') + '캠프의 학교 공문 양식이 아직 없어요. 양식으로 쓸 공문을 열고 「학교 공문 양식으로 정하기」에서 캠프를 골라 주세요.');
  if (!w.no) fail('신청자(캠프 참가자)를 골라 주세요.'); if (!school) fail('학교 이름을 넣어 주세요.'); if (!nm) fail('학생 이름을 넣어 주세요.');
  const g = gmGet(who, info.id).doc, who2 = Object.assign({}, w, { nm: t(w.nm) || nm }), stu = [school, cls, nm].filter(Boolean).join(' ');
  const PH = /\{(학교|학년반|이름|참가자)\}/, fill = v => String(v == null ? '' : v).replace(/\{학교\}/g, school).replace(/\{학년반\}/g, cls).replace(/\{이름\}/g, nm).replace(/\{참가자\}/g, stu);
  const c0 = g['내용'] || {}, all = [c0.intro || '', c0.ed || ''].concat((c0.sec || []).map(q => q.body || '')).join('\n'), usePH = PH.test(all);
  const line = v => usePH ? fill(v) : String(v || '').replace(/^(\s*참가자\s*[:：]\s*).*$/gm, '$1' + stu);
  const c = Object.assign({}, c0, { campSnap: undefined, who: who2, intro: line(c0.intro), sec: (c0.sec || []).map(q => Object.assign({}, q, { body: line(q.body) })) });
  if (c0.ed) c.ed = usePH ? fill(c0.ed) : String(c0.ed).replace(/(참가자\s*[:：]\s*)[^<]*/g, '$1' + stu.replace(/[<>&]/g, ' '));
  const recv = PH.test(g['수신'] || '') ? fill(g['수신']) : school, title = fill(String(g['제목'] || '').replace(/\s*\((변경|사본)\)\s*$/, ''));
  const lock = LockService.getScriptLock(); lock.waitLock(20000); let nid;
  try { nid = nextId_(T, '공문ID', 'G'); T.append({ '공문ID': nid, '구분': g['구분'], '행사': g['행사'], '제목': title, '문서번호': '', '시행일': '', '수신': recv, '참조': x.ref != null && String(x.ref).trim() ? t(x.ref) : fill(g['참조']), '상태': '작성 중', '내용': JSON.stringify(gmClean_(c)), '수정일': now_(), '수정자': who.name }); log_(who.name, '공문', nid, '학교 공문 만듦', info.id + ' → ' + stu);
    if (x.req) { const R = tbl_('공문요청'), k = R.find('요청ID', x.req); if (k >= 0) R.set(k, { '상태': '검토중', '공문ID': nid, '반려사유': '', '처리일': now_(), '처리자': who.name }); } } finally { lock.releaseLock(); }
  return Object.assign(gmGet(who, nid), gmList(who));
}
function gmGet(who, id) { const T = tbl_('공문'), i = T.find('공문ID', id); if (i < 0) fail('공문을 찾지 못했어요.'); const o = gmRow_(T.v[i], T.h, true); let d = {}; try { d = JSON.parse(o['내용'] || '{}'); } catch (e) { } o['내용'] = d; return { doc: o }; }
function gmClean_(d) {
  d = d || {}; const s = v => String(v == null ? '' : v);
  const sec = (Array.isArray(d.sec) ? d.sec : []).slice(0, 30).map(x => ({ t: s(x.t).slice(0, 80), body: s(x.body).slice(0, 8000), on: x.on !== false }));
  const mg = {}; ['t', 'b', 'l', 'r'].forEach(k => { const v = +((d.mg || {})[k]); if (isFinite(v) && (d.mg || {})[k] !== '' && (d.mg || {})[k] != null) mg[k] = Math.max(0, Math.min(40, v)); });
  const o = { intro: s(d.intro).slice(0, 8000), sec, num: d.num === '1)' ? '1)' : '1.', sign: d.sign !== false, sdom: d.sdom !== false, mg, logo: d.logo !== false, wtop: d.wtop === true, row1: d.row1 === true, ts: (t => isFinite(t) && t >= 10 && t <= 40 ? Math.round(t) : 22)(+d.ts), lw: (t => isFinite(t) && t >= 20 && t <= 140 ? Math.round(t) : 60)(+d.lw), hs: (v => v !== '' && v != null && isFinite(+v) && +v >= 10 && +v <= 20 ? Math.round(+v * 2) / 2 : 12.5)(d.hs), bs: (v => v !== '' && v != null && isFinite(+v) && +v >= 10 && +v <= 16 ? Math.round(+v * 2) / 2 : 12.5)(d.bs), lh: (t => d.lh !== '' && d.lh != null && isFinite(t) && t >= 1 && t <= 2.5 ? Math.round(t * 100) / 100 : '')(+d.lh), sg: (t => d.sg !== '' && d.sg != null && isFinite(t) && t >= 0 && t <= 15 ? Math.round(t * 10) / 10 : '')(+d.sg), proj: s(d.proj).slice(0, 20), camp: s(d.camp).slice(0, 20), fit: [0, 1, 2].indexOf(+d.fit) >= 0 ? +d.fit : 0, fitK: isFinite(+d.fitK) && +d.fitK >= 0.3 && +d.fitK <= 1 ? Math.round(+d.fitK * 1000) / 1000 : 1, ed: d.ed ? s(d.ed).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '').slice(0, 30000) : '' };
  if (!o.ed) delete o.ed;
  if (/^(nm|ns|nr|mg|bt)$/.test(d.ff || '')) o.ff = d.ff;
  gmImgClean_(d, o);
  { const w = d.who || {}, t = v => String(v == null ? '' : v).slice(0, 60); if (w.no && w.nm) o.who = { camp: t(w.camp), no: t(w.no), pid: t(w.pid), nm: t(w.nm), acad: t(w.acad), by: t(w.by) }; }   /* 12-15 신청자 연결 (캠프 참가자 → 발행 뒤 「내 접수」에서 받기) */
  if (JSON.stringify(o).length > 45000) fail('공문 내용이 너무 길어요. 항목을 나눠 주세요.'); return o;
}
/* 공문 그림 · 대외 공문 칸 (12-06): 로고 lgi · lx · ly, 직인 seal · sgi · sw · sx · sy, 맨 위 협회 정보 hd · hda(주소) · hdt(전화) · hdp(회장) · hde(이메일) · hdw(홈페이지), 제목을 참조 밑에 tline */
function gmImgClean_(d, o) {
  const id = v => /^[\w-]{1,40}$/.test(String(v || '')) ? String(v) : '', n = (v, lo, hi) => { const t = +v; return v !== '' && v != null && isFinite(t) && t >= lo && t <= hi ? Math.round(t * 2) / 2 : null; };
  if (id(d.lgi)) o.lgi = id(d.lgi); if (d.seal === true) o.seal = true; if (id(d.sgi)) o.sgi = id(d.sgi);
  [['lx', -150, 150], ['ly', -100, 280], ['sx', -150, 150], ['sy', -280, 100], ['sw', 10, 60]].forEach(([k, lo, hi]) => { const v = n(d[k], lo, hi); if (v != null) o[k] = v; });
  if (d.hd === true) o.hd = true; if (d.tline === true) o.tline = true;
  ['hda', 'hdt', 'hdp', 'hde', 'hdw'].forEach(k => { if (d[k] != null) o[k] = String(d[k]).slice(0, 120); });
}
/* 공문 그림 보관 (12-06): 시트 「공문그림」 = 협회 공용(로고 lg · 직인 sg · 그림 img). 캠프 공문도 이 시트를 읽음 */
function gmImgList(who) { const T = tbl_('공문그림'); return { list: T.v.map(r => ({ id: r[0], n: r[1], k: r[2], d: r[3] })).filter(x => x.id && /^data:image\//.test(x.d)) }; }
function gmImgPut(who, x) {
  x = x || {}; const d = String(x.d || ''), k = ['lg', 'sg', 'img'].indexOf(x.k) >= 0 ? x.k : 'img';
  if (!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(d)) fail('그림 파일만 올릴 수 있어요.'); if (d.length > 900000) fail('그림이 너무 커요. 더 작은 그림으로 올려 주세요.');
  const T = tbl_('공문그림'); if (T.v.length >= 80) fail('공문 그림은 80개까지예요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000); let id;
  try { id = 'U' + Date.now().toString(36); T.append({ '그림ID': id, '이름': String(x.n || '그림').slice(0, 40), '종류': k, '데이터': d, '저장일': now_(), '저장자': who.name }); log_(who.name, '공문그림', id, '올림', String(x.n || '')); } finally { lock.releaseLock(); }
  return { id };
}
function gmSave(who, x) {
  x = x || {}; const T = tbl_('공문'), stamp = now_();
  const kind = GM_KINDS.indexOf(x['구분']) >= 0 && x['구분'] !== '캠프' ? x['구분'] : '기타', title = String(x['제목'] || '').trim().slice(0, 120); if (!title) fail('제목을 넣어 주세요.');
  const date = String(x['시행일'] || '').trim(); if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('시행일을 확인해 주세요.');
  const row = { '구분': kind, '행사': String(x['행사'] || '').slice(0, 80), '제목': title, '시행일': date, '수신': String(x['수신'] || '').slice(0, 200), '참조': String(x['참조'] || '').slice(0, 200), '내용': JSON.stringify(gmClean_(x['내용'])), '수정일': stamp, '수정자': who.name };
  const lock = LockService.getScriptLock(); lock.waitLock(20000); let id = String(x['공문ID'] || '');
  try {
    if (id) { const i = T.find('공문ID', id); if (i < 0) fail('공문을 찾지 못했어요.'); if (T.get(i, '상태') === '발행') fail('발행한 공문은 고칠 수 없어요. 「복사해서 새로」로 변경 공문을 만들어 주세요.');
      if (x._at && String(T.get(i, '수정일')) !== String(x._at)) fail('다른 곳에서 먼저 고쳤어요. 새로 고친 뒤 다시 해 주세요.'); T.set(i, row); }
    else { id = nextId_(T, '공문ID', 'G'); T.append(Object.assign({ '공문ID': id, '상태': '작성 중', '문서번호': '' }, row)); }
    log_(who.name, '공문', id, '저장', title);
  } finally { lock.releaseLock(); }
  return Object.assign(gmGet(who, id), gmList(who));
}
function gmIssue(who, id, opt) {
  const T = tbl_('공문'), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const i = T.find('공문ID', id); if (i < 0) fail('공문을 찾지 못했어요.'); if (T.get(i, '상태') === '발행') fail('이미 발행한 공문이에요.');
    const date = String(T.get(i, '시행일') || '').slice(0, 10) || Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'), y = date.slice(0, 4);
    /* 12-06: 번호 = 올해 발행한 공문의 가장 큰 번호 + 1 (발행 공문을 지워도 겹치지 않게) */
    const fmt = String(settings_()['공문 번호 형식'] || 'KSA 제{년}-{번호}호'), esc_ = t => t.replace(/[.*+?^$()|[\]\\]/g, '\\$&'), rx = new RegExp('^' + fmt.split('{번호}').map(t => esc_(t).replace(/\{년\}/g, y)).join('(\\d+)') + '$'), iy = T.h.indexOf('시행일'), ino = T.h.indexOf('문서번호'), ist = T.h.indexOf('상태');
    const mine = T.v.filter(r => r[ist] === '발행' && String(r[iy]).slice(0, 4) === y);
    const n = Math.max(mine.length, ...mine.map(r => { const m = String(r[ino] || '').trim().match(rx); return m ? +m[1] : 0; })) + 1;
    const no = fmt.replace(/\{년\}/g, y).replace(/\{번호\}/g, String(n).padStart(3, '0'));
    let ct = {}; try { ct = JSON.parse(T.get(i, '내용') || '{}'); } catch (e) { }
    if (T.get(i, '구분') === '캠프' && ct.camp) {
      const cd = gmCamp(who); if (!cd.camp || cd.camp.base.id !== ct.camp) fail(cd.msg || '이 캠프 공문의 캠프가 지금 회원관리와 연결된 캠프가 아니에요.');
      if (!cd.html) fail('캠프 관리자 › 설정 › 공문에서 한 번 「저장」해 주세요 (회원관리로 보낼 공문 그림이 아직 없어요).');
      const dd = cd.camp.doc || {};
      ct.html = gmInjectNo_(cd.html, no, dd.date ? '' : date); ct.css = cd.css; ct.mg = dd.mg || {};
      /* 회원관리에서 고른 쪽 맞추기(11-13): 미리보기에서 잰 글씨 크기로 굳힘 */
      /* 회원관리에서 바꾼 여백(11-13) */
      const om = opt && opt.mg; if (om && ['t', 'b', 'l', 'r'].every(k => isFinite(+om[k]) && +om[k] >= 0 && +om[k] <= 40)) { ct.mg = { t: +om.t, b: +om.b, l: +om.l, r: +om.r }; ct.html = ct.html.replace(/(<div class="dp" style="[^"]*?)padding:[^;"]*/, '$1padding:' + ct.mg.t + 'mm ' + ct.mg.r + 'mm ' + ct.mg.b + 'mm ' + ct.mg.l + 'mm'); }
      const fk = opt && +opt.fitK; if ([1, 2].indexOf(+(opt || {}).fit) >= 0 && fk >= 0.3 && fk <= 1) { ct.html = ct.html.replace(/<div class="fitc"[^>]*>/, '<div class="fitc"' + (fk < 1 ? ' style="zoom:' + (Math.round(fk * 1000) / 1000) + '"' : '') + '>'); ct.fit = +opt.fit; ct.fitK = fk; }
      T.set(i, { '내용': JSON.stringify(ct), '행사': cd.camp.base.name, '제목': gmCampTitle_(cd.camp), '수신': dd.to || '', '참조': dd.ref || '' });
      gmCampDocSet_({ no: no, date: dd.date || date });
    }
    T.set(i, { '상태': '발행', '문서번호': no, '시행일': date, '발행일': now_(), '발행자': who.name, '수정일': now_(), '수정자': who.name });
    log_(who.name, '공문', id, '발행', no + ' · ' + T.get(i, '제목'));
  } finally { lock.releaseLock(); }
  return Object.assign(gmGet(who, id), gmList(who));
}
function gmCopy(who, id) {
  const g = gmGet(who, id).doc, T = tbl_('공문'), nid = nextId_(T, '공문ID', 'G');
  T.append({ '공문ID': nid, '구분': g['구분'], '행사': g['행사'], '제목': g['제목'] + (g['상태'] === '발행' ? ' (변경)' : ' (사본)'), '문서번호': '', '시행일': '', '수신': g['수신'], '참조': g['참조'], '상태': '작성 중', '내용': JSON.stringify(Object.assign({}, g['내용'], { campSnap: undefined, who: undefined }) || {}), '수정일': now_(), '수정자': who.name });
  if (g['구분'] === '캠프' && (g['내용'] || {}).camp) { const ti = T.find('공문ID', nid); T.set(ti, { '내용': JSON.stringify({ camp: g['내용'].camp }) }); try { gmCampDocSet_({ gm: nid, no: '' }); } catch (e) { } }
  log_(who.name, '공문', nid, '복사', id + ' → ' + nid);
  return Object.assign(gmGet(who, nid), gmList(who));
}
/* 12-15 학교 제출용 공문: 관리자가 캠프 참가자에 연결 → 발행 → 완성 화면을 「공문받기」에 → 신청자가 캠프 「내 접수」에서 받기 */
function gmCampPeople(who, q) {
  q = String(q || '').replace(/\s/g, ''); if (q.length < 1) return { list: [] };
  const id = settings_()['캠프 시트']; if (!id) fail('회원관리 설정 「캠프 시트」가 비어 있어요.');
  let ss; try { ss = SpreadsheetApp.openById(id); } catch (e) { fail('캠프 접수 시트를 열 수 없어요.'); }
  const sh = ss.getSheetByName('참가자'); if (!sh) return { list: [] };
  const v = sh.getDataRange().getDisplayValues(), h = (v.shift() || []).map(String), c = k => h.indexOf(k);
  let camp = ''; try { const b = ss.getSheetByName('캠프설정').getDataRange().getDisplayValues().find(r => String(r[0]) === '기본'); camp = JSON.parse(b[1]).id || ''; } catch (e) { }
  const L = v.filter(r => String(r[c('이름')]).replace(/\s/g, '').indexOf(q) >= 0 && String(r[c('상태')]) !== '취소' && r[c('접수번호')])
    .slice(0, 40).map(r => ({ camp, no: r[c('접수번호')], pid: r[c('참가자ID')], nm: r[c('이름')], acad: r[c('학원')], by: r[c('접수 교사')], kind: r[c('구분')] }));
  return { list: L };
}
function gmSnap(who, id, html) {
  html = String(html || ''); if (html.length < 200 || html.length > 900000 || !/^<!doctype html>/i.test(html)) fail('공문 화면을 만들지 못했어요.');
  const G = tbl_('공문'), i = G.find('공문ID', id); if (i < 0) fail('공문을 찾지 못했어요.'); if (G.get(i, '상태') !== '발행') fail('발행한 공문만 신청자에게 열 수 있어요.');
  let ct = {}; try { ct = JSON.parse(G.get(i, '내용') || '{}'); } catch (e) { } const w = ct.who; if (!w || !w.no) fail('신청자(캠프 참가자)가 연결돼 있지 않아요.');
  const T = tbl_('공문받기'), row = { '공문ID': id, '문서번호': G.get(i, '문서번호'), '캠프ID': w.camp || '', '접수번호': w.no, '참가자ID': w.pid || '', '이름': w.nm, '학원': w.acad || '', '제목': G.get(i, '제목'), '파일': html, '저장일': now_(), '저장자': who.name };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { const j = T.find('공문ID', id); if (j >= 0) T.set(j, row); else T.append(row); log_(who.name, '공문', id, '신청자 받기 열기', w.no + ' · ' + w.nm);
    gmReqMark_(id, '발행완료', who); } finally { lock.releaseLock(); }
  return { snap: gmSnapOf_(id) };
}
/* 12-15 참가 공문 신청 (캠프 「내 접수」에서 신청자가 냄) */
function gmReqMark_(gid, st, who) { try { const R = tbl_('공문요청'), c = R.h.indexOf('공문ID'); R.v.forEach((r, k) => { if (String(r[c]) === String(gid) && R.get(k, '상태') !== '취소') R.set(k, st === '신청' ? { '상태': '신청', '공문ID': '', '처리일': now_(), '처리자': who.name } : { '상태': st, '처리일': now_(), '처리자': who.name }); }); } catch (e) { } }
function gmReqs(who) { const R = tbl_('공문요청'); return { reqs: R.v.map((r, k) => { const o = {}; R.h.forEach((h, j) => o[h] = r[j]); return o; }).filter(o => o['요청ID'] && o['상태'] !== '취소').reverse() }; }
function gmReqSet(who, id, st, why) {
  if (['신청', '검토중', '반려'].indexOf(st) < 0) fail('상태를 확인해 주세요.'); const R = tbl_('공문요청'), k = R.find('요청ID', id); if (k < 0) fail('그 신청을 찾지 못했어요.');
  if (R.get(k, '상태') === '발행완료') fail('이미 발행한 신청이에요.'); if (st === '반려' && !String(why || '').trim()) fail('반려 사유를 넣어 주세요.');
  R.set(k, { '상태': st, '반려사유': st === '반려' ? String(why).trim().slice(0, 200) : '', '처리일': now_(), '처리자': who.name }); log_(who.name, '공문요청', id, st, String(why || '')); return gmReqs(who);
}
function gmSnapOf_(id) { try { const T = tbl_('공문받기'), j = T.find('공문ID', id); return j >= 0 ? { at: T.get(j, '저장일'), no: T.get(j, '접수번호'), nm: T.get(j, '이름') } : null; } catch (e) { return null; } }
function gmSnapInfo(who, id) { return { snap: gmSnapOf_(id) }; }
/* 공문 「쓸 곳」 = 통장 › 프로젝트 (캠프 · 졸업연주 · 교사연수 …). 캠프는 연결된 캠프 시트의 설정을 불러와 {기간} [[참가비표]] 등을 채움 (숫자는 캠프 설정에서만 고침) */
function gmProjects(who) {
  let L = []; try { L = bankSheet_('프로젝트', BANK_PROJ_HEAD).objs().filter(r => r['사용'] !== '안씀').map(r => ({ id: r['프로젝트ID'], name: r['이름'], biz: r['사업'] || '', camp: r['캠프ID'] || '', start: r['시작일'] || '' })); } catch (e) { }
  return { projs: L.sort((a, b) => String(b.start).localeCompare(String(a.start))) };
}
function gmCamp(who) {
  const id = settings_()['캠프 시트']; if (!id) return { camp: null, msg: '회원관리 설정 「캠프 시트」가 비어 있어요 (통장 › 캠프 입금 맞추기에서 연결).' };
  let ss; try { ss = SpreadsheetApp.openById(id); } catch (e) { return { camp: null, msg: '캠프 접수 시트를 열 수 없어요.' }; }
  const rd = name => { const sh = ss.getSheetByName(name); if (!sh) return []; const v = sh.getDataRange().getDisplayValues(), h = (v.shift() || []).map(String); return v.filter(r => r.some(x => x !== '')).map(r => { const o = {}; h.forEach((k, j) => o[k] = r[j]); return o; }); };
  const K = { '기본': 'base', '차수': 'rounds', '참가비': 'fees', '옵션': 'opt', '환불': 'refund', '공문': 'doc' }, c = { base: {}, rounds: [], fees: {}, opt: {}, refund: {}, doc: {} };
  rd('캠프설정').forEach(r => { const k = K[String(r['항목'])]; if (!k || !r['값']) return; try { c[k] = JSON.parse(String(r['값']).replace(/돌전아기/g, '15개월 미만')); } catch (e) { } });
  if (!c.base.id) return { camp: null, msg: '캠프 시트에 캠프 설정이 아직 없어요.' };
  Object.keys(c.fees).forEach(t => { const a = (c.fees[t] || []).slice(0, c.rounds.length); while (a.length < c.rounds.length) a.push(a.length ? a[a.length - 1] : 0); c.fees[t] = a; });
  let html = '', css = ''; rd('캠프설정').forEach(r => { if (r['항목'] === '공문HTML') html = String(r['값'] || ''); if (r['항목'] === '공문CSS') css = String(r['값'] || ''); });
  const st = {}; rd('설정').forEach(r => st[String(r['항목'])] = String(r['값'] || ''));
  c.bank = { bank: st['입금 은행'] || '', acct: st['입금 계좌번호'] || '', holder: st['예금주'] || '' };
  c.at = now_(); return { camp: c, html: html, css: css };
}
/* 캠프 공문 (11-11): 만들기 · 발행은 회원관리 대장, 글 · 날짜 · 참가비 · 취소 수수료 입력은 캠프 관리자 › 설정 › 공문 (= 캠프 설정, 저절로 맞음).
   캠프가 저장할 때 「공문HTML · 공문CSS」를 캠프설정 탭에 같이 써 두고, 회원관리는 그 그림을 보여 주고 발행 때 번호를 넣어 고정함 */
function gmCampTitle_(c) { const b = c.base || {}, d = c.doc || {}; return String(d.title || '{캠프이름} 안내').replace(/\{캠프이름\}/g, b.name || '').replace(/\{년도\}/g, String(b.start || '').slice(0, 4)).slice(0, 120) || (b.name + ' 안내'); }
function gmCampDocSet_(patch) {
  const id = settings_()['캠프 시트']; if (!id) fail('회원관리 설정 「캠프 시트」가 비어 있어요.');
  const sh = SpreadsheetApp.openById(id).getSheetByName('캠프설정'); if (!sh) fail('캠프 시트에 「캠프설정」 탭이 없어요.');
  const v = sh.getDataRange().getValues();
  for (let r = 1; r < v.length; r++) if (String(v[r][0]) === '공문') { let o = {}; try { o = JSON.parse(String(v[r][1] || '{}')); } catch (e) { } Object.assign(o, patch); sh.getRange(r + 1, 2).setValue(JSON.stringify(o)); return true; }
  return false;
}
function gmInjectNo_(html, no, dateYmd) {
  const e = x => String(x).replace(/[<>&"]/g, ' '), rows = [];
  /* 캠프가 자리를 잡아 둔 공문(11-13): 그 자리 글자만 바꿈 → 줄 수 · 쪽 수 그대로 */
  if (html.indexOf('data-gm="no"') >= 0) {
    let h = html.replace(/<span data-gm="no">[^<]*<\/span>/, '<span data-gm="no">' + e(no) + '</span>');
    if (dateYmd) { const a = dateYmd.split('-').map(Number); h = h.replace(/<span data-gm="date">[^<]*<\/span>/, '<span data-gm="date">' + a[0] + '년 ' + a[1] + '월 ' + a[2] + '일</span>'); }
    return h;
  }
  if (no) rows.push('<div><b>문서번호</b><span>' + e(no) + '</span></div>');
  if (dateYmd && html.indexOf('<b>시행일</b>') < 0) { const a = dateYmd.split('-').map(Number); rows.push('<div><b>시행일</b><span>' + a[0] + '년 ' + a[1] + '월 ' + a[2] + '일</span></div>'); }
  if (!rows.length) return html;
  if (html.indexOf('<div class="meta">') >= 0) return html.replace('<div class="meta">', '<div class="meta">' + rows.join(''));
  return html.replace('<h1>', '<div class="meta">' + rows.join('') + '</div><h1>');
}
function gmNewCamp(who) {
  const cd = gmCamp(who); if (!cd.camp) fail(cd.msg || '캠프 설정을 불러오지 못했어요.');
  const c = cd.camp, d = c.doc || {}, T = tbl_('공문');
  if (d.gm) { const j = T.find('공문ID', d.gm); if (j >= 0 && T.get(j, '상태') !== '발행') return Object.assign(gmCampSync(who, d.gm), { reused: true }); }
  const lock = LockService.getScriptLock(); lock.waitLock(20000); let id;
  try {
    id = nextId_(T, '공문ID', 'G');
    T.append({ '공문ID': id, '구분': '캠프', '행사': c.base.name, '제목': gmCampTitle_(c), '문서번호': '', '시행일': d.date || '', '수신': d.to || '', '참조': d.ref || '', '상태': '작성 중', '내용': JSON.stringify({ camp: c.base.id }), '수정일': now_(), '수정자': who.name });
    gmCampDocSet_({ gm: id, no: '' });
    log_(who.name, '공문', id, '캠프 공문 만듦', c.base.id);
  } finally { lock.releaseLock(); }
  return Object.assign(gmGet(who, id), gmList(who), { camp: cd });
}
function gmCampSync(who, id) {
  const T = tbl_('공문'), i = T.find('공문ID', id); if (i < 0) fail('공문을 찾지 못했어요.');
  let ct = {}; try { ct = JSON.parse(T.get(i, '내용') || '{}'); } catch (e) { }
  let cd = null;
  if (T.get(i, '상태') !== '발행' && ct.camp) { cd = gmCamp(who); if (cd.camp && cd.camp.base.id === ct.camp) { const c = cd.camp, d = c.doc || {}; T.set(i, { '행사': c.base.name, '제목': gmCampTitle_(c), '시행일': d.date || '', '수신': d.to || '', '참조': d.ref || '' }); } }
  return Object.assign(gmGet(who, id), gmList(who), { camp: cd });
}
function gmDel(who, id, conf) {
  const T = tbl_('공문'), i = T.find('공문ID', id); if (i < 0) fail('공문을 찾지 못했어요.');
  /* 12-06: 발행한 공문도 지움 — 문서번호를 그대로 넣어야 함 */
  if (T.get(i, '상태') === '발행' && String(conf || '').trim() !== String(T.get(i, '문서번호') || '').trim()) fail('문서번호가 달라서 지우지 않았어요.');
  if (T.get(i, '구분') === '캠프') { try { const cd = gmCamp(who); if (cd.camp && (cd.camp.doc || {}).gm === id) gmCampDocSet_({ gm: '' }); } catch (e) { } }
  T.sh.deleteRow(i + 2); log_(who.name, '공문', id, '지움', T.get(i, '제목'));
  try { const R = tbl_('공문받기'), j = R.find('공문ID', id); if (j >= 0) { R.sh.deleteRow(j + 2); dirty_('공문받기'); } } catch (e) { }   /* 12-15 지운 공문은 신청자 화면에서도 빠짐 */
  gmReqMark_(id, '신청', who);   /* 그 공문으로 처리하던 신청은 다시 「신청」으로 */
  return gmList(who);
}
function readSrc_(ss, tab, mark, cols) {
  const sh = ss.getSheetByName(tab); if (!sh) fail('원본에 「' + tab + '」 탭이 없어요.');
  const last = sh.getLastRow(), lc = sh.getLastColumn();
  const top = sh.getRange(1, 1, Math.min(6, last), lc).getDisplayValues();
  const hr = top.findIndex(r => r.some(x => String(x).trim() === mark)); if (hr < 0) fail(tab + ' 머리글(' + mark + ')을 못 찾았어요.');
  const h = top[hr].map(x => String(x).trim());
  const start = hr + 2, n = last - hr - 1; if (n <= 0) return { rows: [] };
  const rows = Array.from({ length: n }, (_, i) => ({ _row: start + i }));
  cols.forEach(c => { const ci = h.indexOf(c); if (ci < 0) return;
    sh.getRange(start, ci + 1, n, 1).getDisplayValues().forEach((v, i) => { rows[i][c] = v[0]; }); });
  return { rows };
}

/* ====================== 도우미 ====================== */
function settings_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('설정'); if (!sh) return {};
  const o = {}; sh.getDataRange().getDisplayValues().slice(1).forEach(r => { if (r[0]) o[String(r[0]).trim()] = String(r[1]).trim(); }); return o;
}
/** 행사용 명단에 들어가는 표가 바뀌면 표시만 해 둠 → 5분마다 rosterTick 이 바뀐 게 있을 때만 새로 씀 */
let DIRTY_SET_ = false;
function dirty_(name) { if (DIRTY_SET_ || ['학원', '교사', '학생', '연회비', '담당', '재원이력', '근무'].indexOf(name) < 0) return; DIRTY_SET_ = true; try { PropertiesService.getScriptProperties().setProperty('rosterDirty', String(Date.now())); } catch (e) { } }
function tbl_(name) {
  const ss = SpreadsheetApp.getActive(); const sh = ss.getSheetByName(name) || ensure_(ss, name);
  const all = sh.getDataRange().getDisplayValues(); let h = (all.shift() || HEAD[name]).map(String);
  const miss = (HEAD[name] || []).filter(k => h.indexOf(k) < 0);   /* 새로 생긴 칸은 머리글 끝에 자동으로 붙임 (10-28) */
  if (miss.length && h.some(x => x)) { sh.getRange(1, h.length + 1, 1, miss.length).setValues([miss]).setFontWeight('bold').setBackground('#e9eef0'); sh.getRange(1, h.length + 1, Math.max(sh.getMaxRows(), 2), miss.length).setNumberFormat('@'); h = h.concat(miss); }
  const v = all.filter(r => r.some(x => x !== '')).map(r => { while (r.length < h.length) r.push(''); return r; });
  const T = {
    sh, h, v,
    find(k, id) { const c = h.indexOf(k); return v.findIndex(r => String(r[c]) === String(id)); },
    get(i, k) { return v[i][h.indexOf(k)]; },
    rowObj(i) { return v[i]; },
    set(i, obj) { dirty_(name); const row = v[i].slice(); Object.keys(obj).forEach(k => { const c = h.indexOf(k); if (c >= 0) row[c] = obj[k] == null ? '' : String(obj[k]); }); sh.getRange(i + 2, 1, 1, h.length).setValues([row.slice(0, h.length)]); v[i] = row; },
    append(obj) { dirty_(name); const row = h.map(k => obj[k] == null ? '' : String(obj[k])); sh.getRange(v.length + 2, 1, 1, h.length).setNumberFormat('@').setValues([row]); v.push(row); },
  };
  return T;
}
function nextId_(T, k, p) { const c = T.h.indexOf(k); let m = 0; T.v.forEach(r => { if (String(r[c]).charAt(0) !== p) return; const n = +(String(r[c]).replace(/\D/g, '')) || 0; if (n > m) m = n; }); return p + String(m + 1).padStart(4, '0'); }
function log_(who, table, id, act, what) { const ss = SpreadsheetApp.getActive(); const sh = ss.getSheetByName('기록') || ensure_(ss, '기록'); sh.appendRow([now_(), who, table, String(id), act, String(what || '')]); }
function limit_(k, max, sec, msg) { const c = CacheService.getScriptCache(); const n = +(c.get(k) || 0) + 1; c.put(k, String(n), sec); if (n > max) fail(msg); }
function digits_(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }
function num_(v) { return +String(v == null ? '' : v).replace(/[^\d.-]/g, '') || 0; }
function now_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function normA_(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
function normN_(s) { return String(s || '').replace(/\s+/g, '').replace(/([가-힣])[A-Za-z]$/, '$1'); }
function splitName_(raw) {
  let m = String(raw).trim().match(/^(.+?)\s*\(([^)]*)\)\s*$/); if (m) return { name: m[1].trim(), tag: m[2].trim() };
  m = String(raw).trim().match(/^([가-힣]{2,5})([A-Z])$/); if (m) return { name: m[1], tag: m[2] };
  return { name: String(raw).trim(), tag: '' };
}
function inst_(v) {
  const s = String(v || '').trim().toLowerCase(); if (!s) return '';
  if (/바이올린|^vn|^vl|violin/.test(s)) return '바이올린';
  if (/첼로|^vc|cello/.test(s)) return '첼로';
  if (/비올라|^va|viola/.test(s)) return '비올라';
  if (/플루트|플룻|^fl|flute/.test(s)) return '플루트';
  if (/피아노|^pf|^pn|piano/.test(s)) return '피아노';
  return '';
}
function birth_(v) {
  const s = String(v || '').trim(); let m = s.match(/(19|20)\d{2}/); if (m) return { y: m[0], guess: false };
  m = s.match(/^(\d{1,2})\s*세?$/); if (m && +m[1] > 0 && +m[1] < 30) return { y: String(+CUR_Y - +m[1] + 1), guess: true };
  return { y: '', guess: false };
}
function ymd_(v) {
  const s = String(v || '').trim(); if (!s) return '';
  const m = s.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  const m2 = s.match(/(\d{4})\D+(\d{1,2})/); if (m2) return m2[1] + '-' + ('0' + m2[2]).slice(-2);
  const m3 = s.match(/^(\d{1,2})\D+(\d{4})$/); if (m3) return m3[2] + '-' + ('0' + m3[1]).slice(-2);   // 12/2023
  return s;
}

function setSetting_(k, v) {
  const sh = SpreadsheetApp.getActive().getSheetByName('설정'); const vals = sh.getDataRange().getDisplayValues();
  const i = vals.findIndex(r => r[0] === k); if (i >= 0) sh.getRange(i + 1, 2).setValue(v); else sh.appendRow([k, v, '']);
}

/* ====================== 교사 회원 (계정 · 가입 · 로그인) ======================
 * 흐름: 이름 + 휴대전화로 명단에서 찾기 → 이메일(명단 이메일과 같으면 바로, 다르면 관리자 확인) → 6자리 인증 코드(10분, 5번)
 *       → 소속·악기 「맞아요/달라요」 + 회원 구분 고르기 → 비밀번호 + 동의 → 계정
 *       명단에 없으면 같은 흐름으로 「회원 가입 신청」 → 관리자 승인 뒤 로그인
 * 비밀번호는 솔트 + SHA-256 5,000번 반복 해시만 저장 (관리자도 볼 수 없음). 나중에 다른 서버로 옮겨도 같은 계산으로 확인 가능. */
const KINDS = ['정식 교사', '초급 연수'];   /* 12-01 사용자: 중급 연수는 없애고 정식 교사로 */
const INSTS_ = ['바이올린', '첼로', '비올라', '플루트', '피아노'];
const T_INSTS_ = INSTS_.concat(['지휘', '기타']);   /* 선생님 · 외부인 악기 (10-31: 지휘 · 기타 더함). 학생 전공 · 학원 교습과목은 INSTS_ 그대로 */
function tHello() {
  const s = settings_();
  const acads = tbl_('학원').v.filter(r => r[3] !== '탈퇴' && r[1]).map(r => [r[0], r[1], r[9]]).sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'ko'));
  const test = s['테스트 표시'] === '예';
  return { test, acads, testNames: test ? tNames_(s) : [], testCards: test ? tCards_(s, acads) : [] };
}
function tNames_(s) { const v = '테스트 선생님' in s ? s['테스트 선생님'] : '최서희, 박정연, 김가현, 정찬양, 최승아, 황선경'; return String(v || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean); }   /* 설정 줄이 없으면 캠프 STG 와 같은 명단 */
function tCards_(s, acads) { try { const T = tbl_('교사'), c = col_(T), an = {}; (acads || []).forEach(x => { an[x[0]] = x[1]; }); return tNames_(s).map(n => { const r = T.v.find(x => normN_(x[c['이름']]) === normN_(n) && x[c['상태']] !== '탈퇴'); return [n, r ? (an[r[c['학원1']]] || '') : '', r ? String(r[c['직급']] || '') : '']; }); } catch (e) { return tNames_(s).map(n => [n, '', '']); } }   /* 11-26 카드: 이름 · 학원 · 직급 */
/** 11-26 STG 시험: 「테스트 선생님」 명단의 선생님으로 비밀번호 없이 들어감 (테스트 표시 = 예 인 시트에서만) */
function tTestLogin(name) {
  const s = settings_(); if (s['테스트 표시'] !== '예') fail('테스트(STG)에서만 쓸 수 있어요.');
  name = String(name || '').trim(); const L = tNames_(s);
  if (!L.includes(name)) fail('STG 시험 선생님이 아니에요.');
  const T = tbl_('교사'), c = col_(T), r = T.v.find(x => normN_(x[c['이름']]) === normN_(name) && x[c['상태']] !== '탈퇴'); if (!r) fail(name + ' 선생님이 명단에 없어요.');
  const tid = r[c['교사ID']], a = acctAll_().filter(x => x.tid === tid && x.state === '사용').pop();
  log_(name, '교사', tid, 'STG 시험 로그인', '');
  return { sess: newSess_({ email: a ? a.email : String(r[c['이메일']] || ''), tid, test: true }) };
}
function tLookup(name, phone) {
  name = String(name || '').trim(); phone = digits_(phone);
  if (!name) fail('이름을 넣어 주세요.');
  if (!/^01\d{8,9}$/.test(phone)) fail('휴대전화 번호를 확인해 주세요.');
  limit_('lk:' + phone, 10, 1800, '여러 번 시도했어요. 30분 뒤 다시 해 주세요.');
  const T = tbl_('교사'); const c = col_(T);
  const hits = T.v.filter(r => normN_(r[c['이름']]) === normN_(name) && digits_(r[c['휴대전화']]) === phone && r[c['상태']] !== '탈퇴');
  const t = hits[0];
  const A = acctAll_();
  if (t) {
    const a = A.find(x => x.tid === t[c['교사ID']] && (x.state === '사용' || x.state === '대기'));
    if (a) return { status: 'hasAccount', state: a.state, email: maskEmail_(a.email) };
  } else {
    const q = tbl_('요청').v.find(r => (r[1] === '새 회원' || r[1] === '외부인') && digits_(r[4]) === phone && r[7] === '대기');
    if (q) return { status: 'pending', email: maskEmail_(q[5]) };
  }
  const token = Utilities.getUuid();
  const s = { tid: t ? t[c['교사ID']] : '', name: t ? t[c['이름']] : name, phone, rosterEmail: t ? String(t[c['이메일']] || '').trim().toLowerCase() : '', stage: 'ident' };
  cput_('tk:' + token, s, 3600);
  if (!t) return { status: 'none', token };
  return { status: 'found', token };   // 명단 내용은 보여 주지 않음 (선생님이 처음부터 직접 넣음, 10-28 결정)
}
function tStart(token, email) {
  const s = tok_(token);
  email = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('이메일 주소를 확인해 주세요.');
  if (acctAll_().some(a => a.email === email && a.state !== '반려')) fail('이미 가입한 이메일이에요. 로그인해 주세요.');
  /* 명단에 이메일이 있는데 다른 이메일이면 관리자 확인 (이름·번호만 아는 사람이 계정을 가로채지 못하게). 명단에 이메일이 없으면 바로 열림 */
  Object.assign(s, { email, emailMatch: !!(s.tid && (!s.rosterEmail || s.rosterEmail === email)), stage: 'code', sends: 0 });
  /* 11-09 사용자 결정: 협회 명단에 있는 선생님(기존 회원)은 이메일이 명단과 달라도 인증 코드 · 관리자 확인 없이 바로 가입 */
  if (s.tid) { s.emailMatch = true; s.stage = 'verified'; s.skipCode = true; cput_('tk:' + token, s, 3600); return { email, match: true, skip: true, prefill: prefill_(s.tid) }; }
  return sendCode_(token, s);
}
function tResend(token) { const s = tok_(token); if (!s.email) fail('처음부터 다시 해 주세요.'); return sendCode_(token, s); }
function sendCode_(token, s) {
  if (s.sends >= 5) fail('인증 메일을 너무 많이 보냈어요. 처음부터 다시 해 주세요.');
  s.code = String(100000 + Math.floor(Math.random() * 900000)); s.codeAt = Date.now(); s.sends = (s.sends || 0) + 1; s.tries = 0;
  cput_('tk:' + token, s, 3600);
  mail_(s.email, '[스즈키] 인증 코드 ' + s.code, '<p>' + esc_(s.name) + ' 선생님, 안녕하세요.</p><p>회원 계정 인증 코드예요. 10분 안에 넣어 주세요.</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">' + s.code + '</p><p style="color:#666">본인이 요청하지 않았다면 이 메일은 무시해 주세요.</p>');
  return { email: s.email, match: s.emailMatch, code: settings_()['인증 코드 화면 표시'] === '예' ? s.code : '' };
}
function tVerify(token, code) {
  const s = tok_(token);
  if (s.stage === 'verified') return { ok2: true, prefill: s.tid ? prefill_(s.tid) : null };
  if (s.stage !== 'code') fail('처음부터 다시 해 주세요.');
  if (Date.now() - s.codeAt > 10 * 60 * 1000) fail('코드 시간이 지났어요. 「코드 다시 받기」를 눌러 주세요.');
  if (++s.tries > 5) { cput_('tk:' + token, s, 3600); fail('5번 틀렸어요. 「코드 다시 받기」를 눌러 주세요.'); }
  if (String(code).trim() !== s.code) { cput_('tk:' + token, s, 3600); fail('코드가 맞지 않아요.'); }
  s.stage = 'verified'; cput_('tk:' + token, s, 3600);
  return { ok2: true, prefill: s.tid ? prefill_(s.tid) : null };
}
/** 명단에 있는 선생님: 이메일 인증 뒤 가입 화면에 기존 정보를 채워 줌 (10-28 결정 — 이전의 「처음부터 직접 입력」을 바꿈).
 *  소속 학원 · 직급 · 전공 · 회원 종류 · 자격만. 주소 · 계좌 · 주민번호는 원본에서 가져오지 않으므로 비어 있음. */
function prefill_(tid) {
  const T = tbl_('교사'), i = T.find('교사ID', tid); if (i < 0) return null;
  const g = k => String(T.get(i, k) || ''), kind = g('회원구분');
  const type = kind === '정식 교사' || kind === '중급 연수' ? '교사회원' : /연수/.test(kind) ? '연수교사회원' : '', course = kind === '초급 연수' ? '초급' : '';   /* 12-01 중급 연수 = 정식 교사 */
  const works = worksOf_(tid).filter(w => !w['종료']).slice(0, 3).map(w => { const m = String(w['시작'] || '').match(/^(\d{4})-(\d{2})$/); return { id: w['학원ID'] || '', text: w['학원ID'] ? '' : w['학원명'], y: m ? m[1] : '', m: m ? m[2] : '' }; });
  const certs = {}; String(g('본인자격') || g('명단자격')).split(/[,，、]/).forEach(x => { x = x.trim(); if (!x) return; const m = x.match(/^(.+?)\s*((?:19|20)\d{2})/); let n = (m ? m[1] : x).replace('카톨릭', '가톨릭').replace(/\s+/g, ''); if (n === '국민대') n = '국민대학원';
    if (CERTS_.indexOf(n) >= 0 && n !== '티처트레이너') certs[n] = m ? m[2] : ''; });
  const role = ['원장', '강사'].indexOf(g('직급')) >= 0 ? g('직급') : null;
  return { sex: ['남', '여'].indexOf(g('성별')) >= 0 ? g('성별') : '', type, course, works, noWork: false, role, inst: T_INSTS_.indexOf(g('전공')) >= 0 ? g('전공') : '', certs };
}
const CERTS_ = ['초급', '중급', '티처트레이너', '국민대학원', '대구가톨릭대학원', '전주대학원'];
/** 가입 때 선생님이 넣은 정보 검사 (기존 교사회원 · 신규 회원 같은 칸) */
const EXT_ROLES = ['초빙교수', '반주자', '지휘자', '통역', '초청강사', '스태프', '기타'];   // 10-31 순서 · 항목 바꿈 (예전 값 「초청 강사」도 받음)
/** 가입 정보 검사. mode: member(명단에 있는 교사) · new(신규 교사회원/연수교사회원) · ext(외부인) */
function cleanInfo_(n, mode) {
  n = n || {}; const an = acadNames_(); const o = { mode };
  if (['남', '여'].indexOf(n.sex) < 0) fail('성별을 골라 주세요.'); o.sex = n.sex;
  if (mode === 'ext') {
    if (n.extRole === '초청 강사') n.extRole = '초청강사';
    if (EXT_ROLES.indexOf(n.extRole) < 0) fail('하는 일을 골라 주세요.');
    o.extRole = n.extRole === '기타' ? '기타: ' + String(n.extRoleText || '').trim().slice(0, 30) : n.extRole;
    if (n.extRole === '기타' && !String(n.extRoleText || '').trim()) fail('하는 일을 적어 주세요.');
    o.org = String(n.org || '').trim().slice(0, 60); o.inst = T_INSTS_.indexOf(n.inst) >= 0 ? n.inst : '';
    o.kind = '외부인'; o.type = '외부인'; o.role = ''; o.works = []; o.noWork = true; o.certs = []; o.certTxt = ''; o.acads = []; o.acadNames = o.org || '-';
    return o;
  }
  if (mode === 'new') {
    if (['교사회원', '연수교사회원'].indexOf(n.type) < 0) fail('가입 종류를 골라 주세요.');
    if (n.type === '연수교사회원' && ['초급', '중급'].indexOf(n.course) < 0) fail('연수 과정을 골라 주세요.');
    o.type = n.type; o.course = n.type === '연수교사회원' ? n.course : '';
    o.kind = n.type === '교사회원' || n.course === '중급' ? '정식 교사' : '초급 연수';
  } else { if (n.kind === '중급 연수') n.kind = '정식 교사'; if (KINDS.indexOf(n.kind) < 0) fail('회원 구분을 골라 주세요.'); o.kind = n.kind; }
  /* 소속 학원 (10-28): 현재 소속 학원 3곳까지, 학원마다 시작 년·월 필수, 첫 번째가 주 소속. 다니는 학원이 없으면 「현재 소속 학원 없음」 */
  o.noWork = !!n.noWork; const ny = +Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy'), seen = {};
  o.works = o.noWork ? [] : (n.works || []).slice(0, 3).map(w => {
    const id = an[w.id] ? String(w.id) : '', text = id ? '' : String(w.text || '').trim().slice(0, 60);
    if (!id && !text) fail('소속 학원을 골라 주세요.');
    const y = +w.y, m = String(w.m || '').padStart(2, '0');
    if (!(y >= 1980 && y <= ny) || !/^(0[1-9]|1[0-2])$/.test(m)) fail((an[id] || text) + ' 근무 시작 년·월을 골라 주세요.');
    const k = id || text; if (seen[k]) fail('같은 학원을 두 번 골랐어요.'); seen[k] = 1;
    return { id, text, start: y + '-' + m };
  });
  if (!o.noWork && !o.works.length) fail('소속 학원를 고르거나 「현재 소속 학원 없음」에 체크해 주세요.');
  o.acads = o.works.filter(w => w.id).map(w => w.id);
  o.acadText = o.works.filter(w => !w.id).map(w => w.text).join(', ');
  o.role = ['원장', '강사', ''].indexOf(n.role) >= 0 ? n.role : '';
  if (T_INSTS_.indexOf(n.inst) < 0) fail('악기를 골라 주세요.'); o.inst = n.inst;
  o.certs = (n.certs || []).filter(x => CERTS_.indexOf(x.n) >= 0 && x.n !== '티처트레이너')   /* 티처트레이너는 관리자만 (10-28) */.map(x => { if (!/^(19|20)\d{2}$/.test(String(x.y))) fail(x.n + ' 취득 년도를 골라 주세요.'); return { n: x.n, y: String(x.y) }; });
  o.certTxt = o.certs.map(x => x.n + (x.y ? ' ' + x.y : '')).join(', ');
  o.acadNames = o.noWork ? '현재 소속 학원 없음' : o.works.map(w => (an[w.id] || w.text + ' (목록에 없음)') + ' ' + w.start.replace('-', '.') + '~').join(' · ');
  return o;
}
function tCreate(token, d) {
  const s = tok_(token); d = d || {};
  if (s.stage !== 'verified') fail('이메일 인증부터 해 주세요.');
  if (String(d.pw || '').length < 8) fail('비밀번호는 8자 이상으로 만들어 주세요.');
  if (!d.agree) fail('개인정보 수집·이용 동의에 체크해 주세요.');
  const mode = d.mode === 'ext' && !s.tid ? 'ext' : s.tid ? 'member' : 'new';
  const tid = s.tid, o = cleanInfo_(d.info, mode), pay = cleanPay_(d.pay, true);
  const rr = String(d.rrn || '').trim() ? rrnRow_(d.rrn, d.rrnAgree) : null;   /* 주민번호: 선택 (10-28) */
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let state, tidN = '';
  try {
    if (acctAll_().some(a => a.email === s.email && a.state !== '반려')) fail('이미 가입한 이메일이에요.');
    const salt = Utilities.getUuid(), stamp = now_();
    if (tid) {
      state = s.emailMatch ? '사용' : '대기';
      tbl_('계정').append({ '이메일': s.email, '교사ID': tid, '비번해시': hash_(d.pw, salt), '솔트': salt, '상태': state, '경로': s.rosterEmail && s.rosterEmail !== s.email ? '명단 확인 · 다른 이메일(인증 없음)' : s.emailMatch ? '명단 확인' : '명단과 다른 이메일', '만든날': stamp });
      /* 선생님이 넣은 정보로 명단을 고치고, 바뀐 칸은 「확인 필요」로 남김 */
      const T = tbl_('교사'), i = T.find('교사ID', tid), r = T.rowObj(i), c = col_(T), g = k => String(r[c[k]] || '');
      const an = acadNames_(), oldA = [g('학원1'), g('학원2'), g('학원3')].filter(Boolean);
      const newA = o.acads;
      const diff = [];
      if (oldA.join(',') !== newA.join(',')) diff.push('소속 ' + (oldA.map(x => an[x] || x).join(', ') || '없음') + ' → ' + (newA.map(x => an[x] || x).join(', ') || '없음'));
      if (o.acadText) diff.push('목록에 없는 소속 학원 「' + o.acadText + '」');
      if (g('직급') !== o.role) diff.push('직급 ' + (g('직급') || '없음') + ' → ' + (o.role || '없음'));
      if (g('전공') !== o.inst) diff.push('악기 ' + (g('전공') || '없음') + ' → ' + o.inst);
      if (g('성별') && g('성별') !== o.sex) diff.push('성별 ' + g('성별') + ' → ' + o.sex);
      const tt = (g('본인자격').match(/티처트레이너[^,]*/) || [])[0] || (/티처트레이너/.test(g('명단자격')) ? '티처트레이너' : '');
      if (tt) o.certTxt = [o.certTxt, tt.trim()].filter(Boolean).join(', ');   // 관리자가 넣은 티처트레이너는 지키기
      if (o.certTxt && o.certTxt !== g('명단자격')) diff.push('자격 (명단: ' + (g('명단자격') || '없음') + ') → ' + o.certTxt);
      const upd = { '학원1': newA[0] || '', '학원2': newA[1] || '', '학원3': newA[2] || '', '직급': o.role, '전공': o.inst, '성별': o.sex, '회원구분': o.kind, '본인자격': o.certTxt, '수정일': stamp, '수정자': s.name + ' (가입)' };
      putPay_(tid, s.email, pay); if (rr) { putRrn_(tid, rr); upd['강사료대상'] = '예'; }
      if (s.emailMatch) upd['이메일'] = s.email;
      if (diff.length) { upd['확인'] = '확인 필요'; upd['확인메모'] = [g('확인메모'), '가입 때 바꿈: ' + diff.join(' · ')].filter(Boolean).join(' · ').slice(0, 500); }
      T.set(i, upd);
      setWorksAtSignup_(tid, o.works, s.name + ' (가입)');
      if (!s.emailMatch) addReq_('이메일 확인', tid, s, { '명단 이메일': maskEmail_(s.rosterEmail), '새 이메일': s.email });
      if (o.acadText) addReq_('정보 수정', tid, s, { '목록에 없는 학원': o.acadText, '넣은 소속 학원': o.acadNames });
      log_(s.name, '계정', tid, '가입', (s.emailMatch ? '바로 사용' : '명단과 다른 이메일 · 관리자 확인 대기') + ' · ' + o.kind + (diff.length ? ' · 바뀜: ' + diff.join(' · ') : ''));
    } else {
      /* 명단에 없는 사람 (11-11 사용자 결정 「완전 열어요 · 관리가 가능해요」): 이메일 인증만 하면 바로 교사 기록 + 계정 사용. 협회는 「승인 대기」에서 나중에 확인 · 합치기 · 반려 */
      state = '사용';
      const kind = mode === 'ext' ? '외부인' : '새 회원', info = mode === 'ext' ? { '가입 종류': '외부인', '성별': o.sex, '하는 일': o.extRole, '소속': o.org || '-', '악기': o.inst || '-', '주민번호': rr ? '넣음 (암호화)' : '' }
        : { '가입 종류': o.type, '성별': o.sex, '연수 과정': o.course, '회원 구분': o.kind, '소속 학원': o.acadNames, '_근무': o.works, '직급': o.role || '없음', '악기': o.inst, '자격': o.certTxt, '주민번호': rr ? '넣음 (암호화) · 강사료 대상' : '' };
      tidN = mkTch_(kind, info, s.name, s.phone, s.email, 'signup', s.name + ' (가입)', '확인 필요');
      if (rr) { const T3 = tbl_('교사'), k3 = T3.find('교사ID', tidN); if (k3 >= 0) T3.set(k3, { '강사료대상': '예' }); }
      tbl_('계정').append({ '이메일': s.email, '교사ID': tidN, '비번해시': hash_(d.pw, salt), '솔트': salt, '상태': '사용', '경로': (mode === 'ext' ? '외부인' : '신규 회원') + ' · 바로 열림', '만든날': stamp });
      putPay_(tidN, s.email, pay); if (rr) putRrn_(tidN, rr);
      addReq_(kind, tidN, s, info);
      log_(s.name, '계정', tidN, '가입 (바로 열림)', o.type + ' · ' + o.kind);
    }
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('tk:' + token);
  if (state === '사용') {
    mail_(s.email, '[스즈키] 회원 계정을 만들었어요', '<p>' + esc_(s.name) + ' 선생님, 계정이 만들어졌어요.</p><p>다음부터 이 이메일과 비밀번호로 로그인해 주세요.</p>');
    return { state, sess: newSess_({ email: s.email, tid: tid || tidN }) };
  }
  mail_(s.email, '[스즈키] 신청을 받았어요', '<p>' + esc_(s.name) + ' 선생님, 신청해 주셔서 고마워요.</p><p>협회가 확인한 뒤 이 주소로 다시 알려 드려요. 그 뒤 이메일과 비밀번호로 로그인할 수 있어요.</p>');
  return { state };
}
function tLogin(email, pw) {
  email = String(email || '').trim().toLowerCase();
  limit_('tl:' + email, 10, 900, '로그인을 여러 번 실패했어요. 15분 뒤 다시 해 주세요.');
  const all = acctAll_().filter(a => a.email === email); const a = all.filter(x => x.state !== '반려').pop() || all.pop();
  if (!a || hash_(pw, a.salt) !== a.hash) fail('이메일이나 비밀번호가 맞지 않아요.');
  if (a.state === '대기') fail('협회가 확인하는 중이에요. 확인되면 이메일로 알려 드려요.');
  if (a.state === '반려') fail('신청이 반려됐어요' + (a.memo ? ' (' + a.memo + ')' : '') + '. 협회 카카오톡 채널로 문의해 주세요.');
  if (a.state !== '사용' || !a.tid) fail('사용할 수 없는 계정이에요. 협회에 문의해 주세요.');
  { const st = tState_(a.tid, true); if (st === '탈퇴' || st === '활동정지') fail(T_BLOCK_MSG); }
  CacheService.getScriptCache().remove('tl:' + email);
  const A = tbl_('계정'); A.set(a.i, { '마지막로그인': now_() });
  return { sess: newSess_({ email, tid: a.tid }), mustPw: /^#임시/.test(String(a.memo || '')) };   /* 11-23: 임시 비밀번호로 들어오면 새 비밀번호부터 */
}
/** 로그인한 선생님이 비밀번호 바꾸기 (지금 비밀번호 확인) */
function tPwChange(sess, cur, pw) {
  const u = tsess_(sess); limit_('pc:' + u.email, 10, 900, '여러 번 틀렸어요. 15분 뒤 다시 해 주세요.');
  if (String(pw || '').length < 8) fail('새 비밀번호는 8자 이상으로 만들어 주세요.');
  const all = acctAll_().filter(a => a.email === u.email && a.state === '사용'), a = all.pop();
  if (!a) fail('계정을 찾지 못했어요.');
  if (hash_(cur, a.salt) !== a.hash) fail('지금 비밀번호가 맞지 않아요.');
  if (String(pw) === String(cur)) fail('지금(임시) 비밀번호와 다른 비밀번호로 만들어 주세요.');
  const salt = Utilities.getUuid(); tbl_('계정').set(a.i, { '솔트': salt, '비번해시': hash_(pw, salt), '메모': String(a.memo || '').replace(/^#임시\s*/, '') });
  CacheService.getScriptCache().remove('pc:' + u.email); log_(u.email, '계정', a.tid, '비밀번호 바꿈', '');
  return { done: true };
}
function tLogout(sess) { CacheService.getScriptCache().remove('ts:' + sess); return {}; }
function tForgot(email) {
  email = String(email || '').trim().toLowerCase();
  limit_('fp:' + email, 3, 3600, '재설정 메일을 여러 번 보냈어요. 한 시간 뒤 다시 해 주세요.');
  const a = acctAll_().find(x => x.email === email && x.state === '사용');
  let code = '';
  if (a) { code = String(100000 + Math.floor(Math.random() * 900000)); cput_('rp:' + email, { code, tries: 0 }, 900);
    mail_(email, '[스즈키] 비밀번호 재설정 코드 ' + code, '<p>비밀번호 재설정 코드예요. 15분 안에 넣어 주세요.</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">' + code + '</p>'); }
  return { sent: true, code: settings_()['인증 코드 화면 표시'] === '예' ? code : '' };   // 가입 여부는 알려 주지 않음
}
function tReset(email, code, pw) {
  email = String(email || '').trim().toLowerCase();
  const r = cget_('rp:' + email); if (!r) fail('코드 시간이 지났어요. 다시 받아 주세요.');
  if (++r.tries > 5) { CacheService.getScriptCache().remove('rp:' + email); fail('여러 번 틀렸어요. 코드를 다시 받아 주세요.'); }
  if (String(code).trim() !== r.code) { cput_('rp:' + email, r, 900); fail('코드가 맞지 않아요.'); }
  if (String(pw || '').length < 8) fail('비밀번호는 8자 이상으로 만들어 주세요.');
  const a = acctAll_().find(x => x.email === email && x.state === '사용'); if (!a) fail('계정을 찾지 못했어요.');
  const salt = Utilities.getUuid(); tbl_('계정').set(a.i, { '솔트': salt, '비번해시': hash_(pw, salt), '메모': String(a.memo || '').replace(/^#임시\s*/, '') });
  CacheService.getScriptCache().remove('rp:' + email); log_(email, '계정', a.tid, '비밀번호 재설정', '');
  return { done: true };
}
function tMe(sess) {
  const u = tsess_(sess);
  const T = tbl_('교사'), i = T.find('교사ID', u.tid); if (i < 0) fail('명단에서 선생님을 찾지 못했어요. 협회에 문의해 주세요.');
  const r = T.rowObj(i), c = col_(T), an = acadNames_(), g = k => r[c[k]] || '';
  const HA = tbl_('학원'), hc = col_(HA), heads = HA.v.filter(a => isHeadOf_(a[hc['원장교사ID']], a[hc['공동원장ID']], u.tid) && a[hc['상태']] !== '탈퇴').map(a => ({ id: a[0], name: a[1], kind: a[2] === '클래스' ? '클래스' : '학원' }));
  const p = payRow_(u.tid);
  const reqs = tbl_('요청').v.filter(q => q[2] === u.tid && q[7] === '대기').map(q => q[1]);
  const works = worksOf_(u.tid).map(w => ({ wid: w['근무ID'], aid: w['학원ID'], name: w['학원ID'] ? (an[w['학원ID']] || w['학원ID']) : w['학원명'] + ' (목록에 없음)', start: w['시작'], end: w['종료'], main: w['주근무'] === '예', own: w['출처'] === '선생님' }));
  const dues = tbl_('연회비').v.filter(d => d[0] === '교사' && d[1] === u.tid).map(d => ({ year: d[2], due: +d[3] || 0, paid: +d[4] || 0, date: d[5], way: d[6] })).sort((a, b) => String(b.year).localeCompare(String(a.year)));
  let events = tbl_('참가이력').v.filter(e => e[1] === '교사' && e[2] === u.tid).map(e => ({ name: e[3], year: e[4], period: e[5], role: e[6], state: e[7] })).sort((a, b) => String(b.year).localeCompare(String(a.year)));
  if (!events.length && settings_()['테스트 표시'] === '예') events = [{ sample: true, name: '2026 여름 스즈키 음악캠프', year: '2026', period: '2026.07.27 ~ 07.31', role: '교사', state: '참가' }];   // STG 예시 (더미)
  const mustPw = (() => { try { const ac = acctAll_().filter(x => x.email === u.email && x.state === '사용').pop(); return !!ac && /^#임시/.test(String(ac.memo || '')); } catch (e) { return false; } })();
  return { mustPw, me: { tid: u.tid, works, dues, events, duesWay: g('회비납부방법'), duesFree: g('회비구분') === '면제', ext: g('회원구분') === '외부인', sex: g('성별'), name: g('이름'), phone: g('휴대전화'), email: u.email, acads: [g('학원1'), g('학원2'), g('학원3')].filter(Boolean).map(id => an[id] || id), role: g('직급'), inst: g('전공'), kind: g('회원구분'), certs: g('본인자격') || g('명단자격'), eng: g('영문이름'), photo: photoOf_(u.tid), heads,
    payee: g('강사료대상') === '예',
    pay: p ? { bank: p['은행'], acct: maskAcct_(p['계좌번호']), holder: p['예금주'], zip: p['우편번호'], addr: p['주소'], addr2: p['상세주소'], hzip: p['집우편번호'], haddr: p['집주소'], haddr2: p['집상세주소'], rrn: p['주민번호표시'] || '', rrnAt: p['주민번호동의일'] || '', inc: p['소득구분'] || '' } : null, reqs } };
}
/** 계좌 · 집 주소 · 우편물 주소 검사. need=true 면 모두 필수 (가입 때, 10-28 결정) */
function cleanPay_(d, need, hasAcct) {
  d = d || {}; const o = {};
  o.bank = String(d.bank || '').trim().slice(0, 20); o.holder = String(d.holder || '').trim().slice(0, 20); o.acct = String(d.acct || '').replace(/[^\d-]/g, '');
  o.hzip = digits_(d.hzip).slice(0, 5); o.haddr = String(d.haddr || '').trim().slice(0, 120); o.haddr2 = String(d.haddr2 || '').trim().slice(0, 80);
  o.same = d.same !== false;
  o.zip = o.same ? o.hzip : digits_(d.zip).slice(0, 5); o.addr = o.same ? o.haddr : String(d.addr || '').trim().slice(0, 120); o.addr2 = o.same ? o.haddr2 : String(d.addr2 || '').trim().slice(0, 80);
  if (o.acct && !/^[\d-]{8,20}$/.test(o.acct)) fail('계좌번호를 다시 확인해 주세요 (숫자 8~20자리).');
  if ((o.acct || need) && (!o.bank || !o.holder)) fail('은행과 예금주를 넣어 주세요.');
  if (need && !o.acct && !hasAcct) fail('계좌번호를 넣어 주세요.');
  if (need && !o.haddr) fail('집 주소를 넣어 주세요. 「주소 검색」을 눌러요.');
  if (need && !o.addr) fail('우편물 받을 주소를 넣어 주세요.');
  return o;
}
function putRrn_(key, rr) { const P = payTbl_(), j = P.find('교사ID', key); if (j < 0) P.append(Object.assign({ '교사ID': key, '수정일': now_() }, rr)); else P.set(j, rr); }
function putPay_(key, email, o) {
  const P = payTbl_(), j = P.find('교사ID', key);
  const row = { '교사ID': key, '이메일': email || '', '은행': o.bank, '예금주': o.holder, '우편번호': o.zip, '주소': o.addr, '상세주소': o.addr2, '집우편번호': o.hzip, '집주소': o.haddr, '집상세주소': o.haddr2, '수정일': now_() };
  if (o.acct) row['계좌번호'] = o.acct; else if (j < 0) row['계좌번호'] = '';
  if (j < 0) P.append(row); else P.set(j, row);
}
/** 11-24: 클래스는 따로 건물이 없으니 주소 = 대표 선생님의 집 주소(내 정보). tid를 주면 그 선생님 클래스만, 없으면 전체 */
function classAddrSync_(tid) {
  try {
    const A = tbl_('학원'), mine = [];
    A.v.forEach((r, i) => { if (A.get(i, '구분') === '클래스' && A.get(i, '상태') !== '탈퇴' && A.get(i, '원장교사ID') && (!tid || A.get(i, '원장교사ID') === tid)) mine.push(i); });
    if (!mine.length) return 0;
    const P = payTbl_(), pc = col_(P), pay = {}; P.v.forEach(r => pay[r[pc['교사ID']]] = r);
    let n = 0;
    mine.forEach(i => { const r = pay[A.get(i, '원장교사ID')]; if (!r || !String(r[pc['집주소']] || '').trim()) return;
      const ad = String(r[pc['집주소']]).trim(), tk = ad.split(/\s+/);
      const o = { '우편번호': digits_(r[pc['집우편번호']]).slice(0, 5), '주소': ad, '상세주소': String(r[pc['집상세주소']] || '').trim(), '시도': tk[0] || '', '시군구': tk[1] || '' };
      if (['우편번호', '주소', '상세주소'].every(k => String(A.get(i, k) || '') === o[k])) return;
      if (!A.get(i, '졸업연주지역') && regionOf_(o['시도'])) o['졸업연주지역'] = regionOf_(o['시도']);
      A.set(i, o); n++; });
    if (n) log_('자동', '학원', tid || '-', '클래스 주소 = 대표 선생님 집 주소', n + '곳');
    return n;
  } catch (e) { Logger.log('클래스 주소: ' + e.message); return 0; }
}
function tSavePay(sess, d) {
  const u = tsess_(sess); d = d || {};
  const old = payRow_(u.tid);
  const o = cleanPay_(d, true, !!(old && old['계좌번호']));
  const eng = String(d.eng || '').trim().slice(0, 60); if (eng && !/^[A-Za-z .'-]+$/.test(eng)) fail('영문 이름은 영어로 넣어 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('교사'), i = T.find('교사ID', u.tid); if (i >= 0) T.set(i, { '영문이름': eng });
    putPay_(u.tid, u.email, o); classAddrSync_(u.tid);
    log_(u.email, '정산', u.tid, '선생님이 수정', ['영문 이름', '집 주소', '우편물 주소'].concat(o.acct ? ['계좌'] : []).join(' · '));
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
/* ---------- 기간별 회비 (10-28) ---------- */
const RATE_KINDS = ['', '정식 교사', '초급 연수'];
/** 관리자: 회비 기준 표 전체를 바꿈. 같은 대상 · 회원 종류끼리 기간이 겹치면 막음 */
function saveRates(who, rows) {
  const ym = v => { v = String(v || '').trim(); if (v && !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) fail('기간은 2025-01 처럼 넣어 주세요.'); return v; };
  const clean = (rows || []).slice(0, 60).map(r => {
    const t = r.target === '학생' ? '학생' : '교사', k = RATE_KINDS.indexOf(r.kind) >= 0 ? r.kind : '';
    const st = ym(r.start), en = ym(r.end), amt = +String(r.amount || '').replace(/\D/g, '');
    if (!st) fail('시작 년 · 월을 넣어 주세요.'); if (en && en < st) fail(st + ' 줄의 끝이 시작보다 빨라요.'); if (!(amt >= 0 && amt <= 10000000)) fail('금액을 확인해 주세요.');
    return { t, k: t === '학생' ? '' : k, st, en, amt, memo: String(r.memo || '').trim().slice(0, 80) };
  });
  clean.forEach((a, i) => clean.forEach((b, j) => { if (j <= i || a.t !== b.t || a.k !== b.k) return;
    if (a.st <= (b.en || '9999-12') && b.st <= (a.en || '9999-12')) fail((a.k || a.t + ' 전체') + ' 기간이 겹쳐요: ' + a.st + '~' + (a.en || '') + ' · ' + b.st + '~' + (b.en || '')); }));
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const R = tbl_('회비기준'), sh = R.sh; if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, R.h.length).clearContent();
    const out = clean.sort((a, b) => a.t.localeCompare(b.t) || a.k.localeCompare(b.k) || a.st.localeCompare(b.st)).map((c, i) => { const o = { '기준ID': 'R' + String(i + 1).padStart(3, '0'), '대상': c.t, '회원종류': c.k, '시작': c.st, '종료': c.en, '금액': c.amt, '메모': c.memo, '수정일': now_(), '수정자': who.name }; return R.h.map(k => o[k] == null ? '' : String(o[k])); });
    if (out.length) sh.getRange(2, 1, out.length, R.h.length).setNumberFormat('@').setValues(out);
    log_(who.name, '회비기준', '-', '기간별 회비 저장', clean.map(c => c.t + (c.k ? '·' + c.k : '') + ' ' + c.st + '~' + c.en + ' ' + c.amt).join(' | ').slice(0, 900));
  } finally { lock.releaseLock(); }
  const R2 = tbl_('회비기준'); return { rates: { h: R2.h, rows: R2.v } };
}

/* ---------- 졸업연주 지역 (10-28) ---------- */
const REGIONS = ['서울·경기·강원·제주', '대전·광주·충청·전라', '대구·부산·울산·경상'];
function regionOf_(sido) { const x = String(sido || '');
  if (/^(서울|경기|인천|강원|제주)/.test(x)) return REGIONS[0];
  if (/^(대전|광주|세종|충북|충남|충청|전북|전남|전라)/.test(x)) return REGIONS[1];
  if (/^(대구|부산|울산|경북|경남|경상)/.test(x)) return REGIONS[2]; return ''; }
/** 졸업연주 지역이 빈 학원을 시·도로 채움 */
/** 원본 불러오기 때 「스즈키 학원이 아닌 ○○ 클래스」로 학원이 비었던 학생 → 클래스를 만들어(이미 있으면 그곳) 연결 (11-01).
 *  「이름 클래스」「이름클래스」「이름 플루트」처럼 끝이 클래스 · 악기면 「이름 클래스」로 통일. 대표 = 같은 이름의 교사(한 명일 때). 그 밖의 이름(오케스트라 등)은 그대로 둠 */
function classFromStudents(who) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  const made = [], left = {}; let moved = 0;
  try {
    const A = tbl_('학원'), S2 = tbl_('학생'), T = tbl_('교사'), stamp = now_();
    const byName = {}; A.v.forEach((r, i) => byName[normA_(A.get(i, '학원명'))] = A.get(i, '학원ID'));
    const RE = /스즈키 학원이 아닌 「([^」]+)」 — 학원을 정해 주세요/;
    S2.v.forEach((r, i) => {
      if (S2.get(i, '학원ID')) return; const memo = String(S2.get(i, '확인메모') || ''), m = memo.match(RE); if (!m) return;
      const raw = m[1].trim(); let id = byName[normA_(raw)];
      if (!id) {
        const base = raw.replace(/\s*(클래스|플루트|바이올린|첼로|비올라|피아노)$/, '').trim();
        if (base === raw || !base) { left[raw] = (left[raw] || 0) + 1; return; }
        const cname = base + ' 클래스'; id = byName[normA_(cname)];
        if (!id) {
          const hs = T.v.map((x, j) => j).filter(j => T.get(j, '이름') === base && T.get(j, '상태') !== '탈퇴' && T.get(j, '회원구분') !== '외부인');
          const hid = hs.length === 1 ? T.get(hs[0], '교사ID') : '', ph = hid ? digits_(T.get(hs[0], '휴대전화')) : '';
          id = nextId_(A, '학원ID', 'A');
          A.append({ '학원ID': id, '학원명': cname, '구분': '클래스', '상태': '운영', '원장교사ID': hid, '원장명': base, '교실대표번호': ph, '대표번호원장': ph ? '예' : '', '이메일': hid ? T.get(hs[0], '이메일') : '',
            '확인': '확인 필요', '확인메모': '학생 명단의 「' + raw + '」로 만든 클래스' + (hid ? '' : ' · 대표 선생님을 정해 주세요'), '원본': '학생정보DB', '수정일': stamp, '수정자': who.name + ' (클래스 정리)' });
          byName[normA_(cname)] = id; made.push(cname + (hid ? '' : ' (대표 없음)'));
          if (hid && !worksOf_(hid).some(w => !w['종료'] && w['학원ID'] === id) && worksOf_(hid).filter(w => !w['종료']).length < 3) {
            const W = tbl_('근무'); W.append({ '근무ID': nextWid_(W), '교사ID': hid, '학원ID': id, '학원명': '', '시작': '', '종료': '', '주근무': worksOf_(hid).some(w => !w['종료']) ? '' : '예', '출처': '클래스 정리', '수정일': stamp, '수정자': who.name }); syncAcads_(hid);
          }
        }
        if (raw !== cname) byName[normA_(raw)] = id;
      }
      const rest = memo.replace(RE, '').replace(/^\s*·\s*|\s*·\s*$/g, '').trim();
      S2.set(i, { '학원ID': id, '확인메모': rest, '확인': rest ? S2.get(i, '확인') : '확인 전', '수정일': stamp, '수정자': who.name + ' (클래스 정리)' }); moved++;
    });
    try { roleSyncAll_(who.name); } catch (e) { }
    log_(who.name, '학원', '-', '클래스 정리', '새 클래스 ' + made.length + '곳 · 학생 ' + moved + '명 연결 · 남음 ' + Object.keys(left).map(k => k + ' ' + left[k]).join(', '));
  } finally { lock.releaseLock(); }
  return { made, moved, left };
}
function fillRegions(who) {
  const A = tbl_('학원'); let n = 0, left = [];
  A.v.forEach((r, i) => { if (A.get(i, '졸업연주지역')) return; const g = regionOf_(A.get(i, '시도')); if (g) { A.set(i, { '졸업연주지역': g, '수정일': now_(), '수정자': who.name + ' (시도로 채움)' }); n++; } else left.push(A.get(i, '학원명')); });
  log_(who.name, '학원', '-', '졸업연주 지역 채우기', n + '곳 · 시도 없음 ' + left.length + '곳');
  const A2 = tbl_('학원'); return { n, left, acad: { h: A2.h, rows: A2.v } };
}

/* ---------- 원장: 우리 학원 (10-28) — 학원 탭 「원장교사ID」로 관리자가 지정한 원장만 ---------- */
const TEL_RE = /^(0\d{8,10}|1[5-9]\d{6})$/;   /* 지역번호 · 010 · 070 · 1588 같은 대표번호 */
const ACAD_OWN = ['교실대표번호', '이메일', '교습과목', '시도', '시군구', '우편번호', '주소', '상세주소', '개원일', '사업자번호', '교육청인가번호'];
function bizNo_(v) { const x = digits_(v); if (!x) return ''; if (x.length !== 10) fail('사업자번호 10자리를 확인해 주세요.'); return x.slice(0, 3) + '-' + x.slice(3, 5) + '-' + x.slice(5); }
/* 원장 = 「원장교사ID」 한 명 + 「공동원장ID」(쉼표로 여러 명 가능, 11-01). 둘 다 「우리 학원」을 똑같이 봄 */
function isHeadOf_(head, co, tid) { return !!tid && (head === tid || String(co || '').split(/[,\s]+/).indexOf(tid) >= 0); }
function headPhone_(tid) { const T = tbl_('교사'), i = T.find('교사ID', tid); return i < 0 ? '' : digits_(T.get(i, '휴대전화')); }
/** 원장 휴대전화가 바뀌면 「대표번호 = 원장 번호」인 학원의 교실대표번호도 같이 (10-31) */
function headPhoneSync_(tid, phone, who) {
  phone = digits_(phone); if (!tid || !phone) return;
  const A = tbl_('학원'); A.v.forEach((r, i) => { if (A.get(i, '대표번호원장') === '예' && A.get(i, '원장교사ID') === tid && A.get(i, '교실대표번호') !== phone) { A.set(i, { '교실대표번호': phone, '수정일': now_(), '수정자': who + ' (원장 번호 따라감)' }); log_(who, '학원', A.get(i, '학원ID'), '수정', '교실대표번호 → ' + phone + ' (원장 휴대전화)'); } });
}
function headOf_(u, aid) {
  const A = tbl_('학원'), i = A.find('학원ID', aid);
  if (i < 0 || !isHeadOf_(A.get(i, '원장교사ID'), A.get(i, '공동원장ID'), u.tid) || A.get(i, '상태') === '탈퇴') fail('원장으로 지정된 학원만 볼 수 있어요. 협회에 문의해 주세요.');
  return { A, i };
}
function tAcad(sess, aid) {
  const u = tsess_(sess), { A, i } = headOf_(u, aid), a = A.rowObj(i), c = col_(A);
  const info = {}; ['학원ID', '학원명', '상태', '원장명', '계약체결일', '수정일'].concat(ACAD_OWN).forEach(k => info[k] = a[c[k]] || '');
  /* 소속 선생님: 이 학원의 지금 · 지난 소속 이력 (이름 · 직급 · 전공 · 시작 · 종료만) */
  const T = tbl_('교사'), tc = col_(T), byId = {}; T.v.forEach(r => byId[r[tc['교사ID']]] = r);
  const ws = workObjs_().list.filter(w => w['학원ID'] === aid);
  const seen = {}; ws.forEach(w => seen[w['교사ID']] = 1);
  T.v.forEach(r => { if (!seen[r[tc['교사ID']]] && [r[tc['학원1']], r[tc['학원2']], r[tc['학원3']]].indexOf(aid) >= 0) ws.push({ '교사ID': r[tc['교사ID']], '시작': '', '종료': '', '주근무': r[tc['학원1']] === aid ? '예' : '' }); });
  const tdu = {}, tdh = {}; tbl_('연회비').v.forEach(d => { if (d[0] !== '교사') return; if (String(d[2]) === CUR_Y) tdu[d[1]] = d; (tdh[d[1]] = tdh[d[1]] || []).push({ year: String(d[2]), due: d[3] || '', paid: d[4] || '', date: d[5] || '', way: d[6] || '' }); });
  const home = {}; try { const P = payTbl_(), pc = col_(P); P.v.forEach(r => { const a = [r[pc['집주소']], r[pc['집상세주소']]].filter(Boolean).join(' '); if (a) home[r[pc['교사ID']]] = (r[pc['집우편번호']] ? '(' + r[pc['집우편번호']] + ') ' : '') + a; }); } catch (e) { }
  const wev = {}; rowsOf_('근무이력').list.filter(e => e['학원ID'] === aid).forEach(e => { (wev[e['근무ID']] = wev[e['근무ID']] || []).push({ state: e['상태'], date: e['날짜'] }); });
  const teachers = ws.map(w => { const r = byId[w['교사ID']]; if (!r || r[tc['상태']] === '탈퇴') return null; const du = tdu[r[tc['교사ID']]] || [];
    return { id: r[tc['교사ID']], name: r[tc['이름']] + (r[tc['구분글자']] ? ' ' + r[tc['구분글자']] : ''), nm: r[tc['이름']], role: r[tc['직급']] || '', inst: r[tc['전공']] || '', sex: r[tc['성별']] || '', kind: r[tc['회원구분']] || '', start: w['시작'] || '', end: w['종료'] || '', main: w['주근무'] === '예', wid: w['근무ID'] || '', events: (wev[w['근무ID']] || []).sort((a, b) => String(a.date).localeCompare(String(b.date))), wstate: w['종료'] ? '퇴직' : (w['상태'] === '휴직' ? '휴직' : '근무'), wstateAt: w['종료'] || (w['상태'] === '휴직' ? (w['상태일'] || '') : ''),
      phone: w['종료'] ? '' : (r[tc['휴대전화']] || ''), home: w['종료'] ? '' : (home[r[tc['교사ID']]] || ''), cert: r[tc['본인자격']] || r[tc['명단자격']] || '', due: du[3] || '', paid: du[4] || '', paidAt: du[5] || '', duesFree: r[tc['회비구분']] === '면제', dues: (tdh[r[tc['교사ID']]] || []).sort((a, b) => b.year.localeCompare(a.year)), contract: r[tc['계약체결']] || '', contractAt: r[tc['계약일']] || '' }; })
    .filter(Boolean).sort((x, y) => (x.end ? 1 : 0) - (y.end ? 1 : 0) || String(y.start).localeCompare(String(x.start)));
  return { acad: info, teachers, docs: docList_(aid), students: stuOf_(aid) };
}
function tSaveAcad(sess, aid, d) {
  const u = tsess_(sess); d = d || {};
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { A, i } = headOf_(u, aid), g = k => String(A.get(i, k) || '');
    const o = {}; ACAD_OWN.forEach(k => { if (k in d) o[k] = String(d[k] == null ? '' : d[k]).trim().slice(0, k === '주소' ? 120 : 80); });
    if ('교실대표번호' in o) { o['교실대표번호'] = digits_(o['교실대표번호']); if (o['교실대표번호'] && !TEL_RE.test(o['교실대표번호'])) fail('교실 대표 번호를 확인해 주세요.'); }
    if ('교실대표번호' in o && g('대표번호원장') === '예' && o['교실대표번호'] !== g('교실대표번호')) o['대표번호원장'] = '';   /* 원장이 다른 번호를 넣으면 「원장 번호로」 해제 */
    if (o['이메일'] && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o['이메일'])) fail('이메일 주소를 확인해 주세요.');
    if ('우편번호' in o) o['우편번호'] = digits_(o['우편번호']).slice(0, 5);
    const isCls = g('구분') === '클래스';
    if (isCls) ['우편번호', '주소', '상세주소', '시도', '시군구', '사업자번호', '교육청인가번호'].forEach(k => delete o[k]);   /* 11-24: 클래스 주소는 대표 선생님 집 주소에서 */
    if (isCls && '개원일' in o && !o['개원일']) fail('클래스 개설 년·월을 넣어 주세요.');
    if (o['개원일'] && !/^\d{4}-\d{2}(-\d{2})?$/.test(o['개원일'])) fail('개원일은 2015-03 처럼 넣어 주세요.');
    if ('사업자번호' in o) o['사업자번호'] = bizNo_(o['사업자번호']);
    if ('교습과목' in o) o['교습과목'] = o['교습과목'].split(/[,，、]/).map(x => x.trim()).filter(x => INSTS_.indexOf(x) >= 0).join(', ');
    const diff = []; Object.keys(o).forEach(k => { if (o[k] !== g(k)) diff.push(k + ' ' + (g(k) || '없음') + ' → ' + (o[k] || '없음')); });
    if (diff.length && !g('졸업연주지역') && regionOf_(o['시도'])) o['졸업연주지역'] = regionOf_(o['시도']);   /* 졸업연주 지역이 비어 있으면 시·도로 */
    if (diff.length) {
      const T = tbl_('교사'), ti = T.find('교사ID', u.tid), who = ti >= 0 ? T.get(ti, '이름') : u.email;
      A.set(i, Object.assign(o, { '확인': '확인 필요', '확인메모': [g('확인메모'), '원장이 바꿈(' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd') + '): ' + diff.join(' · ')].filter(Boolean).join(' · ').slice(0, 500), '수정일': now_(), '수정자': who + ' (원장)' }));
      log_(u.email, '학원', aid, '원장이 학원 정보 수정', diff.join(' · ').slice(0, 900));
    }
  } finally { lock.releaseLock(); }
  classAddrSync_(u.tid); return tAcad(sess, aid);
}

/* ---------- 학원 서류 (10-28) — 관리자 전용 드라이브 폴더에 저장 ---------- */
const DOC_KINDS = ['사업자등록증', '교육청인가증', '임대계약서', '등기부등본', '학생 명단'], DOC_MIME = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png' };
/* 11-29 사용자: 원장이 학생 명단을 엑셀로 보냄(맞추기는 협회가 손으로) · 엑셀 · CSV 도 받음 · 지난 것도 지우지 않고 쌓음 */
const XL_MIME = { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx', 'application/vnd.ms-excel': '.xls', 'text/csv': '.csv' };
/* 12-03 새 서버에는 DriveApp 이 없어서 캠프와 같은 「파일 저장 다리」(gs.prop DRIVE_RELAY_URL · KEY)로 */
function driveRelay_(act, x) {
  const P = PropertiesService.getScriptProperties(), url = P.getProperty('DRIVE_RELAY_URL'), key = P.getProperty('DRIVE_RELAY_KEY');
  if (!url || !key) fail('파일 저장 다리가 연결되지 않았어요.');
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(Object.assign({ key, act }, x || {})), muteHttpExceptions: true, followRedirects: true, wait: true });
  let j = null; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  if (!j) fail('파일 저장 다리에서 답을 못 받았어요 (' + r.getResponseCode() + ').');
  if (!j.ok) fail(j.msg || '파일을 저장하지 못했어요.');
  return j;
}
function docFolder_() { const f = String(settings_()['서류 폴더'] || '').trim(); if (!f) fail('「설정 › 학원 서류 저장 폴더」에 구글 드라이브 폴더 주소를 먼저 넣어 주세요.'); return f; }
function docFolderGet(who) { const P = PropertiesService.getScriptProperties(); return { folder: String(settings_()['서류 폴더'] || ''), relay: !!(P.getProperty('DRIVE_RELAY_URL') && P.getProperty('DRIVE_RELAY_KEY')) }; }
function docFolderSave(who, v) { v = String(v || '').trim(); const r = v ? driveRelay_('ping', { folder: v }) : null; setSetting_('서류 폴더', v); log_(who.name, '설정', '서류 폴더', '바꿈', r ? r.name : '(비움)'); return Object.assign(docFolderGet(who), { name: r ? r.name : '' }); }
function docList_(aid) { const D = tbl_('학원서류'); return D.v.filter(r => r[1] === aid).map(r => ({ id: r[0], kind: r[2], name: r[4], mime: r[5], size: +r[6] || 0, at: r[7], by: r[8] })); }
function docPut_(aid, kind, name, mime, b64, by) {
  if (DOC_KINDS.indexOf(kind) < 0) fail('서류 종류를 골라 주세요.');
  const xl = kind === '학생 명단', ext = DOC_MIME[mime] || (xl ? XL_MIME[mime] : '');
  if (!ext) fail(xl ? '엑셀(xlsx · xls) · CSV · PDF · 사진 파일만 올릴 수 있어요.' : 'PDF · JPG · PNG 파일만 올릴 수 있어요.');
  b64 = String(b64 || ''); if (!b64) fail('파일을 골라 주세요.'); if (b64.length > 14000000) fail('파일이 너무 커요. 10MB 아래로 올려 주세요.');
  const size = Math.floor(b64.replace(/=+$/, '').length * 3 / 4), A = tbl_('학원'), an = A.get(A.find('학원ID', aid), '학원명') || aid;
  const fname = an + '_' + kind + '_' + Utilities.formatDate(new Date(), 'Asia/Seoul', xl ? 'yyMMdd-HHmm' : 'yyMMdd') + ext;
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const file = driveRelay_('put', { folder: docFolder_(), kind: an, name: fname, mime, b64, share: false });   /* 12-03 다리 · 학원별 폴더 */
    const D = tbl_('학원서류'); const same = xl ? [] : kind === '임대계약서' || kind === '등기부등본' ? ['임대계약서', '등기부등본'] : [kind];
    D.v.map((r, i) => ({ r, i })).filter(x => x.r[1] === aid && same.indexOf(x.r[2]) >= 0).sort((a, b) => b.i - a.i).forEach(x => { try { driveRelay_('del', { id: x.r[3] }); } catch (e) {} D.sh.deleteRow(x.i + 2); });
    tbl_('학원서류').append({ '서류ID': 'D' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10), '학원ID': aid, '종류': kind, '파일ID': file.id, '파일명': String(name || fname).slice(0, 80), '형식': mime, '크기': size, '올린날': now_(), '올린사람': by });
    log_(by, '학원서류', aid, '서류 올림', kind + ' · ' + Math.round(size / 1024) + 'KB');
  } finally { lock.releaseLock(); }
}
function docRead_(aid, did) { const D = tbl_('학원서류'), i = D.find('서류ID', did); if (i < 0 || (aid && D.get(i, '학원ID') !== aid)) fail('서류를 찾지 못했어요.');
  const f = driveRelay_('get', { id: D.get(i, '파일ID') }); return { name: D.get(i, '파일명'), mime: D.get(i, '형식'), b64: f.b64 }; }
function tDocUp(sess, aid, kind, name, mime, b64) { const u = tsess_(sess); headOf_(u, aid); limit_('du:' + u.tid, 30, 3600, '파일을 여러 번 올렸어요. 잠시 뒤 다시 해 주세요.');
  const T = tbl_('교사'), ti = T.find('교사ID', u.tid); docPut_(aid, kind, name, mime, b64, (ti >= 0 ? T.get(ti, '이름') : u.email) + ' (원장)');
  const A = tbl_('학원'), i = A.find('학원ID', aid); A.set(i, { '확인': '확인 필요', '확인메모': [String(A.get(i, '확인메모') || ''), '원장이 ' + kind + ' 올림(' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd') + ')'].filter(Boolean).join(' · ').slice(0, 500) });
  return tAcad(sess, aid); }
function tDocGet(sess, aid, did) { const u = tsess_(sess); headOf_(u, aid); return docRead_(aid, did); }
function docList(who, aid) { return { docs: docList_(aid) }; }
/** 관리자: 원장이 보낸 학생 명단 엑셀 전부 (학원 · 올린 때) */
function stuSheets(who) { const A = tbl_('학원'), ac = col_(A), an = {}; A.v.forEach(r => an[r[ac['학원ID']]] = r[ac['학원명']]);
  return { list: tbl_('학원서류').v.filter(r => r[2] === '학생 명단').map(r => ({ id: r[0], aid: r[1], acad: an[r[1]] || r[1], name: r[4], size: +r[6] || 0, at: r[7], by: r[8] })).sort((a, b) => String(b.at).localeCompare(String(a.at))) }; }
function docUp(who, aid, kind, name, mime, b64) { docPut_(aid, kind, name, mime, b64, who.name + ' (관리자)'); return { docs: docList_(aid) }; }
function docGet(who, did) { log_(who.name, '학원서류', did, '관리자 열람', ''); return docRead_('', did); }
function docDel(who, did) { const D = tbl_('학원서류'), i = D.find('서류ID', did); if (i < 0) fail('서류를 찾지 못했어요.'); const aid = D.get(i, '학원ID');
  try { driveRelay_('del', { id: D.get(i, '파일ID') }); } catch (e) {} D.sh.deleteRow(i + 2); log_(who.name, '학원서류', aid, '서류 지움', did); return { docs: docList_(aid) }; }

/* ---------- 원장: 학생 명단 (10-28) ---------- */
const STU_STATES = ['재원', '휴원', '퇴원'];
function rowsOf_(name) { const T = tbl_(name); return { T, list: T.v.map((r, i) => { const o = { _i: i }; T.h.forEach((k, j) => o[k] = r[j]); return o; }) }; }
function rid_(p) { return p + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + Math.floor(Math.random() * 900 + 100); }
/** 지금 담당 선생님: 담당 탭의 종료 없는 줄, 없으면 학생 탭 담당교사ID */
function tutorsOf_(sid) { return rowsOf_('담당').list.filter(r => r['학생ID'] === sid).sort((a, b) => String(a['시작']).localeCompare(String(b['시작']))); }
function statesOf_(sid) { return rowsOf_('재원이력').list.filter(r => r['학생ID'] === sid).sort((a, b) => String(a['날짜']).localeCompare(String(b['날짜'])) || a._i - b._i); }
function stuOf_(aid) { const S2 = tbl_('학생'), c = col_(S2), du = {}, DV = tbl_('연회비').v; DV.forEach(d => { if (d[0] === '학생' && String(d[2]) === CUR_Y) du[d[1]] = d; });
  const cur = {}; rowsOf_('담당').list.forEach(r => { if (!r['종료']) cur[r['학생ID']] = r['교사ID']; });
  const evs = {}; rowsOf_('재원이력').list.forEach(h => { (evs[h['학생ID']] = evs[h['학생ID']] || []).push({ s: h['상태'], d: String(h['날짜'] || '') }); });
  return S2.v.filter(r => r[c['학원ID']] === aid).map(r => { const id = r[c['학생ID']], d = du[id] || [];
    return { id, name: r[c['이름']], tag: r[c['구분글자']] || '', sex: r[c['성별']] || '', birth: r[c['출생연도']] || '', inst: r[c['전공']] || '', start: r[c['시작월']] || '', state: STU_STATES.indexOf(r[c['상태']]) >= 0 ? r[c['상태']] : '재원', stateAt: r[c['상태일']] || '', tid: cur[id] || r[c['담당교사ID']] || '', check: r[c['확인']] || '', due: d[3] || '', paid: d[4] || '', paidAt: d[5] || '', pay: d[11] || (+d[4] > 0 ? '확인' : ''), mem: memOf_(id, DV, { start0: String(r[c['시작월']] || ''), events: evs[id] || [] }).last }; })
    .sort((a, b) => (a.state === '퇴원') - (b.state === '퇴원') || String(a.name).localeCompare(String(b.name), 'ko')); }
function stuWho_(u) { const T = tbl_('교사'), ti = T.find('교사ID', u.tid); return (ti >= 0 ? T.get(ti, '이름') : u.email) + ' (원장)'; }
function stuRow_(aid, sid) { const S2 = tbl_('학생'), i = S2.find('학생ID', sid); if (i < 0 || S2.get(i, '학원ID') !== aid) fail('그 학생을 찾지 못했어요. 새로 고침해 주세요.'); return { S2, i }; }
function stuFlag_(aid, sid, msg, who) { const { S2, i } = stuRow_(aid, sid); S2.set(i, { '확인': '확인 필요', '확인메모': [String(S2.get(i, '확인메모') || ''), msg].filter(Boolean).join(' · ').slice(0, 500), '수정일': now_(), '수정자': who }); }
const ymd2_ = v => { v = String(v || '').trim(); if (!v) return ''; if (/^\d{4}-\d{2}$/.test(v)) return v; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v; fail('날짜는 2025-03 또는 2025-03-02 처럼 넣어 주세요.'); };
/* 12-14 사용자: 예전 명단의 재원 시작(2025.3 · 4월 · 2025 처럼 적힌 것) 때문에 퇴원 · 저장이 막히던 것 고침.
   표의 날짜 칸은 그런 값을 빈칸으로 보여 주고 원래 값을 그대로 돌려보냄 → 그대로면(안 고쳤으면) 검사하지 않고 둠 */
const stuStartOk_ = (v, old) => !v || v === String(old || '').trim() || /^\d{4}-\d{2}(-\d{2})?$/.test(v);
/* 예전 모양 재원 시작을 이력 날짜로 쓸 때: 2025.3 · 2025-3 · 202503 → 2025-03, 2022년 05월 02일 → 2022-05-02, 알 수 없으면 '' (날짜 모름) */
const stuStartYm_ = v => { v = String(v || '').trim(); if (/^\d{4}-\d{2}(-\d{2})?$/.test(v)) return v; const m = v.match(/^((?:19|20)\d{2})\s*[.\-/년]?\s*(\d{1,2})\s*월?\s*(?:[.\-/]?\s*(\d{1,2})\s*일?)?\.?$/); if (!m || +m[2] < 1 || +m[2] > 12) return ''; const ym = m[1] + '-' + String(m[2]).padStart(2, '0'); return m[3] && +m[3] >= 1 && +m[3] <= 31 ? ym + '-' + String(m[3]).padStart(2, '0') : ym; };
/** 상태 이력으로 학생 탭 상태 · 상태일 · 시작월을 맞춤 */
function stuSyncState_(sid) {
  const L = statesOf_(sid), S2 = tbl_('학생'), i = S2.find('학생ID', sid); if (i < 0 || !L.length) return;
  const last = L[L.length - 1], firstIn = L.filter(x => x['상태'] === '재원')[0];
  const o = { '상태': last['상태'], '상태일': last['상태'] === '재원' ? '' : last['날짜'] };
  if (firstIn && firstIn['날짜']) o['시작월'] = String(firstIn['날짜']).slice(0, 7);
  S2.set(i, o);
}
/** 원장: 학생 명단 표 저장 — 이름은 새 학생만, 있는 학생은 출생연도 · 전공 · 상태(바뀌면 이력 + 날짜) · 재원 시작 */
function tSaveStus(sess, aid, rows) {
  const u = tsess_(sess); headOf_(u, aid); rows = (rows || []).slice(0, 400);
  const mine = tAcad(sess, aid).teachers.filter(t => !t.end).map(t => t.id), who = stuWho_(u), md = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd'), today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  const S0 = tbl_('학생'), oldStart = sid => { const j = S0.find('학생ID', sid); return j >= 0 ? String(S0.get(j, '시작월') || '') : ''; };
  const clean = rows.map((st, k) => {
    const at = (k + 1) + '번째 줄' + (st.name ? '(' + String(st.name).trim() + ')' : '') + ': ';
    const name = String(st.name || '').trim().slice(0, 20); if (!st.id && !name) fail(at + '학생 이름을 넣어 주세요.');
    const birth = digits_(st.birth).slice(0, 4); if (birth && !/^(19|20)\d{2}$/.test(birth)) fail(at + '출생연도는 4자리로 넣어 주세요.');
    const sex = ['남', '여'].indexOf(String(st.sex || '')) >= 0 ? String(st.sex) : ''; if (!sex && st.state !== '퇴원') fail(at + '성별을 골라 주세요.');   /* 12-01 사용자: 퇴원은 퇴원 날짜만 있으면 됨 (성별 등 필수 아님) */
    const start = String(st.start || '').trim(); if (!stuStartOk_(start, st.id ? oldStart(st.id) : '')) fail(at + '재원 시작은 2024-03-02 처럼 넣어 주세요.');
    const state = STU_STATES.indexOf(st.state) >= 0 ? st.state : '재원'; let stateAt = String(st.stateAt || '').trim(); try { stateAt = ymd2_(stateAt); } catch (e) { fail(at + e.message); }
    if (state !== '재원' && !stateAt) fail(at + state + ' 날짜를 넣어 주세요.');
    return { at, id: st.id || '', name, sex, birth, inst: INSTS_.indexOf(st.inst) >= 0 ? st.inst : '', start, state, stateAt, tid: mine.indexOf(st.tid) >= 0 ? st.tid : '', tidFrom: String(st.tidFrom || '').trim() || today };
  });
  const lock = LockService.getScriptLock(); lock.waitLock(30000); let nNew = 0, nEdit = 0;
  try {
    clean.forEach(x => {
      const S2 = tbl_('학생');
      if (!x.id) {
        const id = nextId_(S2, '학생ID', 'S');
        S2.append({ '학생ID': id, '학원ID': aid, '이름': x.name, '원래이름': x.name, '성별': x.sex, '출생연도': x.birth, '전공': x.inst, '시작월': x.start, '상태': x.state, '상태일': x.state === '재원' ? '' : x.stateAt, '담당교사ID': x.tid, '확인': '확인 필요', '확인메모': '원장이 추가(' + md + ')', '원본': '원장 추가', '수정일': now_(), '수정자': who });
        const H = tbl_('재원이력'); H.append({ '이력ID': rid_('H'), '학생ID': id, '상태': '재원', '날짜': x.start || '', '메모': '원장이 추가', '수정일': now_(), '수정자': who });
        if (x.state !== '재원') tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': id, '상태': x.state, '날짜': x.stateAt, '메모': '', '수정일': now_(), '수정자': who });
        if (x.tid) tbl_('담당').append({ '담당ID': rid_('P'), '학생ID': id, '교사ID': x.tid, '시작': x.start || today, '종료': '', '수정일': now_(), '수정자': who });
        nNew++; return;
      }
      const { i } = stuRow_(aid, x.id), g = k => String(S2.get(i, k) || ''), diff = [];
      const o = {}; if (x.sex && x.sex !== g('성별')) o['성별'] = x.sex; if (x.birth !== g('출생연도')) o['출생연도'] = x.birth; if (x.inst !== g('전공')) o['전공'] = x.inst; if (x.start !== g('시작월')) o['시작월'] = x.start;
      Object.keys(o).forEach(k => diff.push(k + ' ' + (g(k) || '없음') + ' → ' + (o[k] || '없음')));
      if (Object.keys(o).length) S2.set(i, Object.assign(o, { '수정일': now_(), '수정자': who }));
      if (x.tid && x.tid !== g('담당교사ID')) { tutorSet_(aid, x.id, x.tid, x.tidFrom, who, x.at); diff.push('담당 → ' + x.tid + ' (' + x.tidFrom + '~)'); }
      const curState = STU_STATES.indexOf(g('상태')) >= 0 ? g('상태') : '재원';
      if (x.state !== curState || (x.state !== '재원' && x.stateAt !== g('상태일'))) {
        if (!statesOf_(x.id).length) tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': x.id, '상태': '재원', '날짜': stuStartYm_(x.start || g('시작월')), '메모': '처음 기록(명단)', '수정일': now_(), '수정자': who });
        tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': x.id, '상태': x.state, '날짜': x.state === '재원' ? today : x.stateAt, '메모': '', '수정일': now_(), '수정자': who });
        stuSyncState_(x.id); diff.push('상태 ' + curState + ' → ' + x.state + (x.state === '재원' ? '' : '(' + x.stateAt + ')'));
      }
      if (diff.length) { stuFlag_(aid, x.id, '원장이 바꿈(' + md + '): ' + diff.join(' · '), who); nEdit++; }
    });
    log_(u.email, '학생', aid, '원장이 학생 명단 저장', '새로 ' + nNew + '명 · 고침 ' + nEdit + '명');
  } finally { lock.releaseLock(); }
  return Object.assign(tAcad(sess, aid), { saved: { nNew, nEdit } });
}
/** 학생 자세히: 기본 · 담당 이력 · 재원 이력 · 년도별 회비 */
function tStuDetail(sess, aid, sid) { const u = tsess_(sess); headOf_(u, aid); return stuDetail_(aid, sid); }
function stuDetail_(aid, sid) {
  const { S2, i } = stuRow_(aid, sid), g = k => String(S2.get(i, k) || '');
  const tn = {}; const T = tbl_('교사'), tc = col_(T); T.v.forEach(r => tn[r[tc['교사ID']]] = r[tc['이름']]);
  let tutors = tutorsOf_(sid).map(r => ({ id: r['담당ID'], tid: r['교사ID'], name: tn[r['교사ID']] || r['교사ID'], start: r['시작'], end: r['종료'] }));
  if (!tutors.length && g('담당교사ID')) tutors = [{ id: '', tid: g('담당교사ID'), name: tn[g('담당교사ID')] || g('담당교사ID'), start: g('시작월'), end: '', legacy: true }];
  let states = statesOf_(sid).map(r => ({ id: r['이력ID'], state: r['상태'], date: r['날짜'], memo: r['메모'] }));
  if (!states.length) { states = [{ id: '', state: '재원', date: g('시작월'), memo: '명단', legacy: true }]; if (g('상태') && g('상태') !== '재원') states.push({ id: '', state: g('상태'), date: g('상태일'), memo: '명단', legacy: true }); }
  const mo = memOf_(sid), dues = tbl_('연회비').v.filter(d => d[0] === '학생' && d[1] === sid).map(d => ({ year: d[2], due: d[3], paid: d[4], date: d[5], way: d[6], pay: d[11] || (+d[4] > 0 ? '확인' : ''), memo: d[11] === '반려' ? String(d[7] || '') : '', mem: mo.terms[String(d[2])] || null })).sort((a, b) => String(b.year).localeCompare(String(a.year)));
  return { mem: mo.last, stu: { id: sid, name: g('이름'), tag: g('구분글자'), sex: g('성별'), birth: g('출생연도'), inst: g('전공'), start: g('시작월'), state: g('상태') || '재원', stateAt: g('상태일'), check: g('확인') }, tutors, states, dues, curY: CUR_Y };
}
/** 자세히: 이름 · 출생연도 · 전공 · 올해 낸 금액 · 낸 날짜 고치기 */
function tStuSave(sess, aid, sid, d) {
  const u = tsess_(sess); headOf_(u, aid); d = d || {}; const who = stuWho_(u), md = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd');
  const name = String(d.name || '').trim().slice(0, 20); if (!name) fail('학생 이름을 넣어 주세요.');
  const birth = digits_(d.birth).slice(0, 4); if (birth && !/^(19|20)\d{2}$/.test(birth)) fail('출생연도는 4자리로 넣어 주세요.');
  if (['남', '여'].indexOf(d.sex) < 0) { let st0 = ''; try { const r0 = stuRow_(aid, sid); st0 = String(tbl_('학생').get(r0.i, '상태') || ''); } catch (e) {} if (st0 !== '퇴원') fail('성별을 골라 주세요.'); d.sex = ''; }   /* 12-01 퇴원 학생은 성별 없어도 저장 */
  const paid = String(d.paid == null ? '' : d.paid).replace(/[^\d]/g, ''), paidAt = String(d.paidAt || '').trim(); if (paidAt && !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) fail('낸 날짜를 확인해 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { S2, i } = stuRow_(aid, sid), g = k => String(S2.get(i, k) || ''), diff = [], o = { '이름': name, '성별': d.sex, '출생연도': birth, '전공': INSTS_.indexOf(d.inst) >= 0 ? d.inst : '' };
    Object.keys(o).forEach(k => { if (o[k] !== g(k)) diff.push(k + ' ' + (g(k) || '없음') + ' → ' + (o[k] || '없음')); });
    if (diff.length) S2.set(i, Object.assign(o, { '수정일': now_(), '수정자': who }));
    const dr = duesReport_(sid, paid, paidAt, who, '원장', md, d.payMemo); if (dr) diff.push(dr);
    if (diff.length) { stuFlag_(aid, sid, '원장이 바꿈(' + md + '): ' + diff.join(' · '), who); log_(u.email, '학생', sid, '원장이 수정', diff.join(' · ').slice(0, 900)); }
  } finally { lock.releaseLock(); }
  return tStuDetail(sess, aid, sid);
}
/** 학생 올해 회비 입금 신고 (잠금은 부르는 쪽에서). 바뀌면 설명 글을, 아니면 '' */
function duesReport_(sid, paid, paidAt, who, by, md, note) {
  note = String(note || '').trim().slice(0, 100);
  const D = tbl_('연회비'), dc = col_(D), j = D.v.findIndex(r => r[dc['대상']] === '학생' && r[dc['ID']] === sid && String(r[dc['년도']]) === CUR_Y);
  const oldP = j >= 0 ? String(D.v[j][dc['납부']] || '') : '', oldD = j >= 0 ? String(D.v[j][dc['납부일']] || '') : '';
  if (!(paid !== oldP || paidAt !== oldD || note || (j >= 0 && D.v[j][11] === '반려' && +paid > 0))) return '';
  if (+paid > 0 && !paidAt) fail('낸 날짜(입금일)를 넣어 주세요.');
  if (j >= 0 && D.v[j][11] === '확인' && +oldP > 0 && by !== '원장') fail('협회가 이미 확인한 회비예요. 바꿀 게 있으면 원장님이나 「내 문의」로 알려 주세요.');
  const rp = +paid > 0 ? { '확인': '신고', '신고일': now_(), '신고자': who, '확인일': '', '확인자': '' } : { '확인': '', '신고일': '', '신고자': '', '확인일': '', '확인자': '' };
  if (j >= 0) D.set(j, Object.assign({ '납부': paid, '납부일': paidAt, '메모': [String(D.v[j][dc['메모']] || ''), by + '이 입금 신고(' + md + ')' + (note ? ': ' + note : '')].filter(Boolean).join(' · ').slice(-200), '수정일': now_(), '수정자': who }, rp));
  else if (paid || paidAt) D.append(Object.assign({ '대상': '학생', 'ID': sid, '년도': CUR_Y, '부과': '', '납부': paid, '납부일': paidAt, '메모': by + '이 입금 신고(' + md + ')' + (note ? ': ' + note : ''), '수정일': now_(), '수정자': who }, rp));
  return CUR_Y + ' 회비 ' + (oldP || '없음') + ' → ' + (paid || '없음') + (paidAt ? '(' + paidAt + ')' : '');
}
/* ---------- 교사 회원: 내가 담당하는 학생 (보기 + 입금 신고) ---------- */
function myAcads_(u) { const an = acadNames_(); return worksOf_(u.tid).filter(w => !w['종료'] && w['학원ID']).map(w => ({ id: w['학원ID'], name: an[w['학원ID']] || w['학원ID'], main: w['주근무'] === '예' })).filter((x, k, a) => a.findIndex(y => y.id === x.id) === k); }
function myStuOk_(u, aid, sid) {
  if (!myAcads_(u).some(a => a.id === aid)) fail('지금 근무하는 학원의 학생만 볼 수 있어요.');
  const { S2, i } = stuRow_(aid, sid); let cur = ''; rowsOf_('담당').list.forEach(r => { if (r['학생ID'] === sid && !r['종료']) cur = r['교사ID']; }); if (!cur) cur = String(S2.get(i, '담당교사ID') || '');
  if (cur !== u.tid) fail('담당하는 학생만 볼 수 있어요.');
}
function tMyStu(sess) { const u = tsess_(sess); return { acads: myAcads_(u).map(a => Object.assign(a, { students: stuOf_(a.id).filter(s => s.tid === u.tid) })) }; }
function tMyStuDetail(sess, aid, sid) { const u = tsess_(sess); myStuOk_(u, aid, sid); return stuDetail_(aid, sid); }
function tMyStuPay(sess, aid, sid, paid, paidAt, note) {
  const u = tsess_(sess); myStuOk_(u, aid, sid); const T = tbl_('교사'), ti = T.find('교사ID', u.tid), who = (ti >= 0 ? T.get(ti, '이름') : u.email) + ' (선생님)', md = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd');
  paid = String(paid == null ? '' : paid).replace(/[^\d]/g, ''); paidAt = String(paidAt || '').trim(); if (paidAt && !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) fail('낸 날짜를 확인해 주세요.');
  if (!(+paid > 0)) fail('낸 금액을 넣어 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { const dr = duesReport_(sid, paid, paidAt, who, '선생님', md, note); if (dr) { stuFlag_(aid, sid, '선생님이 입금 신고(' + md + '): ' + dr, who); log_(u.email, '학생', sid, '선생님이 입금 신고', dr); } }
  finally { lock.releaseLock(); }
  return stuDetail_(aid, sid);
}
/** 담당 선생님 바꾸기: 새 선생님 · 시작 년월 → 지금 담당은 그 전 달로 종료 */
/** 담당 바꾸기 본체(잠금은 부르는 쪽에서): start 날짜부터 새 담당, 지금 담당은 전날(년·월이면 전 달)까지 */
function tutorSet_(aid, sid, tid, start, who, at) {
  at = at || '';
  start = String(start || ''); if (!/^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/.test(start)) fail(at + '담당 시작 날짜를 골라 주세요.');
  const { T, list } = rowsOf_('담당'), mine = list.filter(r => r['학생ID'] === sid);
  if (!mine.length) { const S2 = tbl_('학생'), i = S2.find('학생ID', sid), old = S2.get(i, '담당교사ID'); if (old && old !== tid) T.append({ '담당ID': rid_('P'), '학생ID': sid, '교사ID': old, '시작': S2.get(i, '시작월') || '', '종료': '', '수정일': now_(), '수정자': '명단' }); }
  const P = rowsOf_('담당'); const cur = P.list.filter(r => r['학생ID'] === sid && !r['종료']);
  cur.forEach(r => { if (r['시작'] && r['시작'] >= start) fail(at + '지금 담당(' + r['시작'] + '~)보다 뒤의 날짜를 골라 주세요.'); });
  const y = +start.slice(0, 4), m = +start.slice(5, 7);
  const prev = start.length > 7 ? Utilities.formatDate(new Date(y, m - 1, +start.slice(8, 10) - 1), 'Asia/Seoul', 'yyyy-MM-dd') : (m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'));
  cur.forEach(r => P.T.set(r._i, { '종료': prev, '수정일': now_(), '수정자': who }));
  tbl_('담당').append({ '담당ID': rid_('P'), '학생ID': sid, '교사ID': tid, '시작': start, '종료': '', '수정일': now_(), '수정자': who });
  const S2 = tbl_('학생'), i = S2.find('학생ID', sid); S2.set(i, { '담당교사ID': tid });
  stuFlag_(aid, sid, '원장이 담당 바꿈: ' + tid + ' ' + start + '~', who);
}
function tStuTutor(sess, aid, sid, tid, start) {
  const u = tsess_(sess); headOf_(u, aid); stuRow_(aid, sid); const who = stuWho_(u);
  if (tAcad(sess, aid).teachers.filter(t => !t.end).map(t => t.id).indexOf(tid) < 0) fail('이 학원 소속 선생님을 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { tutorSet_(aid, sid, tid, start, who); } finally { lock.releaseLock(); }
  return tStuDetail(sess, aid, sid);
}
function tStuTutorDel(sess, aid, sid, pid) {
  const u = tsess_(sess); headOf_(u, aid); stuRow_(aid, sid); const who = stuWho_(u);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { T, list } = rowsOf_('담당'), r = list.find(x => x['담당ID'] === pid && x['학생ID'] === sid); if (!r) fail('그 담당 기록을 찾지 못했어요.');
    T.sh.deleteRow(r._i + 2);
    if (!r['종료']) { const L = tutorsOf_(sid); const last = L[L.length - 1]; const P = rowsOf_('담당'); if (last) P.T.set(P.list.find(x => x['담당ID'] === last['담당ID'])._i, { '종료': '' }); const S2 = tbl_('학생'), i = S2.find('학생ID', sid); S2.set(i, { '담당교사ID': last ? last['교사ID'] : '' }); }
    stuFlag_(aid, sid, '원장이 담당 기록 지움(' + r['교사ID'] + ' ' + r['시작'] + '~' + r['종료'] + ')', who);
  } finally { lock.releaseLock(); }
  return tStuDetail(sess, aid, sid);
}
/** 재원 · 휴원 · 퇴원 기록 더하기 (날짜 필수, 앞 기록보다 늦어야) */
function tStuState(sess, aid, sid, state, date, memo) {
  const u = tsess_(sess); headOf_(u, aid); const { S2, i } = stuRow_(aid, sid), who = stuWho_(u);
  if (STU_STATES.indexOf(state) < 0) fail('상태를 골라 주세요.'); date = ymd2_(date); if (!date) fail('날짜를 넣어 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const L = statesOf_(sid);
    if (!L.length) { tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': sid, '상태': '재원', '날짜': stuStartYm_(S2.get(i, '시작월')), '메모': '처음 기록(명단)', '수정일': now_(), '수정자': who }); if (S2.get(i, '상태') && S2.get(i, '상태') !== '재원') tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': sid, '상태': S2.get(i, '상태'), '날짜': S2.get(i, '상태일') || '', '메모': '처음 기록(명단)', '수정일': now_(), '수정자': who }); }
    const L2 = statesOf_(sid), last = L2[L2.length - 1];
    if (last && last['날짜'] && String(date) < String(last['날짜']).slice(0, String(date).length)) fail('앞 기록(' + last['상태'] + ' ' + last['날짜'] + ')보다 늦은 날짜를 넣어 주세요.');
    if (last && last['상태'] === state) fail('지금도 「' + state + '」이에요.');
    tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': sid, '상태': state, '날짜': date, '메모': String(memo || '').trim().slice(0, 80), '수정일': now_(), '수정자': who });
    stuSyncState_(sid); stuFlag_(aid, sid, '원장이 ' + state + ' 기록(' + date + ')', who);
  } finally { lock.releaseLock(); }
  return tStuDetail(sess, aid, sid);
}
/* ---------- 원장: 소속 선생님 정보 고치기 (바로 반영 + 협회 확인 필요 표시) ---------- */
const TCH_KINDS_ = ['정식 교사', '초급 연수'];   /* 12-01 사용자: 중급 연수 → 정식 교사 */
const NONMEM_ = ['비회원', '외국인'];   /* 회원이 아닌 교사 (10-31). 관계자는 그대로 「외부인」. 셋 다 연회비 면제 · 회원 종류는 관리자만 바꿈 */
const KIND_ALL_ = ['확인 전'].concat(TCH_KINDS_, NONMEM_, ['외부인']);
function tchApply_(aid, aname, who, d, k) {
  const at = k == null ? '' : (k + 1) + '번째 줄' + (d.name ? '(' + String(d.name).trim() + ')' : '') + ': ';
  const tid = String(d.id || ''), T = tbl_('교사'), i = T.find('교사ID', tid); if (i < 0) fail(at + '선생님을 찾지 못했어요. 새로 고침해 주세요.');
  const cur = worksOf_(tid).find(w => w['학원ID'] === aid && !w['종료']); if (!cur) fail(at + '지금 이 학원에 소속된 선생님만 고칠 수 있어요.');
  const g = kk => String(T.get(i, kk) || '');
  const name = String(d.name || '').trim().slice(0, 20); if (!name) fail(at + '이름을 넣어 주세요.');
  const sex = String(d.sex || ''); if (['남', '여'].indexOf(sex) < 0) fail(at + '성별을 골라 주세요.');
  const phone = digits_(d.phone); if (!/^01\d{8,9}$/.test(phone)) fail(at + '휴대전화 번호를 확인해 주세요.');
  if (phone !== digits_(g('휴대전화')) && T.v.some((r, j) => j !== i && digits_(r[T.h.indexOf('휴대전화')]) === phone && r[T.h.indexOf('상태')] !== '탈퇴')) fail(at + '그 휴대전화 번호는 다른 회원이 쓰고 있어요.');
  const role = String(d.role == null ? '' : d.role); if (['원장', '강사', ''].indexOf(role) < 0) fail(at + '직급을 골라 주세요.');
  const inst = String(d.inst || ''); if (T_INSTS_.indexOf(inst) < 0) fail(at + '전공을 골라 주세요.');
  const ext = g('회원구분') === '외부인' || NONMEM_.indexOf(g('회원구분')) >= 0, kind = ext ? g('회원구분') : (String(d.kind || '') === '중급 연수' ? '정식 교사' : String(d.kind || '')); if (!ext && TCH_KINDS_.indexOf(kind) < 0) fail(at + '회원 구분을 골라 주세요.');   /* 비회원 · 외국인 · 외부인은 원장이 못 바꿈 */
  let cert = String(d.cert || '').trim().slice(0, 120);
  if (Array.isArray(d.certs)) { const seen = {}; cert = d.certs.filter(x => x && CERTS_.indexOf(x.n) >= 0 && !seen[x.n] && (seen[x.n] = 1)).sort((a, b) => CERTS_.indexOf(a.n) - CERTS_.indexOf(b.n)).map(x => x.n + (/^(19|20)\d{2}$/.test(String(x.y || '')) ? ' ' + x.y : '')).concat(String(d.certX || '').trim() ? [String(d.certX).trim().slice(0, 60)] : []).join(', '); }
  const start = String(d.start || '').trim(); if (start && !/^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/.test(start)) fail(at + '근무 시작 날짜를 골라 주세요.');
  const wst = ['근무', '휴직', '퇴직'].indexOf(d.state) >= 0 ? d.state : '근무', wat = String(d.stateAt || '').trim();
  if (wst !== '근무' && !/^\d{4}-\d{2}-\d{2}$/.test(wat)) fail(at + wst + ' 날짜를 골라 주세요.');
  if (wst !== '근무' && start && wat < start) fail(at + wst + ' 날짜가 근무 시작보다 빨라요.');
  if (wst === '퇴직' && d.me) fail(at + '원장님 본인의 퇴직은 「내 정보 › 소속 학원」에서 해 주세요.');
  const o = { '이름': name, '성별': sex, '휴대전화': phone, '전공': inst, '회원구분': kind, '본인자격': cert }, diff = [];
  Object.keys(o).forEach(kk => { const old = kk === '본인자격' ? (g('본인자격') || g('명단자격')) : g(kk); if (String(o[kk]) !== old) diff.push(kk + ' ' + (old || '없음') + ' → ' + (o[kk] || '없음')); else if (kk === '본인자격') delete o[kk]; });
  if (start !== String(cur['시작'] || '')) { const W = tbl_('근무'); W.set(W.find('근무ID', cur['근무ID']), { '시작': start, '수정일': now_(), '수정자': who }); diff.push('근무 시작 ' + (cur['시작'] || '없음') + ' → ' + (start || '없음')); }
  const oldSt = cur['상태'] === '휴직' ? '휴직' : '근무';
  if (wst === '휴직' && (oldSt !== '휴직' || wat !== String(cur['상태일'] || ''))) { const W = tbl_('근무'); W.set(W.find('근무ID', cur['근무ID']), { '상태': '휴직', '상태일': wat, '수정일': now_(), '수정자': who }); wevAdd_(cur, '휴직', wat, who); diff.push('휴직 ' + wat); }
  if (wst === '근무' && oldSt === '휴직') { const W = tbl_('근무'); W.set(W.find('근무ID', cur['근무ID']), { '상태': '', '상태일': '', '수정일': now_(), '수정자': who }); wevAdd_(cur, '복귀', Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'), who); diff.push('휴직 → 근무'); }
  if (wst === '퇴직') { workEnd_(tid, aid, wat, who); diff.push('퇴직 ' + wat); }
  if (!diff.length) return 0;
  const md = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd');
  T.set(i, Object.assign(o, { '확인': '확인 필요', '확인메모': [g('확인메모'), '원장이 고침(' + aname + ' ' + md + '): ' + diff.join(' · ')].filter(Boolean).join(' · ').slice(0, 500), '수정일': now_(), '수정자': who }));
  if ('휴대전화' in o) headPhoneSync_(tid, o['휴대전화'], who);
  log_(who, '교사', tid, '원장이 수정', diff.join(' · ').slice(0, 900));
  return 1;
}
function tTchSaves(sess, aid, rows) {
  const u = tsess_(sess), { A, i } = headOf_(u, aid), aname = A.get(i, '학원명'), who = stuWho_(u); rows = (rows || []).slice(0, 100);
  const lock = LockService.getScriptLock(); lock.waitLock(30000); let n = 0;
  try { rows.forEach((d, k) => { d = d || {}; d.me = d.id === u.tid; n += tchApply_(aid, aname, who, d, rows.length > 1 ? k : null); }); } finally { lock.releaseLock(); }
  const r = tAcad(sess, aid); r.saved = n; return r;
}
function wevAdd_(w, state, date, who) { tbl_('근무이력').append({ '이력ID': rid_('E'), '근무ID': w['근무ID'], '교사ID': w['교사ID'], '학원ID': w['학원ID'], '상태': state, '날짜': date, '수정일': now_(), '수정자': who }); }
/** 원장: 선생님 근무 기록 더하기 — 근무 시작(다시 근무) · 휴직 · 복귀 · 퇴직, 날짜 필수 */
function tTchEvent(sess, aid, tid, kind, date) {
  const u = tsess_(sess), { A, i } = headOf_(u, aid), aname = A.get(i, '학원명'), who = stuWho_(u);
  date = String(date || ''); if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) fail('날짜를 골라 주세요.');
  if (['근무', '휴직', '복귀', '퇴직'].indexOf(kind) < 0) fail('기록할 내용을 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const mine = worksOf_(tid).filter(w => w['학원ID'] === aid), cur = mine.find(w => !w['종료']);
    if (!mine.length) fail('이 학원 선생님이 아니에요.');
    const last = mine.map(w => String(w['종료'] || '')).sort().pop() || '';
    if (kind === '근무') {
      if (cur) fail('지금 근무 중이에요. 그만둔 뒤에 다시 근무를 기록할 수 있어요.');
      if (last && date <= last) fail('지난 퇴직(' + last + ')보다 뒤의 날짜를 골라 주세요.');
      const W = tbl_('근무'); W.append({ '근무ID': nextWid_(W), '교사ID': tid, '학원ID': aid, '시작': date, '종료': '', '주근무': worksOf_(tid).some(w => !w['종료']) ? '' : '예', '출처': '원장', '수정일': now_(), '수정자': who });
      syncAcads_(tid);
    } else {
      if (!cur) fail('지금 근무 중인 선생님이 아니에요.');
      if (cur['시작'] && date < cur['시작']) fail('근무 시작(' + cur['시작'] + ')보다 앞 날짜예요.');
      const hold = cur['상태'] === '휴직', W = tbl_('근무'), wi = W.find('근무ID', cur['근무ID']);
      if (kind === '휴직') { if (hold) fail('이미 휴직 중이에요.'); W.set(wi, { '상태': '휴직', '상태일': date, '수정일': now_(), '수정자': who }); wevAdd_(cur, '휴직', date, who); }
      if (kind === '복귀') { if (!hold) fail('휴직 중이 아니에요.'); if (cur['상태일'] && date < cur['상태일']) fail('휴직(' + cur['상태일'] + ')보다 뒤의 날짜를 골라 주세요.'); W.set(wi, { '상태': '', '상태일': '', '수정일': now_(), '수정자': who }); wevAdd_(cur, '복귀', date, who); }
      if (kind === '퇴직') { if (tid === u.tid) fail('원장님 본인의 퇴직은 「내 정보 › 소속 학원」에서 해 주세요.'); workEnd_(tid, aid, date, who); }
    }
    const T = tbl_('교사'), j = T.find('교사ID', tid), md = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd');
    if (j >= 0) T.set(j, { '확인': '확인 필요', '확인메모': [String(T.get(j, '확인메모') || ''), '원장이 근무 기록(' + aname + ' ' + kind + ' ' + date + ', ' + md + ')'].filter(Boolean).join(' · ').slice(0, 500) });
    log_(who, '근무', tid, '원장이 근무 기록', aid + ' ' + kind + ' ' + date);
  } finally { lock.releaseLock(); }
  return tAcad(sess, aid);
}
/** 원장: 지금 근무의 근무 시작 날짜 고치기 */
function tTchStart(sess, aid, tid, date) {
  const u = tsess_(sess), { A, i } = headOf_(u, aid), aname = A.get(i, '학원명'), who = stuWho_(u);
  date = String(date || ''); if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) fail('근무 시작 날짜를 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const mine = worksOf_(tid).filter(w => w['학원ID'] === aid), cur = mine.find(w => !w['종료']); if (!cur) fail('지금 근무 중인 선생님만 고칠 수 있어요.');
    const lastEnd = mine.filter(w => w['종료']).map(w => String(w['종료'])).sort().pop() || ''; if (lastEnd && date <= lastEnd) fail('지난 퇴직(' + lastEnd + ')보다 뒤의 날짜를 골라 주세요.');
    const firstEv = rowsOf_('근무이력').list.filter(e => e['근무ID'] === cur['근무ID']).map(e => String(e['날짜'])).sort()[0]; if (firstEv && date > firstEv) fail('휴직 · 복귀 기록(' + firstEv + ')보다 앞 날짜여야 해요.');
    const old = String(cur['시작'] || ''); if (old === date) return tAcad(sess, aid);
    const W = tbl_('근무'); W.set(W.find('근무ID', cur['근무ID']), { '시작': date, '수정일': now_(), '수정자': who });
    const T = tbl_('교사'), j = T.find('교사ID', tid), md = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd');
    if (j >= 0) T.set(j, { '확인': '확인 필요', '확인메모': [String(T.get(j, '확인메모') || ''), '원장이 근무 시작 고침(' + aname + ' ' + (old || '없음') + ' → ' + date + ', ' + md + ')'].filter(Boolean).join(' · ').slice(0, 500) });
    log_(who, '근무', tid, '원장이 근무 시작 고침', aid + ' ' + (old || '없음') + ' → ' + date);
  } finally { lock.releaseLock(); }
  return tAcad(sess, aid);
}
/** 원장: 한 선생님에게 학생 여러 명 배정 (그 날짜부터, 앞 담당은 전날까지) */
function tTchAssign(sess, aid, tid, sids, date) {
  const u = tsess_(sess); headOf_(u, aid); const who = stuWho_(u);
  if (!worksOf_(tid).some(w => w['학원ID'] === aid && !w['종료'])) fail('지금 이 학원에서 근무 중인 선생님만 배정할 수 있어요.');
  sids = (sids || []).map(String).filter((x, k, a) => x && a.indexOf(x) === k).slice(0, 200); if (!sids.length) fail('배정할 학생을 골라 주세요.');
  date = String(date || ''); if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) fail('담당 시작 날짜를 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000); let n = 0;
  try {
    sids.forEach(sid => { const { S2, i } = stuRow_(aid, sid); if (S2.get(i, '상태') === '퇴원') fail(S2.get(i, '이름') + ': 퇴원한 학생은 배정할 수 없어요.'); if (String(S2.get(i, '담당교사ID') || '') === tid) return; tutorSet_(aid, sid, tid, date, who, S2.get(i, '이름') + ': '); n++; });
  } finally { lock.releaseLock(); }
  const r = tAcad(sess, aid); r.assigned = n; return r;
}
function workEnd_(tid, aid, end, who) {
  const w = worksOf_(tid).find(x => x['학원ID'] === aid && !x['종료']); if (!w) fail('지금 이 학원에 소속된 선생님이 아니에요.');
  if (w['시작'] && end < w['시작']) fail('퇴직 날짜가 근무 시작(' + w['시작'] + ')보다 빨라요.');
  const W = tbl_('근무'); W.set(W.find('근무ID', w['근무ID']), { '종료': end, '주근무': '', '상태': '', '상태일': '', '수정일': now_(), '수정자': who });
  if (w['주근무'] === '예') { const nx = worksOf_(tid).find(x => !x['종료']); if (nx) { const W2 = tbl_('근무'); W2.set(W2.find('근무ID', nx['근무ID']), { '주근무': '예' }); } }
  syncAcads_(tid);
}
function tTchEnd(sess, aid, tid, end) {
  const u = tsess_(sess), { A, i } = headOf_(u, aid), aname = A.get(i, '학원명'), who = stuWho_(u);
  end = String(end || ''); if (!/^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/.test(end)) fail('퇴직 날짜를 골라 주세요.');
  if (tid === u.tid) fail('원장님 본인의 근무는 「내 정보 › 소속 학원」에서 끝내 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    workEnd_(tid, aid, end, who);
    const T = tbl_('교사'), j = T.find('교사ID', tid), md = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd');
    if (j >= 0) T.set(j, { '확인': '확인 필요', '확인메모': [String(T.get(j, '확인메모') || ''), '원장이 근무 끝냄(' + aname + ' ' + end + ', ' + md + ')'].filter(Boolean).join(' · ').slice(0, 500) });
    log_(who, '근무', tid, '원장이 근무 끝냄', aid + ' ' + end);
  } finally { lock.releaseLock(); }
  return tAcad(sess, aid);
}
/* 11-24 원장: 선생님 추가 (협회 명단에서 찾기 · 새 선생님) — 바로 반영 · 협회 「확인 필요」 */
function tTchFind(sess, aid, name, phone) {
  const u = tsess_(sess); headOf_(u, aid);
  name = String(name || '').trim().replace(/\s+/g, ' '); const ph = digits_(phone);
  if (name.length < 2 || !/^01\d{8,9}$/.test(ph)) fail('이름과 휴대전화를 넣어 주세요.');
  const T = tbl_('교사'), c = col_(T), an = acadNames_();
  const r = T.v.find(x => String(x[c['이름']] || '').trim() === name && digits_(x[c['휴대전화']]) === ph && String(x[c['상태']] || '') !== '탈퇴');
  if (!r) return { ok: true, none: true };
  const tid = String(r[c['교사ID']]), cur = worksOf_(tid).filter(w => !w['종료']);
  const joined = tchJoined_(tid);   /* 12-01 사용자: 선생님은 회원가입한 뒤에만 학원에 추가 */
  return { ok: true, t: { tid, joined, name: String(r[c['이름']]), role: String(r[c['직급']] || ''), inst: String(r[c['전공']] || ''), kind: String(r[c['회원구분']] || ''),
    acads: cur.map(w => an[w['학원ID']] || w['학원명']).filter(Boolean), here: cur.some(w => w['학원ID'] === aid), full: cur.length >= 3 } };
}
function tchJoined_(tid) { return tbl_('계정').v.some(r => String(r[1]) === String(tid) && String(r[4] || '') !== '탈퇴'); }
function tTchAdd(sess, aid, tid, date) {
  const u = tsess_(sess), { A, i } = headOf_(u, aid), aname = A.get(i, '학원명'), who = stuWho_(u);
  if (!tchJoined_(tid)) fail('아직 회원가입하지 않은 선생님이에요. 선생님이 먼저 회원가입한 뒤에 추가할 수 있어요.');
  date = String(date || ''); if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) fail('근무 시작 날짜를 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('교사'), j = T.find('교사ID', tid); if (j < 0) fail('선생님을 찾지 못했어요.');
    const cur = worksOf_(tid).filter(w => !w['종료']);
    if (cur.some(w => w['학원ID'] === aid)) fail('이미 우리 학원 선생님이에요.');
    if (cur.length >= 3) fail('이 선생님은 이미 소속 학원이 3곳이에요. 그만둔 곳을 먼저 끝내야 해요.');
    const W = tbl_('근무'); W.append({ '근무ID': nextWid_(W), '교사ID': tid, '학원ID': aid, '학원명': '', '시작': date, '종료': '', '주근무': cur.length ? '' : '예', '출처': '원장', '수정일': now_(), '수정자': who });
    syncAcads_(tid);
    const md = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd');
    T.set(j, { '확인': '확인 필요', '확인메모': [String(T.get(j, '확인메모') || ''), '원장이 근무 추가(' + aname + ' ' + date + ', ' + md + ')'].filter(Boolean).join(' · ').slice(0, 500) });
    log_(who, '근무', tid, '원장이 선생님 추가', aid + ' ' + date);
  } finally { lock.releaseLock(); }
  return tAcad(sess, aid);
}
function tTchNew(sess, aid, d) {
  fail('선생님은 회원가입한 뒤에 추가할 수 있어요. 선생님께 먼저 회원가입을 안내해 주세요.');   /* 12-01 사용자: 원장이 명단에 없는 새 선생님을 직접 넣는 것 막음 */
  const u = tsess_(sess), { A, i } = headOf_(u, aid), aname = A.get(i, '학원명'), who = stuWho_(u); d = d || {};
  const name = String(d.name || '').trim().replace(/\s+/g, ' ').slice(0, 20), ph = digits_(d.phone), sex = d.sex === '남' || d.sex === '여' ? d.sex : '', inst = String(d.inst || '').slice(0, 20), kind = String(d.kind || '').slice(0, 20);
  const date = String(d.date || '');
  if (name.length < 2) fail('이름을 넣어 주세요.'); if (!/^01\d{8,9}$/.test(ph)) fail('휴대전화를 확인해 주세요.'); if (!sex) fail('성별을 골라 주세요.'); if (!inst) fail('전공을 골라 주세요.'); if (!kind) fail('회원 구분을 골라 주세요.');
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) fail('근무 시작 날짜를 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000); let tid;
  try {
    const T = tbl_('교사'), c = col_(T);
    if (T.v.some(x => String(x[c['이름']] || '').trim() === name && digits_(x[c['휴대전화']]) === ph)) fail('이미 협회 명단에 있는 선생님이에요. 「협회 명단에서 찾기」로 추가해 주세요.');
    tid = mkTch_('교사회원', { '악기': inst, '성별': sex, '직급': '강사', '회원 구분': kind, '가입 종류': '원장이 추가(' + aname + ')', '_근무': [{ id: aid, start: date }] }, name, ph, '', 'head', who, '확인 필요');
    log_(who, '교사', tid, '원장이 새 선생님 추가', aid + ' ' + name + ' ' + date);
  } finally { lock.releaseLock(); }
  return tAcad(sess, aid);
}
function tStuStateDel(sess, aid, sid, hid) {
  const u = tsess_(sess); headOf_(u, aid); stuRow_(aid, sid); const who = stuWho_(u);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { T, list } = rowsOf_('재원이력'), r = list.find(x => x['이력ID'] === hid && x['학생ID'] === sid); if (!r) fail('그 기록을 찾지 못했어요.');
    if (statesOf_(sid).length <= 1) fail('마지막 하나는 지울 수 없어요. 날짜가 틀렸으면 다른 기록을 먼저 넣어 주세요.');
    T.sh.deleteRow(r._i + 2); stuSyncState_(sid); stuFlag_(aid, sid, '원장이 기록 지움(' + r['상태'] + ' ' + r['날짜'] + ')', who);
  } finally { lock.releaseLock(); }
  return tStuDetail(sess, aid, sid);
}
function tSaveStu(sess, aid, st) {
  const u = tsess_(sess); headOf_(u, aid); st = st || {};
  const name = String(st.name || '').trim().slice(0, 20); if (!name) fail('학생 이름을 넣어 주세요.');
  const birth = digits_(st.birth).slice(0, 4); if (birth && !/^(19|20)\d{2}$/.test(birth)) fail('출생연도는 4자리로 넣어 주세요.');
  const start = String(st.start || '').trim(); if (!stuStartOk_(start, (() => { if (!st.id) return ''; const S0 = tbl_('학생'), j = S0.find('학생ID', st.id); return j >= 0 ? S0.get(j, '시작월') : ''; })())) fail('재원 시작은 2024-03-02 처럼 넣어 주세요.');
  const inst = INSTS_.indexOf(st.inst) >= 0 ? st.inst : ''; const state = st.state === '퇴원' ? '퇴원' : '재원';
  const mine = tAcad(sess, aid).teachers.map(t => t.id), tid = mine.indexOf(st.tid) >= 0 ? st.tid : '';
  const T = tbl_('교사'), ti = T.find('교사ID', u.tid), who = (ti >= 0 ? T.get(ti, '이름') : u.email) + ' (원장)';
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const S2 = tbl_('학생'), o = { '이름': name, '출생연도': birth, '전공': inst, '시작월': start, '상태': state, '담당교사ID': tid };
    if (st.id) {
      const i = S2.find('학생ID', st.id); if (i < 0 || S2.get(i, '학원ID') !== aid) fail('그 학생을 찾지 못했어요.');
      const diff = Object.keys(o).filter(k => String(o[k]) !== String(S2.get(i, k) || '')).map(k => k + ' ' + (S2.get(i, k) || '없음') + ' → ' + (o[k] || '없음'));
      if (!diff.length) return tAcad(sess, aid);
      S2.set(i, Object.assign(o, { '확인': '확인 필요', '확인메모': [String(S2.get(i, '확인메모') || ''), '원장이 바꿈: ' + diff.join(' · ')].filter(Boolean).join(' · ').slice(0, 500), '수정일': now_(), '수정자': who }));
      log_(u.email, '학생', st.id, '원장이 수정', diff.join(' · ').slice(0, 900));
    } else {
      limit_('sa:' + u.tid, 300, 3600, '학생을 많이 넣었어요. 잠시 뒤 다시 해 주세요.');
      const id = nextId_(S2, '학생ID', 'S');
      S2.append(Object.assign(o, { '학생ID': id, '학원ID': aid, '원래이름': name, '확인': '확인 필요', '확인메모': '원장이 추가', '원본': '원장 추가', '수정일': now_(), '수정자': who }));
      log_(u.email, '학생', id, '원장이 추가', name);
    }
  } finally { lock.releaseLock(); }
  return tAcad(sess, aid);
}

/* ---------- 회원 사진 (10-28) ---------- */
function photoOf_(tid) { const P = tbl_('사진'), i = P.find('교사ID', tid); return i >= 0 ? String(P.get(i, '사진') || '') : ''; }
function tSavePhoto(sess, data) {
  const u = tsess_(sess); data = String(data || '');
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data)) fail('사진을 다시 골라 주세요.');
  if (data.length > 48000) fail('사진이 너무 커요. 다른 사진을 골라 주세요.');
  limit_('ph:' + u.tid, 20, 3600, '사진을 여러 번 바꿨어요. 잠시 뒤 다시 해 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { const P = tbl_('사진'), i = P.find('교사ID', u.tid), row = { '교사ID': u.tid, '사진': data, '수정일': now_() }; if (i < 0) P.append(row); else P.set(i, row); log_(u.email, '사진', u.tid, '선생님이 사진 넣음', ''); }
  finally { lock.releaseLock(); }
  return tMe(sess);
}
function photoGet(who, tid) { return { photo: photoOf_(tid) }; }
function photoDel(who, tid) { const P = tbl_('사진'), i = P.find('교사ID', tid); if (i >= 0) P.sh.deleteRow(i + 2); log_(who.name, '사진', tid, '관리자가 사진 지움', ''); return { photo: '' }; }
/** 내 정보: 기본 정보 고치기 (10-28). 바로 바꾸고, 바뀐 칸은 「확인 필요 · 내 정보에서 바꿈」으로 협회가 확인 */
/** 선생님이 직접 「이름 클래스」를 만듦 (11-01). 승인 없이 바로 대표 · 학생 1명 이상이어야 행사 명단에 나감. 관리자에겐 「확인 필요」 */
function tClassCreate(sess) {
  const u = tsess_(sess); const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('교사'), i = T.find('교사ID', u.tid); if (i < 0) fail('명단에서 선생님을 찾지 못했어요.');
    const g = k => String(T.get(i, k) || '');
    if (g('회원구분') === '외부인') fail('관계자는 클래스를 만들 수 없어요.');
    if (g('상태') === '탈퇴') fail('탈퇴한 회원은 클래스를 만들 수 없어요.');
    const A = tbl_('학원');
    if (A.v.some((r, j) => A.get(j, '구분') === '클래스' && A.get(j, '원장교사ID') === u.tid && A.get(j, '상태') !== '탈퇴')) fail('이미 만든 클래스가 있어요. 「우리 학원 · 클래스」에서 관리해 주세요.');
    const taken = n => A.v.some((r, j) => normA_(A.get(j, '학원명')) === normA_(n));
    let name = g('이름').trim() + ' 클래스';
    if (taken(name) && g('구분글자')) name = g('이름').trim() + g('구분글자') + ' 클래스';   /* 동명이인: 김소연B 클래스 */
    if (taken(name)) fail('「' + name + '」이 이미 있어요. 협회에 문의해 주세요.');
    const cur = worksOf_(u.tid).filter(w => !w['종료']); if (cur.length >= 3) fail('소속은 3곳까지예요. 「내 정보 › 소속 학원」에서 끝난 곳을 정리해 주세요.');
    const id = nextId_(A, '학원ID', 'A'), ph = digits_(g('휴대전화')), stamp = now_(), who = g('이름') + ' (선생님)';
    A.append({ '학원ID': id, '학원명': name, '구분': '클래스', '상태': '운영', '원장교사ID': u.tid, '원장명': g('이름'), '교실대표번호': ph, '대표번호원장': ph ? '예' : '', '이메일': u.email || g('이메일'),
      '교습과목': INSTS_.indexOf(g('전공')) >= 0 ? g('전공') : '', '확인': '확인 필요', '확인메모': '선생님이 직접 만든 클래스 (' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd') + ')', '원본': '선생님이 만듦', '수정일': stamp, '수정자': who });
    const W = tbl_('근무');
    W.append({ '근무ID': nextWid_(W), '교사ID': u.tid, '학원ID': id, '학원명': '', '시작': Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'), '종료': '', '주근무': cur.length ? '' : '예', '출처': '선생님', '수정일': stamp, '수정자': who });
    syncAcads_(u.tid); classAddrSync_(u.tid);
    log_(u.email, '학원', id, '선생님이 클래스 만듦', name);
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
function tSaveInfo(sess, d) {
  const u = tsess_(sess); d = d || {};
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('교사'), i = T.find('교사ID', u.tid); if (i < 0) fail('명단에서 선생님을 찾지 못했어요.');
    const g = k => String(T.get(i, k) || ''), ext = g('회원구분') === '외부인';
    const name = String(d.name || '').trim().slice(0, 20), phone = digits_(d.phone);
    if (!name) fail('이름을 넣어 주세요.'); if (!/^01\d{8,9}$/.test(phone)) fail('휴대전화 번호를 확인해 주세요.');
    if (phone !== digits_(g('휴대전화')) && T.v.some((r, j) => j !== i && digits_(r[T.h.indexOf('휴대전화')]) === phone && r[T.h.indexOf('상태')] !== '탈퇴')) fail('그 휴대전화 번호는 다른 회원이 쓰고 있어요. 「문의 · 요청」으로 알려 주세요.');
    if (['남', '여'].indexOf(d.sex) < 0) fail('성별을 골라 주세요.');
    const upd = { '이름': name, '휴대전화': phone, '성별': d.sex }, diff = [];
    const inst = T_INSTS_.indexOf(d.inst) >= 0 ? d.inst : ''; if (!ext && !inst) fail('악기를 골라 주세요.'); upd['전공'] = inst;
    if (!ext) {
      if (NONMEM_.indexOf(g('회원구분')) < 0) {   /* 비회원 · 외국인은 회원 종류를 관리자만 바꿈 */
        if (['교사회원', '연수교사회원'].indexOf(d.type) < 0) fail('회원 종류를 골라 주세요.');
        upd['회원구분'] = d.type === '교사회원' || d.course === '중급' ? '정식 교사' : '초급 연수';
      }
      const certs = (d.certs || []).filter(x => CERTS_.indexOf(x.n) >= 0 && x.n !== '티처트레이너').map(x => { if (!/^(19|20)\d{2}$/.test(String(x.y))) fail(x.n + ' 취득 년도를 골라 주세요.'); return x.n + ' ' + x.y; });
      const tt = (g('본인자격').match(/티처트레이너[^,]*/) || [])[0] || (/티처트레이너/.test(g('명단자격')) ? '티처트레이너' : '');
      upd['본인자격'] = certs.concat(tt ? [tt.trim()] : []).join(', ');
    }
    const lab = { '이름': '이름', '휴대전화': '휴대전화', '전공': '악기', '회원구분': '회원 종류', '직급': '직급', '본인자격': '자격' };
    Object.keys(upd).forEach(k => { if (String(upd[k]) !== g(k)) diff.push(lab[k] + ' ' + (g(k) || '없음') + ' → ' + (upd[k] || '없음')); });
    if (!diff.length) return tMe(sess);
    upd['확인'] = '확인 필요'; upd['확인메모'] = [g('확인메모'), '내 정보에서 바꿈(' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd') + '): ' + diff.join(' · ')].filter(Boolean).join(' · ').slice(0, 500);
    upd['수정일'] = now_(); upd['수정자'] = name + ' (내 정보)';
    const oldPh = g('휴대전화');
    T.set(i, upd);
    log_(u.email, '교사', u.tid, '선생님이 기본 정보 수정', diff.join(' · ').slice(0, 900));
    if (upd['휴대전화'] !== oldPh) headPhoneSync_(u.tid, upd['휴대전화'], name + ' (내 정보)');
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
/** 내 정보: 정산 정보 · 집 주소 · 우편물 받을 주소를 따로 고침 (10-28). part = acct | home | mail */
function tSavePart(sess, part, d) {
  const u = tsess_(sess); d = d || {};
  const old = payRow_(u.tid) || {}, row = {}, T = tbl_('교사'), i = T.find('교사ID', u.tid);
  if (part === 'acct') {
    const bank = String(d.bank || '').trim().slice(0, 20), holder = String(d.holder || '').trim().slice(0, 20), acct = String(d.acct || '').replace(/[^\d-]/g, '');
    if (!bank || !holder) fail('은행과 예금주를 넣어 주세요.');
    if (acct && !/^[\d-]{8,20}$/.test(acct)) fail('계좌번호를 다시 확인해 주세요 (숫자 8~20자리).');
    if (!acct && !old['계좌번호']) fail('계좌번호를 넣어 주세요.');
    const eng = String(d.eng || '').trim().slice(0, 60); if (eng && !/^[A-Za-z .'-]+$/.test(eng)) fail('영문 이름은 영어로 넣어 주세요.');
    Object.assign(row, { '은행': bank, '예금주': holder }); if (acct) row['계좌번호'] = acct;
    if (i >= 0) T.set(i, { '영문이름': eng });
  } else if (part === 'home') {
    const haddr = String(d.haddr || '').trim().slice(0, 120); if (!haddr) fail('집 주소를 넣어 주세요. 「주소 검색」을 눌러요.');
    Object.assign(row, { '집우편번호': digits_(d.hzip).slice(0, 5), '집주소': haddr, '집상세주소': String(d.haddr2 || '').trim().slice(0, 80) });
  } else if (part === 'mail') {
    const same = d.same === true;
    const zip = same ? old['집우편번호'] : digits_(d.zip).slice(0, 5), addr = same ? old['집주소'] : String(d.addr || '').trim().slice(0, 120), addr2 = same ? old['집상세주소'] : String(d.addr2 || '').trim().slice(0, 80);
    if (!addr) fail(same ? '집 주소를 먼저 넣어 주세요.' : '우편물 받을 주소를 넣어 주세요. 「주소 검색」을 눌러요.');
    Object.assign(row, { '우편번호': zip || '', '주소': addr, '상세주소': addr2 || '' });
  } else fail('고칠 곳을 알 수 없어요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const P = payTbl_(), j = P.find('교사ID', u.tid); row['수정일'] = now_();
    if (j < 0) P.append(Object.assign({ '교사ID': u.tid, '이메일': u.email }, row)); else P.set(j, row);
    log_(u.email, '정산', u.tid, '선생님이 수정', { acct: '계좌 · 영문 이름', home: '집 주소', mail: '우편물 받을 주소' }[part]);
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
/* ---------- 12-12 사용자: 포스터 추가 발송 신청 ----------
 * 우편물 발송(인쇄행사) 중 상태가 「끝」이 아니고 메모에 「포스터 신청」이 있는 행사(가장 나중 것)로 받음. 마감 = 메모의 「마감 2026-12-15」(그날 밤까지).
 * 신청 = 인쇄요청 표 「포스터」 장수(공문 장수는 그대로) · 받을 주소를 고치면 회원 정보 「우편물 받을 주소」(정산 표)도 같이 바꿈. 관리자는 우편물 발송 화면에서 장수 · 주소를 그대로 봄 */
function posterEv_() {
  const L = prtEvs_().filter(e => e.state !== '끝' && /포스터\s*신청/.test(String(e.memo || ''))), e = L[L.length - 1]; if (!e) return null;
  const m = String(e.memo || '').match(/마감\s*(?:(\d{4})\s*[-.\/년]\s*)?(\d{1,2})\s*[-.\/월]\s*(\d{1,2})/);
  const due = m ? (m[1] || now_().slice(0, 4)) + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
  return { id: e.id, name: e.name, due, closed: !!due && now_().slice(0, 10) > due };
}
function tPoster(sess) {
  const u = tsess_(sess), ev = posterEv_(), p = payRow_(u.tid) || {}, T = tbl_('교사'), i = T.find('교사ID', u.tid), c = col_(T), r = i >= 0 ? T.rowObj(i) : [], an = acadNames_();
  const g = k => (r && c[k] != null ? r[c[k]] : '') || '', q = ev ? (prtReqs_(ev.id)[u.tid] || null) : null;
  return { ev, me: { name: g('이름'), acads: [g('학원1'), g('학원2'), g('학원3')].filter(Boolean).map(id => an[id] || id) },
    addr: { zip: String(p['우편번호'] || ''), addr: String(p['주소'] || ''), addr2: String(p['상세주소'] || '') }, req: q && q.p ? { n: q.p, memo: String(q.m || '') } : null };
}
function tPosterSave(sess, d) {
  const u = tsess_(sess); d = d || {}; const ev = posterEv_();
  if (!ev) fail('지금은 포스터 신청을 받지 않아요.'); if (ev.closed) fail('포스터 신청이 마감됐어요 (' + ev.due + ').');
  const n = Math.round(+d.n || 0); if (n < 1 || n > 10) fail('받을 장수를 골라 주세요.');
  const zip = digits_(d.zip).slice(0, 5), addr = String(d.addr || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120), addr2 = String(d.addr2 || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80);
  if (!addr) fail('받을 주소를 넣어 주세요. 「주소 검색」을 눌러요.');
  const memo = String(d.memo || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const old = payRow_(u.tid) || {};
    if (String(old['우편번호'] || '') !== zip || String(old['주소'] || '') !== addr || String(old['상세주소'] || '') !== addr2) {
      const P = payTbl_(), j = P.find('교사ID', u.tid), row = { '우편번호': zip, '주소': addr, '상세주소': addr2, '수정일': now_() };
      if (j < 0) P.append(Object.assign({ '교사ID': u.tid, '이메일': u.email }, row)); else P.set(j, row);
      log_(u.email, '정산', u.tid, '선생님이 수정', '우편물 받을 주소 (포스터 신청)');
    }
    const R = tbl_('인쇄요청'), c = col_(R), k = R.v.findIndex(r => r[c['행사ID']] === ev.id && r[c['교사ID']] === u.tid);
    const o = { '행사ID': ev.id, '교사ID': u.tid, '포스터': n, '메모': memo ? '선생님: ' + memo : '선생님 신청', '수정일': now_(), '수정자': '선생님' };
    if (k >= 0) R.set(k, o); else R.append(Object.assign({ '공문': 0 }, o));
    log_(u.email, '인쇄요청', ev.id, '포스터 신청', n + '장');
  } finally { lock.releaseLock(); }
  return tPoster(sess);
}
/* ---------- 교사자격증 정보 기입 (2027-01-03 사용자: 구글폼 대신 회원이 로그인해서 제출) ---------- */
const CERT_LV = ['초급', '중급'];
function certObj_(T, r) { const o = {}; T.h.forEach((h, j) => o[h] = r[j]); return o; }
function tCert(sess) {
  const u = tsess_(sess), T = tbl_('교사'), i = T.find('교사ID', u.tid), C = tbl_('자격증신청');
  if (i < 0) fail('회원 정보를 찾지 못했어요. 협회에 문의해 주세요.');
  return { me: { name: T.get(i, '이름'), eng: T.get(i, '영문이름') || '', inst: T.get(i, '전공') || '' },
    list: C.v.map(r => certObj_(C, r)).filter(o => o['교사ID'] === u.tid && o['상태'] !== '취소').reverse().map(o => ({ id: o['신청ID'], at: o['신청일'], eng: o['영문이름'], inst: o['악기'], lv: o['레벨'], date: o['발급날짜'], st: o['상태'] })) };
}
function tCertSave(sess, d) {
  const u = tsess_(sess); d = d || {};
  const one = (x, n) => String(x || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n), date = one(d.date, 10), eng = one(d.eng, 60), inst = one(d.inst, 20), lv = one(d.lv, 10), id = one(d.id, 20);
  const dm = date.match(/^(\d{4})-(\d{2})-(\d{2})$/), dd = dm && new Date(Date.UTC(+dm[1], +dm[2] - 1, +dm[3]));
  if (!dd || +dm[1] < 1950 || dd.toISOString().slice(0, 10) !== date) fail('오디션 · 자격증 발급 날짜를 확인해 주세요.');
  if (!/^[A-Za-z][A-Za-z .,'\-]*$/.test(eng)) fail('영문 성함을 영어로 넣어 주세요.');
  if (!inst) fail('자격증 받는 악기를 골라 주세요.');
  if (CERT_LV.indexOf(lv) < 0) fail('자격증 레벨을 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('교사'), i = T.find('교사ID', u.tid); if (i < 0) fail('회원 정보를 찾지 못했어요. 협회에 문의해 주세요.');
    const C = tbl_('자격증신청'), c = col_(C), o = { '이름': T.get(i, '이름'), '영문이름': eng, '악기': inst, '레벨': lv, '발급날짜': date, '수정일': now_() };
    if (C.v.some(r => r[c['교사ID']] === u.tid && r[c['상태']] !== '취소' && r[c['신청ID']] !== id && r[c['악기']] === inst && r[c['레벨']] === lv)) fail(inst + ' ' + lv + ' 정보는 이미 제출했어요.');
    let nid = id;
    if (id) {
      const k = C.find('신청ID', id); if (k < 0 || C.get(k, '교사ID') !== u.tid || C.get(k, '상태') === '취소') fail('제출한 정보를 찾지 못했어요.');
      if (C.get(k, '상태') === '완료') fail('이미 처리된 정보라 고칠 수 없어요. 협회에 문의해 주세요.');
      C.set(k, o);
    } else { nid = nextId_(C, '신청ID', 'C'); C.append(Object.assign({ '신청ID': nid, '신청일': now_(), '교사ID': u.tid, '상태': '접수' }, o)); }
    log_(u.email, '자격증신청', nid, id ? '선생님이 수정' : '제출', [inst, lv, date].join(' · '));
  } finally { lock.releaseLock(); }
  return tCert(sess);
}
function tCertCancel(sess, id) {
  const u = tsess_(sess), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const C = tbl_('자격증신청'), k = C.find('신청ID', id); if (k < 0 || C.get(k, '교사ID') !== u.tid) fail('제출한 정보를 찾지 못했어요.');
    if (C.get(k, '상태') !== '접수') fail('이미 처리된 정보라 취소할 수 없어요. 협회에 문의해 주세요.');
    C.set(k, { '상태': '취소', '수정일': now_() }); log_(u.email, '자격증신청', id, '선생님이 취소', '');
  } finally { lock.releaseLock(); }
  return tCert(sess);
}
function certList(who) {
  const C = tbl_('자격증신청'), T = tbl_('교사'), c = col_(T), an = acadNames_(), by = {}; T.v.forEach(r => by[r[c['교사ID']]] = r);
  return { list: C.v.map(r => certObj_(C, r)).filter(o => o['신청ID'] && o['상태'] !== '취소').reverse().map(o => { const t = by[o['교사ID']], a = t && t[c['학원1']]; return Object.assign(o, { '학원': a ? (an[a] || a) : '' }); }) };
}
function certSet(who, id, st) {
  if (['접수', '완료'].indexOf(st) < 0) fail('상태를 확인해 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const C = tbl_('자격증신청'), k = C.find('신청ID', id); if (k < 0 || C.get(k, '상태') === '취소') fail('그 정보를 찾지 못했어요. 새로 불러와 주세요.');
    C.set(k, { '상태': st, '처리일': st === '완료' ? now_() : '', '처리자': st === '완료' ? who.name : '' }); log_(who.name, '자격증신청', id, st, C.get(k, '이름'));
  } finally { lock.releaseLock(); }
  return certList(who);
}
function tPosterCancel(sess) {
  const u = tsess_(sess), ev = posterEv_(); if (!ev) fail('지금은 포스터 신청을 받지 않아요.'); if (ev.closed) fail('포스터 신청이 마감돼 취소할 수 없어요. 협회에 알려 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const R = tbl_('인쇄요청'), c = col_(R), k = R.v.findIndex(r => r[c['행사ID']] === ev.id && r[c['교사ID']] === u.tid);
    if (k >= 0) { if (+R.v[k][c['공문']] > 0) R.set(k, { '포스터': 0, '메모': '', '수정일': now_(), '수정자': '선생님' }); else { R.sh.deleteRow(k + 2); R.v.splice(k, 1); } }
    log_(u.email, '인쇄요청', ev.id, '포스터 신청 취소', '');
  } finally { lock.releaseLock(); }
  return tPoster(sess);
}
/** 주민등록번호 — 관리자가 「강사료 대상」으로 표시한 선생님만 (강사료 원천징수용). 암호화해서 정산 파일에만 */
/** 주민등록번호 검사 → 암호화 줄 (가입 때 · 내 정보 공통) */
function rrnRow_(rrn, agree) {
  if (!agree) fail('주민등록번호를 넣으려면 고유식별정보 처리 안내를 읽고 동의에 체크해 주세요.');
  const v = String(rrn || '').replace(/\s/g, ''); const m = v.match(/^(\d{2})(\d{2})(\d{2})-?([1-8])(\d{6})$/);
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) fail('주민등록번호 13자리를 확인해 주세요.');
  const plain = m[1] + m[2] + m[3] + '-' + m[4] + m[5];
  return { '주민번호암호': enc_(plain), '주민번호표시': plain.slice(0, 8) + '******', '주민번호동의일': now_() };
}
/** 내 정보: 강사료 소득 구분 스스로 신고 (11-03) — 교수 = 기타소득 8.8%, 아니면 사업소득 3.3% */
function tSaveInc(sess, prof) {
  const u = tsess_(sess); const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { const P = payTbl_(), j = P.find('교사ID', u.tid), row = { '소득구분': prof ? '기타소득' : '', '수정일': now_() };
    if (j < 0) P.append(Object.assign({ '교사ID': u.tid, '이메일': u.email }, row)); else P.set(j, row);
    log_(u.email, '정산', u.tid, '소득 구분', prof ? '교수 (기타소득 8.8%)' : '사업소득 3.3%'); } finally { lock.releaseLock(); }
  return tMe(sess);
}
function tSaveRrn(sess, rrn, agree) {
  const u = tsess_(sess);
  const T = tbl_('교사'), i = T.find('교사ID', u.tid); if (i < 0) fail('명단에서 선생님을 찾지 못했어요.');
  const rr = rrnRow_(rrn, agree);   /* 10-28: 강사료 대상이 아니어도 넣을 수 있음(선택) → 넣으면 강사료 대상 */
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const P = payTbl_(), j = P.find('교사ID', u.tid);
    const row = Object.assign({ '교사ID': u.tid, '수정일': now_() }, rr);
    if (j < 0) P.append(Object.assign({ '이메일': u.email }, row)); else P.set(j, row);
    if (T.get(i, '강사료대상') !== '예') T.set(i, { '강사료대상': '예' });
    log_(u.email, '정산', u.tid, '주민번호 등록', '선생님이 직접 (값은 기록하지 않음)');
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
/** 관리자: 정산 정보 전체 보기 — 열 때마다 기록 */
function payView(who, tid) {
  const p = payRow_(tid); if (!p) return { pay: null };
  let rrn = ''; if (p['주민번호암호']) { try { rrn = dec_(p['주민번호암호']); } catch (e) { rrn = '(풀 수 없음: ' + e.message + ')'; } }
  log_(who.name, '정산', tid, '관리자 열람', '계좌 · 주소' + (rrn ? ' · 주민번호' : ''));
  return { pay: { bank: p['은행'], acct: p['계좌번호'], holder: p['예금주'], zip: p['우편번호'], addr: p['주소'], addr2: p['상세주소'], hzip: p['집우편번호'], haddr: p['집주소'], haddr2: p['집상세주소'], rrn, rrnAt: p['주민번호동의일'], at: p['수정일'] } };
}

/* 관리자: 회원 주소 고치기 (11-13). 집 주소 · 우편물 주소만 (계좌 · 주민번호는 안 건드림). 값은 기록에 남기지 않음 */
function payAddrSet(who, tid, d) {
  d = d || {}; const T = tbl_('교사'), k = T.find('교사ID', tid); if (k < 0) fail('그 교사를 찾지 못했어요.');
  const s = (x, n) => String(x == null ? '' : x).replace(/[\r\n]+/g, ' ').trim().slice(0, n), z = x => s(x, 10).replace(/[^\d-]/g, '');
  const o = { '우편번호': z(d.zip), '주소': s(d.addr, 150), '상세주소': s(d.addr2, 100), '집우편번호': z(d.hzip), '집주소': s(d.haddr, 150), '집상세주소': s(d.haddr2, 100), '수정일': now_() };
  const lk = LockService.getScriptLock(); lk.waitLock(10000);
  try { const P = payTbl_(), j = P.find('교사ID', tid);
    if (j >= 0) P.set(j, o); else P.append(Object.assign({ '교사ID': tid, '이메일': String(T.v[k][col_(T)['이메일']] || '') }, o));
  } finally { lk.releaseLock(); }
  classAddrSync_(tid);
  log_(who.name, '정산', tid, '관리자 주소 고침', (o['집주소'] ? '집' : '') + (o['주소'] ? (o['집주소'] ? ' · ' : '') + '우편물' : ''));
  try { PropertiesService.getScriptProperties().setProperty('rosterDirty', '1'); } catch (e) {}
  return payView(who, tid);
}
/* ---------- 주민번호 암호화 ----------
 * 열쇠: 스크립트 속성 RRN_KEY (32바이트, 시트·깃허브에 없음). 열쇠를 잃으면 풀 수 없으니 관리자만 따로 보관.
 * 방식: HMAC-SHA256 을 키 스트림으로 쓰는 CTR 암호 + HMAC-SHA256 인증 태그 (encrypt-then-MAC). 저장 형식 v1.nonce.암호문.태그 (base64) */
function rrnKey_() {
  const P = PropertiesService.getScriptProperties(); let k = P.getProperty('RRN_KEY');
  if (!k) { k = Utilities.base64Encode(rand_(32)); P.setProperty('RRN_KEY', k); }
  return Utilities.base64Decode(k);
}
function rand_(n) { let out = []; while (out.length < n) out = out.concat(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random())); return out.slice(0, n); }
function hm_(key, bytes) { return Utilities.computeHmacSha256Signature(bytes, key); }
function sub_(key, label) { return hm_(key, Utilities.newBlob(label).getBytes()); }
function enc_(plain) {
  const K = rrnKey_(), ek = sub_(K, 'enc'), mk = sub_(K, 'mac'), nonce = rand_(16);
  const pt = Utilities.newBlob(plain).getBytes(), ct = [];
  for (let b = 0; b * 32 < pt.length; b++) { const ks = hm_(ek, nonce.concat([0, 0, 0, b])); for (let i = 0; i < 32 && b * 32 + i < pt.length; i++) ct.push(((pt[b * 32 + i] ^ ks[i]) << 24) >> 24); }
  const tag = hm_(mk, nonce.concat(ct)).slice(0, 16);
  return 'v1.' + Utilities.base64Encode(nonce) + '.' + Utilities.base64Encode(ct) + '.' + Utilities.base64Encode(tag);
}
function dec_(s) {
  const p = String(s).split('.'); if (p[0] !== 'v1' || p.length !== 4) throw new Error('형식이 달라요');
  const K = rrnKey_(), ek = sub_(K, 'enc'), mk = sub_(K, 'mac'), nonce = Utilities.base64Decode(p[1]), ct = Utilities.base64Decode(p[2]), tag = Utilities.base64Decode(p[3]);
  const t2 = hm_(mk, nonce.concat(ct)).slice(0, 16); let diff = 0; for (let i = 0; i < 16; i++) diff |= (t2[i] ^ tag[i]); if (diff) throw new Error('값이 바뀌었어요');
  const pt = [];
  for (let b = 0; b * 32 < ct.length; b++) { const ks = hm_(ek, nonce.concat([0, 0, 0, b])); for (let i = 0; i < 32 && b * 32 + i < ct.length; i++) pt.push(((ct[b * 32 + i] ^ ks[i]) << 24) >> 24); }
  return Utilities.newBlob(pt).getDataAsString();
}

/* ---------- 관리자: 승인 대기 ---------- */
function reqs(who) { const T = tbl_('요청'); return { h: T.h, rows: T.v.slice().reverse() }; }
function reqDo(who, id, act, memo, linkTid) {
  if (['승인', '반려', '처리', '연결'].indexOf(act) < 0) fail('처리 방법이 틀렸어요.');
  if (act === '반려' && !String(memo || '').trim()) fail('반려 사유를 적어 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let mailTo = '', subj = '', body = '';
  try {
    const R = tbl_('요청'), i = R.find('요청ID', id); if (i < 0) fail('요청을 찾지 못했어요.');
    const q = R.rowObj(i), c = col_(R), kind = q[c['종류']], email = q[c['이메일']], name = q[c['이름']];
    if (q[c['상태']] !== '대기') fail('이미 처리한 요청이에요.');
    const info = JSON.parse(q[c['내용']] || '{}'); const A = tbl_('계정'); const ai = A.v.findIndex(r => r[0] === email && (r[4] === '대기' || ((kind === '새 회원' || kind === '외부인') && r[4] === '사용' && q[c['교사ID']] && String(r[1]) === String(q[c['교사ID']]))));
    let tid = q[c['교사ID']];
    /* 12-01 사용자: 「연결」과 「승인」을 나눔 — 연결 = 이 가입을 명단의 기존 선생님 기록에 합치기만(요청은 대기 그대로 · 메일 없음), 승인은 따로 */
    if (act === '연결') {
      if (kind !== '새 회원' && kind !== '외부인') fail('새 회원 신청만 연결할 수 있어요.');
      if (/^연결 → /.test(String(q[c['메모']] || ''))) fail('이미 연결한 신청이에요.');
      const T = tbl_('교사'), lk = T.find('교사ID', linkTid); if (!linkTid || lk < 0) fail('연결할 선생님을 찾지 못했어요.');
      const pre = tid && T.find('교사ID', tid) >= 0 ? tid : '';
      if (pre && pre !== linkTid) { T.set(T.find('교사ID', pre), { '상태': '탈퇴', '확인': '확인', '확인메모': '중복 가입 → ' + linkTid + ' 로 합침', '수정일': now_(), '수정자': who.name });
        try { const P = payTbl_(), j = P.find('교사ID', pre); if (j >= 0 && P.find('교사ID', linkTid) < 0) P.set(j, { '교사ID': linkTid }); } catch (e) {} }
      T.set(T.find('교사ID', linkTid), { '이메일': email, '수정일': now_(), '수정자': who.name });
      if (ai >= 0) A.set(ai, { '교사ID': linkTid });
      try { const P = payTbl_(), j = P.find('교사ID', 'E:' + email); if (j >= 0) { if (P.find('교사ID', linkTid) < 0) P.set(j, { '교사ID': linkTid }); else P.sh.deleteRow(j + 2); } } catch (e) {}
      R.set(i, { '교사ID': linkTid, '메모': ('연결 → ' + linkTid + ' · ' + who.name + ' ' + now_()).slice(0, 400) });
      log_(who.name, '요청', id, kind + ' 연결', linkTid);
      return reqs(who);
    }
    if ((kind === '새 회원' || kind === '외부인') && act === '승인') {
      const ext = kind === '외부인';
      const T = tbl_('교사');
      const pre = q[c['교사ID']] && T.find('교사ID', q[c['교사ID']]) >= 0 ? q[c['교사ID']] : '';   /* 11-11부터는 가입 때 바로 열려 교사 기록이 이미 있음 → 확인만 */
      if (pre) { const k = T.find('교사ID', pre); tid = pre;
        if (linkTid && linkTid !== pre) { const lk = T.find('교사ID', linkTid); if (lk < 0) fail('연결할 교사 번호를 찾지 못했어요.');
          T.set(k, { '상태': '탈퇴', '확인': '확인', '확인메모': '중복 가입 → ' + linkTid + ' 로 합침', '수정일': now_(), '수정자': who.name });
          T.set(lk, { '이메일': email, '수정일': now_(), '수정자': who.name });
          const a2 = A.v.findIndex(r => r[0] === email && String(r[1]) === String(pre)); if (a2 >= 0) A.set(a2, { '교사ID': linkTid, '처리일': now_() });
          try { const P = payTbl_(), j = P.find('교사ID', pre); if (j >= 0 && P.find('교사ID', linkTid) < 0) P.set(j, { '교사ID': linkTid }); } catch (e) {}
          tid = linkTid; }
        else T.set(k, { '확인': '확인', '확인메모': '협회 확인 · ' + (info['가입 종류'] || kind), '수정일': now_(), '수정자': who.name });
        if (ai >= 0 && A.v[ai][4] === '대기') { A.set(ai, { '교사ID': tid, '상태': '사용', '처리일': now_() }); mailTo = email; subj = '[스즈키] 회원 가입이 승인됐어요'; body = '<p>' + esc_(name) + ' 님, 협회가 확인하고 승인했어요.</p><p>이제 가입할 때 만든 이메일과 비밀번호로 로그인할 수 있어요.</p>'; }   /* 12-01 연결 뒤 승인: 계정이 대기였으면 열어 줌 */
      } else {
      if (linkTid) { if (T.find('교사ID', linkTid) < 0) fail('연결할 교사 번호를 찾지 못했어요.'); tid = linkTid; T.set(T.find('교사ID', tid), { '이메일': email, '회원구분': info['회원 구분'] || '확인 전', '수정일': now_(), '수정자': who.name }); }
      else tid = mkTch_(kind, info, name, q[c['휴대전화']], email, id, who.name, '확인');
      if (ai >= 0) A.set(ai, { '교사ID': tid, '상태': '사용', '처리일': now_() });
      if (info['주민번호'] && tid) { const T3 = tbl_('교사'), k3 = T3.find('교사ID', tid); if (k3 >= 0) T3.set(k3, { '강사료대상': '예' }); }
      try { const P = payTbl_(), j = P.find('교사ID', 'E:' + email); if (j >= 0) { const old = P.find('교사ID', tid); if (old >= 0 && old !== j) P.sh.deleteRow(old + 2); const P2 = payTbl_(); P2.set(P2.find('교사ID', 'E:' + email), { '교사ID': tid }); } } catch (e) { console.warn('pay link', e); }
      mailTo = email; subj = '[스즈키] 회원 가입이 승인됐어요'; body = '<p>' + esc_(name) + ' 님, 협회가 확인하고 승인했어요.</p><p>이제 가입할 때 만든 이메일과 비밀번호로 로그인할 수 있어요.' + (ext ? ' 로그인한 뒤 「내 정보 › 강사료 정보」도 넣어 주세요.' : '') + '</p>';
      }
    } else if (kind === '이메일 확인' && act === '승인') {
      if (ai >= 0) A.set(ai, { '상태': '사용', '처리일': now_() });
      const T = tbl_('교사'), ti = T.find('교사ID', tid); if (ti >= 0) T.set(ti, { '이메일': email, '수정일': now_(), '수정자': who.name });
      mailTo = email; subj = '[스즈키] 계정이 열렸어요'; body = '<p>' + esc_(name) + ' 선생님, 협회가 새 이메일을 확인했어요.</p><p>이제 이 이메일과 비밀번호로 로그인할 수 있어요.</p>';
    } else if (act === '반려' && kind !== '정보 수정') {
      if (ai >= 0) A.set(ai, { '상태': '반려', '처리일': now_(), '메모': String(memo).slice(0, 400) });
      if (kind === '새 회원' || kind === '외부인') { try { const P = payTbl_(), j = P.find('교사ID', 'E:' + email); if (j >= 0) P.sh.deleteRow(j + 2); } catch (e) {} }
      if ((kind === '새 회원' || kind === '외부인') && q[c['교사ID']]) { const T = tbl_('교사'), k = T.find('교사ID', q[c['교사ID']]); if (k >= 0) T.set(k, { '상태': '탈퇴', '확인메모': '가입 반려 · ' + String(memo).slice(0, 100), '수정일': now_(), '수정자': who.name }); try { const P = payTbl_(), j = P.find('교사ID', q[c['교사ID']]); if (j >= 0) P.sh.deleteRow(j + 2); } catch (e) {} }   // 반려된 신청의 계좌·주소는 지움
      mailTo = email; subj = '[스즈키] 확인이 필요해요'; body = '<p>신청하신 내용을 승인하지 못했어요.</p><p><b>사유:</b><br>' + esc_(memo).replace(/\r?\n/g, '<br>') + '</p><p>다시 신청하거나 협회 카카오톡 채널로 문의해 주세요.</p>';
    }
    R.set(i, { '상태': act === '반려' ? '반려' : act === '처리' ? '처리' : '승인', '교사ID': tid || '', '처리일': now_(), '처리자': who.name, '메모': String(memo || '').slice(0, 400) });
    log_(who.name, '요청', id, kind + ' ' + act, String(memo || ''));
  } finally { lock.releaseLock(); }
  if (mailTo) { try { mail_(mailTo, subj, body); } catch (e) { console.warn('mail', e); } }
  return reqs(who);
}

/* ---------- 문의·요청 게시판 (10-28) ---------- */
/* 게시판 분류 (11-11 공통): 어디 › 종류. 캠프 게시판도 같은 「캠프 · 음악제」 종류를 씀 */
const B_TREE = [['회원 · 회비',['가입 · 로그인','내 정보 · 학원 정보 고치기','학생 · 교사 명단','회비 · 입금','질문']],['캠프 · 음악제',['접수가 안 돼요','방 요청','입금 · 취소 · 환불','앙상블 · 레슨 · 시간표','질문']],['졸업연주',['신청 · 접수','입금 · 취소','질문']],['교사연수',['신청 · 접수','입금 · 취소','질문']],['그 밖',['건의','질문']]], B_STATES = ['접수', '처리중', '완료'];
const bCatOk_ = c => B_TREE.some(([a, L]) => L.some(t => a + ' › ' + t === c));
function bText_(v, n) { return String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, n); }
function bObjs_() { const Q = tbl_('문의'), C = tbl_('댓글'); const o = (T, r) => { const x = {}; T.h.forEach((k, j) => x[k] = r[j]); return x; };
  const cm = {}; C.v.forEach(r => { const c = o(C, r); (cm[c['문의ID']] = cm[c['문의ID']] || []).push(c); });
  return Q.v.map(r => { const q = o(Q, r); q.comments = cm[q['문의ID']] || []; return q; }).sort((a, b) => String(b['작성일']).localeCompare(String(a['작성일']))); }
/** 글쓰기: 로그인했으면 그 회원으로, 아니면 이름 + 휴대전화 */
function bPost(sess, d) {
  d = d || {}; if (d.hp) fail('보내지 못했어요.');   /* 자동 등록 막기용 숨은 칸 */
  let u = null; if (sess) { try { u = tsess_(sess); } catch (e) { u = null; } }
  if (!u) fail('로그인한 뒤 남길 수 있어요. 계정이 없으면 회원가입을 먼저 해 주세요. 로그인이 안 되면 카카오톡 채널 「suzukimusickorea」로 알려 주세요.');   /* 11-11: 로그인한 사람만 (누가 썼는지 알 수 있게) */
  let tid = '', name, phone, email = '';
  if (u) { const T = tbl_('교사'), i = T.find('교사ID', u.tid); tid = u.tid; name = i >= 0 ? T.get(i, '이름') : ''; phone = i >= 0 ? T.get(i, '휴대전화') : ''; email = u.email; }
  else { name = bText_(d.name, 20); phone = digits_(d.phone); if (!name) fail('이름을 넣어 주세요.'); if (!/^01\d{8,9}$/.test(phone)) fail('휴대전화 번호를 확인해 주세요.'); }
  if (!bCatOk_(d.cat)) fail('어디 일인지 · 어떤 글인지 골라 주세요.');
  const cat = d.cat, title = bText_(d.title, 80), body = bText_(d.body, 2000);
  if (!title) fail('제목을 넣어 주세요.'); if (body.length < 2) fail('내용을 넣어 주세요.');
  limit_('bp:' + (phone || tid), 5, 3600, '한 시간에 5개까지 남길 수 있어요. 잠시 뒤 다시 해 주세요.');
  limit_('bp:all', 300, 3600, '지금 글이 많이 들어오고 있어요. 잠시 뒤 다시 해 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const Q = tbl_('문의'), id = 'Q' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10);
    Q.append({ '문의ID': id, '작성일': now_(), '교사ID': tid, '이름': name, '휴대전화': phone, '이메일': email, '분류': cat, '제목': title, '내용': body, '상태': '접수', '수정일': now_() });
    log_(name, '문의', id, '새 문의', cat + ' · ' + title.slice(0, 40) + (tid ? '' : ' (비로그인)'));
    return { id };
  } finally { lock.releaseLock(); }
}
/** 로그인한 회원: 내가 쓴 문의와 댓글 */
function bMine(sess) { const u = tsess_(sess); return { list: bObjs_().filter(q => q['교사ID'] === u.tid).map(q => ({ id: q['문의ID'], at: q['작성일'], cat: q['분류'], title: q['제목'], body: q['내용'], state: q['상태'], comments: q.comments.map(c => ({ at: c['작성일'], who: c['쓴사람'], name: c['쓴사람'] === '관리자' ? '협회' : c['이름'], text: c['내용'] })) })) }; }
function bAddComment_(qid, who, name, text) { const C = tbl_('댓글'); C.append({ '댓글ID': 'C' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10), '문의ID': qid, '작성일': now_(), '쓴사람': who, '이름': name, '내용': text }); }
function bReply(sess, qid, text) {
  const u = tsess_(sess); text = bText_(text, 1000); if (!text) fail('댓글을 넣어 주세요.');
  const Q = tbl_('문의'), i = Q.find('문의ID', qid); if (i < 0 || Q.get(i, '교사ID') !== u.tid) fail('그 문의를 찾지 못했어요.');
  limit_('bc:' + u.tid, 20, 3600, '댓글을 많이 남겼어요. 잠시 뒤 다시 해 주세요.');
  const T = tbl_('교사'), ti = T.find('교사ID', u.tid);
  bAddComment_(qid, '작성자', ti >= 0 ? T.get(ti, '이름') : u.email, text);
  if (Q.get(i, '상태') === '완료') Q.set(i, { '상태': '처리중', '수정일': now_() });   /* 끝난 문의에 다시 물으면 처리중으로 */
  return bMine(sess);
}
/** 관리자 */
/* ---------- 학생 입금 신고 (원장 → 관리자 입금일 확인) ---------- */
function payList(who) {
  const D = tbl_('연회비'), S2 = tbl_('학생'), sc = col_(S2), A = tbl_('학원'), ac = col_(A), sn = {}, an = {};
  S2.v.forEach(r => { sn[r[sc['학생ID']]] = { name: r[sc['이름']] + (r[sc['구분글자']] ? ' ' + r[sc['구분글자']] : ''), aid: r[sc['학원ID']] }; });
  A.v.forEach(r => { an[r[ac['학원ID']]] = r[ac['학원명']]; });
  const list = D.v.filter(r => r[0] === '학생' && r[12]).map(r => { const s = sn[r[1]] || {}; return { sid: r[1], name: s.name || r[1], aid: s.aid || '', acad: an[s.aid] || '', year: String(r[2]), paid: r[4], date: r[5], memo: r[7], st: r[11] || '', at: r[12], by: r[13], okAt: r[14], okBy: r[15] }; })
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { list, payN: list.filter(x => x.st === '신고').length };
}
function duesRow_(sid, year) { const D = tbl_('연회비'), i = D.v.findIndex(r => r[0] === '학생' && String(r[1]) === String(sid) && String(r[2]) === String(year)); if (i < 0) fail('신고를 찾지 못했어요. 새로 고쳐 주세요.'); return { D, i }; }
function payOk(who, sid, year, date, paid) {
  date = String(date || '').trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('확인한 입금일을 골라 주세요.');
  const amt = num_(paid); if (!(amt > 0) || amt > 5000000) fail('입금 금액을 확인해 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { D, i } = duesRow_(sid, year), old = D.v[i];
    D.set(i, { '납부': amt, '납부일': date, '확인': '확인', '확인일': now_(), '확인자': who.name, '수정일': now_(), '수정자': who.name });
    log_(who.name, '연회비', sid, '입금 확인', year + ' 신고 ' + old[4] + '원 ' + old[5] + ' → 확인 ' + amt + '원 ' + date);
  } finally { lock.releaseLock(); }
  return payList(who);
}
/** 관리자: 고른 신고를 신고한 날짜 · 금액 그대로 한꺼번에 입금 확인 (11-01) */
function payOkMany(who, keys) {
  keys = (keys || []).slice(0, 300); if (!keys.length) fail('확인할 신고를 골라 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000); let n = 0; const bad = [];
  try {
    const D = tbl_('연회비'), stamp = now_();
    keys.forEach(k => { const p = String(k).split('|'), i = D.v.findIndex(r => r[0] === '학생' && String(r[1]) === p[0] && String(r[2]) === p[1]); if (i < 0 || D.v[i][11] !== '신고') return;
      const amt = num_(D.v[i][4]), date = String(D.v[i][5] || ''); if (!(amt > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { bad.push(p[0]); return; }
      D.set(i, { '확인': '확인', '확인일': stamp, '확인자': who.name, '수정일': stamp, '수정자': who.name }); n++; });
    log_(who.name, '연회비', '-', '입금 확인 (한꺼번에)', n + '건' + (bad.length ? ' · 날짜/금액 없어 건너뜀 ' + bad.join(',') : ''));
  } finally { lock.releaseLock(); }
  return Object.assign(payList(who), { n, bad });
}
function payNo(who, sid, year, why) {
  why = String(why || '').trim().slice(0, 100); if (!why) fail('반려 사유를 넣어 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { D, i } = duesRow_(sid, year);
    D.set(i, { '확인': '반려', '확인일': now_(), '확인자': who.name, '메모': ('반려: ' + why + ' · ' + String(D.v[i][7] || '')).slice(0, 200), '수정일': now_(), '수정자': who.name });
    log_(who.name, '연회비', sid, '입금 반려', year + ' ' + why);
  } finally { lock.releaseLock(); }
  return payList(who);
}
/* 캠프 「게시판」(캠프 접수 DB 「문의」 탭)도 이 게시판에서 함께 봄 (11-02). 문의ID = 「C:번호」.
   캠프 상태 미해결 · 해결 중 · 해결 ↔ 여기 접수 · 처리중 · 완료. 캠프는 답이 한 칸이라 댓글을 달면 답을 바꿔 씀(캠프 화면 「내가 올린 글」에 보임). */
const CQ_ST = { '미해결': '접수', '해결 중': '처리중', '해결': '완료' }, CQ_BACK = { '접수': '미해결', '처리중': '해결 중', '완료': '해결' };
function campQSheet_() { const id = settings_()['캠프 시트']; if (!id) return null; const sh = SpreadsheetApp.openById(id).getSheetByName('문의'); return sh || null; }
function campQs_() {
  const sh = campQSheet_(); if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getDataRange().getDisplayValues(), h = v.shift().map(String), g = (r, k) => { const j = h.indexOf(k); return j >= 0 ? String(r[j] || '') : ''; };
  return v.filter(r => g(r, '번호')).map(r => { const st = CQ_ST[g(r, '상태') || '미해결'] || '접수', rep = g(r, '답변'), where = g(r, '화면'), txt = g(r, '내용');
    return { '문의ID': 'C:' + g(r, '번호'), camp: 1, '작성일': g(r, '일시'), '교사ID': g(r, '교사ID'), '이름': g(r, '이름'), '휴대전화': '', p4: g(r, '연락처 뒤4자리'), acad: g(r, '학원'), pic: g(r, '사진'),
      '분류': '캠프 · 음악제 › ' + (where || '기타'), '제목': txt.split('\n')[0].slice(0, 60), '내용': txt, '상태': st, '처리일': g(r, '처리일'), '처리자': g(r, '처리자'),
      comments: rep ? [{ '쓴사람': '관리자', '이름': g(r, '처리자'), '작성일': g(r, '처리일'), '내용': rep }] : [] }; }); }
function campQSet_(who, qid, state, reply) {
  const no = String(qid).slice(2), sh = campQSheet_(); if (!sh) fail('캠프 접수 시트가 연결돼 있지 않아요 (설정 「캠프 시트」).');
  const v = sh.getDataRange().getValues(), h = v[0].map(String), ni = h.indexOf('번호'), r = v.findIndex((x, i) => i > 0 && String(x[ni]) === no); if (r < 1) fail('그 캠프 글을 찾지 못했어요.');
  const set = (k, val) => { const j = h.indexOf(k); if (j >= 0) sh.getRange(r + 1, j + 1).setValue(val); };
  if (state) set('상태', CQ_BACK[state]); if (reply != null) set('답변', reply);
  set('처리자', who.name); set('처리일', (CQ_BACK[state] || String(v[r][h.indexOf('상태')])) === '미해결' ? '' : Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'));
  log_(who.name, '문의', qid, state ? '상태' : '캠프 답', state || String(reply).slice(0, 60));
}
/* 캠프 글에 답하면 그 글을 쓴 회원(교사ID)에게 메일 (11-11). 교사ID 없는 예전 글 · 비회원은 안 보냄 */
function campQMail_(qid, text) {
  try { const q = campQs_().find(x => x['문의ID'] === qid); if (!q || !q['교사ID']) return;
    const a = acctAll_().find(x => String(x.tid) === String(q['교사ID']) && x.state === '사용'); if (!a || !a.email) return;
    mail_(a.email, '[스즈키 캠프] 남기신 글에 답이 달렸어요', '<p>캠프 화면에 남기신 글(' + esc_(q['분류']) + ')에 협회가 답을 남겼어요.</p><blockquote>' + esc_(text).replace(/\n/g, '<br>') + '</blockquote><p>캠프 화면 「내가 올린 글」에서 볼 수 있어요.</p>');
  } catch (e) {} }
function bList(who) { let all = bObjs_(), warn = ''; try { all = all.concat(campQs_()); } catch (e) { warn = '캠프 글을 읽지 못했어요: ' + e.message; }
  all.sort((a, b) => String(b['작성일']).localeCompare(String(a['작성일']))); return { list: all, warn }; }
function bSet(who, qid, state) {
  if (B_STATES.indexOf(state) < 0) fail('상태를 골라 주세요.');
  if (/^C:/.test(qid)) { const lk = LockService.getScriptLock(); lk.waitLock(20000); try { campQSet_(who, qid, state, null); } finally { lk.releaseLock(); } return bList(who); }
  const Q = tbl_('문의'), i = Q.find('문의ID', qid); if (i < 0) fail('그 문의를 찾지 못했어요.');
  Q.set(i, { '상태': state, '처리일': state === '완료' ? now_() : Q.get(i, '처리일'), '처리자': who.name, '수정일': now_() });
  log_(who.name, '문의', qid, '상태', state);
  return bList(who);
}
/* 관리자: 잘못 고른 분류 바꾸기 (11-11). 캠프 글은 캠프 종류 안에서만 (캠프 시트 「화면」 칸) */
function bCat(who, qid, cat) {
  if (!bCatOk_(cat)) fail('분류를 골라 주세요.');
  if (/^C:/.test(qid)) { const pre = '캠프 · 음악제 › '; if (cat.indexOf(pre) !== 0) fail('캠프 글은 캠프 · 음악제 종류 안에서만 바꿀 수 있어요.');
    const sh = campQSheet_(); if (!sh) fail('캠프 시트가 연결돼 있지 않아요.'); const v = sh.getDataRange().getValues(), h = v[0].map(String), ni = h.indexOf('번호'), wi = h.indexOf('화면'), r = v.findIndex((x, i) => i > 0 && String(x[ni]) === qid.slice(2)); if (r < 1 || wi < 0) fail('그 캠프 글을 찾지 못했어요.');
    sh.getRange(r + 1, wi + 1).setValue(cat.slice(pre.length)); }
  else { const Q = tbl_('문의'), i = Q.find('문의ID', qid); if (i < 0) fail('그 문의를 찾지 못했어요.'); Q.set(i, { '분류': cat, '수정일': now_() }); }
  log_(who.name, '문의', qid, '분류', cat); return bList(who);
}
function bComment(who, qid, text) {
  text = bText_(text, 1000); if (!text) fail('댓글을 넣어 주세요.');
  if (/^C:/.test(qid)) { const lk = LockService.getScriptLock(); lk.waitLock(20000); try { const cur = (campQs_().find(x => x['문의ID'] === qid) || {})['상태']; campQSet_(who, qid, cur === '접수' ? '처리중' : '', text); campQMail_(qid, text); } finally { lk.releaseLock(); } return bList(who); }
  const Q = tbl_('문의'), i = Q.find('문의ID', qid); if (i < 0) fail('그 문의를 찾지 못했어요.');
  bAddComment_(qid, '관리자', who.name, text);
  if (Q.get(i, '상태') === '접수') Q.set(i, { '상태': '처리중', '처리자': who.name, '수정일': now_() });
  const em = Q.get(i, '이메일');
  if (em) { try { mail_(em, '[스즈키] 문의에 답이 달렸어요', '<p>「' + esc_(Q.get(i, '제목')) + '」 문의에 협회가 답을 남겼어요.</p><blockquote>' + esc_(text).replace(/\n/g, '<br>') + '</blockquote><p>로그인해서 오른쪽 위 「내 문의」에서 볼 수 있어요.</p>'); } catch (e) {} }
  log_(who.name, '문의', qid, '댓글', text.slice(0, 60));
  return bList(who);
}

/* ---------- 소속 학원 이력 ---------- */
function workObjs_() { const W = tbl_('근무'); return { W, list: W.v.map((r, i) => { const o = { _i: i }; W.h.forEach((k, j) => o[k] = r[j]); return o; }) }; }
/** 그 선생님의 근무 줄. 근무 탭에 없고 교사 탭에 학원1~3만 있으면(예전 불러오기) 그 자리에서 만들어 둠 */
function worksOf_(tid) {
  let { list } = workObjs_(); let mine = list.filter(w => w['교사ID'] === tid);
  if (!mine.length) { const T = tbl_('교사'), i = T.find('교사ID', tid); if (i >= 0) { const W = tbl_('근무'); ['학원1', '학원2', '학원3'].map(k => T.get(i, k)).filter(Boolean).forEach((a, k) => W.append({ '근무ID': nextWid_(W), '교사ID': tid, '학원ID': a, '시작': '', '종료': '', '주근무': k === 0 ? '예' : '', '출처': '원본', '수정일': now_(), '수정자': '자동' })); mine = workObjs_().list.filter(w => w['교사ID'] === tid); } }
  return mine.sort((a, b) => (a['종료'] ? 1 : 0) - (b['종료'] ? 1 : 0) || (b['주근무'] === '예') - (a['주근무'] === '예') || String(b['시작']).localeCompare(String(a['시작'])));
}
function nextWid_(W) { let m = 0; W.v.forEach(r => { const n = +String(r[0]).replace(/\D/g, '') || 0; if (n > m) m = n; }); return 'W' + String(m + 1).padStart(5, '0'); }
/** 현재 소속 학원(종료 없음)로 교사 탭 학원1~3을 맞춤 (주 소속가 학원1) */
function syncAcads_(tid) {
  const cur = workObjs_().list.filter(w => w['교사ID'] === tid && !w['종료'] && w['학원ID']).sort((a, b) => (b['주근무'] === '예') - (a['주근무'] === '예') || String(a['시작']).localeCompare(String(b['시작'])));
  const T = tbl_('교사'), i = T.find('교사ID', tid); if (i < 0) return;
  T.set(i, { '학원1': (cur[0] || {})['학원ID'] || '', '학원2': (cur[1] || {})['학원ID'] || '', '학원3': (cur[2] || {})['학원ID'] || '' });
  try { roleSyncAll_(); } catch (e) { }
}
/** 가입 때: 원본에서 온 현재 근무 줄(시작 없음)은 지우고, 선생님이 넣은 소속 학원로 새로 씀. 지난 근무(종료 있음)는 그대로 */
function setWorksAtSignup_(tid, works, by) {
  let { W, list } = workObjs_();
  list.filter(w => w['교사ID'] === tid && !w['종료']).map(w => w._i).sort((a, b) => b - a).forEach(i => W.sh.deleteRow(i + 2));
  W = tbl_('근무');
  (works || []).forEach((w, k) => W.append({ '근무ID': nextWid_(W), '교사ID': tid, '학원ID': w.id || '', '학원명': w.id ? '' : w.text, '시작': w.start, '종료': '', '주근무': k === 0 ? '예' : '', '출처': '선생님', '수정일': now_(), '수정자': by }));
  syncAcads_(tid);
}
function ym_(y, m) { y = +y; m = String(m || '').padStart(2, '0'); const ny = +Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy'); if (!(y >= 1980 && y <= ny + 1) || !/^(0[1-9]|1[0-2])$/.test(m)) fail('년·월을 골라 주세요.'); return y + '-' + m; }
function tAddWork(sess, w) {
  const u = tsess_(sess); w = w || {}; const an = acadNames_();
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const cur = worksOf_(u.tid).filter(x => !x['종료']); if (cur.length >= 3) fail('지금 소속 학원는 3곳까지예요. 그만둔 곳은 먼저 「종료」해 주세요.');
    const id = an[w.id] ? String(w.id) : '', text = id ? '' : String(w.text || '').trim().slice(0, 60); if (!id && !text) fail('학원을 골라 주세요.');
    if (cur.some(x => id ? x['학원ID'] === id : x['학원명'] === text)) fail('이미 근무 중인 학원이에요.');
    const W = tbl_('근무'); W.append({ '근무ID': nextWid_(W), '교사ID': u.tid, '학원ID': id, '학원명': text, '시작': ym_(w.y, w.m), '종료': '', '주근무': cur.length ? '' : '예', '출처': '선생님', '수정일': now_(), '수정자': u.email });
    syncAcads_(u.tid);
    if (text) { const T = tbl_('교사'), i = T.find('교사ID', u.tid); addReq_('정보 수정', u.tid, { name: T.get(i, '이름'), phone: T.get(i, '휴대전화'), email: u.email }, { '목록에 없는 학원': text }); }
    log_(u.email, '근무', u.tid, '소속 학원 추가', (an[id] || text) + ' ' + ym_(w.y, w.m) + '~');
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
/* 선생님: 내 소속 학원 이력 날짜 고치기 · 지우기 (11-23) */
function tEditWork(sess, wid, sy, sm, ey, em) {
  const u = tsess_(sess);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { W, list } = workObjs_(); const w = list.find(x => x['근무ID'] === wid && x['교사ID'] === u.tid); if (!w) fail('소속 학원을 찾지 못했어요.');
    const st = ym_(sy, sm), en = w['종료'] ? ym_(ey, em) : '';
    if (en && en < st) fail('그만둔 날짜가 시작보다 빨라요.');
    W.set(w._i, { '시작': st, '종료': en, '수정일': now_(), '수정자': u.email });
    syncAcads_(u.tid);
    log_(u.email, '근무', u.tid, '소속 학원 날짜 고침', wid + ' ' + st + '~' + en);
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
function tDelWork(sess, wid) {
  const u = tsess_(sess);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { W, list } = workObjs_(); const w = list.find(x => x['근무ID'] === wid && x['교사ID'] === u.tid); if (!w) fail('소속 학원을 찾지 못했어요.');
    if (w['출처'] !== '선생님') fail('원장님이나 협회가 넣은 기록은 지울 수 없어요. 그만두셨으면 「종료」를 눌러 주세요.');
    W.sh.deleteRow(w._i + 2);
    if (w['주근무'] === '예') { const nx = worksOf_(u.tid).find(x => !x['종료']); if (nx) { const W2 = tbl_('근무'); W2.set(W2.find('근무ID', nx['근무ID']), { '주근무': '예' }); } }
    syncAcads_(u.tid);
    log_(u.email, '근무', u.tid, '소속 학원 지움', wid + ' ' + (w['학원ID'] || w['학원명']));
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
function tEndWork(sess, wid, y, m) {
  const u = tsess_(sess);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { W, list } = workObjs_(); const w = list.find(x => x['근무ID'] === wid && x['교사ID'] === u.tid); if (!w) fail('소속 학원을 찾지 못했어요.');
    if (w['종료']) fail('이미 종료한 소속 학원예요.');
    const end = ym_(y, m); if (w['시작'] && end < w['시작']) fail('종료가 시작(' + w['시작'] + ')보다 빨라요.');
    W.set(w._i, { '종료': end, '주근무': '', '수정일': now_(), '수정자': u.email });
    if (w['주근무'] === '예') { const nx = worksOf_(u.tid).find(x => !x['종료']); if (nx) { const W2 = tbl_('근무'); W2.set(W2.find('근무ID', nx['근무ID']), { '주근무': '예' }); } }
    syncAcads_(u.tid);
    log_(u.email, '근무', u.tid, '소속 학원 종료', wid + ' ' + end);
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
function tMainWork(sess, wid) {
  const u = tsess_(sess);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { W, list } = workObjs_(); if (!list.some(x => x['근무ID'] === wid && x['교사ID'] === u.tid && !x['종료'])) fail('소속 학원을 찾지 못했어요.');
    list.filter(x => x['교사ID'] === u.tid && !x['종료']).forEach(x => W.set(x._i, { '주근무': x['근무ID'] === wid ? '예' : '' }));
    syncAcads_(u.tid);
  } finally { lock.releaseLock(); }
  return tMe(sess);
}
/** 관리자: 한 선생님의 근무 이력 전체를 바꿈 */
function saveWorks(who, tid, rows) {
  const an = acadNames_();
  const clean = (rows || []).slice(0, 30).map(r => {
    const id = an[r.id] ? String(r.id) : '', text = id ? '' : String(r.text || '').trim().slice(0, 60); if (!id && !text) fail('학원을 골라 주세요.');
    const st = String(r.start || ''), en = String(r.end || '');
    if (st && !/^\d{4}-(0[1-9]|1[0-2])$/.test(st)) fail('시작은 2024-03 처럼 넣어 주세요.'); if (en && !/^\d{4}-(0[1-9]|1[0-2])$/.test(en)) fail('종료는 2025-02 처럼 넣어 주세요.');
    if (st && en && en < st) fail((an[id] || text) + ' 종료가 시작보다 빨라요.');
    return { id, text, st, en, main: !!r.main && !en };
  });
  if (clean.filter(x => !x.en).length > 3) fail('지금 소속 학원는 3곳까지예요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    let { W, list } = workObjs_(); list.filter(w => w['교사ID'] === tid).map(w => w._i).sort((a, b) => b - a).forEach(i => W.sh.deleteRow(i + 2));
    W = tbl_('근무'); let hasMain = clean.some(x => x.main);
    clean.forEach(x => { const mn = x.main || (!hasMain && !x.en); if (mn) hasMain = true; W.append({ '근무ID': nextWid_(W), '교사ID': tid, '학원ID': x.id, '학원명': x.text, '시작': x.st, '종료': x.en, '주근무': mn ? '예' : '', '출처': '관리자', '수정일': now_(), '수정자': who.name }); });
    syncAcads_(tid);
    log_(who.name, '근무', tid, '근무 이력 수정', clean.map(x => (an[x.id] || x.text) + ' ' + (x.st || '?') + '~' + (x.en || '')).join(' · '));
    const W2 = tbl_('근무'), T = tbl_('교사'); return { works: { h: W2.h, rows: W2.v }, row: T.rowObj(T.find('교사ID', tid)) };
  } finally { lock.releaseLock(); }
}

/* ---------- 계정 도우미 ---------- */
/** 관리자: 선생님(관계자 포함) 비밀번호를 임시 비밀번호로 바꿈 (10-31). 관리자 화면에 한 번 보여 주고, 선생님 이메일로도 보냄. 로그인 뒤 「비밀번호를 잊었어요」나 내 정보에서 바꾸게 안내 */
function acctReset(who, tid, mail) {
  tid = String(tid || ''); let L = acctAll_().filter(a => String(a.tid) === tid && a.state === '사용');
  const A = 'abcdefghjkmnpqrstuvwxyz23456789'; let pw = ''; for (let i = 0; i < 10; i++) pw += A[Math.floor(Math.random() * A.length)];
  pw = pw.slice(0, 5) + '-' + pw.slice(5);
  const T = tbl_('계정'), lock = LockService.getScriptLock(); lock.waitLock(20000);
  /* 11-20: 아직 가입 안 한 선생님(교사 DB에만 있음)도 교사정보 이메일로 계정을 만들고 임시 비밀번호를 보냄 */
  if (!L.length) { try {
      const TT = tbl_('교사'), k = TT.find('교사ID', tid); if (k < 0) fail('그 선생님을 찾지 못했어요.');
      const c = col_(TT), email = String(TT.v[k][c['이메일']] || '').trim().toLowerCase();
      if (String(TT.v[k][c['상태']]) === '탈퇴') fail('탈퇴한 선생님이에요.');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('교사정보에 이메일을 먼저 넣고 「저장」해 주세요.');
      if (acctAll_().some(a => a.email === email && a.state !== '반려')) fail('이 이메일로 이미 다른 계정이 있어요. 이메일을 확인해 주세요.');
      const salt = Utilities.getUuid();
      T.append({ '이메일': email, '교사ID': tid, '비번해시': hash_(pw, salt), '솔트': salt, '상태': '사용', '경로': '관리자 임시 비밀번호', '만든날': now_(), '처리일': now_(), '메모': '#임시 임시 비밀번호 ' + now_() + ' ' + who.name });
      log_(who.name, '계정', tid, '임시 비밀번호로 계정 만듦', maskEmail_(email));
    } finally { lock.releaseLock(); }
    L = []; const a2 = acctAll_().find(a => String(a.tid) === tid && a.state === '사용');
    let sent = false; if (mail !== false && a2) { try { mail_(a2.email, '[스즈키] 임시 비밀번호를 보내 드려요', tmpPwMail_(a2.email, pw)); sent = true; } catch (e) {} }
    return { pw, emails: a2 ? [a2.email] : [], sent, made: true };
  }
  try { L.forEach(a => { const salt = Utilities.getUuid(); T.set(a.i, { '솔트': salt, '비번해시': hash_(pw, salt), '메모': ('#임시 임시 비밀번호 ' + now_() + ' ' + who.name + ' · ' + String(a.memo || '').replace(/^#임시\s*/, '')).slice(0, 200) }); }); }
  finally { lock.releaseLock(); }
  log_(who.name, '계정', tid, '비밀번호 초기화', L.map(a => maskEmail_(a.email)).join(', '));
  let sent = false;
  if (mail !== false) { try { L.forEach(a => mail_(a.email, '[스즈키] 임시 비밀번호를 보내 드려요',
    '<p>협회 관리자가 교사 회원 비밀번호를 새로 만들었어요.</p><p>임시 비밀번호: <b style="font-size:18px;letter-spacing:.05em">' + esc_(pw) + '</b></p><p>이 비밀번호로 로그인한 뒤, 로그인 화면의 「비밀번호를 잊었어요」에서 원하는 비밀번호로 바꿔 주세요.</p><p>직접 요청하지 않았다면 협회에 알려 주세요.</p>')); sent = true; } catch (e) { } }
  return { pw, emails: L.map(a => a.email), sent };
}
function tmpPwMail_(email, pw) { const base = 'https:' + '//app.suzukimusickorea.org/member/' + (settings_()['테스트 표시'] === '예' ? '?test' : '');
  return '<p>협회 관리자가 교사 회원 비밀번호를 만들어 드렸어요.</p><p>로그인 이메일: <b>' + esc_(email) + '</b><br>임시 비밀번호: <b style="font-size:18px;letter-spacing:.05em">' + esc_(pw) + '</b></p><p><a href="' + esc_(base) + '">' + esc_(base) + '</a> 에서 로그인한 뒤 「내 정보」에서 원하는 비밀번호로 바꿔 주세요.</p>'; }
function acctAll_() { const T = tbl_('계정'); return T.v.map((r, i) => ({ i, email: String(r[0]).toLowerCase(), tid: r[1], hash: r[2], salt: r[3], state: r[4], memo: r[9] })); }
/* 명단에 없는 사람(새 회원 · 외부인)의 교사 기록 만들기 (11-11): 가입 때 바로 열 때와 예전 신청을 승인할 때 같이 씀. chk = 「확인」(승인) · 「확인 필요」(가입 때 바로) */
function mkTch_(kind, info, name, phone, email, src, by, chk) {
  const ext = kind === '외부인', T = tbl_('교사'); let tid;
      if (ext) { tid = nextId_(T, '교사ID', 'X');
        T.append({ '교사ID': tid, '이름': name, '원래이름': name, '휴대전화': digits_(phone), '이메일': email, '전공': info['악기'] === '-' ? '' : (info['악기'] || ''), '성별': info['성별'] || '', '회원구분': '외부인', '회비구분': '면제', '캠프교수': '아니오', '내부외부': '외부', '강사료대상': '예', '하는일': info['하는 일'] || '', '소속기관': info['소속'] && info['소속'] !== '-' ? info['소속'] : '', '상태': '활동', '확인': chk, '확인메모': (chk === '확인' ? '승인 때 확인 · ' : '가입 때 바로 열림 · 협회 확인 전 · ') + '외부인 · ' + (info['하는 일'] || '') + (info['소속'] && info['소속'] !== '-' ? ' · ' + info['소속'] : ''), '원본': '외부인 신청 ' + src, '수정일': now_(), '수정자': by }); }
      else { tid = nextId_(T, '교사ID', 'T'); const wk = (() => { try { return Array.isArray(info['_근무']) ? info['_근무'] : JSON.parse(info['근무JSON'] || '[]'); } catch (e) { return []; } })(); const ac = wk.filter(w => w.id).map(w => w.id);
        T.append({ '교사ID': tid, '이름': name, '원래이름': name, '휴대전화': digits_(phone), '이메일': email, '학원1': ac[0] || '', '학원2': ac[1] || '', '학원3': ac[2] || '', '직급': info['직급'] === '없음' ? '' : (info['직급'] || ''), '전공': info['악기'] || '', '성별': info['성별'] || '', '회원구분': info['회원 구분'] || '확인 전', '본인자격': info['자격'] || '',
          '회비구분': '납부', '캠프교수': '아니오', '상태': '활동', '확인': chk, '확인메모': (chk === '확인' ? '승인 때 확인 · ' : '가입 때 바로 열림 · 협회 확인 전 · ') + (info['가입 종류'] || '') + ' 가입 신청' + (info['연수 과정'] ? ' · ' + info['연수 과정'] + ' 과정' : '') + (/목록에 없음/.test(info['소속 학원'] || '') ? ' · ' + info['소속 학원'] : ''), '원본': '가입 신청 ' + src, '수정일': now_(), '수정자': by });
        setWorksAtSignup_(tid, wk, by); }
  return tid;
}
function addReq_(kind, tid, s, info) {
  const R = tbl_('요청');
  R.append({ '요청ID': 'R' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10), '종류': kind, '교사ID': tid, '이름': s.name, '휴대전화': s.phone, '이메일': s.email, '내용': JSON.stringify(info), '상태': '대기', '신청일': now_() });
}
/** STG 시험용: 관리자가 그 선생님(원장 등) 화면을 그대로 열어 봄 (11-01). 테스트 표시 「예」인 시트에서만 */
function asTeacher(who, tid) {
  if (settings_()['테스트 표시'] !== '예') fail('테스트(STG)에서만 쓸 수 있어요.');
  const T = tbl_('교사'), i = T.find('교사ID', tid); if (i < 0) fail('선생님을 찾지 못했어요.');
  const token = newSess_({ tid, email: String(T.get(i, '이메일') || ''), as: who.name });
  log_(who.name, '교사', tid, '선생님 화면으로 보기 (STG)', T.get(i, '이름'));
  return { token, url: ScriptApp.getService().getUrl() };
}
function newSess_(o) { const t = Utilities.getUuid(); cput_('ts:' + t, o, 6 * 3600); return t; }
function tsess_(t) { const v = t && cget_('ts:' + t); if (!v) fail('LOGIN 로그인 시간이 지났어요. 다시 로그인해 주세요.'); if (v.tid && tBlocked_(v.tid)) { CacheService.getScriptCache().remove('ts:' + t); fail('LOGIN ' + T_BLOCK_MSG); } cput_('ts:' + t, v, 6 * 3600); return v; }
/** 11-23: 협회가 상태를 「탈퇴」 · 「활동정지」로 바꾼 교사는 로그인 · 사용을 막음 (휴직은 그대로). 상태는 10분 캐시, 관리자가 저장하면 바로 바뀜 */
const T_BLOCK_MSG = '지금은 회원 사이트를 쓸 수 없는 상태예요. 협회에 문의해 주세요.';
function tState_(tid, fresh) { const k = 'tst:' + tid; let st = fresh ? null : CacheService.getScriptCache().get(k);
  if (st === null) { const T = tbl_('교사'), i = T.find('교사ID', tid); st = i < 0 ? '' : String(T.get(i, '상태') || ''); CacheService.getScriptCache().put(k, st || '-', 600); }
  return st === '-' ? '' : st; }
function tBlocked_(tid) { const st = tState_(tid); return st === '탈퇴' || st === '활동정지'; }
function tok_(token) { const s = cget_('tk:' + token); if (!s) fail('시간이 지났어요. 처음부터 다시 해 주세요.'); return s; }
function cput_(k, v, sec) { CacheService.getScriptCache().put(k, JSON.stringify(v), sec); }
function cget_(k) { const v = CacheService.getScriptCache().get(k); return v ? JSON.parse(v) : null; }
function col_(T) { const o = {}; T.h.forEach((k, i) => o[k] = i); return o; }
function acadNames_() { const o = {}; tbl_('학원').v.forEach(r => o[r[0]] = r[1]); return o; }
/* ====================== 인쇄 요청 (11-04) ======================
 * 행사(캠프 · 졸업연주 …)마다 선생님별로 공문 · 포스터 장수를 넣고, 우편물 받을 주소와 함께 엑셀로 받음.
 * 「인쇄행사」 한 줄 = 한 행사, 「인쇄요청」 한 줄 = 행사 × 선생님(장수가 0이면 줄을 지움). 주소는 관리자 전용 「정산 정보」 파일에서 엑셀 받을 때만 읽음. */
const PRT_KINDS = ['캠프', '졸업연주', '교사연수', '기타'];
function prtEvs_() { const E = tbl_('인쇄행사'), c = col_(E); return E.v.map(r => ({ id: r[c['행사ID']], name: r[c['이름']], kind: r[c['종류']], state: r[c['상태']] || '진행', memo: r[c['메모']], made: r[c['만든날']] })).filter(e => e.id); }
function prtReqs_(ev) { const R = tbl_('인쇄요청'), c = col_(R), o = {}; R.v.forEach(r => { if (r[c['행사ID']] === ev) o[r[c['교사ID']]] = { d: +r[c['공문']] || 0, p: +r[c['포스터']] || 0, m: r[c['메모']] || '' }; }); return o; }
function printEvents(who) { return { evs: prtEvs_() }; }
function printEvSave(who, d) {
  const name = String(d.name || '').trim().slice(0, 60); if (!name) fail('행사 이름을 넣어 주세요.');
  const kind = PRT_KINDS.includes(d.kind) ? d.kind : '기타', E = tbl_('인쇄행사');
  if (d.id) { const i = E.find('행사ID', d.id); if (i < 0) fail('행사를 찾지 못했어요.'); E.set(i, { '이름': name, '종류': kind, '상태': d.state === '끝' ? '끝' : '진행', '메모': String(d.memo || '').slice(0, 200), '수정일': now_(), '수정자': who.name }); log_(who.name, '인쇄행사', d.id, '수정', name); return { evs: prtEvs_(), id: d.id }; }
  const id = nextId_(E, '행사ID', 'E'); E.append({ '행사ID': id, '이름': name, '종류': kind, '상태': '진행', '메모': String(d.memo || '').slice(0, 200), '만든날': now_().slice(0, 10), '수정일': now_(), '수정자': who.name });
  log_(who.name, '인쇄행사', id, '추가', name); return { evs: prtEvs_(), id };
}
/** 화면용: 장수 + 우편물 받을 주소(관리자 화면에 바로 보임, 사용자 요청 11-04) — 불러올 때마다 기록 */
function prtAddr_() { const P = payTbl_(), pc = col_(P), o = {}; P.v.forEach(r => { const z = r[pc['우편번호']] || '', a1 = r[pc['주소']] || '', a2 = r[pc['상세주소']] || ''; if (z || a1 || a2) o[r[pc['교사ID']]] = { zip: z, a1, a2 }; }); return o; }
function printData(who, ev) { const e = prtEvs_().find(x => x.id === ev); if (!e) fail('행사를 찾지 못했어요.'); let addr = {}; try { addr = prtAddr_(); log_(who.name, '인쇄요청', ev, '주소 보기', e.name); } catch (x) { } return { ev, req: prtReqs_(ev), addr }; }
/** list = [{tid, d(공문), p(포스터), m(메모)}] · 0장 0장 · 메모 없음이면 줄을 지움 */
function printSet(who, ev, list) {
  if (!prtEvs_().some(e => e.id === ev)) fail('행사를 찾지 못했어요.');
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) fail('다른 저장이 진행 중이에요. 잠시 뒤 다시 해 주세요.');
  try {
    const R = tbl_('인쇄요청'), c = col_(R), T = tbl_('교사'), ok = {}; T.v.forEach(r => ok[r[0]] = 1);
    const del = [];
    (list || []).slice(0, 2000).forEach(x => {
      const tid = String(x.tid || ''); if (!ok[tid]) return;
      const d = Math.max(0, Math.min(999, Math.round(+x.d || 0))), p = Math.max(0, Math.min(999, Math.round(+x.p || 0))), m = String(x.m || '').trim().slice(0, 100);
      const i = R.v.findIndex(r => r[c['행사ID']] === ev && r[c['교사ID']] === tid);
      if (!d && !p && !m) { if (i >= 0) del.push(i); return; }
      const o = { '행사ID': ev, '교사ID': tid, '공문': d, '포스터': p, '메모': m, '수정일': now_(), '수정자': who.name };
      if (i >= 0) R.set(i, o); else R.append(o);
    });
    del.sort((a, b) => b - a).forEach(i => { R.sh.deleteRow(i + 2); R.v.splice(i, 1); });
    log_(who.name, '인쇄요청', ev, '장수', (list || []).length + '명');
  } finally { lock.releaseLock(); }
  return { ev, req: prtReqs_(ev) };
}
/** 다른 행사의 장수를 이 행사로 (덮어쓰기 · 이 행사에만 있는 사람은 그대로) */
function printCopy(who, ev, from) {
  if (ev === from) fail('다른 행사를 골라 주세요.');
  const src = prtReqs_(from); return printSet(who, ev, Object.keys(src).map(tid => ({ tid, d: src[tid].d, p: src[tid].p, m: src[tid].m })));
}
/** 엑셀용: 장수가 있는 사람 + 우편물 받을 주소(정산 정보 파일). 받을 때마다 기록 */
function printExport(who, ev) {
  const e = prtEvs_().find(x => x.id === ev); if (!e) fail('행사를 찾지 못했어요.');
  const req = prtReqs_(ev), T = tbl_('교사'), tc = col_(T), P = payTbl_(), pc = col_(P), addr = {};
  P.v.forEach(r => addr[r[pc['교사ID']]] = { zip: r[pc['우편번호']] || '', a1: r[pc['주소']] || '', a2: r[pc['상세주소']] || '' });
  const rows = [];
  T.v.forEach(r => { const tid = r[tc['교사ID']], q = req[tid]; if (!q || (!q.d && !q.p)) return; const A = addr[tid] || {};
    rows.push({ tid, name: r[tc['이름']], phone: r[tc['휴대전화']], zip: A.zip || '', a1: A.a1 || '', a2: A.a2 || '', d: q.d, p: q.p, m: q.m }); });
  log_(who.name, '인쇄요청', ev, '엑셀 받음 (주소 포함)', rows.length + '명');
  return { ev: e, rows };
}
/* ====================== 통장 (11-01) ======================
 * 협회 통장 거래내역을 관리자 전용 「정산 정보」 파일의 「통장」 탭에 모음. 은행 엑셀을 화면에서 읽어 줄로 보냄(겹치는 줄은 건너뜀).
 * 줄마다 구분(입금 · 지출) · 학원 · 선생님 · 메모를 정하고, 교사회비 · 학생회비는 회원관리 연회비 「확인」까지 이어 줌. */
const BANK_HEAD = ['거래ID', '거래일시', '보낸분받는분', '출금', '입금', '잔액', '적요', '내통장표시', '처리점', '구분', '학원ID', '교사ID', '메모', '상태', '연결', '올린때', '수정일', '수정자', '통장ID', '프로젝트ID', '확인'];   /* 확인 = 관리자가 「신경 안 써도 됨」으로 넘긴 줄 (화면에서 회색) */
const BANK_IN = ['교사회비', '학생회비', '졸업연주', '졸연티켓', '캠프 참가비', '캠프 가족방', '교사연수', '기타 입금'];
const BANK_OUT = ['임대료', '행사비', '인쇄 · 제작', '환불', '교통 · 출장', '통신 · 공과금', '인건비 · 강사료', '카드대금', '내부 이체', '기타 지출'];
function bankSheet_(name, HEAD, seed) {
  const id = settings_()['정산 정보 시트']; if (!id) fail('정산 정보 파일이 아직 없어요. 관리자가 setup 을 한 번 더 실행해야 해요.');
  const ss = SpreadsheetApp.openById(id); let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#e9eef0'); sh.setFrozenRows(1); sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), HEAD.length).setNumberFormat('@');
    if (seed && seed.length) sh.getRange(2, 1, seed.length, HEAD.length).setValues(seed.map(r => HEAD.map((k, j) => r[j] == null ? '' : String(r[j])))); }
  const all = sh.getDataRange().getDisplayValues(); let h = (all.shift() || []).map(String);
  const miss = HEAD.filter(k => h.indexOf(k) < 0); if (miss.length) { sh.getRange(1, h.length + 1, 1, miss.length).setValues([miss]).setFontWeight('bold'); h = h.concat(miss); }
  const v = all.filter(r => r.some(x => x !== '')).map(r => { const x = r.slice(); while (x.length < h.length) x.push(''); return x; });
  return { sh, h, v, c: k => h.indexOf(k), get(i, k) { return v[i][h.indexOf(k)]; }, find(id) { return v.findIndex(r => r[0] === id); },
    obj(i) { const o = {}; h.forEach((k, j) => o[k] = v[i][j]); return o; }, objs() { return v.map((r, i) => this.obj(i)); },
    put(i, o) { const row = v[i].slice(); Object.keys(o).forEach(k => { const c = h.indexOf(k); if (c >= 0) row[c] = o[k] == null ? '' : String(o[k]); }); v[i] = row; },
    set(i, o) { this.put(i, o); sh.getRange(i + 2, 1, 1, h.length).setValues([v[i]]); },
    flush() { if (v.length) sh.getRange(2, 1, v.length, h.length).setNumberFormat('@').setValues(v); },
    appendMany(objs) { if (!objs.length) return; const rows = objs.map(o => h.map(k => o[k] == null ? '' : String(o[k]))); sh.getRange(v.length + 2, 1, rows.length, h.length).setNumberFormat('@').setValues(rows); rows.forEach(r => v.push(r)); } };
}
function bankTbl_() { return bankSheet_('통장', BANK_HEAD); }
/* 통장 목록 · 프로젝트 · 구분 (11-01). 프로젝트 = 회비 · 캠프 · 졸업연주 · 교사연수처럼 돈을 따로 셈하는 묶음: 기간 · 통장 · 쓰는 구분을 정함 */
const BANK_ACCT_HEAD = ['통장ID', '이름', '은행', '계좌번호', '예금주', '메모', '사용', '수정일', '수정자'];
const BANK_PROJ_HEAD = ['프로젝트ID', '이름', '시작일', '끝일', '통장ID', '구분', '메모', '사용', '수정일', '수정자', '사업', '캠프ID'];   /* 사업 = 대분류(스즈키캠프 …). 구분을 따로 안 고르면 그 사업 항목 전부 */
const BANK_CAT_HEAD = ['구분', '입출', '대분류', '중분류', '순서', '사용', '이름'];   /* 이름 = 화면에 보이는 소분류 (비면 구분). 예: 구분 「졸업연주 › 대전연주 › 참가비」 · 이름 「참가비」 */   /* 구분 = 소분류 (거래 줄에서 고르는 것) */
/* 11-01 바꿈: 구분 = 사업(대분류) › 항목. 행사(27W 겨울캠프 등)는 프로젝트 칸. [구분 키, 입출, 사업, 중분류, 보이는 이름] */
const BANK_SEED = [
  ['교사회비', '입금', '회비', '', '교사회비'], ['학생회비', '입금', '회비', '', '학생회비'],
  ['스즈키캠프 › 참가비', '입금', '스즈키캠프', '수입', '캠프 참가비'], ['스즈키캠프 › 기타 입금', '입금', '스즈키캠프', '수입', '기타 입금'],
  ['스즈키캠프 › 교사 수당', '출금', '스즈키캠프', '인건비', '교사 수당'], ['스즈키캠프 › 교수 강사료', '출금', '스즈키캠프', '인건비', '교수 강사료'], ['스즈키캠프 › 스텝 · 연주자', '출금', '스즈키캠프', '인건비', '스텝 · 연주자'],
  ['스즈키캠프 › 호텔 · 식사', '출금', '스즈키캠프', '호텔', '호텔 · 식사'], ['스즈키캠프 › 버스 · 교통', '출금', '스즈키캠프', '운영', '버스 · 교통'], ['스즈키캠프 › 인쇄', '출금', '스즈키캠프', '운영', '인쇄'], ['스즈키캠프 › 장비 · 대여', '출금', '스즈키캠프', '운영', '장비 · 대여'],
  ['스즈키캠프 › 장학금', '출금', '스즈키캠프', '운영', '장학금'], ['스즈키캠프 › 환불', '출금', '스즈키캠프', '운영', '환불'], ['스즈키캠프 › 기타', '출금', '스즈키캠프', '운영', '기타 지출'],
  ['졸업연주 › 참가비', '입금', '졸업연주', '수입', '참가비'], ['졸업연주 › 티켓', '입금', '졸업연주', '수입', '티켓'],
  ['졸업연주 › 대관료', '출금', '졸업연주', '운영', '대관료'], ['졸업연주 › 반주 · 강사료', '출금', '졸업연주', '인건비', '반주 · 강사료'], ['졸업연주 › 인쇄 · 제작', '출금', '졸업연주', '운영', '인쇄 · 제작'], ['졸업연주 › 환불', '출금', '졸업연주', '운영', '환불'], ['졸업연주 › 기타', '출금', '졸업연주', '운영', '기타 지출'],
  ['교사연수 › 참가비', '입금', '교사연수', '수입', '참가비'], ['교사연수 › 강사료', '출금', '교사연수', '인건비', '강사료'], ['교사연수 › 대관료', '출금', '교사연수', '운영', '대관료'], ['교사연수 › 환불', '출금', '교사연수', '운영', '환불'], ['교사연수 › 기타', '출금', '교사연수', '운영', '기타 지출'],
  ['기타 입금', '입금', '협회 운영', '', '기타 입금'], ['임대료', '출금', '협회 운영', '', '임대료'], ['통신 · 공과금', '출금', '협회 운영', '', '통신 · 공과금'], ['카드대금', '출금', '협회 운영', '', '카드대금'], ['교통 · 출장', '출금', '협회 운영', '', '교통 · 출장'],
  ['인쇄 · 제작', '출금', '협회 운영', '', '인쇄 · 제작'], ['인건비 · 강사료', '출금', '협회 운영', '인건비', '인건비 · 강사료'], ['환불', '출금', '협회 운영', '', '환불 (사업 미정)'], ['행사비', '출금', '협회 운영', '', '행사비 (사업 미정)'], ['기타 지출', '출금', '협회 운영', '', '기타 지출'],
  ['내부 이체', '모두', '이체', '', '내부 이체']];
const BANK_REMAP = { '졸업연주': '졸업연주 › 참가비', '졸연티켓': '졸업연주 › 티켓', '캠프 참가비': '스즈키캠프 › 참가비', '캠프 가족방': '스즈키캠프 › 참가비', '스즈키캠프 › 가족방': '스즈키캠프 › 참가비', '스즈키캠프 › 추가레슨': '스즈키캠프 › 참가비',   /* 12-01 사용자: 캠프 수입은 「캠프 참가비」 하나로 (항목별은 캠프 정산) */ '교사연수': '교사연수 › 참가비' };
function bankK_(k) { return BANK_REMAP[k] || k; }
function bankCatTbl_() { return bankSheet_('통장구분', BANK_CAT_HEAD, BANK_SEED.map((r, i) => [r[0], r[1], r[2], r[3], i + 1, '사용', r[4]])); }
/** 예전 구분(수입 › 회비 …)을 사업 › 항목으로 한 번 옮김: 기본 구분은 새것으로, 사람이 더한 구분은 그대로. 거래 · 프로젝트의 구분도 새 키로 */
function bankMigrate_() {
  const C = bankCatTbl_(); if (C.v.some(r => r[0] === '스즈키캠프 › 참가비')) return;
  {
    const seedK = BANK_SEED.map(r => r[0]), oldK = BANK_IN.concat(BANK_OUT), keep = C.objs().filter(o => seedK.indexOf(o['구분']) < 0 && oldK.indexOf(o['구분']) < 0 && !BANK_REMAP[o['구분']]);
    const hid = {}; C.objs().forEach(o => { if (o['사용'] === '안씀') hid[bankK_(o['구분'])] = 1; });
    const rows = BANK_SEED.map((r, i) => ({ '구분': r[0], '입출': r[1], '대분류': r[2], '중분류': r[3], '순서': i + 1, '사용': hid[r[0]] ? '안씀' : '사용', '이름': r[4] })).concat(keep.map((o, i) => Object.assign({}, o, { '순서': 200 + i })));
    const old = C.v.length; if (old) C.sh.getRange(2, 1, old, C.h.length).clearContent();
    C.sh.getRange(2, 1, rows.length, C.h.length).setNumberFormat('@').setValues(rows.map(o => C.h.map(k => o[k] == null ? '' : String(o[k]))));
    const B = bankTbl_(), kc = B.c('구분'); let n = 0; B.v.forEach(r => { const nk = bankK_(r[kc]); if (nk !== r[kc]) { r[kc] = nk; n++; } }); if (n) B.flush();
    const P = bankSheet_('프로젝트', BANK_PROJ_HEAD), pc = P.c('구분'); let m = 0; P.v.forEach(r => { const nk = bSplit_(r[pc]).map(bankK_).join(','); if (nk !== r[pc]) { r[pc] = nk; m++; } }); if (m) P.flush();
    log_('시스템', '통장구분', '-', '사업 › 항목으로 바꿈', '거래 ' + n + ' · 행사 ' + m);
  }
}
/* 12-01 사용자: 캠프 수입 「참가비 · 가족방 · 추가레슨」을 「캠프 참가비」(「접수금」이란 말은 안 씀 · 구분 열쇠는 스즈키캠프 › 참가비 그대로) 하나로 — 한 번만 */
function bankCampMerge_() {
  if (settings_()['통장 캠프 합침'] === '12-01b') return;   /* 12-01b: 이름 접수금 → 캠프 참가비 (다시 돌려도 같은 결과) */
  const OLD = ['스즈키캠프 › 가족방', '스즈키캠프 › 추가레슨'], K = '스즈키캠프 › 참가비';
  const C = bankCatTbl_(), ki = C.c('구분'), ui = C.c('사용'), ni = C.c('이름');
  C.v.forEach(r => { if (r[ki] === K) r[ni] = '캠프 참가비'; if (OLD.indexOf(r[ki]) >= 0) r[ui] = '안씀'; }); C.flush();
  const B = bankTbl_(), kc = B.c('구분'); let n = 0; B.v.forEach(r => { if (OLD.indexOf(r[kc]) >= 0) { r[kc] = K; n++; } }); if (n) B.flush();
  let d = 0; try { const D = bankSheet_('통장상세', BANK_SPLIT_HEAD), dc = D.c('구분'); if (dc >= 0) { D.v.forEach(r => { if (OLD.indexOf(r[dc]) >= 0) { r[dc] = K; d++; } }); if (d) D.flush(); } } catch (e) { }
  let m = 0; try { const P = bankSheet_('프로젝트', BANK_PROJ_HEAD), pc = P.c('구분'); P.v.forEach(r => { const L = bSplit_(r[pc]), nk = [...new Set(L.map(x => OLD.indexOf(x) >= 0 ? K : x))].join(','); if (nk !== r[pc]) { r[pc] = nk; m++; } }); if (m) P.flush(); } catch (e) { }
  setSetting_('통장 캠프 합침', '12-01b');
  log_('시스템', '통장구분', '-', '캠프 수입 캠프 참가비 하나로', '거래 ' + n + ' · 상세 ' + d + ' · 행사 ' + m);
}
function bSplit_(x) { return String(x || '').split(',').filter(Boolean); }
function bankCats_(C) { C = C || bankCatTbl_(); const L = C.objs().sort((a, b) => (+a['순서'] || 0) - (+b['순서'] || 0)), on = L.filter(o => o['사용'] !== '안씀');
  return { in: on.filter(o => o['입출'] === '입금' || o['입출'] === '모두').map(o => o['구분']), out: on.filter(o => o['입출'] === '출금' || o['입출'] === '모두').map(o => o['구분']), rows: L }; }
/* 한 입금을 사람별로 나누기 (11-01): 예) 반석애플스즈키 300,000 = 학생 6명 × 50,000 */
const BANK_SPLIT_HEAD = ['거래ID', '순번', '대상', 'ID', '이름', '금액', '메모', '수정일', '수정자', '구분'];   /* 대상: 학생 · 교사 · 캠프(참가자ID) · 기타. 구분 = 그 줄만의 구분(캠프비 + 학생회비가 섞인 입금) */
function bankSplitSave(who, id, lines) {
  lines = (lines || []).slice(0, 300); const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const B = bankTbl_(), i = B.find(id); if (i < 0) fail('거래를 찾지 못했어요. 새로 고쳐 주세요.');
    const P = bankSheet_('통장상세', BANK_SPLIT_HEAD), stamp = now_(), old = P.v.length;
    const keep = P.v.filter(r => r[0] !== id), add = lines.map((x, n) => { const nm = String(x['이름'] || '').trim().slice(0, 40); if (!nm) fail((n + 1) + '번째 줄 이름이 비었어요.');
      return BANK_SPLIT_HEAD.map(k => ({ '구분': String(x['구분'] || '').slice(0, 60), '거래ID': id, '순번': n + 1, '대상': ['학생', '교사', '캠프', '기타'].indexOf(x['대상']) >= 0 ? x['대상'] : '기타', 'ID': String(x['ID'] || ''), '이름': nm, '금액': num_(x['금액']) || '', '메모': String(x['메모'] || '').slice(0, 100), '수정일': stamp, '수정자': who.name })[k]).map(v => v == null ? '' : String(v)); });
    const nv = keep.concat(add).map(r => { r = r.slice(0, P.h.length); while (r.length < P.h.length) r.push(''); return r; });
    if (old) P.sh.getRange(2, 1, old, P.h.length).clearContent();
    if (nv.length) P.sh.getRange(2, 1, nv.length, P.h.length).setNumberFormat('@').setValues(nv);
    const sum = add.reduce((s, r) => s + (num_(r[5]) || 0), 0);
    log_(who.name, '통장', id, '사람별 나누기', add.length + '명 · ' + sum + '원');
    return Object.assign(bankList(who), { n: add.length, sum });
  } finally { lock.releaseLock(); }
}
/* 지급 결정 (11-01): 행사마다 정한 인건비 · 강사료를 사람별로 적고, 통장 출금과 하나씩 맞춤 → 연말 소득신고 자료
 * 세율: 3.3(사업소득 3% + 지방 0.3%) · 8.8(기타소득, 필요경비 60% 빼고 20% + 지방 2%) · 0(원천징수 없음). 10원 미만 버림 */
const BANK_PAY_HEAD = ['지급ID', '프로젝트ID', '교사ID', '이름', '내용', '지급액', '세율', '소득세', '지방세', '원천세', '실지급액', '지급예정일', '거래ID', '상태', '메모', '수정일', '수정자'];
function bankTax_(g, r) { g = Math.max(0, Math.round(num_(g) || 0)); const f = x => Math.floor(x / 10) * 10; let it = 0;
  if (String(r) === '3.3') it = f(g * 0.03); else if (String(r) === '8.8') it = f(g * 0.4 * 0.2);
  const lt = f(it * 0.1); return { '지급액': g, '소득세': it, '지방세': lt, '원천세': it + lt, '실지급액': g - it - lt }; }
/** op: add(rows) · set({지급ID, ...}) · del(ids) · link([{지급ID, 거래ID}]) */
function bankPay(who, op, data) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const P = bankSheet_('지급', BANK_PAY_HEAD), stamp = now_(), by = { '수정일': stamp, '수정자': who.name }; let n = 0;
    const fix = (o, base) => { const r = ['3.3', '8.8', '0'].indexOf(String(o['세율'] != null ? o['세율'] : base['세율'])) >= 0 ? String(o['세율'] != null ? o['세율'] : base['세율']) : '3.3';
      const x = Object.assign({}, bankTax_(o['지급액'] != null ? o['지급액'] : base['지급액'], r), { '세율': r });
      ['프로젝트ID', '교사ID', '이름', '내용', '지급예정일', '메모'].forEach(k => { if (k in o) x[k] = String(o[k] || '').slice(0, k === '메모' ? 200 : 60); });
      if (x['지급예정일'] && !/^\d{4}-\d{2}-\d{2}$/.test(x['지급예정일'])) fail('지급예정일은 2026-01-31 처럼 적어 주세요.'); return x; };
    if (op === 'add') {
      const mx = P.v.reduce((m, r) => Math.max(m, +String(r[0]).slice(1) || 0), 0), add = [];
      (data || []).slice(0, 500).forEach((o, k) => { if (!String(o['이름'] || '').trim()) fail('이름이 빈 줄이 있어요.'); if (!(num_(o['지급액']) > 0)) fail('지급액을 적어 주세요.');
        add.push(Object.assign({ '지급ID': 'Y' + String(mx + k + 1).padStart(5, '0'), '상태': '결정', '거래ID': '' }, fix(o, {}), by)); });
      P.appendMany(add); n = add.length;
    } else if (op === 'set') {
      const i = P.find(data['지급ID']); if (i < 0) fail('그 지급을 찾지 못했어요.'); P.set(i, Object.assign(fix(data, P.obj(i)), by)); n = 1;
    } else if (op === 'del') {
      const ids = [].concat(data || []), keep = P.v.filter(r => ids.indexOf(r[0]) < 0), old = P.v.length; n = old - keep.length;
      if (old) P.sh.getRange(2, 1, old, P.h.length).clearContent(); if (keep.length) P.sh.getRange(2, 1, keep.length, P.h.length).setNumberFormat('@').setValues(keep); P.v.length = 0; keep.forEach(r => P.v.push(r));
    } else if (op === 'link') {
      const ix = {}; P.v.forEach((r, i) => ix[r[0]] = i);
      (data || []).slice(0, 2000).forEach(x => { const i = ix[x['지급ID']]; if (i == null) return; P.put(i, Object.assign({ '거래ID': String(x['거래ID'] || ''), '상태': x['거래ID'] ? '지급' : '결정' }, by)); n++; });
      if (n) P.flush();
    } else fail('알 수 없는 요청이에요.');
    log_(who.name, '지급', '-', op, n + '줄');
    return Object.assign(bankList(who), { n });
  } finally { lock.releaseLock(); }
}
/* ====== 캠프 정산 → 지급 결정 (11-03) ======
 * 캠프 접수 시트 「정산」 탭(캠프 관리자 › 결산 › 활동비 › 「회원관리로 보내기」)을 읽어 그 캠프 프로젝트의 지급 결정으로 넣음.
 * 같은 프로젝트에서 전에 불러온 줄(메모 「캠프 정산」, 아직 통장과 안 이어진 것)은 지우고 새로 넣음. 이미 통장과 이어진 사람 · 내용은 건드리지 않음 */
function bankCampPay(who) {
  const id = settings_()['캠프 시트']; if (!id) fail('회원관리 설정 「캠프 시트」가 비어 있어요. 통장 › 캠프 입금 맞추기에서 먼저 연결해 주세요.');
  const c = bankCamp(who).camp, pid = c.proj; let ss; try { ss = SpreadsheetApp.openById(id); } catch (e) { fail('캠프 접수 시트를 열 수 없어요.'); }
  const sh = ss.getSheetByName('정산'); if (!sh || sh.getLastRow() < 2) fail('캠프 시트에 「정산」 탭이 없어요. 캠프 관리자 › 결산 › 활동비에서 「회원관리로 보내기」를 먼저 눌러 주세요.');
  const v = sh.getDataRange().getDisplayValues(), h = v.shift().map(String), ix = k => h.indexOf(k);
  const rows = v.filter(r => r[ix('이름')] && num_(r[ix('지급액')]) > 0).map(r => ({ '프로젝트ID': pid, '교사ID': r[ix('교사ID')] || '', '이름': r[ix('이름')], '내용': r[ix('내용')] || c.id + ' 캠프 강사료', '지급액': num_(r[ix('지급액')]), '세율': ['3.3', '8.8', '0'].indexOf(String(r[ix('세율')])) >= 0 ? String(r[ix('세율')]) : '3.3', '지급예정일': '', '메모': '캠프 정산 ' + (r[ix('메모')] || '') }));
  const P = bankSheet_('지급', BANK_PAY_HEAD), L = P.objs().filter(x => x['프로젝트ID'] === pid);
  const linked = L.filter(x => x['거래ID']), key = x => (x['교사ID'] || '@' + x['이름']) + '|' + x['내용'];
  const done = {}; linked.forEach(x => done[key(x)] = 1);
  const del = L.filter(x => !x['거래ID'] && /^캠프 정산/.test(x['메모'] || '')).map(x => x['지급ID']);
  const add = rows.filter(x => !done[key(x)]);
  if (del.length) bankPay(who, 'del', del);
  const r = add.length ? bankPay(who, 'add', add) : bankList(who);
  log_(who.name, '지급', pid, '캠프 정산 불러오기', '지움 ' + del.length + ' · 넣음 ' + add.length + ' · 이미 지급 ' + (rows.length - add.length));
  return Object.assign(r, { n: add.length, kept: rows.length - add.length, proj: pid });
}
/** 지급 결정 → 이체 리스트(계좌 있는 사람, 아직 통장에 안 찍힌 것) · 세금신고 리스트(주민번호 있는 사람). 계좌 · 주민번호를 풀어서 보여 주므로 열 때마다 기록 */
function bankPayList(who, pj, kind) {
  const P = bankSheet_('지급', BANK_PAY_HEAD), L = P.objs().filter(x => (!pj || x['프로젝트ID'] === pj) && (kind === 'tax' || !x['거래ID']));
  const Q = payTbl_(), c = col_(Q), pay = {}; Q.v.forEach(r => pay[r[0]] = r);
  const T = tbl_('교사'), tn = {}; T.v.forEach(r => tn[r[T.h.indexOf('교사ID')]] = r);
  const ok = [], miss = [];
  L.forEach(x => { const r = x['교사ID'] && pay[x['교사ID']], base = { id: x['지급ID'], name: x['이름'], tid: x['교사ID'], what: x['내용'], g: +x['지급액'] || 0, rate: x['세율'], it: +x['소득세'] || 0, lt: +x['지방세'] || 0, net: +x['실지급액'] || 0 };
    if (kind === 'tax') { const e = r && r[c['주민번호암호']]; if (!e) { miss.push(Object.assign(base, { why: x['교사ID'] ? '주민번호 없음' : '회원 명단 밖' })); return; }
      let rrn = ''; try { rrn = dec_(e); } catch (er) { rrn = '(풀 수 없음)'; } ok.push(Object.assign(base, { rrn, inc: x['세율'] === '8.8' ? '기타소득' : x['세율'] === '3.3' ? '사업소득' : '원천징수 없음' })); }
    else { const a = r && r[c['계좌번호']]; if (!a) { miss.push(Object.assign(base, { why: x['교사ID'] ? '계좌 없음' : '회원 명단 밖' })); return; }
      ok.push(Object.assign(base, { bank: r[c['은행']], acct: a, holder: r[c['예금주']] })); } });
  log_(who.name, '정산', pj || '-', kind === 'tax' ? '세금신고 리스트 열람' : '이체 리스트 열람', ok.length + '명 (값은 기록하지 않음)');
  return { list: ok, miss, kind };
}
/* ====== 캠프 입금 맞추기 (11-01) ======
 * 설정 「캠프 시트」(캠프 접수 DB)의 「참가자」 탭을 읽기만 함: 신고 입금자명 · 입금일 · 금액, [운영진] 입금확인. 캠프 「캠프설정」 기본(27W · 이름 · 날짜)으로 통장 행사를 하나 자동으로 만듦 */
const BANK_CAMP_KEEP = ['참가자ID', '접수번호', '학원', '접수 교사', '이름', '구분', '참가 구분', '참가비', '레슨·MC', '연회비', '가족방비', '청구액', '상태', '입금 상태', '신고 입금자명', '신고 입금일', '신고 금액', '신고 메모', '[운영진] 입금확인일', '[운영진] 입금확인액'];
function bankDay_(d, n) { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return ''; return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10); }
function bankCamp(who, url) {
  if (url != null && String(url).trim()) {
    const m = String(url).match(/\/d\/([a-zA-Z0-9_-]{20,})/), id = m ? m[1] : String(url).trim(); if (!/^[a-zA-Z0-9_-]{20,}$/.test(id)) fail('캠프 접수 시트 주소를 확인해 주세요.');
    try { SpreadsheetApp.openById(id); } catch (e) { fail('그 시트를 열 수 없어요. 회원관리 앱을 만든 계정에 보기 권한이 있어야 해요.'); }
    setSetting_('캠프 시트', id); log_(who.name, '설정', '캠프 시트', '연결', id);
  }
  const id = settings_()['캠프 시트']; if (!id) return { none: true };
  let ss; try { ss = SpreadsheetApp.openById(id); } catch (e) { fail('캠프 접수 시트를 열 수 없어요. 회원관리 앱을 만든 계정에 보기 권한이 있어야 해요.'); }
  const rd = name => { const sh = ss.getSheetByName(name); if (!sh) return []; const v = sh.getDataRange().getDisplayValues(), h = (v.shift() || []).map(String); return v.filter(r => r.some(x => x !== '')).map(r => { const o = {}; h.forEach((k, j) => o[k] = r[j]); return o; }); };
  let base = {}; rd('캠프설정').forEach(r => { if (String(r['항목']) === '기본') { try { base = JSON.parse(r['값']); } catch (e) {} } });
  if (!base.id) base = { id: '27W', name: ss.getName(), start: '', end: '' };
  let payFrom = ''; rd('설정').forEach(r => { if (String(r['항목']) === '입금 시작일') payFrom = String(r['값'] || ''); });
  const ppl = rd('참가자').map(r => { const o = {}; BANK_CAMP_KEEP.forEach(k => o[k] = r[k] == null ? '' : String(r[k])); return o; });
  const from = /^\d{4}-\d{2}-\d{2}$/.test(payFrom) ? payFrom : (base.open || ''), to = bankDay_(base.end, 60), nm = (base.id + ' ' + (/겨울/.test(base.name || '') ? '겨울캠프' : /여름/.test(base.name || '') ? '여름캠프' : '캠프')).trim();   /* 예: 27W 겨울캠프 */
  const lock = LockService.getScriptLock(); lock.waitLock(30000); let pid;
  try {
    const P = bankSheet_('프로젝트', BANK_PROJ_HEAD), ci = P.c('캠프ID'), i = P.v.findIndex(r => r[ci] === base.id);
    if (i < 0) { const n = P.v.reduce((m, r) => Math.max(m, +String(r[0]).slice(1) || 0), 0) + 1; pid = 'P' + String(n).padStart(2, '0');
      P.appendMany([{ '프로젝트ID': pid, '이름': nm, '시작일': from, '끝일': to, '사업': '스즈키캠프', '캠프ID': base.id, '사용': '사용', '메모': '캠프 접수 시트와 연결', '수정일': now_(), '수정자': who.name }]);
      log_(who.name, '프로젝트', pid, '캠프에서 만듦', nm); }
    else { pid = P.v[i][0]; const up = {}; if (P.get(i, '이름') !== nm) up['이름'] = nm; if (from && P.get(i, '시작일') !== from) up['시작일'] = from; if (to && P.get(i, '끝일') !== to) up['끝일'] = to; if (Object.keys(up).length) P.set(i, Object.assign(up, { '수정일': now_(), '수정자': '캠프 설정' })); }
  } finally { lock.releaseLock(); }
  return { camp: { id: base.id, name: base.name || '', start: base.start || '', end: base.end || '', payFrom: from, payTo: to, proj: pid, sheet: id }, ppl, projs: bankSheet_('프로젝트', BANK_PROJ_HEAD).objs() };
}
/* ====== 가상스즈키 (11-01, STG 연습용) ======
 * 학원 1 · 선생님 6(원장 · 강사 4 · 중급연수생, 플루트 선생님은 올해 교사 회비 미납) · 학생 60.
 * 학생 회비: 0~47 확인 · 48~53 원장 신고(48 · 49 = 10-08, 50 = 10-30, 51~53 = 10-25) · 54~59 없음. 캠프 「가상스즈키 연습 접수」가 이 명단을 씀 */
function devVirtual(who) {
  if (settings_()['테스트 표시'] !== '예') fail('STG(테스트 표시 = 예)에서만 만들 수 있어요.');
  const A = tbl_('학원'); if (A.v.some(r => r[A.h.indexOf('학원명')] === '가상스즈키')) fail('가상스즈키가 이미 있어요.');
  const stamp = now_(), by = who.name, T = tbl_('교사'), S2 = tbl_('학생'), W = tbl_('근무'), D = tbl_('연회비'), y = CUR_Y;
  const aid = nextId_(A, '학원ID', 'A');
  const TS = [['한가온', '바이올린', '교사회원'], ['서이든', '바이올린', '교사회원'], ['문하율', '첼로', '교사회원'], ['배시온', '플루트', '교사회원'], ['윤채아', '바이올린', '교사회원'], ['오다인', '바이올린', '중급연수생']];
  const tids = [];
  TS.forEach((t, i) => { const id = nextId_(T, '교사ID', 'T'); tids.push(id);
    T.append({ '교사ID': id, '이름': t[0], '휴대전화': '010-9000-00' + String(i + 1).padStart(2, '0'), '학원1': aid, '직급': i ? '강사' : '원장', '전공': t[1], '회원구분': t[2], '상태': '활동', '확인': '확인', '메모': '가상 연습용', '수정일': stamp, '수정자': by, '성별': i % 3 ? '여' : '남' });
    const wn = W.v.reduce((m, r) => Math.max(m, +String(r[0]).replace(/\D/g, '') || 0), 0) + 1;
    W.append({ '근무ID': 'W' + String(wn).padStart(5, '0'), '교사ID': id, '학원ID': aid, '시작': '2024-03', '주근무': '예', '출처': '관리자', '메모': '가상', '수정일': stamp, '수정자': by });
    if (i !== 3) D.append({ '대상': '교사', 'ID': id, '년도': y, '부과': 300000, '납부': 300000, '납부일': y + '-03-10', '방식': '통장', '확인': '확인', '확인일': stamp, '확인자': by, '메모': '가상', '수정일': stamp, '수정자': by }); });
  A.append({ '학원ID': aid, '학원명': '가상스즈키', '구분': '학원', '상태': '운영', '원장교사ID': tids[0], '원장명': TS[0][0], '교실대표번호': '010-9000-0000', '교습과목': '바이올린, 첼로, 플루트', '시도': '서울', '확인': '확인', '메모': '가상 연습용 (지워도 됨)', '수정일': stamp, '수정자': by });
  const SUR = '가나다라마바사아자차', GN = ['온유', '하린', '시우', '서아', '도윤', '이안', '하준', '지유', '로아', '유준', '채이', '주원'];
  for (let i = 0; i < 60; i++) {
    const inst = i < 40 ? '바이올린' : i < 52 ? '첼로' : '플루트', tch = inst === '첼로' ? tids[2] : inst === '플루트' ? tids[3] : tids[[0, 1, 4, 5][i % 4]];
    const id = nextId_(S2, '학생ID', 'S'), nm = SUR[i % 10] + GN[i % 12];
    S2.append({ '학생ID': id, '학원ID': aid, '이름': nm, '출생연도': String(2012 + i % 9), '전공': inst, '시작월': '2024-03', '상태': '재원', '담당교사ID': tch, '확인': '확인', '메모': '가상 연습용', '수정일': stamp, '수정자': by, '성별': i % 2 ? '남' : '여' });
    if (i < 48) D.append({ '대상': '학생', 'ID': id, '년도': y, '부과': 30000, '납부': 30000, '납부일': y + '-03-05', '방식': '통장', '확인': '확인', '확인일': stamp, '확인자': by, '메모': '가상', '수정일': stamp, '수정자': by });
    else if (i < 54) { const d = i < 50 ? y + '-10-08' : i === 50 ? y + '-10-30' : y + '-10-25';
      D.append({ '대상': '학생', 'ID': id, '년도': y, '부과': 30000, '납부': 30000, '납부일': d, '방식': '통장', '확인': '신고', '신고일': stamp, '신고자': TS[0][0], '메모': '입금 신고(' + TS[0][0] + '): 가상 연습', '수정일': stamp, '수정자': by }); }
  }
  try { const K = bankSheet_('통장목록', BANK_ACCT_HEAD); if (!K.v.some(r => r[1] === '가상 연습 통장')) bankMeta(who, 'acct', { '이름': '가상 연습 통장', '은행': '가상은행', '계좌번호': '000-0000-0000', '예금주': '한국스즈키음악협회', '메모': 'STG 연습용 · 캠프 「가상스즈키 연습 접수」 통장 시트를 이 통장으로 가져오기' }); } catch (e) { }
  let r = {}; try { r = rosterNow(who); } catch (e) { r = { err: e.message }; }
  log_(by, '학원', aid, '가상스즈키 만듦', '교사 6 · 학생 60');
  return { aid, t: tids, roster: r };
}
function bankMetaAll_() { const A = bankSheet_('통장목록', BANK_ACCT_HEAD), P = bankSheet_('프로젝트', BANK_PROJ_HEAD), c = bankCats_(); const D = bankSheet_('통장상세', BANK_SPLIT_HEAD); return { accts: A.objs(), projs: P.objs(), cats: { in: c.in, out: c.out }, catRows: c.rows, splits: D.objs(), pays: bankSheet_('지급', BANK_PAY_HEAD).objs() }; }
/** 통장 · 프로젝트 · 구분 등록 · 고치기. kind: acct | proj | cat */
function bankMeta(who, kind, o) {
  o = o || {}; const stamp = now_(), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if (kind === 'acct' || kind === 'proj') {
      const isA = kind === 'acct', M = isA ? bankSheet_('통장목록', BANK_ACCT_HEAD) : bankSheet_('프로젝트', BANK_PROJ_HEAD), key = isA ? '통장ID' : '프로젝트ID';
      const nm = String(o['이름'] || '').trim().slice(0, 40); if (!nm) fail(isA ? '통장 이름을 적어 주세요. (예: 국민 협회 통장)' : '프로젝트 이름을 적어 주세요. (예: 2027 겨울캠프)');
      const row = { '이름': nm, '메모': String(o['메모'] || '').slice(0, 200), '사용': o['사용'] === '안씀' ? '안씀' : '사용', '수정일': stamp, '수정자': who.name };
      if (isA) { row['은행'] = String(o['은행'] || '').trim().slice(0, 20); row['계좌번호'] = String(o['계좌번호'] || '').trim().slice(0, 30); row['예금주'] = String(o['예금주'] || '').trim().slice(0, 20); }
      else { const d = x => { x = String(x || '').trim(); if (x && !/^\d{4}-\d{2}-\d{2}$/.test(x)) fail('날짜는 2026-01-31 처럼 적어 주세요.'); return x; };
        row['시작일'] = d(o['시작일']); row['끝일'] = d(o['끝일']); if (row['시작일'] && row['끝일'] && row['끝일'] < row['시작일']) fail('끝일이 시작일보다 앞이에요.');
        row['통장ID'] = [].concat(o['통장ID'] || []).join(','); row['구분'] = [].concat(o['구분'] || []).join(','); row['사업'] = String(o['사업'] || '').slice(0, 30); }
      if (M.v.some((r, i) => M.get(i, '이름') === nm && M.get(i, key) !== o[key])) fail('같은 이름이 이미 있어요.');
      let i = o[key] ? M.find(o[key]) : -1, id = o[key];
      if (i >= 0 && !isA && M.get(i, '캠프ID')) { row['이름'] = M.get(i, '이름'); row['시작일'] = M.get(i, '시작일'); row['끝일'] = M.get(i, '끝일'); }   /* 캠프와 연결된 행사: 이름 · 기간은 캠프 설정을 따름 */
      if (i >= 0) M.set(i, row);
      else { const pre = isA ? 'K' : 'P', n = M.v.reduce((m, r) => Math.max(m, +String(r[0]).slice(1) || 0), 0) + 1; id = pre + String(n).padStart(2, '0'); M.appendMany([Object.assign({ [key]: id }, row)]); }
      log_(who.name, isA ? '통장목록' : '프로젝트', id, i >= 0 ? '수정' : '추가', nm);
    } else if (kind === 'cat') {
      const C = bankCatTbl_(), nm = String(o['구분'] || '').trim().replace(/[,|]/g, ' ').slice(0, 20); if (!nm) fail('구분 이름을 적어 주세요.');
      let i = C.v.findIndex(r => r[0] === nm), k = nm;
      const big = String(o['대분류'] || '').trim().slice(0, 20), mid = String(o['중분류'] || '').trim().slice(0, 20);
      if (o.toggle) { if (i < 0) fail('그 구분이 없어요.'); C.set(i, { '사용': C.get(i, '사용') === '안씀' ? '사용' : '안씀' }); }
      else if (o.edit) { if (i < 0) fail('그 구분이 없어요.'); C.set(i, { '대분류': big, '중분류': mid }); }
      else {
        const dn = j => C.get(j, '이름') || C.v[j][0];
        if (C.v.some((r, j) => dn(j) === nm && (C.get(j, '대분류') || '') === big && (C.get(j, '중분류') || '') === mid)) fail('같은 분류에 같은 구분이 이미 있어요.');
        if (i >= 0) k = [big, mid, nm].filter(Boolean).join(' › ');   /* 이름이 겹치면(참가비 등) 대분류 › 중분류 › 이름 으로 따로 둠 */
        if (C.v.some(r => r[0] === k)) fail('같은 구분이 이미 있어요.');
        const io = o['입출'] === '출금' ? '출금' : '입금', base = io === '입금' ? 0 : 100, oc = C.c('순서'), mx = C.v.filter((r, j) => C.get(j, '입출') === io).reduce((m, r) => Math.max(m, +r[oc] || 0), base);
        C.appendMany([{ '구분': k, '이름': nm, '입출': io, '대분류': big || '협회 운영', '중분류': mid, '순서': mx + 1, '사용': '사용' }]); }
      log_(who.name, '통장구분', k, o.toggle ? '사용 바꿈' : '추가', k);
    } else fail('알 수 없는 요청이에요.');
    return bankList(who);
  } finally { lock.releaseLock(); }
}
function bankNorm_(s) { return String(s || '').replace(/[\s　()（）\[\]·.,\-_/]/g, '').toLowerCase(); }
function bankAt_(s) {   /* '2026.09.28 18:53:20' · '2026-09-28 18:53' · '2026.02.1821:16:43' → 'YYYY-MM-DD HH:MM:SS' */
  const m = String(s || '').replace(/\s+/g, ' ').trim().match(/(\d{4})[.\-\/년 ]\s*(\d{1,2})[.\-\/월 ]\s*(\d{1,2})[일 ]?\s*(\d{1,2})?:?(\d{2})?:?(\d{2})?/);
  if (!m) return '';
  const p = n => String(n || '0').padStart(2, '0');
  return m[1] + '-' + p(m[2]) + '-' + p(m[3]) + ' ' + p(m[4]) + ':' + p(m[5]) + ':' + p(m[6]);
}
/** 이름 · 낱말 · 금액으로 구분 · 학원 · 선생님 추천. mem = 예전에 같은 보낸분을 어떻게 정했는지 */
function bankGuess_(row, ctx) { const g = bankGuess0_(row, ctx); g.k = bankK_(g.k); return g; }
function bankGuess0_(row, ctx) {
  const who = String(row['보낸분받는분'] || ''), n = bankNorm_(who + ' ' + (row['적요'] || '') + ' ' + (row['내통장표시'] || '')), inAmt = num_(row['입금']), outAmt = num_(row['출금']);
  const m = ctx.mem[bankNorm_(who)]; if (m && m.k && ((inAmt > 0) === ((ctx.inK || BANK_IN).indexOf(m.k) >= 0))) return { k: m.k, a: m.a, t: m.t, why: '예전 같은 이름' };
  if (outAmt > 0) {
    const k = /카드|체크|비자|kb국민카드/.test(n) ? '카드대금' : /임대|빌딩|관리비/.test(n) ? '임대료' : /환불/.test(n) ? '환불' : /통신|kt|skt|lg유플|전력|가스|수도|공과/.test(n) ? '통신 · 공과금'
      : /고속|버스|철도|코레일|발권|택시|주유|하이패스|srt|ktx/.test(n) ? '교통 · 출장' : /인쇄|제작|액자|뱃지/.test(n) ? '인쇄 · 제작' : '';
    return { k, a: '', t: '', why: k ? '낱말' : '' };
  }
  let t = '', tl = 0; { const ts = ctx.teachers.filter(x => x.n.length >= 2 && n.indexOf(x.n) === 0); const L = ts.reduce((m, x) => Math.max(m, x.n.length), 0), top = ts.filter(x => x.n.length === L), ids = top.map(x => x.id).filter((x, k, s) => s.indexOf(x) === k); if (ids.length === 1) { t = ids[0]; tl = L; } }
  let a = '', al = 0; ctx.acads.forEach(x => { const p = n.indexOf(x.core, tl); if (x.core.length >= 2 && x.core.length > al && p >= tl) { a = x.id; al = x.core.length; } });   /* 선생님 이름 안쪽(예: 유정원 ⊃ 정원)은 학원으로 보지 않음 */
  if (!a && tl) ctx.acads.forEach(x => { if (x.core.length > al && n.indexOf(x.core) === 0 && x.core.length >= tl) { a = x.id; al = x.core.length; } });
  const cls = a && ctx.acadKind[a] === '클래스', has = re => re.test(n), mon = +String(row['거래일시'] || '').slice(5, 7), tdues = inAmt >= 290000 && inAmt <= 360000 && inAmt % 10000 === 0;
  let k = has(/티켓/) ? '졸연티켓' : has(/졸업|졸연/) ? '졸업연주' : has(/가족방/) ? '캠프 가족방' : has(/캠프|레슨추가/) ? '캠프 참가비' : has(/연수/) ? '교사연수'
    : has(/교사회비|교사연회비|교사협회비/) ? '교사회비' : has(/회비|연회|협회비/) ? (has(/학생|어린이|인원|추가|\d+명/) ? '학생회비' : t && (!a || cls) && inAmt >= 200000 && inAmt <= 500000 ? '교사회비' : '학생회비')
    : has(/참가비/) ? (mon >= 6 && mon <= 8 ? '캠프 참가비' : '졸업연주') : '';
  if (!k && t && (!a || cls) && tdues) k = '교사회비';
  if (!k && (a || t) && inAmt > 0 && inAmt % 30000 === 0 && inAmt <= 3000000) k = '학생회비';
  if (k === '교사회비' && !t && a && ctx.acadHead[a]) t = ctx.acadHead[a];   /* 11-01: 학원 · 사람을 따로 둠 (서로 덮어쓰지 않음) */
  return { k, a, t, why: k ? '이름 · 낱말' : (a ? '이름' : '') };
}
function bankCtx_(B) {
  const A = tbl_('학원'), T = tbl_('교사'), ctx = { acads: [], teachers: [], mem: {}, acadKind: {}, acadHead: {}, tAcad: {}, inK: bankCats_().in };
  A.v.forEach((r, i) => { const id = A.get(i, '학원ID'), nm = String(A.get(i, '학원명') || ''); ctx.acadKind[id] = A.get(i, '구분'); ctx.acadHead[id] = A.get(i, '원장교사ID');
    const core = bankNorm_(nm.replace(/스즈키플루트$|스즈키$|음악학원$|\s*클래스$/, '')); [bankNorm_(nm), core].filter((x, k, s) => x && s.indexOf(x) === k).forEach(c => ctx.acads.push({ id, core: c })); });
  T.v.forEach((r, i) => { const id = T.get(i, '교사ID'); if (T.get(i, '상태') === '탈퇴') return; const nm = bankNorm_(T.get(i, '이름')), tg = bankNorm_(T.get(i, '구분글자')); ctx.teachers.push({ id, n: nm }); if (tg) ctx.teachers.push({ id, n: nm + tg }); ctx.tAcad[id] = T.get(i, '학원1'); });
  if (B) B.v.forEach((r, i) => { const st = B.get(i, '상태'); if (st !== '확정' && st !== '연결') return; ctx.mem[bankNorm_(B.get(i, '보낸분받는분'))] = { k: B.get(i, '구분'), a: B.get(i, '학원ID'), t: B.get(i, '교사ID') }; });
  return ctx;
}
/** 화면이 은행 엑셀에서 읽은 줄들. rows: [{at, who, out, in, bal, memo, mine, branch}] */
function bankImport(who, rows, acct, dry) {   /* 12-01 사용자: dry = 미리보기 (아무것도 안 씀) → 화면에서 「적용」을 눌러야 더함 */
  rows = (rows || []).slice(0, 5000); if (!rows.length) fail('올릴 거래가 없어요.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    bankMigrate_(); const B = bankTbl_(), ctx = bankCtx_(B), have = {}, stamp = now_(), add = [], cs = bankCats_(), okK = cs.in.concat(cs.out);
    acct = String(acct || ''); if (acct && bankSheet_('통장목록', BANK_ACCT_HEAD).find(acct) < 0) fail('그 통장을 찾지 못했어요.');
    B.v.forEach((r, i) => have[B.get(i, '거래ID')] = 1);
    const seen = {}; let skip = 0, bad = 0;
    rows.forEach(x => {
      const at = bankAt_(x.at), out = num_(x.out), inn = num_(x.in); if (!at || (!out && !inn)) { bad++; return; }
      const base = [at, bankNorm_(x.who), out, inn].join('|'), sk = (x.src || '') + '\u0001' + base; seen[sk] = (seen[sk] || 0) + 1;   /* 같은 초 같은 금액 거래는 한 출처(파일 · 탭) 안에서 몇 번째인지로 구분 → 두 탭에 겹친 거래는 한 번만 */   /* 잔액은 키에 넣지 않음: 예전 시트 · 은행 엑셀 어느 쪽으로 올려도 같은 거래면 한 번만 */
      const id = 'B' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, base + '#' + seen[sk], Utilities.Charset.UTF_8)).slice(0, 14);
      if (have[id]) { skip++; return; } have[id] = 1;
      const o = { '거래ID': id, '거래일시': at, '보낸분받는분': String(x.who || '').trim().slice(0, 60), '출금': out || '', '입금': inn || '', '잔액': x.bal ? num_(x.bal) : '', '적요': String(x.memo || '').slice(0, 60), '내통장표시': String(x.mine || '').slice(0, 60), '처리점': String(x.branch || '').slice(0, 40), '올린때': stamp, '수정일': stamp, '수정자': who.name };
      const g = x.k ? { k: bankK_(x.k), a: x.a || '', t: x.t || '' } : bankGuess_(o, ctx); if (g.k && (x.k ? cs.rows.map(c => c['구분']) : okK).indexOf(g.k) < 0) g.k = ''; const keepL = x.st === '연결'; o['구분'] = keepL ? g.k : ''; o['통장ID'] = acct; o['학원ID'] = ''; o['교사ID'] = '';   /* 11-01: 학원 · 사람 · 행사는 관리자가 하나씩 직접 고름 (자동 채움 끔) */ o['상태'] = keepL ? '연결' : '미분류';   /* 구분도 관리자가 직접 고름 */ o['메모'] = String(x.note || '').slice(0, 200); o['연결'] = String(x.link || '');
      add.push(o);
    });
    add.sort((p, q) => p['거래일시'].localeCompare(q['거래일시']));
    if (dry) { const n = k => add.reduce((t, o) => t + (+o[k] || 0), 0);
      return { preview: { added: add.length, skip, bad, inN: add.filter(o => +o['입금'] > 0).length, outN: add.filter(o => +o['출금'] > 0).length, inSum: n('입금'), outSum: n('출금'), from: add.length ? add[0]['거래일시'] : '', to: add.length ? add[add.length - 1]['거래일시'] : '',
        sample: add.slice(-12).reverse().map(o => ({ at: o['거래일시'], who: o['보낸분받는분'], in: o['입금'], out: o['출금'] })) } }; }
    B.appendMany(add);
    log_(who.name, '통장', acct || '-', '올리기', '새 거래 ' + add.length + ' · 이미 있음 ' + skip + (bad ? ' · 읽지 못함 ' + bad : ''));
    return Object.assign(bankList(who), { added: add.length, skip, bad });
  } finally { lock.releaseLock(); }
}
/** 화면이 통장 탭을 열 때: 캠프가 회원관리와 연동돼 있으면(설정 「캠프 시트」) 캠프 행사를 저절로 연결 (잠금 밖에서만) */
/** 11-01: 구분 · 학원 · 사람 · 행사 자동 채움을 끄면서, 그동안 저절로 채워진 값을 한 번 비움.
 *  남기는 것: 회비에 반영된 줄(상태 「연결」)의 학원 · 사람, 캠프 입금 확인으로 이어진 줄(통장상세에 캠프 줄)의 행사 */
function bankClearAuto_() {
  if (settings_()['테스트 표시'] !== '예') return;   /* 연습용 정리: STG 에서만 (메인 통장 분류는 건드리지 않음) */
  if (settings_()['통장 자동칸 비움'] === '11-01b') return;
  const B = bankTbl_(), sh = B.sh, h = B.h, n = sh.getLastRow() - 1;
  if (n > 0) {
    const all = sh.getRange(2, 1, n, h.length).getValues(), ik = h.indexOf('구분'), ia = h.indexOf('학원ID'), it = h.indexOf('교사ID'), ip = h.indexOf('프로젝트ID'), is = h.indexOf('상태');
    const camp = {}; try { bankSheet_('통장상세', BANK_SPLIT_HEAD).objs().forEach(o => { if (o['대상'] === '캠프') camp[o['거래ID']] = 1; }); } catch (e) { }
    const A = all.map(r => [r[is] === '연결' ? r[ia] : '', r[is] === '연결' ? r[it] : '']), P = all.map(r => [camp[r[0]] ? r[ip] : '']);
    sh.getRange(2, ia + 1, n, 1).setValues(A.map(x => [x[0]])); sh.getRange(2, it + 1, n, 1).setValues(A.map(x => [x[1]])); sh.getRange(2, ip + 1, n, 1).setValues(P);
    const keep = r => r[is] === '연결' || camp[r[0]]; sh.getRange(2, ik + 1, n, 1).setValues(all.map(r => [keep(r) ? r[ik] : ''])); sh.getRange(2, is + 1, n, 1).setValues(all.map(r => [keep(r) ? r[is] : '미분류']));
  }
  setSetting_('통장 자동칸 비움', '11-01b');
}
function bankListTop(who) { bankMigrate_(); try { bankCampMerge_(); } catch (e) { } try { bankClearAuto_(); } catch (e) { } try { if (settings_()['캠프 시트']) { const P = bankSheet_('프로젝트', BANK_PROJ_HEAD), ci = P.c('캠프ID'); if (!P.v.some(r => r[ci])) bankCamp(who); } } catch (e) { } return bankList(who); }
function bankList(who) {
  bankMigrate_(); const B = bankTbl_();
  return Object.assign({ h: B.h, rows: B.v }, bankMetaAll_());
}
/** 예전 통장 구글시트(거래일시 · 보낸분/받는분 · 출금액 · 입금액 · 내통장표시 · 적요 · 처리점 · 비고(구분) · 처리 · 학생수 · 학원명)를 그대로 가져옴 (11-01).
 *  비고 칸 구분을 이 도구의 구분으로 바꾸고, 학원명 칸으로 학원 · 선생님을 찾음. 처리 칸이 입력 · 적용이면 이미 회원 회비에 반영된 것으로 보고 「연결」 */
function bankLabel_(lab, inAmt) {
  const l = String(lab || '').replace(/\s+/g, '');
  if (!l) return '';
  if (/티켓/.test(l)) return inAmt ? '졸업연주 › 티켓' : '졸업연주 › 환불';
  if (/환불/.test(l)) return inAmt ? '기타 입금' : '환불';
  if (/교사회비|교사연회비/.test(l)) return '교사회비';
  if (/학생회비|연회비/.test(l)) return '학생회비';
  if (/가족방/.test(l)) return '스즈키캠프 › 가족방';
  if (/캠프|참가비/.test(l)) return inAmt ? '스즈키캠프 › 참가비' : '스즈키캠프 › 기타';
  if (/졸업|졸연/.test(l)) return inAmt ? '졸업연주 › 참가비' : '졸업연주 › 기타';
  if (/연수/.test(l)) return inAmt ? '교사연수 › 참가비' : '교사연수 › 기타';
  if (/임대/.test(l)) return '임대료';
  if (/인쇄|액자|제작|뱃지/.test(l)) return inAmt ? '기타 입금' : '인쇄 · 제작';
  return inAmt ? '기타 입금' : '기타 지출';
}
function bankFromSheet(who, url, acct) {
  const m = String(url || '').match(/\/d\/([a-zA-Z0-9_-]{20,})/), id = m ? m[1] : String(url || '').trim(); if (!/^[a-zA-Z0-9_-]{20,}$/.test(id)) fail('구글시트 주소를 확인해 주세요.');
  let ss; try { ss = SpreadsheetApp.openById(id); } catch (e) { fail('그 시트를 열 수 없어요. 이 회원관리 앱을 만든 계정에 시트 보기 권한이 있어야 해요.'); }
  const ctx = bankCtx_(null), rows = [], per = []; let noDate = 0;
  const findA = nm => { const n = bankNorm_(nm); if (!n) return ''; let best = '', bl = 0; ctx.acads.forEach(x => { if (x.core === n || (n.indexOf(x.core) >= 0 && x.core.length >= 2)) { const sc = x.core === n ? 999 : x.core.length; if (sc > bl) { best = x.id; bl = sc; } } }); return best; };
  const findT = nm => { const n = bankNorm_(nm); const ts = ctx.teachers.filter(x => x.n === n); const ids = ts.map(x => x.id).filter((x, k, s) => s.indexOf(x) === k); return ids.length === 1 ? ids[0] : ''; };
  ss.getSheets().forEach(sh => {
    const v = sh.getDataRange().getDisplayValues(); let hi = -1;
    for (let i = 0; i < Math.min(v.length, 6); i++) { const r = v[i].map(x => String(x).replace(/\s+/g, '')); if (r.some(x => /거래일시/.test(x)) && r.some(x => /입금액/.test(x))) { hi = i; break; } }
    if (hi < 0) return;
    const H = v[hi].map(x => String(x).replace(/\s+/g, '')), c = re => H.findIndex(x => re.test(x));
    const C = { at: c(/거래일시/), who: c(/보낸분|받는분/), out: c(/출금액/), inn: c(/입금액/), mine: c(/내통장/), memo: c(/^적요/), br: c(/처리점/), lab: c(/^비고/), cnt: c(/학생수/), ac: c(/학원명/) };
    let n = 0;
    v.slice(hi + 1).forEach(r => {
      const g = k => C[k] >= 0 ? String(r[C[k]] || '').trim() : '';
      const at = g('at'), inn = num_(g('inn')), out = num_(g('out')); if (!inn && !out) return;
      if (!bankAt_(at)) { noDate++; return; }
      const lab = g('lab'), proc = C.lab >= 0 ? String(r[C.lab + 1] || '').trim() : '', an = g('ac'), cnt = g('cnt'), k = bankLabel_(lab, inn);
      let a = '', t = '';
      if (k === '교사회비') { t = findT(an) || findT(g('who')); if (!t) a = ''; } else if (an) { a = findA(an); if (!a) { const tt = findT(an); if (tt && ctx.tAcad[tt]) a = ctx.tAcad[tt]; } }
      const note = [lab && !/^20\d\d\s*(교사|학생)회비$/.test(lab) ? lab : '', an && !a && !t ? '학원명: ' + an : '', cnt && /^\d+$/.test(cnt) ? '학생 ' + cnt + '명' : (cnt && !/^\d+$/.test(cnt) ? cnt : '')].filter(Boolean).join(' · ');
      const done = /입력|적용|완료/.test(proc) && (k === '교사회비' || k === '학생회비');
      rows.push({ src: sh.getName(), at, who: g('who'), out, in: inn, memo: g('memo'), mine: g('mine'), branch: g('br'), k, a, t, note: '', st: k ? (done ? '연결' : '확정') : '', link: done ? '예전 통장 시트에서 처리(' + proc + ')' : '' });
      n++;
    });
    per.push(sh.getName() + ' ' + n + '건');
  });
  if (!rows.length) fail('「거래일시」 · 「입금액」 머리줄이 있는 탭을 찾지 못했어요.');
  const r = bankImport(who, rows, acct);
  log_(who.name, '통장', '-', '예전 시트 가져오기', per.join(' · ') + ' · 날짜 없는 줄 ' + noDate);
  return Object.assign(r, { per, noDate });
}
/** 한 줄 고치기: 구분 · 학원 · 선생님 · 메모. 사람이 고치면 「확정」 */
function bankSet(who, ids, o) {
  ids = [].concat(ids || []).slice(0, 8000); o = o || {}; const up = {};
  if ('구분' in o) { const k = String(o['구분'] || ''), cs = bankCats_().rows.map(x => x['구분']); if (k && cs.indexOf(k) < 0) fail('구분을 골라 주세요.'); up['구분'] = k; }
  if ('통장ID' in o) up['통장ID'] = String(o['통장ID'] || '');
  if ('프로젝트ID' in o) up['프로젝트ID'] = String(o['프로젝트ID'] || '');
  if ('확인' in o) up['확인'] = o['확인'] ? '확인' : '';
  if ('학원ID' in o) up['학원ID'] = String(o['학원ID'] || '');
  if ('교사ID' in o) up['교사ID'] = String(o['교사ID'] || '');
  if ('메모' in o) up['메모'] = String(o['메모'] || '').slice(0, 200);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const B = bankTbl_(), stamp = now_(), many = ids.length > 30, ix = {}; let n = 0;
    if (many) B.v.forEach((r, i) => ix[r[0]] = i);
    ids.forEach(id => { const i = many ? (id in ix ? ix[id] : -1) : B.find(id); if (i < 0) return; const st = B.get(i, '상태'), k = '구분' in up ? up['구분'] : B.get(i, '구분');
      const ns = st === '연결' ? '연결' : (o.confirm || '구분' in up || '학원ID' in up || '교사ID' in up) ? (k ? '확정' : '미분류') : st;
      B[many ? 'put' : 'set'](i, Object.assign({}, up, { '상태': ns, '수정일': stamp, '수정자': who.name })); n++; });
    if (many && n) B.flush();
    if (n) log_(who.name, '통장', ids.length === 1 ? ids[0] : '-', o.confirm ? '확정' : '수정', n + '줄 ' + Object.keys(up).map(k => k + '=' + up[k]).join(' · '));
    return many ? Object.assign({ n, all: 1 }, bankList(who)) : { n, h: B.h, upd: ids.map(id => B.find(id)).filter(i => i >= 0).map(i => B.v[i]) };
  } finally { lock.releaseLock(); }
}
/** 회비 확인 잇기. 교사회비: 그 선생님 연회비(거래 연도)에 납부 더하고 확인. 학생회비: 고른 입금 신고를 거래 날짜로 확인 */
function bankDues(who, id, keys) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const B = bankTbl_(), i = B.find(id); if (i < 0) fail('거래를 찾지 못했어요. 새로 고쳐 주세요.');
    const k = B.get(i, '구분'), amt = num_(B.get(i, '입금')), date = String(B.get(i, '거래일시')).slice(0, 10), y = date.slice(0, 4), stamp = now_(); let link = '';
    if (!(amt > 0)) fail('입금 거래만 회비와 이을 수 있어요.');
    if (k === '교사회비') {
      const tid = B.get(i, '교사ID'); if (!tid) fail('선생님을 먼저 골라 주세요.');
      const D = tbl_('연회비'), j = D.v.findIndex(r => r[0] === '교사' && String(r[1]) === tid && String(r[2]) === y), dc = col_(D);
      const old = j >= 0 ? num_(D.v[j][dc['납부']]) : 0, paid = old + amt;
      const row = { '납부': paid, '납부일': date, '방식': '통장', '확인': '확인', '확인일': stamp, '확인자': who.name, '수정일': stamp, '수정자': who.name, '메모': ((j >= 0 ? String(D.v[j][dc['메모']] || '') + ' · ' : '') + '통장 ' + date + ' ' + amt + '원').slice(-200) };
      if (j >= 0) D.set(j, row); else D.append(Object.assign({ '대상': '교사', 'ID': tid, '년도': y, '부과': '' }, row));
      const T = tbl_('교사'), ti = T.find('교사ID', tid); link = '교사회비 ' + (ti >= 0 ? T.get(ti, '이름') : tid) + ' ' + y + ' 납부 ' + paid + '원';
    } else if (k === '학생회비') {
      keys = (keys || []).slice(0, 300); if (!keys.length) fail('확인할 입금 신고를 골라 주세요.');
      const D = tbl_('연회비'); let n = 0, sum = 0;
      keys.forEach(key => { const p = String(key).split('|'), j = D.v.findIndex(r => r[0] === '학생' && String(r[1]) === p[0] && String(r[2]) === p[1]); if (j < 0 || D.v[j][11] !== '신고') return;
        sum += num_(D.v[j][4]); D.set(j, { '납부일': date, '확인': '확인', '확인일': stamp, '확인자': who.name, '수정일': stamp, '수정자': who.name }); n++; });
      link = '학생회비 ' + n + '명 확인 (신고 합 ' + sum + '원 · 입금 ' + amt + '원)';
    } else fail('교사회비 · 학생회비만 회비와 이을 수 있어요.');
    B.set(i, { '상태': '연결', '연결': link, '수정일': stamp, '수정자': who.name });
    log_(who.name, '통장', id, '회비 연결', link);
    return Object.assign(bankList(who), { link }, k === '학생회비' ? { pays: payList(who) } : {});
  } finally { lock.releaseLock(); }
}
function payTbl_() {
  const id = settings_()['정산 정보 시트']; if (!id) fail('정산 정보 파일이 아직 없어요. 관리자가 setup 을 한 번 더 실행해야 해요.');
  const ss = SpreadsheetApp.openById(id); const sh = ss.getSheetByName('정산') || ensure_(ss, '정산');
  let all = sh.getDataRange().getDisplayValues(); let h = (all.shift() || []).map(String);
  if (h.length < HEAD['정산'].length || h[0] !== '교사ID') { sh.getRange(1, 1, 1, HEAD['정산'].length).setValues([HEAD['정산']]).setFontWeight('bold'); h = HEAD['정산'].slice(); }   // 칸이 늘면 머리글만 늘림 (기존 칸 순서 그대로)
  const v = all.filter(r => r.some(x => x !== '')).map(r => { const x = r.slice(); while (x.length < h.length) x.push(''); return x; });
  return { sh, h, v, find(k, x) { const c = h.indexOf(k); return v.findIndex(r => String(r[c]) === String(x)); },
    set(i, obj) { const row = v[i].slice(); Object.keys(obj).forEach(k => { const c = h.indexOf(k); if (c >= 0) row[c] = String(obj[k]); }); sh.getRange(i + 2, 1, 1, h.length).setValues([row]); v[i] = row; },
    append(obj) { const row = h.map(k => obj[k] == null ? '' : String(obj[k])); sh.getRange(v.length + 2, 1, 1, h.length).setNumberFormat('@').setValues([row]); v.push(row); } };
}
function payRow_(tid) { try { const P = payTbl_(), j = P.find('교사ID', tid); if (j < 0) return null; const o = {}; P.h.forEach((k, i) => o[k] = P.v[j][i]); return o; } catch (e) { return null; } }
function hash_(pw, salt) {
  let h = salt + '|' + pw;
  for (let i = 0; i < 5000; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  return 'S256x5000$' + h;
}
function mail_(to, subject, html) {
  const name = settings_()['보내는 이름'] || '한국스즈키음악협회';
  MailApp.sendEmail({ to, subject, name, htmlBody: '<div style="font-family:sans-serif;font-size:15px;line-height:1.6">' + html + '<hr><p style="color:#888;font-size:12px">' + esc_(name) + ' · 보내기 전용 메일이에요. 문의는 협회 카카오톡 채널로 해 주세요.</p></div>' });
}
function maskEmail_(e) { e = String(e || ''); const m = e.match(/^([^@]{0,2})[^@]*(@.*)$/); return m ? m[1] + '***' + m[2] : ''; }
function maskPhone_(p) { p = digits_(p); return p.length >= 10 ? p.slice(0, 3) + '-****-' + p.slice(-4) : p; }
function maskAcct_(a) { return a ? String(a).replace(/\d(?=[\d-]{4})/g, '*') : ''; }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- 공유 미리보기(OG) 11-01: 깃허브 공유 페이지(app.suzukimusickorea.org)의 og 태그 · 이미지를 관리자 화면에서 고침 ----------
 * 토큰: 스크립트 속성 GITHUB_TOKEN (관리자 화면 「깃허브 토큰 등록」, redica1/suzuki 「Contents: Read and write」만 준 fine-grained 토큰)
 * 매니페스트에 https://www.googleapis.com/auth/script.external_request 가 있어야 함 */
const OG_PAGES = { member: 'member/index.html', home: 'home/index.html' };
const OG_REPO = 'redica1/suzuki', OG_BASE = 'https://app.suzukimusickorea.org/';
function ogTok_() { return PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN') || ''; }
function ogGh_(method, path, body) {
  const tok = ogTok_(); if (!tok) fail('깃허브 토큰이 아직 없어요. 아래 「깃허브 토큰 등록」을 먼저 해 주세요.');
  const o = { method, headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, muteHttpExceptions: true };
  if (body) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch('https://api.github.com/repos/' + OG_REPO + (path ? '/contents/' + path : ''), o), c = r.getResponseCode();
  if (c === 404 && method === 'get') return null;
  if (c >= 300) fail('깃허브가 거절했어요 (' + c + '). 토큰 권한(Contents 쓰기)을 확인해 주세요. ' + r.getContentText().slice(0, 160));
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
function ogPage_(key) { const p = OG_PAGES[key]; if (!p) fail('고칠 수 없는 페이지예요.'); return p; }
function ogGet(who, key) {
  const a = who;
  const path = ogPage_(key), has = !!ogTok_();
  let html = '';
  try { if (has) { const f = ogGh_('get', path); html = f ? Utilities.newBlob(Utilities.base64Decode(f.content.replace(/\n/g, ''))).getDataAsString('UTF-8') : ''; }
        else html = UrlFetchApp.fetch('https://raw.githubusercontent.com/' + OG_REPO + '/main/' + path + '?t=' + Date.now(), { muteHttpExceptions: true }).getContentText('UTF-8'); }
  catch (e) { return { ok: true, hasToken: has, err: e.message, url: OG_BASE + path.replace(/index\.html$/, '') }; }
  return { ok: true, hasToken: has, url: OG_BASE + path.replace(/index\.html$/, ''), title: ogMeta_(html, 'property', 'og:title'), desc: ogMeta_(html, 'property', 'og:description'), image: ogMeta_(html, 'property', 'og:image') };
}
function ogToken(who, tok) {
  tok = String(tok || '').trim(); if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(tok)) fail('깃허브 토큰 모양이 아니에요 (github_pat_… 로 시작).');
  const r = UrlFetchApp.fetch('https://api.github.com/repos/' + OG_REPO, { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) fail('이 토큰으로 ' + OG_REPO + ' 저장소를 열 수 없어요 (' + r.getResponseCode() + ').');
  const j = JSON.parse(r.getContentText()); if (j.permissions && j.permissions.push === false) fail('이 토큰은 쓰기 권한이 없어요. 「Contents: Read and write」로 다시 만들어 주세요.');
  PropertiesService.getScriptProperties().setProperty('GITHUB_TOKEN', tok);
  return { ok: true };
}
function ogSave(who, key, d) {
  const a = who; d = d || {};
  const path = ogPage_(key), dir = path.replace(/[^/]*$/, ''), title = String(d.title || '').trim().slice(0, 90), desc = String(d.desc || '').trim().slice(0, 200);
  if (!title) fail('제목을 넣어 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    let img = '';
    if (d.img) {
      const m = String(d.img).match(/^data:image\/(png|jpeg);base64,(.+)$/); if (!m) fail('이미지는 PNG · JPG 만 돼요.');
      if (m[2].length > 2800000) fail('이미지가 너무 커요 (2MB 까지).');
      const ip = dir + 'og-' + key + '.' + (m[1] === 'png' ? 'png' : 'jpg'), old = ogGh_('get', ip);
      ogGh_('put', ip, { message: 'OG 이미지 바꿈 · ' + key + ' (관리자 ' + a.name + ')', content: m[2], sha: old ? old.sha : undefined });
      img = OG_BASE + ip + '?v=' + Date.now().toString(36);
    }
    const f = ogGh_('get', path); if (!f) fail('페이지 파일을 찾지 못했어요: ' + path);
    let html = Utilities.newBlob(Utilities.base64Decode(f.content.replace(/\n/g, ''))).getDataAsString('UTF-8');
    html = ogSet_(html, 'property', 'og:title', title, 'og:type');
    html = ogSet_(html, 'property', 'og:description', desc, 'og:title');
    html = ogSet_(html, 'name', 'description', desc, 'viewport');
    if (img) { html = ogSet_(html, 'property', 'og:image', img, 'og:url'); html = ogSet_(html, 'name', 'twitter:card', 'summary_large_image', 'og:image'); }
    ogGh_('put', path, { message: 'OG 바꿈 · ' + key + ' (관리자 ' + a.name + ')', content: Utilities.base64Encode(html, Utilities.Charset.UTF_8), sha: f.sha });
  } finally { lock.releaseLock(); }
  return ogGet(who, key);
}

/* ====================== 학원비 (12-02 · 마포스즈키부터) ======================
 * 주소: app.suzukimusickorea.org/mapo (?test = STG). 로그인 = 회원관리 선생님 계정 (tLogin · tTestLogin 그대로)
 * 선생님 = 자기 담당 학생 · 자기 정산만. 원장(학원 원장교사ID · 공동원장ID) = 학원 전체 · 비율표 · 기본급 · 현금영수증 · 출석부
 * 학생 = 회원관리 「학생」 탭이 원본 (학원비에서 추가 · 퇴원하면 학생 · 담당 · 재원이력에 그대로). 학원비만의 칸은 「학원비학생」
 * 정산 = 학원 몫 + 교사 몫 × 3.3%(10원 반올림) − 서울페이 − 기타 공제 − 기본급 (마이너스 = 원장이 선생님께 줌)
 */
const HK_SLUG = { mapo: '마포스즈키' };   /* 주소 끝 → 학원명. 다른 학원도 여기에 한 줄 */
const HK_RATES0 = [50, 50, 50, 50, 55, 55, 60, 60, 60, 60, 70];   /* 1~10권 · 11권 이상 교사 % (마포 2026 표) */
const HK_KEEP_DAYS = 30;
/* 평일 공휴일 · 대체공휴일 (2027 월력요항 기준, 노동절 · 제헌절 포함). 원장이 달마다 고치면 그 달은 저장한 값 */
const HK_KR_HOL = ['2026-12-25', '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-03', '2027-05-05', '2027-05-13', '2027-07-19', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-04', '2027-10-11', '2027-12-27'];
function hkYm_(ym) { ym = String(ym || ''); if (/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return ym; return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM'); }
function hkNowYm_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM'); }
function hkInst_(v) { v = String(v || ''); return v === '첼로' ? 'Vc' : v === '바이올린' ? 'Vn' : v; }
function hkInstFull_(v) { return v === 'Vc' ? '첼로' : v === 'Vn' ? '바이올린' : (INSTS_.indexOf(v) >= 0 ? v : ''); }
function hkTax_(tc) { return Math.round(tc * 0.033 / 10) * 10; }
/** 주소(slug) + 로그인 → 학원 · 원장 여부. 근무하지 않는 학원이면 막음 */
function hkCtx_(sess, slug) {
  const u = tsess_(sess), name = HK_SLUG[String(slug || '').toLowerCase()];
  if (!name) fail('학원비를 쓰는 학원이 아니에요. 주소를 확인해 주세요.');
  const A = tbl_('학원'), c = col_(A), r = A.v.find(x => normA_(x[c['학원명']]) === normA_(name) && x[c['상태']] !== '탈퇴');
  if (!r) fail(name + ' 학원을 명단에서 찾지 못했어요. 협회에 문의해 주세요.');
  const aid = r[c['학원ID']], head = isHeadOf_(r[c['원장교사ID']], r[c['공동원장ID']], u.tid);
  if (!head && !myAcads_(u).some(a => a.id === aid)) fail(name + '에서 근무하는 선생님만 쓸 수 있어요.');
  const T = tbl_('교사'), ti = T.find('교사ID', u.tid);
  return { u, aid, aname: r[c['학원명']], head, myName: ti >= 0 ? String(T.get(ti, '이름')) : u.email, who: (ti >= 0 ? T.get(ti, '이름') : u.email) + (head ? ' (원장 · 학원비)' : ' (학원비)') };
}
/** 이 학원 선생님 (지금 근무 + 예전 불러오기 학원1~3) */
function hkTeachers_(aid) {
  const T = tbl_('교사'), tc = col_(T), by = {}; T.v.forEach(r => by[r[tc['교사ID']]] = r);
  const ids = []; workObjs_().list.forEach(w => { if (w['학원ID'] === aid && !w['종료'] && ids.indexOf(w['교사ID']) < 0) ids.push(w['교사ID']); });
  T.v.forEach(r => { const id = r[tc['교사ID']]; if (ids.indexOf(id) < 0 && [r[tc['학원1']], r[tc['학원2']], r[tc['학원3']]].indexOf(aid) >= 0 && !workObjs_().list.some(w => w['교사ID'] === id)) ids.push(id); });
  return ids.map(id => by[id]).filter(r => r && r[tc['상태']] !== '탈퇴').map(r => ({ id: r[tc['교사ID']], name: String(r[tc['이름']]), inst: hkInst_(r[tc['전공']]) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}
function hkExtra_() { const X = tbl_('학원비학생'), o = {}; X.v.forEach((r, i) => { const g = k => r[X.h.indexOf(k)]; o[g('학생ID')] = { i, pn: g('보호자') || '', pp: g('보호자전화') || '', kind: g('영수증') || '', no: g('영수증번호') || '', own: g('학생비율') === '' ? null : +g('학생비율') }; }); return { X, o }; }
/** 학원 학생 (회원관리 학생 탭) + 학원비 칸. tid = 지금 담당 */
function hkStudents_(aid) {
  const S2 = tbl_('학생'), c = col_(S2), cur = {}; rowsOf_('담당').list.forEach(r => { if (!r['종료']) cur[r['학생ID']] = r['교사ID']; });
  const ex = hkExtra_().o;
  return S2.v.filter(r => r[c['학원ID']] === aid).map(r => { const id = r[c['학생ID']], e = ex[id] || {};
    const st = STU_STATES.indexOf(r[c['상태']]) >= 0 ? r[c['상태']] : '재원';
    return { id, name: String(r[c['이름']]), tag: r[c['구분글자']] || '', inst: hkInst_(r[c['전공']]), sex: r[c['성별']] || '', start: r[c['시작월']] || '', state: st, stateAt: r[c['상태일']] || '', tid: cur[id] || r[c['담당교사ID']] || '',
      pn: e.pn || '', pp: e.pp || '', kind: e.kind || '', no: e.no || '', own: e.own == null || isNaN(e.own) ? null : e.own }; });
}
function hkSet_(aid) { const T = tbl_('학원비설정'), o = {}; T.v.forEach(r => { const g = k => r[T.h.indexOf(k)]; if (g('학원ID') !== aid) return; let rates = null; try { rates = JSON.parse(g('비율') || 'null'); } catch (e) { } o[g('교사ID')] = { rates: Array.isArray(rates) && rates.length === 11 ? rates.map(Number) : HK_RATES0.slice(), base: num_(g('기본급')) }; }); return o; }
function hkRatesOf_(set, tid) { return (set[tid] && set[tid].rates) || HK_RATES0.slice(); }
function hkRateFor_(set, tid, stu, book) { if (stu && stu.own != null) return stu.own; const R = hkRatesOf_(set, tid), b = Math.min(Math.max(+book || 1, 1), 11); return R[b - 1]; }
function hkMonth_(aid, ym) { const T = tbl_('학원비월'), o = {}; T.v.forEach(r => { const g = k => r[T.h.indexOf(k)]; if (g('학원ID') !== aid || g('월') !== ym) return;
  o[g('학생ID')] = { amt: num_(g('학원비')), book: +g('권수') || 1, off: g('휴강') === '예', rate: +g('비율') || 0, tc: num_(g('교사몫')), ac: num_(g('학원몫')), tid: g('교사ID') }; }); return o; }
function hkSettle_(aid, ym) { const T = tbl_('학원비정산'), o = {}; T.v.forEach(r => { const g = k => r[T.h.indexOf(k)]; if (g('학원ID') !== aid || g('월') !== ym) return; let etc = []; try { etc = JSON.parse(g('공제') || '[]'); } catch (e) { }
  o[g('교사ID')] = { sp: num_(g('서울페이')), etc: Array.isArray(etc) ? etc : [], base: g('기본급') === '' ? null : num_(g('기본급')), paid: g('송금일') ? { d: g('송금일'), amt: num_(g('송금액')) } : null }; }); return o; }
function hkHol_(aid, ym) { const T = tbl_('학원비쉬는날'), L = T.v.filter(r => r[0] === aid && String(r[1]).slice(0, 7) === ym).map(r => String(r[1]));
  return { days: (L.length ? L.filter(d => !/-00$/.test(d)) : HK_KR_HOL.filter(d => d.slice(0, 7) === ym)).sort(), saved: L.length > 0 }; }
/** 그 달 · 그 선생님 정산 (서버 계산 = 화면 계산과 같음) */
function hkCalc_(aid, ym, tid, M, S, set, stus) {
  let fee = 0, tc = 0, ac = 0; stus.filter(s => s.tid === tid || (M[s.id] && M[s.id].tid === tid)).forEach(s => { const m = M[s.id]; if (!m || m.off || (m.tid && m.tid !== tid)) return; fee += m.amt; tc += m.tc; ac += m.ac; });
  const st = S[tid] || {}, etc = (st.etc || []).reduce((a, e) => a + (num_(e.amt) || 0), 0), base = st.base == null ? ((set[tid] && set[tid].base) || 0) : st.base, tax = hkTax_(tc), sp = st.sp || 0;
  return { fee, tc, ac, tax, sp, etc, base, send: ac + tax - sp - etc - base };
}
/** 첫 화면 · 저장 뒤 화면 (선생님 = 자기 것만) */
function hkInit(sess, slug, ym) { return hkData_(hkCtx_(sess, slug), hkYm_(ym)); }
function hkData_(x, ym) {
  const set = hkSet_(x.aid), all = hkStudents_(x.aid), M = hkMonth_(x.aid, ym), S = hkSettle_(x.aid, ym), teachers = hkTeachers_(x.aid);
  if (x.head && !teachers.some(t => t.id === x.u.tid)) teachers.unshift({ id: x.u.tid, name: x.myName });
  const vis = x.head ? all : all.filter(s => s.tid === x.u.tid || (M[s.id] && M[s.id].tid === x.u.tid));
  const visIds = {}; vis.forEach(s => visIds[s.id] = 1);
  const month = {}; Object.keys(M).forEach(k => { if (visIds[k] && (x.head || M[k].tid === x.u.tid || !M[k].tid)) month[k] = M[k]; });
  const tl = (x.head ? teachers : teachers.filter(t => t.id === x.u.tid).concat(teachers.some(t => t.id === x.u.tid) ? [] : [{ id: x.u.tid, name: x.myName }])).map(t => {
    const st = S[t.id] || {}; return { id: t.id, name: t.name, inst: t.inst || '', rates: hkRatesOf_(set, t.id), base: (set[t.id] && set[t.id].base) || 0, sp: st.sp || 0, etc: st.etc || [], mbase: st.base == null ? null : st.base, paid: st.paid || null, calc: hkCalc_(x.aid, ym, t.id, M, S, set, all) }; });
  const out = { me: { tid: x.u.tid, name: x.myName, head: x.head, test: !!x.u.test }, acad: { id: x.aid, name: x.aname }, ym, now: hkNowYm_(), teachers: tl, students: vis, month, hol: hkHol_(x.aid, ym) };
  { const A = tbl_('학원비출석'), at = {}; A.v.forEach(r => { if (r[0] === ym && r[2] === x.aid && visIds[r[1]]) { try { at[r[1]] = JSON.parse(r[4] || '{}'); } catch (e) { } } }); out.att = at; }
  if (x.head) { const N = tbl_('학원비새학생'), by = {}; all.forEach(s => by[s.id] = s);
    out.newStu = N.v.filter(r => r[1] === x.aid && !r[5] && by[r[0]] && by[r[0]].state !== '퇴원').map(r => { const s = by[r[0]]; return { id: s.id, name: s.name, inst: s.inst, tid: s.tid || r[2], how: r[3], at: String(r[4]).slice(0, 10), pn: s.pn || '', start: s.start || '' }; }); }
  if (!x.head) out.students = vis.map(s => { const o = Object.assign({}, s); if (o.own == null) delete o.own; return o; });
  /* 지난달 학원비 · 권수 (이번 달 입력 창에 미리 채움) */
  { const y = +ym.slice(0, 4), m = +ym.slice(5, 7), pym = m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'), PM = hkMonth_(x.aid, pym), pv = {}; Object.keys(PM).forEach(k => { if (visIds[k]) pv[k] = { amt: PM[k].amt, book: PM[k].book, off: PM[k].off }; }); out.prev = pv; }
  /* 학원 명단에서 고르기: 담당이 없는 재원 학생 이름만 (선생님이 「학생 추가」 때 연결) */
  out.pool = all.filter(s => !s.tid && s.state !== '퇴원').map(s => ({ id: s.id, name: s.name + (s.tag ? ' ' + s.tag : ''), inst: s.inst, sex: s.sex }));
  return out;
}
function hkOwnStu_(x, sid) { const s = hkStudents_(x.aid).find(z => z.id === sid); if (!s) fail('그 학생을 찾지 못했어요. 새로 고침해 주세요.'); if (!x.head && s.tid !== x.u.tid) fail('담당하는 학생만 고칠 수 있어요.'); return s; }
function hkPhone_(v, kind) { const d = digits_(v); if (!d) return ''; if (kind === '사업자') { if (d.length !== 10) fail('사업자번호 10자리를 확인해 주세요.'); return d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5); }
  if (!/^01\d{8,9}$/.test(d)) fail('휴대전화 번호를 확인해 주세요. (010으로 시작)'); return d.slice(0, 3) + '-' + d.slice(3, d.length - 4) + '-' + d.slice(-4); }
/** 학생 추가 · 고치기 · 학원 명단에서 연결. d = { id?, link?, name, inst(Vn/Vc), sex, start(YYYY-MM-DD), pn, pp, kind(안 함/폰/사업자), no, tid?(원장만) } */
function hkStu(sess, slug, d, ym) {
  const x = hkCtx_(sess, slug); d = d || {}; const md = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd'), today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  const name = String(d.name || '').trim().slice(0, 20), inst = hkInstFull_(d.inst), sex = ['남', '여'].indexOf(d.sex) >= 0 ? d.sex : '';
  if (!d.link && !name) fail('학생 이름을 넣어 주세요.'); if (!inst) fail('전공을 골라 주세요.'); if (!sex) fail('성별을 골라 주세요.');
  const start = String(d.start || '').trim(); if (start && !/^\d{4}-\d{2}(-\d{2})?$/.test(start)) fail('시작일을 확인해 주세요.');
  const kind = ['안 함', '폰', '사업자'].indexOf(d.kind) >= 0 ? d.kind : '안 함', pp = hkPhone_(d.pp, '폰'), no = kind === '안 함' ? '' : hkPhone_(d.no, kind);
  if (kind !== '안 함' && !no) fail('현금영수증 번호를 넣어 주세요.');
  let tid = x.u.tid; if (x.head && d.tid) { if (!hkTeachers_(x.aid).some(t => t.id === d.tid) && d.tid !== x.u.tid) fail('이 학원 선생님을 골라 주세요.'); tid = d.tid; }
  const lock = LockService.getScriptLock(); lock.waitLock(20000); let sid = d.id || '';
  try {
    const S2 = tbl_('학생');
    if (!sid && d.link) {   /* 학원 명단에 있는(담당 없는) 학생을 내 학생으로 */
      const s = hkStudents_(x.aid).find(z => z.id === d.link); if (!s) fail('그 학생을 찾지 못했어요.'); if (s.tid && !x.head) fail('이미 다른 선생님이 담당하는 학생이에요. 원장님께 말씀해 주세요.');
      sid = s.id; tbl_('담당').append({ '담당ID': rid_('P'), '학생ID': sid, '교사ID': tid, '시작': start || today, '종료': '', '수정일': now_(), '수정자': x.who });
      const i = S2.find('학생ID', sid), o = { '담당교사ID': tid }; if (!S2.get(i, '전공')) o['전공'] = inst; if (!S2.get(i, '성별')) o['성별'] = sex; S2.set(i, o);
      stuFlag_(x.aid, sid, '학원비에서 담당 연결(' + md + '): ' + x.myName, x.who);
    } else if (!sid) {
      sid = nextId_(S2, '학생ID', 'S');
      S2.append({ '학생ID': sid, '학원ID': x.aid, '이름': name, '원래이름': name, '성별': sex, '전공': inst, '시작월': start ? start.slice(0, 7) : today.slice(0, 7), '상태': '재원', '상태일': '', '담당교사ID': tid, '확인': '확인 필요', '확인메모': '학원비에서 추가(' + md + ')', '원본': '학원비', '수정일': now_(), '수정자': x.who });
      tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': sid, '상태': '재원', '날짜': start || today, '메모': '학원비에서 추가', '수정일': now_(), '수정자': x.who });
      tbl_('담당').append({ '담당ID': rid_('P'), '학생ID': sid, '교사ID': tid, '시작': start || today, '종료': '', '수정일': now_(), '수정자': x.who });
    } else {
      hkOwnStu_(x, sid); const i = S2.find('학생ID', sid), g = k => String(S2.get(i, k) || ''), o = {}, diff = [];
      if (name && name !== g('이름')) o['이름'] = name; if (inst !== g('전공')) o['전공'] = inst; if (sex !== g('성별')) o['성별'] = sex; if (start && start.slice(0, 7) !== g('시작월').slice(0, 7)) o['시작월'] = start.slice(0, 7);
      Object.keys(o).forEach(k => diff.push(k + ' ' + (g(k) || '없음') + ' → ' + o[k]));
      if (diff.length) { S2.set(i, Object.assign(o, { '수정일': now_(), '수정자': x.who })); stuFlag_(x.aid, sid, '학원비에서 바꿈(' + md + '): ' + diff.join(' · '), x.who); }
    }
    const E = hkExtra_(), row = { '학생ID': sid, '학원ID': x.aid, '보호자': String(d.pn || '').trim().slice(0, 30), '보호자전화': pp, '영수증': kind, '영수증번호': no, '수정일': now_(), '수정자': x.who };
    if (E.o[sid]) E.X.set(E.o[sid].i, row); else E.X.append(row);
    if (!x.head && !d.id) tbl_('학원비새학생').append({ '학생ID': sid, '학원ID': x.aid, '교사ID': tid, '방법': d.link ? '명단에서 고름' : '새로 추가', '추가일': now_(), '확인일': '', '확인자': '' });
    log_(x.who, '학원비학생', sid, d.id ? '고침' : d.link ? '명단에서 연결' : '추가', name);
  } finally { lock.releaseLock(); }
  return hkData_(x, hkYm_(ym));
}
/** 퇴원 (date YYYY-MM-DD) · 다시 등록 */
function hkStuState(sess, slug, sid, state, date, ym) {
  const x = hkCtx_(sess, slug); hkOwnStu_(x, sid); const today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  if (['퇴원', '재원'].indexOf(state) < 0) fail('잘못된 요청이에요.'); date = String(date || today); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('날짜를 확인해 주세요.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (!statesOf_(sid).length) { const S2 = tbl_('학생'), i = S2.find('학생ID', sid); tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': sid, '상태': '재원', '날짜': stuStartYm_(S2.get(i, '시작월')), '메모': '처음 기록(명단)', '수정일': now_(), '수정자': x.who }); }
    const L = statesOf_(sid), last = L.length ? String(L[L.length - 1]['날짜'] || '') : '', d2 = state === '재원' ? (last > today ? last : today) : date;
    tbl_('재원이력').append({ '이력ID': rid_('H'), '학생ID': sid, '상태': state, '날짜': d2, '메모': '학원비에서', '수정일': now_(), '수정자': x.who });
    stuSyncState_(sid); stuFlag_(x.aid, sid, '학원비에서 ' + state + '(' + d2 + ')', x.who);
    log_(x.who, '학원비학생', sid, state, date);
  } finally { lock.releaseLock(); }
  return hkData_(x, hkYm_(ym));
}
/** 그 달 학원비 · 권수 · 휴강 (비율은 저장할 때 고정 = 지난달은 그때 비율) */
function hkFee(sess, slug, ym, sid, d) {
  const x = hkCtx_(sess, slug); ym = hkYm_(ym); const s = hkOwnStu_(x, sid); d = d || {};
  const amt = Math.max(0, Math.min(num_(d.amt), 10000000)), book = Math.min(Math.max(+d.book || 1, 1), 11), off = !!d.off;
  const tid = s.tid || x.u.tid, rate = hkRateFor_(hkSet_(x.aid), tid, s, book), tc = off ? 0 : Math.round(amt * rate / 100);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('학원비월'), i = T.v.findIndex(r => r[0] === ym && r[1] === sid), row = { '월': ym, '학생ID': sid, '학원ID': x.aid, '교사ID': tid, '학원비': off ? 0 : amt, '권수': book, '휴강': off ? '예' : '', '비율': rate, '교사몫': tc, '학원몫': off ? 0 : amt - tc, '수정일': now_(), '수정자': x.who };
    if (i >= 0) T.set(i, row); else T.append(row);
    hkPaidWarn_(x, ym, tid);
  } finally { lock.releaseLock(); }
  return hkData_(x, ym);
}
function hkPaidWarn_(x, ym, tid) { }
function hkSettleRow_(aid, ym, tid) { const T = tbl_('학원비정산'), i = T.v.findIndex(r => r[0] === ym && r[1] === aid && r[2] === tid); return { T, i }; }
/** 선생님 정산: 서울페이 · 기타 공제 · 송금 완료(날짜). 원장은 tid 로 다른 선생님 기본급(그 달) */
function hkSettle(sess, slug, ym, d, tid) {
  const x = hkCtx_(sess, slug); ym = hkYm_(ym); d = d || {}; tid = tid && x.head ? tid : x.u.tid;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const { T, i } = hkSettleRow_(x.aid, ym, tid), o = { '월': ym, '학원ID': x.aid, '교사ID': tid, '수정일': now_(), '수정자': x.who };
    if ('sp' in d) o['서울페이'] = Math.max(0, num_(d.sp));
    if ('etc' in d) o['공제'] = JSON.stringify((d.etc || []).slice(0, 20).map(e => ({ amt: Math.max(0, num_(e.amt)), memo: String(e.memo || '').slice(0, 60) })));
    if ('base' in d) { if (!x.head) fail('기본급은 원장님만 넣을 수 있어요.'); o['기본급'] = d.base === null || d.base === '' ? '' : Math.max(0, num_(d.base)); }
    if ('paid' in d) {
      if (d.paid && d.paid.d) { if (!/^\d{4}-\d{2}-\d{2}$/.test(d.paid.d)) fail('날짜를 확인해 주세요.');
        const all = hkStudents_(x.aid), M = hkMonth_(x.aid, ym), S = hkSettle_(x.aid, ym), set = hkSet_(x.aid);
        if (i >= 0) { const cur = S[tid] || {}; if ('sp' in d) cur.sp = num_(o['서울페이']); if ('etc' in d) cur.etc = JSON.parse(o['공제']); S[tid] = cur; } else S[tid] = { sp: num_(o['서울페이']), etc: o['공제'] ? JSON.parse(o['공제']) : [], base: null };
        o['송금일'] = d.paid.d; o['송금액'] = Math.abs(hkCalc_(x.aid, ym, tid, M, S, set, all).send);
      } else { o['송금일'] = ''; o['송금액'] = ''; }
    }
    if (i >= 0) T.set(i, o); else T.append(o);
    log_(x.who, '학원비정산', tid, ym, JSON.stringify(d).slice(0, 200));
  } finally { lock.releaseLock(); }
  return hkData_(x, ym);
}
/** 원장: 비율표 · 기본(매달) 기본급 · 학생별 비율 { sid: % | null } → 이번 달부터 다시 계산 */
function hkRates(sess, slug, tid, rates, base, own, ym) {
  const x = hkCtx_(sess, slug); if (!x.head) fail('원장님만 바꿀 수 있어요.');
  if (!Array.isArray(rates) || rates.length !== 11) fail('비율표를 확인해 주세요.'); rates = rates.map(v => Math.min(100, Math.max(0, Math.round(+v || 0))));
  const now = hkNowYm_(), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const T = tbl_('학원비설정'), i = T.v.findIndex(r => r[0] === x.aid && r[1] === tid), row = { '학원ID': x.aid, '교사ID': tid, '비율': JSON.stringify(rates), '기본급': Math.max(0, num_(base)), '수정일': now_(), '수정자': x.who };
    if (i >= 0) T.set(i, row); else T.append(row);
    const E = hkExtra_(); Object.keys(own || {}).forEach(sid => { const v = own[sid], pct = v === null || v === '' ? '' : Math.min(100, Math.max(0, Math.round(+v)));
      if (E.o[sid]) E.X.set(E.o[sid].i, { '학생비율': pct, '수정일': now_(), '수정자': x.who }); else if (pct !== '') E.X.append({ '학생ID': sid, '학원ID': x.aid, '학생비율': pct, '영수증': '안 함', '수정일': now_(), '수정자': x.who }); });
    /* 이번 달 · 그 뒤 달 다시 계산 (지난 달은 그대로) */
    const set = hkSet_(x.aid), stus = {}; hkStudents_(x.aid).forEach(s => stus[s.id] = s);
    const M = tbl_('학원비월'), h = k => M.h.indexOf(k);
    M.v.forEach((r, k) => { if (r[h('학원ID')] !== x.aid || r[h('교사ID')] !== tid || String(r[h('월')]) < now) return; const s = stus[r[h('학생ID')]], amt = num_(r[h('학원비')]), off = r[h('휴강')] === '예', rate = hkRateFor_(set, tid, s, r[h('권수')]), tc = off ? 0 : Math.round(amt * rate / 100);
      if (+r[h('비율')] !== rate || num_(r[h('교사몫')]) !== tc) M.set(k, { '비율': rate, '교사몫': tc, '학원몫': off ? 0 : amt - tc, '수정일': now_(), '수정자': x.who + ' 비율 바꿈' }); });
    log_(x.who, '학원비설정', tid, '비율 · 기본급', JSON.stringify(rates) + ' / ' + base);
  } finally { lock.releaseLock(); }
  return hkData_(x, hkYm_(ym));
}
/** 원장: 그 달 쉬는 날 (평일 YYYY-MM-DD 목록으로 바꿈) */
function hkHol(sess, slug, ym, days) {
  const x = hkCtx_(sess, slug); if (!x.head) fail('원장님만 바꿀 수 있어요.'); ym = hkYm_(ym);
  days = (days || []).map(String).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d.slice(0, 7) === ym);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const T = tbl_('학원비쉬는날'), keep = T.v.filter(r => !(r[0] === x.aid && String(r[1]).slice(0, 7) === ym));
    const rows = keep.concat([[x.aid, ym + '-00', '저장 표시', now_(), x.who]]).concat(days.map(d => [x.aid, d, '', now_(), x.who]));
    const sh = T.sh, n = Math.max(T.v.length, rows.length);
    if (n) sh.getRange(2, 1, n, T.h.length).setValues(Array.from({ length: n }, (_, k) => rows[k] ? T.h.map((_, j) => rows[k][j] == null ? '' : String(rows[k][j])) : T.h.map(() => '')));
  } finally { lock.releaseLock(); }
  return hkData_(x, ym);
}
/** 원장: 새로 추가된 학생 확인 (ids = 학생ID 목록 또는 'all') */
function hkNewOk(sess, slug, ids, ym) {
  const x = hkCtx_(sess, slug); if (!x.head) fail('원장님만 할 수 있어요.'); const N = tbl_('학원비새학생');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { N.v.forEach((r, i) => { if (r[1] === x.aid && !r[5] && (ids === 'all' || (ids || []).indexOf(r[0]) >= 0)) N.set(i, { '확인일': now_(), '확인자': x.who }); }); } finally { lock.releaseLock(); }
  return hkData_(x, hkYm_(ym));
}
/** 선생님 출석 기록 (기록용 · 교육청 출석부와 따로). v = '' (지움) | { s: 'o'|'x', t: 'HH:MM'(시작), m: 분(수업 시간) } */
function hkAtt(sess, slug, ym, sid, day, v) {
  const x = hkCtx_(sess, slug); ym = hkYm_(ym); const s = hkOwnStu_(x, sid); day = +day;
  if (!(day >= 1 && day <= 31)) fail('잘못된 요청이에요.');
  if (v && typeof v === 'object') { const st = v.s === 'x' ? 'x' : v.s === 'o' ? 'o' : ''; if (!st) fail('잘못된 요청이에요.');
    const t = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v.t || '')) ? String(v.t) : '', m = Math.max(0, Math.min(240, Math.round(+v.m || 0)));
    v = st === 'o' ? { s: 'o', t, m } : { s: 'x' }; } else v = '';
  const lock = LockService.getScriptLock(); lock.waitLock(20000); let o = {};
  try {
    const A = tbl_('학원비출석'), i = A.v.findIndex(r => r[0] === ym && r[1] === sid && r[2] === x.aid);
    if (i >= 0) { try { o = JSON.parse(A.v[i][4] || '{}'); } catch (e) { o = {}; } }
    if (v) o[day] = v; else delete o[day];
    const row = { '월': ym, '학생ID': sid, '학원ID': x.aid, '교사ID': s.tid || x.u.tid, '출석': JSON.stringify(o), '수정일': now_(), '수정자': x.who };
    if (i >= 0) A.set(i, row); else A.append(row);
  } finally { lock.releaseLock(); }
  return { sid, att: o };
}
/** 로그인 유지 (30일): 이 기기 표를 만들어 줌 · 다시 열 때 hkResume */
function hkKeep(sess) {
  const u = tsess_(sess), t = Utilities.getUuid() + Utilities.getUuid().slice(0, 8), exp = Utilities.formatDate(new Date(Date.now() + HK_KEEP_DAYS * 864e5), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  tbl_('학원비유지').append({ '토큰': hkTokHash_(t), '교사ID': u.tid, '이메일': u.email || '', '시험': u.test ? '예' : '', '만료': exp, '만든날': now_() });
  return { keep: t, exp };
}
function hkTokHash_(t) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'hk|' + t, Utilities.Charset.UTF_8)); }
function hkResume(t) {
  t = String(t || ''); if (t.length < 20) fail('LOGIN 다시 로그인해 주세요.');
  const T = tbl_('학원비유지'), h = hkTokHash_(t), i = T.v.findIndex(r => r[0] === h);
  if (i < 0 || String(T.get(i, '만료')) < now_()) fail('LOGIN 로그인 유지 기간이 지났어요. 다시 로그인해 주세요.');
  const tid = String(T.get(i, '교사ID')); if (tBlocked_(tid)) fail('LOGIN ' + T_BLOCK_MSG);
  return { sess: newSess_({ email: String(T.get(i, '이메일')), tid, test: T.get(i, '시험') === '예' }) };
}
function hkForget(t) { t = String(t || ''); if (!t) return {}; const T = tbl_('학원비유지'), i = T.v.findIndex(r => r[0] === hkTokHash_(t)); if (i >= 0) T.set(i, { '만료': '2000-01-01 00:00:00' }); return {}; }
/** STG 시험 로그인 버튼 이름 (테스트 표시 = 예 일 때만) */
function hkHello(slug) { const s = settings_(), test = s['테스트 표시'] === '예', name = HK_SLUG[String(slug || '').toLowerCase()] || '';
  let names = []; if (test && name) { try { const A = tbl_('학원'), c = col_(A), r = A.v.find(x => normA_(x[c['학원명']]) === normA_(name)); if (r) { const head = String(r[c['원장교사ID']] || ''); names = hkTeachers_(r[c['학원ID']]).map(t => ({ name: t.name, head: t.id === head })); } } catch (e) { } }
  return { test, acad: name, names }; }
/** STG 시험 로그인: 그 학원 선생님이면 비밀번호 없이 (테스트 표시 = 예 일 때만) */
function hkTestLogin(slug, name) {
  const s = settings_(); if (s['테스트 표시'] !== '예') fail('테스트(STG)에서만 쓸 수 있어요.');
  const h = hkHello(slug), t = h.names.find(z => z.name === name); if (!t) fail('이 학원 선생님이 아니에요.');
  const T = tbl_('교사'), c = col_(T), r = T.v.find(x => String(x[c['이름']]) === name && x[c['상태']] !== '탈퇴'); if (!r) fail('명단에 없어요.');
  const tid = r[c['교사ID']], a = acctAll_().filter(x => x.tid === tid && x.state === '사용').pop();
  log_(name, '교사', tid, 'STG 학원비 시험 로그인', '');
  return { sess: newSess_({ email: a ? a.email : String(r[c['이메일']] || ''), tid, test: true }) };
}
