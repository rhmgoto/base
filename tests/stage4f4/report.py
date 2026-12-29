"""Stage 4-F.4. Counts have explicit denominators. Field samples are not official ABs."""
from pathlib import Path
from statistics import mean, median, correlation
from collections import Counter, defaultdict
import csv
import json

root=Path("backups/stage4f4")
out=Path("docs/stage4f4")
out.mkdir(parents=True,exist_ok=True)
versions=["base","A","B","C","D","E","live"]
def read(job,v):
    with (root/f"{job}-{v}.jsonl").open(encoding="utf8") as f:
        return [json.loads(line) for line in f]

def write(file,rows):
    with (out/(file+".csv")).open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.DictWriter(f,fieldnames=rows[0])
        w.writeheader()
        w.writerows(rows)

def avg(a,k):
    v=[r[k] for r in a if r.get(k)!=None]
    return round(mean(v),4) if v else ""

def pct(a,b):
    return round(100*a/b,3) if b else ""

def metrics(rows):
    c=[r for r in rows if r["contact"]]
    a=[r for r in c if not r["foul"] and r.get("v")]
    assert all(r.get("result") for r in a)
    n=len(a)
    v=sorted(r['v'] for r in a)
    label=Counter(r["label"] for r in a)
    foul=Counter(r.get('cause') for r in c if r['foul'])
    count=lambda f:sum(bool(f(r)) for r in a)
    fast=[r for r in a if r.get('shock') in ('body','glove')]
    hits=sum(r["result"] in ("single","double","triple","homer") for r in a)
    score=[r['score'] for r in a if 'q' in r]
    qs=[r['q'] for r in a if 'q' in r]
    corr=round(correlation(score,qs),4) if len(set(score))>1 and len(set(qs))>1 else ''
    return dict(試行=len(rows),接触率=pct(len(c),len(rows)),空振率=pct(sum(r['sw'] and not r['contact'] for r in rows),sum(r['sw'] for r in rows)),振った=sum(r['sw'] for r in rows),空振り=sum(r['sw'] and not r['contact'] for r in rows),
        接触=len(c),黄内=sum(r['yellow'] for r in c),反則球=sum(foul.values()),フェア=n,
        ファウル率=pct(sum(foul.values()),len(c)),フェア率=pct(n,len(c)),
        **{k:foul[k] for k in ['extension','timing','direction','chance','field','other']},
        **{k:avg(c,k) for k in 't s z d'.split()},芯=sum(r['region']=='core' for r in c),根=sum(r['region']=='root' for r in c),先=sum(r['region']=='tip' for r in c),
        補正Z=avg(c,'zone'),初期Q旧=avg(c,'init'),内部評価=avg(a,'internal'),Q相関=corr,
        強度=avg(c,'strength'),適用=avg(c,'assist'),補正対象=sum(r.get('assist',0)>0 for r in c),深さ係数=avg(c,'depth'),
        Q=avg(a,'q'),速度=avg(a,'v'),中央値=median(v) if v else '',P10=v[(n-1)//10] if v else '',P90=v[(n-1)*9//10] if v else '',
        **{f'未満{k}':count(lambda r:r['v']<k) for k in (80,100,110)},**{f'以上{k}':count(lambda r:r['v']>=k) for k in (120,130,140,160,180)},
        ボテ=label['ボテボテのゴロ'],平ゴ=label['平凡な内野ゴロ'],強ゴ=label['強いゴロ'],痛ゴ=label['痛烈なゴロ']+label['ライン際痛烈ゴロ'],
        ゴロ=count(lambda r:r['tr']=='grounder'),低強=count(lambda r:0<=r['angle']<8 and r['v']>=130),
        ライナー=count(lambda r:r['tr']=='liner'),強烈=count(lambda r:r['tr']=='liner' and r['v']>=160),
        低直=count(lambda r:8<=r['angle']<18 and r['v']>=135),飛球=count(lambda r:r['tr']=='fly'),
        ポップ=label['内野ポップフライ'],平飛=label['平凡なフライ'],大飛=label['大飛球']+label['フェンス際大飛球'],
        強襲=count(lambda r:r.get('shock')),確保=count(lambda r:r.get('shock')=='secure'),抜け=count(lambda r:r.get('shock')=='past'),
        グラブ=sum(r['shock']=='glove' for r in fast),体=sum(r['shock']=='body' for r in fast),
        強襲安打=sum(r['result'] in ('single','double','triple') for r in fast),再捕アウト=sum(r['result']=='out' for r in fast),
        予測=count(lambda r:r['wall']),直撃=count(lambda r:r['direct']),上部=count(lambda r:r['direct'] and r['wallTop']>=.75),
        弾丸=count(lambda r:r['direct'] and 15<=r['angle']<=25 and r['v']>=155),跳後壁=count(lambda r:r['bounce']),
        際捕=count(lambda r:r['trackCatch']),跳捕=count(lambda r:r['jump']),本=count(lambda r:r['result']=='homer'),
        安打=hits,安打試行率=pct(hits,len(rows)),高飛=count(lambda r:r['angle']>=35),
        鋭直=count(lambda r:7<=r['angle']<=22 and r['v']>=130),
        手前=label['手前ポテン'],ライン=label['ライン際ポテン'],ポテン=label['手前ポテン']+label['ライン際ポテン'],追走=label['追走フライ'],
        強打経路=count(lambda r:r.get('arc')),低弾道移行=count(lambda r:r.get('route')),
        投捕=count(lambda r:r['flyOut'] and r.get('role')=='P'),
        内直捕=count(lambda r:r['flyOut'] and r.get('role') in ('P','SS','2B') and r['tr']=='liner'),
        内頭上=count(lambda r:r.get('aboveIF')),外前=count(lambda r:r.get('shallowOF')),
        外頭上=count(lambda r:r.get('aboveOF')),外間=count(lambda r:r.get('gap')),
        高さ=avg(a,'height'),時間=avg(a,'bt'),直単=count(lambda r:r['direct'] and r['result']=='single'),
        直三=count(lambda r:r['direct'] and r['result']=='triple'),直死=count(lambda r:r['direct'] and r['lost2']),
        直二=count(lambda r:r['direct'] and r['result']=='double'),角度=avg(a,'angle'),飛距離=avg(a,'dist'))

def group(rows):
    d=defaultdict(list)
    for r in rows:
        if r['method']!='strong':continue
        k=['全体',r['side'],r['course'],str(r['e'])+'ms',f"M{r['M']}P{r['P']}",str(r['speed'])+('曲' if r['curve'] else 'km/h'),'球威'+str(r['stuff']),r['position']]
        if 'input' in r:k += [r['input'],'投'+r['throws']]
        if r['speed']>=150 and not r['curve'] and r['pitchType'] in ('normal','fast'):k+=['直球150以上']
        if r['M'] in (5,6) and r['P'] in (5,6):k+=['標準']
        if r['contact']:
            zone='黄内' if r['yellow'] else '黄外'
            border='本塁内' if r.get('edge',1)<=0 else '微外' if r['edge']<.14 else '球外'
            k += [r['rank'],zone,zone+r['rank'],border,zone+border,r['region']]
            if r['d']<.2:k+=['浅いD']
            if border=='本塁内':k += ['内'+r['rank']]
            if r['M'] in (5,6) and r['P'] in (5,6):k+=['標準'+r['rank']]
            if r['rank']=='GOOD':k+=['上GOOD' if r['score']>=80 else '下GOOD']
        for x in k:d[x].append(r)
    return d

focus=[]; border=[];mechanism=[]
for job in ('focus','border','blind','move'):
    base=read(job,'base')
    for v in versions+['d17','d24','low'] if job=='focus' else versions if job=='border' else ['base','live']:
        rows=read(job,v)
        assert len(rows)==len(base)
        for x,r in zip(base,rows):
            assert all(x.get(k)==r.get(k) for k in 'seed side targetX e key contact actual yellow score rank t s d z x y raw'.split()),(job,v,r['slot'])
        for dx in sorted(set(r['dx'] for r in rows)):
            g=[r for r in rows if r['dx']==dx]
            if job=='border':
                border.append(dict(方式=v,コース=dx,余白=avg(g,'edge'),**metrics(g)))
                continue
            modes={'全体':g,'早':[r for r in g if r['e']<0],'遅':[r for r in g if r['e']>0]}
            if job=='focus':
                modes.update({str(e):[r for r in g if r['e']==e] for e in (-24,-12,0,12,24)})
                modes['完璧']=[r for r in g if r.get('rank')=='PERFECT!']
            if job=='move':
                for k in ['近','遠']:modes[k]=[r for r in g if (r['key']=='ArrowRight')==((r['side']=='R')==(k=='近'))]
            for name,part in modes.items():
                if not part:continue
                focus.append(dict(試験=job,方式=v,コース=dx,条件=name,**metrics(part)))
                if job=='focus' and name in ('全体','早','遅'):
                    valid=[r for r in part if r.get('v') and not r.get('foul')]
                    mechanism.append(dict(方式=v,コース=dx,条件=name,フェア=len(valid),
                        **{k:avg(valid,k) for k in 'edge ext rescue t s z d zone assist fit depth init internal pre plus q solid lift v angle'.split()}))
        if job=='focus':
            assert all(r['contact'] and r['edge']<=0 for r in rows)
            if v=='A':aValues=rows
            if v not in ('base','A'):
                assert all((r['zone']+1e-9>=a['zone']) for r,a in zip(rows,aValues))
write('focus',focus)
write('border',border)
write('stages',mechanism)
walls=[]
for v in versions:
    g=read('wall',v)
    assert all(r.get('direct') for r in g)
    for split in ('全体','C','R','L'):
        p=[r for r in g if split=='全体' or r.get('role')==split]
        walls.append(dict(方式=v,回収=split,直撃=len(p),**{key:sum(r['result']==key for r in p)
                      for key in ('single','double','triple','out','error')},
                      二塁死=sum(r['lost2'] for r in p),到達秒=avg(p,'wallTime'),速度=avg(p,'v')))
write('wall',walls)

opportunities=[]
summary=[];details=[];motion=[];paired=[]
for job in ('grid','manual'):
    base=read(job,'base')
    assert len(base)==(18484 if job=='grid' else 6280)
    for v in versions:
        rows=read(job,v)
        assert len(rows)==len(base)
        neutral=json.loads((root/f"{job}-zones.json").read_text())
        for color in [True,False]:
            for strike in [True,False]:
                part=[r for r,n in zip(rows,neutral) if r['method']=='strong' and n['yellow']==color and n['strike']==strike]
                opportunities.append(dict(試験=job,方式=v,黄通過=int(color),本塁通過=int(strike),試行=len(part),
                    接触=sum(r['contact'] for r in part),接触率=pct(sum(r['contact'] for r in part),len(part))))
        pairs=defaultdict(list)
        for a,b in zip(base,rows):
            assert all(a.get(k)==b.get(k) for k in 'slot seed e actual M P method side targetX position speed contact err t s d z pos first clock x y rank score yellow raw'.split())
            if v=='live' and b.get('edge',0)>=.14:
                assert not b.get('assist') and all(a.get(k)==b.get(k) for k in ('q','v','label','angle','result','foul'))
            if b['method']!='strong':
                assert all(a.get(k)==b.get(k) for k in 'rank score v angle result label foul contact'.split()), (v,b['slot'])
                continue
            pairs[(a.get('rank','空振り'),b.get('rank','空振り'))].append((a,b))
        head=dict(試験=job,方式=v)
        for (i,j),ps in pairs.items():
            common=[p for p in ps if all(r.get('v') and not r['foul'] for r in p)]
            paired.append(dict(**head,旧=i,新=j,同入力=len(ps),双方フェア=len(common),
                               旧速=avg([p[0] for p in common],'v'),新速=avg([p[1] for p in common],'v')))
        for k,g in group(rows).items():
            d=dict(**head,層=k,**metrics(g))
            if k=='全体':summary.append(d)
            details.append(d)
        for name in ('driveArc','従来飛球','ゴロ'):
            g=[r for r in rows if r['method']=='strong' and r.get('v') and not r['foul'] and
               ('ゴロ' if r['tr']=='grounder' else 'driveArc' if r['arc'] else '従来飛球')==name]
            m=dict(**head,経路=name,N=len(g),平均=avg(g,'v'),軌道初速=avg(g,'v0'),飛距離=avg(g,'dist'),時間=avg(g,'bt'))
            for k in ('t20','t30','t40','t70','post','wallTime'):
                a=[r for r in g if r.get(k)!=None and (k!='wallTime' or r['direct']) and
                   (k!='post' or not (r['wall'] or r['over'] or r['bounce']))]
                m[k+'N']=len(a)
                m[k]=avg(a,k)
            motion.append(m)
write('opportunity',opportunities)
write('summary',summary)
write('groups',details)
write('matched',paired)
write('flight',motion)

cliffs=[];scan=[];jumps=[]
for v in ['base','live']:
    rows=read('cliff',v)
    for e in [21.7,26.7]:
        g=[r for r in rows if r['e']==e]
        assert len(g)==400 and all(r['err']==e for r in g)
        cliffs.append(dict(方式=v,誤差=e,**{k:avg(g,k) for k in 'actual first clock x y pos score'.split()},**metrics(g)))
    rows=read('scan',v)
    for side in ['R','L']:
        for course in ['center','inner','outer','outEdge','cross']:
            g=[r for r in rows if r['side']==side and r['course']==course]
            diffs=[(abs(a['score']-b['score']),a['e']) for a,b in zip(g,g[1:]) if 0<=a['e']<60 and a['contact'] and b['contact']]
            jumps.append(dict(方式=v,打席=side,コース=course,連続接触組=len(diffs),最大差=max(diffs)[0],開始ms=max(diffs)[1]))
            for r in g:
                if 0<=r['e']<=60 and (course=='outer' or r['e']%5==0):
                    scan.append(dict(方式=v,**{k:round(r[k],4) if type(r.get(k))==float else r.get(k) for k in 'side course e actual err contact first clock x y pos t s z d rank score q v foul'.split()}))
write('cliff',cliffs)
write('scan',scan)
write('jump',jumps)

def league(g):
    players=[p for game in g for p in game['players']]
    s=lambda k,group='bat':sum(p[group][k] for p in players)
    runs=[sum(game['scores'].values()) for game in g]
    ab=s('atBats')
    assert sum(runs)==s('runs') and s('hits')==sum(s(k) for k in ('singles','doubles','triples','homeRuns'))
    lines=[r for game in g for r in game['lines']]
    assert ab==sum(r['atBat'] for r in lines)
    balls=[r for r in lines if r.get('v') and not r.get('foul')]
    return dict(試合=len(g),打数=ab,安打=s('hits'),単=s('singles'),二=s('doubles'),三=s('triples'),本=s('homeRuns'),
        塁打=s('totalBases'),打率=round(s('hits')/ab,5),長打率=round(s('totalBases')/ab,5),三振=s('strikeouts'),
        四球=s('walks'),失策=s('errors','field'),打点=s('rbi'),併打=s('groundedIntoDoublePlays'),野選=sum(r['result']=='野選' for r in lines),
        走塁死=s('outs','run'),得点=sum(runs),平均点=round(mean(runs),4),最多=max(runs),合計15以上=sum(n>=15 for n in runs),
        直撃=sum(bool(r.get('direct')) for r in balls),
        **{'直撃'+k:sum(bool(r.get('direct')) and r.get('outcome')==k for r in balls) for k in ['single','double','triple']},
        大量率=pct(sum(n>=15 for n in runs),len(g)),時間秒=round(mean(game['ticks'] for game in g)/60,2),投球=len(lines),フェア速度数=len(balls),初速=avg(balls,'v'),Q=avg(balls,'q'))
games=[];contact=[];ability=[]
for job in ['league','parks','confirm','check','combined']:
    for v in versions if job in ('league','parks') else ['base','live']:
        g=read(job,v) if job!='combined' else sum((read(key,v) for key in ['league','confirm','check']),[])
        assert len(g)=={'parks':30,'combined':240}.get(job,80)
        assert all(game['mvp'] for game in g)
        keys=['level','a','first'] if job!='parks' else ['park']
        groupings={'全体':g}
        for k in keys:
            for value in sorted(set(game[k] for game in g)):
                groupings[str(value)]=[game for game in g if game[k]==value]
        for k,part in groupings.items():
            games.append(dict(試験=job,方式=v,層=k,**league(part)))
        lines=[r for game in g for r in game['lines'] if r.get('display')]
        if job in ('combined','league'):
            for key in ('p','stuff'):
                for lo,hi in [(0,5),(6,8),(9,10),(11,99)]:
                    group=[r for game in g for r in game['lines'] if lo<=r.get(key,0)<=hi]
                    ab=sum(r['atBat'] for r in group)
                    if not ab:continue
                    hits=sum(r['hit'] for r in group)
                    ability.append(dict(試験=job,方式=v,指標=key,下限=lo,上限=hi,打数=ab,安打=hits,本=sum(r['homer'] for r in group),打率=round(hits/ab,4)))
        for rank in sorted(set(r['display'] for r in lines)):
            a=[r for r in lines if r['display']==rank]
            b=[r for r in a if r.get('v') and not r['foul']]
            contact.append(dict(試験=job,方式=v,評価=rank,判定=len(a),ファウル=sum(r['foul'] for r in a),
                打球=len(b),**{k:avg(b,k) for k in 'T s d z q v angle'.split()}))
write('league',games)
write('cpu',contact)
write('cpu-ability',ability)
