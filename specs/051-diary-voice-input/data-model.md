# Data Model: 日記の文章の音声入力(051)

**保存形式の変更はない**(FR-018)。DB のスキーマ、マイグレーション、書きかけ(`draft-store.ts` の `Draft`)、エクスポートの形式(`docs/export-format.md`)は変えない。以下は、メモリーの上だけで扱う値と、共有する定数の定義である。

## 共有する定数(`packages/shared/src/voice.ts`。憲章 VII)

| 名前 | 値 | 使う場所 |
|------|----|----------|
| `VOICE_SAMPLE_RATE` | `16000` | 画面の変換(research.md §3)、サーバーの検証(§4) |
| `VOICE_MAX_SECONDS` | `60` | 画面の自動の停止、サーバーの検証(§8) |
| `VOICE_MIN_SECONDS` | `0.5` | サーバーの検証(短すぎる音声は 422)。画面は 0.5 秒未満なら送らずに「聞き取れませんでした」 |
| `voiceTranscriptionSchema` | `z.object({ text: z.string().max(10_000) })` | 応答の型(contracts V2) |
| `voiceAvailabilitySchema` | `z.object({ available: z.boolean() })` | 応答の型(contracts V1) |

## 聞き取り(画面のメモリーだけ。保存しない)

`useVoiceInput` の状態。

| 状態 | 意味 | ボタン | 表示(色に頼らない。FR-003) |
|------|------|--------|-----------------------------|
| `checking` | 可否を確かめている(画面を開いた直後) | 押せない | なし |
| `unsupported` | ブラウザーに必要な API がない | 押せない | 「このブラウザーでは音声入力を使えません」 |
| `unavailable` | サーバーに認識の設定がない | 押せない | 「このサービスでは音声入力を使えません」 |
| `idle` | 待機 | 「音声入力」(`aria-pressed="false"`) | 直前の知らせ(あれば) |
| `listening` | 録音中(マイクを使っている) | 「聞き取りを止める」(`aria-pressed="true"`、アイコンも変わる) | 「聞き取り中です」 |
| `transcribing` | 録音を止め、サーバーで文字にしている(マイクは解放済み) | 押せない | 「文字にしています」 |

### 状態の移り変わり

```text
checking ──(API なし)──────────▶ unsupported
checking ──(available:false)───▶ unavailable
checking ──(available:true / 確認に失敗)──▶ idle
idle ──toggle(接続あり・許可あり)──▶ listening
idle ──toggle(接続なし/許可なし/マイクなし)──▶ idle + notice
listening ──toggle / 60秒──▶ transcribing
listening ──cancel(移動・背面化・タブ・保存・閉じる)──▶ idle(録音を捨てる)
transcribing ──成功(文字あり)──▶ idle + onText(text)
transcribing ──成功(空)/失敗──▶ idle + notice(文章欄は変えない)
transcribing ──503 voice-unavailable──▶ unavailable
transcribing ──cancel──▶ idle(要求を中止し、結果を捨てる)
```

### 持つ値

| 値 | 型 | 寿命 | 端末の保存領域 |
|----|----|------|----------------|
| 録音の断片 | `Blob[]`(`MediaRecorder` の `dataavailable`) | 録音の開始から、変換の終わり・破棄まで | 書かない(FR-009) |
| PCM・WAV | `Float32Array`・`Blob` | 変換から、送信の終わり・破棄まで | 書かない(FR-009) |
| 知らせ(`notice`) | `string \| null` | 次の操作まで | 書かない |
| 確定した結果 | `string` | `onText` で文章欄に入れるまで | 文章欄に入った後は、既存の書きかけ(FR-007) |

暫定の結果はない(サーバーは止めた後に一度だけ結果を返す。spec の Clarifications「暫定の結果は表示してもよい」)。

## 音声(サーバーのメモリーだけ。保存しない)

| 値 | 寿命 | 扱い |
|----|------|------|
| 受け取った WAV(`Buffer`、2.5MiB 以下) | 要求の処理の間 | 検証 → 作り直し → `fill(0)`(research.md §4) |
| 作り直した WAV(`Buffer`) | 子プロセスの標準入力へ書き終えるまで | 書き終えたら `fill(0)` |
| 認識した文字(`string`) | 応答を返すまで | ログ・エラーに含めない(FR-019) |

### WAV の検証の規則(`apps/server/src/voice/wav.ts`)

| 項目 | 条件 | 満たさないとき |
|------|------|----------------|
| 見出し | 先頭が `RIFF`、8 バイト目から `WAVE` | 422 `invalid-audio` |
| `fmt ` | 形式 1(PCM)、1 チャンネル、`VOICE_SAMPLE_RATE` Hz、16 bit、`blockAlign` 2 | 422 `invalid-audio` |
| `data` | 1 つだけ。長さが偶数で、ファイルの残りに収まる | 422 `invalid-audio` |
| 長さ | `VOICE_MIN_SECONDS` 以上 `VOICE_MAX_SECONDS` 以下 | 422 `invalid-audio` |
| ほかの塊 | 長さを確かめて読み飛ばす(奇数の長さは 1 バイトの詰め物) | 長さがファイルを超えれば 422 |

## 日記(既存。変えない)

文字にした結果は文章(`body`)の一部になるだけで、項目は増えない。音声入力で入れたかどうかは記録しない(FR-018)。
