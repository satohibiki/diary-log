# Quickstart: 日記の文章の音声入力(051)の確かめ方

契約は [contracts/voice-transcription.md](./contracts/voice-transcription.md)(API)と [contracts/voice-input-ui.md](./contracts/voice-input-ui.md)(画面)、値の扱いは [data-model.md](./data-model.md) を参照する。

## §1 前提

- 開発の環境(`README.md` のとおり。`npm run dev`、DB・メールは `compose.yaml`)。
- whisper.cpp を使う確認(§4・§5)だけ、開発の Mac に whisper.cpp とモデルを入れる:

```sh
brew install whisper-cpp            # whisper-cli が入る。版は v1.9.6 以降
mkdir -p ~/.cache/diary-log
curl -L -o ~/.cache/diary-log/ggml-large-v3-turbo-q5_0.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
echo "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2  $HOME/.cache/diary-log/ggml-large-v3-turbo-q5_0.bin" | shasum -a 256 -c
```

`.env` に絶対パスで加える(`.env.example` のコメントを参照):

```sh
WHISPER_CLI_PATH=/opt/homebrew/bin/whisper-cli
WHISPER_MODEL_PATH=/Users/<you>/.cache/diary-log/ggml-large-v3-turbo-q5_0.bin
```

## §2 自動のテスト

```sh
npx vitest run --project server-unit apps/server/tests/unit/wav.test.ts apps/server/tests/unit/transcriber.test.ts apps/server/tests/unit/config.test.ts
npx vitest run --project server-integration apps/server/tests/integration/voice-transcription.test.ts apps/server/tests/integration/security-headers.test.ts
npx vitest run --project web apps/web/tests/voice-wav.test.ts apps/web/tests/use-voice-input.test.tsx apps/web/tests/diary-editor.test.tsx apps/web/tests/privacy.test.tsx
npm run test:e2e -- e2e/voice-input.spec.ts
npm run verify
```

期待: すべて成功。`voice-input.spec.ts` の chromium のテストで、配信元以外への要求が 0 件(SC-002)。

## §3 設定の確かめ(whisper.cpp なし)

| # | 操作 | 期待 |
|---|------|------|
| Q1 | `.env` に `WHISPER_*` を書かずに `npm run dev`、記入画面を開く | ボタンは押せない。「このサービスでは音声入力を使えません」。ほかの操作は変わらない(FR-011) |
| Q2 | `WHISPER_CLI_PATH` だけを書いて起動 | `ConfigError` で起動しない |
| Q3 | 存在しないパスを書いて起動 | `ConfigError` で起動しない |
| Q4 | `curl -skI https://localhost:5173/api/v1/me/voice-transcriptions/availability`(401 でもよい)の応答のヘッダー | `Permissions-Policy: camera=(), microphone=(self), geolocation=()`(ADR-0029) |

## §4 手で確かめる(whisper.cpp あり、開発の環境)

Chrome・Firefox・Safari(できれば iPhone の Safari も)で行う。

| # | 操作 | 期待 | spec |
|---|------|------|------|
| M1 | 記入画面を開く | マイクの許可を求められない。聞き取りは始まらない | US1-1、US3-1 |
| M2 | ボタンを押す(初回) | ブラウザーがマイクの許可を求める | US3-2 |
| M3 | 許可して「今日は晴れでした」と話し、もう一度押す | 「文字にしています」の後、カーソルの位置に入る | US1-2、US1-5 |
| M4 | 一部を選んで話す | 選んだ文字が置き換わる | US1-4 |
| M5 | 聞き取り中に別の画面へ移る / タブを背面に回す / スタイルのタブを切り替える / 保存する | ブラウザーのマイクの表示(タブの赤い印、macOS のメニューバーの印)が 1 秒以内に消える。何も入らない。戻っても自動で再開しない | US3-4、US3-5、SC-004 |
| M6 | 許可を拒否してから押す | 始まらない。ブラウザーの設定で許可できることが示される | US3-3 |
| M7 | DevTools の Network を「Preserve log」で開いたまま M3 を行う | 要求は配信元(`https://localhost:5173`)だけ | US2-1、SC-002 |
| M8 | M3 の後、DevTools の Application で IndexedDB・Local Storage・Cache Storage を見る | 書きかけに文章だけがあり、音声(Blob など)はない | US2-2、US2-3、SC-003 |
| M9 | サーバーのログ(`npm run dev` の出力)を見る | 認識した文字が出ていない | FR-019、SC-003 |
| M10 | 1行日記で45文字書いてから10文字話す | 切り詰めずに入り、「5 文字多い」。保存できない | US4-1 |
| M11 | ネットワークを切ってから押す | 始まらない。接続が必要と示す。文章は変わらない | US4-5 |
| M12 | 黙ったまま押して止める | 「聞き取れませんでした」。文章は変わらない | US4-4 |
| M13 | キーボードだけ(Tab・Enter・Space)で操作し、VoiceOver で読み上げる | 名前「音声入力」/「聞き取りを止める」と状態が読み上げられる | US1-9、FR-013 |

## §5 本番の Mac での確認(運営者。デプロイの後)

| # | 確かめること | 期待 |
|---|--------------|------|
| P1 | Docker Desktop の Resources の Memory | 4GB 以上 |
| P2 | `docker run --rm diary-log:prod /opt/whisper/whisper-cli --help` | 使い方が表示される(ビルドの確認) |
| P3 | 静かな場所で、20文字程度の日本語の文を10回話し、手で直した文字数を数える | 直した量が全体の2割以下(SC-007) |
| P4 | P3 の各回で、止めてから文字が入るまでの時間 | 5 秒の発話で 10 秒以内が目安。超えるなら、モデルを `small-q8_0` にする新しい ADR を提案する(research.md §2) |
| P5 | P3 の後、`docker exec` で `app` コンテナの `/tmp`・作業のディレクトリに音声のファイルがない | ない(SC-003) |

結果は `docs/operations/release-checklist.md` に記録する(話した文の内容は記録しない)。
