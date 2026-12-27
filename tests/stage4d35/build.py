from metrics import *
def read(k):
 with (out/(k+'.csv')).open(encoding='utf-8-sig') as h:return list(csv.DictReader(h))
def val(r,k):return float(r[k]) if r[k] else None
def area(p):return abs(sum(x['x']*y['y']-x['y']*y['x']for x,y in zip(p,p[1:]+p[:1])))/2
def num(x):return round(x,4)
vs=['F0','live']
names=['旧版','新版']
geo={};paths={};shapes=[];timing=[];zones=[];diag=[];plates=[]
for v in vs+['E1','E2']:
 for r in data('mapgeo',v):
  g=r['geo'];p=g['points'];s=g['scale'];b=g['bats'][28];m=r['M']
  if v in vs:
   geo['/'.join([v,str(m),r['side'],r['pos']])]=[g['points'],g['center'],[[num(x) for x in bat]for bat in g['bats']]]
  if r['side']=='R'and r['pos']=='initial':
   shapes.append(dict(v=v,M=m,front=(p[2]['y']-p[0]['y'])/s,rear=(p[3]['y']-746)/s-22,width=(p[1]['x']-p[0]['x'])/s,shoulder=(p[3]['x']-p[4]['x'])/s,area=area(p)/s**2,cy=g['center']['y'],meanY=st.mean(t['y']for t in p),rootX=b[1],rootY=b[2],tipX=b[3],tipY=b[4],rawX=b[7],rawY=b[8],rangeAt52=b[9],totalAt52=b[10]))
   if m==5 and v in vs:zones.append(g['curve'])
plate=g['plate']
for v in vs:
 for r in data('window',v):
  if not r['e']:
   paths['/'.join([v,r['route'],r['arm'],r['side'],str(r['speed'])])]=[[num(x),num(y)]for t,x,y in r['path'] if y>525]
   plates.append({k:r.get(k)for k in 'route arm side speed releaseOffset aimX cx lateral call'.split()}|dict(v=v))
 for r in data('diagnose',v):
  if r.get('log'):
   for row in r.get('samples',[]):diag.append(dict(v=v,releaseOffset=r['releaseOffset'],**dict(zip('ms progress x y distance natural allowed difference original nearest yellow outside'.split(),row))))
save('geometry',shapes);save('samples',diag);save('paths',plates)
for v in ['F0','D1','D2','D3','D4','live']:
 for r,base in zip(data('speed',v),data('speed','F0')):
  travel=lambda x:x['eta']-x['release']
  t=travel(r);delta=t-travel(base)
  sep=next((ms-r['release'] for ms,x,y in r['path'] if abs(x-640)>=10),None) if r['i']and not r['curve'] else None
  timing.append(dict(v=v,kind=r['kind'],display=r['speed'],i=r['i'],curve=r['curve'],flight=t,stepCross=r.get('cross',r['release'])-r['release'],start=t-157.5,separate=sep,move=t-157.5-sep if sep else None,delta=delta,frames=delta*.06,cx=r.get('cx'),deltaX=r['cx']-base['cx'] if r.get('cx')and base.get('cx') else None,call=r['call'],changed=int(r['call']!=base['call'])))
save('speed',timing)
charts=[]
def graph(title,note,head,rows,bars=False):charts.append([title,note,head,rows,bars])
def pair(title,note,rs,k,index,keys=None,bars=False):
 d={(str(index(r)),r['v']):float(r[k])if r[k]!='' and r[k]!=None else None for r in rs if r['v']in vs}
 keys=keys or list(dict.fromkeys(a for a,b in d))
 graph(title,note,['条件']+names,[[str(i)]+[d[str(i),v]for v in vs] for i in keys],bars)
for k,title in zip(['front','width','rear','cy'],['投手側の延長','上辺の全幅','捕手側の延長','評価中心の Y 座標']):
 pair(title,'横軸はミート。長さは倍率を除いた値。中心は画面座標で新旧一致。',shapes,k,lambda r:r['M'])
graph('ゾーン評価曲線','横軸は中心からの距離率。両方式が重なる。',['距離率']+names,[[i,zones[0][i],zones[1][i]]for i in range(0,191,5)])
pair('ホームベースと黄色ゾーン','本塁面積は '+str(num(area(plate)/s**2))+'。棒は黄色ゾーンの面積。上の図で両者を比較できる。',shapes,'area',lambda r:r['M'],bars=True)
pair('バットと許容距離','ミート別、外角52・本塁線上・進行56%の通常距離上限。バットの線分は同一。',shapes,'rangeAt52',lambda r:r['M'])
cross=read('cross-cuts')
pair('外角端への到達率','8軌道、同じ本塁基準線X。ストライク限定ではない。',[r for r in cross if r['group']=='route'],'contactSw',lambda r:r['key'],bars=True)
human=read('human')
hs=lambda v:next(r for r in human if r['v']==v and r['model']=='H34')
def outcomes(title,keys):
 graph(title,'H3＋H4、振数比。1.0＝100%。',['結果']+names,[[label]+[val(hs(v),k)for v in vs]for k,label in keys],True)
outcomes('接触の内訳',[('normal','通常'),('saved','救済'),('miss','空振り')])
pair('クロスファイアーの横速度','左右を外角正に統一。内部速度、打撃可能な範囲での観測値。軌道は上図。',[r for r in plates if r['route']=='cross'and r['arm']==r['side']=='R'],'lateral',lambda r:r['speed'])
pair('接触できる時間の合計','外角クロス、＋25ms。5ms刻みの更新内を再分割した概算 ms。',[r for r in read('window')if r['route']=='cross'and r['e']=='25'],'window',lambda r:r['speed'])
pair('直球の判断可能時間','リリースから理想入力までの ms。220超は試験入力。',[r for r in timing if r['kind']=='normal'and r['i']==0 and not r['curve']],'start',lambda r:r['display'])
for k,title in zip(['miss','normal','foulSw'],['空振り率','通常接触率','ファウル率']):
 pair('外角の時間差別'+title,'外角端に揃えた全軌道。時間差は ms。通常は救済2種を除く。',[r for r in cross if r['group']=='e'],k,lambda r:r['key'])
matrix=read("matrix")
for k,title in [('miss','空振り率'),('q','平均品質')]:
 graph('コース × 時間差の'+title,'初期位置、150 km/h。左右各2振。線の切れ目は評価対象なし。',['ms']+[a+b for a in names for b in [' 内',' 中',' 外']],[[e]+[val(next(r for r in matrix if r['v']==v and int(r['e'])==e and int(r['i'])==i and r['pos']=='initial'),k)for v in vs for i in [-75,0,75]]for e in range(-80,81,10)])
pair('仮想プレイヤー別の安打率','安打／振数。実在の人間による記録ではない。',human,'hs',lambda r:r['model'],bars=True)
pair('ミート別のフェア率','同一条件をミート1～10で反復。',read('meet'),'fairSw',lambda r:r['M'])
graph('F案の比較','H3＋H4の振数比。空振りのみストライク限定。',['案','空振り','フェア','安打','強打'],[['F'+str(i)]+[val(hs('F'+str(i)),k)for k in ['strikeMiss','fairSw','hs','hardSw']]for i in range(8)],True)
league=read('league')
for k,title in zip(['bat','slg','hr','runs','ofRate'],['CPU打率','CPU長打率','本塁打数','平均得点','外野担当ライナー安打率']):
 pair(title,'各320試合。末尾は追加球場。得点は両チーム合計。',[dict(r,v=r['variant']) for r in league],k,lambda r:r['job'],bars=True)
pair('固定操作の安打／振数','各1,000振。中央と内外角の打ち分け、外角端、外のボール球。',read('repeat'),'hs',lambda r:r['i']+'/'+r['e'],bars=True)
outcomes('ストライクの空振り率',[('strikeMiss','全体'),('outsideMiss','外角'),('crossMiss','外角クロス')])
outcomes('総合比較',[('fairSw','フェア'),('foulSw','ファウル'),('weakSw','弱い凡打'),('hs','安打'),('hardSw','強打')])
assert len(charts)==28
src=Path('tests/stage4d-audit')
base=(src/'index.html').read_text(encoding='utf-8-sig')
styles=base.split('</style>')[0].split('<style>')[1].replace('/*STYLE*/',(src/'style.css').read_text(encoding='utf-8-sig'))
js=base[base.index('const palette'):base.index('const series=')]
template=Path(__file__).with_name('viewer.html').read_text(encoding='utf-8-sig')
example=[r for r in data('example','F0')[0]['samples']if r[8]and 11483.32<=r[0]<=11500.01][1:10]
assert len(example)==9 and example[-1][9]and example[-1][7]>0 and min(r[7]for r in example)<0
payload=json.dumps(dict(example=example,charts=charts,geo=geo,paths=paths,plate=plate),ensure_ascii=False,allow_nan=False,separators=(',',':'))
(out/'index.html').write_text(template.replace('/*STYLE*/',styles).replace('/*JS*/',js).replace('/*DATA*/',payload),encoding='utf8')

