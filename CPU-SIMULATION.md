# CPU対戦の再実行

[完成版の勝負判断・設定値・再測定と実行手順](CPU-TACTICS.md) を参照。以下は前版の検証記録。

リポジトリのルートで PowerShell と Node.js を使う。外部パッケージは不要。試合は [audit-harness.js](tests/audit-harness.js) で本体の `script.js`、`cpu-strategy.js`、`cpu-ai.js` を読み込み、`startGame("watch")` から通常の `update(1000/60)` を試合終了まで呼ぶ。DOM、音声、描画、実時計の待ち時間を置き換える。得点、交代、接触、守備、物理と走塁を試験専用の確率で代用していない。

## 第8弾の再現

```powershell
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
node tests/tactics-series.js 1000 5 820000 3
node tests/tactics-report-stats.js
node tests/visual-tactics.js
```

戦術別の試験と個人別の戦術分析はスモークテストに含まれる。[対戦スクリプト](tests/tactics-series.js) は成績とPPも有効にする。比較元は第8弾着手直前のゲーム一式を別のフォルダーに置き、その絶対パスを環境変数 `AUDIT_ROOT` に指定して実行する。現行版では同変数を解除する。作業フォルダーを巻き戻す必要はない。指定値は試合数、並列数、開始シード、規定回数の順。両版とも同じ並列数にする。ワーカーが試合間で再利用する編成画面の状態も揃えるため。対戦結果の比較は [before.json](docs/tactics-data/before.json) と [after.json](docs/tactics-data/after.json) を読み取る。再測定では両ファイルを同じ条件で揃えてから集計する。

画面検査だけは Playwright と Chrome が必要。起動スクリプトの応答と配信ファイルを検査したあと 8766 のゲームに接続し、隔離したブラウザーで実行する。通常の出力先は `backups/quality-1/tactics`。資料更新時だけ `--publish` で `docs/tactics` に保存する。ユーザーの試合記録には書き込まない。

## まず動作を調べる

```powershell
powershell -ExecutionPolicy Bypass -File tests/run-smoke.ps1
node tests/cpu-ai.js
node tests/cpu-difficulty.js
node tests/cpu-series.js games=5 seed=2312 rows=1
node tests/audit-random.js 10000 41000
```

`cpu-ai.js` の単独試験は18パターンの学習による回数差と境界の検査。`audit-random.js` は一打球からプレー終了までの試験。どちらも対戦の試合数には入れない。

## 比較用の試合と集計

以下は [CPU-BALANCE.md](CPU-BALANCE.md) の条件。結果用に新しいフォルダーを作る。進捗は標準エラー、結果のJSONは標準出力に分けている。一部の PowerShell では進捗文字列が赤く表示されるので終了コードも確認する。

```powershell
$out = Join-Path 'backups' ('cpu-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $out -Force | Out-Null
node tests/cpu-series.js games=100 seed=2312 rows=1 costs=1 > "$out/standard.json"
node tests/cpu-series.js games=100 seed=2312 rows=1 learn=off > "$out/no-learning.json"
node tests/cpu-matrix.js levels 200 8200 > "$out/levels.json"
node tests/cpu-series.js games=400 seed=8400 teamA=dodgers teamB=dodgers order=swap a=3 b=4 > "$out/extra.json"
node tests/cpu-matrix.js ability 100 12000 > "$out/ability.json"
node tests/cpu-matrix.js style 40 17000 > "$out/style.json"
node tests/cpu-series.js games=100 seed=37000 teamA=tigers teamB=tigers order=swap benchB=alvarez,shuto,okamoto costs=1 > "$out/bench.json"
foreach ($n in 1,2,5,9) {
  node tests/cpu-series.js games=10 seed=11000 order=swap "innings=$n" > "$out/innings-$n.json"
}
foreach ($park in 'hyperOcean','riverside','spaceStadium','nextDome') {
  node tests/cpu-series.js games=12 seed=23900 order=swap teamA=samurai teamB=allstar "park=$park" > "$out/$park.json"
}
node tests/cpu-report.js "$out/standard.json" "$out/levels.json" "$out/extra.json"
$files = (Get-ChildItem -LiteralPath $out -Filter '*.json').FullName
node tests/cpu-report.js $files | Set-Content -Encoding utf8 "$out/summary.md"
```

比較表は複数の単独試験・一括試験のJSONを読み込める。勝率の区間はBの勝数と総試合数から計算するWilsonの95%区間。系列や異なる条件の勝率を無条件に合算しない。

第3弾直後の作業用コピーがある場合だけ、同じ計測器で旧版を再生できる。`backups` はローカル用でGitには含まれない。新しい環境で過去の結果を参照するときは[保存した比較表](CPU-BALANCE.md)を使う。

```powershell
$old = 'backups/quality-1/stage3'
if (Test-Path -LiteralPath "$old/script.js") {
  $previous = $env:AUDIT_ROOT
  try {
    $env:AUDIT_ROOT = $old
    node tests/cpu-series.js games=100 seed=2312 rows=1 costs=1 > "$out/previous.json"
  } finally {
    $env:AUDIT_ROOT = $previous
  }
  node tests/cpu-report.js "$out/previous.json" "$out/standard.json"
}
```

## 指定できる値

|引数|意味|
|---|---|
|`games`、`seed`|試合数と先頭シード。省略時は20、2312。試合ごとに1増加。32ビット線形合同法、乗数1664525、加数1013904223|
|`innings`、`park`|1・2・3・5・9回。球場は fireworks、hyperOcean、riverside、spaceStadium、nextDome|
|`teamA`、`teamB`|tigers、dodgers、samurai、allstar、dendos。既定はタイガースとドジャース|
|`a`、`b`|1～5。既定は2。旧版には反映されない|
|`order`|away はA先攻、home はB先攻、swap はAから試合ごとに交互。攻撃順を替えても成績のキー away はA、home はB|
|`learn`、`style`|両側に適用。learn=off で傾向による補正を止める。speed、contact、power、defense のいずれかで指定した特性を強める。省略時は編成から算出|
|`ratingA`、`ratingB`|例は `ratingA=run:4 ratingB=run:8`。power、meet、run、arm、infieldDefense、outfieldDefense、fastKmh、control、stuff、leftBreak、rightBreak、slowChange、stamina から一項目。各側の試合用先発野手または投手に適用|
|`benchA`、`benchB`|控えの選手IDをカンマ区切りで最大3人。重複、個人・合計コスト上限を検査。未指定なら元の編成|
|`rows=1`、`costs=1`|シード、先攻、両得点、終了までの更新数を plays に保存。costs は野手をコスト別に合算|

`cpu-matrix.js` の試合数は1組あたり。levels は6組、ability は9項目、style は4方針。最大4プロセスで別々に対戦し、出力の順番は固定。

## 統計の読み方

- `observed` は実際の先発・先頭打者とチーム費用、`counts` は両チームの勝数、引分、先攻・後攻勝数。勝率は総試合数で割る。shutout はどちらかが0点、comeback は一度でもリードされた側の勝利、margin1 は最終1点差。distribution は合計得点ごとの試合数、seconds は試合終了までの更新回数÷60の合計。マシンの処理時間とは異なる。
- `board` の打撃・走者・相手投手の投球、相手守備のプレーは攻撃チーム別。得点・交代回数はそのチーム自身のもの。`summary` の打率は安打÷打数、出塁率は（安打＋四球＋死球）÷（打数＋四球＋死球＋犠飛）、三振・四球は打席数で割る。単打は安打から長打を引く。盗塁は記録された成功÷企図。分母が0なら比率は null。
- 投球数、平均球速は投球終了時の記録。ストライク相当はストライク・ファウル・インプレーを全投球で割る。初球は0ボール0ストライク。連投は各守備チームの初球を除く直前の同タイプ。球種別被打率はその球で確定した安打÷打数。球種別空振り率は空振り÷スイング。体力50%未満と失投フラグを別々に記録。`pitchMap` の ms は推定本塁時刻とリリース時刻の差の合計で、早い接触時には予測値を含む。
- `calls` はカウント別の球数。`histogram` の横コースは投球終了時に本塁中心から20座標未満を中央とし、左右は画面基準。ゾーン外スイング率は本塁通過または投球終了時の範囲判定を使う近似。打球初速は20 km/h刻みで下端を表示する。
- 守備はファウル以外で守備に移った打球が母数。ゴロ、ライナー、それ以外の飛球に分ける。groundOut はプレーのアウトまたは打者走者アウトがある打球、flyCaught と linerCaught は捕球演出の空中捕球。捕球ミスと後逸・中継は1プレー1件。送球先は有効になった送球ごと。closeHome は本塁送球と既存走者の到着予想差が0.25秒以内。飛び込みは横方向の伸びた捕球と離れた位置での落球を、描画条件に合わせて各プレーの初回だけ数えた推定。
- 追加進塁は cpuStretch が付いた打者走者・既存走者を各プレー1人1件とし、最終到着・生還かつアウトでない走者を成功とする。runnerOut は打者走者を除く既存走者のアウト全体で、追加進塁死とは母数が異なる。tag はタッチアップを選んだ走者。一→三は三塁到着、二→本塁は得点フラグを集計する。

## 判断をブラウザーで確認する

```powershell
powershell -ExecutionPolicy Bypass -File tools/open-game.ps1 -NoOpen
```

`Game ready: http://127.0.0.1:8766/` を確認後、[ゲーム](http://127.0.0.1:8766/)か[CPU判断の検証](http://127.0.0.1:8766/tools/cpu-lab.html)を開く。後者は観戦専用で、両チームの強さ、シード、学習を選び「最初から」で反映する。停止、コマ送り、判断別の絞り込みが可能。項目を開くと実際に選んだときの評価値を読める。

配球は weight と goal、打撃は samples と remaining、swingChance と roll、送球は candidates 内の到着時刻・margin・評価値、進塁は receive−runner と required、起用は候補としきい値を確認する。送球の chance は判断に使う評価で、実測確率ではない。通常の試合画面に将来の選択や履歴は表示しない。
