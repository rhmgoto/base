from data import *
def run():
 # Rank changes and projection checks, including perfect contact without a final Q.
 data=[];sync=[];quality=[]
 for job in ['main','human','speed','extra','error','outside']:
  for v in variants(job):
   a=prep(job,v)
   g=a[a.contact==1].copy()
   g['bucket']=g.model if job in ['human','extra'] else g.pair if job=='speed' else g.sigma if job=='error' else g.i
   x=g.groupby(['bucket','rank']).size().unstack(fill_value=0)
   x['samples']=x.sum(axis=1)
   x['missingQ']=g.q.isna().groupby(g.bucket).sum()
   x['onlyCourse']=g.cover.groupby(g.bucket).sum()
   x['lowQ']=g.conflict.groupby(g.bucket).sum()
   x['abs50']=g.late.groupby(g.bucket).sum()
   x['job']=job;x['variant']=v
   data.append(x.reset_index())
   y=g[g.err.notna()]
   test=((y.swung+157.5-y.pred)-y.err).abs()
   assert test.max()<.00051
   sync.append(dict(job=job,v=v,contacts=len(g),tested=len(y),maxErrorMs=test.max(),observed=g['at'].count(),absTimingDelta=(g.err-g.e).abs().max()))
   if job=='main':
    s=g[(g.s>=.9)&g['rank'].isin(['PERFECT!','GREAT!'])&(g.e.abs().isin([20,25,30]))&(g.i.abs().isin([75,90,9975]))&(g.e*g.i>0)]
    quality.append(agg(s,'variant i e'))
 save('execution',pd.concat(data,ignore_index=True))
 save('clock',sync)
 save('quality',pd.concat(quality,ignore_index=True))
if __name__=='__main__':run()
