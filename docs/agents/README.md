# Multica エージェント定義

Spec Kit を使った開発（要件定義・設計・実装・レビュー・テスト）を Multica のエージェントに任せるための定義です。

## エージェント一覧

| # | 名前 | 担当フェーズ | 使う Spec Kit スキル | モデル | 定義 |
|---|---|---|---|---|---|
| 0 | Spec Lead | 進行管理・振り分け（Squad のリーダー） | （なし） | Haiku 5.5 | [spec-lead.md](spec-lead.md) |
| 1 | Requirements Analyst | 要件定義 | `speckit-specify`, `speckit-clarify` | Opus 5.5 | [requirements-analyst.md](requirements-analyst.md) |
| 2 | Solution Architect | 設計・タスク分解 | `speckit-plan`, `speckit-tasks` | Opus 5.5 | [solution-architect.md](solution-architect.md) |
| 3 | Spec Auditor | 実装前の整合性チェック | `speckit-analyze`, `speckit-checklist` | Opus 5.5 | [spec-auditor.md](spec-auditor.md) |
| 4 | Implementer | 開発・PR 作成 | `speckit-implement`, `speckit-converge` | Sonnet 5.5 | [implementer.md](implementer.md) |
| 5 | Code Reviewer | コードレビュー | `/code-review`, `/security-review` | Opus 5.5 | [code-reviewer.md](code-reviewer.md) |
| 6 | QA Engineer | テスト・受け入れ検証 | （テスト実行） | Sonnet 5.5 | [qa-engineer.md](qa-engineer.md) |

各エージェントのモデルを選んだ理由と見直しの基準は [models.md](models.md) にあります。

## 流れ

7体を1つの Squad にまとめ、Spec Lead をリーダーにします。メンバーは作業を終えると Spec Lead に報告し、Spec Lead が次の担当を @メンションで呼びます。

```
Issue を Squad に割り当てる
  → Spec Lead → Requirements Analyst → Spec Lead → Solution Architect → Spec Lead
  → Spec Auditor → Spec Lead → Implementer（PR 作成）→ Spec Lead
  → Code Reviewer → Spec Lead → QA Engineer → Spec Lead → 人間がマージ
```

Auditor・Reviewer・QA は指摘だけを行い、修正は Spec Lead が担当フェーズに差し戻します。成果物は1本のフィーチャーブランチ（`NNN-short-name`）に積み上げ、各担当は作業を終える前に push します。

## 事前の準備

1. **エージェントを登録する**: 各定義ファイルの「名前」「説明」をそれぞれの欄に入力します。instructions 欄には [common.md](common.md) の内容を先頭に置き、その後に各定義ファイルの「Instructions」を続けて貼り付けます。エージェント名は定義ファイルの名前と同じにしてください（メンションに使うため）。モデルは上の表のとおりに設定します。
2. **Squad を作る**: リーダーを Spec Lead、メンバーを残りの6体にします。協働モードは「Leader assigns」（既定）にします。
3. **リポジトリを登録する**: Multica のコードリポジトリ設定に diary-log を追加します。PR を Issue にひも付けるため、GitHub 連携も有効にします。
4. **実行するマシンを準備する**: エージェントが動くマシン（daemon の実行環境）で次を済ませます。
   - `gh auth login`（PR の作成に使う）
   - `npm install`（pre-push フックで `npm run verify` が走る）
   - 開発用の `.env`（QA Engineer が `npm run dev` で使う。本番の秘密情報は置かない）

## 使い方

1. 要望を Issue に書きます。
2. Issue を Squad に割り当てます。Issue が backlog にあると起動しないので、Todo などに移してください。
3. Requirements Analyst から質問が来たら、Issue のコメントで回答します。回答すると、質問したエージェント（スレッドへの返信の場合）か Spec Lead が起動して作業が再開します。
4. QA が合格すると Spec Lead から連絡が来るので、PR を確認してマージします。

## 人間が判断すること

- constitution（`.specify/memory/constitution.md`）の作成と変更
- 要件のうち、プロダクトの方向性に関わる質問への回答
- main へのマージと本番へのデプロイ

## 運用上の注意

- `/code-review` などのスラッシュコマンドは、ランタイムが Claude Code の場合だけ使えます。別のランタイムでは「差分を読んでレビューする」に置き換えてください。
- Multica は push や PR 作成を行いません。PR は Implementer が `gh` で作り、PR 本文の `Closes <Issue 番号>` で Issue とひも付きます。
- 実行は、割り当てたマシンの daemon がオンラインのときだけ進みます。
- 導入直後は小さめの Issue を1件流して、引き継ぎが回るかを確認してください。
