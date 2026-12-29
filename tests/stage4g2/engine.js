"use strict";
const {root}=require("../audit-harness"),fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const read=f=>fs.readFileSync(path.join(root,f),"utf8").replaceAll("\r","");
const old=f=>require("node:child_process").execFileSync("git",["show","ce848fc:"+f],{cwd:root,encoding:"utf8",maxBuffer:8e6}).replaceAll("\r","");
const dir=path.join(root,"backups/stage4g2"),out=path.join(root,"docs/stage4g2");
for(const d of [dir,out])fs.mkdirSync(d,{recursive:true});
function simulate(stage,fn,params){
  let body=read("script.js"),strategy=read("cpu-strategy.js"),adapter=read("cpu-ai.js");
  // All variants share the current fielding and batting. Restore only the G.1 pitching sections.
  const section=(s,x,y)=>{const a=s.indexOf(x),b=s.indexOf(y,a+1);assert(a>=0&&b>a,x);return s.slice(a,b)};
  if(["A","B","C"].includes(stage)){
    const prior=old("cpu-strategy.js");
    for(const [x,y] of [["      selection:","      fieldMs:"],["  function pitch(","  function battingChoices("]]){
      strategy=strategy.replace(section(strategy,x,y),()=>section(prior,x,y));
    }
    if(stage!=="C"){
      const base=old("script.js");
      body=body.replace(section(body,"const pitchControlTuning","const showHbpHitBox"),()=>section(base,"const pitchControlTuning","const showHbpHitBox"))
        .replace(section(body,"function getPitchControlProfile(","function getEdgeCommandMajorMissChance("),()=>section(base,"function getPitchControlProfile(","function getEdgeCommandMajorMissChance("));
      if(stage==="A")body=body.replace(section(body,"const pitchTypes =","\n};"),()=>section(base,"const pitchTypes =","\n};"));
      else body=body.replace(/(normal: \{ key: "5".*targetSpread: )\d+/,(_,p)=>p+"30");
    }
  }
  if(stage==="D1")body=body.replace('slow: 1.8, normal: 0.76','slow: 1.8, normal: 0.80').replace(' ? 46 : 69',' ? 69*.8/1.3 : 69');
  if(stage==="D1")strategy=strategy.replace(/selection:.*\[i\],/,"selection:[[.31,.415,.275,0],[.265,.48,.225,.03],[.217,.567,.177,.039],[.12,.66,.159,.061],[.071,.703,.154,.072]][i],");
  if(["A","B","C","D0"].includes(stage)){
    body=body.replace('const floor = type === "slow"','const floor = false');
  }
  if(stage==="D0"){
    body=body.replace('targetSpread: 15, staminaCost: 1.5','targetSpread: 14, staminaCost: 1.5')
      .replace('slow: 1.8, normal: 0.76','slow: 1, normal: 0.75')
      .replace(section(body,"function getPitchControlProfile(","function getEdgeCommandMajorMissChance("),()=>section(old("script.js"),"function getPitchControlProfile(","function getEdgeCommandMajorMissChance("));
    strategy=strategy.replace(/selection:.*\[i\],/,"selection:[[.35,.40,.25,0],[.30,.45,.22,.03],[.25,.50,.20,.05],[.15,.57,.20,.08],[.10,.60,.20,.10]][i],")
      .replace(section(strategy,"    weight.normal*=1+need","    weight.slow/="),"    weight.normal*=1+need*(1+walkCost*.36);\n");
  }
  const env=new Function("require","__dirname","module",read("tests/audit-harness.js")+"\nreturn createEnvironment(42);")(require,path.join(root,"tests"),{});
  return new Function(...Object.keys(env),"assert","args",[body,strategy,adapter,"return ("+fn.toString()+")(args);"].join("\n"))(...Object.values(env),assert,params);
}
module.exports={simulate,dir,out,read,fs,path,assert};
