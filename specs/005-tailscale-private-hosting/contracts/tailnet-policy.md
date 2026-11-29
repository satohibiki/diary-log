# Contract: tailnet のポリシー

Tailscale の管理画面の Access controls に設定するポリシー。リポジトリには `deploy/private/tailnet-policy.hujson` として置き、管理画面の内容と一致させる(変更は両方に反映する)。

## 守ること

1. すべてのメンバーは、ホストの Mac の **443番ポートだけ**に接続できる。
2. 各メンバーは、自分の端末どうしには接続できる。
3. 誰も Funnel(インターネットへの公開)を使えない。
4. ホストの Mac 以外の端末に、ほかのメンバーは接続できない。

## ポリシー

`<ホストの tailnet の IP>` は、ホストの Mac の 100.x.y.z のアドレスに置き換える。

```hujson
{
  "hosts": {
    "diary-host": "<ホストの tailnet の IP>",
  },
  "grants": [
    // 1. 2人とも、絵日記のアプリ(HTTPS)だけに接続できる
    { "src": ["autogroup:member"], "dst": ["diary-host"], "ip": ["tcp:443"] },
    // 2. 自分の端末どうし(運営者がほかの端末から Mac に SSH する場合など)
    { "src": ["autogroup:member"], "dst": ["autogroup:self"], "ip": ["*"] },
  ],
  // 3. Funnel の権限(既定のポリシーにある "nodeAttrs" の "funnel")は書かない
}
```

## 確認(quickstart.md の V-1)

- もう1人の利用者の端末から、`https://<ホスト名>` には接続でき、`<ホストの tailnet の IP>:22`、`:3080`、`:5173` には接続できない。
- `tailscale funnel status` が、公開していないことを示す。管理画面で Funnel を有効にしようとしても、ポリシーにより使えない。
