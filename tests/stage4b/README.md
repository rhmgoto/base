# 第4-B 打球弾道の再現方法

ルートで実行する。Node.js 24、Python 3.12、pandas 3、NumPy を使用。ブラウザー確認のみ Playwright と Chrome が必要。既存の tests/audit35、tests/stage4、tests/stage4a-audit、docs/stage4a-audit/plans.json と geometry.json を使用する。通常プレイの設定やセーブには書き込まない。

## 結果を見る

[グラフ](../../docs/stage4b/index.html) はデータ内蔵。図5～8の選択欄で同一入力の旧版と新版を切り替える。単球と試合の分母は [本編](../../BATTING-STAGE4B.md) の第11・26節を参照。図・本文だけを同梱の集計結果から再生成するには次を使う。

```powershell
python tests/stage4b/charts.py
python tests/stage4b/report.py
```

## 既存テストと本体の一致

```powershell
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
node tests/stage4b/parity.js
node tests/stage4b/trace.js
```

parity.js は開始コミット 42008cc8cb597ae483667e338aa6f74841455522 が必要。旧弾道、従来のゾーン比較、記録ON/OFF、弾道比較を検査し、30場面の打席・走塁テストを再利用する。trace.js は試験用の打撃練習で更新後の実球位置・描画高度を採取し、内野途中捕球が自由落下より早いことを検査する。図の例は各条件に合致する先頭例を選ぶ。出現率を推定するための無作為標本ではない。

## 全集計

バックアップに開始時の script.js と batting-analyzer.js があればそれを使用し、なければ git show で同コミットを読む。別バージョンのコピーは置かない。生ログは Git 対象外の backups/stage4b/ に保存。同名試験の再実行ではその試験ログを上書きする。各処理の終了コード0を確認して次へ進む。途中で集計すると未完了ファイルを読むため件数検査に失敗する。過去に異なる分割数で実行した同名ログと混ぜない。CPU・メモリーが限られる環境では AUDIT_JOBS を小さくする。

```powershell
$env:AUDIT_JOBS=5
node tests/stage4b/run.js pool A,B,C,D,D13,D16:perfect A,B,C,D,D13,D16:baseline
node tests/stage4b/run.js pool A,B,C,D,D13,D16:time A,B,C,D,D13,D16:matrix
node tests/stage4b/run.js pool A,B,C,D,D13,D16:human A,B,C,D,D13,D16:extra
node tests/stage4b/run.js pool A,B,C,D,D13,D16:search:2
node tests/stage4b/choose.js A B C D D13 D16
node tests/stage4b/run.js pool A,D,D16:verify:3 B,C,D13:verify:2
node tests/stage4b/run.js pool A,B,C,D,D13,D16:games A,D13,D16:clubs
node tests/stage4b/run.js pool A,B,C,D,live:field A,live:fresh
node tests/stage4b/run.js pool A,B,C,D,live,cutLift,cutAngle:hold live:games live:perfect live:extra
python tests/stage4b/metrics.py A B C D D13 D16
python tests/stage4b/metrics.py A:games B:games C:games D:games D13:games D16:games A:clubs D13:clubs D16:clubs
python tests/stage4b/supplement.py
node tests/stage4b/trace.js
python tests/stage4b/charts.py
python tests/stage4b/report.py
```

- pool の引数は方式列:試験名:分割数。A=開始版、B=抑制、C=共通分布、D=初版、D13=中間案、D16=最終候補、live=実装した本体。候補は開始版に variants.js を適用。最終候補のみ本体の途中捕球処理も使う。cutLift と cutAngle は原因切り分け専用。
- 試作中の小標本は任意で `node tests/stage4b/run.js pool B,C,D,D2,D3,D4,D5,D6,D7,D8,D9,D10,D11,D12,D13,D14,D15,D16:pilot`。採用比較の件数からは除外。
- cases.js は LCG 初期値422910の調整列、4482110の主検証列（先頭280と探索後の280番以降を分離）、792356の前段再現列、72117801の最終確認列を使用。動作格子は5ms、誤差は共通の正規乱数。human の入力は前段のモデル系列を使用。探索は4シードで Q と塁打の合成点を比較し、別シードで検証する。
- CPU戦は357000から160組、追加編成は463100から60組、再検証は920710から160組。先攻を交換し、試合ごとに記録・MVP・得点・投手被安打を検査。field は記録への観測を追加し乱数と得点を照合。live の games/extra/perfect は最終候補との生ログ完全一致を確認。
- 分類集計は *-runs.csv、中央10タイプは *-perfect.csv、格子再現は *-baseline95.csv 等、別シードは hold.csv。* は方式名。*-ci.csv はシード対応の差。位置と方向は *-spray.csv と *-points.csv、守備役の集計は fielding.csv と defense.csv。選択条件と件数を変更した際は report.py の解説・実測値も再確認する。

## ブラウザー

```powershell
$env:NODE_PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"
node tests/stage4b/browser.js
```

browser.js は冒頭で `powershell -ExecutionPolicy Bypass -File tools/open-game.ps1 -NoOpen` を実行し、`Game ready: http://127.0.0.1:8766/` を照合してから専用のヘッドレスChromeを起動する。既存プレイタブには接続しない。ゲーム内の解析専用 iframe を同一オリジンに作成し、実際の Canvas の各場面、比較表、成績画面を保存する。グラフはローカルHTMLを読み込んで全20図の描画と選択操作を確認する。
