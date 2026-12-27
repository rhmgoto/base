from stats5 import *
import re
data=dict(geometry=json.loads((out/'geometry.json').read_text(encoding='utf8')))
for name,keys in {
    'best':'i nq q v sw settled hit_settled hit_sw hr_sw tb_sw',
    'best-directions':'i side band settled hit',
    'best-points':'i side M P mark catch field tr mapX mapY fx fy seed launch v',
    'best-quality':'bin nq settled hit_settled tb_settled',
    'best-angles':'vb la settled hit_settled',
    'policies':'coef policy i sw hit_sw ok70_sw ok60_sw ok75_sw ok80_sw',
    'league':'coef series games ab bat slg runs hrGame',
    'matrix':'M P sw settled tb_sw hit_sw ok70_sw hr_sw contact_sw hit_settled tb_settled hr_settled v liner_fair fly_fair',
    'power-key':'P fair grounder_fair liner_fair fly_fair hr_settled',
    'timing':'i sd sw hit_sw ok70_sw tb_sw pitch hit',
    'guess':'i sd wait sw hit_sw tb_sw ok70_sw code',
    'mastery':'i pitch nq z zp relief q',
    'scan-time':'i pos ms sw ok70_sw ok60_sw',
    'speed':'speed sd sw pitch hit ok70 tb',
    'future':'limit group n full active near mean'
}.items():
    a=load(name)[keys.split()]
    if name=='timing':a=a[(a.sd>=0)&(a.sd<100)&a.i.isin(major)]
    if name=='guess':a=a[a.code<='I']
    if name in ('best','mastery'):a=a.assign(order=a.i.map(lambda i:np.sign(i)*(abs(i)/100*47.757 if abs(i)<100 else 52.339313+(abs(i)-10000)*.018))).sort_values('order')
    if name=='speed':
        for k in ['hit','ok70','tb']:a[k+'_pitch']=a[k]/a.pitch
    data[name]=json.loads(a.to_json(orient='records',double_precision=7))
s=Path(__file__).with_name('view.html').read_text(encoding='utf8')
html=s.replace('__DATA__',json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('</','<\\/'))
assert '__DATA__' not in html and len(data['best-points'])==int(load('best').query('i in [0,90,-90,9975,-9975]').settled.sum())
(out/'index.html').write_text(html,encoding='utf8')
print(len(html),'chars')
