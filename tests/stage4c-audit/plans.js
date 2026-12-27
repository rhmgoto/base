'use strict';
const types=[[3,3],[5,5],[9,4],[6,7],[5,9],[10,10],[3,10],[10,3],[7,7],[8,8]];
const lanes=[0,...[25,50,75,90,9975,10250,10500,11000].flatMap(x=>[-x,x])];
const times=[0,...[5,10,15,20,25,30,40,50,60].flatMap(x=>[-x,x])];
const speeds=[90,100,110,120,130,140,145,150,155,160],positions=['initial','near','away','front','back'];
const seeds=(s,n)=>Array.from({length:n},()=>s=(Math.imul(s,1664525)+1013904223)>>>0);
const plans=require('../../docs/stage4b/D16-plans.json');
module.exports=(job,variant)=>{
 const set=[],train=seeds(963111,100),held=seeds(72117801,300),test=seeds(927100,500),more=Array.from({length:500},(_,i)=>(26711111+Math.imul(2654435761,i))>>>0);
 const pick=j=>set.push({M:5,P:5,i:0,side:'R',pos:'initial',ms:-165,dt:5,speed:145,seed:train[0],...j});
 if(job==='geo'){
   for(const M of [1,3,5,6,7,8,9,10])for(const i of lanes)for(const pos of positions)for(const step of times)pick({M,i,pos,step,ms:-165+step});
   for(const M of [2,4])for(const i of lanes)for(const pos of positions)for(const step of times)pick({M,i,pos,step,ms:-165+step});
   for(const speed of speeds)if(speed!==145)for(const pos of positions)for(const step of times)pick({speed,pos,step,ms:-165+step});
   for(const i of [0,-75,75,-9975,9975])for(const P of [1,3,7,9,10])for(const pos of positions)for(const step of times)pick({P,i,pos,step,ms:-165+step});
   for(const M of [3,5,9])for(const i of lanes)for(const pos of positions)for(const step of times)pick({M,i,pos,step,ms:-165+step,side:'L'});
 }
 if(job==='clock'){
   for(const dt of [1,2,4,5,8,10,16,1000/60,20,33,48])for(const speed of [100,145,160])for(const side of ['L','R'])
    for(const i of [0,-90,90])for(const step of [0,15,-15,30,-30])for(const seed of train.slice(0,3))pick({speed,side,i,seed,dt,step,ms:-165+step});
   for(const seed of seeds(4482110,12))for(const side of ['L','R'])for(const dt of [5,1000/60,48])pick({seed,side,dt,repro:1});
 }
 if(job==='coarse')for(const seed of more.slice(200,400))pick({dt:48,seed});
 if(job==='control')for(const method of ['bunt','grounder','weak','strong'])for(const side of ['L','R'])for(const seed of more.slice(200,240))pick({method,seed,side});
 if(job==='fine'){
   for(const M of [3,5,9])for(const i of [0,-90,90])for(const dx of [-5,0,5])for(const dy of [-5,0,5])
    for(let step=-35;step<=35;step++)pick({M,i,dx,dy,step,ms:-165+step,dt:1});
 }
 if(job==='frame'){
   for(const side of ['L','R'])for(const speed of [100,145,160])for(const i of [0,-90,90])for(const fps of [30,60,120,144,240,20])pick({side,speed,i,fps,dt:1000/60});
 }
 for(const [idx,[M,P]] of types.entries())for(const side of ['R','L']){
  const add=x=>pick({M,P,side,...x}),pos=M<=7?'back':'initial';
  if(job==='hold'&&idx<6)for(const seed of held)add({pos,seed});
  if(job==='fresh'&&idx<6)for(const seed of more.slice(0,160))add({pos,seed});
  if(job==='paths'||job==='pilot'||job==='virtual'){
    if(idx>=6)continue;
    for(const i of [0,-75,75,-9975,9975,-10500,10500]){
      const x=plans.find(r=>r.M===M&&r.P===P&&r.i===i&&r.side===side);
      const scenarios=[[x.pos,x.ms],['initial',-185],['back',-140]];
      if(i===0)scenarios.push([pos,-165],[pos,-190],[pos,-135]);
      for(const [p,ms] of scenarios)for(const seed of train.slice(4,job==='virtual'?7:job==='pilot'?6:8))add({i,pos:p,ms,seed});
    }
  }
  if(job==='search'||job==='check'){
   const best=job==='check'?require('../../docs/stage4c-audit/'+variant+'-best.json'):null;
   for(const i of lanes){
    const find=r=>r.M===M&&r.P===P&&r.i===i&&r.side===side;
    const x=plans.find(find);
    if(job==='search'){
      const opts=new Map();
      for(const [p,ms] of [[x.pos,x.ms],...positions.map(p=>[p,-165]),...[5,-5,15,-15].map(u=>[x.pos,x.ms+u])])opts.set(p+ms,[p,ms]);
      for(const [pos,ms] of opts.values())for(const seed of train.slice(20,22))add({i,pos,ms,seed});
    }else{
      const y=best.find(find);
      for(const group of ['fixed','opt','15','30','45','wrong']){
       const z=group==='fixed'?x:group==='wrong'?best.find(r=>r.M===M&&r.P===P&&r.side===side&&r.i===(i?-i:90)):y;
       const count=group==='fixed'||group==='opt'?(idx<6?12:4):idx<6?5:2;
       for(let k=0;k<count;k++){
        const u=test[60+k+(i+11000)%79]/4294967296,w=test[220+k+Math.abs(i)%97]/4294967296;
        const error=Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*w);
        add({seed:more[410+k],i,group,pos:z.pos,ms:z.ms+(Number(group)||0)*error});
       }
      }
    }
   }
  }
  if(job==='sweep'&&idx<6){
    for(const step of times)for(const seed of test.slice(30,42))add({step,pos,ms:-165+step,seed});
    for(const speed of speeds)for(const seed of test.slice(50,58))add({speed,pos,seed,pace:1});
    for(const kind of ['slow','special'])for(const curve of [1,-1])for(const seed of test.slice(60,66))add({kind,speed:0,curve,seed,pace:2});
  }
 }
 if(job==='matrix')for(let M=1;M<=10;M++)for(let P=1;P<=10;P++)for(const side of ['R','L'])
  for(const i of [0,75,-75,9975,-9975])for(const [k,step] of [0,-20,20,-45,45,0,10,-10].entries())
   pick({M,P,side,i,step,pos:i===9975?'near':i===-9975?'front':'initial',seed:test[100+k],ms:-165+step});
 return set;
};
