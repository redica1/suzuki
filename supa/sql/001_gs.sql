-- 스즈키 캠프 — 시트 흉내 저장소 (2026-11-30)
-- 데이터 API 에 열지 않는 gs 스키마. Edge Function 만 (postgres 계정으로) 읽고 씀.
create schema if not exists gs;
revoke all on schema gs from public, anon, authenticated;

-- 스프레드시트 한 탭 = 한 줄. rows = [[칸,…],…] (문자열 · 숫자 · 참거짓, 날짜는 {"$d": ISO})
create table if not exists gs.sheet (
  ss      text not null,             -- 구글 스프레드시트 ID (그대로 씀)
  name    text not null,             -- 탭 이름
  sid     bigint not null default 0, -- 구글 sheetId
  pos     int not null default 0,    -- 탭 순서
  rows    jsonb not null default '[]'::jsonb,
  rev     bigint not null default 1, -- 쓸 때마다 +1 (동시 수정 막기)
  src     text not null default '',  -- 'google' = 구글에서 받아 온 사본 · '' = 여기서 씀
  updated_at timestamptz not null default now(),
  primary key (ss, name)
);

-- 파일 이름 (getName)
create table if not exists gs.file (
  ss   text primary key,
  name text not null default '',
  updated_at timestamptz not null default now()
);

-- PropertiesService
create table if not exists gs.prop (
  k text primary key,
  v text not null,
  updated_at timestamptz not null default now()
);

-- CacheService (만료 시각까지)
create table if not exists gs.cache (
  k   text primary key,
  v   text not null,
  exp timestamptz not null
);
create index if not exists cache_exp on gs.cache (exp);

-- 보낼 메일 · 바깥 POST (저장이 끝난 뒤 보냄)
create table if not exists gs.outbox (
  id      bigserial primary key,
  kind    text not null,             -- 'mail' | 'post'
  body    jsonb not null,
  status  text not null default 'queued',  -- queued · sent · fail
  tries   int not null default 0,
  note    text not null default '',
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

-- 실행 기록 (함수 · 걸린 시간 · 오류)
create table if not exists gs.runlog (
  id      bigserial primary key,
  at      timestamptz not null default now(),
  fn      text not null,
  ms      int not null,
  ok      boolean not null,
  restarts int not null default 0,
  locked  boolean not null default false,
  err     text not null default ''
);

-- 실행기 설정 (코드 버전 · 캠프 시트 ID 등)
create table if not exists gs.config (
  k text primary key,
  v text not null
);

alter table gs.sheet  enable row level security;
alter table gs.file   enable row level security;
alter table gs.prop   enable row level security;
alter table gs.cache  enable row level security;
alter table gs.outbox enable row level security;
alter table gs.runlog enable row level security;
alter table gs.config enable row level security;
