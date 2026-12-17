# Data Model: vite の critical な脆弱性の修正(034)

データモデルの変更はない。

- 新しいエンティティ、項目、テーブル、保存形式、マイグレーションはない。
- 日記・利用者・認証情報の扱い(暗号化、保存先、送信先、保存期間)は変わらない。
- エクスポート・インポートの形式は変わらない。

この機能で扱うのは、依存関係の宣言(`apps/web/package.json`)とロックファイル(`package-lock.json`)だけである。許される変更は [contracts/dependency-change.md](./contracts/dependency-change.md) に書いた。
