# QA 記録(T014・受け入れ検証)

対象: PR #40、head `a11fc5e`。検証者: QA Engineer。環境: macOS、Node 26、Playwright(chromium・firefox・webkit・mobile-360)、使い捨ての PostgreSQL(別コンテナ)。

## 自動テスト

| 項目 | 結果 |
|---|---|
| `npm run verify`(typecheck・lint・test 1883 件・audit 0 件・secrets) | 合格(lint は警告 1 件のみ) |
| `e2e/diary-actions.spec.ts` 全 4 プロジェクト | 84 件すべて合格 |
| `e2e/diary.spec.ts` `diary-share` `diary-favorites` `accessibility` `toolbar` | 309 件合格・2 件スキップ・1 件失敗 |
| 失敗した 1 件: `toolbar.spec.ts:592`(firefox) | `Page crashed`(axe 実行中のブラウザの異常終了)。単独で 3 回繰り返して 3 回とも合格。この PR の変更とは無関係の不安定 |
| 全 E2E(`npm run test:e2e` 全件) | **未実施**。所要時間が長く、上の 6 ファイルまでにとどめた。CI の結果は下記 |

CI(head `a11fc5e`)の `verify` は **失敗**(`e2e/diary-styles.spec.ts:142` firefox、この PR が触っていない画面)。QA の手元では未再現。再実行とマージの判断は人間に任せる。

## T014 の手作業

| 項目 | 結果 | 方法・値 |
|---|---|---|
| 外部オリジンへの要求がない(FR-016) | 合格 | 閲覧画面を開いて星・名前の表示を操作。要求の送信先は `https://localhost:5173` だけ |
| 変更前との縦の長さ(SC-002) | 合格 | 360px 幅で日記のページの下端から「いいね」の見出しまで。変更前(main)143px、変更後 84px(59px 短い) |
| 強制カラー(forced-colors: active) | 合格 | 星の線だけ(fill: none)と塗りつぶし(fill: 黒)の違いを計算値で確認。スクリーンショットで目視はしていない |
| オフラインで星を押す | 合格 | `aria-pressed` は false のまま、「インターネットに接続できません…」の通知が出る |
| アクセシビリティツリー | 合格 | button「お気に入り」・link「編集する」(`/diaries/<日付>/edit`)・button「削除する」・button「共有する」の順 |
| axe の違反 | 合格 | `diary-actions.spec.ts` の SC-003、`accessibility.spec.ts` ともに合格 |
| 360px・文字 200%、1 行・44px | 合格(自動) | `diary-actions.spec.ts` の SC-001・SC-002(chromium・firefox・webkit・mobile-360) |
| VoiceOver などの実際の読み上げ | **未実施** | 実機・スクリーンリーダーを操作できない環境のため。アクセシビリティツリーでの確認にとどめた |
| 実機(実際の端末)の 360px | **未実施** | エミュレーション(ビューポート 360px)のみ |
| 強制カラーの実機(Windows ハイコントラスト) | **未実施** | エミュレーションのみ |
