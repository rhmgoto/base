import json,csv,math,statistics as st,os
from pathlib import Path
from collections import defaultdict,Counter
raw=Path('backups/ease36')
out=Path('docs/stage4d36')
def save(k,rows):
 if not rows:return
 with (out/(k+'.csv')).open('w',encoding='utf-8-sig',newline='') as h:
  w=csv.DictWriter(h,fieldnames=list(dict.fromkeys(key for r in rows for key in r)))
  w.writeheader()
  for r in rows:w.writerow({k:round(v,7) if isinstance(v,float) else v for k,v in r.items()})
def data(k,v):
 return [json.loads(l)for l in (raw/f'{k}-{v}-0.jsonl').open(encoding='utf8')]
def hit(r):return int(r.get('result') in ['single','double','triple','homer'])
def summarise(a):
 n=len(a)
 def count(f):return sum(bool(f(p))for p in a)
 avg=lambda k:st.mean(p[k]for p in a if p.get(k)!=None) if any(p.get(k)!=None for p in a) else None
 sw=count(lambda p:p['sw']);c=count(lambda p:p['contact']);fair=count(lambda p:p['contact']and not p['foul'])
 rate=lambda a,b=sw:a/b if b else None
 rescue=count(lambda p:p.get('rescue',0)>0 or p.get('extended',0)>0)
 tb=sum({'single':1,'double':2,'triple':3,'homer':4}.get(p.get('result'),0)for p in a)
 hard=count(lambda p:p.get('q',0)>=.70 and not p['foul'])
 weak=count(lambda p:p.get('result')=='out' and p.get('q',1)<.45 and not p['foul'])
 valid=[p for p in a if p.get('strike',abs(p['i'])<10000) and p['sw']]
 miss=lambda rows:rate(sum(1-p['contact']for p in rows),len(rows))
 outside=[p for p in valid if p['i']>0];cross=[p for p in outside if p['releaseOffset']==-86]
 for p in a:
  if 'err' in p:p['absErr']=abs(p['err'])
  if 'atHit' in p and p.get('swung') is not None:p['hitAge']=p['atHit']-p['swung']
  if p.get('swung')!=None and p.get('forecast')!=None:p['delay']=p['swung']-p['forecast']+p['lead']
 return dict(absError=avg('absErr'),early=rate(count(lambda p:p.get('err',0)<-12),c),perfect=rate(count(lambda p:p.get('rank')=='PERFECT!')),great=rate(count(lambda p:p.get('rank')in ('PERFECT!','GREAT!'))),inputErr=avg('delay'),hitAge=avg('hitAge'),n=n,sw=sw,contact=c,natural=c-rescue,rescue=rescue,foul=c-fair,fair=fair,hits=count(hit),tb=tb,hr=count(lambda p:p.get('result')=='homer'),hard=hard,weak=weak,
  strikeSw=len(valid),outsideSw=len(outside),crossSw=len(cross),strikeMiss=miss(valid),outsideMiss=miss(outside),crossMiss=miss(cross),miss=rate(sw-c),normal=rate(c-rescue),saved=rate(rescue),contactSw=rate(c),foulSw=rate(c-fair),fairSw=rate(fair),weakSw=rate(weak),hardSw=rate(hard),hs=rate(count(hit)),ts=rate(tb),
  core=rate(count(lambda p:p.get('region')=='core'),c),tip=rate(count(lambda p:p.get('region')=='tip'),c),root=rate(count(lambda p:p.get('region')=='root'),c),
  q=avg('q'),nQ=count(lambda p:'q'in p),velocity=avg('vel'),z=avg('z'),zp=avg('zp'),plus=avg('plus'),arc=avg('arc'),angle=avg('angle'),dir=avg('dir'),late=rate(count(lambda p:p.get('err',0)>12),c),err=avg('err'),didWait=count(lambda p:p.get('waited')),noAfterWait=count(lambda p:p.get('waited')and not p['contact']),
  notSw=n-sw,takeSuccess=rate(count(lambda p:p.get('ball',abs(p['i'])>=10000) and not p['sw']),count(lambda p:p.get('ball',abs(p['i'])>=10000))),direction=rate(count(lambda p:p['contact'] and not p['foul']and p.get('ui')==('引っ張り' if p['e']< -12 else '流し打ち' if p['e']>12 else 'センター返し')),fair),
  lh=count(lambda p:hit(p)and -32<p['dir']*(1 if p['side']=='R'else -1)<-11),rh=count(lambda p:hit(p)and 11<p['dir']*(1 if p['side']=='R'else -1)<32),
  newC=count(lambda p:p['added']),newFair=count(lambda p:p['added']and not p['foul']),newH=count(lambda p:p['added'] and hit(p)),lost=count(lambda p:p['lost']),zpDown=count(lambda p:p['zpDown']),Qdown=count(lambda p:p['qd']),minBat=avg('min'),gap=avg('gap'),gapJump=avg('jump'),window=avg('ms'),normalWindow=avg('nms'),at=avg('progress'),axis=avg('axis'),move=avg('travel'),seen=avg('seen'),hbp=count(lambda p:p['call']=='hbp'))
def grouped(a,keys):
 d=defaultdict(list)
 for r in a:d[tuple(r.get(k)for k in keys.split())].append(r)
 for index,group in d.items():yield dict(zip(keys.split(),index)),group
def job(k,keys):
 files=sorted(raw.glob(k+'-*-0.jsonl'))
 if not files or not (raw/f'{k}-F7-0.jsonl').exists():return []
 base=data(k,'F7');rows=[];overview=[];diag=[];pairs=[]
 for f in files:
  v=f.name.split('-')[1];a=data(k,v)
  assert len(a)==len(base)
  if k in ('human','extra','pilot'):
   ref=v if (raw/f'calls-{v}-0.jsonl').exists() else 'F7'
   calls={r['seed']:r['call']for r in data('calls',ref)}
   for r in a:
    r['strike']=calls[r['seed']]=='strike'
    r['ball']=calls[r['seed']]=='ball'
  for r,b in zip(a,base):
   assert r['seed']==b['seed']and r['i']==b['i']
   r['lead']=157.5/(1.1 if v in ['D','T3','T4','T6','T8'] else 1.15 if v in ['B','E'] else 1)
   r.setdefault('releaseOffset',0)
   r['added']=r['contact']>b['contact'];r['lost']=r['contact']<b['contact']
   r['vel']=r.get('v') if not r['foul']else None
   if 'z'in r:r['zp']=r['z']+r.get('plus',0)
   r['zpDown']=r.get('zp',2)+1e-9<b.get('z',0)+b.get('plus',0)
   r['qd']=r.get('q',2)+1e-9<b.get('q',0)
   r['travel']=r['forecast']-r['release']+r['dt'] if 'forecast'in r else None
   r['ms']=r.get('accept',0)*r['dt']/(8*r.get('dense',1)+1)
   r['nms']=r.get('standard',0)*r['dt']/(8*r.get('dense',1)+1)
  m=summarise(a);overview.append(dict(job=k,v=v,**m))
  for idx,g in grouped(a,keys):
   t=summarise(g);rows.append(dict(v=v,**idx,**t))
   if k=='diagnose':
    diag.append(dict(v=v,**idx,n=len(g),miss=t['sw']-t['contact'],**{key:sum(int(bool(p.get(key)))for p in g if not p['contact'])for key in ['accept','skipped','between','waited']},bridge=sum(bool(p.get('bridge'))for p in g),jump=max(p.get('jump',0)for p in g)))
  if k in ['human','pilot']:
   g=[r for r in a if r['model']in ['H3','H4']]
   rows.append(dict(v=v,model='H34',**summarise(g)))
   for key in ['M','fpsIn','pad','lag','kind','side','i','strike','ball','speed','releaseOffset']:
    for idx,u in grouped(g,key):pairs.append(dict(v=v,group=key,key=idx[key],**summarise(u)))
   for key,predicate in [('outer',lambda r:r['strike'] and r['i']>0),('cross',lambda r:r['strike'] and r['i']>0 and r['releaseOffset']==-86),('std',lambda r:r['M'] in (5,6)),('low',lambda r:r['M']<=3),('high',lambda r:r['M']>=8)]:
    pairs.append(dict(v=v,group='subset',key=key,**summarise([r for r in g if predicate(r)])))
  if k=='aligned':
   for r in a:
    z=r.get('zoneRate',999)
    r['zone']=next(i for i in (20,50,80,100,130,170,190,999) if z<=i)
   for key in ['zone','e','i','i e','i e side']:
    for idx,u in grouped(a,key):pairs.append(dict(v=v,group=key,key='/'.join(map(str,idx.values())),**summarise(u)))
   for label,test in [('yellow',lambda r:r['zone']<=100),('inside',lambda r:r['i'] in [-9975,-75,-50] and -35<=r['e']<=-15),('push',lambda r:r['i'] in [50,75,9975] and 15<=r['e']<=35)]:
    pairs.append(dict(v=v,group='subset',key=label,**summarise([r for r in a if test(r)])))
  if k=='single':
   for key in ['M','i','pos']:
    for idx,u in grouped(a,key):pairs.append(dict(v=v,group=key,key=idx[key],**summarise(u)))
  if k=='cross':
   for key in ['route','e','side arm','speed','route e','route speed']:
    for idx,u in grouped(a,key):pairs.append(dict(v=v,group=key,key='/'.join(map(str,idx.values())),**summarise(u)))
 save(k,rows);save(k+'-cuts',pairs);save('diagnostic',diag)
 return overview
if __name__=='__main__':
 allrows=[]
 for k,keys in dict(aligned='i e',stress='parkId policy',absolute='i e',abilities='M P',human='model',extra='model',cross='route speed e',window='route speed e',matrix='i e',meet='M',real='player',special='method',body='method i',pace='pair',repeat='i e',mix='pos policy').items():
  print(k,flush=True)
  allrows+=job(k,keys)
 save('overview',allrows)
