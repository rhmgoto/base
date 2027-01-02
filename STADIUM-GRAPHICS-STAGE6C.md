# 第6-C　球場グラフィック検証

[実画面ギャラリー](docs/stage6c/index.html)　画像を押すと原寸で表示。下部で港の経過秒数を切り替えられます。

|場面|改修前|改修後|
|---|---|---|
|ベイサイド 投打|[画像](docs/stage6c/before/bayside-duel.jpg)|[画像](docs/stage6c/after/bayside-duel.jpg)|
|ベイサイド 外野|[画像](docs/stage6c/before/bayside-outfield.jpg)|[画像](docs/stage6c/after/bayside-outfield.jpg)|
|グランドパレス 投打|[画像](docs/stage6c/before/palace-duel.jpg)|[画像](docs/stage6c/after/palace-duel.jpg)|
|グランドパレス 外野|[画像](docs/stage6c/before/palace-outfield.jpg)|[画像](docs/stage6c/after/palace-outfield.jpg)|

## 1〜3　従来方式と素材

従来は対決背景に色フィルターと縞を重ね、守備では芝に多角形を反復描画。プールの反射、植栽、船の一部も単純な図形だった。両球場の固定背景と動く物を分離したまま、素材の合成とカメラ内の転送を共通化した。

assets/stadiums/detail/ の day.png、night.png、port.png、pool.png は提供画像の原本計14,368,939バイト。新規の芝・土・水面のパターン、観客・艇の小画像は実行時に作る。画像全体を試合画面には貼らず、背景部分のみを参照する。

## 4〜7　グラウンド

昼は黄緑の天然芝、夜は深緑の人工芝。半透明の縁を持つ断片を角度と位置をずらして重ね、縞と菱形の描画を削除。土は昼夜別の砂粒に対決画面の既存の足跡を合成。守備時はマウンドに整備跡と陰影、塁に厚みと影、打席の線にかすれを追加。ファウルラインは既存座標を使用。トラックの境界に凹凸、壁に継ぎ目と陰影、レンガに質感を加えた。観客は位置・大きさをずらし、実景の人物と従来の動く人物を併用。

## 8〜12　港

海面の素材に波と反射を合成。沖から貨物船、客船、遊覧船、ヨット、モーターボート、手こぎ艇を別の速度・位相で移動。モーター艇は約60秒周期。過去の航路から泡の位置を再計算し、画面外の艇の描画を省略。gameNow に基づくため投打画面や攻守交代でリセットされず、一時停止中は停止。時刻ごとの確認画像は同じ試合で描画時刻を指定したもの。

[0秒](docs/stage6c/after/bayside-fleet0.jpg)　[30秒](docs/stage6c/after/bayside-fleet30.jpg)　[60秒](docs/stage6c/after/bayside-fleet60.jpg)　[120秒](docs/stage6c/after/bayside-fleet120.jpg)　[180秒](docs/stage6c/after/bayside-fleet180.jpg)　[300秒](docs/stage6c/after/bayside-fleet300.jpg)

着水時は水柱、泡、波紋に明るい水面を追加。近い順に最大5艇が反応し、岸や隣艇との距離を制限する。最寄り艇が届けば球を掲げる。[着水](docs/stage6c/after/bayside-sea.jpg)・[回収](docs/stage6c/after/bayside-recovery.jpg)。短縮演出や遠い着水では回収を保証しない。

## 13〜17　ホテルとカメラ

客室の明滅、渡り廊下の歩行者、噴水の光、プールの落水と反射、泳ぐ人物、テラスの照明と客を追加・更新。試作で反射の繰り返しが目立ったため、反射を分散し植栽の円形描画を置換。カメラ倍率・追跡と固定背景の縮尺は維持し、表示部分だけを余白付きで転送。

## 18　性能

Windows・ヘッドレスChrome、1500×1050。演出中の同じ守備状態で旧版 e4c3e64 の背景描画と新版を切り替え、各6フレームの準備後に60回の画面更新を計測。通常プレイや実機の平均値ではない。

|球場|旧 ms / fps|新 ms / fps|新 draw 中央値 / 95%点 ms|新 読込秒|JSヒープ 試合中→モード再開始後 MB|
|---|---:|---:|---:|---:|---:|
|ベイサイド|59.85 / 16.7|56.91 / 17.6|0.7 / 1.4|2.26|12.9→26.3|
|グランドパレス|36.74 / 27.2|37.56 / 26.6|0.6 / 1.2|2.03|13.8→25.5|

draw は各1768、2892回の命令発行時間。初回読込はページ遷移から必要素材の準備まで。ヒープは旧描画コードや検証用画像も含み、GC未固定、GPUメモリを含まない。旧版の読込とメモリは未計測。

## 19〜20　回帰確認

- node tests/bayside.js、node tests/palace.js、node tests/smoke.js 成功。音声自動再生拒否の模擬ログあり。
- node tests/bayside-series.js bayside 5 G と palace 5 D。保存済みの同じシードの各5試合と投球数・プレー・得点・勝者・経過刻みのハッシュが全一致。描画による試合乱数消費なし。
- Chromeで両球場の1人用、2人用、観戦、打撃・投球練習、ホームラン競争の開始と描画、停止・再開、モード再開始を確認。内野、外野5方向、フェンス直撃、海、プール、テラス、バルコニー、ホテル、噴水、スクリーン、HR演出、終了画面を撮影。ブラウザー例外なし。

## 21〜22　再現

index.html で stadium-detail.js を読み込み、Detail.material / duel / panel / blit を共用。bayside-stadium.js の fieldPaint / boats / kayak / flight、palace.js の build / lights を更新。素材は上記4ファイルを置いた状態で起動すると自動合成。Playwright と Chrome を用意し node tests/visual-detail.js で再撮影。起動チェックはスクリプト内で実施。比較測定は改修前のHEADで環境変数 COMPARE_GRAPHICS=1 を指定。

## 23　限界

拡大時の人物や建物の一部に素材の反復・粗さが残る。船の全航路の重なり、実機での長時間連続観戦、サヨナラ・交代・スキップ・再試合ボタン・球場再選択の一連の手操作、全球場の目視回帰は未確認。低速環境では港の表示負荷に注意。
