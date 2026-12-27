"use strict";
const fs=require('fs'),path=require('path'),E=require('../audit35/engine');
const dir='backups/stage4a-audit',dst='docs/stage4a-audit',coeff=[0,40,50,55,60,70,78];
for(const d of [dir,dst])fs.mkdirSync(d,{recursive:true});
const [job,slice='0',n='1']=process.argv.slice(2),k=+slice;
if(job==='pool'){
 const queue=process.argv.slice(3).flatMap(s=>{
  const [name,num]=s.split(':');
  const jobs=num?Array.from({length:+num},(_,i)=>[name,i,+num]):coeff.map(i=>[name,i,1]);
  return jobs;
 });
 const start=Date.now();
 function next(){
   if(!queue.length||process.exitCode)return;
   const cmd=queue.shift();
   require('child_process').spawn(process.execPath,[__filename,...cmd],{stdio:'inherit',windowsHide:true}).on('exit',code=>{
     console.log(cmd.join(' '),code,Math.round((Date.now()-start)/1000));if(code!==0)process.exitCode=1;next()
   });
 }
 for(let i=0;i<+(process.env.AUDIT_JOBS||5);i++)next();
 return;
}
const output=fs.openSync(dir+'/'+job+k+'.jsonl','w');
let buf='';
function emit(row){
 buf+=JSON.stringify(row)+'\n';
 if(buf.length>256000){fs.writeSync(output,buf);buf=''}
}
const source=E.replace(E.read('script.js'),'smooth(.55, 1, rescue)) * .78','smooth(.55, 1, rescue)) * args.strength');
if(job==='games'){
 let games=E.read('tests/audit35/games.js');
 games=E.replace(games,'    for(const t of teams)applyTeamPresetMenuSelection',`    if(i>=320){awayPresetSelect.value="samurai";homePresetSelect.value="tigers"}
    for(const t of teams)applyTeamPresetMenuSelection`);
 const engine={...E,writer:()=>emit,simulate:(ext,fn,args,transform)=>E.simulate(ext,fn,{...args,strength:k/100},()=>transform(source))};
 new Function("require","process",games)(id=>id==="./engine"?engine:require(id),{argv:['node','games','live','360','0']});
}else require('./grid')({E,source,dir,dst,job,k,n:+n,coeff,emit});
fs.writeSync(output,buf);fs.closeSync(output);

