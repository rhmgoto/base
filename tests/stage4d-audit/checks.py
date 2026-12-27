from data import *
import hashlib,collections
ref=prep('outside','A')
x=[]
for v in variants('outside'):
 y=prep('outside',v);same(ref,y);x.append(y)
save('outside',agg(pd.concat(x),'variant i'))
def h(s):return hashlib.sha256(Path(s).read_bytes()).hexdigest().upper()
r=pd.read_csv(out/'hashes.csv')
assert (r.file.map(h)==r.Hash).all()
print('Unchanged files',len(r))
expected=dict(base=21080,repeat=13000,fine=6820,native=162,train=29070,refine=18360,screen=1176,path=1440,noise=2600,take=26,speed=2016,main=5832,human=3960,error=12240,extra=3960,flight=13000,detail=6820,scatter=2600,outside=1152)
summary=[]
times=collections.defaultdict(int)
for line in (raw/'times.log').read_text().splitlines():
 job,v,i,n,exitcode,s=line.split()
 if exitcode=='0':times[job,v]+=int(s)
for job,n in {**expected,'exact':320,'prior':320,'verifyFresh':320,'games':320,'aligned':320,'fresh':320,'small':20,'roster':120,'craft':20}.items():
 for v in variants(job):
  count=sum(sum(1 for l in f.open('rb')) for f in raw.glob(job+'-'+v+'-*.jsonl'))
  assert count==n,(job,v,count,n)
  summary.append(dict(job=job,variant=v,n=count,unit='pitch' if job in expected else 'game',workerSeconds=times[job,v]))
t=save('inventory',summary)
print(t.groupby('unit').n.sum())
for job in ['main','error','human','extra','speed']:
 a=pd.read_csv(out/(job+'-all.csv'))
 assert a.open.sum()==0
print('Primary trials settled')
assert pd.read_csv(out/'flight.csv').N.sum()==13000
assert len(pd.read_csv(out/'identity.csv'))==320
for k in ['timing','flight','detail','effects','path','screen','outside']:
 data=pd.read_csv(out/(k+'.csv'))
 assert (data.sw==data.fair+data.foul+data.miss).all()
 assert (data.fair==data.middle+data.pull+data.push).all()
print('Denominators verified')
