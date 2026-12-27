# 第4-D事前検証の再現

本体ルートで実行。基準 main / cade7235cd5814c534f09ef3127cdf6979ebd9d2。Windows、PowerShell、Node.js 24.24、Python 3.12、NumPy 2.3・pandas 3、画面確認にはPlaywrightとChrome。ブラウザーは検証HTMLだけを file URL で読む。ゲームの起動やユーザーの保存領域は不要。既存の tests/audit35、stage4、stage4a-audit、stage4b、stage4c のコード・照合表が必要。

## 実行順

バックアップ下の同名jsonlがあればpoolは処理済みと見なす。新しい検証には空の backups/stage4d-audit か別のクリーンな作業コピーを使う。既存ファイルを消す必要はない。パーツ数を変えるとCPUの実行条件が変わるので固定する。並列数JOBSは変更可。powershell の子から python が見える環境で実行する。

```powershell
git status -sb
git rev-parse HEAD
Import-Csv docs/stage4d-audit/hashes.csv | ForEach-Object { if ((Get-FileHash -LiteralPath $_.file).Hash -ne $_.Hash) {throw $_.file} }
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
$env:JOBS='6'
$dir='tests/stage4d-audit'
node "$dir/run.js" pool base:A:3 repeat:A:2 fine native train:A:4 refine:A:3 take
node "$dir/targets.js"
node "$dir/run.js" pool noise:R0,R1,R2,R3,R4,R5,R6,R7,R8 flight:A:2 detail scatter:R0,R1,R2,R3,R4,R5,R6,R7,R8
node "$dir/run.js" pool screen:A,B1,B2,B3,C,D1,D2,D3,D4,E1a,E1b,E2a,E2b,E3a,E3b,E4a,E4b,E5a,E5b,E6a,E6b,E7a,E7b,E2bc,E2bh,P0,P1,P2,P3,P4,P5,P6,P7,P8,P9,P10 path:P0,P1,P2,P3,P4,P5,P6,P7,P8,P9,P10 small:A,B1,B2,B3,C,D1,D2,D3,D4,E1a,E1b,E2a,E2b,E3a,E3b,E4a,E4b,E5a,E5b,E6a,E6b,E7a,E7b,E2bc,E2bh
node "$dir/run.js" pool main:A,B3,C,D3,E2b,R5,R6,E2b_R5,E2b_R6 speed:A,B3,C,D3,E2b human:A,B3,C,D3,E2b,R5,R6,E2b_R5,E2b_R6
node "$dir/run.js" pool error:A,E2b,E2b_R5:2 extra:A,E2b,R5,E2b_R5 outside:A,E2b,E2bh,E2bs,E2bc
node "$dir/run.js" pool games:A:6 aligned:A:4 games:B3,C,D3,E2b,R5,R6,E2b_R5,E2b_R6:4 fresh:A,E2b,R5,E2b_R5:4 roster:A,E2b:2
node "$dir/run.js" pool craft:A,E2b
node "$dir/run.js" pool exact:A,B3,C,D3,E2b,E2b_R5,E2bs,E2bs_R5 verifyFresh:A prior:A,E2b,E2b_R5,E2bs,E2bs_R5
python "$dir/data.py"
python "$dir/compare.py"
python "$dir/compare.py" flight
python "$dir/league.py"
python "$dir/craft.py"
python "$dir/diagnose.py"
python "$dir/supplement.py"
python "$dir/checks.py"
python "$dir/visual.py"
node "$dir/browser.js"
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
git status -sb
```

実行時はNodeの依存検索先にPlaywrightを含む環境を使用。Chromeの場所が通常と異なる場合のみ CHROME_PATH に実行ファイルを指定。HTMLは出力先 docs/stage4d-audit のものを開く。tests 内はデータ埋め込み前のテンプレート。生ログはGit管理外。inventory.csv のworkerSecondsは処理別に記録した子プロセスの経過秒の和であり、並列時の実時間と異なる。8論理CPUの今回の実行ではシミュレーションと分析を並行し数十分。試験専用のファイルだけ生成する。

## 入力と乱数

- plans.js が全条件の定義。単球seedは (2654435761×(j+1)+系列値) mod 2³²。base 201810、train 63190、refine 8761930、screen 64122、path 489333、main 942021、speed 99901、outside 5294087。17コースの整数符号は内負、外正。100未満は%で、9975は.025球内、10250/10500/11000は.25/.5/1球外。pos の配列は左右・前後の比と座標誤差。3/3等はミート/パワー。入力の最適化はAのみで凍結。
- repeat/flight 770674、fine/detail 1048312、noise/scatter 944456。投球201784を固定、resolveSwingResultでLCGを分ける。前者は解決直後、後者はbuildBattedBall後に守備用82944へ戻す。flight/detail/scatter が本文採用系列。R0〜8では元の乱数式を評価した後で寄与を縮小。結果による分岐変更と、横0で符号を追加抽選する場合は消費がずれ得る。
- 時刻誤差errorは642400、予測humanは8915、再確認extraは2111056からLCG（1664525、1013904223）とBox–Mullerを使用。同じ入力を全候補で再生。speedは基準球速×球種係数を整数化し、予想速度から予約した開始を使用する。pairは実投・予想・加減速符号・曲げ符号の順。
- CPUは3回制、5チーム、難易度1〜5、先攻交代。small 689500から10ペア、games/aligned/exact 357000から160ペア、prior 357160から160ペア、fresh/verifyFresh 920710から160ペア、roster 463100から60ペア。exact/prior/verifyFreshは連続、gamesはAをalignedの80試合×4で統一、freshも4分割。最初の6分割のAは診断に限る。rosterは各20試合、設定後にsetMatchupで初打者も揃えた。旧clubsの起動直後に先頭1打者が既定値になる試走を除外。craftは最後の20試合と同一シードで球速131・球威6・制球10・変化9の技巧派を追加確認。roster最終群は球速125・球威3・制球3・変化3という旧試験の弱投手構成で、高制球の技巧派とは分けて解釈する。
- methods.js のみで文字列をメモリ上差し替え。Aは無変換。Pは片側30msの直接経路。E末尾aはT補間、bは発動度補間。bの後にc固定、h .5球、s .2球で減衰、指定なし1球。角度の符号を打席で反転するため、右の左方向と左の右方向が負。詳細式は報告書2〜5、10、15〜22章。

## 集計の読み方

単球はN投、sw振、contact接触、miss空振り、fairフェア、done記録済み、open未決着。H安打、tb塁打、HR本塁打、hardフェアかつQ≧.70。Swは全振、Fairはフェアで割る。okは方向一致も必要。weakはフェアゴロかつQ<.5、ordinaryはフェア飛球で130km/h未満の代理。v・angle・dist・btはフェアの速度・仰角・距離・時間。degreeは方向角、bin−4〜4はファウルを両端とする9帯。nQ、nGradeはQと評価点の有効件数。未定義は空欄。execution.csvの各ランクは件数。Gは時間係数、boostは実際に補正量が正の割合。P列のtは元の接触スコアで、変更項だけが別の値を参照する。

CPUのleague.csvはvが方式でvelocityが速度。打率・長打率は公式打数、出塁率は犠飛を含む分母、k/bb/hbpは打席、whiff/foulSw/hardSwは全振、foulは接触、strongはQ算出球、arcはフェア、boostは評価対象。ofRateは最終担当がL/C/Rのライナーで安打の割合。shutは合計0、oneShutは片側以上0、bigは5点差以上、comebackは途中で負けていた側の勝ち。secondsはゲーム内60Hz換算。各入力の比較はpaired.csv、試合の差はintervals.csv。検定の多重性は補正していない。将来の正式調整には新しいホールドアウトを使う。

