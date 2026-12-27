'use strict';
const E=require('./base'),fs=require('node:fs'),assert=require('node:assert/strict');
function verify(key,n) {
 const [before,after]=['before','after'].map(v=>fs.readFileSync(E.dir+key+'-'+v+'.jsonl','utf8').trim().split('\n').map(JSON.parse));
 assert.equal(before.length,n);assert.equal(after.length,n);
 const rows=[];
 for(const [i,r] of after.entries()){
   const {data,description,course,dir,...now}=r;
   const {data:other,...old}=before[i];
   assert.deepEqual(now,old,key+' '+i);
   const arrays=key==='games'?data:data?[data]:[];
   for(const [j,a] of arrays.entries()){
     const [grade,...rest]=a;
     assert.deepEqual(rest,(key==='games'?other[j]:other).slice(1));
     const t=a[5],s=a[6],score=Math.round(100*Math.sqrt(t*s));
     assert.deepEqual(grade,{score,rank:score>=95&&t>=.9&&s>=.9?'PERFECT!':score>=85?'GREAT!':score>=70?'GOOD':score>=50?'FAIR':'MISS'});
     const lane=r.spec?.lane;
     const hitter=key==='grid'?['弱打者','標準打者','巧打者','中距離打者','強打者','超一流打者'][Math.floor(i/2100)]:null;
     const error=Math.round(Math.abs(a[4]));
     const timing=['0–12','13–25','26–40','41–60','61+'][[12,25,40,60,Infinity].findIndex(v=>error<=v)];
     const pitch=r.spec?.curve?'curve':a[3];
     rows.push({rank:grade.rank,T:t,S:s,D:a[7],Z:a[8],Q:a[9],v:a[10],angle:a[11],result:a[12],foul:a[13],hitter,timing,pitch,
       course:lane===0?'中央':lane?(lane%2?'外':'内')+['50%','75%','90%','際','0.25球外','0.50球外','2球外'][Math.ceil(lane/2)-1]:null,
       method:r.spec?.method,mode:key});
   }
 }
 const draws=after.reduce((sum,r)=>sum+r.draws,0);
 console.log(key,n,draws,rows.length);
 const keys=key==='games'?['i','seed','ticks','n','plays','draws','checksum','official','physics']:['draws','hash','trace','rng'];
 fs.writeFileSync(E.out+key+'-verified.csv',['index,'+keys.join(','),...after.map((r,i)=>[i,...keys.map(k=>r[k])].join(','))].join('\n'));
 return rows;
}
const stats=[];
for(const [mode,n] of [['grid',12600],['games',320]]){
 const data=verify(mode,n);
 const groups=['all','pitch','timing',...(mode==='games'?[]:['course','hitter','method'])];
 for(const group of groups){
   for(const name of new Set(data.map(r=>r[group]??'全体'))){
     const items=data.filter(r=>(r[group]??'全体')===name);
     for(const rank of ['PERFECT!','GREAT!','GOOD','FAIR','MISS']){
       const sample=items.filter(r=>r.rank===rank);
       const avg=k=>{const arr=sample.map(r=>r[k]).filter(Number.isFinite);return arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:null};
       const bases=sample.filter(r=>r.result&&r.result!=='sacrificeFly').map(r=>({single:1,double:2,triple:3,homer:4})[r.result]||0);
       const rate=num=>bases.length?num/bases.length:null;
       const row={mode,group,name,rank,n:sample.length,share:sample.length/items.length,T:avg('T'),S:avg('S'),D:avg('D'),Z:avg('Z'),Q:avg('Q'),speed:avg('v'),angle:avg('angle'),
         AB:bases.length,AVG:rate(bases.filter(Boolean).length),SLG:rate(bases.reduce((a,b)=>a+b,0)),HR:rate(bases.filter(v=>v===4).length),foul:sample.length?sample.filter(r=>r.foul).length/sample.length:null};
       stats.push(row);
     }
   }
 }
}
fs.writeFileSync(E.out+'grades.csv','\ufeff'+[Object.keys(stats[0]).join(','),...stats.map(s=>Object.values(s).join(','))].join('\n'));
console.table(stats.filter(r=>r.group==='all'||r.group==='hitter'&&r.rank==='PERFECT!').map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,typeof v==='number'?+v.toFixed(4):v]))));
