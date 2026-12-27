from samples import *
src=Path('tests/stage4d-audit')
base=(src/'index.html').read_text(encoding='utf-8-sig')
styles=base.split('</style>')[0].split('<style>')[1].replace('/*STYLE*/',(src/'style.css').read_text(encoding='utf-8-sig'))
js=base[base.index('const palette'):base.index('const series=')]
# Filters use only real, atomic trials. No filling missing cells with zero.
variants3=['BASE','live','MID','ZONE']
labels={'BASE':'4-D.2','live':'正式版','MID':'E-MID','ZONE':'ZONE'}
fields='source variant side i e M P part pos t tc tq gb gz plus q v dist theta hit hard fair sw tb'.split()
atomic=[]
for job in ['grid','skills']:
 for v in variants3:
  if not files(job,v):continue
  a=read3(job,v)
  a['source']=job
  a['part']=a.part.astype('string').fillna('none')
  atomic.extend(json.loads(a[fields].to_json(orient='values',double_precision=5)))

charts=[]
def graph(title,note,head,rows,bars=False):
 charts.append([title,note,head,rows,bars])
def compare(k,df,idx,metric,name,vs=['BASE','live'],note='',bars=True):
 p=df.pivot(index=idx,columns='variant',values=metric).sort_index()
 graph(k,note,[name]+[labels.get(v,v) for v in vs],[[str(x)]+[row[v] for v in vs] for x,row in p.iterrows()],bars)
def smooth(x):
 x=min(max(x,0),1)
 return x*x*(3-2*x)
def curve(e,w):
 return 1/(1+(max(0,abs(e)-w)/52)**2)
def gate(t):return smooth((t-.915)/(.995-.915))
def theoretical(e,x):
 xx=abs(x)
 knots=[0,11.939311728,23.878623456,35.817935184,52.339313388];y=[0,3,8,13,18]
 j=next((k for k in range(1,4) if xx<=knots[k]),4)
 f=(y[j-1]+(y[j]-y[j-1])*smooth((xx-knots[j-1])/(knots[j]-knots[j-1])))/18 if x*e>0 else 0
 w=12+f*13
 b,c=curve(e,12),curve(e,w)
 g=gate(b)
 return [e,b,c,b,w,g,g+.4*(1-smooth((abs(e)-30)/20))*(gate(c)-g)]
for i,(title,x,idx) in enumerate([('基本タイミング',0,[1]),('内角の早振り',-52,[1,2]),('外角の遅振り',52,[1,2]),('品質へ渡すタイミング',52,[1,2,3])]):
 graph(title,'理論値・境界内。早い入力が負、遅い入力が正。Tq は Tb に一致。',['ms']+['','Tb','Tc','Tq'][idx[0]:idx[-1]+1],[[e]+[theoretical(e,x)[j] for j in idx] for e in range(-100,101,2)])
graph('コースと満点幅 W','理論値・横軸は打者基準の座標差。幅は ms。',['Δx','早振り','遅振り'],[[x,theoretical(-30,x)[4],theoretical(30,x)[4]] for x in range(-56,57)])
nine=view('nine')
focus=nine[(nine.i.abs()==9975)&(nine.i*nine.e>0)&(nine.e.abs()==30)]
for title,vs in [('直接補正 α の影響',['BASE','Q','ZONE','MID']),('発動度 β の影響',['BASE','SOFT','LIGHT','LOW','ZONE'])]:
 compare(title,focus,'i','q','端',vs,'実測平均Q。負は内角。SOFT・LIGHT・LOW は幅25、ZONE は幅28。')
graph('黄色ゾーンの発動度','理論値・外角端。実際の救済量には芯や位置の条件も掛かる。',['ms','旧 G','新 Gz'],[[e]+theoretical(e,52)[5:] for e in range(0,61)])
fine=view('fine')
for x,t in [(0,'中央'),(-9975,'内角端'),(9975,'外角端')]:
 compare(t+'の打球品質',fine[fine.i==x],'e','q','ms',note='実測・1ms刻み各4試行。Qのない入力は線を切って表示。',bars=False)
for m in 'q dq hardFair hitSw tbFair'.split():charts.append(m)
for i,name,sign in [(-9975,'内角引っ張り',-1),(9975,'外角流し打ち',1),(-9975,'内角流し打ち',1),(9975,'外角引っ張り',-1)]:
 compare(name,nine[(nine.i==i)&(nine.e*sign>=0)],'e','q','ms',variants3,'実測Q。逆方向の指定でも接触しない場合は空欄。')
graph('境界の外での減衰','理論係数。横軸は球の直径を1とする境界からの距離。',['球','OFF-0','OFF-1','採用','OFF-3'],[[x/100,1]+[1-smooth(x/d) for d in [10,20,30]] for x in range(36)])
graph('時間差での減衰','理論係数。Tb と方向には掛けない。',['ms','なし','35–60','30–50','32–45'],[[x,1]+[1-smooth((x-a)/(b-a)) for a,b in [(35,60),(30,50),(32,45)]] for x in range(20,66)])
parts=view('parts')
parts['part']=pd.Categorical(parts.part,'root rootEdge inside core outside tipEdge tip'.split(),ordered=True)
compare('バット上の接触位置',parts,'part','q','位置',note='実測Q。範囲境界からの距離を芯の長さで規格化。')
ability=view('ability').copy()
compare('ミートとパワー',ability.assign(pair=ability.M.astype(str)+'/'+ability.P.astype(str)),'pair','q','M/P',note='適方向、ストライク。位置3条件での実測平均Q。')
compare('左右打者',view('hands'),'side','q','打席',variants3,'19コース格子での平均Q。')
compare('球速の読み',view('reads'),'pair','hitSw','実際／予想',note='実測安打／振。詳しい組み合わせは下の表。')
compare('方向の再現性',nine[nine.i==0],'e','correctSw','ms',note='中央での狙い3方向一致／振。')
field=view('field')
for e,name,col in [(25,'右中間','right'),(-25,'左中間','left')]:
 a=field[field.e==e].copy()
 a['key']=a.parkId.str[:3]+'-'+a.club.str[:3]
 a['ratio']=a[col]/a.sw
 compare(name+'方向の安打',a,'key','ratio','球場・守備',['BASE','LOW'],'中央。大花火 fir、潮風 shi。守備は侍 sam、ドジャース dod。LOWは採用試作。')
risk=view('danger').copy()
risk['key']=risk.i.astype(str)+'/'+risk.e.astype(str)
compare('反復入力',risk,'key','hitSw','コース/ms',['BASE','MID','live'],'独立系列、条件別各1,000振。安打／振。')
cpu=view('league')
short=cpu[cpu.job=='exact']
def seasonChart(title,frame,cols,names,note='同じ初期条件で各320試合。'):
 graph(title,note,['方式']+names,[[labels.get(r.variant,r.variant)]+[r[k] for k in cols] for _,r in frame.iterrows()],True)
for title,cols in [('打率',['bat']),('長打率',['slg']),('二・三塁打',['double','triple']),('本塁打',['hr']),('平均合計得点',['runs'])]:
 seasonChart('CPU '+title,short,cols,['二塁打','三塁打'] if len(cols)>1 else [title])
levels=view('levels')
compare('難易度別の打率',levels[levels.job=='exact'],'level','bat','難易度',note='exact・両チーム合計。')
compare('球場別の打率',cpu[cpu.job.isin(['sea','dirt','exact'])],'park','bat','球場',note='大花火はexact。潮風と青空は相互に共通の追加系列。')
compare('外野担当ライナー安打率',cpu,'job','ofRate','系列',note='担当が左・中・右のライナー限定。')
compare('正式版と4-D.2',cpu[cpu.job.isin(['exact','prior','fresh','new','hold'])],'job','slg','系列',note='長打率。独立系列は hold。総合成績は league.csv 参照。')
assert len(charts)==39
def encode(x):
 return json.dumps(x,ensure_ascii=False,allow_nan=False,separators=(',',':'))
def clean(x):
 if isinstance(x,list):return [clean(y) for y in x]
 if isinstance(x,str) or isinstance(x,bool):return x
 return None if pd.isna(x) else round(float(x),6)
template=Path('tests/stage4d3/view.html').read_text(encoding='utf8')
(out/'index.html').write_text(template.replace('/*CSS*/',styles).replace('/*LIB*/',js).replace('/*DATA*/',encode([fields,atomic,clean(charts)])),encoding='utf8')
