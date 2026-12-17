# Quickstart: vite 更新の検証(034)

実装担当と QA が、vite の更新が spec を満たすことを確かめる手順。期待する差分は [contracts/dependency-change.md](./contracts/dependency-change.md) を参照する。

## 前提

- Node.js(`.nvmrc` の版)と npm 11 系
- ブランチ `034-vite-security-update` を checkout している
- E2E を実行する場合: `.env`、開発用の DB(PostgreSQL)、メールの受け口(mailpit)、開発用の証明書(`scripts/dev-certs.sh`)。CI(`.github/workflows/ci.yml`)と同じ準備をする

## 1. 修正前の状態(vite 更新のコミットの前)

```sh
npm ci
npm audit                 # 期待: critical 1 件(vite 8.3.0 - 8.3.6)で失敗する
npx vitest run 2>&1 | tail -5   # テストファイル数とテスト件数を記録する
```

## 2. 修正後の状態(vite 更新のコミットのあと)

```sh
rm -rf node_modules apps/*/node_modules packages/*/node_modules
npm ci                    # クリーンな状態からロックファイルどおりに入れる(FR-002)
npm ls vite               # 期待: vite@8.4.4 だけ(deduped)
npm audit                 # 期待: found 0 vulnerabilities(FR-003、SC-001)
npm run verify            # 期待: 5 種類の検査がすべて成功する(FR-004、SC-002)
npx vitest run 2>&1 | tail -5   # 期待: 手順 1 と同じ件数で、すべて成功する(SC-004)
npm run build -w @diary/web     # 期待: ビルドが成功する
npm run test:e2e          # 期待: すべて成功する(US2-2)
```

E2E が 033(PALH-31)で扱う不安定なテストで一時的に失敗した場合は、同じテストだけを再実行する。再実行で成功すれば、本仕様の不具合とはみなさない(spec の Edge Cases)。

## 3. 差分の確認

```sh
git diff --name-only origin/main...HEAD      # 期待: contracts §1 のファイルだけ(SC-005)
git diff origin/main...HEAD -- apps/web/package.json   # 期待: contracts §2 の 1 行だけ
git diff origin/main...HEAD -- package-lock.json | grep -E '^[-+]      "version"'   # contracts §3 と照らし合わせる
grep -c '"apps/web/node_modules/' package-lock.json    # 期待: 0
```

## 4. push

```sh
git push -u origin 034-vite-security-update   # --no-verify は使わない。pre-push の verify が成功すること(SC-003)
```

## 5. main への反映(人間の作業)

PR を main にマージするのは人間が行う。マージ後の main の CI(`verify`)が成功することを人間が確かめる(FR-008、SC-006)。
