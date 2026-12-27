from pathlib import Path
import json,math,sys
import pandas as pd,numpy as np
root=Path('backups/direction')
pre=Path('docs/stage4d1-audit')
post=Path('docs/stage4d2')
out=pre
def save(name,r,where=None):
 if not isinstance(r,pd.DataFrame):r=pd.DataFrame(r)
 r.to_csv((where or out)/(name+'.csv'),encoding='utf-8-sig',float_format='%.7g',index=False)
 return r
def files(job,v):return sorted(root.glob(f'{job}-{v}-*.jsonl'))
def variants(job):return sorted({f.stem.split('-')[1] for f in root.glob(job+'-*.jsonl')})
def records(job,v):
 return [json.loads(l) for f in files(job,v) for l in f.open(encoding='utf8')]
def vec(v,origin=(0,0)):
 return math.degrees(math.atan2(v[0]-origin[0],origin[1]-v[1])) if isinstance(v,list) and isinstance(origin,(list,tuple)) else np.nan
def read(job,v):
 a=pd.DataFrame(records(job,v))
 if a.empty:raise ValueError(job+v)
 for k in 'axis start end region err dir ui x y profile pre before built initial origin target infield outfield result lastPoint catch role tr q arc t s d z v dist angle bt plus ft baseAngle'.split():
  if k not in a:a[k]=np.nan
 a['variant']=v
 a['fair']=a.contact-a.foul
 a['done']=a.result.notna() & a.fair.eq(1)
 a['miss']=a.sw-a.contact
 a['tb']=a.result.map(dict(single=1,double=2,triple=3,homer=4)).fillna(0)
 a['hit']=a.tb>0;a['xb']=a.tb>1;a['hr']=a.tb==4
 a['core']=a.region.eq('core')&a.fair.eq(1)
 a['hard']=(a.q>=.7)&a.fair.eq(1)
 a['theta']=a.dir.where(a.fair.eq(1))
 a['sideSign']=np.where(a.side.eq('R'),1,-1)
 a['screen']=a.dir*a.sideSign
 for k in 'profile pre before built'.split():a[k+'Deg']=a[k].map(vec)*a.sideSign
 for k in 'initial target catch infield outfield lastPoint'.split():a[k+'Deg']=[vec(p,o) for p,o in zip(a[k],a.origin)]*a.sideSign
 a['base']=a.baseAngle*a.sideSign
 a['offset']=(a.theta-a.base).abs()
 a['change']=(a.theta-a.profileDeg).abs()
 a['secondary']=(a.builtDeg-a.beforeDeg).abs().where(a.fair.eq(1))
 a['n5']=a.offset.le(5)
 for j,(lo,hi) in enumerate([(0,5),(5,10),(10,15),(15,25),(25,180)]):a['band'+str(j)]=(a.offset<=hi)&(a.offset>=0 if j==0 else a.offset>lo)
 aim=a.aim if 'aim'in a else a.e
 if job in ('match','solo','pitch','screen','danger','labels','real','context','terrain'):aim=a.e
 a['goal']=np.sign(aim)*(aim.abs()>12 if job!='human' else 1)
 a['sector']=a.ui.map({'引っ張り':-1,'センター返し':0,'流し打ち':1})
 a['correct']=a.sector.eq(a.goal)&a.fair.eq(1)
 a['rev']=(a.sector*a.goal==-1)&a.fair.eq(1)
 a['got']=a.correct&a.hit
 a['good']=a.correct&a.hard
 a['solid']=a.correct&a.core
 a['pull']=a.sector.eq(-1)&a.fair.eq(1);a['center']=a.sector.eq(0)&a.fair.eq(1);a['push']=a.sector.eq(1)&a.fair.eq(1)
 a['goal5']=np.searchsorted([-37.5,-12.5,12.5,37.5],aim)
 a['group5']=np.where(a.fair==1,np.searchsorted([-32,-11,11,32],a.dir),np.where(a.foul==1,5,6))
 a['five']=(a.goal5==a.group5)
 a['adjacent']=(abs(a.goal5-a.group5)<=1)&a.fair.eq(1)
 a['og']=a.role.isin(['L','C','R'])&a.tr.eq('liner')&a.fair.eq(1);a['oh']=a.og&a.hit
 a['outs']=a.result.eq('out')
 for k in ['v','angle','dist','bt']:a[k]=a[k].where(a.fair==1)
 u=(a.axis-a.start)/(a.end-a.start)
 a['part']=pd.cut(u,[-np.inf,-.08,.08,.38,.62,.92,1.08,np.inf],labels=['root','rootEdge','inside','core','outside','tipEdge','tip'])
 return a
def agg(a,keys='variant'):
 g=a.groupby(keys.split(),observed=True,dropna=False)
 r=g['sw miss contact foul fair done core hard pull center push correct rev solid good got hit xb hr tb five adjacent n5 band0 band1 band2 band3 band4 outs og oh'.split()].sum()
 r.insert(0,'N',g.size())
 r['open']=r.fair-r.done
 for k in 'miss contact foul fair correct rev got hit xb hr tb five adjacent'.split():r[k+'Sw']=r[k]/r.sw
 for k in 'pull center push hit correct rev xb tb hr n5 band0 band1 band2 band3 band4 outs'.split():r[k+'Fair']=r[k]/r.fair
 r['coreRate']=r.solid/r.core;r['hardRate']=r.good/r.hard;r['contactRate']=r.correct/r.contact;r['ofRate']=r.oh/r.og
 r['nQ']=g.q.count()
 r=r.join(g['err base theta q s v angle dist bt change secondary ft offset'.split()].mean())
 r['sd']=g.theta.std()
 for p in [10,25,50,75,90]:r['p'+str(p)]=g.theta.quantile(p/100)
 return r.reset_index()
def many(job,vs=None):
 return pd.concat([read(job,v) for v in vs or variants(job)],ignore_index=True)
def view(name):return pd.read_csv(out/(name+'.csv'))
