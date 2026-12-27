"use strict";
const fs=require("fs");
const bats=[[3,3],[5,5],[9,4],[6,7],[5,9],[10,10],[3,10],[10,3],[7,7],[8,8]];
const courses=[0,...[25,50,75,90,9975,10250,10500,11000].flatMap(x=>[-x,x])];
const seeds=(s,n)=>Array.from({length:n},()=>s=(Math.imul(s,1664525)+1013904223)>>>0);
const train=seeds(422910,100),test=seeds(4482110,600);
const prev=JSON.parse(fs.readFileSync("docs/stage4a-audit/plans.json","utf8")).filter(r=>r.metric==="q"&&r.coef===78);
module.exports=({job,k,n,variant,read})=>{
 const plans=job==="verify"?read("docs/stage4b/"+variant+"-plans.json"):[];
 const result=[];let j=0;
 function put(r){if(j++%n===k)result.push(r)}
 if(job==="hold"){
  for(const [M,P] of bats.slice(0,6))for(const side of ['R','L'])for(const seed of seeds(72117801,300))
    put({M,P,side,seed,pos:M<=7?'back':'initial',ms:-165});
  return result;
 }
 if(job==="human"){
  const base=require("../stage4a-audit/plans");
  for(const row of base({job:'model',k:0,n:1,read,dst:"docs/stage4a-audit"}))
    if((row.M===5&&row.P===5)||row.seed%2===0)put({...row,seed:(row.seed^12345)>>>0,kind:"normal"});
  return result;
 }
 if(job==="matrix"){
  for(let M=1;M<=10;M++)for(let P=1;P<=10;P++)for(const side of ['R','L'])for(const i of [0,-75,75,-9975,9975])
   for(let t=0;t<(M===5||P===5?40:8);t++)
    put({M,P,i,side,seed:test[t],pos:i===9975?'near':i===-9975?'front':'initial',ms:-165+[-75,-50,-30,-10,0,15,30,55][t%8]});
  return result;
 }
 for(const [M,P] of bats)for(const side of ['R','L']){
   const core=bats.slice(0,6).some(([m,p])=>m===M&&p===P);
   const add=z=>put({M,P,side,...z});
   if(job==='probe'||job==='pilot'||job==='perfect'||job==='baseline'){
    const N={probe:2,pilot:54,perfect:280,baseline:40}[job];
    const seq=job==='baseline'?seeds(792356,40):job==='perfect'?test:train;
    if(job==='baseline'){
     if(!core||M===6)continue;
     for(const pos of ['initial','front','back','near'])for(const ms of [-195,-175,-165,-155,-135])for(const seed of seq)add({pos,ms,seed});
    }else for(const seed of seq.slice(0,N))add({pos:M<=7?'back':'initial',ms:-165,seed});
   }
   if(job==='time'&&core)for(const step of [0,...[5,10,15,20,25,30,40,50,60].flatMap(v=>[-v,v])])
    for(const seed of test.slice(0,36))add({seed,step,pos:M<=7?'back':'initial',ms:-165+step});
   if(job==='extra'&&M===5&&P===5){
    for(const i of [0,-90,90])for(const method of ['bunt','grounder','weak','strong'])for(const seed of test.slice(0,16))
      for(const ms of [-185,-165,-145])add({method,seed,ms,i});
    for(const i of [0,-9975,9975])for(const speed of [100,120,130,145,155,160])for(const seed of test.slice(0,16))add({i,seed,speed});
    for(const kind of ['special','slow'])for(const curve of [-1,1])for(const seed of test.slice(0,36))add({kind,speed:0,curve,seed});
    for(const dt of [4,8,16,33,48])for(const seed of test.slice(0,12))add({dt,seed});
    for(const i of [-11000,-12000,11000])for(const pos of ['near','away'])for(const seed of test.slice(0,12))add({pos,i,seed,ms:50});
   }
   if(['search','verify'].includes(job))for(const i of courses){
     const r=prev.find(v=>v.i===i&&v.side===side&&v.M===M&&v.P===P);
     const root={pos:r?.pos??(i>90?'near':'initial'),ms:r?.ms??-165};
     if(job==='search'){
       const opts=new Map();
       for(const x of [root,...['initial','front','near','away','back'].map(pos=>({pos,ms:-165})),...[ -20,-10,10,20 ].map(d=>({pos:root.pos,ms:root.ms+d}))])opts.set(JSON.stringify(x),x);
       for(const {pos,ms} of opts.values())for(const seed of train.slice(64,68))add({pos,ms,seed,i});
     }else{
       const pick=plans.find(x=>x.side===side&&x.M===M&&x.P===P&&x.i===i);
       for(const seed of test.slice(280,280+(core?24:10)))add({i,seed,...root,group:'fixed'});
       for(const sd of (M===5&&P===5?[0,15,30,45,60,80]:core?[0,15,30,45]:[0])){
         const num=sd===0?(core?40:12):M===5&&P===5?32:10;
         for(let t=0;t<num;t++){
          const u=(j,c)=>{let x=(j+127)*917+c*311577;for(let b=0;b<5;b++)x=Math.imul(0x45d9f3b,x^(x>>>16))>>>0;return x+.5};
          const err=Math.sqrt(-2*Math.log(u(t,1)/4294967296))*Math.cos(2*Math.PI*u(t,4)/4294967296);
          add({i,seed:test[280+t],pos:pick.pos,ms:pick.ms+sd*err,sd,group:'opt'});
         }
       }
     }
   }
 }
 return result;
};
