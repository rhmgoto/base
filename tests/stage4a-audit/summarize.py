from stats5 import *
def evaluate():
    x=prepare(read('test'))
    policies=['fixed3','fixed4','ownq','ownh','owntb']
    combined=[];types=[];current=[]
    for c in coeff:
        a=x[x.coef.eq(c)|x['copies'].map(lambda r:isinstance(r,list) and c in r)].copy()
        a['coef']=c
        for p in policies:
            j=a[a.tags.map(lambda d:p in d.get(str(c),[]))]
            if p=='ownq' and c==78:current=j
            count=40 if p=='ownq' else 32 if 'fixed' in p else 20
            y=j[j.i.isin(major)&(j.rep<count)]
            assert len(y)==110*count,(p,c,len(y))
            combined.append(group(y,'i').assign(policy=p,coef=c))
            types.append(group(y,'i M P side').assign(policy=p,coef=c))
    save('policies',pd.concat(combined))
    save('by-batter',pd.concat(types))
    a=current
    assert len(a)==30960,len(a)
    tab('best',a,'i')
    tab('best-side',a,'i side')
    tab('best-bat',a,'i M P')
    tab('best-strata',a,'i M P side')
    detail=a[a.i.isin(major)]
    for k,t in detail.groupby(detail.rep//100):
        tab('confirm'+str(k),t,'i')
        save('confirm-ci'+str(k),boot(t,'i'))
    save('best-ci',boot(detail,'i'))
    detailed('best',a)
    matching('best',detail)
    tab('best-legs',detail[detail.settled],'i side tr')
    tab('best-hbp',a,'i take')
    m=detail[detail.i.isin([0,-9975,9975,90])]
    tab('best-focus',m,'i side M P band')
    tab('best-region',a,'region')
    tab('best-ability',detail,'M P')
    print('unique test',len(x),'validation',len(a),'unresolved',x.unresolved.sum())
def window():
    w=prepare(read('window'))
    assert len(w)==20020
    tab('window',w,'coef i step')
    tab('window-side',w,'coef i side step')
    rows=[]
    for (coef,i,side),z in w.groupby(['coef','i','side']):
        for k in [60,70,75,80]:
            a=z.groupby('step')['ok'+str(k)].mean()
            for prob in [.1,.5]:
                ok=a[a>=prob].index.tolist()
                runs=[]
                for t in ok:
                    if not runs or t-runs[-1][-1]>5:runs.append([])
                    runs[-1].append(t)
                rows.append(dict(coef=coef,i=i,side=side,threshold=k,minProb=prob,n=len(z),seeds=z.seed.nunique(),sumMs=5*len(ok),maxRunMs=max([len(v)*5 for v in runs]+[0]),ranges=str(runs),peak=a.max(),effectiveMs=5*a.sum()))
    save('widths',pd.DataFrame(rows))
    x=prepare(read('rank'))
    a=[]
    for c in coeff:
        y=x[x.i.isin(major)&(x.coef.eq(c)|x['copies'].map(lambda r:isinstance(r,list) and c in r))].copy()
        a.append(group(y,'i').assign(coef=c))
    save('ranked',pd.concat(a))
def human():
    x=prepare(read('timing'))
    tab('timing',x,'i sd')
    tab('timing-means',x[x.i.isin(major)],'sd')
    tab('timing-direction',x[x.i.isin(major)],'i sd side')
    x=prepare(read('shift'))
    b=x[x.units==0][['side','seed','i','px','py']].rename(columns={'px':'x0','py':'y0'})
    x=x.merge(b,on=['side','seed','i'],validate='m:1')
    x['actual']=np.hypot(x.px-x.x0,x.py-x.y0)/18
    x['limited']=x.actual<x.units-.0001
    z=x.groupby(['i','axis','units']).agg(actual=('actual','mean'),limited=('limited','sum')).reset_index()
    save('shift',group(x,'i axis units').merge(z))
    x=prepare(read('guess'))
    tab('guess',x,'code i wait sd')
    tab('guess-mean',x[x.code.isin(list('ABCDEFGHI'))],'wait sd')
    x=prepare(read('model'))
    tab('model',x,'level i')
    tab('model-type',x,'level i M P')
    tab('model-standard',x[(x.M==5)&(x.P==5)],'level i')
    x=prepare(read('speed'))
    known=x[x.kind.eq('normal')&x.speed.eq(x.waitSpeed)]
    tab('speed',known,'speed sd')
    tab('speed-course',known,'speed i sd')
    tab('pace',x[x.kind.eq('normal')&x.sd.eq(30)],'waitSpeed speed')
    pitches=x[x.kind.ne('normal')].copy()
    pitches['wrong']=(pitches.edgeNow.le(0)!=pitches['take'].eq('strike')).astype(float).where(pitches.edgeNow.notna()&pitches['take'].isin(['strike','ball']))
    pitches['displacement']=(pitches.cross-pitches.aim).abs()/18
    a=pitches.groupby(['kind','curve','i']).agg(decisions=('wrong','count'),mismatch=('wrong','sum'),wrongRate=('wrong','mean'),shift=('displacement','mean')).reset_index()
    save('curves',group(pitches,'kind curve i').merge(a))
    tab('curve-calls',pitches,'i kind curve take')
    tab('curve-mean',pitches,'kind curve')
    print('input study done')
def totals():
    rows=[]
    for f in sorted(raw.glob('*.jsonl')):
        if f.name.startswith(('probe','example')):continue
        with f.open('rb') as r:rows.append(dict(name=f.stem,n=sum(1 for _ in r)))
    t=save('runs',pd.DataFrame(rows))
    print(t.groupby(t.name.str.replace(r'[0-9]+$','',regex=True)).n.sum())
if __name__=='__main__':
    for task in sys.argv[1:]:globals()[task]()

