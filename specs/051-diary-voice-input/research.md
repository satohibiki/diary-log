# Research: 日記の文章の音声入力(051)

**Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

確認した外部の資料(2026-12-28 時点):

- W3C Web Speech API(Draft Community Group Report, 2026-10-27)§4.1(`processLocally`・`available()`・`install()`、start session の手順 4)
- MDN `SpeechRecognition` / `SpeechRecognition.processLocally`
- whisper.cpp(`ggml-org/whisper.cpp`)最新のリリース `v1.9.6`(2026-11-23、タグのコミット `00c1630c14fc8fc187aa4c5ae3975d81ac2e6517`)、`examples/common-whisper.cpp` の `read_audio_data`、`examples/cli/README.md`
- GitHub Security Advisories `repos/ggml-org/whisper.cpp/security-advisories`(公開済みの勧告は 0 件)
- Hugging Face `ggerganov/whisper.cpp` のモデルの一覧(サイズと SHA-256)

---

## §1 音声認識の方式(FR-010・FR-011。ADR-0028)

### Decision

**本サービスのサーバー(運営者の Mac の `app` コンテナ)の中で、whisper.cpp の `whisper-cli` を使って文字にする。**
画面は標準の API(`getUserMedia`・`MediaRecorder`・`AudioContext.decodeAudioData`・`OfflineAudioContext`)で録音し、16kHz・モノラル・16bit PCM の WAV にして、同じ配信元の API(`POST /api/v1/me/voice-transcriptions`)へ送る。サーバーは WAV を検証し、メモリーの上だけで `whisper-cli` の標準入力へ渡し、標準出力の文字を返す。音声はディスク・DB・ログに書かない。

### Rationale

- **FR-010 を設計で保証できる**: 音声の行き先は、CSP `connect-src 'self'` で同じ配信元に限られる。サーバーから外へ送る経路はない(`whisper-cli` は通信しない。子プロセスに環境変数も渡さない。§4)。通信の記録(SC-002)で確かめられる。
- **対象のブラウザー(憲章の Web プラットフォーム要件: Chrome・Edge・Firefox・Safari の最新安定版)のすべてで使える**: 使う API は4つのブラウザーのすべてにある。iPhone の Safari でも使える。
- **憲章 III の「保存先のインフラ」の中で完結する**: ADR-0009 のとおり、サーバーは運営者の Mac で動き、端末とは Tailscale の暗号化された通信でつながる。音声は日記の文章と同じ経路・同じ場所だけを通る。
- **新しい npm の依存は要らない**: 画面は標準の API だけ、サーバーは `node:child_process` だけを使う。

### Alternatives considered

| 案 | 不採用の理由 |
|----|--------------|
| **A. ブラウザー内蔵の Web Speech API(`processLocally` なし)** | 仕様は `processLocally` が false(既定)のとき「音声が遠隔のサーバーへ送られうる」としている(W3C §4.1.1)。MDN も「一部のブラウザーは既定でサーバーの認識エンジンを使い、音声が Web サービスへ送られる」としている。FR-010 に反する |
| **B. Web Speech API の `processLocally = true`(端末の中の認識)** | 仕様は、端末の中で認識できないときに `service-not-allowed` で失敗し、遠隔へ切り替えないと定めており、FR-010・FR-011 には合う。しかし、対応するブラウザーが限られる(MDN は「広く使われているブラウザーの一部で動かない」とする。Firefox には `SpeechRecognition` がない)。本サービスの利用者の端末(iPhone の Safari を含みうる)で使える保証がない。また、言語の追加(`install()`)は、ブラウザーの提供元からの取得になり、その通信は本サービスの通信の記録では確かめられない。A と組み合わせて使える環境を広げる案は、方式が2つになり(憲章 VI)、端末ごとの差を利用者が理解しにくい |
| **C. ブラウザーの中で WebAssembly のモデルを動かす(whisper.cpp の wasm、transformers.js など)** | 日本語で実用になるモデルは数百 MB で、端末ごとに取得・保持が必要(スマートフォンでは重く、端末のキャッシュにモデルを置くことになる)。CSP に `'wasm-unsafe-eval'` の追加が必要。npm の依存(transformers.js など)の追加も要る |
| **D. 外部の音声認識の API(クラウド)** | 憲章 III に反する。スコープ外(spec) |
| **E. サーバーで whisper.cpp を常駐させる(`whisper-server` を別のコンテナで動かす)** | モデルの読み込みが1回で済むが、コンテナ・内部のネットワーク・HTTP の口が1つ増える。利用者は2人で、同時の利用は少ない。要求ごとに `whisper-cli` を起動する方が単純(憲章 VI)。待ち時間が問題になれば、新しい ADR で見直す |

### 使える環境(ADR-0028 に記録)

| 環境 | 使えるか | 根拠 |
|------|----------|------|
| Chrome・Edge・Firefox・Safari の最新安定版(デスクトップ・スマートフォン) | 使える | §3 の API がすべてある。安全な配信元(HTTPS。本番は Tailscale Serve、開発は mkcert)で動く |
| 上の API のどれかがないブラウザー、安全でない配信元 | 使えない(FR-011 の表示) | §6 の判定で、ボタンを押せない状態にする |
| サーバーに `whisper-cli` とモデルを設定していない環境(CI・設定していない開発の環境) | 使えない(FR-011 の表示) | 可否の API が `available: false` を返す(contracts/voice-transcription.md V1) |
| 接続がない状態 | 押したときに、接続が必要であることを示す(FR-017) | §6 |

---

## §2 認識のエンジンとモデル(憲章 VI・ADR-0028)

### Decision

- **エンジン**: whisper.cpp `v1.9.6`(MIT)の `whisper-cli`。`Dockerfile` の新しいビルドの段階で、タグ `v1.9.6` を取得し、コミット `00c1630c14fc8fc187aa4c5ae3975d81ac2e6517` と一致することを確かめてからビルドする。CMake の設定は `-DBUILD_SHARED_LIBS=OFF -DGGML_OPENMP=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_SDL2=OFF`、`-DGGML_NATIVE=ON`(イメージは本番の Mac の上でビルドし、同じ Mac で動かすため。ADR-0012)。実行の段階には `whisper-cli` の1ファイルだけを写す(OpenMP を使わないため `libgomp` は要らない)。
- **モデル**: `ggml-large-v3-turbo-q5_0.bin`(574,041,195 バイト、SHA-256 `394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2`、Hugging Face `ggerganov/whisper.cpp`、MIT)。ビルドの段階で取得し、SHA-256 が一致しなければビルドを止める。
- **起動の引数**: `-m <モデル> -l ja -nt -np -t <スレッド数> -f -`。スレッド数は `min(os.availableParallelism(), 8)`。

### Rationale

- whisper.cpp は依存のない C/C++ の実装で、CPU だけで動く。`read_audio_data` はファイル名が `-` のとき標準入力から読み、メモリーの上で解読する(`ma_decoder_init_memory`)。音声を一時ファイルに書かずに渡せる(FR-008)。
- `-nt`(時刻を出さない)・`-np`(結果以外を出さない)・`-l ja`(日本語に固定。spec「日本語だけ」)が CLI にある。
- large-v3-turbo は、small より日本語の精度が高い(SC-007: 手で直す量 2 割以下)。q5_0 の量子化で 574MB に抑える。
- 公開済みのセキュリティ勧告は 0 件(2026-12-28)。

### Alternatives considered

- `ggml-small-q8_0.bin`(264MB): 速いが、日本語の誤りが多く、SC-007 を満たしにくい。quickstart.md §5 の測定で large-v3-turbo の待ち時間が目安(§2 Performance)を超える場合の代わりとし、そのときは新しい ADR で置き換える。
- `ggml-medium-q5_0.bin`(539MB): large-v3-turbo とほぼ同じ大きさで、精度が劣る。
- npm の whisper のバインディング(`smart-whisper` など): ネイティブモジュールの依存が増え、`npm ci --ignore-scripts` の方針(Dockerfile)と合わない。

### 脆弱性と更新(constitution 品質ゲート)

- whisper.cpp とモデルは npm の依存ではないため、`npm audit` では検査されない。更新の手順(`docs/operations/private-hosting.md`)に、`ggml-org/whisper.cpp` の Security Advisories と新しいリリースを確かめる項目を加える(tasks.md の Polish)。
- 外から来る音声を C/C++ のコードが解読するため、サーバーは WAV を自分で検証し、検証した標本から作り直した WAV だけを渡す(§4)。解読の対象を「サーバーが作った単純な WAV」に限り、細工したファイルが解読器に届かないようにする。

---

## §3 画面での録音と WAV への変換

### Decision

1. ボタンを押したときに `navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })` を呼ぶ(初めて押したときにだけ許可が求められる。FR-014)。
2. `MediaRecorder` でメモリーの上の `Blob` の断片に録音する(`timeslice` なし。保存領域に書かない)。
3. 止めたら、すべてのトラックを `stop()` してマイクを解放してから(FR-012)、断片を1つの `Blob` にし、`AudioContext.decodeAudioData` で PCM にする。
4. `OfflineAudioContext(1, ceil(duration × 16000), 16000)` で 16kHz・モノラルに変換し、16bit PCM の WAV(44 バイトの見出し + 標本)にする。
5. 最大の振幅が無音のしきい値(`VOICE_SILENCE_PEAK = 0.01`)より小さければ、送らずに「聞き取れませんでした」とする(FR-016)。
6. 録音は最長 60 秒(`VOICE_MAX_SECONDS`)。超えたら自動で止め、そこまでを文字にする(§8)。

### Rationale

- `MediaRecorder` の形式はブラウザーごとに違う(webm/opus、mp4/aac など)が、`decodeAudioData` で同じ PCM にできる。サーバーに形式ごとの解読器(ffmpeg など)を置かずに済む。
- `AudioContext({ sampleRate: 16000 })` で直接録音する方法は、Firefox がマイクの入力と異なる標本化周波数の接続を拒むため使わない。`OfflineAudioContext` による変換は4つのブラウザーで使える。
- AudioWorklet で生の標本を集める方法は、ワークレットのファイルの配信とビルドの設定が増えるため使わない(憲章 VI)。

---

## §4 サーバーでの処理(FR-008・FR-019・憲章 I)

### Decision

- **受け取り**: `multipart/form-data` の `audio` 欄(既存の `apiGuard` が受け付ける形式)。`bodyLimit` は 2.5MiB。Hono の `parseBody` は要求をメモリーの上で読む(ディスクに書かない)。
- **検証**(`apps/server/src/voice/wav.ts`): RIFF/WAVE、`fmt ` の PCM(形式 1)・1 チャンネル・16000Hz・16bit、`data` の長さが偶数で、0.5 秒以上 60 秒以下。ほかの塊(`LIST` など)は読み飛ばす。満たさなければ 422 `invalid-audio`。
- **作り直し**: 検証した標本だけから、44 バイトの見出しの WAV を作り直して渡す(画像を sharp で再エンコードするのと同じ考え。ADR-0004)。
- **実行**(`apps/server/src/voice/transcriber.ts`): `spawn(cliPath, args, { env: {}, stdio: ['pipe', 'pipe', 'ignore'], shell: false })`。
  - `env: {}`: 暗号鍵などの環境変数を子プロセスに渡さない。
  - 標準エラーは捨てる(読まない・ログに出さない)。
  - 標準出力は 64KiB まで集め、超えたら止めて失敗とする。
  - 60 秒で終わらなければ `SIGKILL` で止めて失敗とする。
  - 同時に動かすのは1つだけ(Promise の鎖で順番に実行する)。CPU を使い切らないため。
- **結果の整え**: 改行を除き(spec「改行は入れない」)、前後の空白を除く。whisper.cpp が無音に出す `[BLANK_AUDIO]` だけの結果は空にする。それ以外の書き換えはしない(spec「そのまま入れる」)。
- **後始末**: 受け取った `Buffer` と作り直した `Buffer` は、処理の後に `fill(0)` で消してから手放す(ベストエフォート。GC までメモリーに残る時間を短くする)。
- **ログ**: 既存の許可リスト方式のロガー(`logger.ts`)のまま。失敗は `errorName`・`errorCode`(`exit-code`・`timeout`・`output-too-large`)だけを記録する。認識した文字・音声の長さ以外の内容はログに出さない。要求のログ(`app.ts`)はパスと状態だけ。
- **回数制限**: 利用者ごとに 1 時間 60 回(`voice-transcription-user`)。既存の `RateLimiter`。

### Rationale

- 子プロセスに渡すのは作り直した WAV だけで、引数はすべて固定の値(利用者の値を引数・シェルに入れない)。
- 一時ファイルを使わないので、ディスク・バックアップ(`pg_dump` は DB だけ)に音声が残る経路がない(SC-003)。

### Alternatives considered

- `tmpfs` の一時ファイル: メモリーの上だが、後始末の失敗で残りうる。標準入力で足りる。
- 圧縮した音声(webm など)をそのまま送る: サーバーに解読器が要り、解読器に外の値がそのまま届く。

---

## §5 設定(憲章 VIII)

### Decision

- 環境変数 `WHISPER_CLI_PATH` と `WHISPER_MODEL_PATH`。**両方あるか、両方ないか**のどちらか。片方だけなら `ConfigError` で起動しない。
- 両方あるとき、起動時に `fs.accessSync`(実行できる・読める)で確かめ、だめなら起動しない。
- 両方ないときは、音声入力を「このサービスでは使えない」として扱う(可否の API が `available: false`、文字にする API は 503 `voice-unavailable`)。画面はボタンを押せない状態にして理由を示す(FR-011 の表示)。
- 本番のイメージは `Dockerfile` の `ENV` で両方を設定する(production.env には書かない)。

### Rationale

- CI と、whisper.cpp を入れていない開発の環境でも、ほかの機能のテストを今のまま動かせる。
- 使えないことを画面に明示するので、代替値でエラーを隠すことにはならない(憲章 VIII。FR-011 が利用者への通知を定めている)。設定の誤り(片方だけ・ファイルがない)は起動を止めて表面化させる。

---

## §6 使えるかどうかの判定と、押したときの確認(FR-011・FR-015・FR-016・FR-017)

### Decision

**画面を開いたとき**(マイクには触れない。許可も求めない。FR-014):

1. `window.isSecureContext`、`navigator.mediaDevices?.getUserMedia`、`window.MediaRecorder`、`window.AudioContext`、`window.OfflineAudioContext` がすべてあるか → なければ `unsupported`(「このブラウザーでは音声入力を使えません」)。
2. `GET /api/v1/me/voice-transcriptions/availability` → `available: false` なら `unavailable`(「このサービスでは音声入力を使えません」)。取得に失敗したら `unavailable` にせず、押したときに改めて確かめる(エラーを隠さず、押したときに失敗を示す)。

**押したとき**:

1. `navigator.onLine === false` → 始めずに「音声入力にはインターネットへの接続が必要です」(FR-017)。
2. `getUserMedia` の失敗:
   - `NotAllowedError` / `SecurityError` → 「マイクの利用が許可されていません。ブラウザーの設定で、このサイトのマイクを許可してください」(FR-015)
   - `NotFoundError` / `OverconstrainedError` → 「マイクが見つかりません」(FR-016)
   - `NotReadableError` / `AbortError` → 「マイクを使えません。ほかのアプリがマイクを使っていないか確かめてください」(FR-016)
   - そのほか → 「音声入力を始められませんでした」(FR-016、憲章 VIII)

**送ったあと**:

- `ApiError` の `network` → 「インターネットに接続できません…」(既存の `NETWORK_ERROR_TITLE`。FR-017)
- 503 `voice-unavailable` → `unavailable` に変える
- 429 → 既存の文言
- 422 `invalid-audio`・500 `transcription-failed` → 「文字にできませんでした。もう一度お試しください」(FR-016)
- 文字が空 → 「聞き取れませんでした」(FR-016)

どの失敗でも文章欄は変えない(SC-006)。

---

## §7 聞き取りを止める契機(FR-012・SC-004)

| 契機 | 処理 | 結果 |
|------|------|------|
| ボタンをもう一度押す | 録音を止める → 文字にする | 結果を挿入 |
| 60 秒に達した | 録音を止める → 文字にする(§8) | 結果を挿入し、「60秒で聞き取りを止めました」と知らせる |
| 画面の移動・記入画面を閉じる(部品が外れる) | 破棄(`cancel`) | 何も入れない |
| `visibilitychange` で `hidden`、`pagehide` | 破棄 | 何も入れない |
| スタイルのタブの切り替え | 破棄 | 何も入れない |
| 保存操作(`submit` の最初) | 破棄 | その時点の文章欄で保存(spec Edge Cases) |

- **破棄**: トラックを `stop()`、`MediaRecorder` を止め、断片を捨てる。文字にする要求の途中なら `AbortController` で中止し、結果を捨てる。いずれも同期で行うので、マイクは 1 秒以内に解放される(SC-004)。
- 自動で再開しない(FR-012)。破棄の後の状態は `idle`。

**理由**: 利用者が「止めて文字にする」と明示したときだけ文字にする。画面を離れる・保存するときに文字にすると、利用者が確認しないまま書きかけに入る(FR-006 の趣旨)ため、破棄にする。

---

## §8 録音の長さの上限(60 秒)

### Decision

`VOICE_MAX_SECONDS = 60`(`packages/shared` で定義し、画面とサーバーで共有する。憲章 VII)。画面は 60 秒で自動で止めて文字にし、サーバーは 60 秒を超える WAV を 422 で拒む。

### Rationale

- 要求の大きさ(16kHz × 2 バイト × 60 秒 ≒ 1.9MB)と、サーバーの処理時間・メモリーを抑える。
- spec の FR-002 の「もう一度押したときに終える」に加わる終わり方だが、利用者が話した分は文字にして入れ、止めたことを知らせるので、入力は失われない(憲章 IV)。続けて話すときは、もう一度押す。

---

## §9 結果の挿入(FR-004・FR-005)

### Decision

- 文字にした結果は、`DiaryForm` の既存の `insertText(el, text)`(選択範囲を置き換え、カーソルを後ろへ動かす)で文章欄に入れる。文章欄が画面の外でも `selectionStart`・`selectionEnd` は残っているので、その位置に入る。
- 入れる前に既存の `stripLineBreaks` を通す(すべてのスタイル。サーバーでも除くが、二重に守る。§4)。
- 文字数の上限は確かめない(切り詰めない)。入れた後の既存の「残り/多い」の表示と保存時の判定がそのまま働く(FR-005。001 FR-014、008 FR-008)。
- `updateBody` を通すので、書きかけ(FR-007)・入力の記録(`touched`)は既存のとおり。

### Rationale

キーボードの貼り付け(1行日記の `onBodyPaste`)と同じ処理を使う(憲章 VII)。

---

## §10 画面の部品の構成

### Decision

- `apps/web/src/features/diary/voice/use-voice-input.ts`: 状態(`checking`・`unsupported`・`unavailable`・`idle`・`listening`・`transcribing`。data-model.md)と、`toggle()`・`cancel()`・最後の知らせ(`notice`)を持つフック。`onText(text)` を受け取る。
- `apps/web/src/features/diary/voice/recorder.ts`: `getUserMedia`・`MediaRecorder` をまとめ、`start()`・`stop(): Promise<Blob>`・`cancel()` を持つ。
- `apps/web/src/features/diary/voice/wav.ts`: `encodeWav(samples: Float32Array): Blob`(16kHz・16bit)・`peak(samples)`・`toMono16k(blob): Promise<Float32Array>`。
- `apps/web/src/features/diary/voice/VoiceInputButton.tsx`: ボタンと状態の表示。
- `DiaryForm.tsx`: フックを使い、文章欄の下(「残り n 文字」の前)にボタンを置く。`updateStyle`・`submit` で `cancel()` を呼ぶ。

### Rationale

録音・変換・状態・表示を分け、それぞれを jsdom で試せるようにする(`MediaRecorder` などは jsdom にないため、`recorder.ts` と `wav.ts` の境界で差し替える)。

---

## §11 E2E での確かめ方

### Decision

- `e2e/voice-input.spec.ts` は **chromium** の project だけで実行する。`launchOptions.args` に `--use-fake-ui-for-media-stream`・`--use-fake-device-for-media-stream`・`--use-file-for-fake-audio-capture=e2e/fixtures/voice-tone.wav` を付ける(Playwright の `test.use`)。
- CI と開発のサーバーは whisper.cpp を設定しないため、可否と文字にする API は `page.route` で応答する(サーバーの処理はサーバーの統合テストで確かめる)。
- すべての要求の URL を記録し、配信元(`https://localhost:5173`)以外への要求が 0 件であることを確かめる(SC-002 の自動の確認)。
- 使えない環境は、`page.addInitScript` で `MediaRecorder` を消して確かめる。
- 実際の whisper.cpp での精度(SC-007)と処理時間は、quickstart.md §5 で手で測る。

### Rationale

firefox・webkit の Playwright には、ファイルの音声を偽のマイクにする設定がない。画面の処理は標準の API だけで、ブラウザーごとの差は §6 の判定にとどまるため、firefox・webkit では「ボタンの表示と状態の判定」のテスト(押す前まで)を行う。

---

## §12 Permissions-Policy(FR-014。ADR-0029)

### Decision

`apps/server/src/platform/security.ts` の `Permissions-Policy` を `camera=(), microphone=(self), geolocation=()` にする。`camera`・`geolocation` は変えない。

### Rationale

- `microphone=()` のままでは、本サービス自身の画面でも `getUserMedia` が `NotAllowedError` で失敗する。
- `(self)` は、本サービスの配信元の文書だけに許し、ほかの配信元の埋め込み(iframe)には許さない(FR-014)。そもそも `frame-ancestors 'none'`・`X-Frame-Options: DENY` で埋め込まれず、本サービスも iframe を使わない。
- 開発のサーバー(Vite)はこのヘッダーを付けないが、ブラウザーの既定は `self` で、本番と同じ範囲になる。

### Alternatives considered

- `microphone=*`: ほかの配信元の埋め込みにも許すことになり、FR-014 に反する。
- 記入画面の URL だけで許す: Permissions-Policy は文書ごとのヘッダーで、SPA の画面の移動では文書が変わらないため、意味がない。

---

## §13 プライバシーの説明(FR-020)

### Decision

`PrivacyPage.tsx` に「音声入力」の節を加える。書く内容: 声を保存しないこと(サーバーでも端末でも。文字にした後は直ちに破棄)、本サービスの外へ送らないこと(ブラウザーや OS の提供元の音声認識サービスも使わない。運営者のマシンの中で文字にする)、文字にした文章は他の日記の文章と同じ扱い(保存するまでは書きかけとして端末に一時的に残り、保存すると暗号化して保存)、OS やキーボードアプリの音声入力は本サービスの外の機能で、その扱いは各提供元による、マイクはボタンを押したときだけ使うこと。「計測と広告」の節の「外部のサーバーから読み込まない」の記載はそのまま。
