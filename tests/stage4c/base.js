'use strict';
const E=require('../audit35/engine'),fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto');
const ref='6099292a91d677299ba68558dc3d1f5dd108dc5e';
const [mode,count]=process.argv.slice(2);
function load(f){
 return mode==='before'?cp.execFileSync('git',['show',ref+':'+f],{encoding:'utf8',maxBuffer:6000000}).replaceAll('\r',''):E.read(f);
}
const dir='backups/stage4c/',out='docs/stage4c/';
for(const d of [dir,out])fs.mkdirSync(d,{recursive:true});
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function writer(test){
 const file=dir+test+'-'+mode+'.jsonl',fd=fs.openSync(file,'w');
 return row=>fs.writeSync(fd,JSON.stringify(row)+'\n');
}
module.exports={...E,ref,load,mode,count,dir,out,hash,writer};
