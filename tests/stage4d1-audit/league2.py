from statsdir import *
sys.path.insert(0,'tests/stage4d-audit')
import league as L
cache=root/'cpu'
cache.mkdir(exist_ok=True)
def summarize(job,v):
 g=pd.DataFrame(records(job,v)).sort_values('i').reset_index(drop=True)
 assert len(g)==320 and g.seed.nunique()==160
 scores=pd.DataFrame(g.scores.tolist())
 totals=scores.sum(axis=1)
 x=pd.DataFrame(dict(line,level=h.level,club=h.a if line['team']=='away' else h.b,orderTeam='first' if line['team']==h.first else 'second',game=h.i) for h in g.itertuples() for line in h.lines)
 f=x[x.d.notna()&~x.foul].copy()
 r=L.season(g)
 r.update(K=round(r['k']*r['pa']),zero=(totals==0).mean(),shutout=(scores.min(axis=1)==0).mean(),many=(totals>=10).mean(),extra=(x.groupby('game').inning.max()>3).mean(),avgDist=f.dist.mean(),infieldHit=(f.hit&f.role.isin(['SS','P','2B'])).mean())
 res={'season':[r],'scores':[dict(score=k,n=n) for k,n in totals.value_counts().items()],'groups':[],'trajectory':[],'checks':g['i seed level ticks draws checksum'.split()].to_dict('records')}
 x['highM']=x.m>=9;x['highP']=x.p>=9
 for name in ['level','club','orderTeam','hand','highM','highP']:
  for key,z in x.groupby(name):
   res['groups'].append(dict(group=name,k=str(key),ab=z.atBat.sum(),bat=z.hit.sum()/z.atBat.sum(),hr=z.homer.sum(),hrAB=z.homer.sum()/z.atBat.sum(),runs=z.runs.sum(),games=z.game.nunique(),runsGame=z.runs.sum()/z.game.nunique()))
 for key,z in f.groupby('label'):
  res['trajectory'].append(dict(label=key,n=len(z),hit=z.hit.sum(),xb=z.outcome.isin(['double','triple','homer']).sum(),hitRate=z.hit.mean(),theta=np.degrees(np.arctan2(z.dx,-z.dy)).abs().mean()))
 np.savez(cache/(job+v+'.npz'),**L.bootstrap(g))
 for table,arr in res.items():save(job+'-'+v+'-'+table,pd.DataFrame(arr).assign(job=job,variant=v),cache)
for job in ['exact','prior','fresh','new']:
 for v in variants(job):
  if not (cache/(job+'-'+v+'-checks.csv')).exists():
   print(job,v,flush=True);summarize(job,v)
for path,after in [(pre,False),(post,True)]:
 path.mkdir(exist_ok=True)
 for key in ['season','scores','groups','trajectory','checks']:
  t=pd.concat(pd.read_csv(f) for f in cache.glob('*-'+key+'.csv'))
  t=t[t.variant.isin(['live','R0']) if after else t.variant.ne('live')].sort_values(['job','variant'])
  save(key,t,path)
 res=[]
 for job,v in t[['job','variant']].drop_duplicates().values:
  if v=='R0':continue
  base=np.load(cache/(job+'R0.npz'));new=np.load(cache/(job+v+'.npz'))
  for name in base.files:
   lo,hi=np.quantile(new[name]-base[name],[.025,.975]);res.append(dict(job=job,variant=v,k=name,lo=lo,hi=hi))
 if res:save('intervals',res,path)
