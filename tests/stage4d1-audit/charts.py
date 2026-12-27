from statsdir import *
import re
here=Path(__file__).parent
old=here.parent/'stage4d-audit'
def load(k,after=True):
 return pd.read_csv((post if after else pre)/(k+'.csv'))
def data():
 charts=[]
 def plot(title,msg,df,x,cols,bars=False):
  saved=df[[x,*cols]].reset_index(drop=True).round(6).to_json(orient='values',force_ascii=False)
  charts.append([title,msg,[x,*cols.values()],json.loads(saved),bars])
 def pair(k,x,y,title,msg='',cmp=None,bars=True):
  df=load(k) if type(k)==str else k
  z=df.pivot(index=x,columns='variant',values=y).reset_index()
  plot(title,msg,z,x,cmp or {'R0':'旧','live':'正式'},bars)
 c=load('curves',False).rename(columns={'e':'ms'})
 z=c[c.index%10==0]
 for title,keys in [('旧方式の基本方向',{'A0':'旧'}),('新方式の基本方向',{'A5':'正式'}),('基本方向の比較',{'A0':'旧','A5':'正式'})]:
  plot(title,'無風・縦成分を1とした角度（度）。右打者で負が左。',z,'ms',keys)
 plot('段差の拡大','正側の拡大。負側は原点対称。',c[c.ms.between(18,24)],'ms',{'A0':'旧','A5':'正式'})
 plot('1 ms での変化量','前後0.5 msの基本角の差（度）。',z,'ms',{'step0':'旧','step5':'正式'})
 p=load('pitch')
 plot('時間差別の最終方向','正式版。フェアの分位点・中央値・平均（度）。',p[p.variant=='live'],'e',{'p10':'10%','p50':'中央値','p90':'90%','theta':'平均'})
 for e in [0,-30,30]:
  pair(load('density').query('e==@e'),'angle','fraction',str(e)+' ms の方向分布','角度5度刻み。縦軸はフェアに占める比率。',bars=False)
 f=load('factor',False);s=pd.concat([load('pitch',False),load('key',False)])
 s=s[s.e.isin([-30,0,30])].copy();s['n']=s.variant.str[1:].astype(int);s=s.sort_values('n')
 a=pd.concat([f[f.variant!='R0'],s,p[p.variant=='live']])
 for e,title in zip([0,-30,30],['センター返し','引っ張り','流し打ち']):
  plot('候補別の'+title,'中央・フェア。単独案72振、RUNと正式版は各1,000振。試行数は表のリンク先を参照。',a[a.e==e],'variant',{'correctFair':'一致率'},True)
 plot('逆方向率','早振り・振り遅れのフェアに対する割合。',a[a.e!=0].query('abs(e)==30').pivot(index='variant',columns='e',values='revFair').reset_index(),'variant',{-30:'−30 ms',30:'＋30 ms'},True)
 for k,t in [('core','芯の中心'),('rootEdge','芯の根元側境界'),('root','根元'),('tip','先端')]:
  df=load('regions');b=df[df.part==k].set_index('variant')[[f'band{i}Fair' for i in range(5)]].T
  b['範囲']=['0–5','5–10','10–15','15–25','25超']
  plot(t+'の偏角分布','各方式の基本角からの距離（度）。フェア内割合。',b,'範囲',{'R0':'旧','live':'正式'},True)
 ab=load('ability');ab['M/P']=ab.M.astype(str)+'/'+ab.P.astype(str)
 pair(ab,'M/P','correctFair','能力別の方向精度','ミート／パワー。左右と9コースの合計。')
 co=load('course')
 plot('コース別の方向分布','正式版。マイナスが内角。3つの狙いを等回数入力。',co[co.variant=='live'].groupby('i')[['pull','center','push','fair']].sum().pipe(lambda x:x.div(x.fair,axis=0)).reset_index(),'i',dict(pull='引っ張り',center='中央',push='流し'),True)
 mm=load('matrix')
 plot('5方向の混同行列','正式版。各狙いのスイング数を分母とする。',mm[mm.variant=='live'],'e',dict(zip(list('0123456'),['左','左中','中','右中','右','ファウル','空振り'])),True)
 seven=load('crossings')
 inside=seven.target.abs().isin([38,49])
 seven=seven[inside.eq(seven.method.eq('grounder'))].copy().sort_values('target')
 seven['goal']=seven.target
 seven['proxy']=seven.angle/seven.sw;seven['passed']=np.where(seven.method=='grounder',seven.ground,seven.OF)/seven.sw
 seven['hitSw']=np.where(seven.method=='grounder',seven.groundHit,seven.OFhit)/seven.sw
 plot('7つの狙いと実際の通過','正式版。ゴロと外野打球を分けて計測。角度だけの一致を区別。',seven[seven.variant=='live'],'goal',dict(proxy='方向',passed='通過',hitSw='通過＋安打'),True)
 pair('pitch','e','change','初期方向と最終方向','平均絶対差（度）。フェアのみ。',bars=False)
 pair('reissue','tr','secondary','打球生成時の再分散','buildBattedBall 前後の平均絶対差（度）。')
 for key,title,note in [('hitFair','方向別安打率','安打'),('tbFair','方向別長打率','塁打'),('q','方向別の打球品質','Q算出分の平均'),('outsFair','守備処理の成功率','打者アウト')]:
  pair('directions','group5',key,title,'0＝左翼、4＝右翼。フェア打球あたりの'+note+'。')
 pair('danger','e','hitSw','反復攻略の検証','独立シード各1,000振。安打／振。')
 pair('errors','sigma','correctSw','操作誤差と方向一致','標準偏差（ms）。5つの狙いを3方向で採点。全スイング。')
 pair('fps','frame','fiveSw','入力間隔の影響','次のフレームで受理するモデル。5方向一致／振。')
 for k,t in [('bat','打率'),('slg','長打率'),('hr','本塁打数'),('runs','平均得点')]:
  pair('season','job',k,'CPU試合の'+t,'各系列320試合。両チーム合計。')
 b=load('mirror');b['打席']=b.side+b.e.astype(str)
 pair(b,'打席','correctFair','左右打者と打ち分け','打席と時間差別。全コース・能力。')
 m=load('prime').set_index('variant')[['correctFair','fiveSw','hitSw','tbSw','revFair','n5Fair']].T
 m['指標']=['3方向','5方向','安打','塁打','逆方向','±5度']
 plot('3時刻の総合比較','−30、0、＋30 ms。5方向・安打・塁打は全振、他はフェア。',m,'指標',{'R0':'旧','live':'正式'},True)
 assert len(charts)==36
 return charts
def render():
 style=(old/'style.css').read_text(encoding='utf8')
 s=(old/'index.html').read_text(encoding='utf8').split('const series=')[0].replace('/*STYLE*/',style).replace('#8347a3','#8347a3').replace("'#52606d'","'#52606d','#a53471'")
 s=s[:s.index('<main>')]+'''<main><nav><b>36の図表</b><a href="#f1">方向曲線</a><a href="#f10">候補</a><a href="#f14">芯と能力</a><a href="#f20">打ち分け</a><a href="#f28">反復と入力</a><a href="#f31">CPU</a><a href="../../BATTING-STAGE4D2.md">報告書</a></nav>
 <p>横軸 e は入力時間差（ms）。早振りが負。標準条件は右打者・ミート5・パワー5・中央145 km/h。比率は1＝100%。棒または点にカーソルを合わせるか、表を開いて数値を確認できます。</p>
 <p><a href="../stage4d1-audit/factor.csv">単独比較</a>　<a href="../stage4d1-audit/screen.csv">探索</a>　<a href="../stage4d1-audit/key.csv">代表3時刻</a>　<a href="../stage4d1-audit/pitch.csv">組合せ</a>　<a href="../stage4d2/pitch.csv">方向分布</a>　<a href="../stage4d2/season.csv">CPU成績</a>　<a href="../stage4d2/invariants.csv">不変条件</a></p><div id="grid" class="grid"></div></main><script>
 '''+s[s.index('const data='):]
 s=s.replace('/*DATA*/',json.dumps(data(),ensure_ascii=False)).replace('第4-D・','第4-D.2・')+'for(const a of data)graph(...a)</script>'
 for d,tag in [(pre,'4-D.1　候補比較と採用結果'),(post,'4-D.2　正式実装後の比較')]:
  (d/'index.html').write_text(s.replace('4-D　事前検証',tag),encoding='utf8')
if __name__=='__main__':render()
