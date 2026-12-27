from measure import *
r=data('target')
assert len(r)==5760
r['intended']=((r.i==6)&(r.err>20)&(r.angle>10)) | ((r.i==18)&(r.err< -20)&(r.angle< -10))
table("target",r,'i pos intended')
table("target-all",r,'i pos')
table('power',data('power'),'P')
v=data('verify')
assert len(v)==9840
table('validation',v,'origin M P i')
table('validation-all',v,'origin i')
table('validation-grade',v,'band')
save('timing',pd.DataFrame([{'ms':e,**{f't{w}':1/(1+(max(0,abs(e)-w)/52)**2) for w in [12,30,45,60,80]}} for e in range(-150,151,5)]))
# Align conditions when evaluating the real effect of power and guard against hidden reach changes.
a=data('ability')
assert a.groupby(['M','side','i','delay']).contact.nunique().max()==1
table('flight-type',a[(a.M==5)&a.P.isin([3,5,7,10])&a.fair],'P tr')
table('display-all',a[a.contact==1],'band')
save('display-flags',pd.DataFrame([dict(case=k,n=b.sum(),events=(b&e).sum(),rate=div((b&e).sum(),b.sum())) for k,b,e in [('weak90',a.fair&(a.total>=.9),a.v<90),('foul80',a.total>=.8,a.foul==1),('liner30',a.fair&(a.total<=.3),(a.v>=140)&(a.tr=='liner'))]]))

