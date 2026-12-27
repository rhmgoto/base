"use strict";
// Node-only isolation. Reuse the existing harness environment including its private Math and DOM.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {root}=require("../audit-harness");
const read=f=>fs.readFileSync(path.join(root,f),"utf8").replaceAll("\r","");
const dir=path.join(root,"backups/audit35");fs.mkdirSync(dir,{recursive:true});
function replace(src,match,value){
  assert(src.includes(match)&&src.indexOf(match)===src.lastIndexOf(match),match);
  return src.replace(match,()=>value);
}
function simulate(extra,fn,args,transform=s=>s){
  const env=new Function("require","__dirname","module",read("tests/audit-harness.js")+"\nreturn createEnvironment(42);")(require,path.join(root,"tests"),{});
  const src=[transform(read("script.js")),read("cpu-strategy.js"),read("cpu-ai.js"),extra].join("\n");
  return new Function(...Object.keys(env),"assert","args",src+"\nreturn ("+fn.toString()+")(args);")(...Object.values(env),assert,args);
}
function writer(name){
  const fd=fs.openSync(path.join(dir,name+".jsonl"),"w");
  return r=>fs.writeSync(fd,JSON.stringify(r)+"\n");
}
module.exports={simulate,replace,read,writer,dir};

