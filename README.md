<img src="assets/icon.svg" width="64" height="64" alt="">

# PIZZA CANNON! — 爆走カオス宅配

ブレーキの壊れた宅配スクーターで坂の街を爆走し、玄関の手前で **CANNON!**(発射！)する、
1プレイ約20秒の3D物理スタントゲームです。Vite + TypeScript + Three.js + cannon-es。
画像・音声ファイルと外部CDNは使わず、モデル・テクスチャ・音はすべてコードで生成します。

## 起動

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 判定ロジックと物理シミュレーションのテスト(Node 24 以降)
npm run build      # dist/ に静的ファイルを出力(build:playables は dist-playables/)
npm run preview    # ビルド結果を確認
```

Windows PowerShell で `npm` の実行が拒否される場合は `npm.cmd` を使ってください。

## 操作

| 操作 | PC | スマホ |
| --- | --- | --- |
| ステア | A / D、← / → | ◀ ○ ▶ スライダー、画面ドラッグ |
| ブースト | W、↑、Shift | BOOST |
| CANNON! | Space | CANNON! |
| リトライ | R | ↻ |
| ミュート / REC枠 / タイトル | M / C / Esc | 右上(左上)のボタン |

CANNON! すると、一瞬だけ
一人称のまま前へ放り出されてから、三人称のスタントカメラに切り替わります。

左右に激しく振り回し続けるとピザ箱が飛んでいき、10箱すべて落とすとその場でクビ(FIRED!)になります。

走行中に地面へ出るリングが、いま CANNON した場合のピザの着地予想です。緑か赤になったら押しどきです。

## 配信

- 静的ホスティング: `dist/` をそのまま配置します(`base: './'` なのでサブディレクトリでも動きます)。
- YouTube Playables: `npm run build:playables` の `dist-playables/` を ZIP にします。このビルドだけが
  Playables SDK(`https://www.youtube.com/game_api/v1`)の読み込みタグを持ちます。
  通常ビルドは外部リクエストを一切行いません。

## 構成

| 場所 | 内容 |
| --- | --- |
| `src/core/` | ステージ定義、着地判定・スコア・レビュー、記録保存 |
| `src/sim/` | 走行・CANNON・ラグドール・ギミックの物理(描画に依存しない) |
| `src/render/` | 街並み、キャラクター、パーティクル、カメラ |
| `src/game/` | 進行管理と演出 |
| `src/ui/` | HUD・タイトル・リザルト・入力 |
| `src/audio/` | Web Audio の効果音とBGM |
| `src/sdk/` | YouTube Playables SDK の安全ラッパー |
