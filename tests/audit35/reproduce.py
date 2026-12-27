"""Run from the project root. Requires Node.js, Git, Python, pandas and NumPy."""
from pathlib import Path
from subprocess import run
import sys

root=Path(__file__).resolve().parents[2]
work=Path('tests/audit35')
def call(*args):
    print(' '.join(map(str,args)),flush=True)
    run(list(map(str,args)),cwd=root,check=True)
def grid(*args):call('node',work/'grid.js',*args)
def games(*args):call('node',work/'games.js',*args)
def build(name,*args):call(sys.executable,work/(name+'.py'),*args)
def regress(label):
    suites=[['node','tests/batting-analyzer.js'],['node','tests/sweet-spot.js','1600'],
        ['node','tests/zone-timing.js','32'],['powershell','-ExecutionPolicy','Bypass','-File','tests/run-smoke.ps1']]
    for i,cmd in enumerate(suites):
        print(label,*cmd,flush=True)
        log=root/'backups/audit35'/('rerun-'+label+str(i)+'.log')
        with log.open('wb') as f:run(cmd,cwd=root,check=True,stdout=f)
        if label=='after':
            assert log.read_bytes()==log.with_name('rerun-before'+str(i)+'.log').read_bytes(),cmd

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tables-only',action='store_true',help='Use existing complete audit35 JSONL files')
    opt=parser.parse_args()
    if not opt.tables_only:
        games('pre',3)
        regress('before')
        for name,stops in [('dir',[0,6,12]),('speed',[0,4]),('ability',[0,50,100]),
                           ('course',[0,2,4,5]),('edge',[0,3,5]),('noise',[0,64]),('pace',[0,48]),
                           ('pitch',[0,56]),('runner',[0,300]),('power',[0,600]),('target',[0,48])]:
            for j,k in zip(stops,stops[1:]):grid(name,j,k)
        for mode in ['base','d50','d0','rescue','t30','t45','t60','t80','liftOnly']:
            grid('virtual',0,6,mode)
        for i in range(4):games('live'+str(i),80,i*80)
        for mode in ['d50','d0','rescue']:
            games(mode,60,0,mode)
            games(mode+'more',260,60,mode)
        games('types',140,0,'types')
        games('cpuPace',56,0,'pace')
        for i in (0,96):games('policy'+str(i),96,i,'policy')
        games('post',3)
        regress('after')
    call('node',work/'parity.js')
    build('stats','cpu')
    build('measure')
    if not opt.tables_only:grid('verify')
    for name in ['extra','checks','viewer','report']:build(name)

