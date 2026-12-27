# 第4段階準備・第4-A　検証手順

プロジェクト直下で実行する。Node 24、Python 3.12、NumPy 2.3.5、pandas 3.0.1で検証。ブラウザー試験には Playwright と Chrome が必要。旧版は git の 0cc5c45 から読む。作業ツリーやセーブを巻き戻さない。既存の tests/audit35 を読み込み、試験専用の差分をメモリ上で適用する。旧試験を直接実行する必要はない。

## 短いテスト

```powershell
node tests/stage4/records.js
node tests/stage4/archive.js
node tests/stage4/compare.js
node tests/batting-analyzer.js
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
```

records は守備処理の決着状態から30例を比較。archive はケース30をメモリ上の通算ストアへ保存して再読込する。compare は投球開始後の幾何と比較機能の副作用を照合する。バット座標の比較前に投球半径を同じ条件に揃える。

## 全測定の再現

生ログは backups/stage4 配下、集計は docs/stage4 配下に書き込む。空き容量は数GBを見込む。各コマンドの正常終了を確認してから次へ進む。集計は全行を読み込むため途中のファイルは使わない。並列数は環境変数 STAGE4_JOBS で変更可能。下記の python は NumPy と pandas が利用できる実行ファイルを指定する。

```powershell
function Invoke-BattingAuditBatch([string[]]$jobs) {
    node tests/stage4/batch.js @jobs
    if ($LASTEXITCODE -ne 0) { throw "打撃検証が中断しました" }
}
foreach ($s in 'old','base','final') {
    $jobs = @(0..3 | ForEach-Object { "$s games live$_ 80 $($_ * 80)" })
    if ($s -ne 'final') { $jobs += "$s grid runner 0 300" }
    if ($s -ne 'old') {
        $jobs += @(0..4 | ForEach-Object { "$s grid scan $_ $($_ + 1)" })
        $jobs += @("$s grid virtual 0 6","$s grid out","$s grid verify","$s grid pitch 0 56","$s grid target 0 48","$s games policy 192 0 policy","$s games check 100 320")
    }
    Invoke-BattingAuditBatch $jobs
}
foreach ($s in 'B','C','D','E','F') {
    Invoke-BattingAuditBatch @("$s grid virtual 0 6","$s grid out","$s games sample 24 0")
}
python tests/stage4/metrics.py base final
Invoke-BattingAuditBatch @("base grid hold","final grid hold")
python tests/stage4/metrics.py games variants policy
python tests/stage4/extra.py
python tests/stage4/candidates.py
python tests/stage4/report.py
```

旧320試合の生ログを省略した場合だけ、旧版の backups/audit35/live*.jsonl を読み取る。探索中に比較した広い案、中央側を制限した案、さらに狭い案はそれぞれ wide、medium、tight。各方式で上の live0〜3 を実行すると再現できる。採用判断や質問への回答文は今回の実測に合わせて記述したため、別バージョンで再利用するときは本文も見直す。

## ブラウザー

```powershell
node tests/stage4/browser.js
node tests/stage4/visual.js batting-analyzer
node tests/stage4/visual.js sweet-spot
```

各スクリプトは内部で powershell -ExecutionPolicy Bypass -File tools/open-game.ps1 -NoOpen を実行する。Game ready を確認してから http://127.0.0.1:8766/ を独立したヘッドレス Chrome で開く。既存のゲームタブには触れない。browser.js は比較・結果の画像とJSONを保存し、生成済みなら12図の切替も検査する。visual.js は既存試験の出力先だけを今回専用に替える。

## 集計の読み方

- [記録](../../BATTING-RECORDS-AUDIT.md) の before / after は番号で対応する。runner が走力別。league、levels、margins、ci は通常対戦、additional は未使用100試合。policies は全条件、tactics は軸別の合算。試験配球とCPUの通常対戦を混ぜない。
- [打撃](../../BATTING-STAGE4A.md) の base と final は記録修正後の第3段階と採用版。scan、position、segment、operation は探索。best はフェアQの平均が最大の位置・時刻。hold、hand、hold-type、steps、hold-ci は別シード。validation は旧探索条件を固定。pitch、speed、target は球種・速度・打ち分け。precise と mastery は良好な芯と時刻の群、feedback は表示総合別。
- candidates、candidate-lanes は候補比較。outside は追加走査。コース番号は0が中央、1〜12が外、13〜24が内。各側で25、50、75、90%、次に実境界から−.25、−.025、＋.25、＋.5、＋.75、＋1、＋1.5、＋2球。virtual と target の際は旧断面の位置を使う。表中の6＝外際、18＝内際。
- qms は選択位置で一度以上フェアかつQ≧.70の時刻数×10 ms、repeatms は2回以上。outside の qms は5タイプ×左右で平均。pass70 は品質算出件数に対する割合。utility はミスとファウルを0にした入力当たりの品質。ab は投球単位の走査では決着フェア件数。試合では公式打数。
- [12図](../../docs/stage4/index.html) は単体で閲覧できる。plots.json は図の数値。ヒートマップは選択欄で第3と第4-Aを切り替える。

