from geometry import *
import sys
vs='A C D1 D235 D335 E'.split()
paths='A P1 P2 P3 P4 P5 P6 P7 physical E P10 C25 C C75 med mean max'.split()
pilot='A C E D1 D225 D235 D245 D255 D325 D335 D345 D355'.split()
virtual=['V'+str(k) for k in [0,10,20,30,35,40,45,50,60,70,80,90,100]]
def gather(names,key):
 def read(v):
    x=raw(v,key)
    assert len(x),v+key
    return x.assign(methodID=v,id=np.arange(len(x)))
 return pd.concat([read(v) for v in names],ignore_index=True)
def add(x):
 x=x.copy()
 for k in 'q v h angle dist bt roll arc eligible weight rescue internal before total ev liftGrade liftTransfer energy field outcome tr catch'.split():
    if k not in x:x[k]=np.nan
 x['min3']=x[['t','s','z']].min(axis=1,skipna=False)
 x['binD']=np.floor(x.d*10).clip(upper=9)
 x['binQ']=np.floor(x.q*20).clip(upper=19)
 x['fair']=x.hitContact.eq(1)&x.foul.eq(0)
 x['settled']=x.fair&x.outcome.notna()
 x['hit']=x.outcome.isin(['single','double','triple','homer'])
 x['tb']=x.outcome.map(dict(single=1,double=2,triple=3,homer=4)).fillna(0)
 x['strong']=x.fair&x.q.ge(.7)
 x['weak']=x.v.lt(90);x['hard']=x.v.ge(120);x['bar']=x.v.ge(150)
 x['outfield']=x.field.isin(['C','L','R'])
 for k in ['single','double','triple','homer']:x[k]=x.outcome.eq(k)
 for k in ['liner','fly','grounder']:x[k]=x.tr.eq(k)
 x['hardGround']=x.grounder&x.hard
 x['lowFly']=x.fly&x.angle.lt(35)
 x['highFly']=x.fly&x.angle.ge(35)
 x['flyOut']=x.fly&x.outfield&x.outcome.eq('out')
 x['eligible']=x.eligible.eq(1);x['arc']=x.arc.eq(1);x['used']=x.arc&x.fair
 for k in 'v angle dist h bt liner grounder fly lowFly highFly hardGround weak hard bar flyOut'.split():
    x[k]=x[k].astype(float).where(x.fair)
 return x
def agg(x,by='methodID'):
 f=x.groupby(by.split(),observed=True,sort=False,dropna=False)
 y=f[['sw','hitContact','foul','fair','settled','hit','tb','single','double','triple','homer','strong','eligible','arc','used']].sum()
 y['n']=f.size();y['nQ']=f.q.count();y['nv']=f.v.count();y['maxQ']=f.q.max()
 y['unresolved']=y.fair-y.settled
 for col in 'hitContact fair strong hit tb double triple homer single'.split():
    y[col+'Sw']=y[col]/y.sw
 for col in 'hit tb double triple homer'.split():y[col+'Fair']=y[col]/y.fair
 y['newFair']=y.used/y.fair;y['newGate']=y.arc/y.eligible;y['oldGate']=1-y.newGate
 cols='t s z d init internal before total q energy liftGrade liftTransfer weight ev v angle h dist bt grounder liner fly hardGround lowFly highFly flyOut weak hard bar rescue relief'.split()
 return y.join(f[[k for k in cols if k in x]].mean()).reset_index()
def verify():
 a=raw('A','paths')
 tests=[]
 for v,u in [('A','stock'),('A','B'),('E','E0'),('E','E1')]:
    x=raw(v,'paths');y=raw(u,'paths')
    cols=y.columns.drop('d') if u in ['E0','E1'] else y.columns
    assert len(x)==len(y)==1152
    diff=x[cols].compare(y[cols]);assert diff.empty,diff
    tests.append(dict(a=v,b=u,n=len(x),columns=len(cols),mismatch=len(diff)))
 save('identity',pd.DataFrame(tests))
 x=add(gather(paths,'paths'))
 for v,b in x.groupby('methodID'):
    cols='M P seed side i ms applied t s z d distance'.split()
    if v in ('med','max','mean'):cols.remove('d')
    assert a[cols].compare(b.reset_index()[cols]).empty
 # P8 is an analytic split at the score/physics boundary, downstream uses the E replay.
 p8=x[x.methodID=='E'].copy();p8['methodID']='P8'
 for k in ['q','init','internal','before','total']:
    p8[k]=a[k].to_numpy()
 p8['strong']=p8.fair&p8.q.ge(.7)
 save('paths',agg(pd.concat([x,p8])))
 save('paths-by-type',agg(x,'methodID M P'))
 y=add(gather(pilot,'pilot'))
 y['loss']=y.energy.lt(y.q);y['goodLoss']=y.loss&y.min3.ge(.95)
 save('pilot',agg(y).merge(y.groupby('methodID')[['loss','goodLoss']].sum(),on='methodID'))
 save('pilot-depth',agg(y,'methodID binD'))
 save('control',agg(add(gather(['A','E'],'control')),'methodID method'))
 x=add(gather(virtual,'virtual'))
 save('virtual',agg(x));save('virtual-type',agg(x,'methodID M P'))
 save('virtual-q',agg(x,'methodID binQ'))
 jumps=[];details=[]
 for u,v in zip(virtual,virtual[1:]):
    b=x[x.methodID==v].set_index('id');a=x[x.methodID==u].set_index('id')
    assert a[['t','s','z','applied','distance']].compare(b[['t','s','z','applied','distance']]).empty
    ii=a.eligible&b.eligible
    j=a.arc.ne(b.arc)&ii
    delta=(a.v-b.v).abs()
    jumps.append(dict(start=u,end=v,both=ii.sum(),changed=j.sum(),bothFair=(j&a.fair&b.fair).sum(),dv=delta[j].mean(),maxV=delta[j].max(),maxAngle=(a.angle-b.angle).abs()[j].max(),maxDist=(a.dist-b.dist).abs()[j].max()))
    for i in a[j].index:
      for t in [a,b]:details.append(dict(pair=u+'-'+v,id=i,**t.loc[i,'methodID M P i side seed t s z d q weight fairRoll arc v angle dist outcome label'.split()].to_dict()))
 save('jumps',pd.DataFrame(jumps));save('switches',pd.DataFrame(details))
def singles():
 for k in (['check'] if 'only' in sys.argv else ['hold','sweep','matrix','fresh','check']):
    if not (src/('E-'+k+'-0.jsonl')).exists():continue
    x=add(gather(vs,k))
    assert x.groupby('methodID').size().nunique()==1
    print(k,len(x),x.fair.sum()-x.settled.sum(),flush=True)
    if k in ['hold','fresh']:
      save(k,agg(x,'methodID M P'));save(k+'-side',agg(x,'methodID M P side'))
      save(k+'-perfect',agg(x[x.min3>=.95],'methodID M P'))
      ci(x,k)
    elif k=='sweep':
      save('timing',agg(x[x.step.notna()],'methodID step M P'))
      save('pace',agg(x[x.pace==1],'methodID speed M P'))
      save('curves',agg(x[x.pace==2],'methodID kind curve side'))
    elif k=='matrix':
      save(k,agg(x,'methodID M P'));save('power',agg(x,'methodID P'));save('meet',agg(x,'methodID M'))
    else:
      save('check',agg(x,'methodID group'));save('course',agg(x,'methodID group i'))
      save('lineup',agg(x,'methodID group i M P side'))
      save('fixed-type',agg(x[x.group.eq('fixed')],'methodID M P'))
      y=x[x.group.eq('fixed')]
      a=y[y.methodID.eq('A')]
      for v,b in y.groupby('methodID'):
        cols='M P seed side i ms applied t s z d distance'.split()
        assert a[cols].reset_index(drop=True).compare(b[cols].reset_index(drop=True)).empty
      save('depth',agg(y[y.d.notna()],'methodID binD'))
      save('gate-q',agg(y[y.q.notna()],'methodID binQ'))
      save('gate-dq',agg(y[y.q.notna()],'methodID binD binQ'))
      for title,j in [('fixed',y),('realistic',x[x.group.isin(['15','30','45','wrong'])])]:
        field(j,title);regions(j,title);ui(j,title)
      save('bands',pd.concat([agg(y[y.min3>=t],'methodID binD').assign(threshold=t) for t in [.95,.90,.80]]))
      ci(y,'check')
def regions(y,name):
 x=y[y.d.notna()].copy()
 u=x.along;l=x.lo;h=x.hi
 x['part']=np.select([u<l-.1,u<l,u>h+.1,u>h,(u-l).le(.05)|(h-u).le(.05)],['root','inner','tip','outer','edge'],'core')
 save(name+'-part',agg(x,'methodID part'))
 save(name+'-region',agg(x,'methodID region'))
 sub={'natural':x.rescue.eq(0),'shallow':x.distance.ge(x.natural*.9),'rescue':x.rescue.gt(0),'forced':x.i.abs().gt(10000)&x.rescue.gt(0),'edge':x.extend.gt(0),'graze':x.rescue.ge(.8)&(x.s.lt(.8)|x.extend.gt(.5)|x.z.lt(.5)),'excellent':x.min3.ge(.95)&x.d.between(.35,.45),'thin':x.d.lt(.35)}
 save(name+'-graze',pd.concat([agg(x[mask]).assign(subset=k) for k,mask in sub.items()]))
def ui(y,name):
 z=y[y.methodID.eq('A')].copy()
 w=y[y.methodID.eq('D1')].set_index('id')
 z['gain']=z.id.map(w.q)-z.q
 z['severe']=z.gain.ge(.05);z['low']=z.q.lt(.5);z['out']=z.outcome.eq('out')
 z['fast']=z.v.ge(140)
 save(name+'-ui',pd.concat([agg(z[z.min3.ge(t)]).assign(threshold=t,**{k:[z.loc[z.min3.ge(t),k].sum()] for k in ['low','weak','out','severe','fast']},gain=z.loc[z.min3.ge(t),'gain'].mean()) for t in [.9,.95,1]]))
 save(name+'-score',z[z.min3.ge(.9)]['M P i side seed pos applied err label t s z d internal before total q gain v angle dist outcome'.split()])
def field(y,name):
 x=y[y.fair&y.liner.eq(1)&y.outfield].copy()
 x['front']=x.beyond.lt(0);x['square']=x.across.le(x.radius)
 x['late']=x.slack.lt(0);x['possible']=x.bestSlack.ge(0);x['skip']=x.ratio.gt(1)
 x['heightWindow']=x.bt-x.window
 cols='travel window heightWindow slack bestSlack front square late possible skip ratio across beyond catch'.split()
 for key in ['methodID','methodID square front','methodID M P']:
    g=x.groupby(key.split())
    t=agg(x,key).merge(g[[c for c in cols if c not in key.split()]].mean().reset_index(),on=key.split())
    save(name+'-field'+key[8:].replace(' ','-'),t.merge(g.slack.count().rename('measured').reset_index(),on=key.split()))
def ci(x,name):
 z=[]
 for (m,p),j in x.groupby(['M','P']):
    f=j.groupby(['methodID','seed'])[['hit','tb','double','homer','sw']].sum()
    a=f.loc['A'].to_numpy();n=len(a)
    rng=np.random.default_rng(1140);block=15 if name=='hold' else 1
    h=(rng.integers(n,size=(1500,int(np.ceil(n/block)),1))+np.arange(block))%n
    # For contiguous Stage 4B seeds, preserve their generation order.
    seq=j.seed.unique()
    h=h.reshape(1500,-1)[:,:n]
    weights=np.array([np.bincount(b,minlength=n) for b in h])
    def rates(v):
      b=weights@f.loc[v].loc[seq].to_numpy()
      return b[:,:4]/np.maximum(1,b[:,4,None])
    baseline=rates('A')
    for v in vs[1:]:
      for col,r in zip(['hit','tb','double','homer'],(rates(v)-baseline).T):
        z.append(dict(M=m,P=p,methodID=v,metric=col,seeds=n,lo=np.quantile(r,.025),hi=np.quantile(r,.975)))
 save(name+'-ci',pd.DataFrame(z))
if __name__=='__main__':
 if 'paths' in sys.argv:verify()
 if 'singles' in sys.argv:singles()
