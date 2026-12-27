import json,csv
from pathlib import Path
out=Path('docs/stage4d36')
data={'plot':json.loads((out/'plot.json').read_text(encoding='utf8'))}
for k,cols in {
 'flights':'v speed flight estimate ideal lead kind','calls':'v i strike n','width':'v speed i releaseOffset contact normal core hitAge',
 'human':'v model strikeMiss normal saved fairSw hs hardSw weakSw foulSw late q',
 'aligned':'v i e q miss','aligned-cuts':'v group key q direction','cross-cuts':'v group key q fairSw hs',
 'meet':'v M hs','stress':'v policy parkId hs','totals':'variant series bat slg hr runs ofRate',
 'league':'variant job bat slg hr runs ofRate'
}.items():
 with (out/(k+'.csv')).open(encoding='utf-8-sig') as f:
  data[k]=[{c:r[c] for c in cols.split()} for r in csv.DictReader(f)
    if (k not in ('aligned-cuts','cross-cuts') or r['group'] in ('zone','route','e')) and (k!='flights' or r['kind']=='normal')]
page=Path('tests/stage4d36/report.html').read_text(encoding='utf8')
(out/'index.html').write_text(page.replace('/*DATA*/',json.dumps(data,separators=(',',':'),ensure_ascii=False)),encoding='utf8')
