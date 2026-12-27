'use strict';
const fs=require('fs'),{seed,pm}=require('../stage4d-audit/plans');
const types=[[2,2],[3,3],[5,5],[6,7],[8,4],[10,4],[5,9],[10,10]];
const lanes=[-10250,-9975,-75,-25,0,25,75,9975,10250];
const swing=[-30,0,30];
const range=[0,...pm([5,10,12,15,20,20.8,21,25,30,35,40,45,50,55,60,65,70,75,80])];
module.exports=(job,v)=>{
 let state=461713;
 const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
 const norm=()=>Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
 const pick=pool=>pool[Math.floor(random()*pool.length)];
 const rows=[],add=(r,n=1,k=314159)=>{for(let j=0;j<n;j++)rows.push({...r,seed:seed(k,j)})};
 const repeat=(e,n,k,side='R')=>add({repeat:1,allFlight:1,e,side},n,k);
 // Freeze after screen (48 seeds each). Reuse identical inputs across variants.
 if(job==='danger')for(const e of [-40,-35,-30,-25,25,30,50])repeat(e,1000,28432641);
 if(job==='context')for(const aim of [-35,-25,25,30,50])for(let j=0;j<500;j++){
   const [M,P]=pick(types),side=pick(['L','R']),i=pick(lanes),kind=pick(['normal','slow','fast','special']);
   const sigma=pick([0,15,30]),speed=pick([120,145,160]),pos=pick(['initial',i<0?'away':'near']);
   add({aim,M,P,i,pos,side,kind,curve:pick([-1,0,1]),speed,e:aim+sigma*norm(),sigma},1,Math.floor(random()*2**32))
 }
 if(job==='terrain')for(const parkId of ['fireworks','aozora','shiokaze'])for(const club of ['dodgers','samurai','tigers'])for(const e of [-30,25,50])add({parkId,club,e},64,5930147);
 if(job==='real')for(const player of ['otani','judge','suzuki','freeman'])for(const e of swing)for(const i of [-75,0,75])add({player,i,e},28,3243097);
 if(job==='fine')for(let j=-80;j<=80;j++)repeat(j,10,374738);
 if(job==='probe')for(const e of swing)repeat(e,3,643);
 if(job==='solo'||job==='factor') {
   for(const e of swing)repeat(e,72,870305);
   for(const i of [-9975,-75,75,9975])for(const pos of ['initial','near','away'])for(const e of swing)add({e,i,pos},3,50277);
 }
 if(job==='screen')for(const e of range)repeat(e,48,2773029);
 if(job==='flag'){
   for(const [parkId,club,e] of [['fireworks','dodgers',25],['fireworks','samurai',25],['shiokaze','samurai',25],['shiokaze','tigers',-30]])add({parkId,club,e,caseId:parkId+'-'+club},1000,1660050);
   for(const player of ['judge','freeman','otani'])for(const i of [-75,0,75])add({player,e:player==='otani'?-30:30,i,caseId:player},334,5223552);
 }
 if(job==='velocity')for(const [kind,speed] of [['slow',92],['normal',110],['normal',145],['fast',155],['fast',165],['special',164]])for(const e of swing)for(const side of ['R','L'])add({kind,speed,e,side},80,793837);
 if(job==='mirror')for(const side of ['R','L'])for(const e of swing)for(let j=0;j<1000;j++){
   const [M,P]=types[j%types.length],i=lanes[j%9];
   add({M,P,side,e,i,pos:j%16<8?'initial':i<0?'away':'near'},1,seed(34514399,j))
 }
 if(job==='lanes')for(const side of ['R','L'])for(const e of [-65,-50,-25,0,25,50,65])for(const method of ['grounder','strong'])add({method,side,e,repeat:1,allFlight:1},160,55949243);
 if(job==='key')for(const e of swing)repeat(e,1000,770674);
 if(job==='risk'){
   const best={R0:25,R1:-40,R2:-40,R3:-35,R4:-35,R5:-25,R6:-30,R7:-35,R8:25,R9:-30,R10:-30,R11:-35};
   for(const e of new Set([best[v],25]))repeat(e,1000,28432641);
 }
 if(job==='pitch')for(const e of range)repeat(e,swing.includes(e)?1000:[10,20,40,50].includes(Math.abs(e))?300:80,770674);
 if(job==='match')for(const [M,P] of types)for(const i of lanes)for(const side of ['R','L'])for(const e of swing)for(const pos of ['initial',i<0?'away':'near'])add({M,P,i,side,e,pos},4,4536174);
 if(job==='human')return require('../stage4d-audit/plans')('human');
 if(job==='pace')return require('../stage4d-audit/plans')('speed');
 if(job==='fps')for(const frame of ['30','60','120','actual','drop','vary'])for(const aim of [-50,-25,0,25,50])for(let j=0;j<60;j++){
   add({frame,aim,e:aim,phase:random(),fps:Number(frame)||60,native:+(frame==='actual'),dt:frame==='actual'?1000/60:5},1,Math.floor(random()*2**32))
 }
 if(job==='errors')for(const sigma of [0,5,10,15,20,30,40,60,80])for(const aim of [-50,-25,0,25,50])for(let j=0;j<80;j++)add({aim,e:aim+sigma*norm(),sigma},1,Math.floor(random()*2**32));
 if(job==='labels')for(const [M,P] of types)for(const method of ['strong','weak','grounder','bunt'])for(const side of ['R','L'])for(const e of [0,...pm([20,40,80])])for(const i of [-75,0,75])add({method,M,P,e,i,side},1,39001);
 return rows;
};
Object.assign(module.exports,{types,lanes,range});
