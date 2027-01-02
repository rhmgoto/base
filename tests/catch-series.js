"use strict";
// AUDIT_ROOT can point at the unmodified JS files. Compare only gameplay,
// not UI strings, banner ordering or wall-clock timestamps.
const fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto");
const assert=require("node:assert/strict");
const {simulateWith,root}=require("./audit-harness");
const read=name=>fs.readFileSync(path.join(root,name+".js"),"utf8");
const rounds=Number(process.argv[2]||1400), games=Number(process.argv[3]||20);
const out=process.argv[4];
const hash=crypto.createHash("sha256");
const ext=[
  'const FieldMotion={pt:(x,y)=>({x,y}),sizes:{infield:100,field:90},direction:()=>0,smooth:()=>0,cue:(m,k)=>m.action=k,tracker:()=>({reset(){},sample:()=>({}),commit:(id,m)=>{FieldMotion.action=m.action;return m}})};',
  'const catchSounds=[],StadiumAudio={play:(id,o)=>{if(id==="cheer"&&[1.19,1.49].includes(o?.length))catchSounds.push(id)},reset(){},crowd(){}};',
  process.env.COMPARE_POSES ? fs.readFileSync(path.join(__dirname,"../field-scene.js"),"utf8") : read("field-scene"),
  ...["match-events","pp-records","game-records"].map(read),
  fs.readFileSync(path.join(__dirname,"../tools/effects-trials.js"),"utf8")
].join("\n");
const result=simulateWith(ext,42,function checks(rounds,games,add){
  const counts={},cases=[],seen=new WeakSet(),errors=new WeakSet(),throws=new WeakSet();
  const inc=k=>counts[k]=(counts[k]||0)+1;
  const slides=new WeakMap();
  const sample=fieldScene.runner;
  fieldScene.runner=(r,key)=>{
    sample(r,key);
    const play=defenseState;
    if(!slides.has(play))slides.set(play,new Set());
    const id=key+"/"+r.targetBase;
    if(FieldMotion.action==="runnerSlide"&&!slides.get(play).has(id)){
      slides.get(play).add(id);inc("slides");
    }
  };
  // PP reason is a display caption ("ジャンピングキャッチ" → "右飛").
  // Compare every PP value and recipient, including the unrounded deltas.
  const write=(x,caption=false)=>add(JSON.stringify(x,caption?(k,v)=>k==="reason"&&typeof v==="string"?undefined:v:null));
  let seed,trial,lastNotice,seeded;
  function tick(){
    __advanceTime(tickMs);update(tickMs);
    const d=defenseState,h=d.battedBall,v=d.catchVisual,s=d.throw;
    if(!h)return;
    if(d.active && gamePhase==="defense"){
      fieldScene.begin(d,{scale:1});
      drawDefenseBaseRunners();
      if(d.runner&&!d.runner.isOut)fieldScene.runner(d.runner,"batter");
    }
    if(d.active){
      write([ball.x,ball.y,d.chosenFielder?.role,d.coverage?.primary,d.unifiedCircleCatchComplete,
        d.fielders.map(f=>[f.role,f.currentX,f.currentY,getFielderSpeed(f),getFielderCatchRangeRadius(f,h)]),
        d.outcome?.kind,d.outcome?.caught,d.outcome?.fieldingTime,d.outcome?.fieldingError,d.errorRecovery?.type,
        s&&[s.startTime,s.endTime,s.targetBase,s.throwTimingSuccess,s.from,s.to],
        [d.runner,...d.baseRunners].map(r=>r&&[r.x,r.y,r.targetBase,r.isOut,r.currentBase,r.flyReturnRequired])]);
    }
    if(d.errorRecovery&&!errors.has(d.errorRecovery)){errors.add(d.errorRecovery);inc(d.errorRecovery.type)}
    if(s?.active&&!throws.has(s)){
      throws.add(s);inc("throws");if(s.throwTimingSuccess)inc("fast");if(s.targetBase==="home")inc("home");
    }
    if(v&&d.outcome?.caught&&!seen.has(v)){
      seen.add(v);inc("total");if(v.caughtInAir)inc("air");
      const p=fieldScene.presentation?.(d);
      const name=p?.action||fieldScene.catchType(v,h);
      inc(name);
      // フェンス際は助走を終えて待っていても、通常の捕球高を超えるとジャンプが必要。
      if(p?.wait>=.4 && !p.fenceJump){
        inc("wait");assert(!["jumpCatch","diveCatch"].includes(name)&&p.level<2);
      }
      if(p?.level===3)inc("super");
      write(v);
      cases.push({trial,seed,role:v.fielderRole,t:v.startTime,air:v.caughtInAir,h:v.heightAtContact/getLiveCircleCatchReachHeight(),
        e:v.edgeCatchRatio,x:(v.fromX-v.point.x)/v.catchRadius,y:(v.shadowY-v.point.y)/v.catchRadius,
        hit:h.trajectory,speed:h.exitSpeedKmh,time:h.ballTime,name,...p});
    }
    const n=matchEvents.banner(gameNow());
    if(n&&n!==lastNotice){
      lastNotice=n;
      if(/ジャンピングキャッチ|ダイビングキャッチ|ファインプレー|スーパープレー|好捕|スーパーキャッチ/.test(n.text))inc("banners");
    }
  }
  for(let i=0;i<rounds+games;i++){
    trial=i<rounds;
    seed=trial?Math.imul(i+1,7919)>>>0:27182+i-rounds;
    catchSounds.length=0;
    if(trial)startTrial(seed);
    else{
      seeded=seed;Math.random=()=>((seeded=(Math.imul(seeded,1664525)+1013904223)>>>0)/4294967296);
      modeSelect.value="watch";inningsSelect.value="3";
      cpuAI.configure({away:i%5+1,home:5-i%5});
      startGame("watch");
    }
    let ticks=0;
    while(trial?gamePhase==="defense":gamePhase!=="gameover"){
      if(++ticks>180000)throw Error("timeout "+seed);
      tick();
    }
    counts.cheers=(counts.cheers||0)+catchSounds.length;
    write([ticks,scores,inningScores,gameMvpResult,batterGameRecords,pitcherGameRecords,mvpGameRecords,Math.random()]);
    if(!trial){
      const g=GameRecords.snapshot();
      write([g.players,g.mvp,g.pitches,g.plays.map(p=>[p.result,p.before,p.after,p.pp,p.runs,p.scorers])],true);
    }
  }
  return {counts,cases};
},rounds,games,chunk=>hash.update(chunk));
result.digest=hash.digest("hex");
if(out)fs.writeFileSync(out,JSON.stringify(result));
console.log({rounds,games,...result.counts,digest:result.digest});
if(process.argv[5]){
  const before=JSON.parse(fs.readFileSync(process.argv[5],"utf8"));
  assert.equal(result.digest,before.digest,"simulation trace or stats changed");
  assert.equal(result.counts.total,before.counts.total);
  const waited=result.cases.filter(c=>c.air&&c.wait>=.4&&!c.fenceJump);
  assert(waited.every(c=>c.level===0&&!["jumpCatch","diveCatch"].includes(c.name)));
  console.log("Identical gameplay. Air catches with at least 0.4 s to spare:",waited.length);
}
