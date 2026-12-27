from pathlib import Path
import numpy as np,pandas as pd,json,sys
sys.path.insert(0,'tests/stage4')
from metrics import match
root=Path('backups/pitch-speed')
out=Path('docs/pitch-speed')
def save(k,x):
 x.to_csv(out/(k+'.csv'),index=False,encoding='utf-8-sig',float_format='%.10g')
 return x
def cpu(start=0):
 prefix='repeat-' if start else ''
 scores=[];detail=[];pairs=[];levels=[];pitch=[]
 for mode in ['old','new']:
    g=pd.DataFrame(json.loads(line) for line in (root/(mode+'-games-'+str(start)+'.jsonl')).open(encoding='utf8'))
    assert len(g)==320 and g.i.nunique()==320
    if mode=='old':old=g
    else:assert old[['i','seed','level','first','a','b']].equals(g[['i','seed','level','first','a','b']])
    for level,group in g.groupby('level'):levels.append(dict(mode=mode,level=level,**match(group)))
    a=match(g)
    h=pd.DataFrame(p['bat'] for row in g.players for p in row).sum(numeric_only=True)
    x=pd.DataFrame(l for row in g.lines for l in row)
    x['errAbs']=x.err.abs()
    x['diff']=(x.crossed-x.aim).abs()
    x['move']=(x.batX-640).abs()
    x['taken']=~x.swing
    x['takeStrike']=x.taken&x.strike
    x['ball']=~x.strike&x.result.ne('死球')
    x['curve']=x.bend.abs().gt(1e-6)
    x['change']=x.scale.sub(1).abs().gt(1e-6)
    x['maxFast']=x.scale.ge(1.699999)
    x['maxSlow']=x.scale.le(.300001)
    for p in ['all','slow','normal','fast','special']:
        y=x if p=='all' else x[x.k.eq(p)]
        f=y[y.d.notna()&~y.foul]
        m=dict(pitch=p,mode=mode,n=len(y),sw=y.swing.sum(),contacts=y.d.count(),crossed=y['diff'].count(),fair=len(f),missSw=y.miss.sum()/y.swing.sum(),foulContact=y[y.d.notna()].foul.mean(),hits=y.hit.sum(),HR=y.homer.sum(),velocity=f.v.mean(),angle=f.angle.mean(),**y['speed strike ball taken takeStrike curve change maxFast maxSlow err errAbs t d z s move diff'.split()].mean().to_dict())
        pitch.append(m)
    f=x[x.d.notna()&~x.foul]
    scores.append(dict(mode=mode,**a,hrGame=a['hr']/320,hbp=h.hbp/a['pa'],hbpCount=h.hbp,walks=h.walks,kCount=h.strikeouts,strike=x.strike.mean(),ball=x.ball.mean(),take=x.taken.mean(),takeStrike=x.takeStrike.mean(),angle=f.angle.mean(),error=x.err.mean(),absolute=x.errAbs.mean(),D=x.d.mean(),failed=0))
    for r in g.itertuples():
        b=[p['bat'] for p in r.players]
        pairs.append(dict(mode=mode,i=r.i,seed=r.seed,a=r.a,b=r.b,level=r.level,first=r.first,pitches=len(r.lines),runs=sum(r.scores.values()),**{k:sum(z[k] for z in b) for k in ['hits','atBats','totalBases','homeRuns','plateAppearances','walks','hbp','strikeouts']}))
 save(prefix+'cpu-type',pd.DataFrame(pitch));save(prefix+'cpu-level',pd.DataFrame(levels))
 z=save(prefix+'cpu',pd.DataFrame(scores))
 print(z.T.round(5).to_string())
 m=save(prefix+'games',pd.DataFrame(pairs))
 w=np.random.default_rng(7215).multinomial(160,[1/160]*160,4000)
 def draw(mode):
    t=m[m['mode']==mode].groupby('seed').sum(numeric_only=True)
    cnt=lambda k:w@t[k].values
    return np.array([cnt('hits')/cnt('atBats'),cnt('totalBases')/cnt('atBats'),cnt('homeRuns')/320,cnt('runs')/320,cnt('strikeouts')/cnt('plateAppearances'),cnt('walks')/cnt('plateAppearances'),cnt('hbp')/cnt('plateAppearances')])
 save(prefix+'cpu-ci',pd.DataFrame(np.quantile(draw('new')-draw('old'),[.025,.975],axis=1).T,columns=['lo','hi']).assign(metric=['bat','slg','hrGame','runs','k','bb','hbp']))
def trials(job):
 obj=json.loads((root/(job+'.json')).read_text(encoding='utf8'))
 table=[];samples=[];trajectory=[]
 for mode,rows in obj.items():
    for i,r in enumerate(rows):
      trace=r.pop('trace',None)
      if trace:
        key={k:r[k] for k in ['type','control','clock','base']}
        for ms,x,y,scale,bend in trace:
          trajectory.append(dict(mode=mode,**key,ms=ms,x=x,y=y,scale=scale,bend=bend))
          if job=='flight' and 100-1e-6<=ms<=400.000001 and abs(ms/50-round(ms/50))<.00001:
             samples.append(dict(mode=mode,**key,ms=round(ms),x=x,y=y,progress=(y-r['startY'])/(r['targetY']-r['startY']),left=r['window']-ms))
      table.append(dict(mode=mode,id=i,**r))
 x=pd.DataFrame(table)
 x['strike']=x.result.eq('strike');x['ball']=x.result.eq('ball');x['hbp']=x.result.eq('hbp')
 x['shift']=(x.endX-x.initialX).abs();x['maxFast']=x.scale.ge(1.699999);x['maxSlow']=x.scale.le(.300001)
 if trajectory:save(job+'-trajectory',pd.DataFrame(trajectory))
 if samples:save('samples',pd.DataFrame(samples))
 if job=='bat':
    x['strong']=x.Q.ge(.7)&x.fair.eq(1)
    x['eligible']=x.eligible.eq(1);x['arc']=x.arc.eq(1);x['newFair']=x.arc&x.fair.eq(1)
    assert x.err.dropna().sub(x.step[x.err.notna()]).abs().max()<2.001
    for k,by in [('batting',['mode']),('batting-speed',['mode','base','type']),('batting-detail',['mode','base','type','meet','power','step','lane','side'])]:
       f=x.groupby(by);h=f['D S T Z Q err firstReach distance contact fair strong exit angle'.split()].mean()
       h['median']=f.D.median();h['n']=f.size();h['nQ']=f.Q.count();h['nContact']=f.D.count();h['nFair']=f.fair.sum();h['eligible']=f.eligible.sum();h['arc']=f.arc.sum();h['newRate']=h.arc/h.eligible;h['newFair']=f.newFair.sum()/h.nFair
       save(k,h.reset_index())
       if k=='batting':print(h.T.round(5))
    return
 a=x[x['mode']=='old'].set_index('id');b=x[x['mode']=='new'].set_index('id')
 t=a[['base','type','side','arm','lane','control','clock','seed','fatigue','speedKmh','startX','startY','targetX','targetY','lead']].copy()
 for k in ['nominal','free','speed','move']:
    if k in a:t[k]=a[k]
 for suffix,m in [('Old',a),('New',b)]:
    t=t.join(m['vx vy velocity duration window remaining measured fromRelease tickArrival cross result bend peakBend endSpeed endVy scale inputs predictionError staminaSpent shift'.split()].add_suffix(suffix))
 t['velocityRatio']=b.velocity/a.velocity;t['timeRatio']=b.duration/a.duration;t['change']=a.result.ne(b.result)
 save(job,t.reset_index());print(job,len(a),t.change.sum(),x.result.value_counts().to_dict())
 if job=='flight':
    save('reference',t[t.nominal.eq(True)&t.lane.eq(0)&t.side.eq('R')&t.arm.eq('R')].reset_index())
    assert (t.change==False).all()
 if job=='shape':
    x['absBend']=x.bend.abs();x['etaAbs']=x.predictionError.abs();x['vRatio']=x.endVy/x.vy
    for suffix,by in [('',[]),('-type',['type'])]:
      g=x.groupby(['mode','clock','control']+by)
      v=g['measured absBend scale inputs staminaSpent peakBend strike ball hbp maxFast maxSlow etaAbs'.split()].mean()
      v['maxBend']=g.peakBend.max();v['arrivals']=g.measured.count();v['n']=g.size()
      save('controls'+suffix,v.reset_index())
 if job=='body':save('movement',x.groupby(['mode','move']).agg(n=('id','size'),hbp=('hbp','sum'),strike=('strike','sum'),ball=('ball','sum'),distance=('shift','mean')).reset_index())
if __name__=='__main__':
 for job in sys.argv[1:] or ['cpu','flight','shape','body','bat']:
    if job=='cpu':cpu()
    elif job=='repeat':cpu(320)
    else:trials(job)
