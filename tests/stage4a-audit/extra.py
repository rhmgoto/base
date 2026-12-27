from summarize import *
x=prepare(read('robust'))
tab('offsets',x[x.axis.isin(['x','y'])],'coef side i axis step')
b=x[x.axis.isin(['time','same'])]
tab('independent',b,'coef metric M i step')
tab('independent-side',b,'coef metric M side i step')
a=b[b.metric.eq('q')]
tab('independent-both',a,'coef i')
ci=[]
for c,y in a.groupby('coef'):
    ci.append(boot(y,'i').assign(coef=c))
save('independent-ci',pd.concat(ci))
f=prepare(read('central'))
g=f[(f[['s','t','z']]>=.95).all(axis=1)]
tab('perfect-directions',g[g.settled],'M P side band')
tab('perfect-positions',g,'M P pos')
tab('perfect-arc',g[g.settled],'M P tr')
tab('perfect-out',g[g.settled],'M P field')
tab('center-control',f[f.settled],'M P bin')
tab('center-path',f[f.settled],'M P path')
f=prepare(read('search'))
tab('segments-detail',f[f.contact.eq(1)],'i region')
f=prepare(read('test'))
y=f[f.tags.map(lambda d:'ownq' in d.get('78',[]))&f.coef.eq(78)]
tab('best-hand',y[y.settled],'i side field')
tab('best-track',y[y.settled],'i band')
tab('best-angles-def',y[y.settled],'vb la field')
tab('best-fly-gap',y[y.fly&y.settled],'i path')
tab('best-speed-time',y[y.settled],'vb tr')
tab('best-score',y[y.settled],'i outcome')
save('examples',y[(y.M==5)&(y.P==5)&(y.side=='R')&(y.i.isin([0,90,-9975,9975]))&(y.rep<10)])
f=prepare(read('speed'))
save('curve-speed',f[f.kind!='normal'].groupby(['kind','curve','speed']).travel.describe().reset_index())
totals()
x=prepare(read('tolerance'))
g=x[x.panel=='grid']
assert len(g)==35100
tab('tolerance',g,'M i pos')
tab('tolerance-time',g,'M i ms')
tab('tolerance-key',g[g.i.isin(major)],'M')
f=x[x.panel=='focus']
assert len(f)==14560
tab('focus',f,'M P')
tab('focus-course',f,'M P i')
tab('focus-hand',f,'M P i side')
ci=[]
for (m,p),a in y[y.i.isin(major)].groupby(['M','P']):
    ci.append(boot(a,'i').assign(M=m,P=p))
save('batter-ci',pd.concat(ci))
a=prepare(read('model'))
tab('model-summary',a,'level M P')
g=prepare(read('timing'))
save('time-realized',g.groupby(['i','sd']).agg(n=('seed','size'),received=('applied','count'),requested=('deltaMs','mean'),std=('deltaMs','std'),frames=('applied','nunique')).reset_index())
# Count only actual simulations, not aliases for unchanged inputs.
rows=[]
for name in sorted(set(''.join(c for c in p.stem if not c.isdigit()) for p in raw.glob('*.jsonl'))-{'probe','games','example'}):
    a=prepare(read(name))
    row={k:int(a[k].sum()) for k in counts}
    row.update(name=name,nq=int(a.q.notna().sum()),other=int((~a.sw.eq(1)).sum()))
    rows.append(row)
print(save('account',pd.DataFrame(rows)).sum(numeric_only=True)[['pitch','sw','hbp','unresolved','other']])
