# ADR-0029: マイクの利用を本サービス自身の画面だけに許す

- **Status**: 承認(2026-12-29、人間による承認)
- **Date**: 2026-12-28

## 背景

`apps/server/src/platform/security.ts` は `Permissions-Policy: camera=(), microphone=(), geolocation=()` を返し、マイクを全面的に禁止している。
051-diary-voice-input の音声入力(ADR-0028)は、記入画面で `getUserMedia` を使う。`microphone=()` のままでは、本サービス自身の画面でも
`NotAllowedError` で失敗する。

spec の FR-014 は、マイクの利用を本サービス自身の画面だけに許可し、他の配信元の埋め込みには許可しないことを求める。

## 決定

- `Permissions-Policy` を `camera=(), microphone=(self), geolocation=()` にする。`camera`・`geolocation` は変えない。
- CSP、`frame-ancestors 'none'`、`X-Frame-Options: DENY` は変えない。本サービスは iframe を使わない。
- マイクの許可は、利用者が音声入力のボタンを押したときにだけ求める(画面を開いたときに `getUserMedia`・`permissions.query` を呼ばない)。許可の状態はブラウザーが管理し、本サービスは保存しない。
- `security-headers.test.ts` で、ヘッダーの値を確かめる。

## 検討した代替案

- **`microphone=*`**: ほかの配信元の埋め込みにも許すことになり、FR-014 に反する。
- **記入画面の URL だけで許す**: SPA の画面の移動では文書が変わらないため、ヘッダーで URL ごとに分けても意味がない。
- **`microphone=()` のまま、ブラウザーの外(OS のキーボード)の音声入力だけを案内する**: 要望(日記を音声入力できるようにする)を満たさない。また、その音声の扱いは本サービスが保証できない。

## 影響

- 本サービスの配信元の文書は、利用者が許可すればマイクを使える。悪用を防ぐのは、CSP(同じ配信元のスクリプトだけ)と、ボタンを押したときだけ `getUserMedia` を呼ぶ画面のコードである。XSS の対策(001 FR-038)の重要さが増す。
- 開発のサーバー(Vite)はこのヘッダーを付けない。ブラウザーの既定は `self` で、本番と同じ範囲になる。

## 実装結果(2026-12-28、051 の実装)

決定は変えていない。`apps/server/src/platform/security.ts` の `Permissions-Policy` を `camera=(), microphone=(self), geolocation=()` にした。統合テスト(`security-headers.test.ts`)で、配信するすべての経路(API・画面)に付くことを確かめている。CSP の値は変えていない。
