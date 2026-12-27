from charts import *
def fmt(x):
    if pd.isna(x):return '—'
    if isinstance(x,str):return x
    return str(int(x)) if x==int(x) else f'{x:.3f}'
def table(head,rows):
    fields=head.split()
    return '|'+ '|'.join(fields)+'|\n|'+'---|'*len(fields)+'\n'+'\n'.join('|'+'|'.join(map(fmt,row))+'|' for row in rows)
def tbl(x,head,cols):return table(head,x[cols.split()].values.tolist())
def records():
    g=d('league')
    a,b=[json.loads((dst/(k+'.json')).read_text(encoding='utf8')) for k in ['before','after']]
    r=d('runner')
    r['singles']=(r.single*r.ab).round()
    r['doubles']=(r.double*r.ab).round()
    jp=dict(single='単',double='二',triple='三',homer='本',fielderChoice='野選',out='凡退',error='失')
    change=sum(x['result']!=y['result'] for x,y in zip(a,b))
    text=f"""# 安打の後にアウトになったときの記録

第4段階準備　｜　[SIMPLEST BASEBALL 打撃改修](BATTING-STAGE4A.md)　｜　[グラフ12](docs/stage4/index.html)　｜　[再現方法](tests/stage4/README.md)

**走者なしで単打を打ち、二塁でタッチアウトになると、従来は野選に置き換わった。** 訂正後は打者に1打数1安打1塁打と走塁死1、投手に被安打1、守備にアウト1が残る。試合経過は「左安　二塁走塁死」。二塁を無事に奪った打者とは区別する。

## 同じ試合を再採点した結果

3回制のCPU戦を各320試合実行。旧版と記録訂正版で得点、終了フレーム、初期シード、乱数消費数とチェックサムが各試合一致した。第三行には、この後に打撃も改修した結果を載せた。得点は両軍合計の平均。

{tbl(g,'状態 打数 安打 単打 二塁打 三塁打 本塁打 野選 失策出塁 走塁死 打率 長打率 得点','stage ab h single double triple hr fc err runOut bat slg runs')}

old は第3.5段階終了時、base は記録訂正のみ、final は第4-A。記録訂正で安打が121本増え、野選が141件減った。この差には失策や追加進塁の再分類も含む。走塁死は増減なし。全状態で各試合群の安打と被安打の総数を照合した。[集計CSV](docs/stage4/league.csv)

## 俊足打者ほど影響を受けた理由

走者なし、ミート5・パワー5、左右、中央と内外75%、直球145 km/h、入力誤差の標準偏差45 ms。走力だけを替えて各900入力。安打率は守備決着フェアが分母。走塁死欄は打者走者のタッチアウト。

{tbl(r,'状態 走力 入力 接触 決着 単打 二塁打 野選 失策 走塁死 安打率 長打率','stage run n contacts ab singles doubles fc errors runOut hit slg')}

修正前は走力2、5、9の順に野選10、67、95件。全172件が二塁での打者走者タッチアウトだった。走力9では単打が53本から147本に回復。積極的な走塁によるアウトそのものは残る。単打の数の差だけで走力の優劣は判断できない。[走力別CSV](docs/stage4/runner.csv)

## 判定をどう分けたか

- [script.js](script.js) の finishDefensePlay は以前、一塁封殺や犠打以外の送球アウトを原則として野選にしていた。現在は getBatterPlayCredit が、実際に数えたアウトの走者と対象塁を見て、二・三・本塁で打者がタッチされた場合は直前までの獲得塁を記録する。先行走者の封殺、一塁封殺、犠打、飛球捕球は従来の判定に従う。
- 先行走者を狙った場合は最初の送球先を保存する。ordinaryHitBases で、処理開始位置と経過時間、既存の通常送球準備時間・送球時間、打者の到達見込みを比較する。一塁で刺せた場合は送球が間に合わなくても野選。打者が間に合う場合は打球で取れた範囲を安打とし、追加進塁を分ける。CPUの追加進塁開始塁も上限にする。
- 落球で出塁した場合は失策。後逸は回収後の時間を使わず、最初の処理時点で獲得できる塁を記録。安打後の失策なら安打も失策も残す。送球の乱れはテストで既存の dropped 状態を注入した。悪送球の発生確率や新しい守備動作は加えていない。
- [game-records.js](game-records.js) で決着塁と塁打数を照合。走塁死、送球間の進塁、失策による進塁を試合経過に追記する。得点、第三アウト、塁上配置、守備側のアウトは実際の決着に従う。生還後のタッチアウトでは得点が残り、第三アウトが封殺の場合は残らない。
- 被安打の更新が投手の疲労と継投判断にも結び付いていた。記録だけを訂正しても次球が変わらないよう、公式被安打と従来の負荷判定を分離した。[cpu-ai.js](cpu-ai.js) の継投入力には従来の負荷を渡す。投手能力、選手データ、戦術の閾値は変更していない。

## PP・MVP・保存

[PP算出](pp-records.js) は BASIC × 0.6 ＋ WPA × 0.4 ＋ 特別加点のまま。打席を一度確定し、プレー前後の勝利確率を使う。通常の走塁死に新しい定額減点は加えていない。塁上に残らなかったことはプレー後の状態に反映される。例では通常単打 {b[0]['pp']:.2f}、二塁死を伴う単打 {b[3]['pp']:.2f}。同じプレーを安打と走塁の2打席に分けていない。MVPの選考規則は維持し、採点訂正で順位が変わる可能性がある。

[試合結果の画面](docs/stage4/result.png) では1打数1安打、左安、0.60 PP。[保存テスト](tests/stage4/archive.js) でケース30の表彰情報付き試合データを隔離ストアへ保存し、重複保存の拒否、再読込後の全データ一致、単打・塁打・走塁死・PP合計を確認した。既存の通算テストも実施。利用者の保存領域を読み替えたり過去の試合を再採点したりしていない。

## 30場面の再現結果

[修正前JSON](docs/stage4/before.json) ／ [修正後JSON](docs/stage4/after.json) ／ [再現条件](tests/stage4/scenes.js) ／ [テスト](tests/stage4/records.js)

守備決着直前の状態を組み立て、実際の確定処理から記録・PPを取得。全ケース1打席1打数。判定が変わったのは{change}件、修正後は30件とも期待どおり。表は判定以外は修正後。走は打者の走塁死、進は追加進塁、被は投手の被安打、刺・補・失は選手に付いた守備側合計。「未」はカバー役を指定しない簡略再現での未割当刺殺。刺＋未とアウト数の一致を検証した。PPは打者の値。

{table('No プレー 期待 前 後 安 塁打 走 進 被 刺 未 補 失 点 アウト PP前 PP後',[[y['number'],y['name'],jp[y['expected']],jp[x['result']],jp[y['result']],*[y[k] for k in 'h tb runOut extra allowed putouts unassigned assists errors runs outs'.split()],x['pp'],y['pp']] for x,y in zip(a,b)])}

## 判定上の限界

送球先を変えた場合や失策がなかった場合の結果は、最初の守備位置からの推定。現実の記録員の裁量までは再現していない。30場面は記録境界の回帰テストで、全てを通常試合で自然発生させたわけではない。1打席の試合終了やサヨナラ場面は、記録確定用に終了処理も呼んだ。自然な試合進行は別のCPU試合と既存テストで確認した。
"""
    Path('BATTING-RECORDS-AUDIT.md').write_text(text,encoding='utf8')
if __name__=='__main__':records()

