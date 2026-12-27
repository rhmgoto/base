'use strict';
const E=require('../audit35/engine'),fs=require('fs'),cp=require('child_process');
const raw='backups/stage4c-audit/',dst='docs/stage4c-audit/';
for(const path of [raw,dst])fs.mkdirSync(path,{recursive:true});
const [v,job,part=0,n=1]=process.argv.slice(2);
if(v==='pool'){
 const q=process.argv.slice(3).flatMap(z=>{
  const [names,k,num=1]=z.split(':');
  return names.split(',').flatMap(m=>Array.from({length:+num},(_,j)=>[m,k,j,num]));
 });
 const start=Date.now();
 function launch(){
  if(!q.length||process.exitCode)return;
  const item=q.shift();
  cp.spawn(process.execPath,[__filename,...item],{stdio:'inherit',windowsHide:true}).on('exit',code=>{
    console.log(item.join(' '),code,Math.round((Date.now()-start)/1000));
    if(code!==0)process.exitCode=1;else launch();
  })
 }
 for(let i=0;i<+(process.env.AUDIT_JOBS||5);i++)launch();
 return;
}
const dest=raw+v+'-'+job+'-'+part+'.jsonl';
const fd=fs.openSync(dest+'.tmp','w');let buf='';
const emit=row=>{buf+=JSON.stringify(row)+'\n';if(buf.length>100000){fs.writeSync(fd,buf);buf=''}};
const base=E.read('script.js');
const source=fs.existsSync(__dirname+'/methods.js')?require('./methods')(base,v,job):base;
if(['games','clubs','freshcpu','small'].includes(job))require('./cpu')(source,job,emit);
else{
 const set=job==='example'?require('../../'+raw+'examples.json'):require('./plans')(job,v);
 const rows=set.filter((r,j)=>j%n==part);
 if(!rows.length)throw Error('empty '+job);
 require('./grid')(source,job,rows,emit,v==='stock');
}
fs.writeSync(fd,buf);fs.closeSync(fd);fs.renameSync(dest+'.tmp',dest);
