from tables import *
from itertools import combinations
g=add(raw('A','geo'));f=add(raw('A','fine'))
x=g[g.hitContact==1].copy()
x['perfect']=x.min3.ge(.95)
x['wait']=x.gapMs.gt(.001)
x['over90']=x.d.ge(.9);x['full']=x.d.eq(1);x['zero']=x.d.eq(0)
x['could']=x.reachable-x.d
x['rel']=x.distance/x.range
x['glance']=x.rescue.ge(.8)&x.reachable.lt(.5)
save('extent',x.groupby('perfect').agg(n=('d','size'),median=('d','median'),maximum=('d','max'),entry=('entryD','mean'),first=('firstD','mean'),d=('d','mean'),validPeak=('reachable','mean'),gain=('could','mean'),wait=('wait','mean'),over90=('over90','sum'),full=('full','sum'),zero=('zero','sum'),glance=('glance','sum')).reset_index())
save('depth-hist',agg(x,'binD').sort_values('binD').assign(rate=lambda z:z.n/len(x)))
save('depth-perfect',pd.concat([agg(x[x.min3>=t],'binD').assign(threshold=t) for t in [.95,.90,.80]]))
save('glance',agg(x[x.rescue.ge(.8)],'glance'))
save('zone-results',agg(x.assign(bucket=pd.cut(x.d,[-1,.35,.65,1],labels=['low','mid','high'])),'region bucket'))
save('coarse',raw('A','coarse')['seed applied actual s t z d extend edgeRisk edgeRoll edgeFoul profileFoul foul call outcome'.split()])
# One row per concrete plate encounter. Ranks averaged within each stratum.
corr=[]
def corrrows(k,label,a):
 q=a['t s z d'.split()].dropna()
 for test,p in [('pearson',q),('spearman',q.rank())]:
    c=p.corr()
    corr.append(dict(stratum=k,group=label,metric=test,n=len(q),**{i+j:c.loc[i,j] for i,j in combinations('tszd',2)}))
corrrows('all','all',x)
for k in ['M','side','speed','i','region','use','perfect','P','pos']:
 for label,b in x.assign(use=x.rescue.gt(0)).groupby(k):corrrows(k,label,b)
for k,b in add(raw('A','check')).groupby('group') if (src/'A-check-0.jsonl').exists() else []:corrrows('input',k,b)
save('correlations',pd.DataFrame(corr))
save('scatter',x.sample(1800,random_state=11)['t s z d M P i speed side q'.split()])
# Matched contacts in the same pitch/stance block.
b=x.query("speed==145 and P==5 and side=='R'")
key=['pos','i','step']
t=b.pivot(index=key,columns='M',values='d').dropna()
j=b.set_index(key).loc[t.index].reset_index()
save('matched-meet',j.groupby('M')[['d','s','z','actual','firstD','rescue','q']].mean().reset_index().assign(n=len(t)))
p=x.query("speed==145 and M==5 and side=='R' and i in [0,-75,75,-9975,9975]")
save('matched-power',p.groupby(key).agg(n=('P','size'),uniqueD=('d','nunique'),times=('actual','nunique')).reset_index())
def comparisons(a,idx,changes):
 ans=[];examples=[]
 for key,dx in changes:
    c=a.copy();c[key]-=dx
    m=a.merge(c,on=idx,suffixes=('','2'))
    m=m[m.d.notna()&m.d2.notna()].copy()
    for v in ['d','s','t','z','q']:m['diff'+v]=m[v+'2']-m[v]
    m['worse']=m[['diffs','difft','diffz']].min(axis=1).lt(-1e-6)
    gain=m.diffd.gt(1e-6)
    ans.append(dict(key=key,delta=dx,n=len(m),mean=m.diffd.mean(),absolute=m.diffd.abs().mean(),max=m.diffd.abs().max(),p95=m.diffd.abs().quantile(.95),up=gain.sum(),upAndLoss=(gain&m.worse).sum(),noLoss=(gain&~m.worse).sum(),jump=m.diffd.abs().ge(.1).sum()))
    for label,h in [('gain',m[gain&~m.worse]),('jump',m)]:
      if len(h):examples.append(dict(kind=label,key=key,delta=dx,**h.loc[h.diffd.idxmax(),idx+'bx by applied d t s z q bx2 by2 applied2 d2 t2 s2 z2 q2'.split()].to_dict()))
 save('operations',pd.DataFrame(ans));save('changes',pd.DataFrame(examples))
comparisons(f,'M i step dx dy'.split(),[(k,n) for k in ['step','dx','dy'] for n in ([-10,-5,-1,1,5,10] if k=='step' else [-5,5])])
r=f[f.d.notna()].copy()
r['bestD']=r.d.eq(r.groupby(['M','i']).d.transform('max'))
r['topTSZ']=r.min3.eq(r.groupby(['M','i']).min3.transform('max'))
save('tradeoff',r[r.bestD|r.topTSZ].sort_values('d',ascending=False).drop_duplicates(['M','i','bestD','topTSZ'])['M i step dx dy t s z d q bestD topTSZ'.split()])
# Distinguish an exact fixed position from a choice made on T/S/Z only.
a=x.query("M==5 and P==5 and i==0 and side=='R'").copy()
a['skill']=a.t+a.s+a.z
def best(y):return y.sort_values(['skill','step'],ascending=[False,True]).drop_duplicates('speed')
def same(y):return y.query("pos=='initial' and step==0")
save('pace-depth',pd.concat([h.assign(policy=k) for k,h in [('fixed',same(a)),('time',best(a[a.pos.eq('initial')])),('free',best(a))]])['speed throwSpeed policy pos step applied d t s z q actual stepTravel'.split()])
z=a.pivot(index=['pos','step'],columns='speed',values='d')
d=(z[160]-z[100]).dropna()
gen=np.random.default_rng(614)
# Resample input configurations, not random outcomes.
save('pace-diff',pd.DataFrame([dict(n=len(d),mean=d.mean(),median=d.median(),min=d.min(),max=d.max(),**dict(zip(['lo','hi'],np.quantile(gen.choice(d,(3000,len(d))).mean(axis=1),[.025,.975]))))]))
save('physics',raw('A','clock').query('repro!=1').groupby('dt').agg(n=('d','size'),contact=('d','count'),mean=('d','mean'),applied=('applied','mean'),t=('t','mean'),s=('s','mean'),z=('z','mean'),q=('q','mean'),fouls=('foul','sum'),step=('stepTravel','mean')).reset_index())
