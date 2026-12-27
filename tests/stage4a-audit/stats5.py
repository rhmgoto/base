from pathlib import Path
import sys,json,math
import numpy as np
import pandas as pd
sys.path.insert(0,str(Path('tests/stage4').resolve()))
from metrics import match
raw=Path('backups/stage4a-audit')
out=Path('docs/stage4a-audit')
coeff=[0,40,50,55,60,70,78]
major=[0,-75,75,-90,90,-9975,9975,-10250,10250,-10500,10500]
def load(name):return pd.read_csv(out/(name+'.csv'))
def save(name,x):
    x.to_csv(out/(name+'.csv'),index=False,encoding='utf-8-sig',float_format='%.8g')
    return x
def stream(name):
    for path in sorted(raw.glob(name+'[0-9]*.jsonl')):
        with path.open(encoding='utf8') as f:
            for line in f:yield json.loads(line)
def read(name):return pd.DataFrame(stream(name))
def prepare(x):
    x=x.copy()
    x['pos']=x.pos.map(lambda a:json.dumps(a,separators=(',',':')) if isinstance(a,list) else a)
    for k in 'style ratio lateral outcome runOut throwOut relief edgeNow internal width field margin nearest error catch wall gap react move hang lx ly fx fy ft'.split():
        if k not in x:x[k]=np.nan
    x['physical']=x.angle.where(x.side=='R',-x.angle)
    x['band']=pd.cut(x.physical,[-100,-40,-31,-21,-10,10,21,31,40,100],labels=['三塁線','三遊間','遊方向','左中間','中方向','右中間','二方向','一二塁間','一塁線']).astype(object)
    x['swingDir']=pd.cut(x.angle,[-100,-10,10,100],labels=['引','中','流']).astype(object)
    x['fair']=x.contact.eq(1)&x.foul.eq(0)
    x['settled']=x.fair&x.outcome.notna()
    x['unresolved']=x.fair&x.outcome.isna()
    x['tb']=x.outcome.map(dict(single=1,double=2,triple=3,homer=4)).fillna(0).where(x.settled,0)
    x['hit']=x.tb.gt(0)
    for i,k in enumerate(['single','double','triple','hr'],1):x[k]=x.tb.eq(i)
    for k,v in zip(['out','fc','roe'],['out','fielderChoice','error']):x[k]=x.outcome.eq(v)&x.settled
    x['hbp']=x.call.eq('hbp')
    for q in [60,70,75,80]:x['ok'+str(q)]=x.fair&x.q.ge(q/100)
    x['zp']=x.z+x.relief.fillna(0)
    for k in ['v','launch','dist','angle','physical','hang']:x[k]=x[k].where(x.fair)
    for k in ['root','core','tip']:x[k]=x.region.eq(k)
    for k in ['grounder','liner','fly']:x[k]=x.tr.eq(k)&x.fair
    x['pull']=x.angle.lt(-10)
    x['push']=x.angle.gt(10)
    x['airOut']=x.out & x['catch'].eq(1)&x.field.isin(['C','R','L'])
    x['flyOut']=x.airOut & x.fly
    x['lineOut']=x.out&x.liner
    x['inHit']=x.hit & x.field.isin(['P','SS','2B','CA'])
    x['outHit']=x.hit & x.field.isin(['L','C','R']) & ~x.hr
    x['jump']=x['style'].eq('jump')
    x['dive']=x['style'].eq('stretch')&x.ratio.ge(.88)&x.lateral.ge(.67)
    x['path']=np.select([x.hr,x.wall.eq(1),x.grounder&x.v.lt(90),x.grounder&x.v.ge(140),x.grounder,x.liner,x['pop'].eq(1),x.launch.lt(30),x.launch.ge(45)],['本塁打','フェンス','弱ゴロ','強ゴロ','ゴロ','ライナー','ポップ','低飛','高飛'],'通常飛')
    x['bin']=pd.cut(x.q,[0,.30,.4,.5,.6,.7,.75,.8,.85,.9,1.001],right=False,labels=[0,30,40,50,60,70,75,80,85,90]).astype(float)
    x['vb']=np.floor(x.v/20)*20
    x['la']=np.floor(x.launch/10)*10
    x['centerDrop']=x.fly&x.hit&~x.hr&x.dist.between(40,65)
    x['pitch']=1
    return x
counts='pitch sw contact miss foul fair settled unresolved hbp hit single double triple hr tb out fc roe runOut throwOut root core tip grounder liner fly pull push airOut flyOut lineOut ok60 ok70 ok75 ok80 inHit outHit jump dive catch error centerDrop'.split()
means='aim target cross travel predicted px py applied err width delta edgeNow t s d z relief zp rescue init internal total q v launch angle dist hang gap move margin react ft'.split()
def group(x,keys):
    keys=keys.split()
    g=x.groupby(keys,observed=True,sort=True)
    r=g[counts].sum()
    r['seeds']=g.seed.nunique()
    r['nq']=g.q.count()
    r['qmax']=g.q.max()
    r=r.join(g[[k for k in means if k not in keys]].mean())
    for denominator,fields in [('sw','hit tb hr ok60 ok70 ok75 ok80 contact fair miss'),('settled','hit tb hr double triple flyOut lineOut'),('fair','grounder liner fly push pull'),('contact','root core tip foul')]:
        for name in fields.split():r[name+'_'+denominator]=r[name]/r[denominator].replace(0,np.nan)
    return r.reset_index()
def tab(name,x,keys):return save(name,group(x,keys))
def boot(x,keys,unit='seed'):
    # Reuse the same weights across lanes. Repetitions sharing a seed stay in one cluster.
    ids=sorted(x[unit].unique()); n=len(ids)
    weights=np.random.default_rng(4501).multinomial(n,np.ones(n)/n,3000)
    samples={};rows=[]
    for i,y in sorted(x.groupby(keys),key=lambda pair: abs(pair[0])):
        a=y.groupby(unit).agg({'sw':'sum','settled':'sum','hit':'sum','tb':'sum','ok70':'sum','hr':'sum'}).reindex(ids,fill_value=0)
        b=weights@a.to_numpy(float)
        for label,j,l in [('H/F',2,1),('H/S',2,0),('TB/S',3,0),('Q70/S',4,0),('HR/S',5,0)]:
            v=b[:,j]/np.maximum(b[:,l],1)
            samples[i,label]=v
            if (0,label) in samples:
                lo,hi=np.quantile(v-samples[0,label],[.025,.975])
                rows.append(dict(i=i,metric=label,n=len(y),seeds=n,lo=lo,hi=hi))
    return pd.DataFrame(rows)
def league():
    rows=[];scores=[];bootseq={};levels=[];foul=[];diff=[]
    for c in coeff:
        g=pd.DataFrame(json.loads(r) for r in (raw/f'games{c}.jsonl').open(encoding='utf8'))
        assert len(g)==360
        if c in [0,78]:
            old='base' if c==0 else 'final'
            files=sorted(Path('backups/stage4',old).glob('live*.jsonl'))
            if files:
                for i,r in enumerate(l for f in files for l in f.open(encoding='utf8')):
                    a=json.loads(r)
                    assert all(a[key]==g.iloc[i][key] for key in ['seed','a','b','level','first'])
                    if a['checksum']!=g.iloc[i]['checksum']:
                        diff.append(dict(coef=c,game=i,seed=a['seed'],before=str(a['scores']),now=str(g.iloc[i]['scores'])))
                assert i==319
        for flag,a in [('main',g.iloc[:320]),('alt',g.iloc[320:])]:
            sc=pd.DataFrame(a.scores.to_list()).sum(axis=1)
            stats=match(a)
            players=[p for r in a.players for p in r]
            rows.append(dict(coef=c,series=flag,**stats,median=sc.median(),hbp=sum(p['bat']['hbp'] for p in players)/stats['pa'],errors=sum(p['field']['errors'] for p in players),hrGame=stats['hr']/len(a)))
            for run,n in sc.value_counts().items():scores.append(dict(coef=c,series=flag,runs=run,n=n))
        a=g.iloc[:320]
        for level,y in a.groupby('level'):levels.append(dict(level=level,coef=c,**match(y)))
        data=[]
        for r in a.itertuples():
            h=pd.DataFrame(p['bat'] for p in r.players).sum(numeric_only=True)
            data.append([sum(r.scores.values()),h.hits,h.atBats,h.totalBases,h.homeRuns])
            for j,p in enumerate(r.lines[:-1]):
                if p['foul'] and p.get('outcome') is None:
                    q=next((b for b in r.lines[j+1:] if b.get('outcome')),None)
                    if q and p.get('bid')==q.get('bid'):foul.append([c,q['outcome'] in ['single','double','triple','homer']])
        w=np.random.default_rng(4517).multinomial(160,np.ones(160)/160,4000)
        b=w@np.array(data).reshape(160,2,5).sum(axis=1)
        bootseq[c]=dict(runs=b[:,0]/320,bat=b[:,1]/b[:,2],slg=b[:,3]/b[:,2],hr=b[:,4]/320)
    if diff:save("cpu-replay",pd.DataFrame(diff))
    elif not (out/'cpu-replay.csv').exists():save("cpu-replay",pd.DataFrame(columns=['coef','game','seed','before','now']))
    ci=[]
    for c,items in bootseq.items():
        for key,v in items.items():
            lo,hi=np.quantile(v,[.025,.975])
            dlo,dhi=np.quantile(v-bootseq[78][key],[.025,.975])
            ci.append(dict(coef=c,metric=key,lo=lo,hi=hi,vs78lo=dlo,vs78hi=dhi))
    save('league-ci',pd.DataFrame(ci));save('scores',pd.DataFrame(scores));save('levels',pd.DataFrame(levels))
    save('after-foul',pd.DataFrame(foul,columns=['coef','hit']).groupby('coef').hit.agg(['size','mean']).reset_index())
    print(save('league',pd.DataFrame(rows))[['coef','series','bat','slg','runs','hrGame']])

def detailed(name,x):
    # Fair balls only for physics and fielding. Keep Q on any branch that produced it.
    var='t s d z zp relief rescue init internal total q v launch angle dist hang'.split()
    bands=[]
    for i,y in x.groupby('i'):
        for col in var:
            a=y[col].dropna()
            if not len(a):continue
            bands.append(dict(i=i,key=col,n=len(a),mean=a.mean(),sd=a.std(),maximum=a.max(),top5=a.nlargest(math.ceil(.05*len(a))).mean(),
                              **dict(zip(['p10','p25','p50','p75','p90'],a.quantile([.1,.25,.5,.75,.9])))))
    save(name+'-stats',pd.DataFrame(bands))
    f=x[x.settled].copy()
    tab(name+'-flight',f,'i path')
    tab(name+'-directions',f,'i side band')
    tab(name+'-spray',f,'i side swingDir')
    tab(name+'-defense',f,'i field')
    tab(name+'-arc',f,'i tr')
    tab(name+'-bands',x[x.q.notna()],'i bin')
    tab(name+'-quality',x[x.q.notna()],'bin')
    tab(name+'-angles',f,'vb la')
    save(name+'-byrole',f.groupby(['side','band','field']).agg(balls=('hit','size'),outs=('out','sum'),hits=('hit','sum'),catches=('catch','sum'),jumps=('jump','sum'),dives=('dive','sum')).reset_index())
    f['airBand']=np.floor(f.hang*2)/2
    f['gapBand']=np.floor(f.gap/200)*200
    tab(name+'-reach',f[~f.hr],'airBand gapBand')
    # Plot a flight to the catch for an air out, to the first bounce otherwise.
    # For an over-fence ball show the projected target.
    for a,b,c in [('mapX','fx','lx'),('mapY','fy','ly')]:f[a]=f[b].where(f['catch'].eq(1),f[c])
    f['mark']=np.select([f.hr,f.hit,f.roe,f.fc],['HR','安打','失策','野選'],'アウト')
    cols='i M P side seed tr mark field catch mapX mapY fx fy lx ly ox oy v launch angle hang style move react ft margin gap nearest'.split()
    save(name+'-points',f.loc[f.i.isin([0,90,-90,9975,-9975]),cols].round(4))
    print(name,'fair',len(f),'unresolved',x.unresolved.sum())
def matching(name,x):
    # Exact strata, weighted by smaller cell size, no extrapolation outside common support.
    outrows=[]
    def pair(a,b,keys,label,course):
        stats=lambda y:y.groupby(keys).agg(n=('hit','size'),h=('hit','mean'),tb=('tb','mean'))
        u=stats(a).join(stats(b),lsuffix='1',rsuffix='2',how='inner')
        w=u[['n1','n2']].min(axis=1)
        if len(u):
            outrows.append(dict(i=course,fix=label,nA=len(a),nB=len(b),overlap=w.sum(),**{k:np.average(u[k],weights=w) for k in ['h1','h2','tb1','tb2']}))
    f=x[x.settled].copy()
    for i in [-9975,90,9975,-90]:
        for z in ['','vb','la','band','vb la','vb la band']:
            pair(f[f.i==0],f[f.i==i],['M','P','side']+z.split(),z or 'batter',i)
    for k in ['i M P side','i M P side band']:
        pair(f[f.q.between(.6,.7,inclusive='left')],f[f.q>=.80],k.split(),'Q '+k,999)
    save(name+'-matched',pd.DataFrame(outrows))
def repeat():
    x=prepare(read('repeat'));assert len(x)==34000
    t=tab('repeat',x,'group run i')
    prev=pd.read_csv('docs/stage4/hold-final.csv')
    lanes=[0,25,50,75,90,9750,9975,10250,10500,10750,11000,11500,12000]
    prev['i']=[lanes[j] if j<=12 else -lanes[j-12] for j in prev.i]
    a=t[t.group=='old'].sort_values('i');b=prev.sort_values('i')
    for k,l in [('hit','hits'),('settled','ab'),('contact','contacts'),('q','q'),('v','v'),('hr','homers')]:
        np.testing.assert_allclose(a[k].to_numpy(),b[l].to_numpy(),rtol=1e-6)
    tab('repeat-bat',x,'group run i M P side')
    for key,s in [('old',x[x.group=='old']),('repeat5',x[x.run==5]),('repeat9',x[(x.group=='fresh')&(x.run==9)])]:
        save(key+'-ci',boot(s,'i'))
        if key!='repeat9':
            detailed(key,s);matching(key,s)
    w=prepare(read('wide'))
    assert len(w)==9900
    tab('fixed',w,'i')
    tab('wide',w,'i pos ms')
    print('matched 25 courses')
def zero():
    z=prepare(read('zero'))
    a=z[z['mode']=='zoneTiming'].reset_index(drop=True);b=z[z['mode']=='stage4'].reset_index(drop=True)
    assert len(a)==550
    for k in 'contact miss s d t z init internal q roll foul outcome v launch dist angle'.split():pd.testing.assert_series_equal(a[k],b[k])
    print('zero vs stage3',len(a))
def batch():
    a=prepare(read('abilities'));print('abilities',len(a))
    std=a[a.i.isin([0,-75,75,-9975,9975])]
    tab('matrix',std,'M P')
    tab('matrix-course',std,'i M P')
    tab('types',std,'M P side')
    for name,y,col in [('meet',a[a.P==5],'M'),('power',a[a.M==5],'P')]:
        tab(name,y,col+' i')
        tab(name+'-key',y[y.i.isin([0,-75,75,-9975,9975])],col)
    tab('methods',prepare(read('other')),'i method run')
    c=prepare(read('central'))
    tab('center-all',c,'M P')
    for threshold in [.95,.90,.85]:
        t=c[(c[['s','t','z']]>=threshold).all(axis=1)]
        tab('perfect'+str(int(100*threshold)),t,'M P')
        tab('perfect-field'+str(int(100*threshold)),t[t.settled],'field')
        save('depth'+str(int(100*threshold)),t.groupby(['M','P']).d.describe().reset_index())
    tab('center-time',c,'M P ms')
    tab('center-q',c,'bin')
    tab('center-arc',c[c.settled],'bin tr')
    tab('center-def',c[c.settled],'bin field')
    matching('center',c)
    tab('center-miss',c[c.err.abs().between(20,40)],'M P')
def projection():
    x=prepare(read('search'))
    tab('scan',x,'i')
    tab('segments',x[x.contact.eq(1)],'region')
    tab('scan-side',x,'side i')
    tab('scan-pos',x,'i pos')
    y=x[x.i.isin(major)]
    tab('scan-time',y,'i pos ms')
    tab('course-check',x,'side i take')
    save('mirror',x.groupby(['i','M','P','pos','ms'])[['z','edgeNow','s','t','d','relief','contact']].agg(lambda s:s.max()-s.min()).max().to_frame('maxDiff').reset_index())
    def H(a,b,x):
        u=np.clip((x-a)/(b-a),0,1);return u*u*(3-2*u)
    e=x.edgeNow
    pot=.78*(1-x.z)*H(.88,1,x.s)*H(-1.55,-.62,e)*(1-H(-.05,.60,e))*(1-H(.71,.90,x.z))*(1-H(.55,1,x.rescue))
    z=[]
    for limit in [12,18,24,30]:
        T=1/(1+(np.maximum(x.err.abs()-limit,0)/52)**2)
        r=(pot*H(.915,.995,T)).fillna(0)
        if limit==12:np.testing.assert_allclose(r,x.relief.fillna(0),atol=1e-10)
        m=x.assign(active=r.gt(0),near=(r.gt(0)&T.ge(.995)),maxAbs=r.ge(.78*.9),full=T.eq(1),r=r)
        for label,h in [('all',m),('edge',m[m.i.abs()==9975]),('inner',m[m.i==-9975]),('outer',m[m.i==9975])]:
            z.append(dict(limit=limit,group=label,n=len(h),contacts=h.contact.sum(),full=h.full.mean(),active=h.active.mean(),near=h.near.mean(),maxAbs=h.maxAbs.mean(),mean=h.r.mean()))
    save('future',pd.DataFrame(z))
    q=x[x.contact==1].copy()
    for col in ['t','s','z','edgeNow','rescue']:
        q['floor']=np.floor(q[col]*10)/10
        tab('gate-'+col,q,'floor')
    tab('mastery',q[q.s.ge(.95)&q.t.ge(.95)],'i')
    print('scan',len(x))
if __name__=='__main__':
    for name in sys.argv[1:]:globals()[name]()

