'use strict';
const {pm,seed}=require('../stage4d-audit/plans');
const types=[[2,2],[3,5],[5,5],[6,6],[8,5],[5,9],[9,9],[10,10]];
const lanes=[0,...pm([25,50,75,90,9975,10100,10250,10500,11000])];
const times=[0,...pm([10,12,15,20,25,28,30,35,40,45,50,60,70,80,100])];
const spot=i=>i<0?'away':i>0?'near':'initial';
const read=i=>Math.abs(i)<50?'initial':spot(i);
module.exports=job=>{
 const rows=[];
 let state=398792;
 const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
 const pick=a=>a[Math.floor(random()*a.length)];
 const norm=()=>Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
 const add=(a,n=1,k=424372)=>{for(let j=0;j<n;j++)rows.push({...a,seed:seed(k,j)})};
 if(job==='path')for(const [M,P] of types)for(const i of pm([50,75,90,9975]))for(const u of [20,25,28,30,35,40])add({M,P,i,e:u*Math.sign(i),pos:spot(i)},2,489333);
 if(job==='fade')for(const i of pm([9975,10000,10050,10100,10150,10200,10250,10300,10500,11000]))for(const u of [20,25,30,35,40,45,50,55,60,70,80,100])add({i,e:u*Math.sign(i),pos:spot(i)},4,711462);
 if(job==='nine')for(const i of [-9975,0,9975])for(const e of [0,...pm([20,25,30,35,40])])for(const side of ['L','R'])add({i,e,side,pos:read(i)},e===0||Math.abs(e)===30?60:12,607726);
 if(job==='grid')for(const i of lanes)for(const e of times)for(const side of ['R','L'])for(const pos of new Set(['initial',spot(i)]))add({i,e,pos,side},2,902998);
 if(job==='fine')for(const i of [-9975,0,9975])for(let e=-100;e<=100;e++)add({i,e,pos:read(i)},4,427005);
 if(job==='skills')for(const [M,P] of types)for(const side of ['R','L'])for(const i of pm([50,75,90,9975,10250]))for(const pos of ['initial','near','away'])for(const u of [0,25,30,-30])add({M,P,i,e:u*Math.sign(i),pos,side},2,133902);
 if(job==='special')for(const i of [0,...pm([9975,10250,11000])])for(const method of ['strong','weak','grounder','bunt','take'])for(const side of ['L','R'])for(const e of [-30,0,30])for(const pos of ['away','initial','near'])add({i,e,pos,method,side},2,779865);
 if(job==='real')for(const player of ['otani','judge','suzuki','freeman'])for(const i of pm([75,9975,10250]))for(const u of [0,25,30,-30])add({player,i,e:Math.sign(i)*u,pos:spot(i)},12,302189);
 if(job==='pace')return require('../stage4d-audit/plans')('speed');
 if(job==='fps')return require('../stage4d1-audit/plans')('fps').filter(r=>r.frame==='60');
 if(job==='velocity')for(const [kind,speed,curve] of [['slow',92,0],['normal',110,0],['normal',145,0],['fast',155,0],['fast',165,0],['normal',136,1],['slow',90,-1],['special',164,0]])for(const i of [-9975,9975])for(const u of [25,30,-30,50,65,80,100])for(const side of ['R','L'])add({kind,speed,curve,i,e:u*Math.sign(i),pos:spot(i),side},8,972842);
 if(job==='danger')for(const i of pm([75,9975,10250])){
   const extra=({75:[20],'-75':[15],9975:[0,22],'-9975':[15],'-10250':[45]})[i]||[];
   for(const u of [25,30,...extra])add({i,e:Math.sign(i)*u,pos:read(i)},1000,9913367);
 }
 if(job==='field')for(const parkId of ['fireworks','shiokaze'])for(const club of ['samurai','dodgers'])for(const e of [-25,25])add({parkId,club,e},1000,6612336);
 if(job==='delivery'){
  // Replay a sample of actual CPU target, batter side, kind and speed tuples.
  // Keep the same set across aims and versions. Pitcher/break physics are those of practice.
  const games=require('fs').readFileSync('backups/timing3/hold-BASE-0.jsonl','utf8').trim().split('\n').map(JSON.parse);
  const plans=games.flatMap(g=>g.lines).filter(p=>Number.isFinite(p.target)&&p.speed>0&&['L','R'].includes(p.hand));
  for(let j=0;j<1000;j++){
   const p=pick(plans),dx=(p.target-640)*(p.hand==='R'?1:-1);
   const i=Math.abs(dx)<47.7572469113511?100*dx/47.7572469113511:Math.sign(dx)*(10000+(Math.abs(dx)-52.339313387696166)*1000/(['fast','special'].includes(p.k)?16:18));
   for(const e of [-30,-25,25,30])rows.push({i,e,kind:p.k,speed:p.speed,side:p.hand,seed:seed(3140053,j)});
  }
 }
 if(job==='body')for(const i of [-9975,-10250,-11000,-12000,-13000,-14000,-15000,-16500,-18000])for(const method of ['strong','take'])for(const side of ['R','L'])for(const pos of ['initial','near','away'])add({i,method,pos,side,e:-25},4,160777);
 if(job==='reverse')for(const i of pm([25,50,75,9975]))for(const side of ['R','L'])for(const u of [15,20,25,30])for(const pos of ['initial',spot(i)])add({i,e:-Math.sign(i)*u,pos,side,M:10,P:10},12,127373);
 if(job==='depth')for(const i of pm([75,90,9975]))for(const fore of [-1,-.65,0,.65,1])for(const u of [25,30,-30])for(const side of ['R','L'])add({i,e:u*Math.sign(i),side,fore,pos:[Math.sign(i),fore,0,0]},16,7765589);
 if(job==='screen')for(const i of pm([75,9975,10250]))for(const u of [0,15,20,22,25,28,30,32,35,40,45])add({i,e:u*Math.sign(i),pos:spot(i)},32,370031);
 if(job==='move')for(const i of lanes)for(const side of ['R','L'])for(const pos of ['away','near'])for(const e of [-30,0,30])for(const move of [0,1])add({i,e,side,pos,move},3,381992);
 if(job==='mixed')for(const aim of [-30,-25,25,30])for(const level of ['course','pitch','player','position','err15','err30'])for(let j=0;j<250;j++){
   const idx=['course','pitch','player','position','err15','err30'].indexOf(level);
   const i=pick(lanes),[M,P]=idx>=2?pick(types):[5,5],pos=idx>=3?pick(['initial','away','near']):read(i);
   add({i,M,P,pos,level,aim,side:pick(['L','R']),kind:idx>=1?pick(['normal','fast','special','slow']):'normal',speed:idx>=1?pick([105,125,145,160]):145,e:aim+(idx>=4?norm()*(idx===4?15:30):0)},1,Math.floor(random()*2**32));
 }
 return rows;
};
Object.assign(module.exports,{types,lanes,times,spot});
