from data import *
sys.path.insert(0,'tests/stage4')
from metrics import match
def season(g):
 r=match(g)
 x=pd.DataFrame(y for line in g.lines for y in line)
 players=pd.DataFrame(p['bat'] for row in g.players for p in row)
 f=x[x.d.notna()&~x.foul].copy()
 f['deg']=np.degrees(np.arctan2(f.dx,-f.dy))*np.where(f.side=='R',1,-1)
 f['ui']=np.where(f.deg.abs()<=np.degrees(np.arctan(.22)),0,np.sign(f.deg))
 outfield=f[(f.tr=='liner')&f.role.isin(['L','C','R'])]
 c=x[x.display.notna()]
 s=pd.DataFrame(g.scores.tolist());gap=(s.away-s.home).abs()
 comeback=sum(any((u['away']-u['home'])*(y['away']-y['home'])<0 for u in z) for z,y in zip(g.sequence,g.scores))
 r.update(hbp=players.hbp.sum()/r['pa'],gdp=players.groundedIntoDoublePlays.sum(),angle=f.angle.mean(),t=c.t.mean(),s=c.s.mean(),d=c.d.mean(),z=c.z.mean(),arc=f.arc.mean(),plus=c.plus.mean(),boost=(c.plus>0).mean(),pull=(f.ui==-1).mean(),middle=(f.ui==0).mean(),push=(f.ui==1).mean(),ofl=len(outfield),ofRate=outfield.hit.mean(),one=(gap==1).mean(),big=(gap>=5).mean(),comeback=comeback/len(g),hrGame=r['hr']/len(g),stuck=0,nGrade=len(c),low=((c.display=='PERFECT!')&(c.q<.45)).sum(),late=((c.display=='PERFECT!')&(c.err.abs()>=50)).sum(),noQ=((c.display=='PERFECT!')&c.q.isna()).sum(),nQ=x.q.count(),foulSw=x.foul.sum()/x.swing.sum(),hardSw=(f.q>=.7).sum()/x.swing.sum())
 for k in ['PERFECT!','GREAT!','GOOD','FAIR','MISS']:r[k.strip('!')]=(c.display==k).mean()
 r["whiff"]=r.pop("miss")
 r["fairBalls"]=r.pop("fair")
 r["velocity"]=r.pop("v")
 return r
def bootstrap(g):
 a=pd.DataFrame([pd.DataFrame([p['bat'] for p in row]).sum(numeric_only=True) for row in g.players])
 a['runs']=pd.DataFrame(g.scores.tolist()).sum(axis=1)
 w=np.random.default_rng(409632).multinomial(160,np.ones(160)/160,size=4000)
 sums=lambda k:w@a[k].to_numpy().reshape(160,2).sum(axis=1)
 return dict(bat=sums('hits')/sums('atBats'),slg=sums('totalBases')/sums('atBats'),hrGame=sums('homeRuns')/320,runs=sums('runs')/320)
def run():
 res=[];interval=[];dist=[];clubs=[];check=[];levels=[]
 for job,n in [('exact',320),('prior',320),('verifyFresh',320),('games',320),('fresh',320),('small',20),('roster',120)]:
  for v in variants(job):
   g=pd.DataFrame(rows('aligned' if job=='games' and v=='A' and len(variants('aligned')) and len(list(raw.glob('aligned-A-*.jsonl')))==4 else job,v)).sort_values('i').reset_index(drop=True)
   if len(g)<n:continue
   assert list(g.i)==list(range(320,640) if job=='prior' else range(n))
   if job=='exact' and v=='A':
    ref=pd.read_csv('docs/stage4c/games-verified.csv')
    for k in ['seed','i','ticks','draws','checksum']:assert list(g[k])==list(ref[k]),k
    save('identity',g[['i','seed','ticks','draws','checksum']])
   if job=='roster':
    for j,t in g.groupby(g.i//20):
     clubs.append(dict(v=v,team=j,**season(t)))
    continue
   res.append(dict(job=job,v=v,**season(g)))
   if job=='small':continue
   if job=='games':
    for j,t in g.groupby('level'):levels.append(dict(v=v,level=j,**season(t)))
   counts=pd.DataFrame(g.scores.tolist()).sum(axis=1).value_counts()
   for score,count in counts.items():dist.append(dict(job=job,v=v,runs=score,n=count))
   est=bootstrap(g)
   if v=='A':base=est
   else:
    for k,y in est.items():
     lo,hi=np.quantile(y-base[k],[.025,.975])
     interval.append(dict(job=job,v=v,k=k,lo=lo,hi=hi))
 r=save('league',res)
 print(r[r.job!='small'][['job','v','bat','slg','hr','runs','PERFECT','ofRate','arc']].round(4).to_string(index=False))
 for name,x in [('intervals',interval),('scores',dist),('clubs',clubs),('levels',levels)]:
  if x:save(name,x)
if __name__=='__main__':run()
