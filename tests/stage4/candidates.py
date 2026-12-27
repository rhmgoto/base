from metrics import *
def more():
    a=inputs('base','out');data=[]
    for s in ['base','B','C','D','E','F','final']:
        x=inputs(s,'out')
        assert len(x)==3510
        paired(a,x)
        for i,y in x.groupby('i'):
            t=y[y.fair & y.q.ge(.7)]
            ms=t[['M','P','side','delay']].drop_duplicates().shape[0]*10/10
            data.append(dict(stage=s,i=i,qms=ms,**agg(y)))
    save('outside',pd.DataFrame(data))
    rows=[]
    for s in ['base','final']:
        g=read(s,'check');assert len(g)==100 and g.i.min()==320
        rows.append(dict(stage=s,**match(g)))
    print(save('additional',pd.DataFrame(rows))[['stage','bat','slg','hr','runs']])
    # Per-contact checks, including fair balls only for flight statistics.
    result=[]
    for s in ['base','final']:
        x=inputs(s,'scan')
        for i in [0,3,15,6,18,7,19,8,20,10,22,12,24]:
            y=x[x.i.eq(i)&x.t.ge(.9)&x.s.eq(1)]
            if not len(y):continue
            result.append(dict(stage=s,i=i,cap=(y.total-(.26+y.z+y.get('relief',0))).abs().lt(1e-8).mean(),
                q70fair=(y.q.ge(.70)&y.fair).sum(),q40=y.q.lt(.4).sum(),**agg(y)))
        if s=='base':prev=x
        else:
            paired(prev,x)
            assert prev.loc[prev.i.eq(0),['q','v','dist','launch','outcome']].equals(x.loc[x.i.eq(0),['q','v','dist','launch','outcome']])
            print('identical 3840 center inputs')
    save('precise',pd.DataFrame(result))
if __name__=='__main__':more()

