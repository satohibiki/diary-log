# Contract: 依存関係の変更(041)

この機能が外部に公開するインターフェース(API・画面・データ形式)は変わらない。この文書は、hono を更新するコミットの差分が満たすべき条件を決める。実装担当と QA は、差分をこの文書と照らし合わせる。

## §1 変更してよいファイル

`git diff --name-only origin/main...HEAD` が、次のファイルだけを返すこと(FR-005、SC-005)。

- `apps/server/package.json`
- `package-lock.json`
- `specs/041-hono-security-update/` の下の文書

## §2 宣言の変更

`apps/server/package.json` の差分は、次の 1 行だけであること。

```diff
-    "hono": "^4.13.17",
+    "hono": "^4.13.26",
```

## §3 ロックファイルの変更

`git diff origin/main...HEAD -- package-lock.json` の変更は、次の 2 か所だけであること(2026-12-23 に設計担当が試行した結果)。

| キー | 項目 | 変更前 | 変更後 |
|---|---|---|---|
| `packages["apps/server"].dependencies` | `hono` | `^4.13.17` | `^4.13.26` |
| `packages["node_modules/hono"]` | `version` | `4.13.17` | `4.13.26` |
| 同上 | `resolved` | `https://registry.npmjs.org/hono/-/hono-4.13.17.tgz` | `https://registry.npmjs.org/hono/-/hono-4.13.26.tgz` |
| 同上 | `integrity` | `sha512-vZIcbkvjOR5hHRWERbGkr8fGfF0GGM1ooYkuH448iO3b2AdVEr3AXZSw4Z3Kn+1L5z0CVoVeyV29VGYmFh05kQ==` | `sha512-VHFrQfA69ha3J0bpxZ0P0GgoKVv6vMH6kmhYC5jmWfRrDt3z5GspR7UrCSyDAc63reI9VvsfdWvPUXjzNU3xYQ==` |

あわせて、次をすべて満たすこと。

- `apps/server/node_modules/hono` などの、ワークスペースの下の hono のキーが 1 つもない(hono がルートの 1 つだけである)。
- `node_modules/hono` の `license`(`MIT`)と `engines`(`node >=16.9.0`)は変わらない。
- 上の一覧にない依存(例: `@hono/node-server`、`zod`、`vite`)の版は変わらない。追加・削除されるパッケージもない(FR-006、FR-007)。

### 一覧と一致しない場合

- **hono 4.13.26 に新しい勧告が公開され、`npm audit` が 0 件にならない場合**: 既知の勧告がない、より新しい 4 系の版(例: 4.13.28)を選び直す。宣言とロックファイルはその版に合わせる(`npm install -w @diary/server hono@<版>`)。選び直した理由と版を、コミットメッセージと Issue の報告に書く(spec の Edge Cases)。4 系に該当する版がない場合は、止めて人間に相談する。
- **hono 以外の依存が変わる、または追加・削除される場合**: コミットせずに止めて報告する(spec の Edge Cases)。
- **hono 以外の依存に既知の脆弱性が出る場合**: ほかの依存を更新して解消しない。止めて報告し、本仕様に含めるかを人間に確かめる(spec の Edge Cases)。

## §4 検査の結果

- `npm audit`: `found 0 vulnerabilities`(重大度を問わず 0 件。FR-003)
- `npm ls hono`: `hono@4.13.26` だけが見える(`@diary/server` と `@hono/node-server` からの参照は同じ 1 つ。`deduped`)
- `npm run verify`: 成功(FR-004)
- PR の CI(ジョブ `verify`。「Run npm run verify」と「Run npm run test:e2e」): 成功(FR-008)
