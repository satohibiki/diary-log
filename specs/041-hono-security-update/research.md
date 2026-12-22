# Research: hono の脆弱性の修正(041)

調査日: 2026-12-23。調査は読み取りと、ロックファイルだけの試行で行った。試行は、リポジトリの外に `package.json` 群と `package-lock.json` を写したコピーで行った(`--package-lock-only --ignore-scripts`)。試行のあとはコピーを消した。リポジトリのファイルは変えていない。

## §1 勧告の内容と、更新先の候補

**勧告 GHSA-fchq-xxfc-3c5m**(low、2026-12-22 公開。"Hono: AWS Lambda adapters put the `Host` header into the request URL without a check, leading to path confusion behind an Application Load Balancer")の hono の影響範囲と修正版:

| 影響範囲 | 最初の修正版 |
|---|---|
| `<4.13.26` | 4.13.26 |

**4 系の候補**(`npm view hono versions`、2026-12-23 時点):

| 版 | 公開日 | 既知の勧告 |
|---|---|---|
| 4.13.26 | 2026-12-12 | 0 件 |
| 4.13.27 | 2026-12-14 | 0 件 |
| 4.13.28 | 2026-12-22 | 0 件 |

既知の勧告の件数は、GitHub Advisory Database で `ecosystem=npm&affects=hono@<版>` を検索して確かめた。4.13.25 は公開されていない。5 系(5.0.0〜5.0.5)はスコープ外である(spec)。

**本アプリでの影響**: `apps/server/src` で使っている hono の機能は `hono`、`hono/body-limit`、`hono/cookie`、`hono/route`、`hono/utils/http-status` だけである。影響を受ける `hono/aws-lambda`・`hono/lambda-edge` は使っていない。実際の危険は小さいが、憲章の品質ゲートは例外を認めないため更新する(spec Clarifications)。

## §2 更新先と手順の選定

- **Decision**: **hono 4.13.26** に更新する。宣言は `^4.13.26` とする。手順は次の 1 コマンドである。

  ```sh
  npm install -w @diary/server hono@4.13.26
  ```

- **Rationale**:
  - 修正を含み、既知の脆弱性がない、4 系の中で最も小さい更新である(FR-001、spec「最小限の更新」)。Spec Lead の指示(4.13.26)とも一致する。
  - このコマンドは、宣言(`apps/server/package.json`)とロックファイルを一度に更新する。宣言は npm の既定(`save-prefix` の `^`)で `^4.13.26` になる(FR-002)。
  - ロックファイルだけで試した結果、変わったのは `packages["apps/server"].dependencies.hono`(`^4.13.17` → `^4.13.26`)と `node_modules/hono`(4.13.17 → 4.13.26)の 2 か所だけだった。hono には依存がないため、ほかのパッケージは 1 つも変わらない(FR-006)。`apps/server/node_modules/hono` もできない(hono はルートに 1 つ)。
  - 試行後の `npm audit` は「found 0 vulnerabilities」だった(FR-003)。
  - `@hono/node-server` 2.1.6 の peer の範囲(`^4 || ^5.0.0-0`)に入るため、`@hono/node-server` を変える必要はない。
- **Alternatives considered**:
  - **`npm audit fix`**: ロックファイルの hono は、宣言の範囲で最新の **4.13.28** になる。宣言は `^4.13.17` のまま残るため、FR-002 を満たさない(ロックファイルなしでインストールすると、脆弱な版が入る余地がある)。さらに宣言を手で書き換えて `npm install` する必要があり、手順が増える。更新の幅も 4.13.26 より大きい。却下した。
  - **4.13.28(4 系の最新)**: 既知の勧告は 0 件で、使うことはできる。しかし 4.13.26 より変更の幅が大きく、利点(本アプリに関係する修正)が見当たらない。spec の「最小限の更新」と Spec Lead の指示に合わせて、4.13.26 を選んだ。今後のパッチ更新は、宣言の `^` の範囲で通常どおり受けられる。
  - **`overrides` で版を固定する**: 設定の追加は FR-005 と憲章 VI(シンプルさ)に反し、将来のパッチ更新も妨げる。却下した。
  - **`npm audit` のしきい値を上げる、または勧告を除外する**: 品質ゲートの緩和にあたり、憲章 I・V と FR-003 に反する(spec Clarifications)。却下した。
  - **5 系へのメジャー更新**: スコープ外(spec)。

## §3 4.13.17 → 4.13.26 の変更点

hono の GitHub のリリースノート(v4.13.18〜v4.13.26)を確かめた。すべて不具合の修正と小さな機能の追加で、破壊的な変更は書かれていない。本アプリに関係しうるものは次のとおり。

| 版 | 変更 | 本アプリへの影響 |
|---|---|---|
| 4.13.20 | `fix(cookie)`: 単独の `"` を Cookie の値として受け付けない | `hono/cookie` を使っている。不正な値をより厳しく拒む方向の変更で、本アプリが発行する Cookie の値には影響しない見込み。既存の認証の結合テスト・E2E で確かめる |
| 4.13.20、4.13.24 | `fix(utils/types)`: 型 `JSONParsed` の修正 | 型だけの変更。型検査(`npm run typecheck`)で確かめる |
| 4.13.22 | `fix(utils/body)`: `parseBody()` で `constructor.prototype` を含むキーを飛ばす | 守りが強まる方向。影響なし |
| 4.13.26 | GHSA-fchq-xxfc-3c5m の修正(AWS Lambda 用のアダプター) | 使っていない |

ほかの変更(JSX、クライアント、WebSocket、JWT、proxy、Lambda 用のアダプターなど)は、本アプリで使っていない機能である。

## §4 ADR の要否

- **Decision**: ADR は作らない。
- **Rationale**: 憲章が ADR を求めるのは「技術スタックや実行時依存の選定」「セキュリティに関わる設計判断」など。今回は、すでに選定済みの実行時依存のパッチ版を上げるだけで、新しい選定も設計の判断もない。更新先の判断とその根拠は、この research.md に残す。034 と同じ判断である。
- **Alternatives considered**: ADR を作る → 同じ種類の依存の更新のたびに ADR が増え、憲章 VI に反する。

## §5 テストの方針(憲章 V)

- **Decision**: 新しいテストは追加しない。次の 2 つで確かめる。
  - 修正前に失敗し、修正後に成功する検査: 品質ゲートの `npm audit`(修正前は low 1 件で失敗する。tasks.md T001 で確かめる)
  - 回帰がないことの確認: 既存の単体・結合テスト(vitest)と E2E(Playwright)を、変えずにすべて通す。テストの件数が更新前と同じであることも確かめる(SC-004)。E2E の全体は PR の CI で確かめる(FR-008)
- **Rationale**: 動作を追加・変更するコードはない。hono のルーティング・Cookie・本文の大きさの制限は、既存の結合テストと E2E がすでに通している。
- **Alternatives considered**: hono の版を確かめるテストを足す → `npm audit` と重複し、知識が 2 か所になる(憲章 VII)。

## §6 push の進め方

- **Decision**: spec・plan・tasks のコミットは、ブランチ `041-hono-security-update` にローカルで積む。hono 更新のコミットのあと `npm run verify` が成功してから、`--no-verify` を使わずに 1 回で push する。push は実装担当(Implementer)が行う。
- **Rationale**: `pre-push` フックは `npm run verify` を実行し、hono の更新前は `npm audit` で必ず失敗する。憲章 I も、既知の脆弱性がある状態での push を禁じている。034 で Spec Lead が認めた進め方、および本 Issue での Spec Lead の指示に従う。
