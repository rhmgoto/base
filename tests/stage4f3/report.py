"""Stage 4-F.3. Counts have explicit denominators. Field samples are not official ABs."""
from pathlib import Path
from statistics import mean, median
from collections import Counter, defaultdict
import csv
import json

root=Path("backups/stage4f3")
out=Path("docs/stage4f3")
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
    return dict(試行=len(rows),振った=sum(r['sw'] for r in rows),空振り=sum(r['sw'] and not r['contact'] for r in rows),
        接触=len(c),黄内=sum(r['yellow'] for r in c),ファウル=sum(foul.values()),フェア=n,
        ファウル率=pct(sum(foul.values()),len(c)),フェア率=pct(n,len(c)),
        **{k:foul[k] for k in ['extension','timing','direction','chance','field','other']},
        **{k:avg(c,k) for k in 't s z d'.split()},芯=sum(r['region']=='core' for r in c),根=sum(r['region']=='root' for r in c),先=sum(r['region']=='tip' for r in c),
        Q=avg(a,'q'),速度=avg(a,'v'),中央値=median(v) if v else '',P10=v[(n-1)//10] if v else '',P90=v[(n-1)*9//10] if v else '',
        未満100=count(lambda r:r['v']<100),**{f'以上{k}':count(lambda r:r['v']>=k) for k in (120,140,160,180)},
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
        際候補捕=count(lambda r:r['trackCatch']),跳捕=count(lambda r:r['jump']),本=count(lambda r:r['result']=='homer'),
        直二=count(lambda r:r['direct'] and r['result']=='double'),角度=avg(a,'angle'),飛距離=avg(a,'dist'))

def group(rows):
    d=defaultdict(list)
    for r in rows:
        if r['method']!='strong':continue
        k=['全体',r['side'],r['course'],str(r['e'])+'ms',f"M{r['M']}P{r['P']}",str(r['speed'])+('曲' if r['curve'] else 'km/h'),'球威'+str(r['stuff']),r['position']]
        if 'input' in r:k += [r['input'],'投'+r['throws']]
        if r['contact']:
            zone='黄内' if r['yellow'] else '黄外'
            k += [r['rank'],zone,zone+r['rank']]
            if r['rank']=='GOOD':k+=['上GOOD' if r['score']>=80 else '下GOOD']
        for x in k:d[x].append(r)
    return d

summary=[];details=[];motion=[];paired=[]
for job in ('grid','manual'):
    base=read(job,'base')
    assert len(base)==(18484 if job=='grid' else 6280)
    for v in versions:
        rows=read(job,v)
        assert len(rows)==len(base)
        pairs=defaultdict(list)
        for a,b in zip(base,rows):
            assert all(a.get(k)==b.get(k) for k in 'slot seed e actual M P method side targetX position speed'.split())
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
                if k.startswith('t'):
                    live=[r for r in a if r.get('fieldTime',0)>=r[k] and not r.get('shock') and r['result']!='error']
                    m[k+'捕球前N']=len(live)
                    m[k+'捕球前']=avg(live,k)
            motion.append(m)
write('summary',summary)
write('groups',details)
write('matched',paired)
write('flight',motion)

cliffs=[];scan=[];jumps=[]
for v in ['base','k1','k2','k3','live']:
    rows=read('cliff',v)
    for e in [21.7,26.7]:
        g=[r for r in rows if r['e']==e]
        assert len(g)==400 and all(r['err']==e for r in g)
        if v=='live':
            assert all(r['score']>=95 and r['yellow'] for r in g)
            assert avg([r for r in g if not r['foul']],'v')>130
        cliffs.append(dict(方式=v,誤差=e,**{k:avg(g,k) for k in 'actual first clock x y pos score'.split()},**metrics(g)))
    rows=read('scan',v)
    for side in ['R','L']:
        for course in ['center','inner','outer','outEdge','cross']:
            g=[r for r in rows if r['side']==side and r['course']==course]
            diffs=[(abs(a['score']-b['score']),a['e']) for a,b in zip(g,g[1:]) if 0<=a['e']<60 and a['contact'] and b['contact']]
            if v=='live':
                assert len(diffs)==60 and max(diffs)[0]<=5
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
        失策=s('errors','field'),打点=s('rbi'),併打=s('groundedIntoDoublePlays'),野選=sum(r['result']=='野選' for r in lines),
        走塁死=s('outs','run'),得点=sum(runs),平均点=round(mean(runs),4),最多=max(runs),合計15以上=sum(n>=15 for n in runs),
        時間秒=round(mean(game['ticks'] for game in g)/60,2),投球=len(lines),フェア速度数=len(balls),初速=avg(balls,'v'),Q=avg(balls,'q'))
games=[];contact=[]
for job in ['league','confirm','check','parks']:
    for v in versions if job=='league' else ['base','live']:
        g=read(job,v)
        if job=='check' and v=='live':
            struck=[r for game in g for r in game['lines'] if r.get('shock') in ('glove','body')]
            assert struck
            for r in struck:
                assert ('強襲安打' in r['tag'])==(r['outcome'] in ('single','double','triple'))
            print("強襲",Counter(r['outcome'] for r in struck),"失策併記",sum('失策'in r['tag'] for r in struck))
        keys=['level','a','first'] if job!='parks' else ['park']
        groupings={'全体':g}
        for k in keys:
            for value in sorted(set(game[k] for game in g)):
                groupings[str(value)]=[game for game in g if game[k]==value]
        for k,part in groupings.items():
            games.append(dict(試験=job,方式=v,層=k,**league(part)))
        lines=[r for game in g for r in game['lines'] if r.get('display')]
        for rank in sorted(set(r['display'] for r in lines)):
            a=[r for r in lines if r['display']==rank]
            b=[r for r in a if r.get('v') and not r['foul']]
            contact.append(dict(試験=job,方式=v,評価=rank,判定=len(a),ファウル=sum(r['foul'] for r in a),
                打球=len(b),**{k:avg(b,k) for k in 'T s d z q v angle'.split()}))
write('league',games)
write('cpu',contact)
