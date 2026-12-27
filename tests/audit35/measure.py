from stats import *
def data(k):return prep(read(k+'-*-base'))
def width(x):
    # Count eligible input grid points within each otherwise fixed sweep.
    def span(mask):return x[mask].delay.nunique()*5
    return dict(touch=span(x.contact==1),corems=span(x.region=='core'),**{'ms'+str(q):span(x.q>=q/100) for q in [50,70,80,90]},
        fair70=span((x.q>=.7)&x.fair),yellow=x.yellow.iloc[0],plate=x.plate.iloc[0],arrival=x.arrival.iloc[0],travel=x.travel.iloc[0])
def loadAll():
    d=data('dir');assert len(d)==17496
    c=d[d.contact==1].copy()
    c["bin"]=(c.err/10).round()*10
    for key in ['sector','nine','side i speed nine','i sector','bin','bin i','bin side']:
        table('dir-'+key.replace(' ','-'),c,key)
    table('fair-vector',c[c.fair],'bin i')
    table('check',c,'band')
    table('clean-direction',c[c.fair & (c.err.abs()<=60)],'sector')
    table('bin-course',c.assign(bucket=(c.err/20).round()*20),'i bucket')
    table('aim-side',c,'bin side',lambda z:dict(n=len(z),fair=z.fair.sum(),pull=(z[z.fair].lean==-1).mean() if 'lean' in z else (z[z.fair].angle < -10).mean(),push=(z[z.fair].angle>10).mean(),t=z.t.mean(),angle=z[z.fair].angle.mean()))
    c['lean']=np.sign(c.angle)*c.angle.abs().gt(10)
    table('aim',c,'bin',lambda z:dict(n=len(z),fair=z.fair.sum(),pull=(z[z.fair].lean==-1).mean(),push=(z[z.fair].lean==1).mean(),t=z.t.mean(),angle=z[z.fair].angle.mean()))
    a=data('ability');assert len(a)==41000
    table('ability',a,'M P')
    table('ability-directions',a[a.fair & a.M.isin([3,5,10]) & a.P.isin([3,5,10])],'M P sector')
    table('ability-early',a[a.fair & a.M.isin([3,5,10]) & a.P.isin([3,5,10]) & ((a.err<-20)&(a.angle<-10)|(a.err>20)&(a.angle>10))],'M P sector')
    table('ability-lanes',a[a.M.isin([1,3,5,7,10])&a.P.isin([1,3,5,7,10])],'M P i')
    table('runner',data('runner'),'run')
    v=data('speed');assert len(v)==15552
    table("speed",v,"speed")
    w=by(v,"speed side i seed",width)
    save('windows',w.groupby('speed').mean(numeric_only=True).drop(columns=['i','seed']).reset_index())
    save('windows-course',w.groupby(['speed','i']).mean(numeric_only=True).drop(columns='seed').reset_index())
    noise=data('noise')
    noise['dt']=noise.dt.round(2)
    table("noise",noise,"speed dt sd")
    table("lag",noise,"speed dt sd",lambda z:dict(meanLag=(z.applied-z.delay).mean(),errAbs=z.err.abs().mean(),t=z.t.mean(),partial=z.applied.isna().sum()))
    p=data('pitch')
    table("pitch",p,"group kind bend")
    table('pitch-flight',p,'group kind bend',lambda x:dict(count=x.cross.count(),delta=(x.cross-x.goal).abs().mean(),maxDelta=(x.cross-x.goal).abs().max(),speed=x.speed.mean(),shift=x['shift'].abs().mean(),travel=x.travel.mean(),strike=(x['take']=='strike').mean(),hbp=(x['take']=='hbp').mean()))
    table('pace',data('pace'),'prev speed use')
    print('base tables done',flush=True)
def courses():
    for k in ['course','edge']:
        x=data(k);assert len(x)==(83750 if k=='course' else 26400)
        a=x[x.hold.isna()].copy();h=x[x.hold==1]
        table(k+'-positions',a,'i pos')
        table(k+'-pos-all',a,'pos')
        table(k+'-types',a[a.pos=='initial'],'M P i')
        table(k+'-takes',a,'i pos',lambda r:dict(cross=r.cross.mean(),edge=r.edge.mean(),strike=r['take'].eq('strike').mean(),ball=r['take'].eq('ball').mean(),hbp=r['take'].eq('hbp').mean(),yellow=r.yellow.mean()))
        q=by(a,'M P i pos')
        # Select the best position and time exclusively on training seeds.
        t=a.groupby(['M','P','i','pos','delay']).agg(u=('utility','mean'),core=('core','mean') if 'core' in a else ('s','mean'),peak=('q','max')).reset_index()
        t['tie']=(t.delay+160).abs()
        best=t.sort_values(['u','tie'],ascending=[False,True]).drop_duplicates(['M','P','i'])
        def spans(r):
            step=5 if k=='course' else 10
            return dict(corems=r[r.region=='core'].delay.nunique()*step,goodms=r[r.q>=.7].delay.nunique()*step,repeatms=sum(r.groupby('delay').utility.min()>=.7)*step)
        best=best.drop(columns="core").merge(q,on=["M","P","i","pos"]).merge(by(a,"M P i pos",spans))
        save(k+'-best',best)
        test=h.merge(best[['M','P','i','pos','delay']],on=['M','P','i','pos','delay'])
        assert len(test)==(25*5*12 if k=='course' else 16*5*16)
        table(k+'-test',test,'M P i')
        table(k+'-test-all',test,'i')
        table(k+'-test-pos',h,'i pos')
        table(k+'-direction',a[(a.M==10)&a.contact.eq(1)],'i sector')
    print('course done',flush=True)
def contrasts():
    scores=[]
    for m in ['base','d50','d0','rescue','t30','t45','t60','t80']:
        a=prep(read("virtual-0-"+m)); assert len(a)==18450,m
        if m=='base':
            ref=a.copy()
            h=ref[ref.contact==1]
            table('overlap',h,'i',lambda r:dict(n=len(r),**{k:(r[k]<.5).mean() for k in ['s','d','z','t']},extra=(r.extra>0).mean(),rescue=(r.rescue>0).mean(),multi=(r[['s','d','z','t']].lt(.5).sum(axis=1)>=2).mean()))
            table('overlap-time',h.assign(bucket=pd.cut(h.err,[-500,-60,-30,30,60,500],labels=['early2','early','on','late','late2'])),'bucket')
            metrics='d s t z M speed v launch q'.split()
            corr=[]
            for key in ['all','i','M','speed']:
                for name,y in ([('all',h)] if key=='all' else h.groupby(key)):
                    for source in ['d','s','t','z']:
                        corr.append(dict(group=key,val=name,n=len(y),src=source,**y[metrics].corr().loc[source].to_dict()))
            save('corr',pd.DataFrame(corr))
        for key in ['seed','i','applied','contact','sample','d','s','z','progress','chosen','x','y','err','region','reach']:
            pd.testing.assert_series_equal(a[key],ref[key],check_exact=True)
        hit=a.contact==1;ok=hit&a.q.notna()&ref.q.notna();pair=ok&a.roll.eq(ref.roll)
        a['pair']=pair;a['dq']=(a.q-ref.q).where(pair);a['initDelta']=a.init-ref.init
        a['sector']=ref.sector
        z=agg(a);z.update(method=m,paired=pair.sum(),both=ok.sum(),dq=a.dq.mean(),initDelta=a.initDelta.mean(),diff=(a.dq.abs()>.05).mean())
        scores.append(z)
        for key in ['sector','M','speed','i']:
            r=by(a[hit],key)
            r=r.merge(a[hit].groupby(key).agg(delta=('dq','mean'),matched=('dq','count'),initDelta=('initDelta','mean')).reset_index())
            r['method']=m
            if m=='base':globals()['group'+key]=[]
            globals()['group'+key].append(r)
        if m=='d0':
            x=ref.copy()
            excellent=(x.t>=.9)&(x.s==1)&(x.z>=.9)
            cases=[excellent&(x.d<=.3),(x.t>=.8)&(x.s==1)&(x.z>=.8)&(x.d<=.5),
                excellent&(x.q<.6)&(a.q>=.6)&pair,(x.s<1)&(x.d>=.8)&(x.q>=.7)&(a.q<.7)&pair,
                (x.s<1)&(x.d>=.8),excellent,excellent&(x.d<=.5)]
            save('conflicts',pd.DataFrame([{**agg(x[b]),'case':j+1,'delta':a[b].dq.mean(),'paired':a[b].dq.count(),'initDelta':a[b].initDelta.mean()} for j,b in enumerate(cases)]))
            table('impact-depth',a[hit].assign(bucket=(a[hit].d*10).astype(int)),'bucket',lambda b:dict(n=len(b),pairs=b.dq.count(),delta=b.dq.mean(),init=b.initDelta.mean(),q=b.q.mean()))
        if m=='t45':
            # Bin by the *baseline* vector. Do not reclassify a hit after an RNG branch change.
            sub=(ref.s==1)&ref.fair&pair
            table('core-timing',a[sub],'sector',lambda b:dict(n=len(b),delta=b.dq.mean(),init=b.initDelta.mean(),q=b.q.mean()))
    for key in ['sector','M','speed','i']:save("virtual-"+key,pd.concat(globals()['group'+key]))
    save("variants",pd.DataFrame(scores))
    # Nearest-condition bins for descriptive timing contrast, never matched on result.
    c=ref[ref.fair & ref.q.notna()].copy()
    c['tone']=pd.cut(c.err.abs(),[-1,15,35,65,105,250],labels=['on','slight','mid','far','extreme'])
    key=['M','P','i','speed','region']
    for v in ['d','z','s']:c[v+'bin']=(c[v]*10).round();key.append(v+'bin')
    r=c.groupby(key+['tone'],observed=True).q.mean().unstack()
    save('matched',pd.DataFrame([dict(group=k,n=len(s),on=s.on.mean(),off=s[k].mean(),delta=(s[k]-s.on).mean()) for k in r if k!='on' for s in [r[['on',k]].dropna()]]))
    save('scatter',c[['d','q','z','M','P']].sample(min(len(c),1000),random_state=35))
    table('virtual-display',ref[hit],'band')
    save('anomalies',pd.DataFrame([dict(case=k,n=b.sum(),events=(b&e).sum(),rate=div((b&e).sum(),b.sum())) for k,b,e in [('weak90',ref.fair&(ref.total>=.9),ref.v<90),('foul80',ref.total>=.8,ref.foul==1),('liner30',ref.fair&(ref.total<=.3),(ref.v>=140)&(ref.tr=='liner'))]]))
    print('variants done',flush=True)
if __name__=='__main__':
    for f in sys.argv[1:] or ['loadAll','courses','contrasts']:globals()[f]()

