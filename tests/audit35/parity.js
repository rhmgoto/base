"use strict";
const {simulate,read}=require("./engine");
const {execFileSync}=require("node:child_process"),assert=require("node:assert/strict"),crypto=require("node:crypto");
const revision="9277260e73caf1f03b65d7f1ecc1f57ed6b325cb";
function compare({emit}){
  for(const side of ["R","L"])for(const kind of ["normal","slow","fast","special"])
    for(const off of [-120,-90,-65,-48,0,48,90])for(const delay of [null,-310,-210,-160,-120,0]){
      args.draws=[];
      const u=window.battingAnalyzer.runTrial({observe:true,mode:"zoneTiming",trace:true,seed:67001+off,
        side,position:"initial",course:"x",targetX:field.plateX+off*(side==="R"?1:-1),pitchType:kind,
        exact:true,batterId:"otani",pitcherId:"shohei",meet:5,power:5,dt:5,delay,method:delay==null?"take":"strong"});
      emit(u,args.draws);
    }
}
function run(src){
  const samples=[],counts={};
  const ext=read("batting-analyzer.js").replace("Math.random=seedRandom(settings.seed);",
    "const rnd=seedRandom(settings.seed);Math.random=()=>{const v=rnd();args.draws.push(v);return v};Math.random.fork=rnd.fork;");
  simulate(ext,compare,{emit:(u,draws)=>{
    const k=u.pitch.result.kind;
    counts[k]=(counts[k]||0)+1;
    samples.push(crypto.createHash("sha256").update(JSON.stringify([u,draws])).digest("hex"));
  }},()=>src);
  return {counts,samples};
}
const old=run(execFileSync("git",["show",revision+":script.js"],{encoding:"utf8",maxBuffer:1e7}).replaceAll("\r",""));
const now=run(read("script.js"));
assert.deepEqual(old,now);
console.log(now.counts,crypto.createHash("sha256").update(now.samples.join("")).digest("hex"));

