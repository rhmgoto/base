from statsdir import *
from collections import defaultdict
maps=defaultdict(list)
def table(key,a,k=''):
 if not a.empty:maps[key].append(agg(a,('variant '+k).strip()))
times=[-50,-25,0,25,50]
def geometry(a):
 f=a[a.fair==1].copy()
 f['abs']=f.theta.abs()
 f['depth']=np.select([f.dist<=50,f.dist<=95],['short','middle'],'deep')
 f['lane']=pd.cut(f.theta,[-100,-44,-32,-11,-4,4,11,32,44,100]).astype(str)
 table('directions',f,'group5')
 table('gaps',f,'lane depth')
 table('receivers',f,'tr role')
 table('reissue',f,'tr')
 table('ballLabels',f,'label')
 rows=[]
 for k,e in zip([-49,-38,-21,0,21,38,49],[-65,-50,-25,0,25,50,65]):
  t=a[a.e==e]
  zone='outfield' if abs(k)==21 else 'infield'
  band=lambda x:(x-k).abs()<=5
  proxy=band(t.theta)
  actual=band(t[zone+'Deg']) & (t.tr.isin(['liner','fly']) if zone=='outfield' else t.tr.eq('grounder')) & t.fair.eq(1)
  rows.append(dict(variant=a.variant.iat[0],goal=k,e=e,sw=t.sw.sum(),angle=proxy.sum(),angleHit=(proxy&t.hit).sum(),cross=actual.sum(),crossHit=(actual&t.hit).sum(),hitSw=(actual&t.hit).sum()/len(t)))
 maps['seven'].append(pd.DataFrame(rows))
def matrix(a,key):
 m=a.groupby(['variant',key,'group5']).size().unstack(fill_value=0).reindex(columns=range(7),fill_value=0)
 maps['matrix'].append(m.div(m.sum(axis=1),axis=0).assign(N=m.sum(axis=1)).reset_index())
def verify(job,base,a):
 a=a.sort_values(['e','seed'],kind='stable').reset_index(drop=True)
 b=base.sort_values(['e','seed'],kind='stable').reset_index(drop=True)
 assert len(a)==len(b),(job,len(a),len(b))
 assert (a.seed==b.seed).all()
 r=dict(job=job,variant=a.variant.iat[0],N=len(a))
 for k in 'speed release eta swung contact x y err progress axis start end region t s d z plus init internal q roll rank weight arc lift label foul tr dir'.split():
  if k not in a or k not in b:continue
  x=a[k];y=b[k];r[k]=(~(x.eq(y)|(x.isna()&y.isna()))).sum()
 maps['invariants'].append(pd.DataFrame([r]))
def extract(job,a):
 v=a.variant.iat[0]
 if job in ('screen','pitch','fine','danger','factor'):
  table(job,a[a.i==0],'e')
 if job=='factor':table('edgeTest',a[a.i!=0],'i')
 if job=='pitch':
  geometry(a)
  matrix(a[a.e.isin(times)],'e')
  for e,t in a[a.e.isin([-30,0,30])].groupby('e'):
   h,edges=np.histogram(t.theta.dropna(),bins=np.arange(-90,91,5))
   maps['density'].append(pd.DataFrame(dict(variant=v,e=e,angle=edges[:-1]+2.5,n=h,fraction=h/h.sum())))
  t=a[a.e.isin([-30,0,30])]
  table('prime',t)
  table('primeLiner',t[(t.tr=='liner')&t.hard],'e')
  fields='variant e seed plan swung atHit x y axis region t s d z plus q base profileDeg preDeg beforeDeg builtDeg initialDeg theta targetDeg lastPointDeg catchDeg tr role result'.split()
  maps['examples'].append(a.groupby(['e','tr'],dropna=False).head(2)[fields])
 if job=='match':
  for k,g in [('bats','side e'),('ability','M P'),('regions','part'),('position','pos i e'),('course','i e'),('detail','side M P pos i e')]:table(k,a,g)
 if job=='danger':
  table('repeatLanes',a,'e group5')
  table('repeatPlay',a,'e tr')
 if job in ('human','errors','fps','pace','real','terrain','context','labels'):
  fields=dict(human='model',errors='sigma',fps='frame',pace='mph pair',real='player M P side e',terrain='parkId club e',context='aim sigma',labels='method side')
  table(job,a,fields[job])
  if job=='terrain':
   assert a.roster.nunique()==3
   assert (a.park.dropna()==a.parkId[a.park.notna()]).all()
  if job in ('errors','fps','context'):
   table(job+'Targets',a,fields[job].split()[-1]+' aim' if job!='context' else 'aim kind')
  if job=='context':
   table('varied',a,'aim')
   table('variedBats',a,'aim side M P')
  if job=='fps':
   a['wait']=a.swung-a.idealPlan
   maps['frameLag'].append(a.groupby(['variant','frame']).wait.agg(['count','mean','median','max']).reset_index())
 if job=='fine':
  t=a.sort_values(['seed','e']);d=t.groupby('seed').theta.diff()
  maps['jumps'].append(t.assign(step=d).groupby(['variant','e']).step.agg(['mean','min','max','count']).reset_index())
def main():
 final='live' in sys.argv
 for job in 'factor screen pitch fine match errors fps danger context terrain real labels human pace'.split():
  if final and job in ['factor','screen']:continue
  todo=[v for v in variants(job) if (v in ['R0','live'] if final else v not in ['live','undefined'])]
  if not todo:continue
  print(job,*todo,flush=True)
  for v in sorted(todo,key=lambda v:v!="R0"):
   a=read(job,v)
   if job=='pitch' and len(a)<7000:continue
   if v=='R0':base=a
   elif job not in ('factor','screen'):verify(job,base,a)
   extract(job,a)
 for name,t in maps.items():save(name,pd.concat(t),post if final else pre)
if __name__=='__main__':main()
