from stats import *
def get(name):
    return pd.read_csv(dst/(name+'.csv'))
plots=[]
def plot(title,note,x,y,df,col,lines,scale=1,kind='line'):
    plots.append(dict(title=title,note=note,x=x,y=y,kind=kind,labels=df[col].tolist(),
        series=[dict(name=l,values=(df[k]*scale).round(3).tolist()) for k,l in lines]))
def spread(name,row,col,val,labels):
    t=get(name).pivot(index=row,columns=col,values=val)
    return t.rename(columns=labels).reset_index()
lanes={0:'中央',15:'内角',3:'外角'}
plot('入力のずれとタイミング評価','実装の式と仮想曲線。負は早振り、正は振り遅れ。','基準入力からのずれ（ms）','タイミング評価（%）',get('timing'),'ms',[(f't{w}',f'±{w} ms') for w in [12,30,45,60,80]],100)
r=get("fair-vector")
r=r[(r.bin.abs()<=90)&(r.nf>0)]
s=r.pivot(index='bin',columns='i',values='angle').rename(columns=lanes).reset_index()
plot('実際の打球方向','ミート5・パワー5、両打席。10 ms区分のフェア打球。負が引っ張り、正が流し。','入力時差（ms）','平均方向（度）',s,'bin',[(v,v) for v in lanes.values()])
r=get('dir-sector').set_index('sector').loc[['引','中','流']].reset_index()
r.sector=['引っ張り','中央','流し']
plot('方向別の打球速度','130・145・160 km/h、フェア打球。左右を打者基準に統一。','実測方向','打球速度（km/h）',r,'sector',[('v','平均'),('v90','上位10%境界')],1,'bar')
plot('方向別の打率と長打率','通常CPU戦320試合。接触で打席が終わった公式打数を分母とする。','実測方向','安打・塁打／打数',get('cpu-dir').set_index('sector').loc[['引','中','流']].reset_index(),'sector',[('bat','打率'),('slg','長打率')],1,'bar')
plot('接触の深さと最終品質','同一条件比較用のフェア打球から固定乱数で1,000件抽出。','接触の深さ（%）','最終品質（%）',get('scatter').assign(a=lambda x:x.d*100),'a',[('q','1点＝1接触')],100,'dots')
r=get("league").set_index("name").loc[['live','d50','d0','rescue']].reset_index();r.name=['100%','50%','0%','救済・浅い']
plot('深さの影響と試合結果','各320試合。同じ初期条件で試合を再実行。','残した深さの重み','安打・塁打／打数',r,'name',[('bat','打率'),('slg','長打率')],1,'bar')
a=get('ability')
plot('ミートと接触のしやすさ','パワー5。接触率の分母は入力、芯率は接触。各410入力。','ミート','割合（%）',a[a.P==5],'M',[('contact','接触率'),('core','芯率')],100)
plot('パワーと速度・距離','ミート5。フェア打球の平均。系列ごとに単位が異なる。','パワー','速度・距離',a[a.M==5],'P',[('v','速度 km/h'),('dist','距離 m')])
plots.append(dict(title='能力100通りの比較',note='左右・5コース・41入力。色は指標ごとの最小から最大。打撃結果は練習守備で決着したフェア打球に限定。',kind='heat',data=[dict(name=l,values=a.pivot(index='M',columns='P',values=k).round(3).values.tolist()) for k,l in [('contact','接触率'),('core','芯率'),('v','速度 km/h'),('q','最終品質'),('hit','安打率'),('slg','長打率'),('hr','本塁打率')]]))
plot('球速と打てる時間幅','直球、ミート5・パワー5。入力走査の該当点数×5 ms。','球速（km/h）','入力幅（ms）',get('windows'),'speed',[('touch','接触'),('corems','芯'),('ms50','品質50%以上'),('ms70','品質70%以上')])
p=get('pitch');p=p[(p.group=='native')&(p.bend==0)].copy();p.kind=p.kind.map(dict(normal='直球',slow='遅い球',fast='速球',special='決め球'))
plot('球種別の空振りと弱い当たり','本来の速度・追加変化なし、誤差50 ms。弱打はフェア打球のうち90 km/h未満。','球種','割合（%）',p,'kind',[('miss','空振り／入力'),('weak','弱打／フェア')],100,'bar')
labels={0:'中央',3:'外75%',6:'外際',8:'外+0.5',10:'外+1',15:'内75%',18:'内際',20:'内+0.5',22:'内+1'}
def select(df):
    y=df[df.i.isin(labels)].copy();y['lane']=y.i.map(labels)
    return y
r=select(get('course-positions'));r=r[r.pos=='initial'].set_index('i').loc[[22,20,18,15,0,3,6,8,10]].reset_index()
plot('コース別の打球品質','本塁中央線の境界が基準。標準位置、5打者。＋は球の直径単位。','内角から外角','品質（%）',r,'lane',[('q','平均'),('top5','上位5%平均')],100)
pos={'initial':'標準','near':'本塁寄り','away':'離れる','front':'投手寄り','back':'捕手寄り'}
r=spread('course-positions','i','pos','utility',pos)
plot('立ち位置で狙いを変える','5打者。空振り・ファウルは0として、全入力で平均。','コース','フェア品質／入力（%）',select(r.set_index('i').loc[[18,15,0,3,6]].reset_index()),'lane',[(v,v) for v in pos.values()],100)
r=get('pitchtypes');r['name']=['軟投','技巧','本格','速・荒','豪速']
plot('投手タイプ別の成績','仮想投手140試合。三振率の分母は打席、ほかは打数。','投手タイプ','打率・長打率・三振割合',r,'name',[('bat','被打率'),('slg','被長打率'),('k','三振率')],1,'bar')
plot('打撃チェックと打球速度','能力100通り。画面表示と同じ整数に丸めて区分。フェアの平均。横軸は各区間の下限。','総合評価の下限（%）','速度（km/h）',get('rounded-sweep'),'band',[('v','平均打球速度')])
payload=json.dumps(plots,ensure_ascii=False).replace('NaN','null')
(dst/'charts.json').write_text(payload,encoding='utf8')
template=Path('tests/audit35/view.html').read_text(encoding='utf8')
(dst/'index.html').write_text(template.replace('/*DATA*/',payload),encoding='utf8')

