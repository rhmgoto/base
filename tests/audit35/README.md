# 第3.5段階の検証を再現する

[分析・30問の回答](../../BATTING-STAGE3-AUDIT.md)　[独立HTML](../../docs/audit35/index.html)　[集計ファイル](../../docs/audit35/)

## 環境と実行

プロジェクト直下で実行。基準は 9277260e73caf1f03b65d7f1ecc1f57ed6b325cb。Windows、Node 24.24.0、Git、PowerShell、Python 3.12.14、pandas 3.0.1、NumPy 2.3.5 で検証。ブラウザー確認のみPlaywrightとChromeも使用。後のバージョンで比較する場合は基準版を別作業フォルダーに用意し、このテスト一式を置く。本文の考察と記載数値は今回の基準版に対応している。

~~~powershell
python tests/audit35/reproduce.py
~~~

全試験を直列で実行するため時間がかかる。内部のコマンドと引数は [reproduce.py](reproduce.py) を参照。大きい生ログはGit管理外の backups/audit35 に保存し、今回分の同名ファイルを再生成する。空き容量は1 GB以上を目安とする。過去の第1〜3段階用の保存先は使用しない。全生ログが手元にある場合は次の方法で集計し直せる。

~~~powershell
python tests/audit35/reproduce.py --tables-only
~~~

個別の確認例。parity は開始コミットとの比較に git show を使う。check-viewer は結果HTMLをメモリーに読み込み、ゲームを開かない。

~~~powershell
node tests/audit35/parity.js
node tests/audit35/check-viewer.js
~~~

ゲームのブラウザー回帰確認は以下を別途実行する。各テストが最初に powershell -ExecutionPolicy Bypass -File tools/open-game.ps1 -NoOpen を実行し、Game ready: http://127.0.0.1:8766/ を照合した後だけ新しいヘッドレスChromeで同じURLを開く。既存のプレイ中タブは操作しない。出力は backups/audit35 配下に分ける。

~~~powershell
node tests/audit35/visual.js batting-analyzer
node tests/audit35/visual.js sweet-spot
~~~

## 分離とシード

- engine.js は既存の audit-harness の仮想DOM、時計、保存領域、独立Mathを使う。実験時は variants.js が本体文字列内で対象の式がちょうど1つあることを検査して差し替える。ゲームのファイルへは書き戻さない。通常の強振とゾーン評価を対象にし、旧方式との自動比較は行わない。
- grid.js は既存の runTrial を呼ぶ。見送りで軌道・通過・判定を取得し、同じシードでスイングを再試行。各試行の seed、delay、applied、ideal、err、dt を記録。方向と球速は820001＋173k、能力は17000＋31(delay＋260)、仮想比較は61001＋179k＋17(delay＋260)。各方式で同一順に回す。コース探索は27001、境界再探索は31234から各2種。位置別再試験は47001、57431から。最終確認は35017219から線形合同法で48種を作り、各条件で共有。詳細は [grid.js](grid.js) 内に固定してある。
- games.js は同じ対戦で先攻を交互にし、357000＋試合番号の半分の整数部分を使う。5難度を巡回。試合の打撃、投球、守備、走塁、PP記録はエンジンを通す。画面描画と音声は不要。配球固定と緩急は別系列357900から。強制入力を使う条件は通常対戦と別ファイル。
- stats.py が試合・共通集計、measure.py が各走査と最良候補、extra.py が別シードと狙い撃ち、checks.py が整数表示・持ち上げ・コース別表を作る。verify の実行には measure.py の選択結果が必要。viewer.py は外部依存のないHTMLと図のJSON、report.py はMarkdownを生成する。

## 集計の読み方

|項目|意味|
|---|---|
|n / contacts / nf / nq / ab|入力数または群の件数、接触、フェア、最終品質あり、フェアかつ守備結果あり。試合のabは公式打数|
|M / P / run / side|ミート、パワー、走力、打席。試合は小文字m、p|
|i / pos|走査のコース番号、位置。0中央、1〜12外角、13〜24内角。試合一覧のiは試合番号|
|initial / near / away / front / back|中央初期、本塁寄り、離れる、投手寄り、捕手寄り|
|contact / miss / core / root / tip / foul|接触と空振りは入力が分母、芯・根・先とファウルは接触が分母。フェア率はnf/contacts|
|t / s / d / z / init / total / q|タイミング、芯、深さ、黄色、初期品質、総合表示の丸め前、最終品質。0〜1|
|fairQ / utility / top5 / pass70 / pass90|フェアQ平均、入力当たりフェアQ、Q上位5%平均、Qが.70・.90以上の割合。生成されなかったQは通常欠測|
|v / dist / angle / launch|フェア打球の速度km/h、距離m、接触の左右角、フェアの打ち上げ角。角度は度。負が引っ張り。fair-vectorはフェア限定|
|SD / Max / 10 / 50 / 90 / 95|接尾辞。母標準偏差、最大、分位点。試合のsdは得点の標本標準偏差|
|ground / liner / fly / pop / weak / strong|フェア内のゴロ・ライナー・フライ・ポップ（重複可）・90未満・140以上|
|hit / extraHit / slg / hr / homers|安打率、二塁打以上率、長打率、HR率、HR数。守備の決着したフェアを分母に計算|
|bat / k / bb / whiff / swing|試合打率、三振/打席、四球/打席、空振/スイング、スイング/投球。live-pitchesのkは球種|
|league / levels / same の hr / runs|本塁打総数と両軍合計得点の平均。Lo/Hiは対現行差の95%区間。HR差の単位は1試合当たり|
|nq / paired / dq / initDelta|Q測定数、品質乱数一致ペア数、対応Q差平均、初期品質差平均|
|corems / goodms / repeatms|芯、Q≧.70、探索2シードともフェアQ≧.70の該当時差数×刻み幅。選択した位置での幅|
|peakFair / peakError / delay|全位置で最大のフェアQ、そのときの実誤差と予定時差。bestのdelayは平均フェア品質を最大化した候補|
|operator / policy / exact|0標準・1予測・2狙い撃ち・3実CPU、0〜5がA〜F、制球誤差を除くときtrue|

生ログには投手、打者、投球条件、狙い・実通過座標、見送り判定、打者位置、最初の到達と採用サンプル、進行度、角度、バット速度の参考値、補助判定の使用量、各減点、品質乱数、守備結果など、取得できた項目を出力。実測のない値は補わない。空欄を0と解釈しない。マトリクスの標準位置では一部の時差だけ守備まで実行。球速走査は4シードのうち2つ、仮想比較は6つのうち2つで守備まで実行。CSVは有効数字6桁。試行数や分母は同じCSV内の件数を使う。

