"""Read-only consistency checks for saved audit artifacts. Run at repository root."""
import csv,hashlib,re,json
from pathlib import Path
folder=Path('docs/stage4c-audit')
def read(name):
 with (folder/(name+'.csv')).open(encoding='utf-8-sig',newline='') as f:
    return list(csv.DictReader(f))
h=read('hashes')
assert len(h)==27
for row in h:
 assert row['before']==row['after']==hashlib.sha256(Path(row['file']).read_bytes()).hexdigest().upper(),row['file']
for record in read('identity'):assert int(record['mismatch'])==0
games=read('league')
total=0
for row in games:
 assert int(row['failed'])==int(row['ledgerMismatch'])==0
 if row['job']=='small' and row['methodID'] in ['A','C','D1','D235','D335','E']:continue
 total+=int(row['games'])
assert total==4400
main=[x for x in games if x['job']=='games']
assert [int(x['hr']) for x in main]==[318,350,378,546,542,541]
assert [int(x['hr']) for x in games if x['job']=='freshcpu']==[320,348,369,495]
assert sum(int(x['n']) for x in read('depth-hist'))==18644
assert len(read('matrix'))==600
assert sum(int(x['n']) for x in read('check'))==66912
for f in ['hold','fresh','timing','pace','curves','matrix','check']:
 assert not any(int(x['unresolved']) for x in read(f))
a=[x for x in read('hold') if x['methodID']=='A']
assert [int(x['hit']) for x in a]==[265,263,304,279,301,411]
assert [int(x['homer']) for x in a]==[0,3,2,45,122,239]
report=Path('BATTING-STAGE4C-AUDIT.md').read_text(encoding='utf-8')
assert list(map(int,re.findall(r'^## (\d+)．',report,re.M)))==list(range(1,37))
assert list(map(int,re.findall(r'^(\d+)\. ',report,re.M)))==list(range(1,36))
for path in re.findall(r'\]\(([^)]+)\)',report):assert Path(path).exists(),path
for table in re.findall(r'(?:^\|.*\|\n)+',report,re.M):
 assert len({r.count('|') for r in table.splitlines()})==1,table
web=(folder/'index.html').read_text(encoding='utf-8')
embedded=json.loads(web.split('const data=',1)[1].split(';\nconst $=',1)[0])
for r,x in zip(embedded['league'],main,strict=True):
 assert r['methodID']==x['methodID'] and str(r['hr'])==x['hr']
 assert all(abs(r[k]-float(x[k]))<=1e-6 for k in ['bat','slg','runs'])
 assert f"|{r['hr']}|" in report
assert len(embedded['matrix'])==600
print('OK: 27 SHA-256, 4400 matches, 36 chapters, 35 answers, links, tables, embedded league and matrix.')
