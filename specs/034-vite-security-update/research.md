# Research: vite の critical な脆弱性の修正(034)

調査日: 2026-12-18。調査は読み取りと、ロックファイルだけの試行(`--package-lock-only --ignore-scripts`。試行のあとは元に戻した)で行った。

## §1 勧告の内容と、更新先の候補

**勧告 GHSA-p4f5-76q4-ffq7**(critical、2026-12-16 公開、"Vite: Network-exposed development server permits remote code execution")の vite の影響範囲と修正版:

| 影響範囲 | 修正版 |
|---|---|
| `>=8.3.0 <8.3.7` | 8.3.7 |
| `>=8.2.0 <8.2.5` | 8.2.5 |
| `>=8.0.0 <8.1.7` | 8.1.7 |
| (7 系以前は省略) | |

8.4 系は影響範囲に入っていない。8.4.0(2026-11-26)は修正版 8.3.7(2026-11-09)より後に公開されている。

**8 系の候補**(`npm view vite versions`): 8.3.7、8.3.8、8.4.0、8.4.1、8.4.2、8.4.3、8.4.4。

**候補の既知の脆弱性**: GitHub Advisory Database で `affects=vite@<版>` を検索した結果、8.3.7・8.3.8・8.4.0・8.4.4 はいずれも該当する勧告が 0 件だった。

## §2 更新先と手順の選定

- **Decision**: **vite 8.4.4** に更新する。宣言は `^8.4.4` とする。手順は次のとおり。
  1. `npm audit fix`
  2. `apps/web/package.json` の vite の宣言を `^8.4.4` に書き換える
  3. `npm install`(ロックファイルの `packages[""]`/ワークスペースの宣言を同期する)
- **Rationale**:
  - 修正を含み、既知の脆弱性がなく、8 系の中にある(FR-001、メジャー更新はしない)。
  - 上の手順をロックファイルだけで試したところ、`npm audit` は 0 件、vite はルートに 1 つだけで、vite の依存ツリーの外の依存は変わらなかった(差分の一覧は contracts/dependency-change.md)。
  - リリースノート(8.3.7〜8.4.4)を確認した。8.4.0 には `optimizeDeps.rollupOptions` の削除と `--configLoader=runner` の非推奨化がある。どちらもこのリポジトリでは使っていない(`apps/web/vite.config.ts`、`vitest.config.ts`、package.json のスクリプトで検索して 0 件)。ほかは機能追加と不具合の修正だけで、破壊的な変更は見当たらない。
  - Spec Lead が挙げた候補(8.4.0〜8.4.4)の中で、最新のパッチである。
- **Alternatives considered**:
  - **8.3.8(パッチ更新のみ)**: 版の上がり幅が最も小さく、最初の候補だった。しかし npm の通常の手順では、ルートの vite を 8.3.8 にできなかった。
    - `npm install -w @diary/web -D vite@8.3.8`: ルートに 8.3.6 が残り、`apps/web/node_modules/vite`(8.3.8)が別にできる。`npm audit` は失敗のまま。
    - さらに `npm dedupe`: ルートが 8.4.4 になる。加えて、関係のない `ignore` 7.0.14 → 7.0.18 も上がる(FR-006 違反)。
    - ルートを 8.3.8 に固定するには、ルートの package.json に `overrides` を足す必要がある。設定の追加は FR-005 と憲章 VI(シンプルさ)に反する。将来のパッチ更新も妨げる。
    - そのため却下した。
  - **`npm audit fix` だけ**: ロックファイルは 8.4.4 になるが、宣言は `^8.3.6` のまま残る。FR-002 を満たさない(ロックファイルなしでインストールすると脆弱な版が入る余地がある)。宣言の更新を加えた上の手順を選んだ。
  - **`npm install -w @diary/web -D vite@^8.4.4`**: ルートに 8.3.6 が残り、ワークスペースの下に 8.4.4 ができる(vite が 2 つになり、vitest は脆弱な 8.3.6 を使う)。却下。
  - **メジャー更新(9 系)**: スコープ外(spec)。

## §3 vite と一緒に変わる推移的な依存

上の手順で変わるものは、すべて vite の依存ツリーの中にあり、すべて開発用(`dev: true`)である。

| パッケージ | 変化 | 理由 |
|---|---|---|
| vite | 8.3.6 → 8.4.4 | 本体 |
| rolldown(と各プラットフォームの `@rolldown/binding-*`) | 1.2.16 → 1.5.1 | vite 8.4.4 が `rolldown ~1.5.0` を要求する |
| `@rolldown/binding-wasm32-wasi` | 追加(1.5.1、optional) | rolldown 1.5.1 の optional な依存 |
| `@oxc-project/types` | 0.156.0 → 0.163.0 | rolldown 1.5.1 の依存 |
| postcss | 8.5.32 → 8.5.35 | vite 8.4.4 が `^8.5.35` を要求する |
| source-map-js | 1.2.2 → 1.3.0 | postcss 8.5.35 の依存 |
| napi-windows-process-start-time | 追加(0.1.0、optional、win32 のみ) | vite 8.4.4 の optional な依存 |

実行時依存(`apps/web` の dependencies、`apps/server`、`packages/shared`)は変わらない(FR-007)。

## §4 ADR の要否

- **Decision**: ADR は作らない。
- **Rationale**: 憲章が ADR を求めるのは「技術スタックや実行時依存の選定」「セキュリティに関わる設計判断」など。今回は既存の開発用の依存の版を上げるだけで、技術の選定も設計の判断もない。更新先の判断とその根拠は、この research.md に残す。
- **Alternatives considered**: ADR を作る → 同じ種類の依存の更新のたびに ADR が増え、憲章 VI に反する。

## §5 テストの方針(憲章 V)

- **Decision**: 新しいテストは追加しない。次の 2 つで確かめる。
  - 修正前に失敗し、修正後に成功する検査: 品質ゲートの `npm audit`(修正前は critical 1 件で失敗する。tasks.md T001 で確かめる)
  - 回帰がないことの確認: 既存の単体・結合テスト(vitest)と E2E(Playwright)を、変えずにすべて通す。テストの件数が更新前と同じであることも確かめる(SC-004)
- **Rationale**: 動作を追加・変更するコードはない。憲章 V は「動作を変えない設定の調整」を TDD の対象外としている。vite のビルド・開発用サーバー・vitest の変換は、既存の E2E(`npm run dev`、`vite build` + `vite preview` を使う)と vitest がすでに使っている。
- **Alternatives considered**: vite の版を確かめるテストを足す → `npm audit` と重複し、知識が 2 か所になる(憲章 VII)。

## §6 push の進め方

- **Decision**: spec・plan・tasks のコミットは、ブランチ `034-vite-security-update` にローカルで積む。vite 更新のコミットのあと `npm run verify` が成功してから、`--no-verify` を使わずに 1 回で push する。
- **Rationale**: `pre-push` フックは `npm run verify` を実行し、vite の更新前は `npm audit` で必ず失敗する。憲章 I も、既知の脆弱性がある状態での push を禁じている。Spec Lead が例外として認めた進め方(PALH-32 のコメント)に従う。
