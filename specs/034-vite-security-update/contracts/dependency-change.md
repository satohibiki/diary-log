# Contract: 依存関係の変更(034)

この機能が外部に公開するインターフェース(API・画面・データ形式)は変わらない。この文書は、vite を更新するコミットの差分が満たすべき条件を決める。実装担当と QA は、差分をこの文書と照らし合わせる。

## §1 変更してよいファイル

`git diff --name-only origin/main...HEAD` が、次のファイルだけを返すこと(FR-005、SC-005)。

- `apps/web/package.json`
- `package-lock.json`
- `specs/034-vite-security-update/` の下の文書

## §2 宣言の変更

`apps/web/package.json` の差分は、次の 1 行だけであること。

```diff
-    "vite": "^8.3.6"
+    "vite": "^8.4.4"
```

`package-lock.json` の `packages["apps/web"].devDependencies.vite` も `^8.4.4` になっていること。

## §3 ロックファイルの変更

`package-lock.json` の `packages` の変更は、次の一覧と一致すること(2026-12-18 に設計担当が試行した結果)。

| キー | 変更前 | 変更後 |
|---|---|---|
| `node_modules/vite` | 8.3.6 | 8.4.4 |
| `node_modules/rolldown` | 1.2.16 | 1.5.1 |
| `node_modules/@rolldown/binding-*`(既存の各プラットフォーム) | 1.2.16 | 1.5.1 |
| `node_modules/@rolldown/binding-wasm32-wasi` | なし | 1.5.1(optional) |
| `node_modules/@oxc-project/types` | 0.156.0 | 0.163.0 |
| `node_modules/postcss` | 8.5.32 | 8.5.35 |
| `node_modules/source-map-js` | 1.2.2 | 1.3.0 |
| `node_modules/napi-windows-process-start-time` | なし | 0.1.0(optional、win32) |

あわせて、次をすべて満たすこと。

- `apps/web/node_modules/` で始まるキーが 1 つもない(vite がルートの 1 つだけである)。
- 追加・変更された項目はすべて `"dev": true` である(実行時依存は増えない。FR-007)。
- 追加・変更された項目の `resolved` はすべて `https://registry.npmjs.org/` で始まり、`integrity` がある。
- 上の一覧にない依存(例: `ignore`、`vitest`、`@vitejs/plugin-react`)の版は変わらない(FR-006)。

### 一覧と一致しない場合

作業中に vite・rolldown などの新しい版が公開されると、`npm audit fix` の結果が上の一覧と変わることがある。その場合は次のとおりにする。

- 変化が vite の依存ツリーの中だけで、vite が 8 系のままであり、`npm audit` が 0 件であれば、進めてよい。宣言は、ロックファイルの vite の版に合わせる(例: 8.4.5 なら `^8.4.5`)。実際の差分の一覧を、コミットメッセージと Issue の報告に書く。
- vite の依存ツリーの外の依存が変わる場合、または vite が 8 系でなくなる場合は、コミットせずに止めて報告する(spec の Edge Cases)。

## §4 検査の結果

- `npm audit`: `found 0 vulnerabilities`(重大度を問わず 0 件。FR-003)
- `npm ls vite`: どの依存元からも `vite@8.4.4` が 1 つだけ見える(`deduped`)
- `npm run verify`: 成功(FR-004)
