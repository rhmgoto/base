from measures import *
vs=['F7','current','T2','T3','T4','T5','T6','T7','T8','A','B','C','D','E']
flights=[];windows=[];calls=[];paths=[];plots={};bodies=[];crosses=[];comparison=[]
for v in vs:
 lead=157.5/(1.1 if v in ['D','T3','T4','T6','T8'] else 1.15 if v in ['B','E'] else 1)
 group=data('mapgeo',v)
 g=next(r['geo'] for r in group if r['M']==5 and r['side']=='R' and r['pos']=='initial')
 plots[v]=dict(plate=g['plate'],zone=g['points'],z=g['curve'],lead=lead)
 if v!='F7':
  assert plots[v]['zone']==plots['F7']['zone']
 for r in data('speed',v):
  if r['curve']==0 and r['i']==0 and r.get('at'):
   flight=r['at']-r['release']
   flights.append(dict(v=v,speed=r['speed'],kind=r['kind'],flight=flight,estimate=r['eta']-r['release'],ideal=flight-lead,frames=(flight-lead)*.06,lead=lead,cx=r['cx']))
 for idx,u in grouped(data('width',v)+(data('ends',v) if v in ['F7','D','T3','T4'] else []),'i releaseOffset speed'):
  def width(f):
   return sum(1 for r in u if f(r))
  ok=lambda r:r['contact'] and not r.get('rescue') and not r.get('extended')
  a=next(r for r in u if r['e']==0)
  errors=[r['e'] for r in u if r['contact']]
  windows.append(dict(v=v,**idx,contact=width(lambda r:r['contact']),normal=width(ok),core=width(lambda r:r.get('region')=='core'),high=width(lambda r:r.get('q',0)>=.7 and not r.get('foul')),first=min(errors),last=max(errors),hitAge=a['atHit']-a['swung'] if a.get('atHit') else None,tail=max(r.get('progress',0) for r in u)))
 for idx,u in grouped(data('calls',v),'i'):
  c=Counter(r['call'] for r in u)
  calls.append(dict(v=v,**idx,n=len(u),strike=c['strike'],ball=c['ball'],hbp=c['hbp']))
 for a,b in zip(data('controls','F7'),data('controls',v)):
  paths.append({k:b.get(k)for k in 'dt side kind speed curve i cx call'.split()}|dict(v=v,dx=b['cx']-a['cx'] if 'cx'in a and 'cx'in b else None,changed=int(a['call']!=b['call'])))
 for r in data('human',v):
  if r['contact']:assert r['progress']<=.82000001
 if v in ['F7','D']:
  if (raw/f'window-{v}-0.jsonl').exists():
   for r in data('window',v):
    crosses.append(dict(v=v,**{k:r[k] for k in 'route side arm speed e cx call'.split()},ms=r.get('accept',0)*r['dt']/25,naturalMs=r.get('standard',0)*r['dt']/25))
 if (raw/f'absolute-{v}-0.jsonl').exists():
  for t,b in zip(data('absolute',v),data('absolute','F7')):
   assert abs(t['plan']-t['release']-b['plan']+b['release'])<1e-7
for v in ['F7','D']:
 for job in ['exact','prior','fresh','new','hold','sea','dirt','dirt2']:
  files=sorted(raw.glob(job+'-'+v+'-*.jsonl'))
  hitters=defaultdict(Counter);types=defaultdict(Counter)
  for f in files:
   for line in f.open(encoding='utf8'):
    row=json.loads(line)
    for p in row['players']:
     b=p['bat']
     if b.get('atBats'):hitters[p.get('name',p.get('id','?'))].update({k:b.get(k,0)for k in ('atBats','hits','homeRuns','totalBases')})
    for x in row['lines']:
     types[x.get('tr')].update(dict(n=1,hr=int(bool(x.get('homer'))),hit=int(bool(x.get('hit'))),hard=int((x.get('q')or 0)>=.7)))
  for k,z in hitters.items():bodies.append(dict(job=job,v=v,name=k,**z))
  for k,z in types.items():comparison.append(dict(job=job,v=v,tr=k,**z))
for k,x in dict(flights=flights,width=windows,calls=calls,paths=paths,hitters=bodies,trajectories=comparison,window_detail=crosses).items():save(k,x)
(out/'plot.json').write_text(json.dumps(plots,separators=(',',':')),encoding='utf8')

audit=[]
base={r['seed'] for r in data('calls','F7') if r['call']=='strike'}
for v in vs:
 current={r['seed'] for r in data('calls',v) if r['call']=='strike'}
 a=[r for r in data('human',v) if r['model'] in ('H3','H4') and r['sw']]
 for label,g in [('common',[r for r in a if r['seed'] in base & current]),('added',[r for r in a if r['seed'] in current-base]),('yellow',[r for r in a if r.get('zoneRate',999)<=100])]:
  audit.append(dict(v=v,group=label,n=len(g),miss=sum(not r['contact'] for r in g),foul=sum(r['foul']for r in g),weak=sum(r.get('q',1)<.45 and r.get('result')=='out' and not r['foul'] for r in g),hard=sum(r.get('q',0)>=.7 and not r['foul'] for r in g)))
save('matched',audit)
