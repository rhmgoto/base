from data import *
p=Path(__file__).parent
def encode(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'),allow_nan=False)
def page(name,values):
 markup=(p/(name+'.html')).read_text(encoding='utf8').replace('/*STYLE*/',(p/'style.css').read_text(encoding='utf8'))
 (out/(name+'.html')).write_text(markup.replace('/*DATA*/',encode(values)),encoding='utf8')
def direction():
 from collections import defaultdict
 db=defaultdict(list)
 for job,vs in [('main',major+combo),('speed',major),('flight',['A']),('scatter',['R'+str(i) for i in range(9)])]:
  for v in vs:
   for r in rows(job,v):
    if job=='speed' and (r['kind']!=r['guess'] or r['acc'] or r['mph']!=145):continue
    if job=='scatter' and v in ['R1','R2','R3','R4']:continue
    sign=1 if r['side']=='R' else -1
    name='A' if v.startswith('R') else v.split('_')[0]
    rate={'R5':75,'R6':50,'R7':25,'R8':0}.get(v.split('_')[-1],100)
    pitch=r['kind']+str(r['speed'])+('弯'+str(r['curve']) if r.get('curve') else '')
    key='|'.join(map(str,[job,name,rate,r['side'],str(r['M'])+'/'+str(r['P']),r['i'],pitch,r['e']]))
    if not r['sw']:continue
    status=0 if not r['contact'] else 1 if r['foul'] else {'single':3,'double':4,'triple':5,'homer':6,'out':2}.get(r.get('result'),7)
    if status==0:db[key].append([0]);continue
    shape=['grounder','liner','fly'].index(r['tr'])
    point=lambda name:[round(v) for v in r.get(name) or []]
    pre=r.get('profile') or r.get('pre')
    db[key].append([status,shape,round(r['dir'],4),r['v'],point('land'),point('catch'),point('wallPoint'),round(math.degrees(math.atan2(pre[0],-pre[1])),1) if pre else None,{'引っ張り':-1,'センター返し':0,'流し打ち':1}[r['ui']]])
 page('direction',dict(park=json.loads((out/'park.json').read_text()),db=db))
def charts():
 def data(k,cols,query=None):
  a=pd.read_csv(out/(k+'.csv'))
  if query:a=a.query(query)
  return json.loads(a[cols.split()].to_json(orient='records',double_precision=6))
 result=dict()
 result['flight']=data('flight','e N degree sd pullSw middleSw pushSw foulSw '+' '.join('bin'+str(i) for i in range(-4,5)))
 result['time']=data('timing','e t point boost q v HSw tbSw')
 result['rand']=data('effects','variant correctFair change HSw')
 result['scatter']=data('scatter','variant e correctFair sd')
 result['courses']=data('courses','i e q correctSw')
 result['edge']=data('zone','variant e plus q')
 result['alpha']=data('screen','variant q HSw hardSw','variant.str.startswith("E")')
 result['error']=data('error-sigma','variant sigma correctSw correctFair')
 result['skills']=data('error-M-P-aim-sigma','variant M P aim correctSw','sigma==15')
 result['speed']=data('speed-pair','variant pair N hard sw contact')
 result['cpu']=data('league','v bat slg runs hr PERFECT GREAT GOOD FAIR MISS ofRate','job=="games"')
 result['human']=data('human-model','variant model correctSw HSw tbSw')
 result['parcels']=[[[round(r['dir'],2),r['dist']] for r in rows('main') if r['i']==i and r['side']=='R' and r.get('result')] for i in [-90,0,90]]
 page('index',result)
if __name__=='__main__':direction();charts()
