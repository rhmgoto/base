from metrics import *
def d(k):return pd.read_csv(dst/(k+'.csv'))
sides=['base','final']
names=['第3・記録修正後','第4-A']
lanes=[24,23,22,21,20,19,18,17,16,15,14,13,0,*range(1,13)]
labels=['内+2','内+1.5','内+1','内+.75','内+.5','内+.25','内際','内−.25','内90','内75','内50','内25','中央','外25','外50','外75','外90','外−.25','外際','外+.25','外+.5','外+.75','外+1','外+1.5','外+2']
def series(name,v):
    return dict(name=name,values=[None if pd.isna(t) else round(float(t),4) for t in v])
def curve(df,key):return df.set_index('i').reindex(lanes)[key]
def charts():
    plots=[]
    def add(title,y,ss,note='',x='コース　＋は境界の外側（球の直径単位）',ticks=labels,kind='line'):
        plots.append(dict(kind=kind,title=title,note=note,x=x,y=y,labels=ticks,series=ss))
    for key,title,unit in [('q','平均打球品質','Q'),('top5','上位5%の平均品質','Q'),('v','平均打球速度','km/h'),('hit','安打になった割合','安打 / 決着フェア'),('slg','長打率','塁打 / 決着フェア')]:
        add(title,unit,[series(n,curve(d('hold-'+s),key)) for n,s in zip(names,sides)],
            '145 km/h。方式別に選んだ位置と入力時刻で左右・5タイプ各48球。'+('空振りやファウルを除くため、外れた球の高い値には注意。' if key in ['hit','slg'] else '品質は算出分のみ、速度はフェアのみ。'))
    add('品質70%以上の入力幅','ms',[series(n,curve(d('best-'+s).groupby('i',as_index=False).mean(numeric_only=True),'qms')) for n,s in zip(names,sides)],'探索で選んだ位置で、4シード中1回以上成功した10 ms刻みの時刻数を換算。連続区間ではありません。')
    def h(a,b,x):
        u=np.clip((x-a)/(b-a),0,1)
        return u*u*(3-2*u)
    z=np.linspace(0,1,21)
    gain=.78*(1-z)*(1-h(.71,.90,z))*(1-h(-.05,.60,0))
    add('黄色ゾーンと最終倍率','倍率',[series('第3・共通',.32+.46*z),series('第4-A・T=S=1',.32+.46*(z+gain)),series('第4-A・T=S=.70',.32+.46*z)],'計算式から描画。境界差0、接触救済なし。第3と不十分な打撃の線は重なります。','黄色ゾーン評価 Z',z.round(2).tolist())
    add('根元・芯・先端の品質','Q',[series(n+' '+label,curve(d('segment-'+s).query('region==@r'),'q')) for r,label in zip(['root','core','tip'],'根芯先') for n,s in zip(names,sides)],'全位置・全時刻の接触。根は根元、先は先端です。各部位の接触数はコースによって異なります。')
    add('ミートと境界の攻略','フェアかつ Q ≥ .70 / 全入力',[series(n,d('steps-'+s).groupby('M').apply(lambda x:(x.pass70*x.nq).sum()/x.n.sum(),include_groups=False)) for n,s in zip(names,sides)],'左右両際と前後10 ms。ミート5はパワー5、3と10はパワー3と10の混合。','ミート',[3,5,10],'bar')
    g=d('league')
    add('CPU対戦の変化','図中の単位',[series(n,[r.runs,10*r.bat,10*r.slg,100*r.hrRate]) for n,r in zip(names,list(g.itertuples())[1:])],'3回制各320試合。得点は両チーム合計。率の倍率に注意。','指標',['点 / 試合','打率 ×10','長打率 ×10','本塁打 %'],'bar')
    plots.append(dict(kind='heat',title='コースと打者位置',note='探索時の接触品質の平均。未接触は空欄。',cols=['標準','CPU','ベース寄り','離れる','投手寄り','捕手寄り'],rows=labels,data=[dict(name=n,values=json.loads(d('position-'+s).pivot(index='i',columns='pos',values='q').reindex(index=lanes,columns='initial cpu near away front back'.split()).to_json(orient='values',double_precision=3))) for n,s in zip(names,sides)]))
    add('記録訂正の影響','件',[series(n,g.iloc[j][['single','double','triple','fc','runOut']]) for j,n in enumerate(['修正前','修正後'])],'同じ320試合。いずれも打撃は第3段階。','記録',['単打','二塁打','三塁打','野選','走塁死'],'bar')
    data=json.dumps(plots,ensure_ascii=False,allow_nan=False)
    (dst/'plots.json').write_text(data,encoding='utf8')
    html=Path('tests/audit35/view.html').read_text(encoding='utf8')
    for a,b in [('/*DATA*/',data),('STAGE 3.5','STAGE 4-A'),('現行の第3段階を基準に、入力走査・仮想操作・CPU戦を比較','際どいストライクの打ち返し方と、安打・走塁死の記録を検証'),('　/　15','　/　12'),('BATTING-STAGE3-AUDIT','BATTING-STAGE4A'),('縦　ミート　／　横　パワー','縦　コース　／　横　立ち位置'),('M/P','コース'),("z.map((_,i)=>'<th>'+(i+1)","p.cols.map(v=>'<th>'+v"),("'<tr><th>'+(i+1)","'<tr><th>'+p.rows[i]"),("'#976606'","'#976606','#0b799e'"),("Math.min(...z.flat()),hi=Math.max(...z.flat())","0,hi=.65"),("i%Math.ceil(N/11)===0","N===25?[0,4,6,9,12,15,18,20,24].includes(i):i%Math.ceil(N/11)===0")]:
        html=html.replace(a,b)
    (dst/'index.html').write_text(html,encoding='utf8')
if __name__=='__main__':charts()

