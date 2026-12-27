from statsdir import *
here=Path(__file__).parent
old=here.parent/'stage4d-audit'
data={'park':json.loads(Path('docs/stage4d-audit/park.json').read_text(encoding='utf8'))}
for job in ('pitch','match'):
 data[job]={}
 for v in ['R0','live','R5','R12','R13','R14','B9']:
  if not files(job,v):continue
  points=data[job][v]=[]
  for a in records(job,v):
   theta=a.get('dir')
   if theta!=None:theta=round(theta*(1 if a['side']=='R' else -1),2)
   tr=a.get('tr');pt=a.get('catch') if tr=='grounder' or a.get('air') else a.get('target')
   x,y=map(round,pt) if pt else [None,None]
   z=a.get('result')
   points.append([a['e'],a['side'],a['i'],a['M'],a.get('region'),tr,a['contact']-a['foul'],'H' if z in ('single','double','triple','homer') else 'O' if z=='out' else '-',theta,x,y,int(bool(a.get('air') or tr=='grounder'))])
(post/'fields.js').write_text('const data='+json.dumps(data,separators=(',',':'))+';',encoding='utf8')
for d in (pre,post):
 (d/'direction.html').write_text((here/'field.html').read_text(encoding='utf8').replace('/*STYLE*/',(old/'style.css').read_text(encoding='utf8')),encoding='utf8')
