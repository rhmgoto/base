from statsdir import *
terms=['exact','prior','fresh','new','hold']
s=view('league');main=s[s.job.isin(terms)&s.variant.isin(['BASE','live'])]
rows=[]
for v,g in main.groupby('variant'):
 for n in (4,5):
  u=g[g.job.isin(terms[:n])]
  if len(u)!=n:continue
  r=u.sum(numeric_only=True)
  rows.append(dict(variant=v,series=n,games=r.games,ab=r.ab,h=r.h,bat=r.h/r.ab,slg=(r.h+r.double+2*r.triple+3*r.hr)/r.ab,doubles=r.double,triples=r.triple,hr=r.hr,runs=r.runs/n,ofH=r.ofH,ofl=r.ofl,ofRate=r.ofH/r.ofl,lineH=r.lineH,line=r.line,lineRate=r.lineH/r.line,low=r.low,lowN=r.lowN,rate=r.low/r.lowN,active=r.nActive,contact=r.nGrade,nPairs=r.paired,dq=(u.paired*u.deltaQ).sum()/r.paired if r.paired else np.nan,activeH=r.activeH,activeHR=r.activeHR,activeAB=r.activeAB))
print(save('totals',rows).round(5).to_string(index=False))
z=[]
for table,by in [('levels',['level']),('splits',['group','key'])]:
 a=view(table)
 for k,g in a[a.job.isin(terms)&a.variant.isin(['BASE','live'])].groupby(['variant']+by):
  u=g.sum(numeric_only=True)
  if not u.ab:continue
  tb=u.tb if table=='splits' else (u.h+u.double+2*u.triple+3*u.hr)
  z.append(dict(variant=k[0],group=k[1] if table=='splits' else 'level',key=k[-1],games=len(g)*320,ab=u.ab,h=u.h,bat=u.h/u.ab,slg=tb/u.ab,hr=u.hr,hrRate=u.hr/u.ab))
save('pooled',z)
z=[]
for job in terms+['sea','dirt']:
 for v in ['BASE','live']:
  if not files(job,v):continue
  a=pd.DataFrame(p for g in records(job,v) for p in g['lines'] if p.get('tr')=='liner' and p.get('role') in ['L','C','R'] and not p.get('foul') and p.get('d') is not None)
  for (label,role),t in a.groupby(['label','role']):
   z.append(dict(job=job,variant=v,label=label,role=role,n=len(t),h=t.hit.sum(),v=t.v.mean(),q=t.q.mean(),active=t.get('active',pd.Series(dtype=float)).sum()))
save('liners',z)
