from pathlib import Path
import pandas as pd, numpy as np,json
dst=Path("docs/stage4b")
def load(k):return pd.read_csv(dst/(k+'.csv'))
vs=['A','B','C','D','D13','D16']
main=vs[:4]+['D16']
ends=['A','D16']
def data(key,sel=vs):
    return pd.concat([load(v+'-'+key).assign(variant=v) for v in sel],ignore_index=True)
lines=[]
def add(s):lines.append(s.strip()+'\n')
def chapter(i,s):add('## '+str(i)+'．'+s)
def fmt(x):
    if pd.isna(x):return '—'
    if isinstance(x,(float,np.floating)):return f'{x:.3f}'
    return str(x)
def table(a,keys,labels):
    k=keys.split();h=labels.split()
    assert len(k)==len(h),(k,h)
    def row(items):return '| '+' | '.join(items)+' |'
    add('\n'.join([row(h),row(['---']*len(h))]+[row(map(fmt,t)) for t in a[k].itertuples(index=False,name=None)]))
per=data('perfect')
def bat(m,p):return per.query("M==@m & P==@p")
cpu=data('games')
runs=data('runs')
replay=load('hold')
old=data('baseline95')
fields=load('fielding')
club=data('clubs',ends)
fresh=data('fresh',['A','live'])
sumGames=int(cpu.games.sum()+club.games.sum()+load('D13-clubs').games.sum()+fresh.games.sum())
sumPitches=int(cpu.pitches.sum()+club.pitches.sum()+load('D13-clubs').pitches.sum()+fresh.pitches.sum())
n=int(runs.pitch.sum()+replay.pitch.sum())
add("""# SIMPLEST BASEBALL　打撃システム 第4-B段階
**打球角度と弾道の再設計　｜　採用 D16（D案の調整版）**

[20図と実測軌道を見る](docs/stage4b/index.html)　·　[再現方法](tests/stage4b/README.md)　·　[前回の監査](BATTING-STAGE4A-AUDIT.md)　·　[集計フォルダー](docs/stage4b/)

**同じ入力の再現**では、標準打者の安打/振が .288 → .450、巧打者は .190 → .496。両者の飛球100%は解消した。**試合**では320試合の打率が .334 → .345、長打率が .512 → .528。改善の代償として、基準チームの打率・長打率は参考上限を超えた。""")
chapter(1,'改修目的')
add('正確に打ったときに標準打者でも外野の前に運べること、巧打者の低い弾道、中距離打者の二塁打、強打者の柵越えを両立させる。安打や本塁打の確率は指定せず、野手の位置を見て避ける処理や結果の引き直しも入れていない。変更範囲は第4-Bまで。')
chapter(2,'開始時の処理と比較基準')
add("""main、42008cc8cb597ae483667e338aa6f74841455522。開始時の git status -sb は `## main...origin/main`、作業ツリーに差分なし。旧ソースのコピーと開始時のテスト成功ログは backups/stage4b。Gitの同コミットから復元可能。既存の第3.5段階・記録検証・第4-A・第4-A.5の検証系を再利用。

1. 投球と移動 → checkSwingContact で最初の有効接触 → getSwingReach → buildContactProfile。三領域・黄ゾーン・タイミング・深さから初期評価を得る。
2. resolveSwingResult → decideHitResult → decideHitResultFromBattedProfile → buildBattedBallProfile で方向、初速指標、仮角度。先行ファウル・バントは別経路。
3. getContactFeedbackScore → decideUnifiedBattedBallResult が公式Q、持ち上げ、ファウル、種類を決める。promoteLiftedContactResult、左右・方向とフェア判定を経て finishPitch へ。
4. buildBattedBall で方向・深さ・高さ・時間・壁判定 → 守備座標・捕球・送球・走塁 → 打席確定・GameRecords・PP。打球生成時の kind=hit は最終安打を保証しない。""")
chapter(3,'フライ集中の原因')
add("""旧初期角度は三領域の通常強振で clamp(2 + 8S + 23×readableQuality + 2.1(P−5) + 22×練習投手補正 + 5×左右補正 + 8×低パワー習熟 − 時間損失 − .08 max(0,plateDistance−44) − 4.8×弱ゴロ補正 + 持ち上げ加算 + 芯外れ加算, −10, 68)。S=1、P=5なら加減点なしでも readableQuality が約.35で18°に届く。これは公式Qより先の処理。18°で最初から飛球になり、25°を超えると低ライナーに戻す候補から外れる。中央ではさらに非飛球の昇格がある。

**切り分け実験**　同じ未使用乱数で A、中央の持ち上げ抽選だけ停止（cutLift）、種類判定の入力角だけ最大17°に制限（cutAngle）。各600入力。後続の分岐を含む感度で、効果の単純加算はできない。""")
table(replay.query("variant in ['A','cutLift','cutAngle'] and M in [5,9] and P in [5,4]"),'variant M P rawAngle fly_settled hit_sw','条件 M P 仮角度 飛球/F 安打/振')
chapter(4,'品質と弾道の関係')
add("""cl は0～1に制限。H(x,a,b) は u=cl((x−a)/(b−a)) に対する u²(3−2u)。S=芯、T=時間、Z=実測黄色、D=深さ。M/Pはミート/パワー。球威、救済、初期損失、能力補正は既存のまま。

- T=1/(1+(max(0,|誤差ms|−12)/52)²)。芯幅 .30～.75。Z′=Z+既存の際の緩和（係数 .78）。実測Zとは別。
- 初期基礎=(.42T+.34D+.24Z)(.48+.52Z′)。既存の損失と当てやすさの補正を通す。内部総合 B=cl(min(.25T+.12S+.13D+.26Z′+.24U, .45+.55T, .26+Z′))。Uは初期品質とプロファイル点の .58対.42 合成、後者なしでは初期品質。
- 通常強振の Q=cl(.16+cl(.58B+.20Z′+.12T+.012)(.32+.46Z′)+一様乱数[−.09,.09]) × J、J=1−.76(1−S)^1.5。内部総合と打撃後の表示用評価は異なる。
- 持ち上げ G=cl(max(Q,.96BJ)(.50+.50(TZD)^.7))。採用分岐では主に速度へ使い、Qに比例して角度を上げる加点を外した。旧分岐の残る混合モデルなので全打球でQと角度が独立とはいえない。""")
chapter(5,'接触の深さ')
add('D=max(0,1−(バットとの距離/太さ倍率)/((78+4M)×1.05))。芯に沿った位置とは異なる。初期品質、内部総合、持ち上げの三経路を残し、新しい角度に4(D−.5)°、最大±2°を加える。同じ芯でも浅い接触と深い接触がある。Dそのものの再定義は行っていない。')
chapter(6,'A案　開始時の処理')
add('仮角8°未満はゴロ、18°未満はライナー、それ以上は飛球。Qと共通乱数でポップや飛球等へ振り分け直す。中央・中寄りで G≥.60 の非飛球は clamp(.18+.55(G−.6)/.4+.14×パワードライブ, .18,.86) で再昇格できる。さらに打球ラベル、距離、飛距離補正と打ち上げ補助がある。空中の表示角は基本 atan(4×最高高度/距離) を4～58°に制限し丸める。高さは4h t(1−t)、時間進行は t=u+抵抗係数u(1−u)。仮角と表示角は一致しない。')
chapter(7,'B案　過剰な打ち上げの抑制')
add('強振の既存種類乱数が .68 cl((Q−.48)/.22) cl((Z−.50)/.45)(1−.75×パワードライブ) 未満なら、.19未満で旧ゴロ、それ以外で旧ライナーに送り再昇格は省く。低い打球は増えるが従来のライナーが安打になりやすい特性が残る。')
chapter(8,'C案　品質と高さの分離')
add('良好な強振を滑らかに分岐させ、角度の中心と幅を能力共通にする。角度 θ=20+19u+4u³+4(D−.5)。uは旧種類乱数を−1～1に線形変換した値。速度にQとパワーを反映。能力別の打ち分けは薄い。')
chapter(9,'D案　能力別の分布')
add('L=H(P,4,10)、K=H(M,5,10)(1−L)。初版は中心18+10L−2K、幅19−3L−3K。高ミート・低パワーで低めに集め、高パワーで打球を上げる。C・D初版は低い打球の滞空時間と距離の組合せが内野守備に有利。初版では標準打者の安打/振はAを下回った。')
chapter(10,'式とパラメータの比較')
add("""|案|角度と分岐|空中の速度・弾道|
|---|---|---|
|A|旧閾値と昇格|打球ラベルごとに距離と高さ、時間を決定|
|B|Aの一部を低くする|旧計算のまま|
|C|共通中心20、幅19|v=clamp(122+79(Q−.65)+4.5(P−5)+12(G−.55)+6(E−.8),88,184)|
|D|能力別の中心と幅|Cと同じ。Eは従来の exitVelocity 指標|
|D13|中心18.5+9L−1.5K、幅11+3L−2.8K|低弾道の速度と飛距離を増し、高P減衰 .035H(P,7,10)|
|D16|D13の分布、強いライナーの方向分岐を微調整|低P速度を抑え、高P減衰 .102H(P,8,10)に調整|

C・D初版の適用度は H(Q,.48,.67)H(Z,.48,.96)H(T,.68,.97)H(S,.70,.99)。自由飛距離=.71(v/3.6)²sin(2θ)/9.80665、秒=距離/((v/3.6)cosθ×.82)。D2～D15は速度、角度幅、低い打球の減衰・時間・方向を段階試作。D13で超一流の本塁打/振が.563まで増えたため、D16で見直した。全係数は [variants.js](tests/stage4b/variants.js)。""")
chapter(11,'条件と試行数')
add(f"""本比較と調整比較の単球 **{n:,} 入力**、CPU **{sumGames:,} 試合・{sumPitches:,} 球**。CPUは6方式×320、A・D13・D16の追加編成各120、Aと本体の新乱数各320。再現一致のための再試合、見送り対照、予備調整、ブラウザー操作は加算していない。異なる方式の同じ乱数を含むため独立標本数とは異なる。

大花火スタジアム、左右、走力5、基本145 km/h直球、通常強振、同じ守備。10タイプは下表。主比較6方式それぞれ以下の試行。""")
table(runs.query("variant=='D16'"),'job pitch sw settled unresolved','試験 入力 受理 フェア 未決着')
add("""perfect は中央−165ms入力、M≤7は後方、それ以外は初期位置。T,S,Zすべて.95以上。各タイプ左右280シードずつ。baseline は前回の5タイプ×左右×4位置×5時刻×40シードの再現。time は主要6タイプと19時刻。matrix はM・P各1～10。extra は打ち方・変化・速度・更新周期。human は仮想入力。

search は10×左右×17コース、前回入力、位置候補、前後の時刻を各4シードで評価。ファウルを除くQに .12×塁打を加えた平均の最大値を選ぶ。verify は別乱数で固定入力と再探索入力を検証。厳密最適を保証しない。さらに hold は新しい300シード、主要6タイプ各左右、5方式と切り分け2条件で25,200入力。分岐後の乱数消費、守備・次打者は一致しない。

**表の読み方**　振=受理スイング、F=結果確定フェア、H=安打、TB=塁打、HR=本塁打。単球の H/振・TB/振 と試合の打率・長打率は別指標。割合は0～1、小数3桁。ライナー安打率の母数はライナー。高度・距離はm、速度はkm/h、時間は秒。""")
chapter(12,'方式別の主要成績')
table(runs.query("job=='perfect'"),'variant settled hit_sw tb_sw hr_sw grounder_settled hard_settled liner_settled fly_settled lineH_liner skyOut_settled v launch h dist bt','方式 F H/振 TB/振 HR/振 ゴロ/F 強ゴロ/F ライナー/F 飛球/F ライナー安打率 高外飛死/F 初速 角度 高度 距離 時間')
add('ゲームの実際の種類を先に使い、ゴロは125km/h以上を強、ライナーは15°で低・高に二分、飛球は30・38・50°で区分。高外飛死は外野手が捕球アウトにした38°以上の飛球。[種類別](docs/stage4b/bands.csv) に絶対数と速度・高さ・時間を併記。')
chapter(13,'中央の厳密成功')
add('前回と同じ格子で T,S,Z≧.95 を抽出した再現値。各入力に複数のシードを使用。')
table(old.query("variant in ['A','D16']"),'variant M P sw settled hit_sw tb_sw hr_sw grounder_settled liner_settled fly_settled skyOut_settled','方式 M P 振 F H/振 TB/振 HR/振 ゴロ/F ライナー/F 飛球/F 高外飛死/F')
add('閾値を緩めた感度。標準と巧打の再現値。')
table(pd.concat([data('baseline'+str(t),ends).assign(level=t) for t in [95,90,85]]).query("(M==5 and P==5) or M==9"),'variant level M P sw hit_sw fly_settled','方式 閾値% M P 振 H/振 飛球/F')
add('独立した中央入力セット（各560入力）の採用結果。前回の格子とは位置・乱数が異なるので分けて読む。')
table(per.query("variant=='D16'"),'M P settled q d hit_sw tb_sw double_sw hr_sw launch v h dist bt liner_settled fly_settled','M P F Q 深さ H/振 TB/振 二塁打/振 HR/振 角度 初速 高さ 距離 秒 ライナー/F 飛球/F')
for i,(m,p,title,comment) in enumerate([(3,3,'弱打者','失投からの単打は十分。安打/振は参考上限.450を超えた。標準打者より安打が出る場合もあり、長打の少なさと併せて判断したい。'),(5,5,'標準打者','旧飛球集中が解消し、鋭いライナーと強いゴロが生じた。Bは二塁打が特に多く、旧ライナーの安打偏重がある。'),(9,4,'巧打者','低くまとまるライナーが主体。ライナーでも約3割は安打にならない。'),(6,7,'中距離打者','二塁打が15本から73本に増加。HRだけに頼らず総塁打が増えた。ただし左右の間を抜く長打全般の増加までは確認できない。'),(5,9,'強打者・超一流打者','強打者は柵越えを維持。超一流はD13から過大な飛距離を抑えたが、強打者との差は大きい。')],14):
    chapter(i,title)
    a=bat(m,p)
    if i==18:a=pd.concat([a,bat(10,10)])
    table(a,'variant M P hit double tb hr hit_sw tb_sw hr_sw hard_settled liner_settled fly_settled flyOut_settled launch dist','方式 M P H 二塁打 TB HR H/振 TB/振 HR/振 強ゴロ/F ライナー/F 飛球/F 外飛死/F 角度 距離')
    add(comment)
chapter(19,'Qごとの打球と結果')
table(data('verify-quality',ends),'variant bin sw v launch h dist grounder_settled liner_settled fly_settled flyOut_settled hit_sw tb_sw hr_sw','方式 Q下限% 振 初速 角度 高度 距離 ゴロ/F ライナー/F 飛球/F 外飛死/F H/振 TB/振 HR/振')
add('17コース、固定と再探索・誤差込み。Qありのスイング。下限を含み次の下限を含まない。Q≧.90は観測なし。採用版では.60台→.80台前半でTB/振が.592→1.705。最高帯.85～.89は58振で1.000と低い。能力・方向構成も異なり全区間の単調性はない。')
table(data('matched',ends).query('i==999'),'variant fix overlap h1 h2 tb1 tb2','方式 一致条件 重なり H/F中 H/F高 TB/F中 TB/F高')
add('中=.60～.69、高=.80以上。M/P、左右、コース、さらに方向9帯（band）まで一致した層を少ない側の件数で重み付け。方向を揃えても採用版のTB/Fは .765→1.404。分布の重ならない打球には一般化しない。')
chapter(20,'能力別比較')
mx=data('matrix',ends)
table(mx.query('M==5 or P==5'),'variant M P sw contact_sw core_contact v dist launch liner_settled hit_sw double_sw hr_sw tb_sw','方式 M P 振 接触率 芯/接触 初速 距離 角度 ライナー/F H/振 二塁打/振 HR/振 TB/振')
add('M5固定でP5～8のTB/振は旧 .288/.293/.285/.298 → 採用 .308/.328/.335/.320。距離の伸びはあるが、P8での局所低下を残す。混合コース・タイミングでの結果。各セルの全指標は D16-matrix.csv。')
chapter(21,'コースとボール球')
lanes=data('courses',ends)
table(lanes.query("sd==0 or (group=='fixed' and i in [-9975,0,90,9975])"),'variant group i sw contact_sw fair_sw q ok70_sw hit_sw tb_sw hr_sw','方式 入力 位置 振 接触率 フェア率 Q 強打率 H/振 TB/振 HR/振')
add('−は内、＋は外。25～90は中央から境界までの%。9975は境界の.025球内、10250/10500/11000は.25/.5/1球外。fixed は前段の入力を保持、opt は再探索し誤差0。強打はフェアかつQ≥.70。10タイプ合算は主要6タイプの試行が多い。再探索では内端.342・外90%.483・外端.410はほぼ不変で、中央が.434→.632と上がった。外90%は外75%より高く、局所的な偏りは残る。ボール1球外ではほぼ無安打。')
table(data('matched',ends).query("i in [-9975,90,9975] and fix in ['batter','vb la band']"),'variant i fix overlap h1 h2 tb1 tb2','方式 位置 条件 重なり 中央H/F 端H/F 中央TB/F 端TB/F')
add('固定・再探索と入力誤差を含む。batter はM/Pと左右、vb la band は加えて20km/h・10°階級と方向。比較できる層に絞るほど母数は減る。')
chapter(22,'タイミングと入力難易度')
table(data('offset',ends),'variant step q v launch fair_sw ok70_sw hit_sw tb_sw hr_sw flyOut_settled pull_settled push_settled','方式 入力差ms Q 初速 角度 フェア率 強打率 H/振 TB/振 HR/振 外飛死/F 引/F 流/F')
add('中央の主要6タイプ、各時刻432入力。基準は−165ms指定で処理は5ms刻み。0msは観測上の最高値を後付けしたものではない。採用版の0msはH/振.532、TB/振.924。±20～40msの全点を上回った。一方、−20msは.500/.877と近く、個別のタイミング逆転はあり得る。各方式の詳細は *-time.csv と *-offset.csv。')
table(data('timing',ends).query("group=='opt'"),'variant sd sw contact_sw fair_sw hit_sw tb_sw','方式 σms 振 接触率 フェア率 H/振 TB/振')
add('標準打者、17コース。σ15でσ0より安打/振が少し高い。塁打ではσ0が高く、σ80では.159。全点での完全な単調性はない。')
table(load('models'),'variant level read sw hit_sw tb_sw','方式 操作 読み一致 振 H/振 TB/振')
add('仮想操作 A～E は完全・非常に上手・上手・一般・初心者。読み指定100/80/65/50/0%、時刻σ0/15/30/45/70ms、位置ノイズ0/4.5/9/9/5。前段の入力列を再利用した部分標本で、読みの実際の構成比は指定と異なる。Eは初期位置中心。人間のプレイ実測ではない。')
chapter(23,'方向・引っ張り・流し')
table(load('sides'),'variant side sw pull_settled push_settled hit_sw tb_sw','方式 打席 振 引/F 流/F H/振 TB/振')
add('右打者基準に反転し−10°未満を引き、+10°超を流しとした。中央・厳密条件で採用版の左右差は安打/振1.3ポイント。±30msでは早い側の引き68.7%、遅い側の流し74.4%。低い強打の一部は既存のライン際方向を利用。新しい空中弾道は従来の飛球方向の散らしを維持し、飛距離の二重補正を避けた。方向分布は完全には同じにならない。コース別は positions.csv と *-spots.csv。')
chapter(24,'物理的整合性')
add('下表は新旧の同一入力で守備更新ごとに球の水平座標と getDefenseBallHeightAtPoint の値を記録した例。原点は打球発生時のホーム付近、方向別縮尺でm換算。最後の点は最初の接地・捕球開始・壁・HR終端までの最終観測。途中捕球後の軌道は描いていない。時系列は traces.json、図5～8のプルダウンで切替。スライダーで時刻を選ぶと直前の実測点を表示し、打球終了後は最終点に留める。')
tr=json.loads((dst/'traces.json').read_text(encoding='utf8'))
def sample(t,k):
    o=t[k]
    return dict(name=t['name'],mode=k,angle=o['angle'],v=o['speed'],h=max(x[2] for x in o['path']),dist=o['path'][-1][1],time=o['path'][-1][0],stop=o['stop'],out=o['outcome'])
table(pd.DataFrame([sample(t,k) for t in tr for k in 'ab']),'name mode v angle h dist time stop out','例 a旧/b新 初速 角度 実測最高 終端距離 秒 終端 結果')
add('**途中捕球の互換修正**　内野ライナーのテストで、投手の手前でボールが遅くなる例を発見。自由飛行1.29秒の球に対して、仮の着地から捕球点まで逆向きに転がる時間まで到達時刻に加わり、捕球演出の開始まで約2.43秒かかっていた。新弾道の途中捕球は経路上で既に照合した時刻と自由飛行中の高さを使用。再測定では約0.43秒で捕球へ移った。守備範囲・能力・反応時間は不変。中央5,600入力では12件が失策からアウトに変わり、安打数は不変。最終表は修正後に再試行した数値。')
add('ゲーム内の初速指標と実時間の水平移動速度は同値ではない。描画には既存の加減速・捕球補間があり、ゴロは転がり、初回バウンドとも既存式を継承。ゴロ表示角は−8～5°に丸める。飛距離は初回到達点で、捕球位置・停止点とは区別。壁は自由飛行の距離比で高さを参照し、壁までを放物線の全長として縮めない。')
chapter(25,'守備・走塁・記録')
table(load('defense'),'v shots ig igOut il ilCatch ol olCatch passed drop deepLine gap wall nearWall throwGround runOut','方式 F 内ゴ 内ゴアウト率 内ラ 直接捕球率 外ラ 直接捕球率 強ゴ外野 外ラ単打 外ラ二三 間二三 壁 深部捕球 ゴロ送球死 走塁死')
add('17コース検証。内/外は担当野手。内野ゴロは直接捕球でなくアウト率で確認。捕球は送球不要の捕球扱い。深部は95m以上、間は左右10～21°帯。外ラ単打と外ラ二三塁打は前に落ちた球・頭越えの近似であり、頭の通過そのものは未判定。ゴロ送球死は送球アウトを伴うもの。走塁死は打者走者の一塁より先のタッチアウト。外野担当のライナーは単打と長打が多く、前進守備・背走の評価には課題がある。')
table(fields.assign(airRate=fields.airOut/fields.fair,revRate=fields.reversal/320),'v observed insideHit ifCatch ofCatch hard linerHit airOut airRate arc reversal revRate','方式 記録数 内野単打 内野捕球 外野捕球 強ゴロ ライナー安打率 外飛死 外飛死/F 新経路 逆転試合 逆転率')
add('320試合を守備役付きで再生し各試合の得点と乱数チェックサムが一致。内野単打は内野担当の単打。捕球は守備記録上の送球死を除く捕球アウト。逆転は打球決着後の点差符号の反転（同点を挟む場合を含む）で近似。単球の catch は守備の内部状態で記録上の捕球アウトと定義が異なる。安打後の進塁死、走者の進塁、併殺、野選、失策、犠飛などは本体の既存処理を通す。')
chapter(26,'CPU対CPU　3イニング制')
table(cpu,'variant games pitches pa ab h bat obp slg ops single double triple hr hrGame runs median','方式 試合 球 PA AB H 打率 出塁率 長打率 OPS 単 二 三 本 本/試合 合計点平均 中央値')
table(cpu,'variant ground liner fly v launch distance popup wall inside k bb miss foul strong','方式 ゴロ/F ライナー/F 飛球/F 初速 角度 距離 50°以上 壁 非柵越HR 三振率 四球率 空振率 ファウル率 Q≧.70')
table(cpu,'variant fc err error runOut dp sf jumps dives oneShut close large pitchesGame seconds','方式 野選 失策出塁 守備失策 走塁死 併殺打 犠飛 跳 飛込 片方以上無得点 1点差 5点差以上 球/試合 進行秒')
table(cpu,'variant so walks hbp shut complete','方式 三振 四球 死球 両軍無得点率 完走')
table(data('games-directions',main).pivot(index='variant',columns='direction',values='hit').reset_index(),'variant left center right','方式 左方向H/F 中央H/F 右方向H/F')
add('中方向は本塁から見て±10°。方向別打率には左右打者の打席数と打球種類の偏りがある。全方式で進行不能0。')
add('難易度1～5を順番に、各64試合。5プリセット、同じシードで先攻を交換。速度はゲーム時間。非柵越HRはHR記録で fence フラグのないもの。三振・四球はPA分母、空振はスイング分母、ファウルは接触分母。得点分布は *-games-scores.csv。')
table(club,'variant team games bat slg ops hrGame runs','方式 編成 試合 打率 長打率 OPS HR/試合 合計点')
add('standard=5/5、meet=9/4、power=4/9、stars=10/10。ace と low は6/6で投手強弱。両チームに同じテスト専用設定を適用。各20試合の小標本。パワー型一辺倒の優位は見えないがスターと弱投手条件では大量点。')
table(fresh,'variant games bat slg ops hr hrGame runs','別乱数 試合 打率 長打率 OPS HR HR/試合 合計点')
add('live は採用後のゲーム本体。基準320試合では、採用版は合計点とHR数が参考範囲内。打率は.325、長打率は.510の上限を超え、単打+79、二塁打+30、三塁打−19、HR+19。外飛死の減少が伴う。CPU専用補正、守備力・球場・能力の改変は行っていない。')
chapter(27,'選定と採用理由')
add("""重要度で優先順位を決めた。架空の精密点ではなく、以下の比較と棄却条件で判断した。

|重み|判断材料|
|---|---|
|20% 完璧な操作|10タイプH/振はA .368、B .463、C .308、D .361、D16 .562。D13は .579 だが超一流のHRが多すぎる。|
|15% 標準・巧打|B .507/.504、D16 .507/.555。A .313/.261、C .296/.266、D .289/.323 を上回る。|
|10% 中距離|二塁打/振はA .027、B .120、C .061、D .059、D16 .130。総塁打もD16が多い。|
|10% 個性|Cは超一流でも飛球.465でHR/振.184。Dは.382、D16は.429を保ちつつ巧打のライナー.609。|
|10% 多様性|A/Bはライナー安打率.991/.936で採用困難。C/Dは.424/.387で正面アウトが多い。D16は.668。|
|15% CPU戦|Bは参考4指標内。Cは本塁打と得点がやや低い。D初版もバランスは良好。D16は打率・長打率を超過、HRと得点は範囲内。ここではB・D初版が優位。|
|10% 駆け引き|D16は中央の見返りが両端より大きく、1球外はほぼ無安打。誤差と読み違いのコストも残った。|
|5% 整合|全候補で既存の公式Q、打ち方別の検査、試合完走を確認。D16本体と候補は同じログを再現。|
|5% 保守|A・Bが単純。採用版は新たな関数と旧経路の分岐を抱えるが、別方式の試作群を本体から分離。|

初版だけならBの安打の多さとDの個性にそれぞれ利点がある。Bはライナーがほぼ自動安打、Cは強打の魅力不足、Dは標準・中距離のリターン不足。そこでDの速度と連続角度の幅を再調整し、強打の過剰な飛距離を抑えたD16を採用した。CPU戦の上限超過を引き換えにしている。""")
chapter(28,'採用版の計算式')
add("""通常のフルスイングで計測タイミングがあり、従来のファウル判定を通った打球が対象。Pは既存のスイング補正後パワーを1～10に制限。L=H(P,4,10)、K=H(M,5,10)(1−L)。

1. 適用度 w=(1−.32H(P,7,10))H(Q,.48,.67)H(Z,.48,.96)H(T,.68,.97)H(S,.70,.99)。ファウル判定乱数からフェア部分を0～1に変換した値 f=(roll−ファウル閾値)/(1−同閾値)。f≥w は従来処理。例えばQ=.67以上でZ,T,Sが全開でもP10では旧弾道が32%残る。新しい品質抽選はない。
2. u=2×既存種類乱数−1。角度θ=18.5+9L−1.5K+(11+3L−2.8K)u+8u³+4(D−.5)。8°未満はゴロ、22°未満はライナー、以上は飛球。新しい空中弾道には旧方式の再昇格をかけない。
3. v=clamp(137−7(1−H(P,3,5))(1−K)+88(Q−.65)+3.55(P−5)+12(G−.55)+6(E−.8),88,184) km/h。強度=clamp(v/127,.65,1.4)。低角度は強ゴロ用物理へ。ライナーで f < w(.14+.29H(P,3,7)+.10K)H(θ,9,16)H(v,113,148) のとき既存のライン際ライナーを使う。
4. V=v/3.6。自由飛距離 R=V²sin(2θ)/9.80665 × (.71−.102H(P,8,10)+.23(1−H(θ,15,30)))。三角関数にはラジアン換算。方向別m換算と球場の airCarryScale を適用。頂点高=補正後距離×tanθ/4。
5. 基準秒 R/(V cosθ ×.83×(1+.55(1−H(θ,18,32))(1−.85L)))。実飛行距離比と球場時間倍率を掛ける。低い打球をゲーム用に速めた近似で、空力の精密解ではない。壁位置での高さと既存球場規則で壁・柵越えを決定。守備範囲や記録結果を入力しない。""")
chapter(29,'変更ファイルと関数')
add("""- [script.js](script.js) の checkSwingContact、resolveSwingResult、usesMeasuredSwingTiming、decideHitResult とその下位関数、decideUnifiedBattedBallResult、getSolidContactArc、promoteLiftedContactResult、buildBattedBall、getWallHitFlightHeight、alignFieldingTimeWithBallArrival、getDefenseBallHeightAtPoint。接触データへの比較フラグ追加は採用せず、解決経路の引数で旧弾道を指定。
- [batting-analyzer.js](batting-analyzer.js) の compare、compareFlight、flightValues、pitchInput、選択肢と表示・出力。隔離試験で記録OFFでも同一の指定球速・目標を与える。通常の投球には適用しない。
- [index.html](index.html) はブラウザーが存在しない favicon.ico を自動要求したため、空のアイコンを明示。ゲーム画面のレイアウトは不変。
- [tests/stage4b/](tests/stage4b/) に試作・試行・集計・可視化・再現検査（cases.js、variants.js、choose.js、run.js、league.js、trace.js、parity.js、browser.js、metrics.py、supplement.py、charts.py、view.html、report.py、README.md）、[docs/stage4b/](docs/stage4b/) に結果、画像とオフラインHTML、このレポート。能力、CPUの戦術、守備、走塁、記録、PP、セーブのソースや設定は変更していない。""")
chapter(30,'打撃解析モード')
add('打撃練習で F8 → 判定から「弾道比較（第4-A／第4-B）」を選ぶ。既定は第4-B。第4-A単独と従来の第3/第4-A比較も選べる。速度、角度、打球、方向、最高高度、飛距離、到達時間、持ち上げ、Qと能力を表示。比較の実打球は第4-B。旧弾道は同一入力での予測で守備を二重に実行しない。シード時は乱数を分岐、手動時は実打球の乱数列を再利用し不足分をローカル生成する。旧側の安打・アウトは予測しない。CSV・JSON・PNGも確認。[比較画面](docs/stage4b/comparison.png)')
chapter(31,'回帰テスト')
add("""- 既存 run-smoke.ps1 の28本が変更前・最終とも成功。途中のバント接触データ差を直し、既存テストと期待値は変更なし。PP44場面、セーブ・通算、試合記録、守備とカメラなどを含む。
- parity.js の72条件で旧版の再現、比較、解析ON/OFF、投球軌跡と打球の一致を検査。打球時刻はファウル専用整形後の値で照合。記録30場面は打数・安打・塁打・失点・失策・走塁死等を実判定。
- 同一入力の perfect/time/matrix/human/extra/baseline について A と各方式の接触、部位、S/T/Z/D、緩和、初期・内部評価、品質乱数とQが完全一致。非強振は結果・距離・高さ・速度・時刻も比較。専用追加試験はバント・ゴロ打ち・ハーフ各288、死球24。投球速度100/120/130/145/155/160、左右へ曲げる変化球。""")
table(load('stability').query("variant=='D16' and dt!=5"),'dt pitch sw contact fair hit unresolved','更新ms 入力 振 接触 フェア H 未決着')
add('単球で非有限の物理値、非正時間、280m超、未決着を検査。4/8/16/33/48msは粗い更新への感度試験で、端末の実フレームレートや全入力での完全一致の証明ではない。CPU試合では投球と打席の結合、得点とMVP、投手被安打と攻撃安打の一致を確認。')
chapter(32,'ブラウザー確認')
add("""所定の起動スクリプトで 8766 の配信一致を確認してから、独立したChromeのヘッドレス環境で実ゲームを描画。1人・2人・観戦・練習で playing へ移行し更新を確認。F8比較、記録5場面と選手別PP、グラフ20図を確認。最終のページ例外・コンソールエラー0。試合完走検査は隔離シミュレーターで行った。画像は守備中の実キャンバスで、色・軌道の後加工なし。

[強ゴロ](docs/stage4b/ground.jpg)　[内野ライナー](docs/stage4b/infield.jpg)　[右中間](docs/stage4b/rightgap.jpg)　[中前ライナー](docs/stage4b/center.jpg)　[外野の間の二塁打](docs/stage4b/gap.jpg)　[捕球](docs/stage4b/catch.jpg)　[壁直撃](docs/stage4b/wall.jpg)　[低弾道HR](docs/stage4b/low.jpg)　[高弾道HR](docs/stage4b/high.jpg)　[本塁打](docs/stage4b/homer.jpg)　[成績表](docs/stage4b/result.png)

影と打球の分離、内野から外野へのカメラ移動と捕球付近の表示を静止画で点検。全フレームでの画面内収まり、音声の主観評価、実機パッドや長時間のメモリー消費は未検証。""")
chapter(33,'信頼性と限界')
table(load('D16-ci').query("metric=='H/S'"),'M P seeds lo hi','M P シード H/振差下限 上限')
add('比較用中央条件で同シードの左右を束ねた対応ブートストラップ2,500回の95%区間（D16−A）。タイプ間も同シードで、単純に全行を独立扱いできない。候補選択に使った標本であるため、以下の別シードも確認。')
table(replay.query("variant in ['A','live']"),'variant M P sw hit_sw tb_sw double_sw hr_sw fly_settled','別乱数 M P 振 H/振 TB/振 二塁打/振 HR/振 飛球/F')
add('別シードで標準H/振 .282→.438、巧打 .203→.507、中距離二塁打/振 .040→.152。超一流HR/振 .398（新）。弱打者は .442 と主標本より低い。CPUも新シードで打率.335→.347、長打率.506→.528、平均合計3.95→4.15点。完璧な入力は試合全体の一部。')
chapter(34,'残った課題')
add('①試合の打率・長打率が高い。②弱打者の見返りがシードにより標準並み。③パワー5～8の塁打が単調には伸びない。④外90%と方向の偏りが残る。⑤外野ライナーが安打に偏る条件がある。⑥中距離の二塁打は増えても、混合コースで左右の間に入る二三塁打、強ゴロの外野通過が減った。⑦Dの複数経路、Q高域の少なさ、旧弾道との切替に伴うばらつきが残る。')
chapter(35,'今後の提案')
add('次段階の候補は深さの寄与の切り分け。最初の接触、バット形状、三領域、実測Z、時間、Dの生値を固定した比較で、初期・内部評価・持ち上げ・角度の各寄与を一箇所ずつ検証したい。方向別の外野捕球余裕と低弾道の速度も記録対象にする。ここでは第4-Cの実装は行っていない。')
add("""## 30項目への回答
1. 標準の中央で仮角が18°を超え、低い打球に戻る条件からも外れやすかった。前回格子の厳密成功で飛球100%。
2. 主因は初期角と18°判定。別シードで持ち上げだけ停止すると95.3→94.6%、初期角制限で38.5%。
3. Qは適用度と速度に作用。新経路の角度中心をQで押し上げない。
4. Dは品質・持ち上げ経由と直接±2°。算出は維持。
5. 標準の飛球率は再現100→28.9%。各560入力では97.5→38.6%。
6. 巧打のH/振は再現.190→.496。各560入力では.261→.555。
7. 弱打もH/振.554、別乱数.442。参考上限超えに注意。
8. 中距離の二塁打15→73、塁打221→435（各560入力）。
9. M5のP5～8で改善したがP7→8は.335→.320で足踏み。
10. 強打5/9のHR/振は約.16→.191。柵越えを維持。
11. 超一流のHR/振.391→.429。D13の.563からは低下。
12. 中央10型の強ゴロ/Fは1.8→6.4%。
13. ライナー/Fは3.9→39.1%。CPU戦は12.5→15.0%。
14. 中央のライナー安打率は99.1→66.8%。CPUでは74.4%。外野担当だけでは依然高め。
15. 中央の38°以上の外飛死/Fは48.1→4.7%。
16. ±20～40msの平均より基準時刻が有利。0msのH/振.532、−20msで.500。
17. 新しい誤差0の再探索で内端.342に対し中央.434→.632。混合入力の打者一致H/Fでは旧中央.450・内端.454から新中央.658・内端.454へ。
18. 外90%は.483のまま。中央優位になったが外75%からの局所上昇は残る。
19. 内端.342・外端.410で攻略可能。タイミング・予測の誤りで低下。
20. 1球外のH/振は内0、外.002。振る不利を維持。
21. 早い−30msで引き69%、遅い+30msで流し74%。方向の左右性は残るが角度分布は変わる。
22. 巧打はライナー61%、強打は飛球76%。高Mは散らばりを狭め、高Pは速度と角度を上げる。
23. 左右でH/振.568対.555。大差なし。全選手・投手の組合せを保証しない。
24. 特殊3打法は各288入力で旧結果を照合。一致。
25. 新たな進行停止・記録破損は未検出。打球構成に伴う守備結果の差はある。
26. 320試合で打率.334→.345、長打率.512→.528、平均4.05→4.37点、HR299→318本。
27. 総合はD系の調整版D16。CPU基準だけならBや初版Dが優位。
28. Dの長所は能力差、短所は初版の低弾道の弱さと調整後の攻撃寄りの試合。
29. 第4-CではDの算出・接触を維持し、初期品質・内部評価・持ち上げの重複寄与を検証する。
30. 最大の課題は巧打・中距離の見返りを保ちながら、CPU打率と長打率の超過を抑えること。""")
Path("BATTING-STAGE4B.md").write_text('\n'.join(lines),encoding="utf8")
print(n,sumGames,sumPitches)

