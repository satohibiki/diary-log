---

description: "ID またはメールアドレスとパスワードでのログインの実装タスク"
---

# Tasks: ID またはメールアドレスとパスワードでのログイン

**Input**: Design documents from `/specs/015-id-or-email-login/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/auth-api.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run verify` が通るよう、API の項目名の変更(`handle` → `identifier`)は、サーバーと画面の送信を同じタスク(T015)で変える。

**計画で済んでいること**: 依存関係の追加なし。ADR-0016(照合のブラインドインデックス、区別できない失敗、試行制限の単位)と ADR-0003 の Status の注記は計画の段階で作成済み(T001)。

**既存のテストの変更(憲章 V の記録)**:
- `apps/server/tests/helpers/flows.ts` の `loginWithPassword` が送る項目名 `handle` → `identifier`(T013): API の項目名の変更(contracts/auth-api.md、research §8)による。引数の位置と既定値は変えず、呼び出し側の期待値は変えない。
- `apps/server/tests/integration/login.test.ts` の「limits attempts per IP and ID」(T016): FR-006 により、パスワードでのログインの制限の単位が「IP と ID の組」から「IP」に変わる(research §5、ADR-0016)。同じ IP から**別の ID でも** 6回目が 429 になること、別の IP からは成功することを確かめるように書き換える。期待値は緩めない(より厳しくなる)。理由をテストのコメントとコミットメッセージに書く。
- `apps/web/tests/auth.test.tsx` のログイン画面の入力欄の名前「ID」、送信の本文 `{ handle, password }`、失敗のメッセージ「ID またはパスワードが正しくありません」(T013、T022): FR-001、FR-008 と contracts の画面の表による。
- `apps/server/tests/integration/diary-style-migration.test.ts` の準備(T003、実装時に追加): 0001 まで適用した DB に、現在のスキーマを使う `createUser` で利用者を作っていたため、列の追加で失敗する。当時の列だけを SQL で書くように変える。期待値は変えない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

---

## Phase 1: Setup

依存関係・設定の追加はない。

- [x] T001 `docs/adr/0016-email-login-lookup.md` を作成し、`docs/adr/0003-authentication-and-recovery.md` の Status に「ADR-0016 で一部置き換え: パスワードでのログインの回数制限」を足す(本文は書き換えない)。Solution Architect が計画の段階で作成済み。文書だけのため TDD の対象外

---

## Phase 2: Foundational(すべてのストーリーの前提)

**Purpose**: `users.email_lookup` の列、値の計算、書き込み、既存の行の補完、テスト用のデータの作成を用意する。メールアドレスでのログインのテスト(T012)より前に、テスト用の利用者が `email_lookup` を持つようにする(T006)。

- [x] T002 `apps/server/tests/integration/schema.test.ts` に、`users.email_lookup` が NULL 可の bytea であること、索引 `users_email_lookup_idx` があり一意でないこと(同じ値を2行に入れられる)、既存の列の検査(「has the documented columns…」)に `email_lookup` を加えることを書く(失敗を確認してコミット。data-model.md)
- [x] T003 `apps/server/src/platform/db/schema.ts` の `users` に `emailLookup: bytea('email_lookup')` と `index('users_email_lookup_idx').on(t.emailLookup)` を追加し、`npm run db:generate` で `apps/server/drizzle/0004_email_login.sql` と `meta/`(0004 のスナップショット、`_journal.json`)を生成する。生成された SQL が列と索引の追加だけであることを確かめる。T002 を通す
- [x] T004 [P] `apps/server/tests/unit/email-lookup.test.ts` に `emailLookupOf(secrets, email)` の単体テストを書く(失敗を確認してコミット): 32バイト、`Taro@Example.com` と ` taro@example.com ` が同じ値、別のアドレスとは違う値、同じ鍵・同じ文字列でも `secrets.hmac('rate-limit', …)` と違う値(用途の分離)、鍵が違えば違う値、戻り値に平文のアドレスを含まない(research §2)
- [x] T005 `apps/server/src/profile/email-lookup.ts` を新規作成し、`normalizeEmail(email)`(前後の空白の除去と小文字化。research §1)と `emailLookupOf(secrets, email)`(`secrets.hmac('user.email-lookup', normalizeEmail(email))`)を実装する。T004 を通す
- [x] T006 テスト用の利用者の作成で `email_lookup` も書く: `apps/server/tests/helpers/users.ts` の `createUser` と `e2e/helpers/seed-session.ts` の `seedUser` に、`emailLookupOf` で計算した値を入れる(`seed-session.ts` は `config.hmacSecret` から `createSecrets` で作る)。テストの補助だけで本番の動作を変えないため TDD の対象外。既存のテストがすべて通ることを確かめる。**T012 より前に必ず完了する**(メールアドレスでのログインのテストが、この補助で作った利用者を使うため)
- [x] T007 `apps/server/tests/integration/registration.test.ts` と `apps/server/tests/integration/email-change.test.ts` に、`email_lookup` の書き込みのテストを書く(失敗を確認してコミット):
  - アカウントの作成の完了で、`email_lookup` が `emailLookupOf(登録したアドレス)` になる。登録の途中(`pending_registrations`)の行には値がない(FR-004)
  - メールアドレスの変更の完了で、`email_lookup` が新しいアドレスの値に変わる。OTP の確認前(`email-change/start` の後)は変更前の値のまま。誤った OTP では変わらない(FR-004、US1-6)
  - アバターの変更で `email_enc` の暗号文が作り直されても、`email_lookup` は変わらない(data-model.md の不変条件)
- [x] T008 `apps/server/src/auth/routes.ts`(`registration/finish` の INSERT)と `apps/server/src/auth/account-security.ts`(`me/email-change/verify` の UPDATE)で、`email_enc` と同じ文に `emailLookup: emailLookupOf(deps.secrets, email)` を加える。T007 を通す
- [x] T009 `apps/server/tests/integration/email-lookup-migration.test.ts` を新規作成し、補完のテストを書く(失敗を確認してコミット。research §7、憲章 IV):
  - `migrateUpTo` で 0003 まで適用した DB に、`email_lookup` のない利用者を2人(1人は大文字を含むアドレス)作り、`migrateAll` の後に `backfillEmailLookup` を実行すると、両方の `email_lookup` が `emailLookupOf(復号したアドレス)` になり、`email_enc` と `key_version` は変わらない
  - 既に値のある行は書き換えない。2回目の実行は何も変えない(件数 0 を返す)
  - 復号できない行(`email_enc` を別の行のものに差し替える)があると例外を投げる(握りつぶさない。憲章 VIII)
  - ログには件数だけが出て、アドレス、ID、利用者の ID が出ない(憲章 III)
- [x] T010 `apps/server/src/profile/email-lookup.ts` に `backfillEmailLookup(deps)`(`email_lookup IS NULL` の行を読み、`decryptEmail` で復号して `emailLookupOf` で計算し、行ごとに `WHERE id = $1 AND email_lookup IS NULL` で書く。件数を返す)を実装し、`apps/server/src/server.ts` で `serve` の前に `await` で呼び、件数だけを `logger.info` で出す。失敗したら起動を止める。T009 を通す

**Checkpoint**: すべてのアカウント(既存を含む)が、確認済みのメールアドレスの `email_lookup` を持つ。テスト用の利用者も同じ。

---

## Phase 3: User Story 1 - メールアドレスとパスワードでログインする (Priority: P1) 🎯 MVP

**Goal**: 登録済みのメールアドレスと正しいパスワードでログインできる。どの失敗も区別できず、試行の制限を回避できない。

**Independent Test**: ID とパスワードを持つアカウントで、識別子の欄にメールアドレスを入力してログインできる(quickstart.md の #2、#3、#5〜#10)。

### テスト

- [x] T011 [P] [US1] `apps/server/tests/unit/login-identifier.test.ts` に `parseLoginIdentifier(raw)` の単体テストを書く(失敗を確認してコミット。research §1、data-model.md の表):
  - `taro_01` → `{ kind: 'handle', value: 'taro_01' }`、` Taro_01 ` → 同じ(US2-2)
  - ` Taro@Example.com ` → `{ kind: 'email', value: 'taro@example.com' }`(US1-2)
  - `a@`、`@`、`taro@@example.com`、255文字以上のアドレス、`ab`(短すぎる ID)、予約された ID、空文字、空白だけ → `{ kind: 'invalid' }`(Edge Cases)
  - `@` を含む入力は ID として扱わない
- [x] T012 [US1] `apps/server/tests/integration/email-login.test.ts` を新規作成し、メールアドレスでのログインのテストを書く(T006 の `createUser` と、既存の `registerUser`、`loginWithPassword` を使う。失敗を確認してコミット):
  - 確認済みの端末で、登録したアドレスと正しいパスワード → 204、ID でログインしたときと同じ利用者のセッション(US1-1)
  - 大文字を変えたアドレス、前後に空白を付けたアドレス → ログインできる(US1-2)
  - 初めての端末 → 202 `{ next: 'verify-device' }`、OTP は**登録済みの表記の**アドレスへ送られ(Mailer の outbox の宛先)、OTP の確認まで `full` にならない(US1-3、FR-007、research §6)
  - 次のすべてが、状態・本文・ヘッダー(`Set-Cookie` を含む)の同じ 401 で、どれも `internals.derive` がちょうど1回: 登録済みのアドレスと誤ったパスワード(US1-4)、未登録のアドレス(US1-5)、確認前の変更先のアドレス(US1-6)、パスキーだけの利用者のアドレス(US1-7)、2つのアカウントが使うアドレスと正しいパスワード(US1-8、FR-011、SC-005a)、大文字だけが違う2つのアカウントのアドレス(FR-011)、退会したアカウントのアドレス(Edge Cases)、形式の誤り `a@`(FR-005)、未登録の ID、ID と誤ったパスワード(SC-003)
  - 重複しているアカウントは、ID と正しいパスワードならログインできる(US1-8)
  - 重複している片方が退会すると、残りの1つはアドレスでログインできる。メールアドレスの変更で重複が解消・発生した場合も、その時点の値で数える(Edge Cases)
  - メールアドレスの変更の完了後は、新しいアドレスでログインでき、変更前のアドレスでは 401(Edge Cases)
  - `email_lookup` が NULL の行(補完前)は、アドレスでは 401、ID ではログインできる(research §7)
  - 1024文字を超える `identifier` → 400(contracts)
- [x] T013 [US1] 送信の項目名の変更に合わせてテストを変える(失敗を確認してコミット): `apps/server/tests/helpers/flows.ts` の `loginWithPassword` が `{ identifier, password }` を送るようにし(引数名も `identifier` に)、`apps/web/tests/auth.test.tsx` のパスワードでのログインのテストで、送信の本文が `{ identifier, password }` であること、401 のときのメッセージが「ID・メールアドレス、またはパスワードが正しくありません」であることを期待する(contracts/auth-api.md)

### 実装

- [x] T014 [US1] `apps/server/src/auth/login-identifier.ts` を新規作成し、`parseLoginIdentifier(raw: string)` を実装する(前後の空白の除去と小文字化、`@` の有無で shared の `emailSchema` / `handleSchema` を選んで検証。正規化は T005 の `normalizeEmail` を使い、同じ規則を2か所に書かない。憲章 VII)。T011 を通す
- [x] T015 [US1] `apps/server/src/profile/email-lookup.ts` に `findUserByEmailLookup(deps, email)`(`WHERE email_lookup = $1 LIMIT 2`、ちょうど1行のときだけその行、それ以外は `undefined`。research §3)を加え、`apps/server/src/auth/routes.ts` の `POST /auth/login/password` を research §4 の流れに書き換える: 本文 `{ identifier: z.string().max(1024), password: z.string().max(1024) }`、`parseLoginIdentifier` で判別、`handle` は `findUserByHandle`、`email` は `findUserByEmailLookup`、`invalid` は相手なし、`matchesPassword` を必ず1回、失敗は `errors.authenticationFailed()`。OTP の送り先は `decryptEmail(deps, user)` のまま。あわせて `apps/web/src/features/auth/LoginPage.tsx` の送信の本文を `{ identifier: handle, password }` に、`wrongCredentials` のメッセージを「ID・メールアドレス、またはパスワードが正しくありません」に変える(画面の欄の名前と案内は US3)。T012、T013 を通す
- [x] T016 [US1] 試行の制限のテストを書く(失敗を確認してコミット): `apps/server/tests/integration/email-login.test.ts` に「同じ IP から ID とメールアドレス(と大文字の違い)を交互に誤ったパスワードで5回 → 6回目は正しいパスワードでも 429」「同じ IP から別々の識別子で5回 → 6回目は 429」「別の IP からは成功」「429 になる回数は、メールアドレスが登録済みか・その ID のものかで変わらない」(ADR-0016)を加え、`apps/server/tests/integration/login.test.ts` の「limits attempts per IP and ID」を上の「既存のテストの変更」のとおり書き換える。パスキーの「limits attempts per IP and ID, without locking the owner out from another IP」は変えない
- [x] T017 [US1] `apps/server/src/auth/routes.ts` の `POST /auth/login/password` で、`login-ip-handle` の消費を `limit.consume('login-password-ip', ip, 5, 60)` に置き換える(`login-verify-ip` は残す。照合の前に消費する。パスキーの `login/verify` は変えない)。コメントに research §5 の理由(識別子もアカウントもキーにしない)を書く。T016 を通す
- [x] T018 [P] [US1] `apps/server/tests/integration/log-safety.test.ts` に、メールアドレスでのログイン(成功、失敗、重複、429)と補完の後に、ログに入力したアドレス、その小文字の形、ID、パスワード、`email_lookup` の16進表記が現れないことのテストを加える(FR-009、SC-005)。T015、T017 の実装で通る見込みだが、回帰を防ぐために加える。通らなければ原因を直す
- [x] T019 [P] [US1] `e2e/auth.spec.ts` に「(f) logs in with the registered email and a password, and asks a new device for a one-time password」を加える: 登録の後にログアウトし、` <アドレスの大文字の形> ` とパスワードでログインできる。別のコンテキストではアドレスでのログインに OTP を求められ、Mailpit の登録済みのアドレスの OTP でログインできる(US1-1〜US1-3、SC-001、SC-004)。あわせて「(c)」に未登録のアドレスと、登録済みのアドレスと誤ったパスワードを加え、すべて同じメッセージであることを確かめる(US1-4、US1-5)。T015 の後に通ることを確かめてコミット

**Checkpoint**: メールアドレスでログインでき、すべての失敗が同じ応答になり、識別子の使い分けで試行を増やせない。

---

## Phase 4: User Story 2 - これまでどおり ID とパスワードでログインする (Priority: P1)

**Goal**: 既存の利用者が、ID とパスワード、またはパスキーで、これまでどおりログインできる。

**Independent Test**: この変更の前に作成したアカウントで、ID とパスワード、パスキーでログインできる(quickstart.md の「既存の利用者を確かめる」、#4、#11)。

### テスト

- [x] T020 [US2] `apps/server/tests/integration/login.test.ts` に、ID の大文字(`Alice`)と前後の空白(` alice `)で正しいパスワードならログインできること(US2-2)、存在しない ID と誤ったパスワードの 401 の本文がメールアドレスでの失敗と同じであること(US2-3)を加える。`apps/server/tests/integration/email-lookup-migration.test.ts` に、0003 まで適用した DB で作った ID とパスワードの利用者が、0004 と補完の後に ID でもメールアドレスでもログインできること(SC-002、憲章 IV)を加える。パスキーでのログインの既存のテスト(US2-4)は変えずに通ることを確かめる。T014、T015 の実装で通る見込みのため、回帰のテストとしてコミットする。通らなければ原因を直す

### 実装

- [x] T021 [US2] T020 で失敗したものがあれば、`apps/server/src/auth/login-identifier.ts` または `apps/server/src/auth/routes.ts` を直して通す。すべて通っていればこのタスクは「変更なし」として完了にし、その旨を実装結果に書く

**Checkpoint**: 既存のアカウントの100%が、ID とパスワード、またはパスキーでログインできる。

---

## Phase 5: User Story 3 - ログイン画面で ID とメールアドレスのどちらも使えると分かる (Priority: P2)

**Goal**: ログイン画面で、ID とメールアドレスのどちらでも入力できることが分かり、重複しているときに ID を使う案内が常に出ている。

**Independent Test**: ログイン画面を開き、入力欄の名前、読み上げの名前、案内、自動入力の属性を確かめる(quickstart.md の #1)。

### テスト

- [x] T022 [P] [US3] `apps/web/tests/auth.test.tsx` に、ログイン画面のテストを書く(失敗を確認してコミット。contracts の画面の表):
  - `getByRole('textbox', { name: 'ID またはメールアドレス' })` で入力欄が見つかる(US3-1、FR-008)
  - 入力欄の `autocomplete` が `username webauthn`、`type` が `text`、`required` を持つ(US3-2、US3-3)
  - 案内「複数のアカウントで同じメールアドレスを使っている場合は、ID でログインしてください。」が、開いた直後、入力の後、401 の失敗の後のどれでも表示され、入力欄の `aria-describedby` がその要素を指す(US3-4、FR-012)
  - 空のまま「ログイン」を押しても `/auth/login/password` を呼ばない(US3-3)
- [x] T023 [P] [US3] `e2e/accessibility.spec.ts`(またはログイン画面を検査している既存の E2E)に、ログイン画面の入力欄のアクセシブルな名前が「ID またはメールアドレス」で、案内が見えていることを加える。axe の検査で新しい違反がないこと(US3-1、US3-4、Web プラットフォーム要件)。失敗を確認してコミット

### 実装

- [x] T024 [US3] `apps/web/src/features/auth/LoginPage.tsx` の識別子の欄の `<label>` を「ID またはメールアドレス」にし、その下に案内の `<p id="login-identifier-hint">` を常に表示して、入力欄に `aria-describedby="login-identifier-hint"` を付ける。状態の変数名 `handle` を `identifier` に変える(パスキーの `login/verify` には従来どおり `handle` の項目名で送る)。コンポーネントの JSDoc に 015 FR-001、FR-008、FR-012 を加える。T022、T023 を通す

**Checkpoint**: 画面だけで、メールアドレスでもログインできることと、重複時の案内が分かる。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T025 開発用の DB で quickstart.md の手で確かめる手順(#1〜#11)と「既存の利用者を確かめる」「暗号化とログを確かめる」(`npm run verify:encryption`)を行い、結果を下の「実装結果」に記録する(憲章「既存データを使った動作確認」)
- [x] T026 `docs/adr/0016-email-login-lookup.md` の末尾に「実装結果」の節を加え、決定どおりに実装したか、違いがあればその理由を書く(決定の本文は書き換えない。憲章「ADR」)
- [x] T027 `npm run verify` と `npx playwright test` を実行し、すべて通ることを確かめて結果を下の「実装結果」に記録する(品質ゲート)

---

## 受け入れ条件とタスクの対応

| 受け入れ条件・要件 | タスク |
|--------------------|--------|
| US1-1(アドレスでログイン) | T012、T015、T019 |
| US1-2(大文字と空白) | T004、T005、T011、T014、T012、T019 |
| US1-3(初めての端末の OTP) | T012、T015、T019 |
| US1-4(誤ったパスワードで同じメッセージ) | T012、T013、T015、T019 |
| US1-5(未登録のアドレス、区別できない時間) | T012(scrypt 1回)、T015、T019 |
| US1-6(確認前の変更先) | T007、T008、T012 |
| US1-7(パスキーだけの利用者) | T012、T015 |
| US1-8(重複、ID なら成功) | T012、T015 |
| US2-1(ID でログイン) | 既存の `login.test.ts`、T020 |
| US2-2(ID の大文字) | T011、T014、T020 |
| US2-3(ID の失敗のメッセージ) | T013、T020 |
| US2-4(パスキー) | 既存の `login.test.ts`(変更なし)、T020、T024(パスキーの送信は `handle` のまま) |
| US3-1(表示名と読み上げ) | T022、T023、T024 |
| US3-2(自動入力) | T022、T024 |
| US3-3(空の入力) | T011(サーバーでも invalid)、T022、T024 |
| US3-4(案内の常時表示) | T022、T023、T024 |
| Edge Cases: `@` の有無での判別、形式の誤り | T011、T014、T012 |
| Edge Cases: 試行の制限に含める、交互に使っても回避できない、締め出さない | T016、T017 |
| Edge Cases: 初めての端末、確認済みの端末の扱い | T012(004 の処理のまま) |
| Edge Cases: メールアドレスの変更の前後 | T007、T008、T012 |
| Edge Cases: 重複の増減(退会、変更) | T012 |
| Edge Cases: 退会したアカウント | T012 |
| Edge Cases: ログに出さない | T009、T018 |
| Edge Cases: 復旧は ID のまま | 変更なし(contracts の「変更しないもの」)、T025 の #11 |
| FR-001 | T012〜T015、T019、T024 |
| FR-002 | T011、T014 |
| FR-003 | T004、T005、T011、T014、T012 |
| FR-004 | T007、T008、T012 |
| FR-005 | T012、T015 |
| FR-006 | T016、T017 |
| FR-007 | T012、T015、T019 |
| FR-008 | T022〜T024 |
| FR-009 | T009、T018 |
| FR-010 | T002〜T005、T008、T010、T025(`verify:encryption`) |
| FR-011 | T012、T015 |
| FR-012 | T022〜T024 |
| SC-001 | T019、T025 |
| SC-002 | T020、T025 |
| SC-003 | T012(同じ応答、scrypt 1回)、T019 |
| SC-004 | T012、T019 |
| SC-005 | T018、T025 |
| SC-005a | T012 |
| 既存の行の補完(憲章 IV、research §7) | T009、T010、T020 |

## Dependencies & Execution Order

- Phase 2 の順: T002 → T003 → (T004 → T005) → T006 → T007 → T008 → T009 → T010。T004・T005 は T002・T003 と並行できる。**T006 は T005 の後、T012 より前**(Spec Lead の指示と plan の申し送り)
- US1: T011、T012、T013(テストは並行して書ける)→ T014 → T015 → T016 → T017 → T018、T019。T015 は T008 と T014 の後
- US2: US1 の T015 の後
- US3: T022・T023 は Phase 2 の後いつでも書けるが、T024 は T015 の後(同じ `LoginPage.tsx` を変更するため)
- Polish は全ストーリーの後

### Parallel Opportunities

- T004(単体テスト)は T002・T003(スキーマ)と並行できる
- T011(単体テスト)と T012(統合テスト)、T013(テストの補助と画面のテスト)は別のファイルで並行して書ける
- T018(log-safety)と T019(E2E)は並行できる
- T022(画面のテスト)と T023(E2E)は並行できる

## Implementation Strategy

### MVP First

1. Phase 2 を完了する → すべての行が `email_lookup` を持つ(画面の動作は変わらない)
2. US1 を完了する → メールアドレスでログインでき、失敗と試行の制限が安全になる(要望の中心)
3. US2 で既存のログインが壊れていないことを固める
4. US3 で画面の表示名と案内を整える

### Incremental Delivery

各タスクのコミットごとに `npm run verify` を通してから push する(憲章の品質ゲート。pre-push フックでも実行される)。

## 実装結果

2026-12-07、Implementer。

### T021
T020 の回帰テストは、T014・T015 の実装のままですべて通った。**変更なし**で完了とする。

### T025(手で確かめる手順)
開発用の PostgreSQL に専用のデータベースを作り、起動したサーバーと Mailpit に対して確かめた。#2〜#10 は API を呼ぶスクリプトで実行した。

| # | 結果 |
|---|---|
| 1 | OK(E2E の `accessibility.spec.ts` で4つのブラウザの構成を確認) |
| 2〜5 | OK |
| 6 | OK。4種類の失敗が同じ 401 と本文。応答時間は 204〜211ms で目立った差はない |
| 7〜9 | OK |
| 10 | OK。6回目が 429、次の1分の枠でログインできる |
| 11 | OK(E2E の `auth.spec.ts` の (d)(Chromium の仮想認証器)と (e)) |

- 既存の利用者(憲章 IV): main のコードで作った ID とパスワードのアカウントが、0004 と起動時の補完(ログは件数 1 だけ)の後、ID でもメールアドレスでもログインできた。`email_lookup` が NULL の行は 0。
- 暗号化とログ: `npm run verify:encryption` は「平文は見つかりませんでした」。サーバーの出力に、入力したアドレス、ID、パスワードはなかった。

### T027(品質ゲート)
- `npm run verify`: 成功(型検査、lint、テスト、npm audit は脆弱性 0 件、secretlint)。
- `npx playwright test`(ブラウザの構成ごとに実行): chromium 146件成功。firefox 130件成功、16件スキップ。mobile-360 146件成功。webkit 140件成功、5件スキップ、**1件失敗**。
  - 失敗は `diary-favorites.spec.ts` の「round-trips favorites to another account…」。一覧の読み込みを待たずに本文を読むために時々失敗する。main のコードでも同じ形で失敗し、このブランチでもこのファイルだけの実行では8件すべて成功する。この機能と無関係のため変更していない。
  - firefox の初回は、`toolbar.spec.ts` の1件が axe の実行中のページのクラッシュで失敗し、再実行では全件成功した。
  - ポート 4173 を別の作業の preview サーバーが使っていたため、実行の間だけ手元で 4174 に変えた(コミットしていない)。

### 設計の文書との違い
- contracts/auth-api.md と T012 は、1024文字を超える `identifier` を **400** としているが、あわせて指定している既存の `parseJson` の検証は **422**(400 は JSON の形式の誤りだけ)。既存の動作を変えず、テストも 422 にした。文書の記載の誤りと判断した。
- T002 の「既存の列の検査(「has the documented columns…」)」は反応のテーブルの検査で、`users` の列の検査はなかったため、`users` の列の検査を新しく加えた。
- 上の「既存のテストの変更」に加えて、`e2e/auth.spec.ts` の「(c)」の失敗のメッセージを新しい文言に変えた(contracts の画面の表による)。

## Phase 7: 追加の修正(QA で見つかった不具合、人間の指示でこの PR に含める)

画面からのメールアドレスの変更が、本人確認の「確認する」で進まない(main でも起きる)。015 FR-004 の「変更した後のアドレスでログインする」ための操作が画面からできない。

- [x] T028 `apps/web/tests/security-settings.test.tsx` に `<form>` の入れ子がないことと確認メールの送信まで進むことのテストを、`e2e/auth.spec.ts` に「(g)」(画面からメールアドレスを変更し、新しいアドレスでログインする)を加える(失敗を確認してコミット)
- [x] T029 `apps/web/src/features/auth/SecuritySettings.tsx` の本人確認のダイアログを `<form>` の外に出す(`EmailChange`。同じ書き方の `PasswordSettings` も直す)。T028 を通す


### T028・T029 の結果(2026-12-07、Implementer)
- 修正前: 単体テストは入れ子の `<form>` を検出して失敗し、E2E の (g) は chromium、firefox、webkit で確認メールが届かず失敗した。
- 修正後: (g) は4つのブラウザの構成で成功した(本人確認 → 確認メールの送信 → OTP の入力 → 変更 → 新しいアドレスでログイン)。`npm run verify` は成功。
- 全 E2E: chromium 147件成功。firefox 131件成功、16件スキップ。webkit 142件成功、5件スキップ。mobile-360 146件成功、**1件失敗**。
  - 失敗は `diary-reactions.spec.ts` の「keeps the display and shows an error when pressed offline (US1-6)」の時間切れ。main のコードでも10回中7回、同じように失敗するため、この PR とは無関係。変更していない。

## Phase 8: 説明の文言(人間の指示でこの PR に含める)

- [x] T030 `apps/web/src/features/legal/PrivacyPage.tsx`(保存するもの、メールアドレスの使い道)と `apps/web/src/features/auth/SignupPage.tsx` の説明に、メールアドレスをログインにも使うことを書く。`apps/web/tests/privacy.test.tsx` と `auth.test.tsx` に文言のテストを先に加える。登録の画面は「のみ使います」が正しくなるように、アカウントの安全に関わる通知も挙げる
  - 結果(2026-12-07): 追加したテストは修正前に失敗し、修正後に `npm run verify` が成功した。E2E の `accessibility.spec.ts` と `auth.spec.ts` は4つのブラウザの構成で122件成功、2件スキップ
- [x] T031 `apps/web/src/features/auth/SignupPage.tsx` の使い道に「登録時の確認」を加える(「のみ使います」に漏れがあったため。順序はデータの取り扱いの説明に合わせる)。`auth.test.tsx` の期待する文を先に変える
