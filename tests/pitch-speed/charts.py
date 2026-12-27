from pathlib import Path
import csv,json
dst=Path('docs/pitch-speed')
def read(name):
 with (dst/(name+'.csv')).open(encoding='utf-8-sig') as f:return list(csv.DictReader(f))
def num(s):
 try:return float(s)
 except:return s
def rows(name):return [{k:num(v) for k,v in row.items()} for row in read(name)]
data={k:rows(k) for k in ['reference','samples','batting-speed','cpu']}
data['traces']=[r for r in rows('shape-trajectory') if r['clock']=='progress' and r['control'] in ['none','shortR','maxL','reverse','fastL']]
page=Path(__file__).with_name('charts.template').read_text(encoding='utf8')
(dst/'index.html').write_text(page.replace('TABLE_DATA',json.dumps(data,separators=(',',':'))),encoding='utf8')
