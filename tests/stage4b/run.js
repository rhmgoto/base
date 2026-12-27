"use strict";
const fs=require("fs"),cp=require("child_process"),E=require("../audit35/engine");
const dir='backups/stage4b',dst='docs/stage4b';
for(const f of [dir,dst])fs.mkdirSync(f,{recursive:true});
const [variant,job,part="0",parts="1"]=process.argv.slice(2),k=+part,n=+parts;
if(variant==="pool"){
 const queue=process.argv.slice(3).flatMap(task=>{
  const [vs,job,count=1]=task.split(':');
  return vs.split(',').flatMap(v=>Array.from({length:+count},(_,i)=>[v,job,i,count]));
 });
 const start=Date.now();
 function launch(){
  if(!queue.length||process.exitCode)return;
  const item=queue.shift();
  cp.spawn(process.execPath,[__filename,...item],{stdio:"inherit",windowsHide:true}).on('exit',c=>{
   console.log(item.join(' '),c,Math.round((Date.now()-start)/1000));if(c!==0)process.exitCode=1;launch();
  });
 }
 for(let i=0;i<+(process.env.AUDIT_JOBS||5);i++)launch();
 return;
}
function original(file){
 const b=dir+'/'+file;
 return (fs.existsSync(b)?fs.readFileSync(b,'utf8'):cp.execFileSync("git",["show","42008cc:"+file],{encoding:"utf8",maxBuffer:5e6})).replaceAll('\r','');
}
const base=original("script.js"),live=variant==="live";
function simulationSource(){
 if(live)return E.read('script.js');
 if(variant==="A")return base;
 if(variant==="cutLift")return E.replace(base,'if (!grounderSwing && liftGrade >= 0.6','if (false && !grounderSwing && liftGrade >= 0.6');
 if(variant==="cutAngle")return E.replace(base,'const launchAngle = profile.launchAngle ?? 10;\n  const trajectoryRoll',
   'const launchAngle = Math.min(17, profile.launchAngle ?? 10);\n  const trajectoryRoll');
 return require("./variants")(base,variant);
}
const source=simulationSource();
const fd=fs.openSync(dir+'/'+variant+'-'+job+k+'.jsonl','w');
let buf='';
function emit(row){
 buf+=JSON.stringify(row)+'\n';
 if(buf.length>256000){fs.writeSync(fd,buf);buf=''}
}
const engine={...E,read:f=>!live&&f==='batting-analyzer.js'?original(f):f==="tests/audit35/grid.js"?E.read(f).replace("m.impact.region","m.impact?.region"):E.read(f)};
if(['games','clubs','quick','field','fresh'].includes(job)){
 const games=E.read("tests/audit35/games.js");
 const g=require('./league')(games,job);
 const handler={...engine,read:f=>job==='field'&&f==='game-records.js'?E.replace(E.read(f),'if(isBall&&outCount>throwOuts.length){',`if(isBall){play.observed={role:d.chosenFielder?.role,caught:outCount>throwOuts.length,tag:play.tags,drive:!!(d.battedBall?.battedProfile?.driveArc||d.battedBall?.battedProfile?.groundSpeedKmh),lead:play.before.scores,tail:play.after.scores}}
    if(isBall&&outCount>throwOuts.length){`):engine.read(f),writer:()=>emit,simulate:(ext,fn,args,transform)=>E.simulate(ext,fn,args,()=>transform(source))};
 new Function("require","process",g)(id=>id==="./engine"?handler:require(id),{argv:['node','games','live',job==='games'||job==='field'||job==='fresh'?'320':job==='clubs'?'120':'60','0']});
}else{
 const g=E.read('tests/stage4a-audit/grid.js')
 .replace("dst,k,n,coeff,emit","dst,k,n,coeff,emit,variant")
 .replace("k,n,job,dir,dst,read,coeff","k,n,job,dir,dst,read,coeff,variant")
 .replace("debug:job==='probe'","debug:false")
 .replace("return {field:f?.role", "return {...("+inspect.toString()+")(b,d,o,caught,ft),field:f?.role")
 .replace("ground width","ground width h bt lift rawAngle launchInput ev carry arcSeries fence firstThrow airCatch impactHeight");
 const mod={};new Function("module","require",g)(mod,id=>id==="./plans"?require("./cases"):require(id));
 mod.exports({E:engine,source,job,dir,dst,k,n,coeff:[78],emit,variant});
}
fs.writeSync(fd,buf);fs.closeSync(fd);
function inspect(b,d,o,caught,ft){
 const p=b.battedProfile||{};
 if(![b.ballTime,b.target.x,b.target.y,b.flightDistanceMeters,b.maxHeight,b.exitSpeedKmh].every(Number.isFinite)||b.ballTime<=0||b.flightDistanceMeters>280)throw Error(JSON.stringify([b.ballTime,b.target,b.flightDistanceMeters,b.maxHeight,b.exitSpeedKmh]));
 return {h:b.maxHeightMeters,bt:b.ballTime,lift:p.liftGrade,rawAngle:p.launchAngle,launchInput:p.driveArc?.angle,ev:p.exitVelocity,carry:p.carry,arcSeries:p.unifiedTrajectory,fence:+!!b.fenceOver,impactHeight:b.wallImpactHeight,firstThrow:+!!o.needsThrow,airCatch:+caught};
}
