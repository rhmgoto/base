"use strict";
// Reuse the Stage 3.5 drivers without touching their outputs or the production RNG.
const fs=require("node:fs"),path=require("node:path"),base=require("../audit35/engine");
const [state,job,...args]=process.argv.slice(2);
const root=path.resolve(__dirname,"../.."),dir=path.join(root,"backups/stage4",state);
fs.mkdirSync(dir,{recursive:true});
const read=f=>state==="old"&&["script.js","game-records.js"].includes(f)?
 require("child_process").execFileSync("git",["show","0cc5c45:"+f],{encoding:"utf8",maxBuffer:3e6}).replaceAll("\r",""):base.read(f);
const engine={...base,read,writer(name){
 const fd=fs.openSync(path.join(dir,name+".jsonl"),"w");return r=>fs.writeSync(fd,JSON.stringify(r)+"\n");
},simulate(ext,fn,a,tr){
 let src=read("script.js");
 if(["wide","medium","tight"].includes(state)){
   src=src.replace("smooth(-1.55, -.62, edge)","smooth(-1.5, -.42, edge)").replace("smooth(.915, .995, t)","smooth(.86, .995, t)").replace("smooth(-.05, .60, edge)","smooth(-.12, .84, edge)").replace("smooth(.55, 1, rescue)) * .78","smooth(.55, 1, rescue)) * .85");
   if(state==="wide")src=src.replace("smooth(-1.5, -.42, edge)","smooth(-1.95, -.90, edge)").replace("smooth(.86, .995, t) * smooth(.88, 1, s)","smooth(.74, .98, t) * smooth(.82, 1, s)").replace("smooth(.55, 1, rescue)) * .85","smooth(.55, 1, rescue)) * .90");
 }
 if(state==="tight")src=src.replace("smooth(-1.5, -.42, edge)","smooth(-1.32, -.18, edge)").replace("smooth(.86, .995, t) * smooth(.88, 1, s)","smooth(.89, .995, t) * smooth(.90, 1, s)").replace("smooth(.55, 1, rescue)) * .85","smooth(.55, 1, rescue)) * .81");
 if(!["old","wide","medium","tight","final"].includes(state)&&src.includes("function contactZoneRelief(")){
   const original=readOriginal();
   src=src.slice(0,src.indexOf("function checkSwingContact("))+original.slice(original.indexOf("function checkSwingContact("),original.indexOf("function getScoringHitType("))+src.slice(src.indexOf("function getScoringHitType("));
 }
 if(/^[B-F]$/.test(state))src=require("./variants")(src,state);
 if(!src.includes("function usesMeasuredSwingTiming("))src+="\nfunction usesMeasuredSwingTiming(m){return m==='zoneTiming'}";
 return base.simulate(ext,fn,a,()=>tr(src));
}};
function readOriginal(){return require("child_process").execFileSync("git",["show","0cc5c45:script.js"],{encoding:"utf8",maxBuffer:3e6}).replaceAll("\r","")}
const game=job==="games";
let code=base.read("tests/audit35/"+job+".js");
const patch=(a,b)=>code=base.replace(code,a,b);
if(game){
 if(args[3]==="policy"){
   patch("serial=Math.floor(i/(mode===\"pace\"?7:48));",'serial=Math.floor(i/96);');
   patch('exact=mode==="pace"||Math.floor(i/6)%2===0;', 'exact=Math.floor(i/6)%4===0;');
   code=code.replaceAll('357900+Math.floor(i/(mode==="pace"?7:48))','357900+serial').replace('ticks>180000','ticks>600000');
   patch("Math.floor(i/12)%4","Math.floor(i/24)%4");
   patch("    args.setup?.(i);",`    for(const team of teams)for(const pitcher of selected[team].pitchers)pitcher.control=[7,7,10,2][Math.floor(i/6)%4];
    setMatchup();
    args.setup?.(i);`);
   patch("operator===2?(policy===0?-36:36):0","0");
   patch("operator===2?(policy===0?-30:30):0","operator===2?Math.sign(goal||0)*25:0");
 }
}else{
 patch('if(task==="probe")', `if(task==="scan"){
   const points=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24];
   for(const [meet,power] of pairs.slice(start,end))for(const side of sides)
   for(const position of [...positions,"cpu"])for(const i of points)for(const k of [0,1,2,3]){
     const adj=(i>=5&&i<=12||i>=17)?Math.sign(lanes[i])*(52.339313387696166-edge):0;
     const targetX=field.plateX+mirror(side)*(lanes[i]+adj);
     for(const ms of range(-235,-85,10))trial({meet,power,side,position,targetX,seed:[612315,8113417,7121381,9231471][k]},i,ms,k===0);
   }
 }
 if(task==="out"){
    for(const [meet,power] of pairs.slice(0,5))for(const side of sides)for(const i of [0,3,15,6,18,7,19,8,20,10,22,12,24]){
      const position=i>=5&&i<=12?"near":i>=17?"away":"initial";
      const adj=(i>=5&&i<=12||i>=17)?Math.sign(lanes[i])*(52.339313387696166-edge):0;
      const targetX=field.plateX+mirror(side)*(lanes[i]+adj);
      for(const ms of range(-195,-115,10))for(const seed of [229917,1773161,5631729])trial({meet,power,side,position,targetX,seed},i,ms,true);
    }
 }
 if(task==="hold"){
   let seed=18031477;
   for(let k=0;k<48;k++){
     seed=(Math.imul(seed,1664525)+1013904223)>>>0;
     for(const {M,P,pos,delay,i,side} of args.jobs){
       const adj=(i>=5&&i<=12||i>=17)?Math.sign(lanes[i])*(52.339313387696166-edge):0;
       const targetX=field.plateX+mirror(side)*(lanes[i]+adj);
       for(const step of ([6,18].includes(i)?[-10,-5,0,5,10]:[0]))
         trial({meet:M,power:P,position:pos,targetX,seed,side},i,delay+step,true,{step});
     }
   }
 }
 if(task==="probe")`);
 if(args[0]==="hold")patch("let jobs=[];",'let jobs='+fs.readFileSync(path.join(dir,"best.json"),"utf8")+";");
 patch("near:m.nearest.distance","edgeNow:m.swingTiming?.edge,relief:m.swingTiming?.relief,scale:p.unified?.zoneQualityScale,near:m.nearest.distance");
 if(["wide","medium","tight","final"].includes(state)){patch('mode:"zoneTiming"','mode:"stage4"');patch('p.mode==="zoneTiming"','p.mode==="stage4"')}
 patch('outcome, ...meta','outcome, ...meta,...detail');
 patch('let outcome;', 'let outcome,detail;');
 patch('outcome=null;', 'outcome=null;detail={};');
 patch('outcome=type;return real',`outcome=type;
 const d=defenseState,o=d.outcome,r=d.runner,f=d.chosenFielder;
 if(o&&r)detail={kindD:o.kind,credit:o.scoreType,error:o.fieldingError,field:f?.role,bag:r.targetBase,settled:getSettledRunnerBase(r),extraFrom:r.cpuExtraFrom,thrown:d.throw?.targetBase,
 outs:getDefenseThrowOutResults(d.throw).map(t=>t.startBase+"-"+t.outType+"-"+t.targetBase),ground:d.battedBall?.isGrounder};
 return real`);
}
new Function("require","process",code)(id=>id==="./engine"?engine:require(id),{argv:["node",job,...args]});


