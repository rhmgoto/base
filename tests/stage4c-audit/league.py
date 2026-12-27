from tables import *
sys.path.insert(0,"tests/stage4")
from metrics import match
def records(g,v,job,team):
 stats=match(g)
 players=[p for row in g.players for p in row]
 bat=pd.DataFrame(p['bat'] for p in players).sum(numeric_only=True)
 field=pd.DataFrame(p['field'] for p in players)
 b=pd.DataFrame(r for row in g.lines for r in row)
 a=b[b.d.notna()&~b.foul]
 w=a.role.isin(['L','R','C']);u=a.role.isin(['P','SS','2B','3B','1B','CA'])
 take=a.caught.eq(True);liner=a[w&a.tr.eq('liner')]
 s=pd.DataFrame(g.scores.to_list())
 diff=(s.home-s.away).abs()
 def reversal(game):
    last=game.scores['away']-game.scores['home']
    return any((p['away']-p['home'])*last<0 for p in game.sequence)
 assert all(sum(p['bat']['hits'] for p in pp)==sum(p['pitch']['hitsAllowed'] for p in pp if p['pitch']) for pp in g.players)
 return dict(methodID=v,team=team,job=job,**stats,median=s.sum(axis=1).median(),hrGame=bat.homeRuns/len(g),pitchesGame=len(b)/len(g),close=diff.eq(1).mean(),large=diff.ge(5).mean(),
  reversal=sum(reversal(r) for _,r in g.iterrows())/len(g),hbp=bat.hbp/bat.plateAppearances,dp=bat.groundedIntoDoublePlays,sf=bat.sacrificeFlies,so=bat.strikeouts,walks=bat.walks,
  error=field.errors.sum(),jumps=field.jumps.sum(),dives=field.dives.sum(),launch=a.angle.mean(),distance=a.dist.mean(),popup=a.angle.ge(50).mean(),nFlight=a.v.count(),nQ=b.scoreQ.count(),
  d=b.d.mean(),preQ=b.scoreQ.mean(),eligible=b.eligible.sum(),arc=b.arc.sum(),newGate=b.arc.sum()/b.eligible.sum(),newFair=a.arc.sum()/len(a),weight=b.weight.mean(),strongFair=a.scoreQ.ge(.7).mean(),
  ofLiner=len(liner),ofRate=liner.outcome.isin(['single','double','triple','homer']).mean(),ofCatch=(w&take).sum(),ifCatch=(u&take).sum(),infieldHit=(u&a.outcome.eq('single')).sum(),
  observed=a.role.count(),complete=len(g),failed=0,ledgerMismatch=0,denMiss=b.swing.sum())
def totals(g):
 out=[]
 for r in g.itertuples():
    p=[p['bat'] for p in r.players]
    out.append([sum(z[k] for z in p) for k in ['hits','totalBases','homeRuns','atBats']]+[sum(r.scores.values()),1])
 assert g.seed.nunique()*2==len(g)
 return np.array(out).reshape((-1,2,6)).sum(axis=1)
def league(preview=False):
 summary=[];scores=[];conf=[];depth=[];level=[]
 for job,names in [('games',vs),('clubs',vs),('freshcpu',['A','C','D1','E']),('small','P1 P2 P3 P4 P5 P6 P10 physical med mean max C75'.split())]:
    for v in names:
      if preview and not (src/(v+'-'+job+'-0.jsonl')).exists():continue
      g=raw(v,job)
      assert len(g)==dict(games=320,clubs=120,freshcpu=320,small=40)[job],(job,v,len(g))
      for row in g.lines:
        for record in row:
          if isinstance(record.get('swing'),str):record['swingMode']=record['swing'];record['swing']=True
      if job=='clubs':
        for i,title in enumerate(['standard','meet','power','stars','ace','low']):
          summary.append(records(g.iloc[i*20:i*20+20],v,job,title))
        continue
      summary.append(records(g,v,job,'main'))
      if job=='games':
        summary.append(records(g.iloc[:40],v,'small','main'))
        for lv,t in g.groupby('level'):level.append(records(t,v,job,lv))
        b=pd.DataFrame(r for row in g.lines for r in row)
        for k,t in b[b.d.notna()].groupby(np.floor(b.d*10).clip(upper=9)):
          a=t[~t.foul]
          depth.append(dict(methodID=v,binD=k,n=len(t),fair=len(a),meanD=t.d.mean(),q=t.scoreQ.mean(),v=a.v.mean(),hr=a.outcome.eq('homer').sum(),newFair=a.arc.sum()/len(a) if len(a) else np.nan,weight=t.weight.mean()))
      if job=='small':continue
      for runs,t in pd.DataFrame(g.scores.tolist()).sum(axis=1).value_counts().items():scores.append(dict(methodID=v,job=job,runs=runs,n=t))
      x=totals(g)
      def calc(x):
        a,b,c,d,r,n=(weights@x).T
        return np.array([a/d,b/d,c/n,r/n])
      if v=='A':
        weights=np.random.default_rng(4001).multinomial(len(x),np.full(len(x),1/len(x)),4000)
        base=calc(x);seeds=g.seed
      else:
        assert seeds.equals(g.seed)
        for metric,values in zip(['bat','slg','hrGame','runs'],calc(x)-base):
          conf.append(dict(job=job,methodID=v,metric=metric,clusters=len(x),lo=np.quantile(values,.025),hi=np.quantile(values,.975)))
 for name,data in [('league',summary),('scores',scores),('league-ci',conf),('league-depth',depth),('league-level',level)]:
    if data:save(name,pd.DataFrame(data))
if __name__=='__main__':league('preview' in sys.argv)
