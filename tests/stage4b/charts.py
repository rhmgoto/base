import pandas as pd,json
from pathlib import Path
d=Path("docs/stage4b")
f=Path(__file__).with_name("view.html")
data={}
for v in ['A','B','C','D','D16']:
 def load(k):return pd.read_csv(d/(v+'-'+k+'.csv'))
 def compact(k,cols):return json.loads(load(k)[cols.split()].to_json(orient="records",double_precision=4))
 data[v]=dict(
   pts=json.loads(load('points')['M P side q v launch tr'.split()].to_json(orient='values',double_precision=3)),
   spray=json.loads(load('spray')['M P side i tr catch lx ly fx fy'.split()].to_json(orient='values',double_precision=1)),
   quality=compact("verify-quality","bin sw launch flyOut_settled hit_sw tb_sw"),
   matrix=compact("matrix","M P launch v dist hit_sw tb_sw liner_settled"),
   time=compact("time","M P step hit_sw tb_sw fly_settled"),
   bat=compact("perfect","M P hit_sw tb_sw hr_sw launch v fly_settled liner_settled grounder_settled skyOut_settled"),
   cpu=compact("games","bat slg ops hrGame runs fly liner ground")[0])
def js(k):return json.loads(Path(k+'.json').read_text(encoding='utf8'))
payload=json.dumps([data,js('docs/stage4b/traces'),js('docs/stage4a-audit/geometry')],ensure_ascii=False,separators=(',',':'))
(d/'index.html').write_text(f.read_text(encoding="utf8").replace('/*DATA*/',payload),encoding="utf8")
