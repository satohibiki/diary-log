# Research: パスキーでのログインでもメールアドレスを使えるようにする

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-08

この機能の設計判断をまとめる。セキュリティに関わる判断(§3、§4、§5)は [ADR-0018](../../docs/adr/0018-passkey-email-login.md) に記録する。新しい依存は追加しない(脆弱性の確認の対象となる追加はない)。

## 0. 現状(004 と 015 の実装)

- `POST /api/v1/auth/login/options` は識別子を受け取らず、`allowCredentials` が空のチャレンジを返す(端末は保存済みのパスキーを候補に出す)。
- `POST /api/v1/auth/login/verify`(`apps/server/src/auth/routes.ts`)は `{ handle: handleSchema, challengeId, credential }` を受け取る。処理は次の順:
  1. `login-verify-ip`(IP ごと 10回/分、パスワードと共用)
  2. 本文の検証。**ID の形式に合わないと 422 `validation`「入力内容を確認してください」**(Issue の症状の原因)
  3. `login-ip-handle`(IP と入力されたままの ID の組 5回/分)
  4. `consumeChallenge`
  5. `findUserByHandle` と `findPasskeyByCredential`
  6. **アカウントがない、またはパスキーの持ち主が違えば、署名を検証せずに 401**
  7. `verifyAuthentication`(署名の検証と、署名カウンター・最終利用日時の更新)、セッションの作成
- 015 で、パスワードでのログインには `parseLoginIdentifier`(`auth/login-identifier.ts`)と、`routes.ts` の中の閉包 `findLoginUser`(ID なら `findUserByHandle`、メールアドレスなら `findUserByEmailLookup`、形式の誤りなら相手なし)がある。`findUserByEmailLookup` は `email_lookup` が等しい行が**ちょうど1行**のときだけ返す(ADR-0016)。
- 画面(`LoginPage.tsx`)は、パスキーのボタン(`type="button"`)を押すと、識別子が空でも `login/options` と端末での認証を始め、`{ handle: identifier, … }` を送る。401 は problem の `title`「認証できませんでした」がそのまま表示される。

## 1. 識別子の解釈とアカウントの解決の共通化(FR-001〜FR-004、憲章 VII)

- **Decision**: `routes.ts` の閉包 `findLoginUser` を、`apps/server/src/auth/login-identifier.ts` の `resolveLoginUser(deps, raw): Promise<UserRow | undefined>` に移す。中身は 015 と同じ(`parseLoginIdentifier` で判別し、ID は `findUserByHandle`、メールアドレスは `findUserByEmailLookup`、形式の誤りは問い合わせずに `undefined`)。`login/password` と `login/verify` の両方からこれだけを呼ぶ。
- **Rationale**: 判別、正規化、確認済みのアドレスだけでの照合、重複の扱いは 015 で決めた規則そのもので、パスキーで変える理由がない(spec の Clarifications)。関数を1つにすれば、ログインの方法によって識別子の規則が分かれることがない。メールアドレスの照合は ADR-0016 の方式をそのまま使い、変えない(ADR の追加が必要な変更はない)。
- **Alternatives considered**:
  - パスキーの経路だけで別に判別する: 規則が2か所になる(憲章 VII に反する)。
  - 重複したメールアドレスでも、パスキーの持ち主が重複の中にいれば成功させる: spec の FR-004 が禁じている(案内と動作が食い違う)。

## 2. 要求の項目名と形式の検証(FR-005、SC-005)

- **Decision**: 本文を `{ identifier: z.string().max(1024), challengeId: uuidSchema, credential: credentialSchema }` にする。`handle` から `identifier` に名前を変える(015 の `login/password` と同じ)。識別子の形式の誤りは本文の検証(422)ではなく、`resolveLoginUser` の「相手なし」として扱い、401 にする。
- **Rationale**: ID の形式を本文の検証で弾くと 422 になり、メールアドレスや形式の誤りが 401 と区別できる(FR-005 に反する)。1024文字を超える、文字列でない、`challengeId` や `credential` の形が誤り、の場合は既存の `parseJson` のとおり 422 のままにする(JSON として読めない本文だけ 400)。FR-005 の「422 を返さない」は、上限以内の識別子の形式の誤りについての要件で、これらには当てはまらない。これらは識別子の登録の有無と関係せず、利用者の画面からは起こらない。
- **Alternatives considered**: `handle` と `identifier` の両方を受け付ける: アプリとサーバーは同じイメージで同時にデプロイされるため不要(015 research §8 と同じ。憲章 VI)。

## 3. 区別できない失敗(FR-005、FR-006、FR-007、SC-003、SC-004)

- **Decision**: `login/verify` を次の1本の流れにする。

  1. 回数制限(§5)を、照合の前に消費する。
  2. 本文を検証する(§2)。
  3. `consumeChallenge`(既存)。
  4. `resolveLoginUser(deps, identifier)` で、照合の相手を**最大1人**に決める(§1)。
  5. `findPasskeyByCredential` で、送られたパスキーを探す。
  6. パスキーがあれば、**相手の有無と一致に関係なく**署名を検証する(`verifyAssertion`。§4)。検証に失敗すれば 401。パスキーがなければ 401。
  7. 相手がいない、または `passkey.userId !== user.id` なら 401。
  8. 成功: `recordPasskeyUse`(§4)、`full` のセッションを作る。初めての端末でも OTP を求めない(FR-009、004 のまま)。

  401 はすべて同じ `errors.authenticationFailed()`(状態、本文、ヘッダーが同じ)。

- **Rationale**:
  - 現状は「相手がいない・持ち主が違う」ときに署名の検証を省き、検証する場合より速く返る。今は ID だけなので差は小さいが、メールアドレスを受け付けると、**自分のパスキー(署名は必ず正しい)と他人のメールアドレス**を組み合わせて試す攻撃者にとって、「署名の検証があったか」が「そのアドレスが1つのアカウントに登録されているか」の手がかりになりうる。そこで、署名の検証を識別子の結果より前に置き、識別子に関係なく行う。
  - これで、識別子の状態によって変わるのは手順4の問い合わせの結果だけになる。問い合わせは ID でもメールアドレスでも索引を使う1回(`LIMIT 2`)で、時間の差はネットワークの揺らぎに埋もれる。形式の誤りのときだけ問い合わせを省くが、形式の正否は入力した本人が知っていることで、登録の有無と関係しない(015 research §4 と同じ扱い)。
  - 署名の検証の有無は、送られたパスキーが登録済みか、署名が正しいかだけで決まる。どちらも攻撃者が自分で用意したものの性質で、識別子の情報を漏らさない。
  - パスワードの scrypt(約100ms)と違い、署名の検証は 1ms 未満で、ダミーの検証は不要(パスキーがない場合に検証の代わりの計算をしても、識別子の情報は増えも減りもしない)。
- **Alternatives considered**:
  - **識別子からアカウントが決まらないときに、ダミーの公開鍵で検証する**(Spec Lead からの検討依頼): 手順6で、識別子に関係なく**実際の**パスキーで検証するため不要。ダミーより単純で、処理が完全に同じになる。
  - **失敗を一定の時間まで待たせる**: 実装と試験が複雑になり、処理をそろえる既存の方式(015)で足りる(憲章 VI)。
  - **持ち主が違うときにパスキーの持ち主のアカウントにログインさせる**(識別子を無視する): spec のスコープ外(識別子なしのログイン)で、FR-006 が禁じている。

## 4. 署名の検証と、パスキーの利用の記録の分離(§3 の手順6・8)

- **Decision**: `apps/server/src/auth/webauthn.ts` の `verifyAuthentication` を2つに分ける。
  - `verifyAssertion(deps, response, challenge, passkey)`: 署名を検証し、成功なら新しい署名カウンターを返す。失敗は 401。DB に書かない。
  - `recordPasskeyUse(deps, passkey, newCounter)`: 署名カウンターと最終利用日時を更新する。
  - `verifyAuthentication` は「`verifyAssertion` の後に `recordPasskeyUse`」の合成として残し、step-up と復旧の呼び出しは変えない。
  - テストで検証の回数を数えられるよう、`webauthn.ts` に `internals = { verifyAuthenticationResponse }` を置き、`verifyAssertion` はそれを通して呼ぶ(`password.ts` の `internals.derive` と同じ方式)。
- **Rationale**: 識別子と持ち主が一致しない失敗で、パスキーの最終利用日時を更新すると、パスキーの一覧の「最終利用」が、ログインしていない操作で変わる。また、DB の書き込みの有無が失敗の種類で変わらないよう、書き込みは成功時だけにする(失敗のどの場合も書き込みなし)。チャレンジは手順3で消費済みのため、記録しなかった署名の再利用はできない。
- **Alternatives considered**: 署名が正しければ一致しなくても記録する: 失敗の間の処理は同じになるが、上の「最終利用」の意味が変わる。

## 5. 試行の制限の単位(FR-008)

- **Decision**: `POST /auth/login/verify` の回数制限を次の2つにする。
  - `login-verify-ip`: IP ごと 10回/分(既存のまま。パスワードのログインと共用)
  - **`login-passkey-ip`(新規)**: IP ごと 5回/分。004 の `login-ip-handle`(IP と入力されたままの ID の組 5回/分)を置き換える。キーに本文を使わないため、`login-verify-ip` の直後(本文の検証の前)に消費する。
- **Rationale**: 015 research §5 と同じ考え方。
  - 識別子を含むキーでは、ID とメールアドレス(さらに大文字と小文字の違い)を使い分けるだけで上限が増える。IP だけをキーにすれば、1つの IP からの試行は表記に関係なく 5回/分を超えない。1つの IP から1つのアカウントへの上限は 004 と同じ 5回/分で、増えない。
  - 解決したアカウントをキーにすると、429 の早さで ID とメールアドレスの結び付き(登録の有無)が分かる。キーに照合の結果を使わない。
  - アカウント単独では制限しない(第三者が本人を締め出せないようにするため。004)。
  - 平文の識別子(メールアドレス)を回数制限のキーに使わないため、HMAC 化されているとはいえ、`rate_limits` にメールアドレスに由来する値を新たに残さない。
- **Alternatives considered**:
  - **`login-ip-handle` のキーを「IP と正規化した識別子」にする**: ID とメールアドレスの使い分けで、同じ IP から同じアカウントへ 10回/分まで試せる。
  - **パスワードの `login-password-ip` と共用する**: パスワードの失敗でパスキーのログインまで止まる。今は方法ごとに分けている(004)ため、分けたままにする。
- **影響**: 同じ IP(家庭の同じ回線など)から複数の人が続けてパスキーのログインを試すと、合わせて 5回/分で制限される。パスキーのログインは端末での操作を伴うため、正常な利用で 5回/分に達することはほぼない。固定のウィンドウのため最長1分で解ける。

## 6. 初めて使う端末の確認(FR-009)

- **Decision**: 変えない。パスキーでのログインは、識別子の種類に関係なく、成功したら `full` のセッションを作り、OTP を求めず、メールも送らない。
- **Rationale**: 004 Edge Cases、spec の Clarifications。この経路ではメールアドレスを復号しない。

## 7. 画面(FR-010〜FR-012、User Story 3)

- **Decision**:
  - 「パスキーでログイン」を押したとき、識別子(入力時に前後の空白を除いた値)が空なら、`login/options` を呼ばず、端末での認証も始めずに、`UserFacingError`「ID またはメールアドレスを入力してください」を投げる(既存の `ErrorMessage` で `role="alert"` に出る)。
  - 送信の本文を `{ identifier, challengeId, credential }` にする。
  - 401 は `UserFacingError`「ID・メールアドレス、またはパスキーが正しくありません」に置き換える(パスワードの `wrongCredentials` と同じ形。どの項目が違うかを示さない)。429 などそのほかのエラーは既存のまま表示する。
  - 端末の操作のキャンセル・時間切れ(`getPasskey` の `UserFacingError`)は変えない(FR-011、016 FR-007)。
  - 案内「複数のアカウントで同じメールアドレスを使っている場合は、ID でログインしてください。」は、015 のまま常に表示する。この文はログインの方法を限定しておらず、パスワードとパスキーのどちらにも当てはまる(FR-012)。文言は変えない。
  - 「パスキー(ID が必要)」というコメントを、ID またはメールアドレスで使える旨に直す(表示には出ていないが、読み手を誤らせるため)。
  - 失敗の後もログイン画面にとどまり、入力欄の値は state に残る(既存の動作。テストで確かめる)。
- **Rationale**: 空の入力の確認は登録の有無と関係しないため、サーバーに問い合わせずに画面で行える(015 US3-3 と同じ扱い)。判別の知識は画面に持たせない(015 research §1)。
- **Alternatives considered**: 空の判定をサーバーで行う: 端末での認証を済ませた後に失敗が分かり、FR-010 を満たさない。

## 8. テストの方針(憲章 V)

- **サーバーの単体**: `resolveLoginUser` は DB を使うため統合テストで扱う。`parseLoginIdentifier` の単体テストは変えない(規則が同じため)。
- **サーバーの統合(実 DB、新規 `passkey-email-login.test.ts`)**:
  - メールアドレスでのパスキーのログイン(成功、大文字と空白、パスワードを持たない利用者、初めての端末で OTP もメールもない)。
  - 失敗(未登録のアドレス、確認前の変更先、退会したアカウントのアドレス、重複したアドレス(正しいパスキーでも失敗し、ID なら成功)、自分のアドレスと別のアカウントのパスキー、未登録の ID、形式の誤り `a@@b`・`abc!`)が、すべて同じ状態・本文の 401 で、どれも `internals.verifyAuthenticationResponse` をちょうど1回呼び、`passkeys` の署名カウンターと最終利用日時を変えず、セッションの Cookie を設定しない。
  - 重複の解消(片方の退会、メールアドレスの変更)の後はメールアドレスで成功する。
  - 回数制限: 同じ IP から ID・メールアドレス・表記を変えて交互に 5回試すと 6回目は 429、別の IP からは成功する。`rate_limits` に `login-ip-handle` の行ができない。
- **既存のテストの変更**: `login.test.ts` の要求の項目名 `handle` → `identifier`(API の変更による)。「limits attempts per IP and ID」は、別の識別子でも同じ IP からは 429 になるという新しい単位の期待に書き換える(FR-008。期待はより厳しくなる)。理由をテストのコメントに記録する。step-up と復旧のテストは変えない(`verifyAuthentication` の振る舞いは同じ)。
- **ログ**: `log-safety.test.ts` に、メールアドレスでのパスキーのログイン(成功と失敗)で、アドレス、ID、credential の id がログに出ないことを加える。
- **画面**: 空の入力で `login/options` と `startAuthentication` が呼ばれず入力を求めるメッセージが出ること、送信の本文の項目名、401 のメッセージ、失敗後に入力欄の値が残ること、キャンセル時の表示が変わらないこと、案内の常時表示。
- **E2E**: Chromium の仮想認証器で、メールアドレス(大文字を混ぜる)とパスキーでログインする。
