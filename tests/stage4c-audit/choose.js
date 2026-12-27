'use strict';
const fs=require('fs');
for(const name of ['A','C','D1','D235','D335','E']){
 const g=new Map();
 for(const line of fs.readFileSync('backups/stage4c-audit/'+name+'-search-0.jsonl','utf8').trim().split('\n')){
  const {M,P,side,i,pos,ms,q,outcome,foul}=JSON.parse(line);
  const id=[M,P,side,i].join(),key=JSON.stringify([pos,ms]);
  if(!g.has(id))g.set(id,new Map());
  const h=g.get(id);
  if(!h.has(key))h.set(key,{M,P,side,i,pos,ms,score:0,n:0});
  const a=h.get(key);
  a.n++;
  if(!foul)a.score+=(q??0)+.12*({single:1,double:2,triple:3,homer:4}[outcome]||0);
 }
 const best=[...g.values()].map(h=>[...h.values()].sort((a,b)=>b.score-a.score)[0]);
 if(best.length!==340||best.some(x=>x.n!==2))throw Error('incomplete');
 fs.writeFileSync('docs/stage4c-audit/'+name+'-best.json',JSON.stringify(best));
}
