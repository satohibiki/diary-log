# Implementation Plan: 日記の文章の音声入力

**Branch**: `051-diary-voice-input` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/051-diary-voice-input/spec.md`

## Summary

記入画面の文章欄に「音声入力」のボタンを置き、話した日本語を文字にしてカーソルの位置に入れる(FR-001〜FR-006)。

- **方式(ADR-0028)**: 音声を**本サービスのサーバーの中で**文字にする。画面は標準の API(`getUserMedia`・`MediaRecorder`・`decodeAudioData`・`OfflineAudioContext`)で録音し、16kHz・モノラル・16bit の WAV にして、同じ配信元の `POST /api/v1/me/voice-transcriptions` へ送る。サーバーは WAV を検証して作り直し、whisper.cpp `v1.9.6` の `whisper-cli`(モデル `ggml-large-v3-turbo-q5_0`)の**標準入力へメモリーの上だけで渡し**、結果の文字を返す。音声はディスク・DB・ログ・端末の保存領域に書かない(FR-008・FR-009)。
- ブラウザー内蔵の Web Speech API は使わない。既定の動作では音声が提供元のサーバーへ送られることがあり(FR-010 に反する)、端末の中で処理させる `processLocally` には、Firefox・Safari で使える保証がないため(research.md §1)。
- **権限(ADR-0029)**: `Permissions-Policy` を `microphone=(self)` に変える(FR-014)。CSP は変えない(`connect-src 'self'`)。
- **止める契機**: もう一度押す、または 60 秒で、止めて文字にする。画面の移動・背面化・タブの切り替え・保存・閉じるときは、**音声を捨てて**直ちにマイクを解放する(FR-012。research.md §7)。
- **使えない環境**: 必要な API がないブラウザー、サーバーに whisper.cpp を設定していない環境では、ボタンを押せない状態にして理由を示す(FR-011)。外部へ送る方式に切り替えない。
- **プライバシーの説明**: `PrivacyPage.tsx` に「音声入力」の節を加える(FR-020)。
- 保存形式・エクスポート形式・書きかけの形式は変えない(FR-018)。新しい npm の依存は加えない。新しい実行時依存は whisper.cpp とモデル(ADR-0028)。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js 26(`.nvmrc`)。whisper.cpp v1.9.6(C/C++、Docker のビルドの段階で CMake でビルド)

**Primary Dependencies**: 既存(React 19、react-router、Hono、zod)。新しい実行時依存: whisper.cpp の `whisper-cli` とモデル `ggml-large-v3-turbo-q5_0.bin`(npm ではない。ADR-0028)。npm の依存の追加はない

**Storage**: 変更なし。音声はメモリーの上だけ。DB・マイグレーション・書きかけ(IndexedDB)の形式は変えない

**Testing**: Vitest(server-unit・server-integration・web)、Playwright(`e2e/voice-input.spec.ts`。chromium は偽のマイクで音声のファイルを入れる、firefox・webkit は表示と判定)。whisper.cpp の実物での精度と時間は quickstart.md §5 で手で測る

**Target Platform**: Chrome・Edge・Firefox・Safari の最新安定版(デスクトップ・スマートフォン)。サーバーは運営者の Mac の Docker Desktop(linux/arm64。ADR-0009)

**Project Type**: Web アプリ(`apps/web`・`apps/server`・`packages/shared` のモノレポ)

**Performance Goals**: マイクの解放は止める契機から 1 秒以内(SC-004。同期の `track.stop()`)。文字にする時間の目安は、5 秒の発話で 10 秒以内(本番の Mac で quickstart.md §5 で測る。超える場合は ADR を改めてモデルを `small-q8_0` に変える。research.md §2)

**Constraints**: CSP を変えない。音声を保存しない(サーバー・端末)。外部へ送らない。子プロセスに環境変数を渡さない。録音は最長 60 秒。同時に文字にするのは 1 つ。回数は利用者ごとに 1 時間 60 回

**Scale/Scope**: 利用者 2 人。画面 5 ファイル(新規 4・変更 `DiaryForm.tsx`)、`PrivacyPage.tsx`。サーバー新規 3 ファイル(`voice/wav.ts`・`voice/transcriber.ts`・`voice/routes.ts`)、変更 `config.ts`・`app.ts`・`server.ts`・`errors.ts`・`security.ts`。`packages/shared/src/voice.ts`。`Dockerfile`。ADR 2 件

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 場所 | 寿命 | 対策 |
|--------|------|------|------|
| 録音した音声(断片・PCM・WAV) | 端末のメモリー(`Blob`・`Float32Array`) | 録音から送信の終わり・破棄まで | IndexedDB などに書かない(FR-009)。破棄の契機で捨てる |
| 送る WAV | 端末 → Tailscale の暗号化された通信 → サーバー | 要求の間 | 同じ配信元だけ(CSP)。2.5MiB の上限 |
| サーバーの音声(`Buffer`) | `app` コンテナのメモリー | 要求の処理の間 | ディスク・DB・ログに書かない。処理の後に `fill(0)`(FR-008) |
| 認識した文字 | サーバーのメモリー → 応答 → 文章欄 | 文章欄に入った後は既存の日記の文章と同じ | ログ・エラーに含めない(FR-019)。文章欄に入った後は書きかけ → 保存で暗号化(FR-007) |
| マイクの許可 | ブラウザー | ブラウザーの設定 | 本サービスは保存しない。ボタンを押したときにだけ求める |
| whisper.cpp とモデル | Docker のイメージ | イメージの更新まで | タグのコミットとモデルの SHA-256 を固定して確かめる |

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|------|------|
| T1 | 音声・結果がブラウザーの音声認識を通じて提供元のサーバーへ送られる(FR-010) | Web Speech API を使わない。音声の送り先は `connect-src 'self'` で同じ配信元だけ。E2E で配信元以外への要求が 0 件であることを確かめる(SC-002) |
| T2 | サーバーから外へ送られる | `whisper-cli` は通信しない(ネットワークの機能を使わない)。`env: {}` で起動する。サーバーのコードに外への接続を加えない |
| T3 | 意図しないときにマイクが使われ続ける(FR-002・FR-012) | `getUserMedia` はボタンの操作の中だけで呼ぶ。部品が外れる・`visibilitychange`(hidden)・`pagehide`・タブの切り替え・保存で、同期にトラックを止める。自動で再開しない。テストで契機ごとに `track.stop()` を確かめる(SC-004) |
| T4 | ほかの配信元の埋め込みがマイクを使う(FR-014) | `Permissions-Policy: microphone=(self)`。既存の `frame-ancestors 'none'`・`X-Frame-Options: DENY` |
| T5 | 音声・結果がログ・エラー・バックアップに残る(FR-008・FR-019) | 一時ファイルを使わない(標準入力)。標準エラーを捨てる。許可リスト方式のロガーのまま。バックアップは DB だけで、音声は DB に入らない。統合テストでログに結果が含まれないことを確かめる |
| T6 | 結果の文字によるスクリプトの実行(Edge Cases) | React の textarea の `value` として入れるだけ(既存。001 FR-038)。HTML として解釈する経路を作らない |
| T7 | 細工した音声で whisper.cpp の解読器の不具合を突く(憲章 I「外から入る値を検証」) | サーバーが WAV を検証し、検証した標本から作り直した単純な WAV だけを渡す。子プロセスは `node` の利用者で、環境変数なし・固定の引数・`shell: false` |
| T8 | 文字にする要求の繰り返しで、ホストの CPU を使い切る | 利用者ごとに 1 時間 60 回。同時に 1 つ。60 秒で `SIGKILL`。60 秒・2.5MiB の上限。要求は `requireAuth('full')` |
| T9 | 暫定・誤った結果が確認なしに保存される | 暫定の結果はない。自動で保存しない(FR-006)。保存・離脱の契機の音声は捨てる(research.md §7) |
| T10 | 同じ画面の別のタブが聞き取る | 押したタブだけが `getUserMedia` を呼ぶ。背面のタブは `visibilitychange` で止まる |
| T11 | whisper.cpp・モデルの供給元の改ざん | タグのコミット SHA とモデルの SHA-256 をビルドで確かめ、一致しなければ止める(research.md §2)。リリースの手順で勧告を確かめる |

## Constitution Check

*GATE: Phase 0 の前に確認し、Phase 1 の後に再確認した。*

| 原則 | 判定 | 根拠 |
|------|------|------|
| I. セキュリティ最優先 | ✅ | 上の脅威と対策。CSP は変えない。外から来る音声を検証して作り直す。権限は `self` だけに広げ、ADR-0029 に記録 |
| II. サーバー保存とデータの最小化 | ✅ | 音声を保存しない(サーバー・端末)。新しい個人情報を保持しない。保存形式を変えない。文章は既存の「保存前の入力内容の一時保持」の範囲 |
| III. プライバシー保護 | ✅ | 処理は保存先のインフラ(運営者の Mac)の中だけ。外部サービスへ送らない。ログに出さない。スクリプト・モデルは同じ配信元(モデルはサーバーの中で、画面には配信しない) |
| IV. データの保全と可搬性 | ✅ | どの失敗でも文章欄を変えない。結果は書きかけに入る。エクスポートの形式は変えない |
| V. テスト駆動開発 | ✅ | tasks.md でテストのタスクを実装の前に置く |
| VI. シンプルさ | ✅ | npm の依存を加えない。方式は 1 つ(Web Speech との併用をしない)。常駐のサーバーを置かない。新しい実行時依存(whisper.cpp・モデル)の理由を ADR-0028 に記録 |
| VII. DRY | ✅ | 標本化周波数・長さの上限は `packages/shared` の一箇所。挿入は既存の `insertText`・`stripLineBreaks` を使う |
| VIII. 明示的なエラー処理 | ✅ | 失敗ごとに文言を示す(research.md §6)。設定の誤りは起動を止める。使えない環境への代替処理は spec の FR-011 の表示だけ |
| Web プラットフォーム要件 | ✅ | 4 つのブラウザーで使える。キーボードで操作でき、状態を読み上げる。接続がないときに示す |

違反はない(Complexity Tracking は空)。

## Project Structure

### Documentation (this feature)

```text
specs/051-diary-voice-input/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── voice-transcription.md
│   └── voice-input-ui.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
packages/shared/src/
├── voice.ts                      # 新規: 定数と応答のスキーマ
└── index.ts                      # 変更: voice.ts を公開

apps/server/src/
├── voice/
│   ├── wav.ts                    # 新規: WAV の検証と作り直し
│   ├── transcriber.ts            # 新規: whisper-cli の実行(Transcriber)
│   └── routes.ts                 # 新規: V1・V2
├── platform/config.ts            # 変更: WHISPER_CLI_PATH・WHISPER_MODEL_PATH
├── platform/errors.ts            # 変更: invalidAudio・voiceUnavailable・transcriptionFailed
├── platform/security.ts          # 変更: microphone=(self)
├── app.ts                        # 変更: AppDeps.transcriber、voiceRoutes
└── server.ts                     # 変更: 設定から Transcriber を作る

apps/server/tests/
├── unit/wav.test.ts              # 新規
├── unit/transcriber.test.ts      # 新規(偽の実行ファイル tests/helpers/fake-whisper.ts)
├── unit/config.test.ts           # 追加
├── integration/voice-transcription.test.ts  # 新規
├── integration/security-headers.test.ts     # 追加
└── helpers/app.ts                # 変更: transcriber を差し替えられるように

apps/web/src/features/diary/
├── voice/
│   ├── wav.ts                    # 新規: 16kHz への変換・WAV・最大の振幅
│   ├── recorder.ts               # 新規: getUserMedia・MediaRecorder
│   ├── use-voice-input.ts        # 新規: 状態と止める契機
│   └── VoiceInputButton.tsx      # 新規: ボタンと状態の表示
├── DiaryForm.tsx                 # 変更: ボタンを置き、タブ・保存で cancel
apps/web/src/features/legal/PrivacyPage.tsx  # 変更: 音声入力の節
apps/web/src/styles.css           # 変更: ボタンの見た目

apps/web/tests/
├── voice-wav.test.ts             # 新規
├── use-voice-input.test.tsx      # 新規
├── diary-editor.test.tsx         # 追加(挿入・上限・タブ・保存)
└── privacy.test.tsx              # 追加

e2e/
├── voice-input.spec.ts           # 新規
└── fixtures/voice-tone.wav       # 新規(偽のマイクに入れる短い音。声を含まない。文字にする API は page.route で応答する)

Dockerfile                        # 変更: whisper.cpp のビルドの段階、モデルの取得と確認、ENV
.env.example                      # 変更: WHISPER_* の例(コメント)
docs/adr/0028-voice-input-server-transcription.md  # 新規
docs/adr/0029-microphone-permissions-policy.md     # 新規
docs/operations/private-hosting.md                 # 変更: whisper.cpp の勧告の確認、Docker Desktop のメモリー
```

**Structure Decision**: 既存のモノレポの構成に合わせる。サーバーは機能ごとのディレクトリ(`diaries/`・`cover/` と同じ)に `voice/` を足し、画面は `features/diary/voice/` に置く(記入画面だけが使うため)。

## 設計の要点

### サーバー

- `createApp` の `AppDeps` に `transcriber: Transcriber | null` を加える。`server.ts` は、設定があれば `createWhisperTranscriber` を、なければ `null` を渡す。テストの `buildTestContext` は偽の `Transcriber` を渡せるようにする(既定は `null`)。
- ルートは `requireAuth('full')`、`bodyLimit(2.5MiB)`、回数制限 → `parseBody` → `audio` の確認 → `parseWav`(検証)→ `buildWav`(作り直し)→ `transcriber.transcribe` → 整え(改行・前後の空白・`[BLANK_AUDIO]`)→ `{ text }`。`finally` で `Buffer` を `fill(0)`。
- 子プロセスの実行は順番に 1 つずつ(モジュールの中の Promise の鎖)。

### 画面

- `useVoiceInput({ onText })` が `{ state, notice, toggle, cancel }` を返す。部品が外れるとき、`visibilitychange`(hidden)・`pagehide` で `cancel()`。
- `DiaryForm` は `onText` で `insertText(bodyRef.current, stripLineBreaks(text))` を呼ぶ。`updateStyle` と `submit` の最初で `cancel()`。
- 可否の確認(`GET …/availability`)は、部品ごとに 1 回。

### 配信(Dockerfile)

- 新しい段階 `whisper`(`node:26-slim` に `build-essential`・`cmake`・`git`・`ca-certificates`・`curl`): タグ `v1.9.6` を浅く取得し、`git rev-parse HEAD` がコミット `00c1630c…` と一致することを確かめ、`whisper-cli` をビルドする。モデルを取得し、`sha256sum -c` で確かめる。
- `runtime` に `/opt/whisper/whisper-cli` とモデルを写し、`ENV WHISPER_CLI_PATH=/opt/whisper/whisper-cli WHISPER_MODEL_PATH=/opt/whisper/ggml-large-v3-turbo-q5_0.bin`。
- イメージは約 600MB 大きくなる(ADR-0028 の影響)。

## Complexity Tracking

なし。
