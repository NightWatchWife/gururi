# ぐるり (gururi)

現在地から指定距離(例: 3km)で **ぐるっと一周して同じ場所に戻る** 散歩ルートを生成する Web アプリ。

- 現在地 / 検索した場所 / 地図でドラッグした地点を始点に
- 距離(目安)を指定 → 周回ルートを自動生成
- 全て無料の OSS / 無料 API のみで構築 (Cloudflare 無料枠で運用想定)

## 技術スタック

| レイヤ | 採用 |
|---|---|
| フレームワーク | Next.js 15 (App Router, Edge Runtime) |
| デプロイ | Cloudflare Pages |
| 地図ライブラリ | MapLibre GL JS |
| 地図タイル(本番想定) | Protomaps + R2 (未組込) |
| 地図タイル(dev) | OpenStreetMap ラスタータイル |
| ジオコーディング | Nominatim (OpenStreetMap) |
| ルーティング(dev) | OSRM 公式デモ |
| ルーティング(本番候補) | OpenRouteService / GraphHopper |

> **dev タイル / ルーティングは本番利用 NG の規約のため、公開運用前に必ず差し替えが必要です。**

## ループルート生成アルゴリズム

1. ユーザー位置を道路にスナップ (始点 = 終点を確定)
2. 円周上に N=3 個の waypoint を等間隔に配置
   - 半径 = (targetKm × 1000) ÷ (2π) ÷ 1.25 (道路ジグザグ補正)
3. 各 waypoint を道路にスナップ、300m 以上ズレたら破棄
4. start → wp1 → wp2 → wp3 → start でルート計算
5. 距離が ±25% を超えたら半径をスケーリングして 1 回リトライ
6. 開始角度を [0°, 137°, 274°] の 3 パターン試行、ベストを採用
7. 全失敗時は 4 方位の片道ルートを提案(フォールバック)

詳細な検証結果は `scripts/validateLoopRoute.ts` で再現可能(東京駅基準で 27 試行)。

## 開発

```bash
npm install
npm run dev     # http://localhost:3000
```

### 検証スクリプト

ループ生成アルゴリズムを別地点で検証したい場合:

```bash
npm run validate   # OSRM 公式デモを叩いて検証(数分)
npm run viz        # 結果を scripts/out/viewer.html として可視化
```

`scripts/validateLoopRoute.ts` の `TEST_LOCATIONS` を書き換えて手元の地域でも試せます。

### Cloudflare Pages

```bash
npm run preview    # Workers 環境でローカル動作確認
npm run deploy     # Pages にデプロイ (wrangler login 必須)
```

## ファイル構成

```
gururi/
├── src/
│   ├── app/
│   │   ├── page.tsx                   # メイン画面
│   │   ├── layout.tsx
│   │   └── api/route/loop/route.ts    # POST /api/route/loop (edge)
│   ├── components/
│   │   ├── Map.tsx                    # MapLibre ラッパ
│   │   ├── LoopControls.tsx           # 距離選択・実行ボタン
│   │   └── SearchBar.tsx              # 地名検索 (Nominatim)
│   └── lib/
│       ├── geo.ts                     # 球面三角ヘルパ
│       ├── osrm.ts                    # ルーティング API クライアント
│       └── loopRoute.ts               # ループ生成本体
├── scripts/                           # 検証ツール
├── docs/                              # 設計メモ
└── next.config.mjs
```

## ライセンス

MIT
