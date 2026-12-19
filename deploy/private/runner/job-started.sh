#!/bin/sh
# runner の job started のフック(007)。ジョブ側の環境変数がガードに届かないよう、環境を空にしてから、
# ガードが使う7つの GITHUB_* だけを渡して Node を起動する。標準エラーは公開されるため捨てる。
# コマンドはすべて絶対パスで呼ぶ(PATH や関数の差し替えを受けないため)
#
# 本番の Mac に置く前に、最後の行の山かっこの部分を、ホームのディレクトリの外にある Node
# (例 /opt/homebrew/bin/node、/usr/local/bin/node)の絶対パスに置き換える。nvm などホームの下の Node は使わない。
exec 2>/dev/null
# grep -q は使わない(最初の一致で終わると env が SIGPIPE で失敗し、runner の bash -o pipefail で TAINTED=0 になる)
TAINTED=0
if /usr/bin/env | /usr/bin/grep -E '^(NODE_[A-Za-z0-9_]*|BASH_ENV|ENV|SHELLOPTS|BASHOPTS|PS4|DYLD_[A-Za-z0-9_]*|LD_[A-Za-z0-9_]*|BASH_FUNC_[^=]*)=' >/dev/null; then
  TAINTED=1
fi
exec /usr/bin/env -i PATH=/usr/bin:/bin \
  GITHUB_REPOSITORY="$GITHUB_REPOSITORY" GITHUB_EVENT_NAME="$GITHUB_EVENT_NAME" GITHUB_REF="$GITHUB_REF" \
  GITHUB_WORKFLOW_REF="$GITHUB_WORKFLOW_REF" GITHUB_EVENT_PATH="$GITHUB_EVENT_PATH" \
  GITHUB_RUN_ID="$GITHUB_RUN_ID" GITHUB_RUN_ATTEMPT="$GITHUB_RUN_ATTEMPT" \
  DIARY_LOG_GUARD_TAINTED="$TAINTED" \
  '<Node の絶対パス>' /usr/local/libexec/diary-log-runner/runner-guard.ts
