---

description: "Task list for 051-diary-voice-input"
---

# Tasks: 日記の文章の音声入力

**Input**: Design documents from `/specs/051-diary-voice-input/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/voice-transcription.md, contracts/voice-input-ui.md, quickstart.md

**Tests**: 必須(憲章 V)。テストのタスクは、対応する実装のタスクより前に置き、実装の前に**失敗**することを確かめて、そのタスクの下に記録する。実装の後の成功も、実装のタスクの下に記録する。

**Organization**: 共通の土台(Phase 2)の後、spec の優先順(US1・US2 が P1、US3・US4 が P2)。1 つのタスクは 1 回のコミット。

**Push の注意**: 失敗するテストを含むコミットは、単独で push しない(pre-push の `npm run verify` が失敗する)。対応する実装のタスクのコミットまで終えてから push する。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、依存がない)
- **[Story]**: 対応するユーザーストーリー(US1〜US4)

## Path Conventions

- サーバー: `apps/server/src/`、`apps/server/tests/`。画面: `apps/web/src/`、`apps/web/tests/`。共有: `packages/shared/src/`。E2E: `e2e/`(plan.md の Project Structure)
- テスト名には spec のシナリオ番号か contracts の番号と `(051)` を含める(例: `V2-4: rejects a stereo WAV with invalid-audio (051)`、`U9: stops the microphone when the style tab changes (051)`)
- 変えない: `apps/web/src/lib/draft-store.ts`(書きかけの形式。FR-009・FR-018)、DB のスキーマ・マイグレーション、`docs/export-format.md`、CSP の値
- 音声・認識した文字を `console`・ログに出さない(FR-019)。テストの音声は合成した波形だけを使い、人の声を録音したファイルをリポジトリに入れない

---

## Phase 1: Setup

- [x] T001 [P] 共有の定数とスキーマを加える: `packages/shared/src/voice.ts`(`VOICE_SAMPLE_RATE`・`VOICE_MAX_SECONDS`・`VOICE_MIN_SECONDS`・`voiceTranscriptionSchema`・`voiceAvailabilitySchema`。data-model.md の表のとおり)を作り、`packages/shared/src/index.ts` から公開する。スキーマのテスト(`text` が 10,000 文字を超えると失敗する、`available` が真偽値でないと失敗する)を `packages/shared/tests/voice.test.ts` に先に書き、失敗を確かめてから実装する
  - 記録: 実装の前に `voice.test.ts` を実行し、4 件が失敗した(`voice.ts` がない)。実装の後は `shared` の 127 件がすべて成功した。
- [x] T002 [P] E2E の偽のマイクに入れる音を加える: 1 秒の 440Hz の正弦波(16kHz・モノラル・16bit、振幅 0.3)の `e2e/fixtures/voice-tone.wav` を、Node の短いスクリプトで生成してコミットする。声を含まない合成の音にする。生成に使ったコマンドは、このタスクの下に記録する(research.md §11)
  - 記録: 生成コマンド: `node -e` で、16kHz・モノラル・16bit・振幅 0.3・440Hz・1 秒の正弦波を 44 バイトの見出しの WAV にして `e2e/fixtures/voice-tone.wav`(32,044 バイト)へ書いた。声は含まない。

---

## Phase 2: Foundational(サーバーの土台と権限。すべてのストーリーの前提)

- [x] T003 [P] 設定のテストを書く: `apps/server/tests/unit/config.test.ts` に、`WHISPER_CLI_PATH`・`WHISPER_MODEL_PATH` の両方なし → `whisper: null`、両方あり(テスト用の一時ファイル。実行の権限あり)→ 値を持つ、片方だけ → `ConfigError`、相対パス → `ConfigError`、ファイルがない・実行できない → `ConfigError` を加える(contracts/voice-transcription.md「設定」、research.md §5)。失敗を確かめる
  - 記録: 実装の前に 7 件が失敗した。
- [x] T004 設定を実装する: `apps/server/src/platform/config.ts` の `Config` に `whisper: { cliPath: string; modelPath: string } | null` を加え、T003 の規則で読む(`fs.accessSync` の `X_OK`・`R_OK`)。T003 の成功を記録する
  - 記録: `config.test.ts` は 22 件すべて成功した。
- [x] T005 [P] WAV の検証のテストを書く: `apps/server/tests/unit/wav.test.ts` に、data-model.md「WAV の検証の規則」の各行(正しい WAV、`LIST` の塊を挟む WAV、奇数の長さの塊、RIFF でない、PCM でない、2 チャンネル、44.1kHz、8bit、`data` が 2 つ、`data` の長さが奇数・ファイルを超える、0.5 秒未満、60 秒を超える)と、`buildWav(samples)` が 44 バイトの見出しで作り直し、元の WAV のほかの塊を含まないことを書く。失敗を確かめる
  - 記録: 実装の前は `wav.ts` がなく、テストが読み込めずに失敗した。
- [x] T006 WAV の検証を実装する: `apps/server/src/voice/wav.ts` に `parseWav(buf: Buffer): Int16Array`(失敗は `errors.invalidAudio()`)と `buildWav(samples: Int16Array): Buffer` を作る。`apps/server/src/platform/errors.ts` に `invalidAudio`(422 `invalid-audio`「音声として読み込めませんでした」)・`voiceUnavailable`(503 `voice-unavailable`「このサービスでは音声入力を使えません」)・`transcriptionFailed`(500 `transcription-failed`「文字にできませんでした」)を加える。T005 の成功を記録する
  - 記録: `wav.test.ts` は 10 件すべて成功した。
- [x] T007 [P] 文字にする処理のテストを書く: `apps/server/tests/helpers/fake-whisper.ts`(偽の `whisper-cli`。引数・環境変数・標準入力のバイト数を記録し、指定の出力・終了コード・待ち時間で振る舞う Node のスクリプト)を作り、`apps/server/tests/unit/transcriber.test.ts` に次を書く: 引数が `-m <model> -l ja -nt -np -t <n> -f -` で固定(V2-S2)、`env` が空(`DATA_ENCRYPTION_KEYS` などが子に届かない)、標準入力に渡したバイト列が入力と同じ、改行と前後の空白を除く(V2-S4)、`[BLANK_AUDIO]` だけなら空、終了コードが 0 以外 → `TranscriptionError('exit-code')`、時間切れ → 子が止められ `TranscriptionError('timeout')`、出力が上限を超える → `TranscriptionError('output-too-large')`、2 つを同時に呼ぶと順番に 1 つずつ動く(V2-S3)、標準エラーの内容を戻り値・エラーに含めない。失敗を確かめる
  - 記録: 実装の前は `transcriber.ts` がなく、テストが読み込めずに失敗した。偽の `whisper-cli` は、子プロセスに環境変数を渡さないため、振る舞いを「モデルのパス + `.json`」で指定する。
- [x] T008 文字にする処理を実装する: `apps/server/src/voice/transcriber.ts` に `Transcriber` 型・`TranscriptionError`・`createWhisperTranscriber({ cliPath, modelPath, threads, timeoutMs, maxOutputBytes, spawn })` を作る(research.md §4。`spawn(cliPath, args, { env: {}, stdio: ['pipe', 'pipe', 'ignore'], shell: false })`、`SIGKILL`、Promise の鎖で直列)。T007 の成功を記録する
  - 記録: `transcriber.test.ts` は 14 件すべて成功した。
- [x] T009 [P] 権限のヘッダーのテストを書く: `apps/server/tests/integration/security-headers.test.ts` の `security headers` の `it.each` に、`permissions-policy` が `camera=(), microphone=(self), geolocation=()` であることを加える(FR-014、ADR-0029)。失敗を確かめる
  - 記録: 実装の前に 3 件が失敗した(`microphone=()` のまま)。
- [x] T010 権限のヘッダーを変える: `apps/server/src/platform/security.ts` の `Permissions-Policy` を `camera=(), microphone=(self), geolocation=()` にする。CSP は変えない。T009 と既存のヘッダーのテストの成功を記録する
  - 記録: `security-headers.test.ts` は 13 件すべて成功した。

**Checkpoint**: 設定・WAV・whisper-cli の実行・権限が単体で動く。

---

## Phase 3: User Story 1 - 話して日記の文章を入れる (Priority: P1) 🎯 MVP

**Goal**: ボタンを押して話し、もう一度押すと、文字がカーソルの位置に入る。直してから保存できる。

**Independent Test**: quickstart.md §4 の M1〜M4、§2 の US1 のテスト。

### Tests for User Story 1

- [x] T011 [US1] API のテストを書く: `apps/server/tests/helpers/app.ts` の `buildTestContext` に `transcriber?: Transcriber | null` の選択肢を加え(既定 `null`)、`apps/server/tests/integration/voice-transcription.test.ts` に contracts/voice-transcription.md の V1(設定あり・なし・未ログイン)と V2-1・V2-2・V2-3・V2-4・V2-5・V2-6・V2-9・V2-10 を、偽の `Transcriber` で書く。偽の `Transcriber` が受け取る WAV が 44 バイトの見出しで作り直されていること(V2-S2)も確かめる。失敗を確かめる
  - 記録: 実装の前に 13 件が失敗した(`voice/routes.ts` がなく、V1・V2 が 404)。`buildTestContext` の `transcriber` は、テストの途中で `ctx.deps.transcriber` を差し替えられるよう、要求のたびに読む。V2-5 の 413 は「音声が大きすぎます」の題にするため、`errors.payloadTooLarge` に題を任意で渡せるようにした(既定は変えない)。
- [x] T012 [P] [US1] 画面の WAV のテストを書く: `apps/web/tests/voice-wav.test.ts` に、`encodeWav(samples)` の見出し(RIFF・PCM・1ch・16000Hz・16bit・長さ)、標本の変換(-1〜1 を Int16 に。範囲外は切り詰め)、`peak(samples)`、`toMono16k(blob, deps)` が `decodeAudioData` の結果を `OfflineAudioContext(1, ceil(duration*16000), 16000)` で描画すること(偽の `AudioContext`・`OfflineAudioContext` を渡す)を書く。失敗を確かめる
  - 記録: 実装の前は `wav.ts` がなく、テストが読み込めずに失敗した。実装の後は 6 件が成功した。
- [x] T013 [P] [US1] 聞き取りのフックのテストを書く: `apps/web/tests/use-voice-input.test.tsx` に、`recorder.ts` と `wav.ts` を `vi.mock` で差し替え、`fetch` を偽にして、次を書く: U1(開いただけでは `getUserMedia` を呼ばない。`checking` → 可否の API → `idle`)、可否の確認に失敗しても `idle`(押したときに改めて確かめる)、U2(`toggle` で `listening`)、U3(もう一度 `toggle` で録音を止めてから `transcribing`、`POST /me/voice-transcriptions` に `audio` を送り、`onText` に結果を渡して `idle`)、U10(偽の時計で 60 秒 → 自動で止めて文字にし、notice が「60秒で聞き取りを止めました」)。失敗を確かめる
  - 記録: 実装の前は `use-voice-input.ts` がなく失敗した。**L2**: テスト名 `L2: when the availability check fails the state is idle; pressing checks again by sending, and a 503 voice-unavailable makes it unavailable` が「可否の確認に失敗 → `idle` → 押したときの送信の 503 で `unavailable`」の流れを確かめる。
- [x] T014 [US1] 記入画面のテストを書く: `apps/web/tests/diary-editor.test.tsx` に、フックの代わりに偽の聞き取り(`onText` を呼べるもの)を使って、U4(「今日は」の後に「晴れでした」)、U5(選択の置き換え)、U6(保存の要求を送らず、書きかけを書く。書きかけの値が `Draft` の既存の項目だけ)、U7(1行日記で 45 + 10 文字 → 「5 文字多い」・保存を拒む)・US4-2(テキスト日記で上限を超える)、U8(改行を除く。全スタイル)、U18(`<script>` が文字として入る)、US1-7(直して保存すると直した文章が送られる)、US1-8(3 つのタブと編集画面にボタンがある)、US1-9・US3-6(`type="button"`、名前「音声入力」/「聞き取りを止める」、`aria-pressed`、`role="status"` の文字。色だけに頼らない)、編集画面で保存するまで `PUT` を送らない(Edge Cases)を書く。失敗を確かめる
  - 記録: 実装の前に新しい 13 件が失敗した(既存の 82 件は成功)。**L1**: `FR-001 (L1)` のテストで、ボタンが 1 つだけで、タグ欄・天気欄の中になく、`#diary-remaining` の直前にあることを確かめる。既存のテスト 1 件(`tells the user when the tag suggestions cannot be loaded ...`)は、音声入力の状態の文字(`role="status"`)が同じ画面に増えたため、`findByRole('status')`(1 つだけを想定)を「status のどれかに候補の知らせがある」に直した。確かめる内容(知らせの文言)は変えていない。

### Implementation for User Story 1

- [x] T015 [US1] API を実装する: `apps/server/src/voice/routes.ts`(V1・V2。`requireAuth('full')`、`bodyLimit` 2.5MiB、`parseBody` → `parseWav` → `buildWav` → `transcriber.transcribe`、`finally` で `fill(0)`)を作り、`apps/server/src/app.ts` の `AppDeps` に `transcriber: Transcriber | null` を加えて `routeModules` に登録し、`apps/server/src/server.ts` で `config.whisper` から `createWhisperTranscriber`(`threads = min(os.availableParallelism(), 8)`、60 秒、64KiB)か `null` を渡す。回数制限はこのタスクでは入れない(T022)。T011 の成功を記録する
  - 記録: `voice-transcription.test.ts` は 13 件すべて成功した(回数制限は T022)。
- [x] T016 [P] [US1] 画面の WAV を実装する: `apps/web/src/features/diary/voice/wav.ts`(`encodeWav`・`peak`・`toMono16k`)。T012 の成功を記録する
  - 記録: `voice-wav.test.ts` は 6 件すべて成功した。
- [x] T017 [US1] 録音とフックを実装する: `apps/web/src/features/diary/voice/recorder.ts`(`getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })`、`MediaRecorder`、`start()`・`stop(): Promise<Blob>`・`cancel()`。止めるときは先にすべてのトラックを `stop()`)と `apps/web/src/features/diary/voice/use-voice-input.ts`(data-model.md の状態の移り変わりのうち、US1 の分)。送信は既存の `api()` の `form`。T013 の成功を記録する
  - 記録: `use-voice-input.test.tsx` は 5 件すべて成功した。
- [x] T018 [US1] ボタンを置く: `apps/web/src/features/diary/voice/VoiceInputButton.tsx`(contracts/voice-input-ui.md「配置と名前」)を作り、`apps/web/src/features/diary/DiaryForm.tsx` の文章欄の後・`#diary-remaining` の前に置く。`onText` は既存の `insertText(bodyRef.current, stripLineBreaks(text))`(research.md §9)。`apps/web/src/styles.css` にボタンと状態の見た目(360px 幅で横にはみ出さない)を加える。T014 の成功を記録する
  - 記録: `diary-editor.test.tsx` は 95 件すべて成功した。ボタンは、文章欄を含む領域(`tabpanel`)の直後・`#diary-remaining` の直前の `div.voice-input` に置いた。

**Checkpoint**: whisper.cpp を設定した開発の環境で、話した文字が入る(quickstart.md §4 M1〜M4)。

---

## Phase 4: User Story 2 - 声が外へ出ず、残らないと分かって使える (Priority: P1)

**Goal**: 音声を外へ送らず、どこにも残さない。使えない環境では押せず、理由が分かる。説明のページで分かる。

**Independent Test**: quickstart.md §3 Q1、§4 M7〜M9、§2 の US2 のテスト、E2E の配信元以外への要求 0 件。

### Tests for User Story 2

- [x] T019 [P] [US2] 保存しない・ログに出さないことのテストを書く: `apps/server/tests/integration/voice-transcription.test.ts` に V2-S1(偽の `Transcriber` が特定の文字を返す要求の後、`logs` のどの行にもその文字がない。`diaries` などの表の行数が変わらない)、V2-7(偽の `Transcriber` が `TranscriptionError` を投げる → 500 `transcription-failed`、ログは `errorName`・`errorCode` だけ。V2-S5)、V2-8(1 時間に 61 回目 → 429 `too-many-requests`)を加える。失敗を確かめる
  - 記録: 実装の前に 2 件が失敗した(V2-7: 認識の失敗が `server-error` になった、V2-8: 61 回目も 200)。V2-S1(保存しない・ログに出さない)は、T015 の実装がもともと書かない・出さないため、書いた時点で成功した(退行を防ぐ検査として残す)。
- [x] T020 [P] [US2] 使えない環境のテストを書く: `apps/web/tests/use-voice-input.test.tsx` に U16(`MediaRecorder`・`getUserMedia`・`OfflineAudioContext` のどれかがない、`isSecureContext` が false → `unsupported`、ボタンは押せず「このブラウザーでは音声入力を使えません」)、U17(`available:false` → `unavailable`、送信の 503 `voice-unavailable` → `unavailable`)、`window.SpeechRecognition`・`window.webkitSpeechRecognition` を偽にしても一度も作られない(US2-5、FR-011)、音声の `Blob` が `indexedDB`・`localStorage`・`sessionStorage`・`caches` に書かれない(`draft-store` の関数の呼び出しの引数に `Blob` の音声がない。FR-009)を加える。`apps/web/tests/diary-editor.test.tsx` に、`unsupported` のときもタブ・天気・絵・保存が今のとおり動くこと(Edge Cases)を加える。失敗を確かめる
  - 記録: 実装の前に U16(未対応の判定)が失敗した。U17・SpeechRecognition を作らない・保存領域に書かない・編集画面の未対応の表示は、T017 までの実装がもともと満たすため、書いた時点で成功した(退行を防ぐ検査として残す)。
- [x] T021 [P] [US2] 説明のページのテストを書く: `apps/web/tests/privacy.test.tsx` に、「音声入力」の見出しがあり、声を保存しないこと、本サービスの外へ送らないこと(ブラウザーや OS の提供元の音声認識サービスを使わないこと)、文字にした文章は他の日記の文章と同じ扱いであること、OS やキーボードアプリの音声入力は本サービスの外の機能であること、マイクはボタンを押したときだけ使うことが書かれていることを加える(US2-6、FR-020)。失敗を確かめる
  - 記録: 実装の前に 1 件が失敗した(「音声入力」の節がない)。

### Implementation for User Story 2

- [x] T022 [US2] サーバーの失敗の扱いと回数制限を実装する: `apps/server/src/voice/routes.ts` で `TranscriptionError` を `errors.transcriptionFailed()` に変え、`deps.logger.errorFrom('voice-transcription-failed', error)` だけを記録する。`parseBody` の前に `deps.rateLimiter.consume('voice-transcription-user', userId, 60, 3600)` を呼ぶ(plan.md の T8)。T019 の成功を記録する
  - 記録: `voice-transcription.test.ts` は 16 件すべて成功した。
- [x] T023 [US2] 画面の使えない環境の判定を実装する: `apps/web/src/features/diary/voice/use-voice-input.ts` に `unsupported`・`unavailable` の判定(research.md §6)を加え、`VoiceInputButton.tsx` で押せない状態と理由を示す。T020 の成功を記録する
  - 記録: `use-voice-input.test.tsx`・`diary-editor.test.tsx` は成功した。
- [x] T024 [US2] 説明のページを更新する: `apps/web/src/features/legal/PrivacyPage.tsx` に「音声入力」の節を加える(research.md §13)。T021 の成功を記録する
  - 記録: `privacy.test.tsx` は成功した。

**Checkpoint**: US1 と US2 で、要望の P1 がそろう(MVP)。

---

## Phase 5: User Story 3 - 意図しない聞き取りが起きない (Priority: P2)

**Goal**: ボタンを押したときだけ聞き取り、離れる・背面に回す・タブを切り替える・保存するときは必ず止まる。

**Independent Test**: quickstart.md §4 M1・M2・M5・M6、§2 の US3 のテスト。

### Tests for User Story 3

- [x] T025 [P] [US3] 止める契機のテストを書く: `apps/web/tests/use-voice-input.test.tsx` に、U9 の各契機(部品が外れる、`document.visibilityState` を `hidden` にして `visibilitychange`、`pagehide`)で、同期に偽のトラックの `stop()` が呼ばれ、`onText` が呼ばれないこと、`transcribing` の間の契機では送信の `AbortSignal` が中止されて結果を捨てること、契機の後に自動で `listening` に戻らないこと(US3-5)、U11・FR-015(`NotAllowedError`・`SecurityError` → 始まらず「マイクの利用が許可されていません。ブラウザーの設定で、このサイトのマイクを許可してください」)を加える。`apps/web/tests/diary-editor.test.tsx` に、聞き取り中のスタイルのタブの切り替えと保存操作で `cancel` が呼ばれ、保存はその時点の文章欄で送られること(Edge Cases)を加える。失敗を確かめる
  - 記録: 実装の前に 9 件が失敗した(止める契機・`NotAllowedError`・タブ切り替えと保存)。許可の確認の途中で `cancel()` したときにマイクを解放するテストは、T017 の実装がもともと満たすため成功した。

### Implementation for User Story 3

- [x] T026 [US3] 止める契機を実装する: `apps/web/src/features/diary/voice/use-voice-input.ts` に、部品が外れるとき・`visibilitychange`(hidden)・`pagehide` の `cancel()`、`AbortController` による送信の中止、`getUserMedia` の失敗の `NotAllowedError`・`SecurityError` の文言を加える。`apps/web/src/features/diary/DiaryForm.tsx` の `updateStyle` と `submit` の最初で `cancel()` を呼ぶ。T025 の成功を記録する
  - 記録: `use-voice-input.test.tsx`・`diary-editor.test.tsx` は成功した。

---

## Phase 6: User Story 4 - 上限や失敗があっても書いた内容が失われない (Priority: P2)

**Goal**: 失敗・無音・接続なしのどれでも、文章欄を変えずに理由を示す。

**Independent Test**: quickstart.md §4 M10〜M12、§2 の US4 のテスト。

### Tests for User Story 4

- [x] T027 [P] [US4] 失敗のテストを書く: `apps/web/tests/use-voice-input.test.tsx` に、U12(`navigator.onLine` が false → `getUserMedia` を呼ばず「音声入力にはインターネットへの接続が必要です」)、U13(送信が `network` の `ApiError` → 既存の `NETWORK_ERROR_TITLE`)、U14(応答の `text` が空、`peak` が `VOICE_SILENCE_PEAK` 未満、0.5 秒未満 → 送らない・または入れずに「聞き取れませんでした」)、U15(422・500 → 「文字にできませんでした。もう一度お試しください」)、429 → 既存の文言、`NotFoundError`・`OverconstrainedError` → 「マイクが見つかりません」、`NotReadableError`・`AbortError` → 「マイクを使えません。ほかのアプリがマイクを使っていないか確かめてください」、そのほか → 「音声入力を始められませんでした」を加え、どの場合も `onText` が呼ばれないことを確かめる(SC-006)。US4-6(話している途中で閉じる)は T025 の部品が外れる場合で確かめ済みであることを、このタスクの下に書く。失敗を確かめる
  - 記録: 実装の前に 11 件が失敗した。US4-6(話している途中で閉じる)は、T025 の「部品が外れる」(`U9 ... the component is removed`)で確かめ済み。

### Implementation for User Story 4

- [x] T028 [US4] 失敗の扱いを実装する: `apps/web/src/features/diary/voice/use-voice-input.ts` に research.md §6 の残りの判定と文言、`VOICE_SILENCE_PEAK = 0.01` による無音の判定(`wav.ts` の `peak`)を加える。T027 の成功を記録する
  - 記録: `use-voice-input.test.tsx` は 34 件すべて成功した。

---

## Phase 7: Polish & Cross-Cutting

- [x] T029 [P] E2E を書いて確かめる: `e2e/voice-input.spec.ts` を作る。chromium(`test.use` の `launchOptions.args` に `--use-fake-ui-for-media-stream`・`--use-fake-device-for-media-stream`・`--use-file-for-fake-audio-capture=<T002 の WAV の絶対パス>`)では、可否と文字にする API を `page.route` で応答し、テキスト日記でボタン → 止める → 文字が入る → 保存、すべての要求の URL が配信元(`https://localhost:5173`)だけであること(SC-002)、聞き取り中にスタイルのタブを切り替えると状態の文字が消えること、`mobile-360` で長い結果を入れても横スクロールにならないこと(Edge Cases)、axe の違反がないこと(既存の `@axe-core/playwright`)を確かめる。すべての project で、`page.addInitScript` で `MediaRecorder` を消すとボタンが押せず理由が出ること(US2-4)を確かめる。実装の後に書く受け入れのテストで、成功を記録する(research.md §11)
  - 記録: `e2e/voice-input.spec.ts` は、chromium・firefox・mobile-360 で成功し、webkit では押せない状態の確認(US2-4)だけが成功した。**計画からの変更**: research.md §11 の chromium の `--use-fake-device-for-media-stream` は、この開発の Mac のヘッドレスで `getUserMedia` が戻らなかった(素の `getUserMedia` でも戻らない)ため使わず、`addInitScript` で `getUserMedia` を「440Hz の合成の音を流す `MediaStream`」に差し替えた(録音・変換は本物が動く)。これで firefox でも動く。Playwright の WebKit は合成の音の録音が動かず、その 3 件は skip した。`e2e/fixtures/voice-tone.wav`(T002)は、この方式では使わないが、フラグ方式を使う環境のために残す。
- [x] T030 [P] 配信の設定を加える: `Dockerfile` に whisper.cpp の段階(タグ `v1.9.6`、`git rev-parse HEAD` が `00c1630c14fc8fc187aa4c5ae3975d81ac2e6517` と一致しなければ失敗、CMake の設定は research.md §2、モデルの取得と `sha256sum -c`)を加え、`runtime` に `/opt/whisper/whisper-cli` とモデルを写して `ENV WHISPER_CLI_PATH`・`WHISPER_MODEL_PATH` を設定する。`.env.example` に `WHISPER_*` の例をコメントで加える(quickstart.md §1)。`docker build` が通ることと、`docker run --rm <image> /opt/whisper/whisper-cli --help` が動くことを、このタスクの下に記録する(本番へのデプロイは行わない)
  - 記録: `docker build -t diary-log:voice-051 .` が成功し、`docker run --rm --entrypoint /opt/whisper/whisper-cli diary-log:voice-051 --help` が動いた(`usage: ... supported audio formats: flac, mp3, ogg, wav`)。ビルドで 2 つ分かった: (1) `v1.9.6` は注釈付きタグで、`00c1630…` はタグのオブジェクトの ID、指すコミットは `96ec4d9…`。`Dockerfile` は両方を確かめる。(2) `whisper-cli -f -` だけでは結果が出力されず、`-otxt -of -` が要る(`transcriber.ts` の引数とテストに反映。ADR-0028 の「実装結果」に記録)。実際の日本語の音声で、`-f -` の標準入力から標準出力へ正しい文字が出ることを確かめた。本番へのデプロイは行っていない。
- [x] T031 [P] 運用の文書を更新する: `docs/operations/private-hosting.md` の「6. 更新」に、whisper.cpp の Security Advisories(`https://github.com/ggml-org/whisper.cpp/security/advisories`)と新しいリリースを確かめること、Docker Desktop のメモリーを 4GB 以上にすることを加える(ADR-0028 の影響)。`README.md` に開発の環境での whisper.cpp の入れ方の参照(quickstart.md §1)を加える
  - 記録: `docs/operations/private-hosting.md` の「6. 更新」に、Security Advisories・新しいリリースの確認と、Docker Desktop のメモリー(4GB 以上)を加えた。`README.md` に開発の環境での入れ方(quickstart.md §1)への参照を、`.env.example` に `WHISPER_*` の例をコメントで加えた。
- [x] T032 確かめて記録する: quickstart.md §2 のコマンドと `npm run verify` を実行し、結果をこのタスクの下に記録する。開発の環境で whisper.cpp を入れられる場合は §3・§4 を Chrome・Firefox・Safari で行って記録する(話した文の内容は記録しない)。§5(本番の Mac)は運営者が行う項目として残す。ADR-0028・ADR-0029 の末尾に「実装結果」を追記する(決定は書き換えない)
  - 記録(2026-12-28):
    - **`npm run verify`**(M3): 成功。型検査・lint(警告 1 件は `DiaryForm.tsx` の既存の `useEffect` の依存。この機能の前からある)・`vitest` 165 ファイル 3,012 件すべて成功・`npm audit` 0 件・`secretlint` 成功。
    - **whisper.cpp の Security Advisories**(M3): 0 件(2026-12-28、`gh api repos/ggml-org/whisper.cpp/security-advisories`)。
    - **`npm run test:e2e`**: 1,926 件成功、224 件 skip。全体の実行では、負荷による単発の失敗が 2 回に分けて出た(1 回目: `my-notebook-today.spec.ts`・`notebook-cover-jump.spec.ts`、2 回目: `notebook-look.spec.ts:153` の webkit・`my-notebook.spec.ts:267` の mobile-360「Target page ... closed」)。1 回目の 2 件は、この機能が原因で、直した(今日のページの `[role=status]` の余白の規則が、音声入力の状態の文字の余白を空かどうかで変え、画面が 16px ずれた。`my-notebook-today.spec.ts` は status が 2 つになったため、「保存しました」の status を選ぶ形にした)。2 回目の 2 件は、単独で繰り返すと 12 件すべて成功した(負荷による遅れ)。
    - **M2: CPU だけの Docker で、最長の 60 秒の音声を 1 回測った結果**: イメージ `diary-log:voice-051`、Docker Desktop の 10 CPU・8GB、`-t 8`。60 秒の日本語の音声(合成音声を 60 秒に並べたもの。リポジトリには入れない)が約 **15 秒**(`docker run` の起動とモデルの読み込みを含む)で、正しい文字が返った。約 4 秒の発話は約 7 秒。60 秒の時間切れ(`SIGKILL`)には届かない(必ず失敗する状況ではない)。Metal を使える本番の Mac での測定は §5 のまま運営者が行う。
    - **実機のブラウザーでの §3・§4**: この実行環境にはマイクがなく(Playwright の chromium の偽のマイクも `getUserMedia` が戻らなかった)、行っていない。E2E は、合成の音の `MediaStream` で、録音・変換・API 呼び出し・挿入・止める契機を確かめた。本物の声での確認(Chrome・Firefox・Safari、iPhone)は、運営者が quickstart.md §4・§5 で行う項目として残る。
    - **ADR**: ADR-0028・ADR-0029 の末尾に「実装結果」を追記した(決定は変えていない)。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1**: すぐに始められる。T001 は T006・T012・T013・T015 の前提
- **Phase 2**: T003→T004、T005→T006、T007→T008、T009→T010。4 組は並行できる
- **US1(Phase 3)**: Phase 2 のあと。T011→T015、T012→T016、T013→T017、T014→T018。T017 は T016 のあと、T018 は T017 のあと
- **US2(Phase 4)**: US1 のあと(同じファイルに足すため)。T019・T020・T021 は並行して書ける
- **US3(Phase 5)・US4(Phase 6)**: US2 のあと。どちらも `use-voice-input.ts` を変えるため、US3 → US4 の順に行う
- **Polish**: T029 は US1〜US4 のあと。T030・T031 は Phase 2 のあといつでも

### Parallel Opportunities

```text
Phase 2: T003 / T005 / T007 / T009 を並行して書く → それぞれの実装
US1:     T011(サーバー)/ T012・T013(画面)を並行して書く
US2:     T019(サーバー)/ T020(画面)/ T021(説明)を並行して書く
Polish:  T030(Dockerfile)/ T031(文書)は実装と並行できる
```

## Implementation Strategy

1. Phase 1・2 で土台(設定・WAV・whisper-cli・権限)を作る。
2. US1 で話して入れる最小の流れを作り、whisper.cpp を設定した開発の環境で M1〜M4 を確かめる。
3. US2 で、外へ出さない・残さない・使えない環境の表示・説明のページをそろえる(ここまでで P1 の MVP)。
4. US3・US4 で、止める契機と失敗の扱いを足す。
5. Polish で E2E・Docker・運用の文書・確認の記録。

## 受け入れ条件とタスクの対応

| spec | タスク |
|------|--------|
| US1-1 | T013(U1)、T014、T029 |
| US1-2 | T013(U2・U3)、T029 |
| US1-3・US1-4 | T014(U4・U5) |
| US1-5 | T013(U3)、T014(名前・`aria-pressed`) |
| US1-6・US1-7 | T014(U6・US1-7) |
| US1-8 | T014 |
| US1-9 | T014、T029(axe) |
| US2-1 | T029(SC-002)、T007(`env: {}`)、quickstart M7 |
| US2-2・US2-3 | T019(V2-S1)、T020(FR-009)、T014(U6 の書きかけの項目)、quickstart M8 |
| US2-4・US2-5 | T020(U16・U17・SpeechRecognition を作らない)、T029 |
| US2-6 | T021、T024 |
| US3-1・US3-2 | T013(U1・U2) |
| US3-3 | T025(FR-015) |
| US3-4・US3-5 | T025、T029、quickstart M5 |
| US3-6 | T014 |
| US4-1・US4-2・US4-3 | T014(U7・U8) |
| US4-4 | T027(U14・U15) |
| US4-5 | T027(U12・U13) |
| US4-6 | T025(部品が外れる) |
| Edge Cases | マークアップ: T014(U18)/ 編集画面: T014 / 空白だけ: T007(前後の空白)・T027(空)/ 聞き取り中の保存: T025 / 複数のタブ: T025(`visibilitychange`)/ 長い結果: T029 / マイクがない・使用中: T027 / 使えない環境のほかの操作: T020 |
| FR-014(権限) | T009・T010 |
| FR-008・FR-019 | T007・T019 |
| FR-018 | 変更なし(Path Conventions の「変えない」)。T014(U6) |
| SC-001〜SC-006 | 上のとおり。SC-007 と処理時間は quickstart.md §5(運営者) |
