'use strict';
const types=[[3,3],[5,5],[9,4],[6,7],[5,9],[10,10],[3,10],[10,3],[7,7],[8,8]];
const pm=xs=>xs.flatMap(x=>[-x,x]);
const lanes=[0,...pm([25,50,75,90,9975,10250,10500,11000])];
const times=[0,...pm([5,10,15,20,25,30,35,40,45,50,60,70,80,90,100])];
const key=[0,...pm([10,20,25,30,40,50])];
const seed=(base,n)=>((Math.imul(n+1,2654435761)+base)>>>0);
const positions=['initial','near','away','back','front'];
module.exports=job=>{
 const rows=[],push=(data,n=1,start=201810)=>{for(let j=0;j<n;j++)rows.push({...data,seed:seed(start,j)})};
 if(job==='base')for(const [M,P] of types)for(const i of lanes)for(const side of ['R','L'])for(const e of times)push({M,P,i,side,e},2);
 if(job==='repeat')for(const e of key)push({e,repeat:1},1000,770674);
 if(job==='fine')for(const sign of [-1,1])for(let k=10;k<=40;k++)push({e:sign*k,repeat:1},110,1048312);
 if(job==='native')for(const dt of [5,1000/60])for(let e=-40;e<=40;e++)push({e,native:1,dt});
 if(job==='train')for(const [M,P] of types.slice(0,6))for(const i of lanes)for(const pos of positions)for(const e of [0,...pm([10,20,22,25,30,35,40,50,60])])push({M,P,i,pos,e},3,63190);
 if(job==='screen')for(const [M,P] of types.slice(0,6))for(const i of pm([50,75,90,9975,10250,10500,11000]))for(const k of [0,20,25,30,35,45,-25])for(const pos of ['initial',i<0?'away':'near'])push({M,P,i,e:k*Math.sign(i),pos},1,64122);
 if(job==='noise')for(const e of key)for(const side of ['R','L'])push({e,side,repeat:1},100,944456);
 if(job==='refine')for(const [M,P] of types.slice(0,6))for(const i of lanes)for(const y of [-.65,0,.65])for(const x of (i<0?[-1,-.55]:i>0?[.55,1]:[-.5,.5]))for(const e of [0,...pm([15,22,25,30,35,40,50])])push({M,P,i,pos:[x,y,0,0],e},2,8761930);
 if(job==='path')for(const [M,P] of types.slice(0,6))for(const i of pm([50,75,90,9975]))for(const k of [20,25,30,35,45])push({M,P,i,e:k*Math.sign(i),pos:i<0?'away':'near'},6,489333);
 if(job==='take')for(const i of [0,...pm([90,9975,10000,10250,10500,11000])])for(const side of ['R','L'])push({i,side,take:true,e:0});
 if(job==='speed')for(const mph of [100,120,130,145,150,155,160]){
  const k={fast:mph,slow:Math.round(.73*mph),normal:Math.round(.87*mph),special:Math.round(1.1*mph)};
  const pairs=['fast fast','slow fast','fast slow','special normal','normal special','normal normal','slow slow','special special','normal normal 1','normal normal -1','normal normal 0 1','normal normal 0 -1'];
  for(const pair of pairs){
    const [kind,guess,acc,curve]=pair.split(' ');
    for(const i of [-75,0,75])for(const P of [5,9])push({e:Math.sign(i)*25,mph,P,i,kind,speed:k[kind],guess,expected:k[guess],acc:+acc||0,curve:+curve||0,pos:i>0?'near':i<0?'away':'initial',pair},4,99901);
  }
 }
 if(['main','error','human','extra'].includes(job)){
   const ts=require('../../docs/stage4d-audit/targets.json');
   let state=job==='extra'?2111056:job==='error'?642400:8915;
   const rand=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
   const gauss=()=>Math.sqrt(-2*Math.log(1-rand()))*Math.cos(2*Math.PI*rand());
   const arg=p=>Array.isArray(p)?p:({initial:[0,0],away:[-1,0],near:[1,0],back:[0,1],front:[0,-1]})[p];
   if(job==='main')for(const [M,P] of types.slice(0,6))for(const i of [0,...pm([75,90,9975,10250,10500,11000])])for(const side of ['R','L'])for(const e of [0,...pm([20,25,30,40])]){
     const pos=i===0?'initial':i>0?'near':'away';
     push({M,P,i,side,e,pos},Math.abs(i)>10000?2:6,942021);
   }
   if(job==='error')for(const {M,P,i,aim,e,pos} of ts)for(const sigma of [0,5,10,15,20,30,45,60])for(let j=0;j<5;j++)
    push({M,P,i,aim,pos,e:e+sigma*gauss(),target:e,sigma,side:j%2?'L':'R'},1,Math.floor(rand()*2**32));
   if(job==='human'||job==='extra')for(const {M,P,i,aim} of ts.filter(x=>Math.abs(x.i)<10000))for(const [model,rate,sd,loc] of [['A',1,0,0],['B',.8,15,3],['C',.65,30,8],['D',.5,45,8],['E',0,70,0]])for(let j=0;j<4;j++){
     const pool=lanes.filter(l=>Math.abs(l)<10000&&l!==i);
     const assumed=model==='E'?0:rand()<rate?i:pool[Math.floor(rand()*pool.length)];
     const x=ts.find(t=>t.M===M&&t.P===P&&t.aim===aim&&t.i===assumed);
     const [px,py]=model==='E'?[0,0]:arg(x.pos);
     push({model,M,P,i,aim,assumed,pos:[px,py,gauss()*loc,gauss()*loc],e:(model==='E'?aim*25:x.e)+gauss()*sd,side:j%2?'L':'R'},1,Math.floor(rand()*2**32));
   }
 }
 if(job==='flight')for(const e of key)push({e,repeat:1,allFlight:1},1000,770674);
 if(job==='scatter')for(const e of key)for(const side of ['R','L'])push({side,e,repeat:1,allFlight:1},100,944456);
 if(job==='detail')for(const sign of [-1,1])for(let k=10;k<=40;k++)push({e:sign*k,repeat:1,allFlight:1},110,1048312);
 if(job==='outside')for(const [M,P] of types.slice(0,6))for(const i of [-10250,-9975,9975,10250])for(const side of ['R','L'])push({M,P,i,side,e:Math.sign(i)*30,pos:i<0?'away':'near'},24,5294087);
 return rows;
};
Object.assign(module.exports,{types,lanes,times,key,seed,positions,pm});
