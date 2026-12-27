from measure import *
# Secondary checks on independent seeds and the actual integer feedback shown to the player.
for name,a in [('sweep',data('ability')),('repeat',data('verify'))]:
    x=a[a.contact==1].copy()
    x.total=np.floor(100*x.total+.5)/100
    x=prep(x)
    table('rounded-'+name,x,'band')
    save('flags-'+name,pd.DataFrame([dict(case=k,n=b.sum(),events=(b&e).sum(),rate=div((b&e).sum(),b.sum())) for k,b,e in [('weak90',x.fair&(x.total>=.9),x.v<90),('foul80',x.total>=.8,x.foul==1),('liner30',x.fair&(x.total<=.3),(x.v>=140)&(x.tr=='liner'))]]))
x=data('runner')
save('run-results',x[x.ab].groupby(['run','tr','outcome']).size().rename('n').reset_index())
r=[]
for method in ['base','liftOnly','d0']:
    a=prep(read('virtual-0-'+method))
    if method=='base':base=a
    for k in ['seed','contact','miss','reach','sample','d','s','z','region','err']:
        pd.testing.assert_series_equal(a[k],base[k],check_exact=True)
    r.append(dict(method=method,**agg(a)))
save('lift',pd.DataFrame(r))
# Direction and time by lane. A stable high grade is more informative than an isolated maximum.
v=data('dir')
v['bin']=(v.err/10).round()*10
table('direction-sweep',v[v['bin'].notna()],'i bin')
for origin in ['course','edge']:
    v=data(origin)
    a=v[v.hold.isna()].copy()
    keys=['M','P','i']
    peak=a[a.fair & a.q.notna()].sort_values('q',ascending=False).drop_duplicates(keys)[keys+['pos','delay','err','q','seed']]
    save(origin+'-peak',by(a,keys).merge(peak.rename(columns={'q':'peakFair','err':'peakError'}),on=keys,how='left'))
    # Long form of the eight requested comparisons with verified boundary for the outer six rows.
    z=a[a.pos=='initial']
    if origin=='course':s=z[z.i.isin([0,1,3,15])]
    else:s=pd.concat([s,z[z.i.isin([6,18,8,20,10,22])]])
table('matrix',s,'M P i')

