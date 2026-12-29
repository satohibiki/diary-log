# Contract: 音声を文字にする API(051)

共通: `/api/v1` の下。既存の `apiGuard`(同じ配信元の Origin、受け付ける Content-Type、`Cache-Control: no-store`)と `securityHeaders` の下にある。どちらも `requireAuth('full')`。エラーは既存の problem+json(`errors.ts`)。

## V1. `GET /api/v1/me/voice-transcriptions/availability`

サーバーに認識の設定(`WHISPER_CLI_PATH`・`WHISPER_MODEL_PATH`)があるかを返す。マイク・音声には触れない。

| 状況 | 応答 |
|------|------|
| 設定あり | `200 {"available": true}` |
| 設定なし | `200 {"available": false}` |
| ログインしていない | `401 unauthorized`(既存) |

## V2. `POST /api/v1/me/voice-transcriptions`

要求: `multipart/form-data`、欄 `audio` に WAV(16000Hz・モノラル・16bit PCM、0.5〜60 秒。data-model.md の検証の規則)。

| # | 状況 | 応答 |
|---|------|------|
| V2-1 | 成功 | `200 {"text": "<認識した文字。改行なし・前後の空白なし>"}` |
| V2-2 | 何も聞き取れなかった(結果が空、または `[BLANK_AUDIO]` だけ) | `200 {"text": ""}` |
| V2-3 | `audio` がない・空 | `422 validation`(`errors: [{field: "audio", code: "required"}]`) |
| V2-4 | WAV でない・形式が違う・長さが範囲外 | `422 invalid-audio`「音声として読み込めませんでした」 |
| V2-5 | 要求が 2.5MiB を超える | `413 payload-too-large` |
| V2-6 | 設定なし | `503 voice-unavailable`「このサービスでは音声入力を使えません」 |
| V2-7 | 認識の失敗(終了コードが 0 以外、60 秒の時間切れ、出力が 64KiB を超える) | `500 transcription-failed`「文字にできませんでした」 |
| V2-8 | 1 時間に 60 回を超えた(利用者ごと) | `429 too-many-requests`(既存) |
| V2-9 | ログインしていない | `401 unauthorized` |
| V2-10 | Origin が違う | `403 forbidden`(既存の `apiGuard`) |

### 守ること(テストで確かめる)

- **V2-S1**: 音声・認識した文字を、DB・ディスク・ログに書かない。統合テストで、要求の後のログ(`logs`)に認識した文字が含まれないこと、DB の行数が増えない(回数制限の行を除く)ことを確かめる(FR-008・FR-019)。
- **V2-S2**: 子プロセスは `env: {}`・`shell: false`・固定の引数(`-m <model> -l ja -nt -np -t <n> -f - -otxt -of -`。`-otxt -of -` がないと結果が出力されない。ADR-0028 の「実装結果」)で起動する。標準入力に渡すのは、サーバーが作り直した 44 バイトの見出しの WAV だけ。
- **V2-S3**: 同時に動く子プロセスは 1 つだけ。
- **V2-S4**: 応答の `text` に改行を含めない。
- **V2-S5**: 失敗のログは `errorName`・`errorCode` だけ(既存の `logger.errorFrom`)。

## `Transcriber`(サーバーの中の境界)

`AppDeps` に `transcriber: Transcriber | null` を加える(`null` は設定なし)。テストは偽の `Transcriber` を渡す。

```ts
type Transcriber = { transcribe: (wav: Buffer) => Promise<string> };
```

- `createWhisperTranscriber({ cliPath, modelPath, threads, timeoutMs, maxOutputBytes, spawn })` が実装。`spawn` は差し替えられる(単体テストは偽の実行ファイルで確かめる)。
- 失敗は `TranscriptionError`(`code`: `exit-code` | `timeout` | `output-too-large` | `spawn-failed`)で投げる。ルートが 500 `transcription-failed` に変える。

## 設定(`config.ts`)

| 変数 | 必須 | 規則 |
|------|------|------|
| `WHISPER_CLI_PATH` | 任意 | `WHISPER_MODEL_PATH` と両方あるか、両方ないか。あれば絶対パスで、実行できること |
| `WHISPER_MODEL_PATH` | 任意 | 同上。読めること |

片方だけ・相対パス・ファイルがない → `ConfigError`(起動しない)。

## ヘッダー(`security.ts`)

- `Permissions-Policy: camera=(), microphone=(self), geolocation=()`(ADR-0029)。
- CSP は変えない(`connect-src 'self'` のまま)。
