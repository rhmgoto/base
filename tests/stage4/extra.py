from metrics import *
import warnings
warnings.filterwarnings("ignore",message="Mean of empty slice")
def put(k,s,x,g):
    save(k+'-'+s,by(x,g))
def diagnostic(x):
    y=x[x.q.notna()]
    return dict(n=len(x),nq=len(y),q=y.q.mean(),v=y.v.mean(),weak=y.v.lt(90).sum(),pass70=y.q.ge(.70).sum(),fair=y.v.count(),below40=y.q.lt(.4).sum())
def supplement():
    np.testing.assert_array_equal(*[np.load(raw/s/'geometry.npy') for s in ('base','final')])
    old,new=[pd.read_pickle(raw/s/'check.pkl') for s in ('base','final')]
    pairedRoll=old.roll.eq(new.roll)&old.q.notna()&new.q.notna()
    for cond in [old.i.eq(0),old.z.ge(.9),old.s.le(.88),old.t.le(.915),old.rescue.ge(1),old.i.isin([10,11,12,22,23,24])]:
        assert old.q[cond].equals(new.q[cond])
    print('equal contact geometry',len(old),'paired Q',pairedRoll.sum(),'changed Q',((old.q!=new.q)&pairedRoll).sum())
    for s,x in zip(('base','final'),(old,new)):
        c=x[x.contact.eq(1)].copy()
        c['grade']=pd.cut(c.total,[0,.4,.6,.7,.8,.9,1.01],right=False).astype(str)
        save('feedback-'+s,by(c,'grade',diagnostic))
        save('mastery-'+s,by(c[c.t.ge(.9)&c.s.eq(1)],'i',diagnostic))
        for k,n in [('verify',9840),('pitch',6048),('target',5760),('virtual',18450)]:
            z=inputs(s,k)
            assert len(z)==n
            if s=='final':paired(inputs('base',k),z)
            if k=='verify':
                put('validation',s,z,'origin i')
                put('verify-batters',s,z,'origin i M P')
            if k=='pitch':put(k,s,z,'group kind bend')
            if k=='target':
                z['intended']=((z.i==6)&(z.err>20)&(z.angle>10))|((z.i==18)&(z.err< -20)&(z.angle< -10))
                put(k,s,z,'i pos intended')
            if k=='virtual':
                put('speed',s,z,'speed i')
                put('region',s,z[z.contact.eq(1)],'region')
        g=read(s,'policy*');assert len(g)==192
        out=[]
        for axis,cats in [('plan',g.i%6),('control',(g.i//6)%4),('operator',(g.i//24)%4)]:
            for j,w in g.groupby(cats):out.append(dict(axis=axis,category=j,**match(w)))
        save('tactics-'+s,pd.DataFrame(out))
        g=read(s,'live*')
        x=pd.DataFrame(p for r in g.lines for p in r)
        save('league-grade-'+s,by(x[x.q.notna()].assign(bin=lambda d:(10*d.q).astype(int)),'bin',diagnostic))
def confirm():
    boot={}
    for s in ('base','final'):
        x=inputs(s,'hold')
        assert len(x)==15840 and x.seed.nunique()==48
        z=x[x.step==0]
        assert len(z)==12000
        put('hold',s,z,'i')
        put('hold-type',s,z,'M P i')
        put('hand',s,z,'side i')
        put('steps',s,x[x.i.isin([6,18])],'i M P step')
        save('calls-'+s,z.groupby(['i','take']).size().reset_index(name='count'))
        rng=np.random.default_rng(48050)
        w=rng.multinomial(48,np.ones(48)/48,size=4000)
        boot[s]={}
        for i,y in z.groupby('i'):
            a=y.assign(v=y.v.where(y.fair),hit=y.tb.gt(0)&y.ab,pass70=y.q.ge(.7)).groupby('seed')
            tot=lambda k:w@a[k].sum().to_numpy(dtype=float)
            div=lambda k:w@a[k].count().to_numpy(dtype=float)
            with np.errstate(invalid='ignore',divide='ignore'):
                boot[s][i]=dict(q=tot('q')/div('q'),v=tot('v')/div('v'),hit=tot('hit')/tot('ab'),slg=tot('tb')/tot('ab'),pass70=tot('pass70')/div('q'))
    out=[]
    for i,z in boot['final'].items():
        for k,y in z.items():
            diff=y-boot['base'][i][k]
            if np.isfinite(diff).all():out.append(dict(i=i,metric=k,lo=np.quantile(diff,.025),hi=np.quantile(diff,.975)))
    save('hold-ci',pd.DataFrame(out))
if __name__=='__main__':
    if len(sys.argv)==1 or 'supplement' in sys.argv:supplement()
    if len(sys.argv)==1 or 'confirm' in sys.argv:confirm()

