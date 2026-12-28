# ADR-0028: 音声入力は本サービスのサーバーの中の whisper.cpp で文字にする

- **Status**: 承認(2026-12-29、人間による承認)
- **Date**: 2026-12-28

## 背景

051-diary-voice-input で、日記の文章を音声で入力できるようにする。話した声は日記の内容そのものであり、spec は次を求める。

- 音声を保存しない(FR-008・FR-009。憲章 II)。
- 音声と認識の結果を、本サービスの配信元以外へ送らない。ブラウザーや OS の提供元が運営する音声認識サービスも含む(FR-010。憲章 III)。
- それを満たせない環境では、ボタンを押せない状態にして理由を示し、外部へ送る方式に切り替えない(FR-011。憲章 VIII)。

ブラウザー内蔵の Web Speech API は、既定(`processLocally` が false)では音声を遠隔のサーバーへ送りうると仕様(W3C)と MDN が明記している。
`processLocally = true` は端末の中の認識を求め、できなければ失敗するので FR-010 に合うが、対応するブラウザーが限られる(Firefox には `SpeechRecognition` がなく、MDN は「広く使われているブラウザーの一部で動かない」とする)。

利用者は2人で、サーバーは運営者の Mac で動き、端末とは Tailscale の暗号化された通信でつながる(ADR-0009)。

## 決定

- **方式**: 音声は本サービスのサーバー(`app` コンテナ)の中で文字にする。画面は標準の API(`getUserMedia`・`MediaRecorder`・`AudioContext.decodeAudioData`・`OfflineAudioContext`)で録音し、16kHz・モノラル・16bit PCM の WAV にして、同じ配信元の `POST /api/v1/me/voice-transcriptions` へ送る。Web Speech API は使わない。
- **エンジン**: whisper.cpp `v1.9.6`(MIT、コミット `00c1630c14fc8fc187aa4c5ae3975d81ac2e6517`)の `whisper-cli`。`Dockerfile` の別の段階で、コミットを確かめてからビルドし(OpenMP なし、静的リンク)、実行の段階には `whisper-cli` だけを写す。
- **モデル**: `ggml-large-v3-turbo-q5_0.bin`(MIT、574,041,195 バイト、SHA-256 `394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2`)。ビルドの段階で取得し、SHA-256 が一致しなければビルドを止める。
- **音声の扱い**: サーバーは WAV を検証し(PCM・1チャンネル・16000Hz・16bit・0.5〜60秒)、検証した標本から WAV を作り直して、`whisper-cli -m <model> -l ja -nt -np -t <n> -f -` の**標準入力**へ渡す。一時ファイルを使わず、ディスク・DB・ログに書かない。処理の後に `Buffer` を 0 で埋める。
- **子プロセス**: `env: {}`(暗号鍵などを渡さない)、`shell: false`、標準エラーは捨てる、出力は 64KiB まで、60 秒で `SIGKILL`、同時に 1 つだけ。
- **設定**: `WHISPER_CLI_PATH`・`WHISPER_MODEL_PATH`。両方あるか両方ないか。片方だけ・ファイルがない場合は起動しない。両方ないとき(CI、設定していない開発の環境)は音声入力を「このサービスでは使えない」として、画面のボタンを押せない状態にする。本番のイメージは `Dockerfile` の `ENV` で設定する。
- **回数**: 利用者ごとに 1 時間 60 回。録音は最長 60 秒。

### 使える環境

| 環境 | 音声入力 |
|------|----------|
| Chrome・Edge・Firefox・Safari の最新安定版(デスクトップ・スマートフォン)で、本番(Tailscale Serve の HTTPS)または開発(mkcert の HTTPS)の配信元 | 使える |
| 上の API のどれかがないブラウザー、安全でない配信元 | 使えない(理由を示す) |
| サーバーに whisper.cpp を設定していない環境 | 使えない(理由を示す) |
| 接続がない状態 | 押したときに接続が必要であることを示す |

### 実行時依存(憲章 VI)

| 依存 | 必要な理由 | 標準機能では不足する理由 |
|------|------------|--------------------------|
| whisper.cpp の `whisper-cli` | 日本語の音声を、外部へ送らずに文字にする | Node.js にもブラウザーにも、外部へ送らないことを保証できる音声認識がない(Web Speech API は既定で遠隔へ送りうる。`processLocally` は Firefox・Safari で使える保証がない) |
| `ggml-large-v3-turbo-q5_0.bin` | whisper.cpp が使う認識のモデル | 同上 |

npm の依存は加えない。

## 検討した代替案

- **Web Speech API(既定)**: 音声が提供元のサーバーへ送られうる。FR-010 に反する。
- **Web Speech API の `processLocally = true`**: FR-010 に合うが、Firefox・Safari で使える保証がない。利用者の端末で使えない可能性が高い。言語の追加(`install()`)はブラウザーの提供元からの取得で、本サービスの通信の記録で確かめられない。サーバーの方式と併用すると、方式が2つになる(憲章 VI)。
- **ブラウザーの中の WebAssembly のモデル**: 端末ごとに数百 MB の取得と保持が要る。CSP に `'wasm-unsafe-eval'` が要る。npm の依存が増える。
- **外部の音声認識の API**: 憲章 III に反する。
- **`whisper-server` を別のコンテナで常駐させる**: モデルの読み込みは1回で済むが、コンテナと内部の HTTP の口が増える。2人の利用では、要求ごとの起動で足りる。
- **モデル `small-q8_0`(264MB)**: 速いが日本語の誤りが多い(SC-007)。本番の Mac での待ち時間が目安(5 秒の発話で 10 秒)を超える場合は、新しい ADR でこれに置き換える。
- **npm の whisper のバインディング**: ネイティブモジュールが増え、`npm ci --ignore-scripts` の方針と合わない。

## 影響

- Docker のイメージが約 600MB 大きくなる。初回のビルドでモデル(574MB)を取得する(ビルドのキャッシュに残る)。
- 文字にしている間、運営者の Mac の CPU を数秒使う。Docker Desktop のメモリーは 4GB 以上を割り当てる(quickstart.md §5)。
- whisper.cpp とモデルは `npm audit` の対象外のため、更新の手順(`docs/operations/private-hosting.md`)に、`ggml-org/whisper.cpp` の Security Advisories と新しいリリースを確かめる項目を加える。2026-12-28 の時点で、公開済みの勧告は 0 件。
- 外から来る音声を C/C++ のコードが解読するため、検証して作り直した WAV だけを渡し、子プロセスに環境変数を渡さない。
- `/privacy` に、音声を保存しないこと、外部へ送らず運営者のマシンの中で文字にすることを記載する(FR-020)。

## 実装結果(2026-12-28、051 の実装)

上の決定は変えていない。実装で分かったことだけを記録する。

- **`whisper-cli` の引数**: `-f -` だけでは、v1.9.6 の `whisper-cli` は結果を何も出力しない(`'--output-file -' used without any other '--output-*'` の警告が出て、標準出力は空になる。Docker で実際の日本語の音声を使って確かめた)。`-otxt -of -` を加えると、結果が標準出力へ書かれる(ファイルは作られない)。引数は `-m <model> -l ja -nt -np -t <n> -f - -otxt -of -`。標準入力で渡す・一時ファイルを使わない、という決定はそのまま成り立つ。`-f /dev/stdin` は、読み込みに失敗するため使えない。
- **タグのコミット**: 上の「コミット `00c1630…`」は、注釈付きタグ `v1.9.6` のオブジェクトの ID である。タグが指すコミットは `96ec4d9823e9d0211944172da35f9f29134af990`。`Dockerfile` は、両方を確かめる。
- **待ち時間(Docker、CPU だけ。Docker Desktop の 10 CPU・8GB、`-t 8`)**: 約 4 秒の日本語(合成音声)が約 7 秒、60 秒の音声(同じ合成音声を 60 秒に並べたもの)が約 15 秒(いずれも `docker run` の起動とモデルの読み込みを含む)。60 秒で `SIGKILL` する時間切れ(60 秒)には届かない。Metal を使える本番の Mac での精度(SC-007)と待ち時間は、quickstart.md §5 で運営者が測る。
- **whisper.cpp の Security Advisories**: 2026-12-28 の時点で 0 件(`gh api repos/ggml-org/whisper.cpp/security-advisories`)。`npm run verify` は成功し、`npm audit` は 0 件。
