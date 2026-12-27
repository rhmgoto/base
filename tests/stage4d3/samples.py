from statsdir import *
def read3(job,v):
 a=read(job,v)
 for k,y in dict(tq=a.t,tc=a.t,w=12,f=0,outside=1,late=1).items():
  a[k]=(a[k].fillna(y) if k in a else y)
 u=((a.t-.915)/(.995-.915)).clip(0,1)
 a['gb']=u*u*(3-2*u)
 a['gz']=a.gz.fillna(a.gb) if 'gz'in a else a.gb
 a['zp']=a.z+a.plus
 a['line']=a.tr.eq('liner')&a.fair.eq(1)
 a['fly']=a.tr.eq('fly')&a.fair.eq(1)
 a['ground']=a.tr.eq('grounder')&a.fair.eq(1)
 a['right']=a.screen.between(11,32)&a.hit
 a['left']=a.screen.between(-32,-11)&a.hit
 a['gap1']=(a.left|a.right)&a.result.eq('single')
 a['weakPerfect']=a['rank'].eq('PERFECT!')&a.q.lt(.45)
 a['perfectQ']=a['rank'].eq('PERFECT!')&a.q.notna()
 a['hbp']=a.call.isin(['deadBall','hbp','hitByPitch'])
 a['aligned']=np.sign(a.i)*a.e
 for k in ['internal','edge','grade','rescue','x','y']:
  if k not in a:a[k]=np.nan
 return a

def summary(a,keys='variant'):
 r=agg(a,keys)
 g=a.groupby(keys.split(),observed=True,dropna=False)
 spec=g['x y axis edge t tc tq w f gb gz outside late d z zp plus init internal rescue grade screen'.split()].mean().join(g['line fly ground left right gap1 weakPerfect perfectQ hbp'.split()].sum())
 spec['pairs']=g.dq.count();spec['dq']=g.dq.mean()
 spec['activated']=g.changed.sum()
 r=r.merge(spec.reset_index(),on=keys.split()).copy()
 r['hardFair']=r.hard/r.fair
 return r

def equal(x,y):
 return x.eq(y)|(x.isna()&y.isna())

def pair(a,b):
 assert len(a)==len(b)
 a['dq']=a.q-b.q
 a['changed']=~equal(a.plus,b.plus)|~equal(a.tq,b.t)
 return a

def verify(a,b,job,prototype=False):
 r=dict(job=job,against='LOW' if prototype else 'BASE',N=len(a))
 for k in 'seed plan trace frames release swung sw contact miss atHit axis x y start end region rescue err t s d z grade rank baseAngle scale afterCourse hbp'.split():
  if k not in a and k not in b:continue
  r[k]=(~equal(a[k],b[k])).sum()
  assert not r[k],(job,k,r[k])
 # afterNoise contains launch-dependent openGrassDrift. Prove its source in drift.js.
 for k in 'afterNoise turn plus q arc tr dir result call v angle dist'.split():
  if k not in a and k not in b:continue
  r['delta'+k]=(~equal(a[k],b[k])).sum()
  if prototype:assert not r['delta'+k],(job,k)
  if k in ('afterNoise','turn'):assert equal(a[k],b[k])[~a.changed].all()
 r['changed']=a.changed.sum()
 r['outsideQ']=((~a.changed)&~equal(a.q,b.q)).sum()
 assert not r['outsideQ']
 assert not (a.dq< -1e-12).any(),job
 return r

spec={'nine':'i e','screen':'i e','grid':'i e pos side','fine':'i e','skills':'M P side i pos e','special':'method side i e pos','move':'move side i pos e','real':'player M P side i e','pace':'pair mph P i','velocity':'kind speed curve i e','mixed':'aim level','field':'parkId club e','danger':'i e','fade':'i e','path':'M P i e','fps':'aim','aim':'e'}
spec['depth']='i e fore'
spec['body']='method pos i'
spec['reverse']='i e'
spec['delivery']='e'
if __name__=='__main__':
 checks=[];overview=[]
 for job,keys in spec.items():
  if not files(job,'BASE'):continue
  b=read3(job,'BASE')
  frames=[]
  for v in variants(job):
   a=pair(read3(job,v) if v!='BASE' else b,b)
   if v=='live':
    checks.append(verify(a,b,job))
    if files(job,'LOW'):checks.append(verify(a,read3(job,'LOW'),job,True))
   frames.append(a)
  a=pd.concat(frames,ignore_index=True)
  save(job,summary(a,'variant '+keys))
  overall=summary(a);overall.insert(0,'job',job);overview.append(overall)
  print(job,len(a),a.open.sum() if 'open'in a else overall.open.sum(),flush=True)
  if job=='skills':
   save('parts',summary(a[a.aligned>0],'variant part'))
   save('ability',summary(a[(a.aligned>0)&(a.i.abs()<10000)],'variant M P'))
   save('skills-reverse',summary(a[a.aligned<0],'variant i'))
  if job=='grid':
   save('hands',summary(a,'variant side'))
   save('map',summary(a[(a.pos=='initial').eq(a.i.abs()<50)],'variant i e'))
  if job=='path':save('paths',summary(a))
  if job=='danger':save('risk-direction',summary(a,'variant i e group5'))
  if job=='fade':save('fade-range',summary(a.copy().assign(band=np.where(a.i.abs()>=10200,'ball',np.where(a.e.abs()>=50,'late','target'))),'variant band'))
  if job=='pace':save('reads',summary(a,'variant pair'))
  if job=='special':save('methods',summary(a,'variant method'))
 save('overview',pd.concat(overview))
 if checks:save('regression',checks)
