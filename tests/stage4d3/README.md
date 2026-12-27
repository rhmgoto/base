# 4-D.3 再現手順

リポジトリ直下で Node.js、Python（pandas・numpy）を使用。ブラウザー試験のみ Playwright と Chrome が必要。手元で使った系統は Node 24。過去のファイルは入力専用。source.js は start.txt の Git オブジェクトから 4-D.2 の script.js を読み、作業ツリーを切り替えない。BASE 以外の試作は文字列置換した隔離環境で実行。live は作業中の実ファイルを使う。エンジン、単球の守備完了までの進行、試合記録、集計、描画は audit35、stage4、stage4b、stage4d-audit、stage4d1-audit、stage4d2 を再利用した。

## 実行

```powershell
$env:JOBS=4
$main='BASE,SAFE,E1b,MID,E2b,STRONG,Q,ZONE,QS,ZS'
node tests/stage4d3/run.js pool "nine:$main,LOW,LIGHT,GATE,SOFT" "path:$main,P1,P2,P3,P4,P5,P1234,P34,P345,MIX1,LOW" fade:BASE,MID,OFF0,OFF1,OFF3,TIME0,TIME1,TIME3,LOW
node tests/stage4d3/run.js pool screen:BASE,MID,ZONE,GATE,LOW grid:BASE,MID,ZONE,LOW skills:BASE,LOW depth:BASE,LOW
node tests/stage4d3/run.js pool exact:BASE,SAFE,E1b,MID,E2b,Q,ZONE,LOW,GATE prior:BASE,LOW fresh:BASE,LOW new:BASE,LOW
node tests/stage4d3/run.js pool danger:BASE,MID,LOW field:BASE,LOW mixed:BASE,LOW
node tests/stage4d3/run.js pool nine:live grid:live skills:live depth:live path:live fade:live danger:live
node tests/stage4d3/run.js pool fine:BASE,live real:BASE,live special:BASE,live body:BASE,live reverse:BASE,live pace:BASE,live velocity:BASE,live move:BASE,live fps:BASE,live
node tests/stage4d3/run.js pool exact:live prior:live fresh:live new:live hold:BASE,live sea:BASE,live dirt:BASE,live
node tests/stage4d3/run.js pool delivery:BASE,live
python tests/stage4d3/seasons.py
python tests/stage4d3/totals.py
node tests/stage4d3/drift.js
python tests/stage4d3/samples.py
python tests/stage4d3/build.py
node tests/stage4d3/quality.js
node tests/stage4d3/zero.js
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
node tests/stage4d3/browser.js
node tests/stage4d3/pages.js
```

出力先は docs/stage4d3。生ログは backups/timing3 の JSONL（Git 対象外、1行1試行または1試合）。pool は完了ファイルを再計算しない。再試験は空の出力先を使うか、個別に `node tests/stage4d3/run.js nine live` のように実行して該当ログを更新する。途中で止まった .tmp は集計対象外。別版の結果を同じフォルダーに混ぜない。seasons.py の pkl は自分の端末で生成した一時集計だけを使う。browser.js は tools/open-game.ps1 -NoOpen の成功と指定の8766番の照合を確認した後、独立したブラウザーで開く。pages.js はローカルHTMLのみを確認する。

## 集計の読み方

- plans.js に単球の各乱数と生成順を固定。既存の seed(k,j) を使用。探索370031、独立反復9913367、球場6612336、位置7765589、9条件607726、格子902998。mixed は398792から順に抽出する。誤差は標準偏差15/30ms の正規乱数。反復の投球コース、種類、狙いは固定、各試行の乱数は独立に変える。複数方式で同じ列を使う。
- i は打者から見た符号付きコース。0 が中央、±25〜90 は半幅47.7572469113511に対する百分率。絶対値9975は基準境界52.339313387696166の0.025球内側。10100、10250、10500、11000 は0.10、0.25、0.5、1球外。接触時の edge とは分ける。side は打席。e は狙い、err は実誤差。pace は予想到達時刻を使う。方向 theta は打者基準、screen は画面基準。方向区分は表示3区分または±11、±32度の5区分。端で逆方向を狙った全試行が逆方向へ飛ぶわけではない。
- delivery は独立検証後、hold の旧版試合から打席の左右、球種、速度、制球誤差込みの横目標を組で抽出し、各タイミング1,000振ずつ練習環境で再現した（3140053）。実投手の変化量や打席内の順序は再現していない。実戦そのものの結果は pitch.csv を参照。
- 本環境のブラウザー検証は PowerShell 7 で照合した。再現時に Windows PowerShell が応答しない環境では、事前に指定の起動コマンドを実行したうえで、同じスクリプトを使う browser.js の実行時に `$env:GAME_PS='pwsh'` を指定できる。
- pos は initial、near、away。depth では横端に固定して前後5か所。move は投球進行10〜75%で初期位置から端まで連続移動する座標入力。実機のスティック加速度は再現していない。grid は左右と初期／読み位置の組、fine は右打ち1ms刻み、skills は8能力組、real は実選手。part は芯範囲の長さを1として −.08、.08、.38、.62、.92、1.08 で分割した比較用7区分。実際の3領域評価は変更しない。
- sw、contact、foul、fair、done、nQ は振数、接触、ファウル、フェア、記録確定、Q有効数。hard はフェアかつQ≧.70。単球の hitFair、tbFair はフェアあたりの安打と塁打。hitSw、tbSw は振あたり。公式打率と長打率は試合の打数から計算。空欄はデータなし。q は全有効値、dq は両方のQがある組で取った差。v は打球速度、bt は滞空、plus は救済量、zp は Z′、init と internal は初期品質と内部評価。changed は Tq または救済量が変わった接触。open は未確定のフェア。各種率は1を100％とする。
- 3回制・先後入替2試合を一組として各系列160組。exact=357000、prior=357160、fresh=920710、new=814800、hold=2663800、sea と dirt は542800を起点とする。checks.csv が試合ごとのシード・消費乱数・進行とチェックサム。intervals.csv は同じ組を4,000回復元抽出した方式差の95%区間（409632）。選定用4系列と独立holdを本集計に使用。球場追加試験は合算しない。
- shadow.js は試合で補正のあった接触だけを旧計算に通し、同じ抽選列でQを比較する。再生可能かつ双方でQがある場合のみ deltaQ に算入。試合展開の分岐後の打席を強引に対応させない。CPU有効化率は旧救済量またはTqとの差。第4-Cの PERFECT! でQ<.45の件数がlow、有効分母がlowN。role は担当で、最終捕球者を意味しない。
- overview と各ジョブ名のCSVが単球、league・splits・levels・scores・pitch・lanes がCPU、regression が項目別の不一致件数。totalBases は公式記録。league の runs は両軍合計平均。CPUの表記 strong はQ有効分、hardSw は全スイング分。狙い方向の正答率 correctSw は全振、correctFair はフェア、rev は逆方向の件数。
