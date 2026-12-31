# Quickstart: 056 の再現と確認

**Feature**: `056-fix-flaky-recovery-test`

## 前提

- `npm ci` 済み、`docker compose up -d` で PostgreSQL が動いている、`.env` の `DATABASE_URL` が `_test` で終わる DB を指す（README のとおり）。
- サーバーの結合テストは 1 つの DB を使うため、下のコマンドを**同時に 2 つ以上**動かさない。

## Q1. 変更の範囲

```bash
git diff origin/main --name-only
```

期待: `apps/server/tests/helpers/app.ts`、`apps/server/tests/helpers/recovery.ts`、`apps/server/tests/integration/recovery.test.ts`、`apps/server/tests/integration/recovery-mail-wait.test.ts`、`apps/server/tests/integration/log-safety.test.ts`、`specs/056-fix-flaky-recovery-test/` だけ。`apps/server/src/`・`vitest.config.ts`・`.github/` は含まれない。

## Q2. 再現（修正の前。T003）

遅れの条件を足し、`recovery.test.ts` を 2 条件にしたが、まだ `flush`（20ms）で待っている状態で:

```bash
for i in $(seq 10); do npx vitest run --project server-integration apps/server/tests/integration/recovery.test.ts --reporter=dot 2>&1 | grep -E "FAIL|✓|×|ワンタイムパスワードのメールがありません|Tests " ; done
```

期待:

- 毎回、遅れありの条件の `rejects wrong, expired, and reused codes` が失敗し、エラーが `ワンタイムパスワードのメールがありません`、箇所が 1 回目の要求の直後の `lastOtp(ctx.outbox)` である（US1-1・US1-2）。遅れありのほかのテストも同じエラーで失敗してよい（同じ原因）。
- 遅れなしの条件はすべて成功する（US1-3）。

結果を `measurements.md` §3.1 に書く（data-model.md §3.1）。期待と違えば止まる（FR-003）。

## Q3. 直した後（T005・T006）

```bash
npx vitest run --project server-integration \
  apps/server/tests/integration/recovery.test.ts \
  apps/server/tests/integration/recovery-mail-wait.test.ts \
  apps/server/tests/integration/log-safety.test.ts
```

期待: すべて成功。遅れありの条件の `rejects wrong, expired, and reused codes` も成功（US2-1）。`recovery-mail-wait.test.ts` で、失敗の条件・上限の条件が、それぞれ決めた文言のエラーになることを確かめるテストが成功する（US2-5）。

## Q4. 内容を変えていないこと（US2-3・US2-4・US3・SC-004〜006）

```bash
git diff origin/main -- apps/server/tests/integration/recovery.test.ts apps/server/tests/integration/log-safety.test.ts
grep -n "setTimeout" apps/server/tests/integration/recovery.test.ts
grep -n "recovery/start" -A2 apps/server/tests/integration/log-safety.test.ts
git diff origin/main --name-only -- apps/server/src
grep -rnE "\.skip|\.todo|retry" apps/server/tests/integration/recovery.test.ts apps/server/tests/integration/log-safety.test.ts apps/server/tests/integration/recovery-mail-wait.test.ts
```

期待:

- `expect(...)` の行（状態コード 401・204・202・429、件数、宛先、件名）が変わっていない。各テストの要求の順番・時刻を進める手順も同じ（差分は、2 条件にするための `describe.each` と `ctx` の置き場所、`requestCode` の中身、`flush` の削除だけ）。
- `recovery.test.ts` に `setTimeout` がない。`log-safety.test.ts` の `recovery/start` の直後に 20ms の待ちがない（補助を使う）。
- `apps/server/src` の差分が空。`skip`・`todo`・`retry` がない。
- `answers the same way whether or not the ID exists` が両方の条件で成功している（Q3）。

## Q5. 繰り返し（T007）

```bash
fails=0; for i in $(seq 50); do npx vitest run --project server-integration \
  apps/server/tests/integration/recovery.test.ts \
  apps/server/tests/integration/recovery-mail-wait.test.ts \
  apps/server/tests/integration/log-safety.test.ts --reporter=dot >/dev/null 2>&1 || { fails=$((fails+1)); echo "FAIL $i"; }; done; echo "fails=$fails"

for i in $(seq 3); do npm run test -- --reporter=dot >/dev/null 2>&1 || echo "FAIL all $i"; done
```

期待: `fails=0`、`FAIL all` の行がない。失敗があれば、その回を `--reporter=default` で実行し直してテストの名前を確かめる（対象外なら名前と件数だけ記録。FR-013）。結果を `measurements.md` §3.2 に書く。出力をそのまま貼らない（FR-012）。

## Q6. 品質ゲート（T008）

```bash
npm run verify
```

期待: 成功（FR-010・SC-003）。push の後、PR の `CI` の run の URL を `measurements.md` §3.2 に書く。CI の終わりを待つ必要はない（終わっていれば結果も書く）。
