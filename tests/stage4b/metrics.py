from pathlib import Path
import pandas as pd,numpy as np,sys,json,hashlib
sys.path.insert(0,"tests/stage4")
sys.path.insert(0,"tests/stage4a-audit")
# stats5 imports the previous scoring definitions from tests/stage4
import stats5 as old
src=Path("backups/stage4b")
dst=Path("docs/stage4b")
def load(k):return pd.read_csv(dst/(k+".csv"))
def save(k,f):
    f.to_csv(dst/(k+".csv"),index=False,encoding="utf-8-sig",float_format="%.7g")
    return f
def read(v,k):
    return pd.DataFrame(json.loads(l) for p in sorted(src.glob(v+'-'+k+'[0-9]*.jsonl')) for l in p.open(encoding="utf8"))
def prepare(x):
    x=old.prepare(x)
    x['minScore']=x[['s','z','t']].min(axis=1,skipna=False)
    x['low']=x.fly & (x.launch<30)
    x['mid']=x.fly & x.launch.between(30,38,inclusive='left')
    x['high']=x.fly & x.launch.between(38,50,inclusive='left')
    x['popup']=x.fly & x.launch.ge(50)
    x['hard']=x.grounder & x.v.ge(125)
    x['soft']=x.grounder & x.v.lt(125)
    x['overWall']=x.fence.eq(1)
    x['impact']=x.wall.eq(1)&~x.overWall
    x['skyOut']=x.flyOut & (x.launch>=38)
    x['lineH']=x.liner & x.hit
    x['infield']=x.field.isin(['P','2B','SS'])
    x['range']=np.select([x.angle.lt(-10),x.angle.gt(10)],['pull','push'],'middle')
    x['dir9']=x.band.fillna('other')
    x['extra']=x.tb.ge(2)
    return x
def group(x,keys):
    g=x.groupby(keys.split(),observed=True,dropna=False)
    sums='pitch sw miss hbp contact core foul fair settled unresolved hit single double triple hr out runOut roe tb ok70 grounder liner fly lineH soft hard low mid high popup skyOut flyOut overWall impact extra catch jump dive throwOut pull push'.split()
    r=g[sums].sum()
    r['nq']=g.q.count()
    r['seeds']=g.seed.nunique()
    r=r.join(g[['t','s','z','d','q','ev','lift','v','rawAngle','launch','h','dist','bt','angle','ft']].mean())
    for k,nums in [('sw','hit tb hr double extra contact fair ok70'),('settled','hit tb double triple hr grounder liner fly soft hard low mid high popup flyOut skyOut pull push impact catch'),('liner','lineH'),('contact','core')]:
        for name in nums.split():r[name+'_'+k]=r[name]/r[k].replace(0,np.nan)
    return r.reset_index()
def series(v):
    stats=[]
    for k in ['perfect','time','matrix','human','extra','verify','search','baseline']:
        a=read(v,k)
        if not len(a):continue
        x=prepare(a)
        assert x.unresolved.sum()==0,(k,x.unresolved.sum())
        stats.append(group(x.assign(job=k),'job'))
        def tab(key,y,fields):save(v+'-'+key,group(y,fields))
        if k=='perfect':
            assert len(a)==5600 and x.minScore.min()>=.95
            tab(k,x,'M P')
            tab('sides',x,'M P side')
            tab('seeds',x.assign(batch=(x.seed%2)), 'M P batch')
            save(v+'-points',x[x.settled]['M P side seed q d v h launch dist bt angle physical tr outcome field catch ox oy fx fy lx ly ft wall fence'.split()])
            save(v+'-hist',group(x[x.settled].assign(deg=np.floor(x.launch/5)*5),'M P deg'))
            save(v+'-examples',x[x.settled].groupby(['M','P','tr']).head(2))
            ci=[]
            for (m,p),y in x.groupby(['M','P']):
                
                t=y.groupby('seed')[['hit','sw','tb','hr','fly','fair']].sum()
                z=basePerfect.query('M==@m and P==@p').groupby('seed')[t.columns].sum()
                rng=np.random.default_rng(4409)
                w=rng.multinomial(len(t),np.ones(len(t))/len(t),2500)
                aa=w@t.to_numpy(float);ab=w@z.to_numpy(float)
                for metric,l,h in [('H/S',0,1),('TB/S',2,1),('HR/S',3,1),('F fly',4,5)]:
                    lo,hi=np.quantile(aa[:,l]/aa[:,h]-ab[:,l]/ab[:,h],[.025,.975])
                    ci.append(dict(M=m,P=p,metric=metric,seeds=len(t),lo=lo,hi=hi))
            save(v+'-ci',pd.DataFrame(ci))
        if k=='baseline':
            for t in [95,90,85]:tab('baseline'+str(t),x[x.minScore>=t/100],'M P')
        if k=='matrix':
            tab(k,x,'M P')
            tab('power',x[x.M==5],'P i')
        if k=='time':
            tab(k,x,'M P step')
            tab('offset',x,'step')
            tab('early',x,'side step')
            tab('depth',x.assign(depth=np.floor(x.d*10)/10),'M P depth')
        if k=='human':
            tab(k,x,'level M P i')
            tab('player',x[(x.M==5)&(x.P==5)],'level i')
        if k=='extra':
            tab(k,x,'kind method speed dt')
            tab('methods',x[x.dt==5],'method')
        if k=='verify':
            tab('courses',x,'group sd i')
            tab('lanes',x,'M P group sd i')
            tab('timing',x[x.M.eq(5)&x.P.eq(5)],'group sd')
            tab('dirs',x[x.fair],'side range')
            tab('spots',x[x.fair],'i dir9')
            y=x[x.group.eq('opt')&x.sd.eq(0)&x.settled]
            save(v+'-spray',y[y.i.isin([0,-9975,9975,90])]['i M P side seed tr outcome field catch lx ly fx fy launch v'.split()])
        if k in ['perfect','time','verify','matrix','human']:
            tab(k+'-def',x[x.fair],'infield tr')
            tab(k+'-quality',x[x.q.notna()],'bin')
            if k=='verify':
                old.out=dst
                old.matching(v,x)
                tab('control',x[x.q.notna()&x.settled],'M P i range bin')
        if k in ['perfect','matrix','time','extra','human','baseline']:
            ref=read('A',k)
            assert len(ref)==len(x)
            cols='side M P i seed ms pos contact call region s z t d q relief init internal roll'.split()
            for col in cols:
                if col not in ref and col not in a:continue
                if col=='call':continue
                pd.testing.assert_series_equal(ref[col],a[col],check_names=False,check_dtype=False,check_exact=True)
            if k=='extra':
                for method in ['bunt','grounder','weak']:
                    for col in 'call outcome v launch tr dist h bt'.split():
                        pd.testing.assert_series_equal(ref.loc[ref.method==method,col],a.loc[a.method==method,col])
    save(v+'-runs',pd.concat(stats))
def games(v,job='games'):
    g=read(v,job)
    assert len(g)==(320 if job!='clubs' else 120)
    buckets=[('main',g)] if job!='clubs' else [(kind,g.iloc[20*i:20*i+20]) for i,kind in enumerate(['standard','meet','power','stars','ace','low'])]
    res=[];scores=[];dirs=[]
    for label,a in buckets:
        stats=old.match(a)
        p=pd.DataFrame([p for row in a.players for p in row])
        bat=pd.DataFrame(p.bat.tolist()).sum(numeric_only=True);field=pd.DataFrame(p.field.tolist())
        b=pd.DataFrame([r for row in a.lines for r in row])
        f=b[b.d.notna()&~b.foul]
        s=pd.DataFrame(a.scores.to_list())
        diff=(s.home-s.away).abs()
        for runs,n in s.sum(axis=1).value_counts().items():scores.append(dict(team=label,runs=runs,n=n))
        res.append(dict(team=label,**stats,hbp=bat.hbp,dp=bat.groundedIntoDoublePlays,sf=bat.sacrificeFlies,so=bat.strikeouts,walks=bat.walks,
         median=s.sum(axis=1).median(),hrGame=bat.homeRuns/len(a),pitchesGame=len(b)/len(a),close=diff.eq(1).mean(),large=diff.ge(5).mean(),
         error=field.errors.sum(),jumps=field.jumps.sum(),dives=field.dives.sum(),launch=f.angle.mean(),distance=f.dist.mean(),popup=f.angle.ge(50).mean(),
         wall=f.wall.sum(),inside=(f.outcome.eq('homer')&~f.fence.eq(1)).sum(),complete=len(a)))
        for side,t in f.groupby(pd.cut(np.arctan2(f.dx,-f.dy)*180/np.pi,[-180,-10,10,180],labels=['left','center','right']),observed=True):
            dirs.append(dict(team=label,direction=side,n=len(t),hit=t.outcome.isin(['single','double','triple','homer']).mean()))
    save(v+'-'+job,pd.DataFrame(res))
    save(v+'-'+job+'-scores',pd.DataFrame(scores))
    save(v+'-'+job+'-directions',pd.DataFrame(dirs))
if __name__=='__main__':
    basePerfect=prepare(read('A','perfect'))
    for a in sys.argv[1:]:
        v,_,job=a.partition(':')
        if job:games(v,job)
        else:series(v)
        print(a,'OK')

