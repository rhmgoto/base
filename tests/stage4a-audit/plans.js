"use strict";
module.exports=({job,k,n,read,dir,dst,coeff})=>{
 const sides=['R','L'],bats=[[3,3],[5,5],[9,4],[5,9],[10,10]],pos9=["initial","near","away","front","back",[1,-1,0,0],[1,1,0,0],[-1,-1,0,0],[-1,1,0,0]];
 const signed=xs=>[0,...xs,...xs.map(i=>-i)];
 const main=signed([75,90,9975,10250,10500]),all=signed([25,50,60,70,75,80,85,90,95,9750,9975,10000,10100,10250,10500,10750,11000,11500,12000]);
 const range=(a,b,h=1)=>Array.from({length:1+Math.floor((b-a)/h)},(_,i)=>a+h*i);
 function seeds(seed,m){return range(1,m).map(()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0)}
 const valid=seeds(792356,240),training=seeds(57133,15);
 const jobs=[];let index=0;
 const add=j=>{if(index++%n===k)jobs.push(j)};
 if(job==='example')for(const r of read(dst+'/plans.json')){
   const {M,P,side,i,pos,ms,metric,coef}=r;
   if(M===5&&P===5&&side==='R'&&metric==='q'&&coef===78&&[0,90,-9975,9975].includes(i))add({M,P,side,i,pos,ms,coef,seed:valid[0]});
 }
 if(job==='probe')for(const i of [0,90,-75,9975,-9975])add({i});
 if(job==='search'){
   for(const [M,P] of bats)for(const side of sides)for(const i of all){
     const major=main.includes(i);
     for(const pos of major?pos9:pos9.slice(0,5))for(const ms of major?range(-255,-65,10):range(-225,-95,10))
       add({M,P,side,i,pos,ms,seed:training[0]});
   }
 }
 if(job==='wide')for(const side of sides)for(const i of main)for(const pos of pos9)for(const ms of range(-405,85,10))add({side,i,pos,ms,seed:training[1]});
 if(job==='repeat'){
   const lane=[0,25,50,75,90,9750,9975,10250,10500,10750,11000,11500,12000];
   const csv=require('fs').readFileSync('docs/stage4/best-final.csv','utf8').trim().split(/\r?\n/);
   if(!csv.shift().startsWith('M,P,side,i,pos,delay,')||csv.length!==250)throw Error('Stage4 reference changed');
   for(const row of csv){
     const [M,P,side,j,pos,ms]=row.split(',').slice(0,6).map((v,i)=>[2,4].includes(i)?v:+v);
     const i=j<=12?lane[j]:-lane[j-12];
     for(const seed of seeds(18031477,48))add({M,P,side,i,pos,ms,seed,run:9,group:'old'});
     if(main.includes(i))for(const seed of valid.slice(0,100))for(const run of [5,9])add({M,P,side,i,pos,ms,seed,run,group:'fresh'});
   }
 }
 if(job==='rank')for(const r of read(dir+'/pool.json')){
   const heavy=main.includes(r.i);
   for(const seed of training.slice(2,heavy?8:5))add({...r,seed,series:heavy?[78,0,40,50,55,60,70]:[78]});
 }
 if(job==='zero')for(const i of main)for(const pos of pos9.slice(0,5))for(const side of sides)for(const ms of [-205,-180,-165,-155,-130])for(const mode of ['zoneTiming','stage4'])add({i,side,pos,ms,mode,coef:0,seed:training[10]});
 if(job==='test'){
   const chosen=read(dst+'/plans.json'),map=new Map();
   for(const r of chosen){
     const {M,P,side,i,coef,metric,pos,ms}=r;
     const heavy=main.includes(i);
     // Evaluate each distinct input once. Attach all policies that prescribe that input.
     const tests=[[coef,'own'+metric]];
     if(heavy&&metric==='q'&&[0,78].includes(coef))for(const z of coeff)tests.push([z,coef?'fixed4':'fixed3']);
     for(const [strength,tag] of tests){
       const key=JSON.stringify([M,P,side,i,pos,ms]);
       if(!map.has(key))map.set(key,{M,P,side,i,pos,ms,policies:{}});
       (map.get(key).policies[strength]??=[]).push(tag);
     }
   }
   for(const {policies,...r} of map.values()){
     const h=main.includes(r.i);
     for(let a=0;a<(h?200:32);a++){
       const tags={};
       for(const [c,group] of Object.entries(policies)){
          const use=group.filter(name=>a<(h?name==='ownq'&&+c===78?200:name.startsWith('fixed')?32:name==='ownq'?40:20:32));
          if(use.length)tags[c]=use;
       }
       const list=Object.keys(tags).map(Number).sort((a,b)=>b-a);
       if(!list.length)break;
       add({...r,seed:valid[a],series:list,tags,rep:a});
     }
   }
 }
 if(job==='robust'){
   const independent=seeds(100495,100);
   for(const r of read(dst+'/plans.json')){
     const {M,P,side,i,pos,ms,metric,coef}=r;
     if(!main.includes(i)||M!==P||![5,10].includes(M))continue;
     const core=[0,90,-90,-9975,9975].includes(i);
     if(metric==='q'){
       if(core)for(const seed of independent)add({M,P,side,i,pos,ms,coef,seed,metric,step:0,axis:'same'});
       if(M===5)for(const axis of ['x','y'])for(const step of [-9,-4.5,4.5,9]){
         const [a,b,c=0,d=0]=Array.isArray(pos)?pos:({initial:[0,0],near:[1,0],away:[-1,0],front:[0,-1],back:[0,1]})[pos];
         for(const seed of independent.slice(0,8))add({M,P,side,i,pos:[a,b,c+(axis==='x'?step:0),d+(axis==='y'?step:0)],ms,coef,seed,metric,step,axis});
       }
     }else if(coef===78&&core){
       for(const step of [-15,0,15])for(const seed of independent.slice(0,step===0?100:30))add({M,P,side,i,pos,ms:ms+step,coef,seed,metric,step,axis:'time'});
     }
   }
 }
 if(job==='tolerance'){
   const focus=[[3,3],[3,8],[3,10],[5,5],[5,7],[5,9],[6,6],[7,5],[7,7],[8,8],[9,4],[10,3],[10,5],[10,10]];
   for(const M of range(1,10))for(const i of all)for(const side of sides)
    for(const pos of pos9.slice(0,5))for(const ms of range(-205,-125,10))add({M,P:5,side,i,pos,ms,seed:training[12],panel:'grid'});
   for(const [M,P] of focus)for(const i of signed([75,9975]))for(const side of sides)
    for(let j=0;j<104;j++)add({M,P,side,i,pos:i>=9750?'near':i<=-9750?'front':'initial',ms:-165+[-75,-50,-30,-10,0,15,30,55][j%8],seed:valid[100+j],panel:'focus'});
 }
 if(job==='abilities'){
   for(const M of range(1,10))for(const P of range(1,10))for(const side of sides){
     const focused=M===5||P===5;
     for(const i of focused?all:signed([75,9975])){
       const major=[0,75,9975].includes(Math.abs(i));
       const pos=i>=9750?'near':i<=-9750?'front':'initial';
       const a=major?(focused?48:16):8;
       for(let j=0;j<a;j++){
         add({M,P,side,i,pos,ms:-165+[-75,-50,-30,-10,0,15,30,55][j%8],seed:valid[j]});
       }
     }
   }
 }
 if(job==='central'){
   for(const [M,P] of bats)for(const side of sides)for(const pos of ['initial','front','back','near'])for(const ms of [-195,-175,-165,-155,-135])for(const seed of valid.slice(0,40))add({M,P,side,pos,ms,seed})
 }
 if(job==='other'){
   for(const i of main)for(const side of sides)for(const method of ['strong','weak','grounder'])for(const run of [2,5,9])for(const seed of valid.slice(0,16))add({i,side,method,run,seed,pos:i>=9750?'near':'initial'});
 }
 if(['window','timing','shift','guess','model','speed'].includes(job)){
   const opt=read(dst+'/plans.json').filter(r=>r.metric==='q');
   const plan=(M,P,side,i)=>opt.find(r=>r.M===M&&r.P===P&&r.side===side&&r.i===i&&r.coef===78);
   const rnd=(j,c)=>{
     let x=(j+127)*917+c*311577;
     for(let b=0;b<5;b++)x=Math.imul(0x45d9f3b,x^(x>>>16))>>>0;
     return (x+.5)/4294967296;
   };
   const normal=(j,c)=>Math.sqrt(-2*Math.log(rnd(j,c)))*Math.cos(2*Math.PI*rnd(j,c+1));
   const shift=(pos,x,y)=>{
     const [a,b,c=0,d=0]=Array.isArray(pos)?pos:({initial:[0,0],near:[1,0],away:[-1,0],front:[0,-1],back:[0,1]})[pos];
     return [a,b,c+x,d+y];
   };
   if(job==='window')for(const r of opt.filter(r=>r.M===5&&r.P===5&&main.includes(r.i))){
     const {M,P,side,i,pos,ms,coef}=r;
     for(const step of range(-30,30,5))for(const seed of valid.slice(0,10))add({M,P,side,i,pos,ms:ms+step,coef,step,seed});
   }
   if(job==='timing'||job==='shift')for(const i of (job==='timing'?all:main))for(const side of sides){
     const {pos,ms}=plan(5,5,side,i);
     if(job==='timing')for(const sd of [0,5,10,15,20,30,45,60,80,-15,-30,115,130]){
       for(let j=0;j<(main.includes(i)?72:12);j++){
         const deltaMs=sd<0?sd:sd>=100?sd-100:sd*normal(j,2);
         add({side,i,pos,ms:ms+deltaMs,seed:valid[j],sd,deltaMs});
       }
     }
     if(job==='shift')for(const axis of ['near','away','front','back'])for(const units of [0,.25,.5,1,1.5,2]){
       if(!units&&axis!=='near')continue;
       for(const seed of valid.slice(0,12))add({side,i,pos:shift(pos,18*units*((axis==='near')-(axis==='away')),18*units*((axis==='back')-(axis==='front'))),ms,axis,units,seed});
     }
   }
   if(job==='guess')for(const side of sides)for(const [l,to,from] of [['A',0,0],['B',-9975,0],['C',9975,0],['D',-9975,-9975],['E',9975,9975],['F',9975,-9975],['G',-9975,9975],['H',0,-9975],['I',0,9975],['J',10250,9975],['K',-10250,-9975]]){
     const {pos,ms}=plan(5,5,side,from);
     for(const sd of [0,15,30,45,60])for(let j=0;j<64;j++)add({side,wait:from,i:to,code:l,sd,pos,ms:ms+sd*normal(j,2),seed:valid[j]});
   }
   if(job==='model')for(const [M,P] of bats)for(const side of sides)for(const i of signed([9975,10250,11000])){
     for(const [level,accuracy,sd,noise] of [['A',100,0,0],['B',80,15,4.5],['C',65,30,9],['D',50,45,9],['E',0,70,5]]){
       for(let j=0;j<(M===5&&P===5?100:20);j++){
         const order=(j*37+17)%100;
         const wrong=[0,-9975,9975].filter(v=>v!==Math.sign(i)*9975);
         const wait=order<accuracy?i:wrong[+(rnd(j,1)>.5)];
         const b=plan(M,P,side,wait);
         const pos=shift(level==='E'?'initial':b.pos,noise*normal(j,5),noise*normal(j,7));
         const ms=(level==='E'?-165:b.ms)+sd*normal(j,2);
         add({M,P,side,i,seed:valid[j],pos,ms,wait:level==='E'?null:wait,level});
       }
     }
   }
   if(job==='speed')for(const side of sides)for(const i of signed([90,9975,10250])){
     const {pos,ms}=plan(5,5,side,i);
     for(const speed of [100,120,130,145,155,160])for(const sd of [0,15,30,45,60])for(let j=0;j<24;j++)
       add({side,i,pos,ms:ms+sd*normal(j,2),seed:valid[j],speed,sd,waitSpeed:speed});
     for(const [waitSpeed,speed] of [[145,100],[145,120],[145,160],[160,110],[100,160]])for(let j=0;j<24;j++)
       add({side,i,pos,ms:ms+30*normal(j,2),seed:valid[j],speed,sd:30,waitSpeed});
     for(const kind of ['slow','special'])for(const curve of [1,-1])for(let j=0;j<32;j++)
       add({side,i,pos,ms:ms+30*normal(j,2),seed:valid[j],kind,speed:0,sd:30,curve});
   }
 }
 return jobs;
};
