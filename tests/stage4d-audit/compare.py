from data import *
def compare():
 stats=[];windows=[];samples=[]
 groups={'main':['i e','M P','side','i','aim i'],'speed':['pair','mph pair'],'error':['aim sigma','M P i aim sigma','M P aim sigma','sigma','i aim sigma'],'human':['model','model read','M P model','model aim'],'extra':['model']}
 for job,keys in groups.items():
  frames=[];a=None
  for v in variants(job):
   x=prep(job,v)
   if job=='error' and len(x)!=12240:continue
   if a is None:a=x
   else:stats.extend(ci(a,x,job))
   if job=='human':x['read']=np.where(x.model=='E','none',np.where(x.i==x.assumed,'yes','no'))
   if job=='speed':
    for pair,y in x.groupby('pair'):
     r=y.sort_values('contact',ascending=False).iloc[0].to_dict()
     samples.append(r)
   frames.append(x)
  if not frames:continue
  group=pd.concat(frames,ignore_index=True)
  save(job+'-all',agg(group))
  for key in keys:save(job+'-'+key.replace(' ','-'),agg(group,'variant '+key))
  if job=='main':
   edge=group[(group.e.abs().isin([20,25,30]))&((group.e*group.i>=0))].copy()
   save('boundary',agg(edge,'variant i'))
   save('core',agg(edge[edge.s>=.9],'variant i e'))
   save('zone',agg(edge[(edge.i.abs().isin([75,90,9975]))],'variant e'))
   save('main-skills',agg(group,'variant M P i aim'))
   save('matched',agg(group[(group.i.abs().isin([75,90,9975]))&(group.e.abs().isin([25,30]))&(group.i*group.e>0)]))
   save('contacts',agg(group[group.i.abs().le(9975)],'variant side M P'))
  if job=='error':
   u=group[group.sigma==0].copy()
   u['lane']=np.sign(u.i)
   save('nine',agg(u[u.i.abs().isin([0,75,90,9975])],'variant lane aim'))
   save('skills',agg(u[u.i.abs()<=9975],'variant M P aim'))
 save('paired',stats)
 y=pd.DataFrame(samples)
 y['timingPull']=(y.err/260).clip(-1,1)
 y['ideal']=y.pred-157.5
 save('events',y.reindex(columns='variant pair i speed release eta forecast plan swung at cross pred ideal e err atHit progress timingPull t x y'.split()))
def flight():
 a=prep('scatter','R0');frames=[];cirows=[]
 for v in variants('scatter'):
  b=prep('scatter',v);same(a,b)
  cirows.extend(ci(a,b,'scatter'))
  b['delta']=(b.dir-a.dir).abs()
  b['moved']=b.delta>1e-7
  b['start']=b.profile.apply(lambda v:math.degrees(math.atan2(v[0],-v[1])))*np.where(b.side=='R',1,-1)
  b['shift']=(b.start-a.profile.apply(lambda v:math.degrees(math.atan2(v[0],-v[1])))*np.where(b.side=='R',1,-1)).abs()
  b['open']=b.openGrassDrift.abs()>0
  b['spread']=b.grounderSpread>0
  frames.append(b)
 t=pd.concat(frames,ignore_index=True)
 save('effects',agg(t).merge(t.groupby('variant').agg(change=('delta','mean'),maximum=('delta','max'),initial=('shift','mean'),initialMax=('shift','max'),moved=('moved','mean'),openRate=('open','mean'),spread=('spread','mean')).reset_index(),on='variant'))
 save('scatter',spread(t));save('scatter-side',agg(t,'variant side e'));save('paired-direction',cirows)
 for job in ['detail','flight']:save(job,spread(prep(job,'A')))
 # physical target sectors from the origin. Freeze time by R0 selection on separate draws.
 train=prep('repeat','A')
 gaps=[]
 for goal in [-49,-38,-21,0,21,38,49]:
  choose=train.assign(win=(train.degree-goal).abs()<=5).groupby('e').win.mean().idxmax()
  for v,x in t[t.e==choose].groupby('variant'):
   g=x[(x.degree-goal).abs()<=5]
   point=lambda k:np.array([p for p in g[k] if isinstance(p,list)] or [[np.nan,np.nan]]).mean(axis=0)
   m=lambda k:g[k].mode().iloc[0] if len(g) and g[k].count() else None
   r=dict(variant=v,goal=goal,e=choose,n=len(x),within=len(g),rate=len(g)/len(x),hit=g.H.sum()/len(x),h=g.H.mean(),xb=(g.tb>1).mean(),near=m('nearest'),role=m('role'),slack=g.slack.mean(),nCatch=g['catch'].count())
   for key in ['pass','land','catch','field']:r[key+'X'],r[key+'Y']=point(key)
   gaps.append(r)
 save('gaps',gaps)
if __name__=='__main__':
 if 'flight' in sys.argv:flight()
 else:compare()
