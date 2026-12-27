from statsdir import *
import hashlib
def load(k,path=post):return pd.read_csv(path/(k+'.csv'))
c=load('checks',pre).query("variant=='R14'").drop(columns='variant')
r=load('checks').query("variant=='live'").drop(columns='variant')
assert len(r)==1280 and c.reset_index(drop=True).equals(r.reset_index(drop=True))
inv=load('invariants')
print(inv[['job','N','q','roll','rank','label','foul','tr']])
assert not inv.loc[:,'speed':'lift'].sum().any()
for job in ['pitch','match','danger','errors','context']:
 a=read(job,'R14');b=read(job,'live')
 assert a[['dir','result','ft','v','angle','dist','q']].equals(b[['dir','result','ft','v','angle','dist','q']])
h=load('hashes',pre)
h['after']=[hashlib.sha256(Path(p).read_bytes()).hexdigest().upper() for p in h.file]
h['changed']=h['after']!=h['hash']
save('hashes',h,post)
assert set(h.loc[h.changed,'file'])=={'script.js','batting-analyzer.js'}
seasons=load('season')
overall=[]
for v,z in seasons.groupby('variant'):
 n=z.ab.sum()
 overall.append(dict(v=v,ab=n,h=z.h.sum(),bat=z.h.sum()/n,slg=(z.slg*z.ab).sum()/n,hr=z.hr.sum(),ofl=z.ofl.sum(),oh=(z.ofl*z.ofRate).sum().round(),ofRate=np.average(z.ofRate,weights=z.ofl),runs=z.runs.mean()))
print(save('total',overall,post))
# Check pre/post drift independently from physical path and park-dependent effects.
paths=[];cpu=[]
for v in ['R0','live']:
 for job in ['exact','prior','fresh','new']:
  for row in records(job,v):
   for p in row['lines']:
    if p.get('tr')!='liner' or p['foul'] or p.get('role') not in ['L','C','R']:continue
    cpu.append(dict(v=v,job=job,label=p['label'],hit=int(p['hit']),xb=int(p['outcome'] in ['double','triple','homer'])))
 for job in ['pitch','match','labels','terrain','context','danger','real','human','errors','fps','fine','pace']:
  a=read(job,v)
  assert not np.isinf(a.select_dtypes(include='number')).any().any()
  assert not (a.fair.eq(1)&a.theta.isna()).any()
  f=a[a.fair.eq(1)]
  for k,y in f.groupby('tr'):
   dirs=y.built.dropna().to_list()
   if dirs:assert np.allclose(np.linalg.norm(dirs,axis=1),1)
   paths.append(dict(v=v,job=job,tr=k,n=len(y),open=(~y.done).sum(),initialDelta=(y.initialDeg-y.dir).abs().median(),landDelta=(y.targetDeg-y.dir).abs().median(),ft=y.ft.mean(),time=y.bt.mean(),distance=y.dist.mean(),angle=y.angle.mean(),speed=y.v.mean(),change=y.change.mean(),maxDist=y.dist.max()))
save('paths',paths,post)
save('outfield',pd.DataFrame(cpu).groupby(['v','job','label']).agg(n=('hit','size'),hit=('hit','sum'),xb=('xb','sum')).reset_index(),post)
for job in ['key','risk']:
 if variants(job):save(job,agg(many(job),'variant e'),pre)

