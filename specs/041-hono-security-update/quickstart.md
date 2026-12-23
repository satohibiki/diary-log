# Quickstart: hono 更新の検証(041)

実装担当と QA が、hono の更新が spec を満たすことを確かめる手順。期待する差分は [contracts/dependency-change.md](./contracts/dependency-change.md) を参照する。

## 前提

- Node.js(`.nvmrc` の版)と npm 11 系
- ブランチ `041-hono-security-update` を checkout している(origin にはないため、ローカルのブランチを使う)
- E2E をローカルで実行する場合: `.env`、開発用の DB(PostgreSQL)、メールの受け口(mailpit)、開発用の証明書(`scripts/dev-certs.sh`)。CI(`.github/workflows/ci.yml`)と同じ準備をする

## 1. 修正前の状態(hono 更新のコミットの前)

```sh
npm ci
npm audit                       # 期待: low 1 件(hono <4.13.26、GHSA-fchq-xxfc-3c5m)で失敗する
npx vitest run 2>&1 | tail -5   # テストファイル数とテスト件数を記録する(main の CI では 2728 件)
```

## 2. 修正後の状態(hono 更新のコミットのあと)

```sh
rm -rf node_modules apps/*/node_modules packages/*/node_modules
npm ci                          # クリーンな状態からロックファイルどおりに入れる(FR-002)
npm ls hono                     # 期待: hono@4.13.26 だけ(deduped)
npm audit                       # 期待: found 0 vulnerabilities(FR-003、SC-001)
npm run verify                  # 期待: 5 種類の検査がすべて成功する(FR-004、SC-002)
npx vitest run 2>&1 | tail -5   # 期待: 手順 1 と同じ件数で、すべて成功する(SC-004)
npm run test:e2e                # 実行できる環境なら。期待: すべて成功する(US2-3)
```

## 3. 差分の確認

```sh
git diff --name-only origin/main...HEAD                        # 期待: contracts §1 のファイルだけ(SC-005)
git diff origin/main...HEAD -- apps/server/package.json        # 期待: contracts §2 の 1 行だけ
git diff origin/main...HEAD -- package-lock.json               # 期待: contracts §3 の 2 か所だけ
grep -c '"apps/server/node_modules/' package-lock.json         # 期待: 0
```

## 4. push と PR

```sh
git push -u origin 041-hono-security-update   # --no-verify は使わない。pre-push の verify が成功すること(SC-003)
```

main 向けの PR を作る。PR の CI(ジョブ `verify`)で、「Run npm run verify」と「Run npm run test:e2e」(chromium・firefox・webkit・mobile-360)がすべて成功することを確かめる(US1-4、US2-3、FR-008、SC-006)。Firefox の `e2e/diary-card-reactions.spec.ts:413` の成功も確かめる。

E2E が本仕様と関係のない理由で一時的に失敗した場合(例: mobile-360 の `e2e/diary-share.spec.ts:257`)は、失敗したテストと内容を記録し、同じコミットの CI を 1 回再実行する。再実行で成功すれば、本仕様の不具合とはみなさない。再実行でも失敗する場合は止めて報告する(spec の Edge Cases)。

## 5. main への反映(人間の作業)

PR を main にマージするのは人間が行う。マージ後の main の CI が成功することを人間が確かめる(FR-008、SC-006)。
