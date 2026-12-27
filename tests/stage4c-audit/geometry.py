from pathlib import Path
import json,numpy as np,pandas as pd
src=Path('backups/stage4c-audit')
dst=Path('docs/stage4c-audit')
def save(name,x):
 x.to_csv(dst/(name+'.csv'),float_format='%.8g',encoding='utf-8-sig',index=False)
 return x
def raw(v,key):
 return pd.DataFrame(json.loads(s) for file in sorted(src.glob(v+'-'+key+'-*.jsonl')) for s in file.open(encoding='utf8'))
def load(name):return pd.read_csv(dst/(name+'.csv'))
def geom():
 x=raw('A','geo');z=raw('A','clock')
 assert len(x)==24225
 print(len(x),len(z))
 cal=x.d.dropna()
 print(cal.describe())
 (dst/'calibration.json').write_text(json.dumps(dict(mean=cal.mean(),median=cal.median(),power=(cal**.7).mean(),n=len(cal))))
 x['good']=x[['t','s','z']].min(axis=1,skipna=False)>=.95
 x['gap']=x.peak-x.d
 x['bucket']=pd.cut(x.d,[-1,.35,.65,1],labels=['low','mid','high'])
 g=x[x.hitContact==1]
 def sample(y,by):
    f=y.groupby(by,observed=True)
    return f.d.agg(['size','count','mean','median','std','min','max']).join(f.d.quantile([.05,.1,.25,.75,.9,.95]).unstack()).reset_index()
 save('zones',sample(g,['region','bucket']))
 for key in ['M','speed','i','P','pos','side','good']:
    y=x.query('M==5 and P==5 and i==0 and side=="R"') if key=='speed' else x.query('side=="R" and speed==145 and P==5') if key!='P' else x.query('side=="R" and speed==145 and M==5 and i in [0,-75,75,-9975,9975]')
    if key=='side':y=x.query('speed==145 and P==5 and M in [3,5,9]')
    tab=sample(y,[key])
    save('geometry-'+key,tab.merge(y.groupby(key)[['firstD','entryD','actual','peak','gap','s','t','z','rescue','q']].mean(),on=key))
 save('entry',g.groupby('good')['entryD firstD d peak gapMs when at-20 at-15 at-10 at-5 at0 at5 at10 at15 at20'.split()].mean().reset_index())
 save('all-depth',sample(g.assign(all=1),['all']))
 print(load('entry').iloc[:,:7]);print(load('zones').iloc[:,:7])
 save('geometry',x['M P pos side ms i speed d s t z rescue q actual entryD firstD peak gapMs when distance natural range region outcome'.split()])
 for key,by in [('dt',['dt','speed']),('replay',['dt'])]:
    y=z[z.repro.eq(1) if key=='replay' else z.repro.isna()]
    save(key,y.assign(fair=y.outcome.notna()&~y.foul.eq(1),hit=y.outcome.isin(['single','double','triple','homer'])).groupby(by).agg(n=('dt','size'),cnt=('d','count'),applied=('applied','mean'),time=('actual','mean'),s=('s','mean'),t=('t','mean'),z=('z','mean'),d=('d','mean'),q=('q','mean'),velocity=('v','mean'),angle=('angle','mean'),step=('stepTravel','mean'),fouls=('foul','sum'),fair=('fair','sum'),hits=('hit','sum')).reset_index())
 save('clock',z['dt speed seed M P side i ms applied actual d s t z q v angle call foul outcome repro'.split()])
 frame=raw('A','frame')
 save('frame',frame['fps speed i side applied d s t z q v angle call outcome'.split()])
 assert frame.groupby(['speed','i','side'])['d s t z q v angle outcome'.split()].nunique().max().max()==1
 y=x.query("M==5 and P==5 and side=='R' and i==0")
 save('speed-points',y.sort_values(['speed','step']))
 picks=[]
 def add(name,r):
    picks.append(dict(name=name,**{k:r[k] for k in 'M P i side speed step ms pos seed'.split()}))
 for region,k,target in [('core','芯・高い',1),('core','芯・約40%',.40),('core','芯・最小',0),('root','根元・高い',1),('tip','先端・高い',1),('root','根元・浅い',0),('tip','先端・浅い',0)]:
    f=g[g.region==region]
    if target==.4:f=f[f.good & f.M.eq(5)&f.i.eq(0)]
    add(k,f.loc[(f.d-target).abs().idxmin()])
 add('救済最大',g.loc[g.rescue.idxmax()]);add('最接近との差',g.loc[g.gap.idxmax()])
 for speed in [100,160]:add(str(speed)+' km/h',y.query('step==0 and speed==@speed and pos=="initial"').iloc[0])
 for _,r in g.query('P==5 and i==0 and side=="R" and M in [3,5,9] and speed in [100,145,160] and step in [-10,-5,0,5,10] and pos in ["initial","back","near"]').iterrows():add('中央',r)
 (src/'examples.json').write_text(json.dumps(picks,ensure_ascii=False,default=lambda x:x.item()),encoding='utf8')
if __name__=='__main__':geom()

