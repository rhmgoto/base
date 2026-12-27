from geometry import *
rows=[]
for r in raw('A','example').to_dict('records'):
 a={k:r[k] for k in 'M P i speed pos step side path name gapMs when d s t z firstD entryD rescue label'.split()}
 assert abs(next(p[16] for p in a['path'] if p[0]==0)-a['d'])<.00001
 a['path']=[p for p in a['path'] if min(-25,-a['gapMs']-3)<=p[0]<=max(25,a['when']+3)]
 rows.append(a)
data=json.dumps(rows,ensure_ascii=False,allow_nan=False,separators=(',',':'))
(dst/'contact.html').write_text(Path(__file__).with_name('contact.template').read_text(encoding='utf8').replace('DATA_ROWS',data),encoding='utf8')
save('examples',pd.DataFrame(rows[:11]).drop(columns='path'))
