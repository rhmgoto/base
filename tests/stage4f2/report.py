"""第4-F.2。強振の母集団、確定記録、飛距離倍率だけの比較を分離する。"""
from pathlib import Path
from collections import defaultdict, Counter
from statistics import mean, pstdev
import csv
import json

root = Path('backups/stage4f2')
out = Path('docs/stage4f2')
out.mkdir(parents=True, exist_ok=True)
methods = dict(base='現行', A='A', B='B', C='C', D='D', live='正式版')


def data(job, v):
    with (root / f'{job}-{v}.jsonl').open(encoding='utf8') as f:
        return [json.loads(line) for line in f]


def write(file, rows):
    with (out / (file+'.csv')).open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=rows[0])
        w.writeheader()
        w.writerows(rows)


def avg(rows, key, sd=False):
    vals = [r[key] for r in rows if r.get(key) is not None]
    return round((pstdev if sd else mean)(vals), 5) if vals else ''


def stats(rows):
    fair = [r for r in rows if r.get('v') and not r['foul']]
    assert all(r['result'] and r.get('q') is not None for r in fair)
    ground = [r for r in fair if r['tr'] == 'grounder']
    line = [r for r in fair if r['tr'] == 'liner']
    res, label = (Counter(r[k] for r in fair) for k in ('result','label'))
    return dict(強振=len(rows), 接触=sum(r['contact'] for r in rows), ファウル=sum(r['foul'] for r in rows),
                フェア=len(fair), Q=avg(fair,'q'), SD=avg(fair,'q',True), 初速=avg(fair,'v'),
                角度=avg(fair,'angle'), 飛距離=avg(fair,'dist'), 最大m=max((r['dist'] for r in fair),default=''),
                未満100=sum(r['v'] < 100 for r in fair),
                **{f'以上{k}':sum(r['v'] >= k for r in fair) for k in [120,140,160,184,195]},
                **{f'角{a}～{b}':sum(a <= r['angle'] < b for r in fair) for a,b in
                   [(-90,8),(8,15),(15,22),(22,30),(30,36),(36,46),(46,91)]},
                ゴロ=len(ground), ボテ=label['ボテボテのゴロ'], 平ゴ=label['平凡な内野ゴロ'],
                強ゴ=label['強いゴロ'], 痛ゴ=label['痛烈なゴロ']+label['ライン際痛烈ゴロ'],
                ゴロ初速=avg(ground,'v'), ゴロ距離=avg(ground,'travel'),
                跳後N=sum('after' in r for r in ground), 跳後速度=avg(ground,'after'),
                ライナー=len(line), 鋭=sum(140 <= r['v'] < 160 for r in line), 強烈=sum(r['v'] >= 160 for r in line),
                飛=len(fair)-len(line)-len(ground), 内飛=label['内野ポップフライ'],
                平飛=label['平凡なフライ'], 追走=label['追走フライ'], 大飛=label['大飛球'],
                際=label['フェンス際大飛球'], 直撃=sum(r['wall'] for r in fair),
                越=sum(r['over'] for r in fair), 新弾道=sum(r['arc'] for r in fair),
                低弾道化=sum(bool(r.get('changed')) for r in fair),
                引張=sum(r['dir'] < -15 for r in fair), 流し=sum(r['dir'] > 15 for r in fair),
                単=res['single'], 二=res['double'], 三=res['triple'], 本=res['homer'],
                アウト=res['out'], 失=res['error'])


def split(rows):
    groups = defaultdict(list)
    for r in rows:
        if r['method'] != 'strong':
            continue
        keys = ['全体', '投球'+str(r['speed'])+('曲' if r['curve'] else ''), '球威'+str(r['stuff']),
                '打席'+r['side'], '狙い'+r['course'], '入力'+str(r['e']), f"M{r['M']}P{r['P']}"]
        if 15 <= abs(r['e']) <= 45:
            keys.append('ずれ15-45')
        if r['group']=='perfect':
            keys.append('中央固定'+keys[6])
        if r.get('rank'):
            grade = r['rank'] if r['rank']!='GOOD' else ('上GOOD' if r['score']>=80 else '下GOOD')
            keys += [grade, '帯'+r['band'], '部位'+r['region']]
            if r['score']==100:
                keys.append('満点')
            if r['s']>=.9:
                keys.append('芯90')
            if r['score']>=85:
                keys += ['好', '深さ'+('浅' if r['d']<.4 else '中' if r['d']<.65 else '深')]
                if r['z']>=.56:
                    keys.append('好黄')
            if r['front'] and r['edge']<=0:
                keys.append('手前')
            if r['edge']>.32:
                keys.append('球外')
        for k in keys:
            groups[k].append(r)
    return groups


def league(rows):
    players = [p for g in rows for p in g['players']]
    lines = [p for g in rows for p in g['lines'] if p['atBat']]
    kinds = Counter(p['result'] for p in lines)
    def total(key, part='bat'):
        return sum(p[part][key] for p in players)
    ab, hits = total('atBats'), total('hits')
    runs = [sum(g['scores'].values()) for g in rows]
    assert total('runs')==sum(runs) and hits==sum(total(k) for k in ('singles','doubles','triples','homeRuns'))
    assert len(lines)==ab
    streak=0
    for g in rows:
        prev=None
        for p in g['lines']:
            if p.get('playId') and not p['foul'] and (p['atBat'] or p['result'] in ('四球','死球')):
                if p['homer'] and prev==(p['inning'],p['half']):
                    streak+=1
                prev=(p['inning'],p['half']) if p['homer'] else None
    return dict(試合=len(rows), 打数=ab, 安打=hits, 単=total('singles'), 二=total('doubles'), 三=total('triples'),
                本=total('homeRuns'), 長打=hits-total('singles'), 塁打=total('totalBases'),
                打率=round(hits/ab,5), 長打率=round(total('totalBases')/ab,5),
                得点=sum(runs), 平均点=round(mean(runs),3), 最大点=max(runs), 連発=streak,
                内安=sum(kinds[k+'安'] for k in '投捕一二三遊'),
                捕球=sum(n for k,n in kinds.items() if k.endswith(('飛','直'))),
                ゴロ=sum(n for k,n in kinds.items() if k.endswith('ゴ')), 併打=total('groundedIntoDoublePlays'),
                走塁死=total('outs','run'), 野選=kinds['野選'], 失策出塁=sum(n for k,n in kinds.items() if k.endswith('失')))


grid, games, scales, power = [], [], [], []
base=data('grid','base')
for v, name in methods.items():
    rows = data('grid',v)
    assert len(rows)==len(base)==18484
    for a,b in zip(base,rows):
        keys='slot sw speed contact t s z d actual eta releaseTime x y raw rank score err init'.split()
        if a['method']!='strong' or a['course']=='ball':
            keys+='call label result v dist angle dir q'.split()
        assert all(a.get(k)==b.get(k) for k in keys), (a['slot'],name)
        if v!='base':
            assert a.get('q')==b.get('pre')
    for k, group in split(rows).items():
        grid.append(dict(方式=name,条件=k,**stats(group)))
    main=data('league',v)
    groups={'本試験':main}
    if v in ('live','base'):
        extra=data('confirm',v)
        parks=data('parks',v)
        groups.update(追試=extra,合算=main+extra,全球場=parks)
        for park in sorted({g['park'] for g in parks}):
            groups[park]=[g for g in parks if g['park']==park]
        for level in range(1,6):
            groups['LV'+str(level)]=[g for g in main+extra if g['level']==level]
        grouped=defaultdict(list)
        for r in data('power',v):
            grouped[r['park'],r['P']].append(r)
        for (park,p),group in grouped.items():
            power.append(dict(方式=name,球場=park,P=p,**stats(group)))
    for k, group in groups.items():
        games.append(dict(方式=name,条件=k,**league(group)))
for v in ['base','92','95','96','98','100']:
    scales.append(dict(倍率=v,**stats(data('scale',v))))
for file, rows in [('grid',grid),('games',games),('scale',scales),('power',power)]:
    write(file,rows)
    print(file,len(rows))
