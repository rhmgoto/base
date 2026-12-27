'use strict';
const fs=require('node:fs');
const {seed}=require('../stage4d-audit/plans');
const sides=['R','L'],speeds=[120,140,150,160,266],times=[0,10,20,25,30,35,40,50,60,70,80];
const routes={square:[54,'normal'],inside:[-36,'normal'],cross:[-86,'normal'],return:[86,'normal'],usual:[0,'normal'],away:[-36,'normal',1],bend:[86,'normal',-1],special:[-86,'special']};
const scenarios=Object.keys(routes);
module.exports=(job,v)=>{
 const a=[];let state=905554;
 const rnd=()=>((state=(1664525*state+1013904223)>>>0)/2**32);
 const pick=b=>b[Math.floor(rnd()*b.length)];
 const gauss=()=>Math.sqrt(-2*Math.log(1-rnd()))*Math.sin(2*Math.PI*rnd());
 const add=(row,n=1,k=841391)=>{for(let j=0;j<n;j++)a.push({seed:seed(k,j),e:0,...row})};
 if(job==='example')add({i:9975,e:25,side:'R',M:3,dt:1000/60,pos:'near',releaseOffset:-86,inspect:true,dense:6,speed:160,log:true});
 if(job==='controls')for(const dt of [1000/30,1000/60,1000/120])for(const side of sides)for(const speed of [120,150,160,220])for(const kind of ['fast','normal','slow','special'])for(const curve of [-1,0,1])for(const i of [0,75,9975])add({dt,side,speed,kind,curve,i,method:'take',track:true});
 if(job==='diagnose')for(const M of [3,5,8])for(const pos of ['near','initial'])for(const side of sides)for(const dt of [5,1000/60])for(const i of [-9975,0,75,9975,10250])for(const releaseOffset of [-86,0,86])for(const e of [-30,0,20,30,40,60,80])add({i,e,side,M,dt,pos,releaseOffset,inspect:true,dense:6,speed:160,log:dt===5&&side==='R'&&M===5&&pos==='near'&&i===9975&&e===30});
 if(job==='speed')for(const speed of [100,120,130,140,150,160,180,220,242,266])for(const kind of ['fast','normal','special','slow'])for(const i of [-9975,0,9975])for(const curve of [0,-1,1])add({i,kind,speed,curve,track:true,method:'take',dt:2});
 if(job==='mapgeo')for(let M=1;M<=10;M++)for(const side of sides)for(const pos of ['initial','near','away'])add({M,side,pos,geometry:true});
 if(job==='single')for(const i of [-9975,0,75,90,9975,10250])for(const M of [2,5,6,9])for(const e of [-30,0,20,25,30,45,65])for(const pos of ['initial',i>0?'near':'away'])add({i,M,e,pos,releaseOffset:-86,speed:160},2);
 if(job==='calibrate'||job==='cross'||job==='window'){
  const cal=job==='calibrate'?[]:fs.readFileSync('backups/ease35/calibrate-'+v+'-0.jsonl','utf8').trim().split('\n').map(JSON.parse);
  let idx=0;
  for(const [route,[releaseOffset,kind,bend=0]] of Object.entries(routes))for(const arm of sides)for(const side of sides)for(const speed of speeds){
   const sign=side==='R'?1:-1,curve=bend*sign;
   const common={route,arm,side,speed,kind,curve,releaseOffset,pos:'near',i:9975};
   if(job==='calibrate'){add({...common,track:true,method:'take'});continue}
   const ref=cal[idx++],r=kind==='special'?8:9;
   if(!ref.cx)throw Error('no crossing '+JSON.stringify(common));
   const shift=51.889313387696166-(ref.cx-640)*sign;
   // Override the aim to align measured plate crossings for all approach angles.
   for(const e of times)add({...common,e,aimX:640+(52.339313387696166-.05*r+shift)*sign,inspect:true,measureWindow:job==='window',dense:job==='window'?3:1,track:job==='window'&&e===0},job==='window'?1:2,671822);
  }
 }
 if(job==='calls')return module.exports('human',v).filter(x=>x.model==='H0').map(x=>({...x,method:'take',pos:'initial'}));
 if(job==='human'||job==='pilot'||job==='extra'){
  const h=job==='extra'?['decide','watch','fast','slow','push','stationary','pre']:job==='pilot'?['H3','H4']:Array.from({length:7},(_,i)=>'H'+i);
  for(const model of h){
   state=905554;
   const level=model[0]==='H'?+model[1]:3;
   for(let j=0;j<(job==='human'?600:job==='pilot'?250:250);j++){
    const i=pick([-9975,-75,0,0,75,90,9975,9975,9975,10250,-10500]),side=pick(sides),arm=pick(sides),M=pick([3,5,5,6,6,8,10]);
    const releaseOffset=pick([-86,-86,0,86]),speed=pick([120,140,150,160,160,180]),kind=pick(['normal','normal','fast','special','slow']);
    const fps=pick([30,60,60,60,120]),phase=rnd(),lag=pick([1,1,2]),pad=rnd()<.5;
    const e=gauss()*level*10+[0,0,5,15,25,35,40][level]+(model==='push'?25:0);
    const react=[0,90,145,195,235,270,300][level]+gauss()*level*5;
    const noise=gauss()*level*2,wrong=rnd()<[0,0,.025,.05,.09,.16,.24][level];
    const observer=level>0&&model!=='pre';
    add({i,M,speed,side,arm,kind,e,releaseOffset,model,observer,fpsIn:fps,phase,lag,pad,react,noise,wrong,threshold:10,prepare:model==='decide'?100:60,stationary:model==='stationary',watch:model==='watch',wait:['fast','slow'].includes(model)?model:null,pos:observer?'initial':i>0?'near':i<0?'away':'initial',seed:seed(158429,j)});
   }
  }
 }
 if(job==='meet')for(let M=1;M<=10;M++)for(const i of [-9975,0,75,9975,10250])for(const e of [-30,0,15,25,30,50,80])for(const pos of ['initial',i>0?'near':'away'])add({i,M,pos,e,releaseOffset:-86},3,299318);
 if(job==='real')return require('../stage4d3/plans')('real');
 if(job==='repeat')for(const [i,e,pos] of [[0,0,'initial'],[0,25,'initial'],[0,-25,'initial'],[75,25,'near'],[-75,-25,'away'],[9975,25,'near'],[10250,25,'near']])add({i,e,pos},1000,972112);
 if(job==='mix')for(const pos of ['initial','near','away'])for(const aim of [-25,0,25])for(let j=0;j<300;j++)add({pos,policy:aim,i:pick([-9975,-75,0,75,9975,10250,-10500]),kind:pick(['slow','fast','normal','special']),M:pick([3,5,6,9]),P:pick([3,5,7,9]),speed:pick([110,135,150,160]),e:aim+gauss()*15,seed:seed(178392,j)});
 if(job==='matrix')for(const i of [-11000,-10250,-9975,-90,-75,-50,-25,0,25,50,75,90,9975,10250,11000])for(let e=-80;e<=80;e+=10)for(const pos of ['near','initial','away'])for(const side of sides)add({side,pos,i,e,speed:150,releaseOffset:-86},2,182687);
 if(job==='body'||job==='special'||job==='pace')return require('../stage4d3/plans')(job);
 return a;
};
