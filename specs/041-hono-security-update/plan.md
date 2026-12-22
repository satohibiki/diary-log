# Implementation Plan: hono の脆弱性を修正して main の CI を通す

**Branch**: `041-hono-security-update` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/041-hono-security-update/spec.md`

## Summary

サーバーの実行時依存 hono を 4.13.17 から **4.13.26** に更新し、GHSA-fchq-xxfc-3c5m(low、hono `<4.13.26`)を解消する。変更するのは次の 2 ファイルだけである。

- `apps/server/package.json` の hono の宣言(`^4.13.17` → `^4.13.26`)
- `package-lock.json`(`packages["apps/server"].dependencies.hono` と `node_modules/hono` の 2 か所)

アプリのソース・テスト・設定・CI の定義・`pre-push` フックは変えない。

手順は `npm install -w @diary/server hono@4.13.26` の 1 コマンドとする(research.md §2)。2026-12-23 に設計担当が、リポジトリの外のコピーでロックファイルだけを使って試した(`--package-lock-only --ignore-scripts`)。その結果、次のことを確かめた。

- `npm audit` は「found 0 vulnerabilities」
- ロックファイルの差分は、上の 2 か所だけ(hono に依存はなく、ほかの依存は 1 つも変わらない)
- hono はルートの `node_modules/hono` に 1 つだけで、`apps/server/node_modules/hono` はできない

## Technical Context

**Language/Version**: TypeScript ~6.0.3、Node.js >=26 <27(`.nvmrc`)、npm 11 系(ワークスペース構成)

**Primary Dependencies**: 変更対象は hono(`apps/server` の dependencies。実行時依存)だけである。hono に依存するもの: `@hono/node-server` ^2.1.6(peer `hono ^4 || ^5.0.0-0`。変更しない)。`apps/server/src` で使っている hono の機能は、`hono`、`hono/body-limit`、`hono/cookie`、`hono/route`、`hono/utils/http-status` だけである。AWS Lambda 用のアダプター(`hono/aws-lambda`、`hono/lambda-edge`)は使っていない

**Storage**: 変更なし(N/A)

**Testing**: 既存の品質ゲート `npm run verify`(typecheck → lint → vitest → `npm audit` → secretlint)と、既存の E2E(`npm run test:e2e`、Playwright。chromium・firefox・webkit・mobile-360)。新しいテストは追加しない(research.md §5)

**Target Platform**: 開発者の端末、GitHub Actions(ubuntu-latest)、本番のサーバー(Node.js)。hono は実行時依存のため、本番のサーバーにも入る。ただし、本番への反映は人間の作業で、本仕様の範囲外である

**Project Type**: Web アプリ(npm ワークスペース: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: N/A

**Constraints**: 変更は依存関係の宣言とロックファイルだけ(FR-005)。hono 以外の依存は変えない(FR-006)。新しい実行時依存は追加しない(FR-007)。5 系には上げない。`pre-push` フックは迂回しない

**Scale/Scope**: 変更するファイルは 2 つ(`apps/server/package.json`、`package-lock.json`)と本フィーチャーの文書

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

新しく扱うデータはない。日記・メールアドレス・認証情報などのデータの種類、保存先、送信先、保存期間はどれも変わらない。

ただし hono は、サーバーが要求を受けて返す部分の土台である。すべての API が hono を通る。要求の受け付け、Cookie(セッション)の読み書き、本文の大きさの制限(`hono/body-limit`)も hono の機能である。そのため、hono の挙動が変わると、認証や日記の公開範囲を守る処理に影響するおそれがある(下の T3)。

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|---|---|
| T1 | **GHSA-fchq-xxfc-3c5m**: AWS Lambda 用のアダプターが、確かめないまま `Host` ヘッダーを要求の URL に使う。Application Load Balancer の後ろでは、パスを取り違えるおそれがある。本アプリはこのアダプターを使っていないため、実際の危険は小さい | 例外を設けずに、修正を含む 4.13.26 に更新する(spec Clarifications)。勧告の影響範囲は `<4.13.26`、最初の修正版は 4.13.26 である(research.md §1) |
| T2 | 更新先の版に、別の既知の脆弱性がある | 設計時に GitHub Advisory Database で、hono 4.13.26 に該当する勧告が 0 件であることを確かめた(research.md §1)。実装時も、品質ゲートの `npm audit` で 0 件を確かめる(FR-003) |
| T3 | 4.13.18〜4.13.26 の不具合の修正で、hono の挙動が変わる。認証(Cookie)・本文の大きさの制限・ルーティングの挙動が変わり、守りが弱まる、または機能が壊れる | リリースノートを確かめた(research.md §3)。本アプリに関係しうる変更は、Cookie の値の扱い(4.13.20。単独の `"` を値として受け付けない。より厳しくなる方向)と、型 `JSONParsed` の修正だけである。既存の単体・結合テスト(認証と公開範囲を含む)と E2E を、**1 件も変えずに**すべて通して確かめる(US2、SC-004)。失敗したら、ソースやテストを直さずに止める(spec の Edge Cases) |
| T4 | 依存関係の解決のついでに、関係のない依存が更新される(差分の確認が難しくなり、挙動が変わるおそれが増える) | `npm audit fix`・`npm update`・`npm dedupe` は使わない(research.md §2)。ロックファイルの差分が [contracts/dependency-change.md](./contracts/dependency-change.md) §3 の 2 か所だけであることを確かめる |
| T5 | ロックファイルが改ざんされた、または想定外の取得元を指す | `node_modules/hono` の `resolved` が `https://registry.npmjs.org/hono/-/hono-4.13.26.tgz` で、`integrity` が contracts §3 の値と一致することを確かめる |
| T6 | 宣言(`^4.13.17`)が古いまま残り、ロックファイルなしでインストールすると脆弱な版が入る余地が残る | 宣言を `^4.13.26` に上げ、脆弱な範囲(`<4.13.26`)を宣言の時点で除く(FR-002) |
| T7 | 品質ゲートを迂回して push する | `--no-verify` は使わない。最初の push は、hono 更新のコミットのあとで `npm run verify` が成功してから行う(tasks.md の push の区切り) |

### 憲章 II・III との関係

新たに収集・保存・送信するデータはない。外部への送信、アナリティクス、CDN からの読み込みも追加しない。認証と日記の公開範囲を守る処理は、既存のテストを変えずにすべて通すことで、弱まっていないことを確かめる(T3)。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | ✅ | 既知の脆弱性を解消するための変更である。重大度が low で、影響を受けるアダプターを使っていなくても、例外を設けない。脅威と対策は上の節に書いた。push は品質ゲートの成功後に限る |
| II. サーバー保存とデータの最小化 | ✅ | データの扱いは変わらない |
| III. プライバシー保護 | ✅ | 外部への送信や外部の配信元は増えない。認証と公開範囲の処理は、既存のテストで確かめる(T3) |
| IV. データの保全と可搬性 | ✅ | 保存形式・エクスポートは変わらない |
| V. テスト駆動開発 | ✅ | 動作を追加・変更するコードはない(依存の更新のみ)。品質ゲートの `npm audit` が、修正前に失敗し修正後に成功する検査にあたる。既存のテストを変えずにすべて通して、回帰がないことを確かめる(research.md §5) |
| VI. シンプルさ | ✅ | 新しい依存は追加しない。既存の実行時依存のパッチ更新だけである。`overrides` などの設定も足さない。ADR は不要(research.md §4) |
| VII. DRY | ✅ | 該当なし |
| VIII. 明示的なエラー処理 | ✅ | 該当なし。品質ゲートやテストが失敗したら、作業を止めて報告する(spec の Edge Cases) |
| 品質ゲート | ✅ | 最初の push の前に `npm run verify` を実行する。E2E は PR の CI で全体を確かめる(FR-008)。ローカルで実行できる場合は push の前にも実行する |

**Phase 1 の設計後の再確認**: 違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/041-hono-security-update/
├── spec.md
├── plan.md                         # このファイル
├── research.md                     # 更新先の選定、手順、却下した代替案
├── data-model.md                   # データモデルの変更なし
├── quickstart.md                   # 検証の手順
├── contracts/
│   └── dependency-change.md        # 許される差分(実装担当と QA の照合先)
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/server/package.json   # dependencies の hono: ^4.13.17 → ^4.13.26
package-lock.json          # packages["apps/server"] の hono の宣言と、node_modules/hono の解決結果
```

それ以外のファイル(`apps/`、`packages/`、`e2e/`、各種設定、`.github/workflows/ci.yml`、`.githooks/`)は変えない。

**Structure Decision**: 既存の npm ワークスペース構成のまま、宣言とロックファイルだけを変える。

## Complexity Tracking

違反なし。
