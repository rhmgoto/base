from data import *
gaps=[]
for job in ['exact','prior','fresh']:
 for v in variants(job):
  for game in rows(job,v):
   b=pd.DataFrame(p['bat'] for p in game['players']).sum(numeric_only=True)
   t=[p for p in game['lines'] if p.get('display')]
   gaps.append(dict(job=job,v=v,level=game['level'],away=game['a'],home=game['b'],hr=b.homeRuns,ab=b.atBats,h=b.hits,tb=b.totalBases,runs=sum(game['scores'].values()),boost=sum(p.get('plus',0)>0 for p in t),arc=sum(p['arc'] for p in t),contact=len(t),powerHR=sum(int(p.get('homer',0)) for p in t if p['p']>=9)))
a=pd.DataFrame(gaps)
for k in ['level','away','home']:
 r=a.groupby(['job','v',k])[['hr','ab','h','tb','runs','boost','arc','contact','powerHR']].sum().reset_index()
 save('patterns-'+k,r)
 if k=='level':print(r[(r.job=='prior')&r.v.isin(['A','E2b','E2bs_R5'])][['v','level','hr','runs','boost','arc','powerHR']].to_string(index=False))
