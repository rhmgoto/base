from statsdir import *
import pickle
sys.path.insert(0,'tests/stage4d-audit')
from league import season, bootstrap

def summarize(job,v):
 g=pd.DataFrame(records(job,v)).sort_values('i').reset_index(drop=True)
 assert list(g.i)==list(range(320,640) if job=='prior' else range(320))
 meta=dict(job=job,variant=v)
 r=dict(**meta,**season(g))
 x=pd.DataFrame(p for row in g.lines for p in row)
 for k in ['active','dq']:
  if k not in x:x[k]=np.nan
 live=x[x.active==1]
 f=x[x.d.notna()&~x.foul].copy()
 f['deg']=np.degrees(np.arctan2(f.dx,-f.dy))
 f['lane']=np.searchsorted([-32,-11,11,32],f.deg)
 f['of']=f.role.isin(['L','C','R'])&(f.tr=='liner')
 line=f[f.label=='ライン際ライナー']
 c=x[x.display.notna()]
 r.update(park=f.park.mode()[0],nActive=len(live),activeRate=len(live)/len(c),activeSw=len(live)/x.swing.sum(),deltaQ=live.dq.mean(),paired=live.dq.count(),activeQ=live.q.mean(),activeH=live.hit.sum(),activeHR=live.homer.sum(),activeAB=live.atBat.sum(),activeFoul=live.foul.sum(),line=len(line),lineH=line.hit.sum(),ofH=f.loc[f.of,'hit'].sum(),ten=(pd.DataFrame(g.scores.tolist()).sum(axis=1)>=10).mean(),lowN=((c.display=='PERFECT!')&c.q.notna()).sum())
 levels=[dict(**meta,level=a,**season(z)) for a,z in g.groupby('level')]
 b=pd.DataFrame(dict(**p['bat'],club=u.a if p['team']=='away' else u.b,meet=p['abilities'].get('meet'),power=p['abilities'].get('power'),side=p['abilities'].get('bats')) for u in g.itertuples() for p in u.players)
 splits=[]
 for k in ['club','side','meet','power']:
  for key,h in b.groupby(k):
   if h.atBats.sum():
    y=h.sum(numeric_only=True)
    splits.append(dict(**meta,group=k,key=key,ab=y.atBats,h=y.hits,tb=y.totalBases,bat=y.hits/y.atBats,slg=y.totalBases/y.atBats,hr=y.homeRuns,xb=y.doubles+y.triples+y.homeRuns))
 lanes=[]
 for key,z in [('all',f),('OF',f[f.of]),('active',f[f.active==1])]:
  for (lane,tr),u in z.groupby(['lane','tr']):
   lanes.append(dict(**meta,group=key,lane=lane,tr=tr,n=len(u),h=u.hit.sum(),single=(u.outcome=='single').sum(),hr=u.homer.sum(),v=u.v.mean(),q=u.q.mean()))
 splits2=[]
 for key,col in [('course',x.plan.map(lambda p:(p or {}).get('course'))),('side',x.side),('active',x.active),('type',x.type),('role',x.role)]:
  for j,u in x.groupby(col):
   splits2.append(dict(**meta,group=key,key=j,n=len(u),sw=u.swing.sum(),miss=u.miss.sum(),foul=u.foul.sum(),ab=u.atBat.sum(),hit=u.hit.sum(),hr=u.homer.sum(),nQ=u.q.count(),q=u.q.mean(),deltaQ=u.dq.mean(),nActive=u.active.sum(),hard=(u.q>=.7).sum()))
 scores=[dict(**meta,runs=score,n=count) for score,count in pd.DataFrame(g.scores.tolist()).sum(axis=1).value_counts().items()]
 checks=g[['i','seed','ticks','draws','checksum']].assign(**meta)
 return r,levels,splits,lanes,splits2,scores,checks,bootstrap(g)

rows=[];checks=[];intervals=[];tables={k:[] for k in ['levels','splits','lanes','pitch','scores']}
for job in 'exact prior fresh new hold sea dirt'.split():
 if 'BASE' not in variants(job) or (job=='hold' and 'live' not in variants(job)):continue
 for v in sorted(variants(job),key=lambda v:v!='BASE'):
  if sum(1 for f in files(job,v) for l in f.open('rb'))!=320:continue
  cache=root/(job+'-'+v+'.pkl')
  if not cache.exists() or cache.stat().st_mtime<max(Path(__file__).stat().st_mtime,*[f.stat().st_mtime for f in files(job,v)]):
   data=summarize(job,v)
   cache.write_bytes(pickle.dumps(data))
  else:data=pickle.loads(cache.read_bytes())
  r,*parts,check,est=data
  print(job,v,*[round(r[k],5) for k in ['bat','slg','hr','runs','ofRate','deltaQ']],flush=True)
  rows.append(r);checks.append(check)
  for k,y in zip(tables,parts):tables[k].extend(y)
  if v=='BASE':base=est
  else:
   for k,y in est.items():
    lo,hi=np.quantile(y-base[k],[.025,.975])
    intervals.append(dict(job=job,variant=v,metric=k,lo=lo,hi=hi))
save('league',rows); save('intervals',intervals)
for k,y in tables.items():save(k,y)
c=save('checks',pd.concat(checks))
for j,z in c.groupby('job'):
 if {'LOW','live'}<=set(z.variant):
  assert z[z.variant=='LOW'].drop(columns='variant').equals(z[z.variant=='live'].drop(columns='variant')),j
