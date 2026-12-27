# 第4-D.1・D.2の再現手順

作業フォルダーのルートで実行する。Windows、Node.js 24、Git、Python（NumPy、pandas）、ブラウザー検証にPlaywrightとChromeを使用。既存の tests/audit35、stage4、stage4a-audit、stage4b、stage4c、stage4d-audit とその参照データを使う。実行環境で node、python および require('playwright') が利用できることを確認する。

[開始記録](../../docs/stage4d1-audit/start.txt)末尾のコミットをGit履歴に含む作業コピーを使う。R0はそのコミットのscript.js、候補は同ファイルへのメモリ上の差し替え、liveは作業コピーのscript.js。投球試験には解析用のフックを挿入する。正式版への置換はしない。CPU試験は既存試験の実試合経路を用いる。比較ページの閲覧のみならPython等は不要。docs/stage4d1-audit と docs/stage4d2 は隣り合ったまま置く。

## データ作成

poolは backups/direction に既存の完成済みパーツがあれば再利用する。初めからやり直す場合はキャッシュのない作業コピーで実行する。既存データの削除は不要。CPUは1系列320試合を分割しない。投球試験の分割数とシードを固定し、並行数だけを変更する。全体で数GBの空きを見込む。Git管理対象は集計と観測例、スクリプトのみ。

```powershell
$env:JOBS=4
$d="tests/stage4d1-audit"
node "$d/prepare.js"
node "$d/run.js" pool factor:R0,A1,A2,A3,A4,A5,B1,B2,B3,B4,B5,B6,B7,B8,B9,C1,C2,C3,C4,D1,D2,D3,E1,E2,E3,E4,E5 screen:R0,R1,R2,R3,R4,R5,R6,R7,R8,R9,R10,R11,R12,R13,R14
node "$d/run.js" pool pitch:R0,R5,R12,R13:2 pitch:R4,R7,R9,R14,live key:R1,R2,R3,R6,R8,R10,R11
node "$d/run.js" pool exact:R0,R1,R2,R3,R4,R5,R6,R7,R8,R12,R13,R14,live prior:R0,R5,R12,R13,R14,live fresh:R0,R5,R14,live new:R0,R5,R14,live
node "$d/run.js" pool match:R0,B9,R5,R12,R13,R14,live errors:R0,R5,R12,R13,R14,live danger:R0,R5,R12,R13,R14,live context:R0,R5,R12,R13,R14,live
node "$d/run.js" pool risk:R1,R2,R3,R4,R6,R7,R8,R9,R10,R11 labels:R0,R12,R13,live fine:R0,live human:R0,live pace:R0,live fps:R0,live
node "$d/run.js" pool real:R0,live terrain:R0,live lanes:R0,live mirror:R0,live flag:R0,live:2 velocity:R0,live
python -X utf8 "$d/league2.py"
python -X utf8 "$d/extract.py"
python -X utf8 "$d/extract.py" live
python -X utf8 "$d/check.py"
python -X utf8 "$d/extra.py"
python -X utf8 "$d/mapdata.py"
python -X utf8 "$d/charts.py"
node tests/stage4d2/direction.js --save
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
node tests/stage4c/unit.js
node tests/batting-analyzer.js
node tests/stage4d2/browser.js
node tests/stage4d2/input.js
node tests/stage4d2/pages.js
```

browser.js と input.js は内部で powershell -ExecutionPolicy Bypass -File tools/open-game.ps1 -NoOpen を実行し、Game ready と指定の8766番を確認した後だけ独立したChromeを使う。前者は第4-Cの実試合・F8テストを再利用し、本番JSを差し替えない。後者は入力時刻を測定。ブラウザー実測の遅延は環境依存。pages.js は生成済みの2組の図表・球場HTMLをオフラインで検査する。

## 条件と列

- plans.js の seed(k,j) は (k＋2654435761×(j＋1)) mod 2³²。単独870305、探索2773029、代表770674、反復28432641、1 ms走査374738。repeatは投球201784を固定し、接触確定後の抽選から試験シードを使う。打球構築後の乱数を82944に戻し守備の乱数差を抑える。Qの抽選も打球構築も含むため純粋な方向乱数のみの分布とは異なる。同じeの旧新は同じ乱数で対照する。
- 通常は5 ms更新で入力時刻を指定。eは狙いの時間差、errは接触に使用した実際の差。plan、swungは開始予定・確定時刻。fpsは目標以降の次の描画タイミングへ繰り下げるモデル。actualは追加で内部1/60秒に丸める。dropは途中で3フレーム分進み、varyは0.45、1.6、0.75、1.2倍の間隔を繰り返す。frameLag.csvを参照。物理デバイスの遅延を含まない。
- matchはM/P 8組×左右×9コース×3時刻×2位置×4反復。iは打者基準で内角が負、±25/75は中央からの相対量、±9975は端の内側、±10250は外側。コース指定と実際のストライク判定には球種・半径・変化による差がある。mirrorは同じ左右条件を1,000通りの別シードで対照。realは登録選手の打席、走力、ミート、パワーを使用。terrainは既存守備プリセット、flagは64振や実在選手の小標本で警戒値を超えた条件の追加検証。
- screen最大の時刻を固定しriskで別1,000振、最終候補はdangerで各7時刻。contextは投球、コース、時差誤差、能力、左右を変化。humanは既存の仮想打者（A～E）の仮定を再利用。paceでは予想と実際の球速差を与える。velocityは実際の時差を合わせる独立試験。
- Nは試行、swは成立したスイング。fairは接触からファウルを除外。doneは打席記録まで到達したフェア、openは未決着。接尾辞Swはスイング、Fairはフェアが分母。correctは従来3分類の一致、contactRateは接触中の一致、coreRateは芯フェア中、hardRateはQ≥.70フェア中、gotSwは方向一致かつ安打／振。代表時刻以外は狙いが±12 ms以内なら中央、その他は符号で判定する。5方向は−50／−25／0／＋25／＋50 msを使用。境界は±11、±32°。matrixの0～4は引っ張り側から順、5ファウル、6空振り等。sevenは従来の強振、crossingsは独立の左右両打席・ゴロ打ちと強振。座標は画面右が正、正規化角は流しが正。regionは実際の3区分、partは芯両端を0と1にした相対位置で−.08、.08、.38、.62、.92、1.08を境とする分析用7区分。
- angleは打ち上げ、thetaはフェアの平均方向、sdは標準偏差、n5Fairは基本角±5°。旧方式のbaseAngleは実際の縦乱数を含む。曲線図・球場の白線は縦1の理論角。profileDegは初期、preDegは結果決定、beforeDeg/builtDegは生成直前・直後、initialDegは移動開始、targetDegは計算上の着地点、lastPointDegは送球等の前の観測点、catchDegは最初の捕球位置。空欄は未該当。判定種別、フェンス反射、空中捕球で計算上の着地点と処理位置は異なる。軌道は実更新の標本で連続交点の厳密補間ではない。
- CPUはexact 357000、prior 357160、fresh 920710、new 814800を先頭とする160シード×先後2試合。3回制、難易度1～5、tigers / dodgers / dendos / allstar / samurai。主・前回追加は第4-Dの設定を維持。各方式全試合の展開を再計算し、league2.pyは組単位で4,000回再標本化。priorは試合番号320～639。得点のmanyは両軍計10点以上、extraは4回以降、zeroは合計0、shutoutは少なくとも片軍0。infieldHitは投手・二遊間担当の安打／フェア。総合成績は公式記録、層別は投球記録で追跡できる打席。CSV比率は1＝100%。
- check.py は本体と試作版の一致、保全項目、ファイル変更範囲を確認する。新しい本体仕様に対する再実験では、この時点との相違を記録する。direction.js は通常のスモークからも実行し、--save 指定時のみ軸固定の数表を保存する。
