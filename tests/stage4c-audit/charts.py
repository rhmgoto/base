from tables import *
def data(k):
 x=load(k)
 if k=='league':x=x[x.job.eq('games')]
 if k=='timing':x=x.groupby(['methodID','step'],as_index=False)[['hitSw','tbSw','homerSw','strongSw']].mean()
 if k=='course':x=x[x.group.eq('fixed')]
 if k=='fixed-score':x=x[x.q.notna()].sort_values('d')
 if k=='correlations':x=x[x.stratum.eq('all')]
 return x.to_json(orient='records',double_precision=6,force_ascii=False)
files='depth-hist geometry-M geometry-speed geometry-i physics correlations scatter fixed-score virtual paths pilot depth hold matrix realistic-part realistic-graze course timing league'.split()
out=Path(__file__).with_name('index.template').read_text(encoding='utf8').replace('DATA_TABLES','{'+','.join('"'+k+'":'+data(k) for k in files)+'}')
(dst/'index.html').write_text(out,encoding='utf8')
