from statsdir import *
from extract import verify,maps,matrix
goals={-65:-49,-50:-38,-25:-21,0:0,25:21,50:38,65:49}
for job,key in [('lanes','side method e'),('flag','caseId e'),('mirror','side e'),('velocity','kind speed e')]:
 a=many(job,['R0','live'])
 verify(job,a[a.variant=='R0'],a[a.variant=='live'])
 save(job,agg(a,'variant '+key),post)
 if job=='lanes':
  d=[]
  for (v,m,e),z in a.groupby(['variant','method','e']):
   target=goals[e]
   inbound=(z.infieldDeg-target).abs().le(5)&z.fair.eq(1)&z.tr.eq('grounder')
   out=(z.outfieldDeg-target).abs().le(5)&z.fair.eq(1)&z.tr.isin(['liner','fly'])
   d.append(dict(variant=v,method=m,e=e,target=target,sw=z.sw.sum(),angle=(z.theta-target).abs().le(5).sum(),ground=inbound.sum(),groundHit=(inbound&z.hit).sum(),OF=out.sum(),OFhit=(out&z.hit).sum()))
  save('crossings',d,post)
  y=a[(a.method=='strong')&a.e.isin([-50,-25,0,25,50])]
  for side,t in y.groupby('side'):
   matrix(t,'e')
   save('matrix'+side,maps['matrix'].pop(),post)
 if job=='mirror':
  save('mirrorSkill',agg(a,'variant M P'),post)
  save('mirrorCourse',agg(a,'variant i e'),post)
 if job=='flag':save('flagType',agg(a,'variant caseId tr'),post)
assert not pd.concat(maps['invariants']).loc[:,'speed':'lift'].sum().any()
save('extraInvariants',pd.concat(maps['invariants']),post)
# Stages are measured at the hook sites. Missing fields are left empty.
a=many('pitch',['R0','live'])
for k in ['scale','afterCourse','afterNoise','turn']:
 a[k+'Norm']=a[k]*a.sideSign if k!='scale' else a[k]
a['noise']=a.afterNoiseNorm-a.afterCourseNorm
a['spinTurn']=a.turnNorm
a['changeFromInitial']=a.builtDeg-a.profileDeg
a['beforeBuild']=a.beforeDeg-a.profileDeg
a['randomAbs']=(a.profileDeg-a.base).abs()
a['fieldDeg']=[vec(p,o) for p,o in zip(a.field,a.origin)]
cols='plan swung err base afterCourseNorm afterNoiseNorm scale noise spinTurn profileDeg preDeg beforeDeg builtDeg initialDeg theta screen targetDeg lastPointDeg fieldDeg catchDeg changeFromInitial beforeBuild randomAbs'.split()
save('angles',a[a.fair==1].groupby(['variant','e'])[cols].mean().reset_index(),post)
save('stages',a.groupby(['variant','tr','foul'],dropna=False).head(6)[['variant','seed','e','side','tr','foul',*cols,'field','target','catch','wallPoint','role','result']],post)
save('dispersion',a[(a.fair==1)&a.e.isin([-30,0,30])].groupby(['variant','e']).agg(sd=('profileDeg','std'),absolute=('randomAbs','mean'),n=('theta','count')).reset_index(),post)
# Pitch type multipliers, time, hand and contact are taken from the live samples.
for v in ['R0','live']:
 x=read('fine',v).sort_values(['seed','e'])
 x['step']=x.groupby('seed').theta.diff()
 save('switches-'+v,x[x.step.abs()>8]['seed e err tr label theta step angle q s'.split()],post)

