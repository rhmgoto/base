from metrics import *
checks=[];cross=[];diag=[];leaders=[];runs=[];groups=[]
for v in ['F0','live']:
 for a,b in zip(data('controls','F0'),data('controls',v)):
  checks.append({k:b.get(k)for k in 'dt side kind speed curve i cx call'.split()}|dict(v=v,dx=b['cx']-a['cx'] if 'cx'in a and 'cx'in b else None,changed=int(a['call']!=b['call'])))
 for row in data('example',v)[0]['samples']:
  diag.append(dict(v=v,**dict(zip('t progress x y distance natural total gap base nearest yellow outside'.split(),row))))
 real=data('cross',v)
 for j,r in enumerate(data('window',v)):
  a=real[j*2:j*2+2]
  assert all(all(p[k]==r[k] for k in ['arm','e','i','side','speed','route'])for p in a)
  assert r['call']=='strike'and abs(abs(r['cx']-640)-51.889313387696)<1e-6
  ms=lambda k:r.get(k,0)*r['dt']/25
  cross.append(dict(v=v,**{k:r.get(k)for k in 'route side arm speed e cx min gap'.split()},ms=ms('accept'),naturalMs=ms('standard'),contacts=sum(p['contact']for p in a),withinNatural=sum(p['contact']and not p.get('rescue')for p in a),clean=sum(p['contact']and not(p.get('rescue')or p.get('extended'))for p in a),fouls=sum(p['foul']for p in a),hardPush=sum(p.get('q',0)>=.7 and not p['foul'] and p.get('ui')=='流し打ち'for p in a)))
 t=defaultdict(Counter)
 for job in ['exact','prior','fresh','new','hold','sea','sea2','dirt']:
  streak=0;longest=0;late=[]
  games=data(job,v)
  for g in games:
   for p in g['players']:
    if job not in ('sea','sea2','dirt'):t[p['id'],p['name']].update({k:p['bat'][k]for k in ('atBats','hits','homeRuns')})
   chain=0
   for p in g['lines']:
    chain=chain+1 if p.get('foul')else 0
    streak=max(streak,chain)
    if p.get('err')!=None:late.append(p['err'])
   longest=max(longest,g['ticks'])
  runs.append(dict(v=v,job=job,maxTicks=longest,maxConsecutiveFouls=streak,meanErr=st.mean(late),late=sum(x>12 for x in late)/len(late)))
 for (id,name),r in t.items():
  if r['atBats']:leaders.append(dict(v=v,id=id,name=name,**r,hrAb=r['homeRuns']/r['atBats']))
 calls={p['seed']:p['call']for p in data('calls',v)}
 h=[p for p in data('human',v) if p['model']in ['H3','H4']]
 for label,g in [('all',h),('outer',[p for p in h if p['i']>0 and calls[p['seed']]=='strike']),('cross',[p for p in h if p['i']>0 and p['releaseOffset']==-86 and calls[p['seed']]=='strike'])]:
  contacted=[p for p in g if p['contact']]
  groups.append(dict(v=v,label=label,sw=sum(p['sw']for p in g),n=len(contacted),inNatural=sum(not p.get('rescue')for p in contacted),clean=sum(not(p.get('rescue')or p.get('extended'))for p in contacted),core=sum(p.get('region')=='core'for p in contacted),fair=sum(not p['foul']for p in contacted),push=sum(not p['foul'] and p.get('ui')=='流し打ち'for p in contacted),hardPush=sum(not p['foul'] and p.get('ui')=='流し打ち'and p.get('q',0)>=.70 for p in contacted),avgErr=st.mean(p['err']for p in contacted),maxProgress=max(p['progress']for p in contacted)))
save('controls',checks);save('cross-window',cross);save('example',diag);save('leaders',leaders);save('duration',runs);save('contact',groups)
