#!/bin/sh
# 화면 올리기 — STG 먼저, 확인 뒤 메인 (11-30)
#   sh supa/build/publish.sh test  : 새로 만든 화면(supa/pages) → main 가지 camp/s-test · member/s-test  (?test 주소에서만 보임)
#   sh supa/build/publish.sh main  : 확인한 s-test → s  (공개 주소에 반영)
# MAIN 은 main 가지 작업 폴더 (기본 ../main-wt)
# dark.js(다크모드)는 메인으로 안 옮김 — 사용자가 메인을 말할 때만 (12-22)
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
MAIN=${MAIN:-$ROOT/../main-wt}
case "$1" in
  test) for a in camp member; do mkdir -p "$MAIN/$a/s-test"; cp "$ROOT/supa/pages/$a/"*.html "$MAIN/$a/s-test/"; cp "$ROOT/supa/build/dark.js" "$MAIN/$a/s-test/"; done ;;
  main) for a in camp member; do mkdir -p "$MAIN/$a/s"; cp "$MAIN/$a/s-test/"*.html "$MAIN/$a/s/"; done ;;
  *) echo "사용: publish.sh test|main"; exit 1 ;;
esac
cd "$MAIN" && git status --short
