# 第4-C 事前検証の再現手順

[報告書](../../BATTING-STAGE4C-AUDIT.md) ／ [グラフ](../../docs/stage4c-audit/index.html) ／ [接触解析](../../docs/stage4c-audit/contact.html)

第4-B完了版 b1a340a50f64b524f28713f48789070684ff6c5c と本検証の追加ファイルが対象。HTMLはフォルダーのままローカルで開ける。ネット接続・ゲーム起動は不要。個人セーブにはアクセスしない。

## 実行

ルートで PowerShell、Node.js 24.24.0、Python 3.12.14、pandas 3.0.1、NumPy 2.3.5を使用。表示試験のみ Playwright と Chrome を使う。下の python は環境に応じPython実行ファイルを指定する。今回の環境は `$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe`。生ログは Git 対象外の backups/stage4c-audit/ に約1GBを見込む。集計と画面を確認するだけなら再実行は不要。

```powershell
git status -sb
git rev-parse HEAD
Get-ChildItem -File *.js,*.css,*.html,*.json,*.csv | Sort-Object Name | Get-FileHash
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1

$env:AUDIT_JOBS=5
$run='tests/stage4c-audit/run.js'
$py='python'
$v='A,C,D1,D235,D335,E'
node $run pool A:geo:3 A:fine A:clock A:frame A:coarse
& $py tests/stage4c-audit/geometry.py
node $run A example
& $py tests/stage4c-audit/contact.py
& $py tests/stage4c-audit/details.py

node $run pool A,stock,B,E,P1,P2,P3,P4,P5,P6,P7,P10,physical,C25,C,C75,med,mean,max,E0,E1:paths V0,V10,V20,V30,V35,V40,V45,V50,V60,V70,V80,V90,V100:virtual A,E:control
node $run pool A,C,E,D1,D225,D235,D245,D255,D325,D335,D345,D355:pilot
& $py tests/stage4c-audit/tables.py paths

node $run pool "${v}:hold" "${v}:search" "${v}:sweep" "${v}:matrix"
node tests/stage4c-audit/choose.js
node $run pool "${v}:check" "${v}:fresh"
& $py tests/stage4c-audit/details.py
& $py tests/stage4c-audit/tables.py singles

node $run pool "${v}:games" "${v}:clubs" A,C,D1,E:freshcpu P1,P2,P3,P4,P5,P6,P10,physical,med,mean,max,C75:small
& $py tests/stage4c-audit/league.py
& $py tests/stage4c-audit/charts.py
node tests/stage4c-audit/browser.js
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
git diff --exit-code
git diff --cached --exit-code
```

ブラウザー試験は Playwright のある node_modules を NODE_PATH に、必要なら Chrome 本体を CHROME_PATH に指定。標準は C:/Program Files/Google/Chrome/Application/chrome.exe。テスト専用の file URL のみを隔離ブラウザーで開く。ルートのゲームHTMLは開かない。末尾のハッシュ確認とファイル数・主要成績の照合は `& $py tests/stage4c-audit/verify.py`。

run.js は完了後に .tmp から .jsonl に変名する。中断した仕事だけ再実行できる。例は `node $run D235 check`。geo は3分割固定で `node $run A geo 1 3` が中央の分割。シードや分割数が違う旧ログを混在させない。テストからゲームへの参照は一方向。既存テストの実行ファイルは編集しない。

## データと設計

- tests/audit35/engine.js の独立DOM・乱数・保存領域を使用。現行 script.js を読んで methods.js が文字列上で変更する。置換対象が一意でない場合は停止する。grid.js は既存解析の runTrial を試験内で呼び、守備決着まで記録。tests/stage4a-audit/grid.js の位置指定、docs/stage4b/D16-plans.json の入力、tests/stage4b/league.js と tests/audit35/games.js の試合進行、tests/stage4/metrics.py の公式集計を再利用した。
- plans.js が入力を決定。単球は指定シードの32bit LCG（1664525、1013904223）。幾何は963111からの先頭、経路と予備は同系列の添字4から、再探索は20・21。中央本試験は72117801から300個、第4-Bの48ms再現は4482110から12個。速度・能力・誤差は927100から。独立入力は (26711111+2654435761×i) mod 2^32。独立中央はi=0〜159、追加粗刻みは200〜399、17コース評価は410以降。異なる群を合計して独立標本とは扱わない。
- 1球ごとに同じ投手 shohei・打者 otani を母体に試験オブジェクト上の能力と左右を設定。大花火、通常強振、走力5、原則145km/h、5ms更新。狙いは本塁中心±47.7572469×割合、端は±(52.3393134+球直径×差)。幾何・更新・描画の予備格子だけ割合にも52.3393134を使う。i の負は内、正は外、9975は端から.025球内、10250/10500/11000は.25/.50/1球外。端の名称は入力の分類で、見逃し判定を各球ごとに再推定していない。
- 実採用サンプルは1更新内の最小距離。entryD は最初の到達サンプル、firstD は初回到達更新の最短点、peak は有効スイング期間における1msごとの仮想幾何最大、reachable はさらに到達式を満たした最大。contact.html は軌跡を内蔵。表示の0 msは採用時。先の球を試合判定に利用しない。接触前後は外挿で、初回更新へのジャンプは1ms丸め。保存した時系列を使うため全パラメータの任意組み合わせは扱わない。
- 方式IDはA現行、B表示想定、C50%残し、D1品質除去、D235/D335はD2/D3の境界.35、E完全除去。D2/D3はQ算出後の物理用入力だけ減衰。P0=A、P7=D1、P8は表示側A・物理側Eの対応合成、P9=E。physical は持ち上げと角度の直接項を除去。P6 は speed.js に複製した関数で乱数を分岐させ同じ品質乱数を流用。CPU試験中にプロファイル生成の消費数が変わる事例を検出し、同一LCG状態からの複製で再試験した。V群・max・med・meanは実際の幾何Dと代入値を区別する。比較式は報告書14〜25章参照。
- choose.js はQ＋.12×塁打の2試行合計が最大の操作を保存する。ファウル・空振りは0。固定入力は全方式共通。誤差群は方式別に選んだ位置・時刻を中心にBox–Muller法で入力をずらした。読み違いでは反対側、中央なら外90%の操作を使う。全能力格子は位置・時刻固定の別標本。
- CPU基準357000、別系列920710、代表編成463100に先後ペア番号を加算し、難易度は1〜5を循環。3回制で既存5プリセットを使用。1試合180,000 tick超過で異常終了。公式スナップショットと終了時得点を照合。small のA/C/D1/D2/D3/Eは本試験の先頭40試合の再集計。試合時間は物理tick/60。セーブや通算には書き込まない。

## 主な出力

|ファイル|内容|
|---|---|
|geometry-*.csv、extent、entry、depth-hist、physics、frame、replay|幾何・更新間隔・採用前後。size は入力、count はD計測数|
|correlations、operations、changes、tradeoff、pace-depth|相関・入力差とトレードオフ。相関は定数列なら空欄|
|identity、paths、virtual、switches、pilot|同一性と単独変更・仮想感度・閾値比較|
|hold、fresh、check、course、lineup、pace、timing、matrix|打者とコース。group=fixed/opt/15/30/45/wrong。M=ミート、P=パワー|
|fixed-*、realistic-*|共通入力と誤差込み。part=明確な根元、内移行、芯中央、芯端、外移行、明確な先端。grazeの分類は重複可|
|league、league-ci、league-level、scores|公式成績・シード単位の区間・難易度・合計得点分布|
|hashes.csv|開始前後のSHA-256。開始時の原本はbackups/stage4c-audit/before.csv|

単球の n は行数、sw は実際に振った数、hitContact は接触、fair は最終非ファウルの接触、settled は公式決着、unresolved は差。末尾Swは振数分母、Fairはフェア分母、strongはフェアかつQ≥.70。qは算出済みの評価Q、nQは件数、energyは物理に渡した値。速度v、角度angle、飛距離dist、高さh、飛行時間bt、弾種・捕球率はフェアの有効値。weakは90未満、hardは120以上、barは150以上、highFlyは35度以上の飛球。新方式の eligible は抽選対象、arc は採用数、used は最終フェアかつ採用、newGate=arc/eligible、newFair=used/fair、weightは対象内の平均適用度。該当分母なしは欠測。表の0件と空欄は区別する。

試合の bat/obp/slg/ops は公式記録から算出。q は結果プロファイルの統合品質、preQ は補正前の評価Q。k/bb/hbpは打席分母、missは振数、foulは接触、strongは結果Q計測件数、strongFairはフェア分母。oneShut は片方以上無得点、shut は両軍無得点、close は1点差、large は5点差以上、reversal は最後に勝った側が途中でビハインド。infieldHit は内野担当の単打、ifCatch/ofCatch は送球アウトを除く捕球記録。外野の余裕秒は着地までの時間から捕球半径を考慮した必要移動秒数を引いた代理値。実際の連続衝突判定とは区別する。
