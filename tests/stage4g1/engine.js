"use strict";
const {read,replace}=require("../audit35/engine"),{root}=require("../audit-harness");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const dir=path.join(root,"backups/stage4g1");
fs.mkdirSync(dir,{recursive:true});
const before=f=>require("node:child_process").execFileSync("git",["show","dab5804e81c842b8696292ce2123a8976e8494ca:"+f],{cwd:root,encoding:"utf8",maxBuffer:8e6}).replaceAll("\r","");
function source(stage){
  const old=before("cpu-strategy.js"), adapter=before("cpu-ai.js");
  const current=read("cpu-strategy.js"),ai=read("cpu-ai.js");
  if(stage==="A")return old+"\n"+adapter;
  if(stage==="B"||stage==="B0"){
    // The initial parameter proposal as tested, before tuning by simulation.
    const table=stage==="B"?current.slice(current.indexOf("  const levels"),current.indexOf("  const types")):"  const levels = [\n    // 打撃反応と送球・走塁の判断時間を分離。単位はms。field,run は到達予測の誤差（秒）。\n    // name, reaction, jitter, error, timing, aim, eye, mix, adapt, field, run, tactics, quickThrowRate\n    [\"かんたん\",330,95,32,165,35,.15,.08,0,.24,.26,.15,.05],\n    [\"ふつう\",240,68,16,90,18,.45,.35,.20,.14,.17,.40,.25],\n    [\"つよい\",185,46,9,52,9,.70,.65,.55,.09,.11,.70,.55],\n    [\"かなりつよい\",145,31,5,28,5,.86,.82,.80,.06,.074,.85,.85],\n    [\"最強\",115,19,2.5,14,2.5,.97,.98,1,.033,.04,1,.98]\n  ].map(([name,reaction,jitter,error,timing,aim,eye,mix,adapt,field,run,tactics,quickThrowRate],i)=>\n    Object.freeze({name,reaction,jitter,error,timing,aim,eye,mix,adapt,field,run,tactics,quickThrowRate,\n      index:i,fieldMs:[288,217,173,146,115][i],runMs:[275,210,170,145,115][i],\n      readMs:[94,66,44,30,16][i],tracking:[.39,.58,.77,.91,1][i],surprise:[86,61,42,27,15][i]}));\n";
    return old.slice(0,old.indexOf("  const levels"))+table+old.slice(old.indexOf("  const types"))+"\n"+adapter;
  }
  if(stage==="C"||stage==="D"){
    const part=(s,x,y)=>s.slice(s.indexOf(x),s.indexOf(y));
    const fn=name=>"  function "+name+"(";
    let policy=current;
    // Keep the short-term motor memory, defer strategic scouting to D+.
    policy=replace(policy,part(current,fn("scout"),fn("matchup")),
      part(old,fn("scout"),fn("matchup")).replace("return {n:log.length","return {memory:rhythm(log,s.pitcher),steal:0,half:0,awayMiss:0,insideMiss:0,n:log.length"));
    if(stage==="C")policy=replace(policy,part(current,fn("pitch"),fn("battingChoices")),part(old,fn("pitch"),fn("battingChoices")));
    policy=replace(policy,part(current,fn("battingChoices"),fn("approach")),part(old,fn("battingChoices"),fn("approach")));
    policy=policy.slice(0,policy.indexOf(fn("steal")))+old.slice(old.indexOf(fn("steal")));
    return policy.replace("elite=d.index===4","elite=false")+"\n"+ai.replace("fieldStart(){","fieldStart(){return 0;").replace("relayBuffer(){","relayBuffer(){return 0;").replaceAll("d.fieldMs","d.reaction")
      .replaceAll("].runMs","].reaction").replaceAll("].fieldMs","].reaction");
  }
  if(stage==="fixed"){
    // Each adapter prepares and records both sides, but only controls its own
    // team. No extra random draw for the opponent's plan.
    const branch=(strategy,adapter,side)=>"{\n"+strategy+"\n"+adapter
      .replace("cpuAI = (",side+"AI = (")
      .replace("const cpu=t=>live()","const cpu=t=>t==='"+side+"'&&live()")+"\n}";
    return "let awayAI,homeAI;\n"+branch(current,ai,"away")+"\n"+branch(old,adapter,"home")+"\n"+hybrid.toString()+"\ncpuAI=hybrid(awayAI,homeAI);";
  }
  return current+"\n"+ai;
}
function hybrid(away,home){
  const pick=t=>t==="away"?away:home,api={};
  const fields="fieldStart relayBuffer pass chase choose position throwing bullpen quickThrow throwDelay startDelivery lastPitch".split(" ");
  for(const k of Object.keys(away)){
    if(["bunting","buntAim"].includes(k)){
      Object.defineProperty(api,k,{get:()=>pick(battingTeam)[k]});
    }else if("configure reset debug manage prepare confirmMatchup plateAppearance changeMode finish buntWatch exchange".split(" ").includes(k)){
      api[k]=(...args)=>{away[k](...args);home[k](...args)};
    }else api[k]=(...args)=>pick(fields.includes(k)?fieldingTeam():battingTeam)[k]?.(...args);
  }
  api.cpu=t=>pick(t).cpu(t);
  api.position=(p,t)=>pick(t).position(p,t);
  api.bullpen=t=>pick(t).bullpen(t);
  return api;
}
function simulate(stage,fn,args,extra="",transform=s=>s){
  const env=new Function("require","__dirname","module",read("tests/audit-harness.js")+"\nreturn createEnvironment(42);")(require,path.join(root,"tests"),{});
  const src=[stage==="A"?before("script.js"):read("script.js"),transform(source(stage)),extra].join("\n");
  return new Function(...Object.keys(env),"assert","args",src+"\nreturn ("+fn.toString()+")(args);")(...Object.values(env),assert,args);
}
module.exports={simulate,dir,read,before,replace,fs,path};
