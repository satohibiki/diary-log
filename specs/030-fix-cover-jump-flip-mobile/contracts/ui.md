# UI Contract: めくりの枠の大きさ(030)

024 の contracts(C18〜C29)と 028 の contracts/ui.md を前提に、めくりの枠(`.notebook__turn`)の大きさの決め方だけを置き換える・加える。ボタン・動きの形・枚数・間隔・長さ・読み込み・URL・読み上げは変えない。

## 用語

- **紙の外枠**: `.notebook__stage` の中の `.notebook__page .diary-page` または `.notebook__page .cover-board` の `getBoundingClientRect()` を、`.notebook__stage` の `getBoundingClientRect()` からの相対(top・left・width・height)にしたもの。
- **出ていく紙の外枠**: めくる操作(「前のページ」「次のページ」・左右の矢印キー・スワイプ・「表紙へ」「裏表紙へ」)で状態を変える直前の、紙の外枠。
- **ノートのページの領域**: 下の D1 で決まる矩形。

## 契約

| ID | 内容 | 確かめ方 |
| --- | --- | --- |
| D1 | 枠の `style` の top・left・width・height は、(1) 動かない層に紙があればその紙の外枠、(2) 動かない層が仮のページ(`.notebook__placeholder`)なら出ていく紙の外枠、(3) どちらもなければ仮のページの外枠。024 C20 の「今の紙」を、(2) では出ていく紙と読み替える | jsdom(矩形を差し替え)、E2E |
| D2 | 動きの途中(`turn.seq` が同じ間)に動かない層の紙が変わったら(仮のページ → 表紙・裏表紙・日記)、D1 で測り直す。枠の要素と紙(`.notebook__leaf`)の要素は作り直さない(`key` が同じ。動きはやり直さない) | jsdom(同じ要素であること・style の変化)、E2E |
| D3 | 白紙(`.notebook__leaf--blank`)の `offsetLeft`・`offsetTop` は 0、`offsetWidth`・`offsetHeight` は枠の `clientWidth`・`clientHeight` と同じ(差 1px 以内)。下に敷く紙(`.notebook__under`)は枠いっぱい | E2E |
| D4 | 動きの間、`.notebook__stage` の `min-height` は枠の top + height。動きが終わったら(枠がなくなったら)`min-height` を付けない | jsdom、E2E(枠の下端 ≤ ステージの下端) |
| D5 | 幅360px(Chromium・WebKit)で、日記 30件のノートを最新のページで開き「表紙へ」を押す。動きの途中(200ms・500ms)で、枠の上下左右の端と、ノートのページの領域(表紙が現れる前は出ていく紙、現れた後は表紙の外枠)の上下左右の端との差が 1px 以内。端の応答が動きの途中で届く場合と、動きの間は届かない場合の両方(SC-001、SC-003) | E2E |
| D6 | D5 と同じ条件で、表紙が現れた後、表紙の外枠が枠の中に収まる(覆われずに見える部分がない。SC-002) | E2E |
| D7 | 「裏表紙へ」(表紙から、日記 30件。1月3日のページから、日記 10件)でも D5・D6 を満たす | E2E |
| D8 | 1枚のめくり(行き先が紙)では、枠は今と同じく行き先の紙の外枠(024 C20 のまま。SC-004) | 既存の E2E・jsdom、E2E(360px・1280px) |
| D9 | 枠は、矢印の行・相手の見出し・いいね・コメントの行・共通のメニュー・下部ツールバーと交わらない(024 C24、028 のまま) | 既存の E2E、E2E(D5 の条件) |
