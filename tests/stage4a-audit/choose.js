"use strict";
const fs=require("fs"),assert=require("assert");
const dir='backups/stage4a-audit/',dst='docs/stage4a-audit/';
const id=r=>[r.side,r.M,r.P,r.i].join('/'),key=r=>JSON.stringify([r.pos,r.ms]);
function each(job,fn){
 for(const f of fs.readdirSync(dir).filter(f=>f.match(new RegExp('^'+job+'[0-9]+[.]jsonl$'))).sort()){
   for(const line of fs.readFileSync(dir+f,'utf8').trim().split('\n'))fn(JSON.parse(line));
 }
}
const main=[0,75,90,9975,10250,10500];
const tb=r=>({single:1,double:2,triple:3,homer:4}[r.outcome]||0);
const quality=r=>r.foul?0:r.q||0;
const get=({M,P,i,side,ms,pos})=>({M,P,i,side,ms,pos});
if(process.argv[2]==='pool'){
 const groups=new Map();
 each('search',r=>{
   const g=id(r);
   if(!groups.has(g))groups.set(g,[]);
   groups.get(g).push({...get(r),q:quality(r),h:tb(r),z:r.z,t:r.t,d:r.d});
 });
 assert.equal(groups.size,390);
 const short=[];
 for(const rows of groups.values()){
   const major=main.includes(Math.abs(rows[0].i));
   const candidates=new Map(),add=r=>candidates.set(key(r),get(r));
   for(const score of [r=>r.q,r=>r.z*r.t*r.d||0,r=>r.h+.2*r.q]){
     const distinct=new Set();
     for(const r of rows.slice().sort((a,b)=>score(b)-score(a)||Math.abs(a.ms+165)-Math.abs(b.ms+165))){
       if(distinct.has(String(r.pos)))continue;
       distinct.add(String(r.pos));add(r);
       if(distinct.size>=(major?2:1))break;
     }
   }
   const best=[...candidates.values()][0];
   for(const delta of [-5,5])add({...best,ms:best.ms+delta});
   if(major){
     for(const [x,y] of [[-12,0],[12,0],[0,12],[0,-12]]){
       const pos=Array.isArray(best.pos)?best.pos:({initial:[0,0],front:[0,-1],back:[0,1],near:[1,0],away:[-1,0]})[best.pos];
       if(pos[0]*x>0||pos[1]*y>0)continue;
       add({...best,pos:[...pos.slice(0,2),x,y]});
     }
   }
   short.push(...candidates.values());
 }
 fs.writeFileSync(dir+'pool.json',JSON.stringify(short));console.log('pool',short.length);
}else{
 const groups=new Map();
 each('rank',r=>{
   for(const coef of r.copies??[r.coef]){
     const g=id(r)+'/'+coef;
     if(!groups.has(g))groups.set(g,new Map());
     const m=groups.get(g),a=m.get(key(r))||{...get(r),coef,q:0,h:0,tb:0,n:0};
     a.q+=quality(r);a.h+=+(tb(r)>0);a.tb+=tb(r);a.n++;m.set(key(r),a);
   }
 });
 const chosen=[];
 for(const m of groups.values()){
   const rows=[...m.values()];
   for(const metric of ['q','h','tb']){
     const a=rows.slice().sort((a,b)=>b[metric]/b.n-a[metric]/a.n||b.q/b.n-a.q/a.n)[0];
     if(!main.includes(Math.abs(a.i))&&metric!=='q')continue;
     chosen.push({...a,metric});
   }
 }
 console.log('plans',chosen.length);
 assert.equal(chosen.length,2590);
 fs.writeFileSync(dst+'plans.json',JSON.stringify(chosen));
}

