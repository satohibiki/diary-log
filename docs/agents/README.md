# Multica エージェント定義

Spec Kit を使った開発（要件定義・設計・実装・レビュー・テスト）を Multica のエージェントに任せるための定義です。

## エージェント一覧

| # | 名前 | 担当フェーズ | 使う Spec Kit スキル | 定義 |
|---|---|---|---|---|
| 0 | Spec Lead | 進行管理・振り分け | （なし） | [spec-lead.md](spec-lead.md) |
| 1 | Requirements Analyst | 要件定義 | `speckit-specify`, `speckit-clarify` | [requirements-analyst.md](requirements-analyst.md) |
| 2 | Solution Architect | 設計・タスク分解 | `speckit-plan`, `speckit-tasks` | [solution-architect.md](solution-architect.md) |
| 3 | Spec Auditor | 実装前の整合性チェック | `speckit-analyze`, `speckit-checklist` | [spec-auditor.md](spec-auditor.md) |
| 4 | Implementer | 開発 | `speckit-implement`, `speckit-converge` | [implementer.md](implementer.md) |
| 5 | Code Reviewer | コードレビュー | `/code-review`, `/security-review` | [code-reviewer.md](code-reviewer.md) |
| 6 | QA Engineer | テスト・受け入れ検証 | （テスト実行） | [qa-engineer.md](qa-engineer.md) |

## 流れ

```
Issue → Spec Lead → Requirements Analyst → Solution Architect → Spec Auditor
      → Implementer → Code Reviewer → QA Engineer → Spec Lead → 人間がマージ
```

Auditor・Reviewer・QA は指摘だけを行い、修正は担当フェーズに差し戻します。

## Multica への登録方法

各エージェントの定義ファイルにある「名前」「説明」をそれぞれの欄に入力します。instructions 欄には、[common.md](common.md) の内容を先頭に置き、その後に各定義ファイルの「Instructions」の内容を続けて貼り付けます。

## 人間が判断すること

- constitution（`.specify/memory/constitution.md`）の作成と変更
- 要件のうち、プロダクトの方向性に関わる質問への回答
- main へのマージと本番へのデプロイ

## 運用上の注意

- `/code-review` などのスラッシュコマンドは、ランタイムが Claude Code の場合だけ使えます。別のランタイムでは「差分を読んでレビューする」に置き換えてください。
- QA Engineer が `npm run dev` を実行するには、実行環境に開発用の `.env` が必要です。本番の秘密情報は渡さないでください。
- 導入直後は小さめの Issue を1件流して、引き継ぎが回るかを確認してください。
