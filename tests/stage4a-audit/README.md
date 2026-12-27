# 第4-A.5の再現

[レポート](../../BATTING-STAGE4A-AUDIT.md) と [18図](../../docs/stage4a-audit/index.html) は再計算せずに閲覧できます。グラフは HTML をローカルで開きます。外部配信、ゲームの起動やセーブ領域は不要です。

## 動作確認環境

Windows、Node 24.24.0、Python 3.12、NumPy 2.3.5、pandas 3.0.1。ブラウザー自動確認だけは Playwright と Chrome が必要です。Python 3.12 が python コマンドで使える環境を想定します。作業フォルダー直下で PowerShell から実行します。5ワーカーで数十分程度、低速な環境は1時間以上を見込んでください。生ログ約730 MB、集計約20 MB、空き容量1 GB以上を推奨します。

ゲーム処理は tests/audit35/engine.js、tests/audit35/grid.js、tests/audit35/games.js、tests/stage4/metrics.py を再利用。試験用置換は Node の文字列上だけで実行します。ゲームファイルを上書きする手順はありません。バージョンは本レポート30章を参照してください。既存のファイルと読み込む文字列が違う場合は試験を中止する設計です。

## 全件実行

同名の新規検証ログ・集計・レポートは再生成されます。再現には同じ分割数を使います。ワーカー数は AUDIT_JOBS で調整できます。古い分割のログと混ぜないようにしてください。生ログは backups/stage4a-audit にあり、Gitに含めません。各行のコマンドが正常終了したことを確認して次へ進みます。

```powershell
$env:AUDIT_JOBS = '5'
$env:PYTHONUTF8 = '1'
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
node tests/stage4a-audit/run.js probe
node tests/stage4a-audit/run.js pool games
node tests/stage4a-audit/run.js pool search:5 repeat:4 wide:2
node tests/stage4a-audit/choose.js pool
node tests/stage4a-audit/run.js pool rank:6 zero:1
node tests/stage4a-audit/choose.js
node tests/stage4a-audit/run.js pool test:8 abilities:6 central:2 other:1
node tests/stage4a-audit/run.js pool window:4 timing:5 shift:2 guess:2 model:4 speed:3
node tests/stage4a-audit/run.js pool robust:5 tolerance:5
python tests/stage4a-audit/stats5.py zero repeat projection league batch
python tests/stage4a-audit/summarize.py window evaluate human totals
python tests/stage4a-audit/extra.py
python tests/stage4a-audit/charts.py
python tests/stage4a-audit/report.py
python tests/stage4a-audit/verify.py
node tests/stage4a-audit/browser.js
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
git diff --exit-code HEAD
```

browser.js はローカル図表のみを新規ヘッドレス Chrome で読みます。playwright が別環境にある場合は NODE_PATH をその node_modules に設定します。任意の目視確認画像は backups/stage4a-audit/view.png に保存します。実行環境の例では Python と NODE_PATH にそれぞれ以下を使いました。

```powershell
$runtime = "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies"
$env:NODE_PATH = "$runtime/node/node_modules"
& "$runtime/python/python.exe" tests/stage4a-audit/verify.py
```

verify.py は開始時の45ファイルを保存した start.json、別環境でそれがなければ配布済み verification.json の before を使います。改行変換でもハッシュは変わります。開始時点と異なる版で再評価するときは元の照合結果を保存し、新しい実験として扱ってください。レポートの文章、試行総数や整合性検査の期待値はこの実験専用です。条件変更後の機械的な流用はできません。前回のCPU試合ごとの照合のみ、ローカルに残した backups/stage4/base と final の live*.jsonl が必要です。旧ログがない場合はこの比較を省き、元の照合表を保持します。

## 乱数・入力

- plans.js の seeds は32ビットLCG。初期値に1664525を掛け1013904223を加えた最初の更新値から利用。探索57133、前回再現18031477、新規確認792356、再確認100495。新規確認の最初の200を100ずつ分け、robust には独立の100個を使います。重点能力の104シードは新規確認の添字100～203で、他試験と一部共有します。仮想誤差は試行番号で固定した正規乱数です。CPUは tests/audit35/games.js の357000＋対戦組番号、偶数と奇数で先攻を反転。区間推定は4501、4517です。
- 係数は整数百分率で管理します。固定と再探索の同一条件は tags と copies を使い、同じ結果を別の独立投球として数えません。旧入力は docs/stage4/best-final.csv、照合先は hold-final.csv です。
- i は負が内角、正が外角。絶対値が100未満は断面%、他は境界からの球数×1000＋10000です。posの配列はベース側、捕手側への端指定（反対は負）、その後の微調整x,yです。時刻は投球開始時の到達予測に対する相対msです。
- 最小事例の再現は配布済み plans.json があれば test:8 と extra.py 用各入力を使います。1件だけ確認するには下の例で第13章の既存条件に絞れます。元の大きな試験ログは上書きしません。

```powershell
node tests/stage4a-audit/run.js example
Get-Content -Encoding UTF8 backups/stage4a-audit/example0.jsonl
```

## 表の読み方

|ファイル|内容|
|---|---|
|runs / account|生ログ別件数と全試行の整合性。probe と example は説明用で対象外|
|course-check / scan / fixed / wide|見送り対照、粗探索、標準打者の広域入力、位置・時刻別|
|repeat / old-* / repeat5-*|旧試験再現と走力分離後。-ci は各コースから中央を引いた差の区間|
|policies / by-batter / plans.json|固定2方式と再探索3目的、選択した位置・時刻|
|best / best-* / confirm0,1|現行品質重視。-points は分布図、-stats は変数別分布、-matched は共通層、-directions は物理方向、-spray は打者基準、-defense は担当野手別|
|independent* / offsets / widths / window*|独立再確認、位置・時刻感度、成功幅|
|perfect* / center-* / depth*|中央失投。95等はタイミング・芯・黄ゾーンの各下限を百分率で表示|
|matrix* / meet* / power* / focus* / tolerance*|能力100組、1軸比較、重点14組、接触可能範囲|
|timing / shift / guess / model* / speed / pace / curves|入力誤差、読み、速度と変化球。model-standard が標準打者|
|league / league-ci / levels / scores|試合、対現行の差、難易度、得点分布|
|future / mastery / gate-*|時間幅変更の推定、精密接触、補正条件別|

CSV はUTF-8 BOM付き。pitch=試行数、sw=受理、contact=接触、settled=確定フェア、nq=品質算出数。末尾 _sw / _settled / _fair / _contact は分母です。空欄は未定義または未観測です。弾道、方向、野手などで先に絞った表の件数はその部分集合です。点群の field は担当、catch は空中捕球、mapX/Y は表示点、fx/fy は処理点、lx/ly は最初のバウンドまたは目標、ox/oy は打球の発生位置です。詳細な解釈と制約はレポートを参照してください。

