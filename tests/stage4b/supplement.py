from pathlib import Path
import runpy
globals().update(runpy.run_path("tests/stage4b/metrics.py"))
vs=['A','B','C','D','D16']
def fielding():
    summary=[];defense=[];models=[];vol=[];positions=[];sides=[];reps=[]
    for name in vs:
        v='live' if name=='D16' else name
        a=read(v,'field')
        g=read(name,'games')
        assert len(g)==320 and a.checksum.equals(g.checksum) and a.scores.equals(g.scores)
        b=pd.DataFrame([r for row in a.lines for r in row])
        t=b.loc[b.d.notna()&~b.foul].copy()
        if_in=t.role.isin(['SS','2B','P','CA','1B','3B'])
        of=t.role.isin(['L','R','C'])
        caught=t.caught.eq(True)
        rev=0
        for row in a.lines:
            before=0
            for r in row:
                if not r.get('tail'):continue
                diff=r['tail']['home']-r['tail']['away']
                if before*diff<0:rev+=1;break
                if diff:before=diff
        summary.append(dict(v=name,fair=len(t),observed=t.role.notna().sum(),insideHit=(if_in&t.outcome.eq('single')).sum(),ifCatch=(if_in&caught).sum(),ofCatch=(of&caught).sum(),reversal=rev,arc=t.drive.eq(True).sum(),hard=(t.tr.eq('grounder')&t.v.ge(125)).sum(),linerHit=t.loc[t.tr.eq('liner'),'hit'].mean(),airOut=(t.tr.eq('fly')&of&caught).sum(),pop=t.angle.ge(50).sum(),height=t.h.mean(),time=t.bt.mean()))
        x=prepare(read(name,'verify'))
        acc=x[x.fair]
        inf=acc.field.isin(['P','SS','2B','CA','1B','3B'])
        out=acc.field.isin(['L','C','R'])
        d=dict(v=name,shots=len(acc),passed=(acc.hard&out).sum(),drop=(acc.liner&out&acc.single).sum(),gap=(acc.band.isin(['左中間','右中間'])&(acc.double|acc.triple)).sum(),deepLine=(acc.liner&out&(acc.double|acc.triple)).sum(),wall=acc.impact.sum(),nearWall=(acc['catch'].eq(1)&acc.dist.ge(95)).sum(),throwGround=(acc.grounder&acc.throwOut.gt(0)).sum(),runOut=acc.runOut.sum(),roe=acc.roe.sum(),fc=acc.fc.sum(),err=acc.error.sum(),ground=acc.grounder.sum(),liner=acc.liner.sum(),fly=acc.fly.sum())
        for key,mask in [('ig',inf&acc.grounder),('il',inf&acc.liner),('ol',out&acc.liner)]:
            z=acc[mask]
            d.update({key:len(z),key+'Out':z.out.mean(),key+'Catch':z['catch'].mean()})
        defense.append(d)
        y=prepare(read(name,'human'))
        if name in ['A','D16']:
            models.append(group(y.assign(variant=name,read=np.where(y.wait.isna(),'initial',np.where(y.wait.eq(y.i),'yes','no'))),'variant level read'))
        z=prepare(read(name,'perfect'))
        sides.append(group(z.assign(variant=name),'variant side'))
        for key,part in [('perfect',z),('verify',acc)]:
            f=part[part.fair]
            cl=np.select([f.grounder&f.hard,f.grounder,f.liner&f.launch.lt(15),f.liner,f.low,f.mid,f.high,f.popup],['hard','soft','lineLow','lineHigh','flyLow','flyMid','flyHigh','pop'],'other')
            vol.append(group(f.assign(variant=name,band4=cl,job=key),'variant job band4'))
        positions.append(group(x[x.sd.eq(0)&x.group.eq('opt')].assign(variant=name),'variant i side'))
        j=prepare(read(name,'extra'))
        reps.append(group(j.assign(variant=name),'variant dt kind method speed'))
    for k,l in [('fielding',summary),('defense',defense)]:save(k,pd.DataFrame(l))
    for k,l in [('models',models),('sides',sides),('bands',vol),('positions',positions),('stability',reps)]:save(k,pd.concat(l))
def confirmation():
    h=[]
    for v in ['A','B','C','D','live','cutLift','cutAngle']:
        z=prepare(read(v,'hold'))
        assert len(z)==3600 and z.minScore.min()>=.95 and not z.unresolved.any()
        h.append(group(z.assign(variant=v),'variant M P'))
    save('hold',pd.concat(h))
    for v in ['A','live']:games(v,'fresh')
    for job in ['extra','perfect','games']:
        assert (src/('live-'+job+'0.jsonl')).read_bytes()==(src/('D16-'+job+'0.jsonl')).read_bytes()
    for v in vs+['D13']:
        r=load(v+'-runs')
        assert len(r)==8 and not r.unresolved.sum()
    print('field replay, final, independent checks passed')
fielding()
confirmation()

