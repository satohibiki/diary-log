---

description: "パスキーでのログインでもメールアドレスを使えるようにする実装タスク"
---

# Tasks: パスキーでのログインでもメールアドレスを使えるようにする

**Input**: Design documents from `/specs/019-passkey-email-login/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/auth-api.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。動作を変える実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。動作を変えないリファクタリング(T002、T003)は、既存のテストがすべて通ることで確かめる。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。API の項目名の変更(`handle` → `identifier`)は、サーバーと画面の送信を同じタスク(T006)で変える(015 と同じ。アプリとサーバーは同時にデプロイされる)。

**計画で済んでいること**: 依存関係・スキーマの変更なし。ADR-0018 と ADR-0016 の Status の注記は計画の段階で作成済み(T001)。

**既存のテストの変更(憲章 V の記録)**:
- `apps/server/tests/integration/login.test.ts` の `login()` の補助と「cannot reuse a challenge」が送る項目名 `handle` → `identifier`(T005): API の項目名の変更(contracts/auth-api.md、research §2)による。期待値は変えない。
- `apps/server/tests/integration/login.test.ts` の「limits attempts per IP and ID…」(T007): FR-008 により、パスキーでのログインの制限の単位が「IP と ID の組」から「IP」に変わる(research §5、ADR-0018)。同じ IP から**別の識別子でも** 6回目が 429 になること、別の IP からは成功することを確かめるように書き換える。期待値は緩めない(より厳しくなる)。理由をテストのコメントとコミットメッセージに書く。
- `apps/web/tests/auth.test.tsx` の「still signs in with a passkey」の送信の本文 `{ handle: 'alice', … }` → `{ identifier: 'alice', … }`(T005): contracts の画面の表による。

- `apps/web/tests/privacy.test.tsx` のメールアドレスの使い道の期待(「ID の代わりに入力してパスワードでログインするとき」)(T012): この機能でメールアドレスをパスキーでのログインの識別子にも使うため、利用目的の説明を実際の動作に合わせる(憲章 III、spec の「扱うデータと憲章 II・III との関係」)。期待は緩めず、「パスワード・パスキーのどちらでも」を含む文に変える。理由をテストのコメントに書く。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

---

## Phase 1: Setup

依存関係・設定の追加はない。

- [x] T001 `docs/adr/0018-passkey-email-login.md` を作成し、`docs/adr/0016-email-login-lookup.md` の Status に「ADR-0018 で一部置き換え: パスキーでのログインの識別子と回数制限」を足す(本文は書き換えない)。Solution Architect が計画の段階で作成済み。文書だけのため TDD の対象外

---

## Phase 2: Foundational(すべてのストーリーの前提)

**Purpose**: 識別子の解決を共通の関数にし、パスキーの署名の検証と利用の記録を分ける。どちらも既存の動作を変えないリファクタリング。

- [x] T002 `apps/server/src/auth/routes.ts` の閉包 `findLoginUser` を、`apps/server/src/auth/login-identifier.ts` の `export async function resolveLoginUser(deps: Pick<AppDeps, 'db' | 'secrets'>, raw: string): Promise<UserRow | undefined>` に移す(中身は同じ: `parseLoginIdentifier` で判別し、`handle` は `findUserByHandle`、`email` は `findUserByEmailLookup`、`invalid` は問い合わせずに `undefined`。research §1)。`login/password` はこれを呼ぶ。動作を変えないため TDD の対象外。`email-login.test.ts`、`login.test.ts` を含む既存のテストがすべて通ることを確かめる
- [x] T003 `apps/server/src/auth/webauthn.ts` の `verifyAuthentication` を分ける(research §4): `export const internals = { verifyAuthenticationResponse }` を置き、`verifyAssertion(deps, response, expectedChallenge, passkey): Promise<number>`(`internals.verifyAuthenticationResponse` で検証し、失敗・`verified: false` は `errors.authenticationFailed()`、成功なら `newCounter` を返す。DB に書かない)と `recordPasskeyUse(deps, passkey, newCounter)`(`sign_count` と `last_used_at` を更新)を作る。`verifyAuthentication` は両者の合成として残し、step-up・復旧・`login/verify` の呼び出しはこのタスクでは変えない。動作を変えないため TDD の対象外。`step-up.test.ts`、`recovery.test.ts`、`login.test.ts`、`passkeys.test.ts` を含む既存のテストがすべて通ることを確かめる
- [x] T004 `apps/server/tests/helpers/flows.ts` の `createPasskeyUser(ctx, handle)` に省略可能な第3引数 `options?: { email?: string }` を足し、`createUser(ctx, { handle, email: options?.email })` に渡す。テストの補助だけのため TDD の対象外。既存の呼び出しは変えない

**Checkpoint**: `resolveLoginUser`、`verifyAssertion`、`recordPasskeyUse`、`internals` が使える。既存の動作は変わっていない。

---

## Phase 3: User Story 1 + User Story 2 - メールアドレスまたは ID を入力してパスキーでログインする (Priority: P1) 🎯 MVP

**Goal**: パスキーでのログインで、ID と登録済みのメールアドレスのどちらも受け付ける。ID でのログインは壊さない。どの失敗も同じ 401 で、処理(問い合わせ、署名の検証、DB の書き込み)が識別子の状態で変わらない。

**Independent Test**: パスキーを登録したアカウントで、登録済みのメールアドレスまたは ID を入力してパスキーで認証し、ログインできること。未登録・重複・別のアカウントのパスキーなどの失敗が同じ 401 になること。

US1 と US2 は同じエンドポイント(`login/verify`)の同じ変更で満たされるため、1つのフェーズにまとめる。

### Tests for User Story 1・2(先に書き、失敗を確認する)

- [x] T005 [US1] [US2] パスキーでのログインのテストを書く(失敗を確認してコミット):
  - `apps/server/tests/integration/login.test.ts`: `login()` の補助と「cannot reuse a challenge」の本文の項目名を `identifier` にする(上の「既存のテストの変更」)。ID でのログイン、大文字を含む ID(`Alice` → `alice` として成功。US2-2)、未登録の ID と別のアカウントのパスキーの 401 が同じ本文(US2-3)は、項目名の変更の後も通ることを期待する
  - `apps/server/tests/integration/passkey-email-login.test.ts` を新規作成する(時刻は `login.test.ts` と同じく固定し、IP は失敗のテストごとに変えて回数制限に当たらないようにする)。成功:
    - 登録済みのメールアドレスでログインでき、`/api/v1/me` が同じアカウントを返す(US1-1)
    - `' Alice@Example.COM '` のように大文字と前後の空白を付けてもログインできる(US1-2)
    - 初めての端末(`__Host-device` なし)でも 204 で、`ctx.outbox` が空(OTP もメールもない。US1-3、FR-009)
    - パスワードを持たない利用者(`createPasskeyUser` の利用者)でログインできる(US1-4)
    - 成功時は `passkeys` の `sign_count` が増え、`last_used_at` が設定される
  - 失敗(すべて `401`、本文が同じ、`Set-Cookie` に `__Host-session` がない、`vi.spyOn(internals, 'verifyAuthenticationResponse')` がちょうど1回呼ばれる、`passkeys` の `sign_count` と `last_used_at` が変わらない。FR-005、FR-006、SC-003、SC-004):
    - 自分の登録済みのアドレス + 別のアカウントのパスキー、別のアカウントのアドレス + 自分のパスキー(どちらのアカウントにもログインしない。US1-5)
    - 未登録のアドレス + 自分のパスキー(US1-6)
    - 変更を始めて OTP を確認していない新しいアドレス + 自分のパスキー。変更前のアドレスでは成功する(US1-7、FR-003)
    - 退会したアカウントのアドレス(Edge Cases)
    - 2つのアカウントが `taro@example.com` と `Taro@Example.com` を使い、正しいパスキー + そのアドレス → 401。同じ利用者が ID なら 204(US1-8、FR-004)。片方が退会した後はアドレスで 204(Edge Cases)
    - 未登録の ID、形式の誤り `a@@b`・`abc!` → 422 ではなく 401(US2-3、US3-2、SC-005)
  - 1024文字を超える `identifier` は、登録の有無と関係しない不正な要求として 422(`parseJson` の検証。`validation.ts` の `parse`)。`email-login.test.ts` の「rejects an identifier longer than 1024 characters…」と同じ形で、`${'a'.repeat(1013)}@example.com`(1025文字)は 422、`${'a'.repeat(1012)}@example.com`(1024文字、未登録)は 401 を確かめる(contracts)
  - `apps/web/tests/auth.test.tsx` の「still signs in with a passkey」で、送信の本文が `{ identifier: 'alice', challengeId: 'c1' }` を含むことを期待する(上の「既存のテストの変更」)。メールアドレス `alice@example.com` を入力しても同じ本文の形で送ることを加える
- [x] T006 [P] [US1] `apps/server/tests/integration/log-safety.test.ts` に、メールアドレスでのパスキーのログイン(成功と、別のアカウントのパスキーでの失敗、未登録のアドレスでの失敗)で、ログにアドレス、ID、`credential.id` が出ないことを加える(FR-013、SC-006)。現在の実装でも通る場合は、回帰を防ぐテストとしてそのままコミットする(理由をコミットメッセージに書く)

### Implementation for User Story 1・2

- [x] T007 [US1] [US2] `apps/server/src/auth/routes.ts` の `POST /auth/login/verify` を research §3 の順序にする: 本文を `z.object({ identifier: z.string().max(1024), challengeId: uuidSchema, credential: credentialSchema })` にし、`consumeChallenge` → `resolveLoginUser(deps, body.identifier)` → `findPasskeyByCredential` → パスキーがなければ 401 → `verifyAssertion`(識別子の結果に関係なく必ず) → `!user || passkey.userId !== user.id` なら 401 → `recordPasskeyUse` → `signIn(c, user.id, 'full')`。回数制限の `login-ip-handle` はこのタスクでは残す(本文の `identifier` をそのままキーにする。T009 で置き換える)。同じコミットで `apps/web/src/features/auth/LoginPage.tsx` の送信の本文を `{ identifier, challengeId, credential }` にする。T005 と T006 を通す

**Checkpoint**: メールアドレスでも ID でもパスキーでログインでき、失敗はすべて同じ 401。US1・US2 の受け入れ例がサーバーのテストで確かめられている。

### 試行の制限(FR-008)

- [x] T008 [US1] 回数制限のテストを書く(失敗を確認してコミット。research §5):
  - `apps/server/tests/integration/login.test.ts` の「limits attempts per IP and ID…」を書き換える: 同じ IP から ID・メールアドレス・大文字を変えた表記を交互に使って5回試すと6回目は 429、別の IP からは 204(上の「既存のテストの変更」)
  - `apps/server/tests/integration/passkey-email-login.test.ts`: 試行の後、`rate_limits` に `bucket = 'login-ip-handle'` の行がなく、`login-passkey-ip` の行があること。パスワードでのログインを同じ IP から5回失敗しても、パスキーでのログインは 429 にならないこと(`login-password-ip` と共用しない)
- [x] T009 [US1] `apps/server/src/auth/routes.ts` の `POST /auth/login/verify` で、`login-ip-handle` を `await limit.consume('login-passkey-ip', ip, 5, 60)` に置き換え、`login-verify-ip` の直後(本文の検証の前)に置く。キーに識別子も照合の結果も含めない理由(research §5、ADR-0018)をコメントに書く。T008 を通す

**Checkpoint**: US1・US2 が完了(MVP)。

---

## Phase 4: User Story 3 - パスキーでのログインの失敗が分かりやすい (Priority: P2)

**Goal**: 空の入力では端末での認証を始めずに入力を求め、失敗時はどの項目が違ったかを特定しないメッセージを、ログイン画面にとどまって表示する。

**Independent Test**: 空のまま「パスキーでログイン」を押す、形式の誤った値でパスキーの認証をする、の両方で期待するメッセージが出ること。

### Tests for User Story 3(先に書き、失敗を確認する)

- [x] T010 [US3] `apps/web/tests/auth.test.tsx` にテストを書く(失敗を確認してコミット):
  - 識別子が空のまま「パスキーでログイン」を押すと、`/api/v1/auth/login/options` も `webauthn.startAuthentication` も呼ばれず、`role="alert"` に「ID またはメールアドレスを入力してください」が出る。空白だけを入力した場合も同じ(US3-1、FR-010)
  - `login/verify` が 401 を返すと、`role="alert"` に「ID・メールアドレス、またはパスキーが正しくありません」が出て、ログイン画面にとどまり、入力欄の値(例: `alice@example.com`)が残る(US3-2、US3-3、FR-011)
  - `startAuthentication` が `NotAllowedError` を投げると、これまでどおり「パスキーの操作がキャンセルされたか、時間切れになりました。もう一度お試しください」が出る(US3-4。変更しないことの確認)
  - 429 は problem の `title` がそのまま出る(変更しないことの確認)
  - 案内「複数のアカウントで同じメールアドレスを使っている場合は、ID でログインしてください。」が、パスキーの失敗の前後で常に表示されている(US3-5、FR-012)

### Implementation for User Story 3

- [x] T011 [US3] `apps/web/src/features/auth/LoginPage.tsx` の `withPasskey` を変える(research §7): 最初に `identifier === ''` なら `throw new UserFacingError('ID またはメールアドレスを入力してください')`(`login/options` の前)。`login/verify` の 401 を `UserFacingError('ID・メールアドレス、またはパスキーが正しくありません')` に置き換える(既存の `wrongCredentials` と同じ形で、パスキー用の関数を作る。401 以外はそのまま投げる)。コンポーネントのコメント「パスキー(ID が必要)」を「パスキー(ID またはメールアドレス)」に直す。T010 を通す

**Checkpoint**: すべてのユーザーストーリーが完了。

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T012 `apps/web/tests/privacy.test.tsx` の「メールアドレスの使い道」の期待(148行目付近)を、`/メールアドレスは、ID の代わりに入力してログインするとき\(パスワード・パスキーのどちらでも\)、.*復旧.*通知.*にのみ使います/` に変える(失敗を確認してコミット)。変更の理由(019 でパスキーでのログインにも使うため。憲章 III、V)をテストのコメントに書く。147行目の見出しの期待「メールアドレス(ログイン、確認、復旧、通知用)」は変えない
- [x] T013 `apps/web/src/features/legal/PrivacyPage.tsx` の「メールアドレスの使い道」の文(22行目付近)の「ID の代わりに入力してパスワードでログインするとき」を「ID の代わりに入力してログインするとき(パスワード・パスキーのどちらでも)」に直す。ほかの文は変えない。`SignupPage.tsx` の「ID またはメールアドレスと、パスワードでログインします」は登録の手順の説明として正しいため変えない。T012 を通す
- [ ] T014 `e2e/auth.spec.ts` にテストを追加する(Chromium のみ、仮想認証器): パスワードで登録し、本人確認をしてパスキーを追加した後にログアウトし、識別子の入力欄に大文字を混ぜたメールアドレスを入力して「パスキーでログイン」でログインできる(US1-1、US1-2、SC-001)。入力欄を空のまま押すと入力を求めるメッセージが出る(US3-1)。既存の (d) の手順を参考にし、共通の手順は既存の補助を使う。テストとして先に書き、T007・T011 の後なので通ることを確かめてコミットする
- [ ] T015 `npm run verify` と `npx playwright test e2e/auth.spec.ts` を実行し、すべて通ることを確かめる。`specs/019-passkey-email-login/quickstart.md` の手動の確認を行い、結果を記録する。`grep -rn "login-ip-handle" apps/server/src` が 0件(テストには T008 の「行がないこと」の確認で残るため、対象を実装に絞る)であることを確かめる

---

## Dependencies & Execution Order

- **Phase 1**(T001): 完了済み。
- **Phase 2**(T002〜T004): T002・T003・T004 は別のファイルで、互いに依存しない(並行可)。Phase 3 の前に完了する。
- **Phase 3**: T005・T006 → T007 → T008 → T009。T006 は T005 と別のファイルで並行可。
- **Phase 4**: T010 → T011。T011 は `LoginPage.tsx` を変えるため、同じファイルを変える T007 の後にする。
- **Phase 5**: T012 → T013(Phase 2〜4 と独立。いつでも進められる)。T014 は T007・T011 の後。T015 は最後。

### Parallel Opportunities

- T002、T003、T004 は並行可。
- T005 と T006 は並行可。
- T012・T013(プライバシーの説明)は、ほかのタスクと並行可。
- T010(画面のテスト)は、T007 の後であればサーバー側の T008・T009 と並行可。

## Implementation Strategy

1. Phase 2 のリファクタリングで既存のテストが通ることを確かめる。
2. Phase 3 で US1・US2(MVP)を完成させる。この時点でメールアドレスでのパスキーのログインが使え、Issue の症状(422「入力内容を確認してください」)は解消する。
3. Phase 4 で表示を整える(空の入力、失敗のメッセージ)。
4. Phase 5 で E2E と品質ゲートを通す。

## 受け入れ条件とタスクの対応

| spec | タスク |
|---|---|
| US1-1〜US1-4 | T005、T007、T014 |
| US1-5〜US1-8 | T005、T007 |
| US2-1〜US2-3 | T005、T007 |
| US2-4(パスワードでのログインは影響なし) | T002(既存の `email-login.test.ts`・`login.test.ts` が通る) |
| US3-1 | T010、T011、T014 |
| US3-2、US3-3 | T005(サーバーの 401)、T010、T011 |
| US3-4、US3-5 | T010、T011 |
| FR-001〜FR-004 | T002、T005、T007 |
| FR-005、FR-006、FR-007 | T003、T005、T007(`allowCredentials` が空であることは既存のテスト「returns options that reveal nothing about IDs」) |
| FR-008 | T008、T009 |
| FR-009 | T005、T007 |
| FR-010、FR-011、FR-012 | T010、T011 |
| FR-013 | T006 |
| 憲章 III(メールアドレスの利用目的の説明。spec の「扱うデータと憲章 II・III との関係」) | T012、T013 |
| FR-014、SC-006 | スキーマの変更なし(data-model.md)。T006、T015 |
| SC-001〜SC-005 | T005、T007、T008、T014、T015 |
