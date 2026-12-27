const fs=require('fs'),dir='backups/stage4b/';
for(const v of process.argv.slice(2)){
 const by=new Map();
 for(let j=0;j<2;j++){
  for(const line of fs.readFileSync(dir+v+'-search'+j+'.jsonl','utf8').trim().split('\n')){
   const r=JSON.parse(line),{M,P,side,i,pos,ms}=r;
   const id=[M,P,side,i].join('/'),key=JSON.stringify([pos,ms]);
   if(!by.has(id))by.set(id,new Map());
   const g=by.get(id),a=g.get(key)||{M,P,side,i,pos,ms,score:0,n:0};
   a.n++;a.score+=(r.foul?0:r.q||0)+.12*({single:1,double:2,triple:3,homer:4}[r.outcome]||0);
   g.set(key,a);
  }
 }
 const plans=[...by.values()].map(g=>[...g.values()].sort((a,b)=>b.score-a.score)[0]);
 if(plans.length!==340||plans.some(p=>p.n!==4))throw Error(v);
 fs.writeFileSync('docs/stage4b/'+v+'-plans.json',JSON.stringify(plans));
}
