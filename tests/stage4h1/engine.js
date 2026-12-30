"use strict";
const {root}=require("../audit-harness"),fs=require("fs"),path=require("path"),assert=require("assert/strict");
const read=f=>fs.readFileSync(path.join(root,f),"utf8").replaceAll("\r","");
const snapshot=f=>require("child_process").execFileSync("git",["show","c643f41:"+f],{cwd:root,maxBuffer:8e6,encoding:"utf8"}).replaceAll("\r","");
const out=path.join(root,"docs/stage4h1"),raw=path.join(root,"backups/stage4h1");
for(const d of [out,raw])fs.mkdirSync(d,{recursive:true});
function simulate(stage,fn,args){
  const env=new Function("require","__dirname","module",read("tests/audit-harness.js")+"\nreturn createEnvironment(42);")(require,path.join(root,"tests"),{});
  let code=["script.js","cpu-strategy.js","cpu-ai.js"].map(stage==="A"?snapshot:read).join("\n");
  const set=(key,v)=>{const re=new RegExp("(\\b"+key+": )1\\.\\d+");assert(re.test(code),key);code=code.replace(re,(_,key)=>key+v)};
  if(stage==="B"){set("runBoost",1);set("throwBoost",1)}
  if(stage==="C"){set("centerExpansion",1);set("poleExpansion",1)}
  if(stage==="D")code+=`
    const fullSpeed=getFielderSpeed,fullThrow=getThrowProfile;
    getFielderSpeed=f=>fullSpeed(f)/(outfielderRoles.includes(f?.role)?1:fieldTuning.runBoost);
    getThrowProfile=(f,d,o={})=>{
      const p=fullThrow(f,d,o);
      if(!outfielderRoles.includes(f?.role)&&!o.steal){p.throwTime*=fieldTuning.throwBoost;p.throwSpeed/=fieldTuning.throwBoost}
      return p;
    };`;
  return new Function(...Object.keys(env),"assert","args",code+"\nreturn ("+fn.toString()+")(args)")(...Object.values(env),assert,args);
}
module.exports={simulate,out,raw,read,fs,path,assert};