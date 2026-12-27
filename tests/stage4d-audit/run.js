'use strict';
const E=require('../audit35/engine'),fs=require('node:fs'),cp=require('node:child_process');
const dir='backups/stage4d-audit/',out='docs/stage4d-audit/';
for(const p of [dir,out])fs.mkdirSync(p,{recursive:true});
const [job,v='A',part='0',n='1']=process.argv.slice(2);
if(job==='pool'){
 const todo=process.argv.slice(3).flatMap(item=>{
   const [key,names='A',count='1']=item.split(':');
   return names.split(',').flatMap(name=>Array.from({length:+count},(_,i)=>[key,name,i,count]))
 });
 const launch=()=>{
   const task=todo.shift();if(!task||process.exitCode)return;
   const file=dir+task.slice(0,3).join('-')+'.jsonl';
   if(fs.existsSync(file))return launch();
   const begin=Date.now();
   cp.spawn(process.execPath,[__filename,...task],{windowsHide:true,stdio:'inherit'}).on('exit',code=>{
     const log=task.join(' ')+' '+code+' '+Math.round((Date.now()-begin)/1000);
     fs.appendFileSync(dir+'times.log',log+'\n');console.log(log);
     if(code!==0)process.exitCode=1;else launch();
   });
 };
 for(let j=0;j<+(process.env.JOBS||6);j++)launch();
 return;
}
const dest=dir+[job,v,part].join('-')+'.jsonl',fd=fs.openSync(dest+'.tmp','w');
let buf='';
const emit=r=>{buf+=JSON.stringify(r)+'\n';if(buf.length>200000){fs.writeSync(fd,buf);buf=''}};
const source=require('./methods')(E.read('script.js'),v,job);
if(['small','games','fresh','clubs','roster','craft','exact','prior','aligned','verifyFresh'].includes(job))require('./cpu')(source,job,emit,+part,+n);
else{
 const rows=require('./plans')(job).filter((r,i)=>i%n==part);
 if(!rows.length)throw Error(job);
 require('./grid')(source,rows,emit,g=>{if(job==='base'&&part==='0')fs.writeFileSync(out+'park.json',JSON.stringify(g))});
}
fs.writeSync(fd,buf);fs.closeSync(fd);fs.renameSync(dest+'.tmp',dest);
