"""Aggregate real engine records. Run from project root with Python 3, pandas and numpy."""
from pathlib import Path
import sys,json,math
import pandas as pd
import numpy as np
sys.stdout.reconfigure(encoding="utf-8")
raw=Path("backups/audit35")
dst=Path("docs/audit35")
dst.mkdir(exist_ok=True,parents=True)
def read(k):
    return pd.DataFrame([json.loads(l) for f in sorted(raw.glob(k+".jsonl")) for l in f.open(encoding='utf8')])
def save(name,df):
    df.to_csv(dst/(name+'.csv'),index=False,float_format="%.6g",encoding='utf-8-sig')
def div(a,b):return a/b if b else None
def prep(x):
    x['tb']=x.outcome.map(dict(single=1,double=2,triple=3,homer=4)).fillna(0)
    x["fair"]=x.contact.eq(1)&x.foul.eq(0)
    x['ab']=x.outcome.notna()&x.fair
    x['sector']=np.select([x.angle.lt(-10),x.angle.gt(10)],['引','流'],'中')
    x["nine"]=np.select([x.foul.eq(1)&x.angle.lt(0),x.foul.eq(1),x.angle.lt(-40),x.angle.lt(-25),x.angle.lt(-10),x.angle.gt(40),x.angle.gt(25),x.angle.gt(10)],['1引ファウル','9流ファウル','2強引','3引','4やや引','8強流','7流','6やや流'],'5中')
    x["band"]=pd.cut(x.total,[0,.2,.3,.4,.5,.6,.7,.8,.9,1.001],right=False,labels=[0,20,30,40,50,60,70,80,90]).astype(float)
    x['utility']=x.q.where(x.fair,0).fillna(0)
    return x
def agg(r):
    c=r[r.contact==1]; f=c[c.fair]; b=f[f.ab];ab=len(b)
    z=dict(n=len(r),contacts=len(c),nf=len(f),nq=c.q.count(),ab=ab,contact=r.contact.mean(),miss=r.miss.mean(),foul=c.foul.mean(),
        core=(c.region=='core').mean(),root=(c.region=='root').mean(),tip=(c.region=='tip').mean(),utility=r.utility.mean(),
        **{key:c[key].mean() for key in ['t','s','d','z','init','total','q','err','chosen','progress','angle','extra','rescue']},
        pass70=(c.q.dropna()>=.7).mean(),pass90=(c.q.dropna()>=.9).mean(),fairQ=f.q.mean(),top5=c.q.nlargest(math.ceil(.05*c.q.count())).mean(),
        ground=(f.tr=='grounder').mean(),liner=(f.tr=='liner').mean(),fly=(f.tr=='fly').mean(),pop=f['pop'].mean(),
        weak=(f.v<90).mean(),strong=(f.v>=140).mean(),hit=div((b.tb>0).sum(),ab),slg=div(b.tb.sum(),ab),
        extraHit=div((b.tb>=2).sum(),ab),hr=div((b.tb==4).sum(),ab),hits=(b.tb>0).sum(),homers=(b.tb==4).sum(),
        **{k:div((b.tb==i).sum(),ab) for i,k in enumerate(['single','double','triple'],1)})
    for k in ['q','v','dist','launch']:
        v=(c if k=='q' else f)[k].dropna().to_numpy()
        if not len(v):continue
        z[k]=np.mean(v);z[k+'SD']=np.std(v);z[k+'Max']=max(v)
        z.update({k+str(p):val for p,val in zip([10,50,90,95],np.percentile(v,[10,50,90,95]))})
    return z
def by(x,keys,fn=agg):
    if type(keys)==str:keys=keys.split()
    if not keys:return pd.DataFrame([fn(x)])
    return pd.DataFrame([{**dict(zip(keys,idx)),**fn(r)} for idx,r in x.groupby(keys,observed=True)])
def table(name,x,keys,fn=agg):
    y=by(x,keys,fn);save(name,y);return y
def cpu():
    league=[]
    for nm,pat in [('live','live*'),('types','types'),('d0','d0'),('d50','d50'),('rescue','rescue'),('policy','policy*'),('pace','cpuPace')]:
        g=read(pat+'*' if nm in ['d0','d50','rescue'] else pat).sort_values('i')
        assert len(g)==dict(live=320,types=140,policy=192,pace=56).get(nm,320)
        def sums(row):
            b=[p['bat'] for p in row.players]
            return {'i':row.i,'level':row.level,'seed':row.seed,'same':row.a==row.b,'runs':sum(row.scores.values()),'pitches':len(row.lines),
                **{k:sum(q[k] for q in b) for k in 'hits atBats plateAppearances homeRuns strikeouts walks doubles triples totalBases'.split()}}
        scores=pd.DataFrame([sums(r) for r in g.itertuples()])
        l=pd.DataFrame([dict(p,game=r.i,difficulty=r.level,allowed=r.scores['away' if p['team']=='home' else 'home']) for r in g.itertuples() for p in r.lines])
        l['contact']=l.d.notna().astype(int)
        l['angle']=np.degrees(np.arctan2(l.dx*np.where(l.hand=='R',1,-1),-l.dy))
        l['chosen']=l['extra']=l['rescue']=l['progress']=np.nan
        l['pop']=l.label.eq('内野ポップフライ')
        l=prep(l)
        def games(x):
            b=x.sum(numeric_only=True)
            return dict(games=len(x),pa=b.plateAppearances,ab=b.atBats,bat=b.hits/b.atBats,slg=b.totalBases/b.atBats,hr=b.homeRuns,
                k=b.strikeouts/b.plateAppearances,bb=b.walks/b.plateAppearances,runs=x.runs.mean(),median=x.runs.median(),sd=x.runs.std(),
                p90=x.runs.quantile(.9),pitches=x.pitches.mean(),scoreless=(x.runs==0).mean())
        def split(x):
            a=x[x.outcome.notna()];b=a[a.atBat];c=x[x.contact==1];f=c[~c.foul]
            return dict(n=len(x),pa=len(a),ab=len(b),bat=(b.tb>0).mean(),slg=b.tb.mean(),k=(a.outcome=='strikeout').mean(),bb=(a.outcome=='walk').mean(),
                ground=(f.tr=='grounder').mean(),weak=(f.v<90).mean(),whiff=div(x.miss.sum(),x.swing.sum()),swing=x.swing.mean(),
                hr=(b.tb==4).mean(),xbh=(b.tb>=2).mean(),single=(b.tb==1).mean(),double=(b.tb==2).mean(),triple=(b.tb==3).mean(),
                q=c.q.mean(),err=c.err.mean(),core=(c.region=='core').mean(),v=f.v.mean(),dist=f.dist.mean(),
                speed=x.speed.mean(),t=c.t.mean(),runs=a.runs.fillna(0).sum(),foul=c.foul.mean(),count=x.game.nunique())
        if nm=='live':
            league.append(dict(name='live',**games(scores)))
            baseline=scores.copy()
            save("games",scores);table("levels",scores,'level',games);table("same",scores,'same',games)
            table("cpu-pitch",l.rename(columns={"k":"kind"}),"kind",split)
            table("cpu-check",l[l.order.isin(['strong','weak','grounder'])],"band",split)
            table("cpu-dir",l[l.contact==1],'sector',split)
            table("cpu-lane",l.assign(lane=l.plan.map(lambda v:v.get('course') if isinstance(v,dict) else None)),'lane',split)
            save('scores',scores.runs.value_counts().sort_index().rename_axis('runs').reset_index(name='games'))
            save('live-pitches',l[['game','id','pid','bid','team','speed','k','m','p','arm','hand','aim','target','swing','miss','foul','err','t','d','z','s','q','total','angle','v','dist','tr','outcome','atBat','runs']])
        if nm in ['d0','d50','rescue']:
            league.append(dict(name=nm,**games(scores)))
            save(nm+'-games',scores)
            assert (scores.seed.values==baseline.seed.values).all()
            # Resample pairs, never isolated plate appearances.
            rand=np.random.default_rng(3527)
            weights=rand.multinomial(160,np.ones(160)/160,size=4000)
            def totals(y):
                return {k:weights@y[k].to_numpy().reshape(160,2).sum(axis=1) for k in ('runs','hits','atBats','totalBases','homeRuns')}
            ac,bc=totals(scores),totals(baseline)
            for k,col in [('bat','hits'),('slg','totalBases'),('hr','homeRuns'),('runs','runs')]:
                delta=ac[col]/(ac['atBats'] if k in ['bat','slg'] else 320)-bc[col]/(bc['atBats'] if k in ['bat','slg'] else 320)
                league[-1][k+'Lo'],league[-1][k+'Hi']=np.percentile(delta,[2.5,97.5])
        if nm=='types':
            table('batters',l[l.run.eq(5)&l.hand.eq("R")],'m p',split)
            tt=table('pitchtypes',l,'fast control',split)
            table('arsenal',l.rename(columns={'k':'kind'}),'fast control kind',split)
            team=l.drop_duplicates(['game','team'])
            out=team.groupby(['fast','control']).agg(games=('game','size'),allowed=('allowed','mean')).reset_index()
            save('pitchtypes',tt.merge(out))
        if nm=='policy':
            tab=by(l,'policy exact operator',split)
            save('policies',tab.merge(l.drop_duplicates('game').groupby(['policy','exact','operator']).game.apply(lambda ids:scores[scores.i.isin(ids)].runs.mean()).reset_index(name='gameRuns')))
        if nm=='pace':table('cpu-pace',l[l.no%2==0],'prev next',split)
    save("league",pd.DataFrame(league))
    assert (raw/'pre.jsonl').read_bytes()==(raw/'post.jsonl').read_bytes()
if __name__=='__main__' and 'cpu' in sys.argv:cpu()

