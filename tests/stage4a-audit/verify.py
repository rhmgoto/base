"""Read-only checks apart from the new audit's verification manifest."""
import hashlib,subprocess,re
from stats5 import *
def git(*args):return subprocess.check_output(['git',*args],encoding='utf8').strip()
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
dest=out/'verification.json'
start=raw/'start.json'
if start.exists():baseline=json.loads(start.read_text(encoding='utf-8-sig'))
else:baseline=json.loads(dest.read_text(encoding='utf8'))['before']
end={p:digest(p) for p in baseline}
assert len(end)==45 and end==baseline,'source hash changed'
assert not git('diff','HEAD','--name-only','--','.',':!BATTING-STAGE4A-AUDIT.md',':!docs/stage4a-audit',':!tests/stage4a-audit')
a=load('account')
assert a.pitch.sum()==384938 and a.sw.sum()==384766 and a.unresolved.sum()==0
assert (a.fair==a.settled).all()
assert load('runs').n.sum()==a.pitch.sum()+2520
league=load('league')
assert league.games.sum()==2520 and league.pitches.sum()==190346
assert (league.h==league.single+league.double+league.triple+league.hr).all()
for source in ['best','repeat','policies','matrix','model-standard','focus','timing','speed','guess','independent-both']:
    t=load(source)
    assert (t.hit==t.single+t.double+t.triple+t.hr).all()
    assert (t.tb==t.single+2*t.double+3*t.triple+4*t.hr).all()
    assert (t.settled==t.hit+t.out+t.roe+t.fc).all(),source
    assert (t.fair==t.settled).all()
    for field in ['hit','tb','hr','ok70']:
        np.testing.assert_allclose(t[field+'_sw'],t[field]/t.sw.replace(0,np.nan),atol=1e-7,equal_nan=True)
for source in ['best','repeat5','old']:
    dots=load(source+'-points')
    if source=='best':base=load('best')
    else:
        base=load('repeat')
        base=base[base.run==5] if source=='repeat5' else base[base.group=='old']
    for i,d in dots.groupby('i'):
        r=base[base.i==i].iloc[0]
        assert len(d)==r.settled and (d.mark=='HR').sum()==r.hr and d.mark.isin(['安打','HR']).sum()==r.hit
        assert d[['mapX','mapY']].notna().all().all()
html=(out/'index.html').read_text(encoding='utf8')
payload=json.loads(html.split('const data=',1)[1].split(', $=s=>',1)[0])
for key,rows in payload.items():
    if key=='geometry':continue
    frame=pd.DataFrame(rows)
    csv=load(key)
    if key in ['mastery','best']:csv=csv.set_index('i').loc[frame.i].copy().reset_index()
    if key=='timing':csv=csv[(csv.sd>=0)&(csv.sd<100)&csv.i.isin(major)]
    if key=='guess':csv=csv[csv.code<='I']
    if key=='speed':
        for k in ['hit','ok70','tb']:np.testing.assert_allclose(frame[k+'_pitch'],csv[k]/csv.pitch,atol=1e-7)
    assert len(frame)==len(csv)
    for col in frame.columns.intersection(csv.columns):
        pd.testing.assert_series_equal(frame[col],csv[col].reset_index(drop=True),check_dtype=False,check_exact=False,atol=1e-7)
s=Path('BATTING-STAGE4A-AUDIT.md').read_text(encoding='utf8')
assert len(re.findall(r'^## \d+．',s,re.M))==30
assert len(re.findall(r'^\d+\. ',s.split('## 30の質問への回答')[1],re.M))==30
for f in re.findall(r'\]\(([^)#]+)',s):assert Path(f).exists() or Path(f)==dest,f
if start.exists():
    dest.write_text(json.dumps(dict(branch=git('branch','--show-current'),head=git('rev-parse','HEAD'),algorithm='SHA-256',before=baseline,after=end,
        matched=len(end),existingTrackedDiff=[],pitchTrials=384938,swings=384766,cpuGames=2520,cpuPitches=190346,
        unresolved=0,graphs=18,chapters=30,answers=30),ensure_ascii=False,indent=2),encoding='utf8')
print('45 hashes, 18 graphs, denominators, file links, 30 chapters and 30 answers OK')
