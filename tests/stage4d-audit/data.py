import sys,json,math
from pathlib import Path
import pandas as pd,numpy as np
raw=Path('backups/stage4d-audit')
out=Path('docs/stage4d-audit')
major=['A','B3','C','D3','E2b']
combo=['R5','R6','E2b_R5','E2b_R6']
def save(name,x):
 if not isinstance(x,pd.DataFrame):x=pd.DataFrame(x)
 x.to_csv(out/(name+'.csv'),encoding='utf-8-sig',index=False,float_format='%.7g')
 return x
def variants(job):return sorted(set(f.stem.split('-')[1] for f in raw.glob(job+'-*.jsonl')))
def rows(job,v='A'):
 return [json.loads(l) for f in sorted(raw.glob(job+'-'+v+'-*.jsonl')) for l in f.open(encoding='utf8')]
def gate(t):
 u=((t-.915)/.08).clip(0,1)
 return u*u*(3-2*u)
def prep(job,v):
 a=pd.DataFrame(rows(job,v))
 assert len(a),job+v
 a['variant']=v
 a['pos']=a.pos.map(str)
 a['base']=1/(1+((a.err.abs()-12).clip(lower=0)/52)**2)
 a['gate']=a.gate if v.startswith('E') else gate(a.course if v=='P5' else a.t)
 a['z2']=a.z+a.plus
 a['boost']=(a.plus>0).where(a.contact==1)*1.
 a['fair']=a.contact-a.foul
 a['miss']=a.sw-a.contact
 a['done']=(a.result.notna()&(a.fair==1)).astype(int)
 a['tb']=a.result.map(dict(single=1,double=2,triple=3,homer=4)).fillna(0)
 a['H']=a.tb>0
 a['HR']=a.tb==4
 a['two']=a.tb==2
 a['three']=a.tb==3
 a['hard']=(a.q>=.7)&(a.fair==1)
 a['ofl']=a.role.isin(['L','C','R'])&(a.tr=='liner')&(a.fair==1)
 a['ofh']=a.ofl&a.H
 for t in ['grounder','liner','fly']:a[t]=(a.tr==t)&(a.fair==1)
 a['weak']=a.grounder&(a.q<.5)
 a['ordinary']=a.fly&(a.v<130)
 a['aim']=a.aim if 'aim'in a else np.sign(a.e)*(a.e.abs()>20.8)
 a['ui3']=a.ui.map({'引っ張り':-1,'センター返し':0,'流し打ち':1})
 a['degree']=a.dir.where(a.fair==1)
 for j,k in enumerate(['pull','middle','push']):a[k]=(a.ui3==j-1)&(a.fair==1)
 a['correct']=a.ui3.eq(a.aim)&(a.fair==1)
 a['reverse']=a.ui3.mul(a.aim).eq(-1)&(a.fair==1)
 for k in ['hard','H','two','three','HR']:a['ok'+k]=a.correct&a[k]
 a['okXB']=a.correct&(a.tb>1)
 a['perfect']=a['rank'].eq('PERFECT!')
 a['conflict']=a.perfect&(a.q<.45)
 a['late']=a.perfect&(a.err.abs()>=50)
 a['cover']=a.perfect&~((a.base*a.s>=.945**2)&(a.base>=.9)&(a.s>=.9))
 a['point']=np.floor(100*np.sqrt(a.s*(a.course if v.startswith('E') or v=='P9' else a.t))+.5)
 for k in 'v angle dist bt'.split():a[k]=a[k].where(a.fair==1)
 return a
def same(a,b):
 for k in 'M P i seed e side pos contact x y s d z err sw'.split():pd.testing.assert_series_equal(a[k],b[k],check_exact=True)
def agg(a,keys='variant'):
 g=a.groupby(keys.split(),dropna=False,sort=True)
 y=g['sw contact miss foul fair done H two three HR tb hard arc grounder liner fly weak ordinary pull middle push correct reverse okhard okH okXB okHR ofl ofh perfect conflict late cover'.split()].sum()
 y.insert(0,'N',g.size())
 y['open']=y.fair-y.done
 y['nQ']=g.q.count()
 y['nGrade']=g['rank'].count()
 for k in 'contact miss foul fair H HR tb hard pull middle push correct reverse okhard okH okXB okHR weak ordinary'.split():y[k+'Sw']=y[k]/y.sw
 for k in 'pull middle push H grounder liner fly correct reverse arc'.split():y[k+'Fair']=y[k]/y.fair
 y['arcContact']=y.arc/y.contact
 y['ofRate']=y.ofh/y.ofl
 y['perfectRate']=y.perfect/y.nGrade
 y['conflictRate']=y.conflict/y.nGrade
 z=g['err t base s d z plus z2 boost gate init internal q lift v angle dist bt degree point'.split()].mean()
 z['sd']=g.degree.std()
 return y.join(z).reset_index()
def spread(a):
 g=a.groupby(['variant','e'])
 r=agg(a,'variant e').set_index(['variant','e']).copy()
 for p in [10,25,50,75,90]:r['p'+str(p)]=g.degree.quantile(p/100)
 for tol in [5,10,15]:
  k='within'+str(tol)
  a[k]=(a.degree-a.aim*25).abs()<=tol
  r[k]=g[k].sum()/r.fair
  r[k+'Sw']=g[k].sum()/r.sw
 for n in ['openGrassDrift','grounderSpread','centerDrift','spin']:
  if n in a:
   a['on']=a[n].abs()>0
   r[n+'Rate']=g.on.mean()
   r[n+'Max']=g[n].max()
 a['band']=np.where(a.foul==1,np.where(a.dir<0,-4,4),np.searchsorted([-30,-15,-7.5,7.5,15,30],a.dir,side='right')-3)
 return r.join(a.groupby(['variant','e','band']).size().unstack(fill_value=0).add_prefix('bin')).reset_index()
def ci(a,b,job):
 same(a,b)
 # Preserve the input / RNG unit when the same draw is reused across strata.
 r=[]
 for k in ['hard','correct','H','tb','HR','q','plus','perfect']:
  diff=(b[k]*1.-a[k]*1.).dropna()
  ids=a.seed.loc[diff.index];n=ids.nunique()
  if n<2:continue
  z=(diff-diff.mean()).groupby(ids).sum()
  w=1.96*math.sqrt((z*z).sum()*n/(n-1))/len(diff)
  r.append(dict(job=job,v=b.variant.iloc[0],k=k,N=len(diff),clusters=n,delta=diff.mean(),lo=diff.mean()-w,hi=diff.mean()+w))
 return r
def initial():
 a=prep('base','A')
 assert len(a)==21080
 save('timing',agg(a,'e'))
 save('courses',agg(a,'i e'))
 save('grid',agg(a,'M P i side e'))
 save('take',pd.DataFrame(rows('take'))[['i','side','call']])
 save('ticks',prep('native','A')['dt e swung err release eta forecast pred atHit'.split()])
 for job in ['fine','repeat']:save(job,spread(prep(job,'A')))
 ref=prep('noise','R0')
 parts=[];details=[]
 for v in variants('noise'):
  x=prep('noise',v);same(ref,x)
  x['delta']=(x.dir-ref.dir).abs()
  x['moved']=x.delta>1e-7
  s=spread(x)
  parts.append(s.merge(x.groupby('e').delta.agg(['mean','max']).reset_index(),on='e'))
  details.append(agg(x,'variant side e'))
 save('random',pd.concat(parts));save('mirror',pd.concat(details))
 for job in ['screen','path']:
  a=prep(job,'A' if job=='screen' else 'P0')
  chunks=[]
  for v in variants(job):
   b=prep(job,v);same(a,b)
   if v in ('P0','P9','E5a') and v!='E5a':
    for k in 'q v angle dist dir result'.split():pd.testing.assert_series_equal(a[k],b[k])
   chunks.append(b)
  b=pd.concat(chunks)
  save(job,agg(b))
  save(job+'-lane',agg(b,'variant i'))
  if job=='screen':save('fade',agg(b[b.variant.isin(['A','E2b','E2bc','E2bh'])],'variant i e'))
if __name__=='__main__':initial()
