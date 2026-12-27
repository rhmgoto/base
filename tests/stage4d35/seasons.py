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
 f=x[x.d.notna()&~x.foul].copy()
 f['deg']=np.degrees(np.arctan2(f.dx,-f.dy))
 f['lane']=np.searchsorted([-32,-11,11,32],f.deg)
 f['of']=f.role.isin(['L','C','R'])&(f.tr=='liner')
 line=f[f.label=='ライン際ライナー']
 c=x[x.display.notna()]
 r.update(pitchesPerGame=len(x)/len(g),strikeouts=round(r['k']*r['pa']),walks=round(r['bb']*r['pa']),swings=int(x.swing.sum()),misses=int(x.miss.sum()),fouls=int(x.foul.sum()),park=f.park.mode()[0],line=len(line),lineH=line.hit.sum(),ofH=f.loc[f.of,'hit'].sum(),ten=(pd.DataFrame(g.scores.tolist()).sum(axis=1)>=10).mean(),lowN=((c.display=='PERFECT!')&c.q.notna()).sum())
 levels=[dict(**meta,level=a,**season(z)) for a,z in g.groupby('level')]
 b=pd.DataFrame(dict(**p['bat'],club=u.a if p['team']=='away' else u.b,meet=p['abilities'].get('meet'),power=p['abilities'].get('power'),side=p['abilities'].get('bats')) for u in g.itertuples() for p in u.players)
 splits=[]
 for k in ['club','side','meet','power']:
  for key,h in b.groupby(k):
   if h.atBats.sum():
    y=h.sum(numeric_only=True)
    splits.append(dict(**meta,group=k,key=key,ab=y.atBats,h=y.hits,tb=y.totalBases,bat=y.hits/y.atBats,slg=y.totalBases/y.atBats,hr=y.homeRuns,xb=y.doubles+y.triples+y.homeRuns))
 lanes=[]
 for key,z in [('all',f),('OF',f[f.of])]:
  for (lane,tr),u in z.groupby(['lane','tr']):
   lanes.append(dict(**meta,group=key,lane=lane,tr=tr,n=len(u),h=u.hit.sum(),single=(u.outcome=='single').sum(),hr=u.homer.sum(),v=u.v.mean(),q=u.q.mean()))
 splits2=[]
 for key,col in [('course',x.plan.map(lambda p:(p or {}).get('course'))),('side',x.side),('type',x.type),('role',x.role)]:
  for j,u in x.groupby(col):
   splits2.append(dict(**meta,group=key,key=j,n=len(u),sw=u.swing.sum(),miss=u.miss.sum(),foul=u.foul.sum(),ab=u.atBat.sum(),hit=u.hit.sum(),hr=u.homer.sum(),nQ=u.q.count(),q=u.q.mean(),hard=(u.q>=.7).sum()))
 scores=[dict(**meta,runs=score,n=count) for score,count in pd.DataFrame(g.scores.tolist()).sum(axis=1).value_counts().items()]
 checks=g[['i','seed','ticks','draws','checksum']].assign(**meta)
 return r,levels,splits,lanes,splits2,scores,checks,bootstrap(g)

rows=[];checks=[];intervals=[];tables={k:[] for k in ['levels','splits','lanes','pitch','scores']}
for job in 'exact prior fresh new hold sea sea2 dirt'.split():
 if 'F0' not in variants(job) or (job=='hold' and 'live' not in variants(job)):continue
 for v in sorted(variants(job),key=lambda v:v!='F0'):
  if sum(1 for f in files(job,v) for l in f.open('rb'))!=320:continue
  cache=root/(job+'-'+v+'.pkl')
  if not cache.exists() or cache.stat().st_mtime<max(Path(__file__).stat().st_mtime,*[f.stat().st_mtime for f in files(job,v)]):
   data=summarize(job,v)
   cache.write_bytes(pickle.dumps(data))
  else:data=pickle.loads(cache.read_bytes())
  r,*parts,check,est=data
  print(job,v,*[round(r[k],5) for k in ['bat','slg','hr','runs','ofRate']],flush=True)
  rows.append(r);checks.append(check)
  for k,y in zip(tables,parts):tables[k].extend(y)
  if v=='F0':base=est
  else:
   for k,y in est.items():
    lo,hi=np.quantile(y-base[k],[.025,.975])
    intervals.append(dict(job=job,variant=v,metric=k,lo=lo,hi=hi))
save('league',rows); save('intervals',intervals)
for k,y in tables.items():save(k,y)
c=save('checks',pd.concat(checks))
for j,z in c.groupby('job'):
 if {'F7','live'}<=set(z.variant):
  assert z[z.variant=='F7'].drop(columns='variant').equals(z[z.variant=='live'].drop(columns='variant')),j

