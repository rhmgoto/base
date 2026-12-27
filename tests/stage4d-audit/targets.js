'use strict';
const fs=require('fs'),{types,lanes,positions}=require('./plans');
const d='backups/stage4d-audit/',data=Array.from({length:4},(_,i)=>fs.readFileSync(d+'train-A-'+i+'.jsonl','utf8').trim().split('\n').map(x=>JSON.parse(x))).flat();
for(let i=0;i<3;i++)for(const r of fs.readFileSync(d+'refine-A-'+i+'.jsonl','utf8').trim().split('\n'))data.push(JSON.parse(r));
const results=[];
for(const [M,P] of types.slice(0,6))for(const i of lanes){
 const train=data.filter(x=>x.i===i&&x.M===M&&x.P===P);
 for(const aim of [-1,0,1]){
   const candidates=[];
   for(const key of new Set(train.map(x=>JSON.stringify(x.pos)))){
     const pos=JSON.parse(key),g=train.filter(x=>JSON.stringify(x.pos)===key);
     for(const e of new Set(g.map(x=>x.e))){
       if(aim?e*aim<=20:Math.abs(e)>20)continue;
       let n=0,score=0;
       for(const x of g){
         if(aim?x.e*aim<=20:Math.abs(x.e)>20)continue;
         const w=Math.exp(-.5*((e-x.e)/8)**2);n+=w;
         if(!x.contact)continue;
         const hit=[-1,0,1][['引っ張り','センター返し','流し打ち'].indexOf(x.ui)]===aim;
         score+=w*(.12*(x.q||0)+(x.foul?0:.12+Number(hit)*(.48+.28*(x.q>=.7))));
       }
       candidates.push({e,pos,score:score/n});
     }
   }
   candidates.sort((a,b)=>b.score-a.score||Math.abs(a.e)-Math.abs(b.e));
   const best=candidates[0],band=candidates.filter(c=>JSON.stringify(c.pos)===JSON.stringify(best.pos)&&c.score>=.8*best.score&&best.score>.12).map(c=>c.e);
   results.push({M,P,i,aim,...best,band:band.sort((a,b)=>a-b).join('/')});
 }
}
fs.writeFileSync('docs/stage4d-audit/targets.json',JSON.stringify(results));
