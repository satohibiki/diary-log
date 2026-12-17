# Implementation Plan: vite の critical な脆弱性を修正して main の品質ゲートを通す

**Branch**: `034-vite-security-update` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/034-vite-security-update/spec.md`

## Summary

開発用の依存 vite を 8.3.6 から **8.4.4** に更新し、GHSA-p4f5-76q4-ffq7(critical、vite 8.3.0〜8.3.6)を解消する。変更するのは `apps/web/package.json` の vite の宣言(`^8.3.6` → `^8.4.4`)と `package-lock.json` の 2 ファイルだけである。ロックファイルの変化は、vite 自身とその依存のツリーに限る(rolldown 1.2.16 → 1.5.1 など。一覧は [contracts/dependency-change.md](./contracts/dependency-change.md))。アプリのソース・テスト・設定・CI の定義は変えない。

手順は「`npm audit fix` で更新 → 宣言を `^8.4.4` に揃える → `npm install` でロックファイルを同期」とする(research.md §2)。2026-12-18 に設計担当がロックファイルだけで試し(`--package-lock-only`)、次の結果を確認したうえで元に戻した。

- `npm audit` は「found 0 vulnerabilities」
- vite は 1 つだけで、ルートの `node_modules/vite` に置かれる(ワークスペースの下に別のコピーはできない)
- vite の依存ツリーの外にある依存は変わらない

## Technical Context

**Language/Version**: TypeScript ~6.0.3、Node.js >=26 <27(`.nvmrc`)、npm 11 系(ワークスペース構成)

**Primary Dependencies**: 変更対象は vite(開発用の依存、`apps/web` の devDependencies)のみ。vite を使うもの: `@vitejs/plugin-react` ^6.2.1(peer `vite ^8.0.0`)、vitest ^5.1.0(peer `vite ^6.4.0 || ^7.0.0 || ^8.0.0`)、Playwright の webServer(`npm run dev`、`vite build` + `vite preview`)

**Storage**: 変更なし(N/A)

**Testing**: 既存の品質ゲート `npm run verify`(typecheck → lint → vitest → `npm audit` → secretlint)と、既存の E2E(`npm run test:e2e`、Playwright)。新しいテストは追加しない(research.md §5)

**Target Platform**: 開発者の端末と GitHub Actions(ubuntu-latest)。本番の実行環境には影響しない(vite は開発・ビルド用の依存)

**Project Type**: Web アプリ(npm ワークスペース: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: N/A

**Constraints**: 変更は依存関係の宣言とロックファイルだけ(FR-005)。vite の依存ツリーの外にある依存は変えない(FR-006)。新しい実行時依存は追加しない(FR-007)。`pre-push` フックは迂回しない

**Scale/Scope**: 変更するファイルは 2 つ(`apps/web/package.json`、`package-lock.json`)と本フィーチャーの文書

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

なし。日記・メールアドレス・認証情報などのデータの種類、保存先、送信先、保存期間はどれも変わらない。vite は開発用サーバーとビルドに使う道具で、本番の実行時には動かない。

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|---|---|
| T1 | **GHSA-p4f5-76q4-ffq7**: 開発用サーバー(`vite` / `vite preview`)をネットワークに公開した状態で、遠隔からコードを実行される。開発者の端末にある `.env`(暗号鍵・HMAC 秘密値)や開発用の DB の内容が漏れるおそれがある | 修正を含む 8.4.4 に更新する。修正は 8.3.7 から入っており、8.4.0(2026-11-26 公開)以降はすべて修正済み。勧告の影響範囲(`>=8.3.0 <8.3.7` など)に 8.4 系は入っていない(research.md §1) |
| T2 | 更新で入る推移的な依存(rolldown 1.5.1 など)に、既知の脆弱性がある | 品質ゲートの `npm audit` で 0 件を確かめる(FR-003)。設計時に、GitHub Advisory Database で vite 8.4.4 に該当する勧告がないことも確かめた(research.md §1) |
| T3 | 依存関係の解決のついでに、関係のない依存が更新される(差分の確認が難しくなり、挙動が変わるおそれが増える) | `npm dedupe` と `npm update` は使わない(dedupe は関係のない `ignore` 7.0.14 → 7.0.18 も上げることを確かめた。research.md §2)。ロックファイルの差分が [contracts/dependency-change.md](./contracts/dependency-change.md) の一覧と一致することを確かめる |
| T4 | ロックファイルが改ざんされた、または想定外の取得元を指す | 追加・変更される項目の `resolved` がすべて `https://registry.npmjs.org/` であることと、`integrity` が付いていることを確かめる(contracts/dependency-change.md §3) |
| T5 | 宣言(`^8.3.6`)が古いまま残り、ロックファイルなしでインストールすると脆弱な版が入る余地が残る | 宣言を `^8.4.4` に上げ、脆弱な範囲(8.3.0〜8.3.6)を宣言の時点で除く(FR-002) |
| T6 | 品質ゲートを迂回して push する | `--no-verify` は使わない。最初の push は、vite 更新のコミットのあとで `npm run verify` が成功してから行う(tasks.md の push の区切り) |

### 憲章 II・III との関係

新たに収集・保存・送信するデータはない。外部への送信、アナリティクス、CDN からの読み込みも追加しない。ビルド結果(`apps/web/dist`)は、引き続き同じ配信元から配る。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | ✅ | 既知の脆弱性を解消するための変更である。脅威と対策は上の節に書いた。push は品質ゲートの成功後に限る |
| II. サーバー保存とデータの最小化 | ✅ | データの扱いは変わらない |
| III. プライバシー保護 | ✅ | 外部への送信や外部の配信元は増えない。追加される依存は開発用(`dev: true`)だけ |
| IV. データの保全と可搬性 | ✅ | 保存形式・エクスポートは変わらない |
| V. テスト駆動開発 | ✅ | 動作を追加・変更するコードはない(依存の更新のみ)。既存のテストを変えずにすべて通すことで回帰がないことを確かめる。品質ゲートの `npm audit` が、修正前に失敗し修正後に成功する検査にあたる(research.md §5) |
| VI. シンプルさ | ✅ | 実行時依存は追加しない(vite は devDependencies)。`overrides` などの設定も足さない。ADR は不要(research.md §4) |
| VII. DRY | ✅ | 該当なし |
| VIII. 明示的なエラー処理 | ✅ | 該当なし。品質ゲートやテストが失敗したら、作業を止めて報告する(spec の Edge Cases) |
| 品質ゲート | ✅ | 最初の push の前に `npm run verify` を実行する。E2E も push の前にローカルで実行する(環境がない場合は tasks.md T005 の扱い) |

**Phase 1 の設計後の再確認**: 違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/034-vite-security-update/
├── spec.md
├── plan.md                         # このファイル
├── research.md                     # 更新先の選定、手順、却下した代替案
├── data-model.md                   # データモデルの変更なし
├── quickstart.md                   # 検証の手順
├── contracts/
│   └── dependency-change.md        # 許されるロックファイルの差分(QA の照合先)
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/web/package.json   # devDependencies の vite: ^8.3.6 → ^8.4.4
package-lock.json       # vite とその依存ツリーの解決結果
```

それ以外のファイル(`apps/`、`packages/`、`e2e/`、各種設定、`.github/workflows/ci.yml`、`.githooks/`)は変えない。

**Structure Decision**: 既存の npm ワークスペース構成のまま、宣言とロックファイルだけを変える。

## Complexity Tracking

違反なし。
