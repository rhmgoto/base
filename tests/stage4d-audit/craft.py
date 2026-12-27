from league import *
save('craft',[dict(method=v,**season(pd.DataFrame(rows('craft',v)))) for v in ['A','E2b']])
