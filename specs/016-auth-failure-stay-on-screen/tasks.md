---

description: "本人確認の誤入力で /login に移されないようにする の実装タスク"
---

# Tasks: 本人確認の誤入力で /login に移されないようにする

**Input**: Design documents from `/specs/016-auth-failure-stay-on-screen/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/auth-failure.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。不具合の修正なので、不具合を再現して失敗するテストを先に追加する(T004、T005、T006)。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。

**Organization**: 共通の原因(API クライアントの 401 の判定)を Phase 2 で直し、そのうえで操作ごとの文言と入力の保持をユーザーストーリーごとに固定する。1つのタスクは1回のコミットで終わる大きさにする。

**計画で済んでいること**: 依存関係の追加なし。マイグレーションなし。ADR-0017 は計画の段階で作成済み(T001)。

**テストが書いた時点で通る場合の扱い**: T002 はサーバーの既存の振る舞いを契約として固定するテストで、書いた時点で通る(サーバーは変えないため)。US1 の一部のテストは、T007 の修正の後に書くと通る(既存の画面の作りで入力が残るため。research §5)。いずれも回帰の防止として残し、通ったことをコミットメッセージに書く。失敗させるために期待値を変えない。

**既存のテストの変更**: なし。`apps/web/tests/security-settings.test.tsx` の「keeps the dialog open and shows the failure for a wrong password」は期待値を変えない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US5)

---

## Phase 1: Setup

依存関係・設定の追加はない。

- [x] T001 `docs/adr/0017-auth-failure-vs-session-expiry.md` を作成する。Solution Architect が計画の段階で作成済み。文書だけのため TDD の対象外

---

## Phase 2: Foundational(すべてのストーリーの前提。ここで不具合の原因を直す)

**Purpose**: サーバーの 401 の `type` を契約として固定し、Web の API クライアントが `authentication-failed` でログイン画面へ移さないようにする。操作ごとの文言の変換関数を用意する。

- [x] T002 [P] `apps/server/tests/integration/auth-failure-type.test.ts` を新規作成し、contracts/auth-failure.md §1 の契約を固定する(FR-001、FR-006、FR-010)。既存の `tests/helpers/flows.ts`・`users.ts` でログイン済みのセッションを作る:
  - 誤入力が 401 `{ type: 'authentication-failed' }` になる: `POST /auth/step-up/password`(誤ったパスワード)、`POST /me/email-change/verify`(誤った OTP、送信済みの OTP がある状態)、`PUT /me/password`(誤った現在のパスワード)、`POST /auth/step-up/verify` と `POST /me/passkeys/finish`(存在しない・期限切れのチャレンジ ID)
  - 誤入力の後、パスワードは変わらず、メールアドレスも変わらず、同じセッションで `GET /me` が 200(セッションが無効にならない)
  - セッションを無効にした後(クッキーなし、または `revokeAllForUser` の後)は、**正しい**パスワード・OTP でも 401 `{ type: 'unauthorized' }` になる(US5-2)
  - サーバーを変えないため書いた時点で通る。通ったことをコミットメッセージに書く
- [x] T003 `packages/shared/src/problem.ts` を新規作成して `export const AUTHENTICATION_FAILED_TYPE = 'authentication-failed';` を置き、`packages/shared/src/index.ts` に `export * from './problem.ts';` を加える。`apps/server/src/platform/errors.ts` の `authenticationFailed` でこの定数を使う。振る舞いを変えないリファクタリング(T002 と既存のテストが通ることで確かめる。research §3)
- [x] T004 [P] `apps/web/tests/api-client.test.ts` に、不具合を再現するテストを書く(失敗を確認してコミット。contracts §3):
  - `api()` で 401 `{ type: 'authentication-failed' }` のとき、`setUnauthorizedHandler` に登録した spy が**呼ばれず**、`ApiError`(status 401、problem.type `authentication-failed`)が投げられる
  - `apiBlob()` でも同じ
  - 401 `{ type: 'unauthorized' }` と、problem+json でない 401(`contentType: 'text/plain'`)では spy が呼ばれる(安全側。既存の「calls the unauthorized handler on 401」に加えて、本文が problem でない場合を追加)
- [x] T005 [P] `apps/web/tests/app-shell.test.tsx` に、アプリ全体の結線で不具合を再現するテストを書く(失敗を確認してコミット): `renderRoutes(appRoutes, ['/settings/security'])` で描画し(`GET /api/v1/me` は `hasPassword: true` の利用者、`/me/passkeys`、ヘッダーの未読数など画面が読む API を `mockFetch` で返す)、新しいメールアドレスを入力して「確認メールを送る」→ 本人確認のダイアログで誤ったパスワード → `POST /auth/step-up/password` が 401 `authentication-failed`。`router.state.location.pathname` が `/settings/security` のまま、ダイアログの `role="alert"` が表示される。現在は `/login` に移って失敗する
- [x] T006 [P] `e2e/auth.spec.ts` に E2E を追加する(失敗を確認してコミット。SC-001、SC-002): `signUp` したアカウントで `/settings/security` を開き、(1) メールアドレスの変更の本人確認で誤ったパスワード → URL が `/settings/security` のまま、ダイアログに `role="alert"` が出る → 正しいパスワードで OTP の入力へ進む、(2) 誤った OTP(8桁)→ URL が変わらず alert が出る、入力した OTP が残る → `fetchOtp` で受け取った正しい OTP で「メールアドレスを変更しました」、(3) パスワードの変更で誤った現在のパスワード → URL が変わらず alert が出る → 正しい現在のパスワードで変更できる。文言の厳密な一致は画面のテストに任せ、ここでは URL・alert・完了を確かめる
- [x] T007 `apps/web/src/lib/api-client.ts` の `api()` と `apiBlob()` で、`res.status === 401 && problem.type !== AUTHENTICATION_FAILED_TYPE` のときだけ `onUnauthorized()` を呼ぶ(`@diary/shared` から定数を import)。`setUnauthorizedHandler` のコメントを「ログイン切れの 401」に直す。T004、T005、T006 を通す(research §2、ADR-0017)
- [x] T008 [P] `apps/web/tests/credential-error.test.ts` を新規作成し、`explainCredentialError(error, message)` の単体テストを書く(失敗を確認してコミット。contracts §4): `ApiError(401, { type: 'authentication-failed' })` → `UserFacingError(message)`。`ApiError(401, { type: 'unauthorized' })`、`ApiError(429, …)`、`ApiError(0, network)`、`ApiError(422, …)`、`Error` はそのまま同じオブジェクトを返す
- [x] T009 `apps/web/src/lib/credential-error.ts` を新規作成し、`explainCredentialError` を実装する(`password-errors.ts` の `explainPasswordError` と同じ形)。T008 を通す

**Checkpoint**: どの画面でも、誤入力で `/login` に移らなくなる(MVP)。ログイン切れでは従来どおり移る。

---

## Phase 3: User Story 1 - 本人確認のパスワードを誤っても、同じ画面でやり直せる (Priority: P1) 🎯 MVP

**Goal**: メールアドレスの変更、パスキーの追加・削除、退会の前の本人確認で、パスワードを誤っても画面にとどまり、入力が残り、正しいパスワードで続けられる。ログイン切れ(`unauthorized`)は誤入力の文言にしない。

**Independent Test**: 本人確認のダイアログで誤ったパスワード → 同じダイアログに「パスワードが正しくありません」、入力が残る → 正しいパスワードで元の操作が進む。

### Tests for User Story 1

- [x] T010 [P] [US1] `apps/web/tests/security-settings.test.tsx` に本人確認のテストを追加する(失敗を確認してコミット)。各テストで `setUnauthorizedHandler` に spy を登録し、後片付けで戻す:
  - メールアドレスの変更: 誤ったパスワード → spy が呼ばれない、ダイアログに「パスワードが正しくありません」、ダイアログのパスワードの入力と「新しいメールアドレス」の入力が残る(US1-1)→ `step-up/password` を 204 にして再度確認 → alert が消え、`POST /me/email-change/start` が送られて OTP の入力欄が出る(US1-2)
  - パスキーの追加: 誤ったパスワードの後に正しいパスワードで `me/passkeys/options` と `finish` に進む。「新しいパスキーの名前」の入力が残る(US1-3)
  - パスキーの削除: 誤ったパスワード → `DELETE /me/passkeys/p1` が送られない → 正しいパスワードで送られる(US1-4、FR-010)
  - エラーの表示中に「キャンセル」→ ダイアログが閉じ、設定画面のまま(US1-6)
  - `step-up/password` が 429 `too-many-requests` → spy が呼ばれず、ダイアログにサーバーの title(「試行回数が上限に達しました…」)が出る(FR-008)
  - `step-up/password` が 401 `unauthorized` → spy が**呼ばれ**、「パスワードが正しくありません」を表示しない(US5-2、research §4)。現在の `StepUpDialog` は 401 をすべて誤入力の文言にするので失敗する
- [x] T011 [P] [US1] `apps/web/tests/profile.test.tsx` に退会の本人確認のテストを追加する(失敗を確認してコミット): `hasPassword: true` で、確認の後の本人確認に誤ったパスワード → `DELETE /api/v1/me` が送られない、spy が呼ばれない、「パスワードが正しくありません」が出る → 正しいパスワードで `DELETE /api/v1/me` が送られる(US1-5、FR-010)

### Implementation for User Story 1

- [x] T012 [US1] `apps/web/src/features/auth/StepUpDialog.tsx` の `PasswordStepUp` で、`error.status === 401` の判定をやめ、`explainCredentialError(error, 'パスワードが正しくありません')` を使う。T010、T011 を通す(ProfilePage.tsx は `useStepUp` を使うだけなので変更しない見込み。必要なら同じタスクで直す)

**Checkpoint**: US1 の受け付け例 1〜6 がテストで確かめられる。

---

## Phase 4: User Story 2 - メールアドレスの変更のワンタイムパスワードを誤っても、やり直せる (Priority: P1)

**Goal**: OTP を誤っても OTP の入力欄にとどまり、入力が残り、同じ OTP でやり直せる。

**Independent Test**: OTP の入力欄で誤った OTP → 「ワンタイムパスワードが正しくないか、有効期限が切れています」、入力が残る → 正しい OTP で「メールアドレスを変更しました」。

### Tests for User Story 2

- [x] T013 [US2] `apps/web/tests/security-settings.test.tsx` に OTP のテストを追加する(失敗を確認してコミット): 本人確認と `email-change/start` を通して OTP の入力欄を出した後、`POST /me/email-change/verify` が 401 `authentication-failed` → spy が呼ばれない、OTP の入力欄のまま(「確認メールを送る」に戻らない。FR-004)、「ワンタイムパスワードが正しくないか、有効期限が切れています」が出る、入力した OTP が残る(US2-1、US2-3)→ verify を 204 にして再送信 → 「メールアドレスを変更しました」(US2-2)。`email-change/start` は1回しか送られていない

### Implementation for User Story 2

- [x] T014 [US2] `apps/web/src/features/auth/SecuritySettings.tsx` の `EmailChange` の `verify` で、`api('/me/email-change/verify', …)` の例外を `explainCredentialError(error, 'ワンタイムパスワードが正しくないか、有効期限が切れています')` にして投げ直す。T013 を通す

**Checkpoint**: US2 の受け付け例 1〜3 がテストで確かめられる。

---

## Phase 5: User Story 3 - パスワードの変更で現在のパスワードを誤っても、やり直せる (Priority: P1)

**Goal**: 現在のパスワードを誤っても画面にとどまり、3つの入力が残り、直して変更できる。

**Independent Test**: 誤った現在のパスワードと有効な新しいパスワード → 「現在のパスワードが正しくありません」、3つの入力が残る → 直すと変更できる。

### Tests for User Story 3

- [x] T015 [US3] `apps/web/tests/security-settings.test.tsx` にパスワードの変更のテストを追加する(失敗を確認してコミット): `hasPassword: true`、`PUT /me/password` が 401 `authentication-failed` → spy が呼ばれない、「現在のパスワードが正しくありません」が出る、現在・新しい・確認の3つの入力が残る、`setMe` が呼ばれず成功の通知が出ない(US3-1、FR-010)→ PUT を 204 にして再送信 → 「パスワードを変更しました。ほかの端末はログアウトされました」(US3-2)。PUT が 429 のときはサーバーの title が出て spy が呼ばれない(FR-008)。新しいパスワードの条件の 422 は従来どおり `explainPasswordError` の文言になる(回帰防止)

### Implementation for User Story 3

- [x] T016 [US3] `apps/web/src/features/auth/SecuritySettings.tsx` の `PasswordSettings` の `save` で、`PUT /me/password` の例外を `explainPasswordError` に加えて `explainCredentialError(…, '現在のパスワードが正しくありません')` で変換する(順序はどちらでもよい。両者は 422 と 401 で重ならない)。T015 を通す

**Checkpoint**: US3 の受け付け例 1〜2 がテストで確かめられる。

---

## Phase 6: User Story 5 - 本当にログインが切れたときは、これまでどおりログイン画面へ移る (Priority: P1)

**Goal**: ログイン切れの扱いを壊していないことを、アプリ全体の結線で確かめる。

**Independent Test**: アプリのルーターで、本人確認の送信が 401 `unauthorized` → `/login` に移る。

### Tests for User Story 5

- [x] T017 [US5] `apps/web/tests/app-shell.test.tsx` に、T005 と同じ描画で `POST /auth/step-up/password` が 401 `unauthorized` のとき、`router.state.location.pathname` が `/login` になるテストを追加する。`PUT /me/password` と `POST /me/email-change/verify` が 401 `unauthorized` の場合も `/login` に移ることを `it.each` で確かめる(US5-1、US5-2、SC-004)。T007 の後に書くため書いた時点で通る想定(回帰の防止)。通ったことをコミットメッセージに書く

### Implementation for User Story 5

なし(T007 の除外リストの判定で満たす。失敗した場合は T007 の判定を見直す)。

**Checkpoint**: SC-004 が自動テストで確かめられる。

---

## Phase 7: User Story 4 - パスキーでの本人確認やパスキーの登録に失敗しても、同じ画面でやり直せる (Priority: P2)

**Goal**: パスキーでの本人確認と、パスキーの追加の登録の確認で `authentication-failed` になっても、画面にとどまり、文言が出て、やり直せる。

**Independent Test**: `step-up/verify` または `me/passkeys/finish` が 401 `authentication-failed` → 操作ごとの文言、画面にとどまる、パスキーの名前が残る。

### Tests for User Story 4

- [x] T018 [US4] `apps/web/tests/security-settings.test.tsx` にパスキーのテストを追加する(失敗を確認してコミット):
  - `hasPassword: false` の利用者がパスキーを追加: `POST /auth/step-up/verify` が 401 `authentication-failed` → spy が呼ばれない、「パスキーで本人確認できませんでした。もう一度お試しください」が出る、`me/passkeys/options` が送られない。再度「パスキーを追加」で verify が 204 なら追加に進める(US4-1)
  - `hasPassword: false` の利用者がパスワードを設定: 同じく verify の失敗で同じ文言が出て、新しいパスワードと確認の入力が残り、`PUT /me/password` が送られない(FR-005 (b))
  - パスキーの追加: `POST /me/passkeys/finish` が 401 `authentication-failed` → spy が呼ばれない、「パスキーを追加できませんでした。もう一度お試しください」が出る、「新しいパスキーの名前」の入力が残る(US4-2)
  - 端末でのパスキーの操作の取り消し(`startAuthentication` の `NotAllowedError`)の文言は既存のまま(spec Assumptions。回帰防止)

### Implementation for User Story 4

- [x] T019 [US4] `apps/web/src/lib/passkey.ts` の `stepUp()` で `POST /auth/step-up/verify` の例外を `explainCredentialError(…, 'パスキーで本人確認できませんでした。もう一度お試しください')` にし、`apps/web/src/features/auth/SecuritySettings.tsx` の `add` で `POST /me/passkeys/finish` の例外を `explainCredentialError(…, 'パスキーを追加できませんでした。もう一度お試しください')` にする。T018 を通す

**Checkpoint**: FR-005 (a)〜(e) のすべての操作が自動テストで確かめられる。

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T020 ログイン前の画面の振る舞いが変わっていないこと(FR-007、SC-005)を確かめる: `apps/web/tests/auth.test.tsx` と `e2e/auth.spec.ts` の (c)(誤った ID・パスワードで同じメッセージ)が**無変更で**通ること。`git diff main -- apps/web/src/features/auth/LoginPage.tsx apps/web/src/features/auth/SignupPage.tsx apps/web/src/features/auth/RecoveryPage.tsx` が空であること。コードの変更がなければコミットしない(確認の結果は T021 で記録する)
- [x] T021 `npm run verify` と `npx playwright test` を実行し、quickstart.md の手で確かめる手順 #1〜#12 を行う。結果を `docs/adr/0017-auth-failure-vs-session-expiry.md` の末尾に「実装結果」として追記し(Status と決定は書き換えない)、問題があれば該当の User Story に戻る。文書だけのため TDD の対象外

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 完了済み
- **Foundational (Phase 2)**: すべてのストーリーの前提。T002・T004・T005・T006・T008 は並行可。T003 は T002 の後。T007 は T003・T004・T005・T006 の後。T009 は T008 の後
- **US1(Phase 3)**: Phase 2 の後。T010・T011 は並行可 → T012
- **US2(Phase 4)、US3(Phase 5)**: Phase 2 の後。同じテストのファイル(`security-settings.test.tsx`)と実装のファイル(`SecuritySettings.tsx`)を変えるため、US1 → US2 → US3 の順に1つずつ進める(コンフリクトを避ける)
- **US5(Phase 6)**: T007 の後ならいつでも。`app-shell.test.tsx` を T005 と共有するため T005 の後
- **US4(Phase 7)**: Phase 2 の後。`security-settings.test.tsx`・`SecuritySettings.tsx` を共有するため US3 の後
- **Polish(Phase 8)**: すべてのストーリーの後

### Within Each User Story

- テストを書き、失敗を確かめてからコミットし、実装で通す(憲章 V)
- 各コミットで `npm run verify` が通ること(失敗するテストだけのコミットは、そのテストの失敗を除いて通ること)

### Parallel Opportunities

- Phase 2: T002(サーバー)、T004(`api-client.test.ts`)、T005(`app-shell.test.tsx`)、T006(`e2e/auth.spec.ts`)、T008(`credential-error.test.ts`)は別のファイルで並行可
- US1: T010(`security-settings.test.tsx`)と T011(`profile.test.tsx`)は並行可

---

## Parallel Example: Phase 2

```bash
Task: "T002 サーバーの 401 の type の契約テスト apps/server/tests/integration/auth-failure-type.test.ts"
Task: "T004 api-client の再現テスト apps/web/tests/api-client.test.ts"
Task: "T005 アプリ全体の再現テスト apps/web/tests/app-shell.test.tsx"
Task: "T006 E2E e2e/auth.spec.ts"
Task: "T008 explainCredentialError の単体テスト apps/web/tests/credential-error.test.ts"
```

---

## Implementation Strategy

### MVP First

1. Phase 2 を終える → T007 の時点で、すべての操作で誤入力によって `/login` に移らなくなる(Issue の症状の解消)
2. Phase 3(US1)で本人確認の文言とログイン切れの区別を固定する
3. ここで止めても Issue の症状は直っている。ただし US2・US3・US4 の文言はサーバーの title(「認証できませんでした」)のままなので、FR-009 を満たすには残りのフェーズも必要

### Incremental Delivery

US1 → US2 → US3 → US5 → US4 → Polish。1本の PR にまとめる(1 Issue 1 PR)。

---

## 受け入れ条件とタスクの対応

| 要件・受け入れ条件 | タスク |
|---|---|
| FR-001(誤入力とログイン切れの区別) | T002、T004、T007 |
| FR-002(画面を移さずエラーを表示) | T004〜T007、T010〜T019 |
| FR-003(入力を残す) | T010、T013、T015、T018、T006 |
| FR-004(途中の状態を保つ) | T013、T006 |
| FR-005 (a) パスワードでの本人確認(メール変更・パスキーの追加/削除・退会) | T010、T011、T012 |
| FR-005 (b) パスキーでの本人確認 | T018、T019 |
| FR-005 (c) OTP | T013、T014 |
| FR-005 (d) 現在のパスワード | T015、T016 |
| FR-005 (e) パスキーの登録の確認 | T018、T019 |
| FR-006(ログイン切れは /login) | T002、T004、T010、T017 |
| FR-007(ログイン前の画面は変えない) | T020 |
| FR-008(429 は同じ画面) | T010、T015 |
| FR-009(文言の範囲) | T008、T009、T012、T014、T016、T019 |
| FR-010(誤入力で操作を実行しない) | T002、T010、T011、T015 |
| FR-011(制限・有効期限を変えない) | サーバーの変更は T003 の定数化だけ(T002 と既存のテストで確認) |
| US1-1〜6 | T010、T011、T012 |
| US2-1〜3 | T013、T014、T006 |
| US3-1〜2 | T015、T016、T006 |
| US4-1〜2 | T018、T019 |
| US5-1〜2 | T002、T010、T017 |
| SC-001〜SC-003 | T005、T006、T010〜T019 |
| SC-004 | T017 |
| SC-005 | T020 |
| Edge Cases(OTP の試行の上限・期限切れ) | T002(サーバーが同じ type を返す)、T013 |
| Edge Cases(通信できない・想定外のエラー) | T008(変換しない)、既存の `ErrorMessage` |
