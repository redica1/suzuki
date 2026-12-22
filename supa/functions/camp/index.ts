// 스즈키 캠프 — Supabase Edge Function 입구 (2026-11-30)
// 이 파일은 거의 바꾸지 않음. 실제 처리는 깃허브의 supa/runtime/server.js 를 받아서 돌림
// (gs.config 의 runtime_ref = 커밋 · 가지 이름). Code.js 도 깃허브에서 받음 (code_ref).
import postgres from 'npm:postgres@3.4.4';

// 연결은 「트랜잭션 풀러」로 (동시 접속이 몰려도 DB 연결 수가 넘치지 않게). 풀러 주소를 못 만들면 직접 연결
function poolUrl(): string {
  const raw = Deno.env.get('SUPABASE_DB_URL')!;
  try {
    const u = new URL(raw), ref = new URL(Deno.env.get('SUPABASE_URL')!).hostname.split('.')[0];
    if (/pooler\.supabase\.com$/.test(u.hostname)) return raw;
    u.username = 'postgres.' + ref; u.hostname = Deno.env.get('POOL_HOST') || 'aws-1-ap-northeast-2.pooler.supabase.com'; u.port = '6543';
    return u.toString();
  } catch (_e) { return raw; }
}
const sql0 = postgres(poolUrl(), { prepare: false, max: 3, idle_timeout: 10, connect_timeout: 10 });
// 12-22 서버 멈춤 고침: 값(${})이 없는 조회는 답이 오기 전에 다음 조회가 같은 연결에 겹쳐 나감 → 트랜잭션 풀러가 앞 조회 뒤에 연결을 놓아 뒤 조회가 영영 멈춤.
// 값이 하나라도 있으면 겹치지 않으므로, 값 없는 select 끝에 「limit null」(제한 없음)을 값으로 붙임
const sql: any = new Proxy(sql0, {
  apply(t: any, self: any, args: any[]) {
    const st = args[0];
    if (args.length === 1 && st && Array.isArray(st.raw) && /^\s*select\b/i.test(st[0])) {
      const s2: any = [st[0] + ' limit ', '']; s2.raw = s2;
      return Reflect.apply(t, self, [s2, null]);
    }
    return Reflect.apply(t, self, args);
  },
});
const REPO = 'https://raw.githubusercontent.com/redica1/suzuki/';
let loaded: { ref: string; at: number; server: any } | null = null;

async function cfg(): Promise<Record<string, string>> {
  const r = await sql`select k, v from gs.config`;
  const o: Record<string, string> = {}; for (const x of r) o[x.k] = x.v; return o;
}
async function getServer(c: Record<string, string>) {
  const ref = c.runtime_ref || 'supa';
  // 가지 이름이면 30초마다 새로 확인, 커밋 번호면 그대로
  const pinned = /^[0-9a-f]{7,40}$/.test(ref);
  if (loaded && loaded.ref === ref && (pinned || Date.now() - loaded.at < 30000)) return loaded.server;
  const res = await fetch(REPO + ref + '/supa/runtime/server.js?t=' + (pinned ? '' : Date.now()));
  if (res.status !== 200) throw new Error('server.js 를 못 받았어요 (' + res.status + ')');
  const src = await res.text();
  if (loaded && loaded.ref === ref && loaded.server.__src === src) { loaded.at = Date.now(); return loaded.server; }
  const make = new Function('ctx', src + '\n;return makeServer(ctx);');
  const server = make({ sql, Deno, fetch, REPO });
  server.__src = src;
  loaded = { ref, at: Date.now(), server };
  return server;
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization, apikey, x-client-info', 'access-control-allow-methods': 'POST, GET, OPTIONS' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const c = await cfg();
    const server = await getServer(c);
    const res: Response = await server.handle(req, c);
    const h = new Headers(res.headers); for (const [k, v] of Object.entries(CORS)) h.set(k, v);
    return new Response(res.body, { status: res.status, headers: h });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, e: { message: String((e as Error)?.message || e) } }), { status: 500, headers: { ...CORS, 'content-type': 'application/json' } });
  }
});