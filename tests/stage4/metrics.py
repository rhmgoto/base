from pathlib import Path
import sys,json
sys.path.insert(0,str(Path('tests/audit35').resolve()))
from stats import prep,agg,by,np,pd
raw=Path('backups/stage4')
dst=Path('docs/stage4')
def save(name,df):
    df.to_csv(dst/(name+'.csv'),index=False,float_format='%.7g',encoding='utf-8-sig')
    return df
def read(s,k):
    loc=raw/s
    if s=='old' and k=='live*' and not list(loc.glob('live*.jsonl')):loc=Path('backups/audit35')
    return pd.DataFrame([json.loads(l) for f in sorted(loc.glob(k+'.jsonl')) for l in f.open(encoding='utf8')])
def inputs(s,k):return prep(read(s,k+'-*-base'))
def match(g):
    players=[p for row in g.players for p in row]
    h=pd.DataFrame(p['bat'] for p in players).sum(numeric_only=True)
    assert h.hits==sum(p['pitch']['hitsAllowed'] for p in players if p['pitch'])
    x=pd.DataFrame(p for row in g.lines for p in row)
    sc=pd.DataFrame(g.scores.tolist());runs=sc.sum(axis=1)
    a=h.atBats; pa=h.plateAppearances
    obp=(h.hits+h.walks+h.hbp)/(a+h.walks+h.hbp+h.sacrificeFlies)
    f=x[x.d.notna()&~x.foul];q=x.q.dropna()
    return dict(games=len(g),pitches=len(x),pa=pa,ab=a,h=h.hits,bat=h.hits/a,obp=obp,slg=h.totalBases/a,ops=obp+h.totalBases/a,
        single=h.singles,double=h.doubles,triple=h.triples,hr=h.homeRuns,hrRate=h.homeRuns/a,singleRate=h.singles/a,doubleRate=h.doubles/a,tripleRate=h.triples/a,
        fc=(x.outcome=='fielderChoice').sum(),err=h.errorsReached,runOut=sum(p['run']['outs'] for p in players),
        k=h.strikeouts/pa,bb=h.walks/pa,miss=x.miss.sum()/x.swing.sum(),foul=x.loc[x.d.notna(),'foul'].mean(),
        contact=x.d.count(),fair=len(f),v=f.v.mean(),q=q.mean(),q50=q.median(),q95=q.quantile(.95),strong=(q>=.7).mean(),
        ground=(f.tr=='grounder').mean(),liner=(f.tr=='liner').mean(),fly=(f.tr=='fly').mean(),
        runs=runs.mean(),shut=(runs==0).mean(),oneShut=(sc.min(axis=1)==0).mean(),seconds=g.ticks.mean()/60)
def games():
    out=[];level=[];margins=[];boot={}
    for s in ['old','base','final']:
        g=read(s,'live*').sort_values('i').reset_index(drop=True)
        assert len(g)==320 and g.i.nunique()==320
        if s=='old':old=g
        elif s=='base':
            for k in ['scores','ticks','checksum','draws','seed']:assert old[k].equals(g[k]),k
        out.append(dict(stage=s,**match(g)))
        for val,y in g.groupby('level'):level.append(dict(stage=s,level=val,**match(y)))
        sc=pd.DataFrame(g.scores.tolist())
        for margin,count in (sc.away-sc.home).abs().value_counts().items():margins.append(dict(stage=s,margin=margin,n=count))
        a=pd.DataFrame([pd.DataFrame([p['bat'] for p in row]).sum(numeric_only=True) for row in g.players])
        a['runsTotal']=sc.sum(axis=1)
        rng=np.random.default_rng(48050)
        w=rng.multinomial(160,np.ones(160)/160,size=4000)
        sums=lambda col:w@a[col].to_numpy().reshape(160,2).sum(axis=1)
        boot[s]=dict(bat=sums('hits')/sums('atBats'),slg=sums('totalBases')/sums('atBats'),hrGame=sums('homeRuns')/320,runs=sums('runsTotal')/320)
    print(save('league',pd.DataFrame(out))[['stage','bat','slg','runs','fc','hr','runOut']])
    save('levels',pd.DataFrame(level));save('margins',pd.DataFrame(margins))
    save('ci',pd.DataFrame([dict(metric=k,lo=np.quantile(v-boot['base'][k],.025),hi=np.quantile(v-boot['base'][k],.975)) for k,v in boot['final'].items()]))
    r=[]
    for s in ['old','base']:
        x=inputs(s,'runner')
        for run,y in x.groupby('run'):
            r.append(dict(stage=s,run=run,fc=y.outcome.eq('fielderChoice').sum(),errors=y.outcome.eq('error').sum(),runOut=y.outs.map(lambda t:'batter-tag-' in str(t)).sum(),**agg(y)))
    save('runner',pd.DataFrame(r))
def policy():
    rows=[]
    for s in ['base','final']:
        g=read(s,'policy*');assert len(g)==192
        for p in range(6):
            for c in range(4):
                for op in range(4):
                    z=g[g.i%96==24*op+6*c+p]
                    assert len(z)==2
                    rows.append(dict(stage=s,plan='ABCDEF'[p],control=['exact','mid','high','low'][c],operator=op,**match(z)))
    save('policies',pd.DataFrame(rows))
def paired(x,y):
    for k in 'i seed side M P kind pos delay applied contact miss sample region d s t z progress chosen x y err reach batAngle batSpeed body zr'.split():
        # batAngle is reconstructed by subtraction after defense, not the impact sample.
        if k=='batAngle':np.testing.assert_allclose(x[k],y[k],atol=1e-12,rtol=0,equal_nan=True)
        elif k in x or k in y:pd.testing.assert_series_equal(x[k],y[k],check_exact=True)
def variants():
    a=inputs('base','virtual');rows=[];sub=[]
    for s in ['base','B','C','D','E','F','final']:
        x=inputs(s,'virtual')
        assert len(x)==18450
        paired(a,x)
        ok=x.roll.eq(a.roll)&x.q.notna()&a.q.notna()
        g=read(s,'live*' if s in ['base','final'] else 'sample')
        assert len(g)>=24
        stats=match(g.sort_values('i').head(24))
        rows.append(dict(stage=s,paired=ok.sum(),diff=(x.q-a.q)[ok].mean(),runs=stats['runs'],bat=stats['bat'],gameHR=stats['hr'],**agg(x)))
        subset=x[x.t.ge(.9)&x.s.eq(1)]
        for key,v in [('core',subset),('tip',x[x.region=='tip']),('root',x[x.region=='root'])]:
            for i,y in v.groupby('i'):sub.append(dict(stage=s,segment=key,i=i,**agg(y)))
    print(save('candidates',pd.DataFrame(rows))[['stage','q','v','pass70','runs','bat','gameHR']])
    save('candidate-lanes',pd.DataFrame(sub))
def scan(s):
    x=inputs(s,'scan')
    assert len(x)==96000,len(x)
    keys=['M','P','side','i']
    u=x.groupby(keys+['pos','delay']).agg(utility=('utility','mean'),core=('s','mean'),q=('q','mean'),t=('t','mean')).reset_index()
    best=u.sort_values(['utility','t'],ascending=False).drop_duplicates(keys).sort_values(keys)
    best.to_json(raw/s/'best.json',orient='records')
    def breadth(y):
        ok=y.fair & y.q.ge(.7)
        return dict(qms=y.loc[ok,'delay'].nunique()*10,repeatms=(y[ok].groupby('delay').size()>=2).sum()*10)
    loc=best[keys+['pos']]
    save('best-'+s,best.merge(by(x.merge(loc),keys, breadth)))
    save('scan-'+s,by(x,'i'))
    save('position-'+s,by(x,'i pos'))
    save('segment-'+s,by(x[x.contact==1],'i region'))
    save('operation-'+s,by(x,'side M P'))
    # Keep a digest of the event before any batting result RNG is consumed.
    keys='i seed side M P kind pos delay applied contact miss sample region d s t z progress chosen x y err reach batAngle batSpeed zr'.split()
    if 'body' in x:keys+=['body']
    np.save(raw/s/'geometry',pd.util.hash_pandas_object(x[keys]).to_numpy())
    x[['z','q','roll','total','t','s','i','contact','foul','v','tr','region','rescue','err']].to_pickle(raw/s/'check.pkl')
    print(s,len(x),x.contact.sum(),flush=True)
if __name__=='__main__':
    for name in sys.argv[1:]:
        if name in ['base','final']:scan(name)
        else:globals()[name]()

