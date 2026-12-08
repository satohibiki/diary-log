# Quickstart: パスキーでのログインでもメールアドレスを使えるようにする

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-08

## 前提

- 既存の開発環境(`compose.yaml` の PostgreSQL と Mailpit、`.env`)。マイグレーションの追加はない。
- パスキーの手動確認は Chromium(DevTools の WebAuthn で仮想認証器を有効にする)か、パスキーに対応した実機。

## 自動テスト

```sh
npm run verify                                                    # 品質ゲート(型検査、lint、テスト、audit、secrets)
npx vitest run apps/server/tests/integration/passkey-email-login.test.ts
npx vitest run apps/server/tests/integration/login.test.ts apps/server/tests/integration/log-safety.test.ts
npx vitest run apps/web/tests/auth.test.tsx
npx playwright test e2e/auth.spec.ts --project=chromium
```

## 手動の確認(spec の受け入れ例との対応)

| # | 手順 | 期待 | 対応 |
|---|---|---|---|
| 1 | パスキーを登録したアカウントでログアウトし、登録済みのメールアドレスを入力して「パスキーでログイン」 | ログインできる。OTP は求められない | US1-1、US1-3、SC-001 |
| 2 | 1 を `Taro@Example.com` のように大文字を混ぜ、前後に空白を付けて | ログインできる | US1-2 |
| 3 | ID を入力して「パスキーでログイン」 | これまでどおりログインできる | US2-1、SC-002 |
| 4 | 未登録のメールアドレス、`a@@b`、`abc!`、未登録の ID を入力して自分のパスキーで認証 | どれも「ID・メールアドレス、またはパスキーが正しくありません」。「入力内容を確認してください」は出ない | US1-6、US3-2、SC-005 |
| 5 | 別のアカウントのメールアドレスを入力し、自分のパスキーで認証 | 4 と同じ表示。どちらのアカウントにもログインしない | US1-5、SC-004 |
| 6 | 同じメールアドレスのアカウントを2つ作り、そのアドレスで正しいパスキーを使う | 4 と同じ表示。ID なら成功 | US1-8 |
| 7 | 入力欄を空のまま「パスキーでログイン」 | 端末のダイアログが出ず、「ID またはメールアドレスを入力してください」 | US3-1 |
| 8 | 端末のダイアログをキャンセル | 「パスキーの操作がキャンセルされたか、時間切れになりました。…」(変更なし) | US3-4 |
| 9 | 失敗の後の画面 | ログイン画面のまま、入力した識別子が残り、案内が表示されている | US3-3、US3-5 |
| 10 | 同じ IP から識別子を変えて6回続けて失敗 | 6回目は回数制限のメッセージ。別の IP(別の回線)からはログインできる | FR-008 |
| 11 | サーバーのログを確認 | 入力したメールアドレス、ID、パスキーの情報が出ていない | FR-013、SC-006 |
