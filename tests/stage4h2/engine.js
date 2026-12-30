"use strict";
const {root}=require("../audit-harness"),fs=require("fs"),path=require("path"),assert=require("assert/strict");
const read=f=>fs.readFileSync(path.join(root,f),"utf8").replaceAll("\r","");
const snapshot=f=>require("child_process").execFileSync("git",["show","e93344a:"+f],{cwd:root,maxBuffer:8e6,encoding:"utf8"}).replaceAll("\r","");
const out=path.join(root,"docs/stage4h2"),raw=path.join(root,"backups/stage4h2");
for(const d of [out,raw])fs.mkdirSync(d,{recursive:true});
function simulate(stage,fn,args){
  const env=new Function("require","__dirname","module",read("tests/audit-harness.js")+"\nreturn createEnvironment(42);")(require,path.join(root,"tests"),{});
  let code=["script.js","cpu-strategy.js","cpu-ai.js"].map(["A","B"].includes(stage)?snapshot:read).join("\n");
  if(stage==="B")code=code.replaceAll("second.y * 0.52 + 70","second.y * 0.52");
  if(stage==="C"||stage==="D")code=code.replace("cooperate: true","cooperate: false");
  if(stage==="C")code=code.replace("setback: 35","setback: 0");
  if(process.env.DEPTH)code=code.replace(/fringe: [0-9]+/,"fringe: "+Number(process.env.DEPTH));
  if(process.env.SHIFT)code=code.replace(/setback: [0-9]+/,"setback: "+Number(process.env.SHIFT));
  return new Function(...Object.keys(env),"assert","args",code+"\nreturn ("+fn.toString()+")(args)")(...Object.values(env),assert,args);
}
module.exports={simulate,out,raw,read,fs,path,assert};