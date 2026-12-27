# 第4-C 正式版の再現手順

プロジェクト直下で実行する。Node.js 24、Git、ブラウザー検証には Playwright と Chrome を使用した。旧版は `base.js` の基準コミット 6099292a91d677299ba68558dc3d1f5dd108dc5e を git show で読む。作業ツリーの切替は不要。基準は投球速度係数0.72である。

```powershell
node tests/stage4c/unit.js
node tests/stage4c/grid.js before
node tests/stage4c/grid.js after
node tests/stage4c/games.js before
node tests/stage4c/games.js after
node tests/stage4c/verify.js
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
```

- `grid.js` は第4-C事前検証と同じ打撃解析の単球実行環境を使う。6能力組 × 各2,100入力。7パターンの打ち方（強振3枠）、15コース、左右、球種・変化、15タイミングを循環させた標本。各方式で同じシード・指定時刻・位置を渡す。全要素の直積ではない。投球中は5 ms、守備は既存の固定更新で進める。打撃位置は初期位置と後方。コース列は狙い位置で、曲げた後の実際の表示とは異なり得る。
- `games.js` は第4-Bのリーグ設定と第3.5段階のCPU戦ドライバーを利用。3回制、5段階、5チーム、シード357000～357159を各2試合。ノード環境では描画・音声の実行を省く。実画面での確認は別途行う。
- 生データは `backups/stage4c/` に生成する。単球の hash は表示を外した解析結果・旧評価・弾道分岐・決着、trace は時系列、rng は乱数列。試合の official は生成UUID・実行日時を除く記録、physics は表示用ランクを除いた投球別データ。SHA-256で照合し、乱数回数・試合終了更新数等も照合。数値の丸めや誤差許容は行わない。比較が成立した行の共通値を `docs/stage4c/*-verified.csv` に出力する。
- `grades.csv` の grid は単球、games はCPU。share は各グループ内の評価対象接触数に占める割合。T/S/D/Z/Qは0～1。速度・角度は取得できたファウルも含む。ABは記録結果のある評価対象から犠飛を除いた打数。AVGは安打／AB、SLGは塁打／AB、HRは本塁打／AB、foulはファウル方向／評価対象接触数。打席全体の公式打率とは異なる。バントを除く。分母0の欄は空白。
- 単球および試合の件数を省略すると本検証の件数が使われる。少数試験で件数を指定した場合は同名の生データを上書きするため、verifyの前に全件を再実行する。

## ブラウザーと画像

```powershell
powershell -ExecutionPolicy Bypass -File tools/open-game.ps1 -NoOpen
# Game ready: http://127.0.0.1:8766/ を確認してから実行
node tests/stage4c/browser.js
```

Playwright が標準のモジュール検索先にない場合は NODE_PATH をそのインストール先に設定する。Chrome のパス指定は CHROME_PATH。ブラウザー検査自身も起動スクリプトを呼び、指定の応答を確認した後に独立ページを開く。既存のプレイ中のタブを使用しない。

画面撮影ではテストページ内に限って自動フレーム更新を止め、解析の単球ランナーを描画可能な状態で途中まで進める。旧画面は旧ソースを同じURLの別ページに読み込む。ブラウザーでは実際に出たラベル、方向、速度、公式の打席結果等を確認して候補を選ぶ。UI・演出を含めた環境のため候補シードが単球検査と同じ結果になることを前提にしない。生成した画像を加工しない。通常試合とF8は別に実画面で検査する。最後に比較ページをローカルファイルとして読み、390・1280幅で全画像の読込と切替を確認する。

