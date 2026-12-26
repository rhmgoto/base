// Loaded exclusively in the developer preview frame. Production does not
// import this file or register its hooks.
(() => {
  const el=id=>parent.document.getElementById(id);
  const settings=[
    ["ショートゴロ","grounder",-.42,.49,0],["二塁併殺","hardGrounder",.4,.67,1],
    ["一塁側","grounder",.9,.4,1],["三塁側","hardGrounder",-.92,.73,2],
    ["投手ライナー","centerReturnLiner",0,.62,0],["左中間","lineLiner",-.52,1.51,1],
    ["右中間","outfieldLiner",.45,1.59,3],["中前","frontDrop",.1,.91,4],
    ["壁際","fenceLiner",.46,1.83,2],["フライ","routineFly",-.7,1.01,4],
    ["内野フライ","popup",.24,.25,7],["バント","softGrounder",.58,.18,5],
    ["満塁","centerReturnGrounder",.12,.42,7],["2アウト","outfieldLiner",-.56,1.32,6],
    ["乱数プレー","seed",0,0,0]
  ];
  for(const item of settings)el("pattern").add(new Option(item[0]));
  const wall=performance.now.bind(performance);
  let epoch=wall(), virtual=epoch, paused=false, end=0, interval=0, rng;
  Object.defineProperty(performance,"now",{value:()=>virtual});
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  function restart(){
    const seed=+el("seed").value;
    rng=seed;end=0;
    let [title,key,angle,power,mask]=settings[el("pattern").selectedIndex];
    let profile={quality:.68,unifiedDistanceRatio:key==="popup"?.24:Math.min(.92,power*.66),
      isBunt:title==="バント"};
    const random=key==="seed";
    if(random) {
      const labels=Object.keys(hitLabels).filter(k=>k!=="foul");
      key=labels[Math.floor(Math.random()*labels.length)];
      power=.18+2.15*Math.random();angle=(Math.random()*2-1)*1.07;mask=seed%8;
      profile={quality:Math.random(),unifiedDistanceRatio:.12+Math.random()*1.08,launchAngle:-11+Math.random()*74,isBunt:seed%41===0};
    }
    if(gameClock.suspended)resumeMatch();
    setBgmEnabled(false);setSoundEffectsEnabled(false);
    const saved=rng;
    awayPresetSelect.value="tigers";awayPresetSelect.dispatchEvent(new Event("change"));
    homePresetSelect.value="dodgers";homePresetSelect.dispatchEvent(new Event("change"));
    rng=saved;
    modeSelect.value="watch";startGame("watch");
    gameShow?.reset();
    const rating=()=>random?Math.floor(Math.random()*10)+1:6;
    count.outs=random?Math.floor(seed/8)%3:title==="2アウト"?2:0;
    ["first","second","third"].forEach((b,i)=>{if(mask & (1<<i))bases[b]=makeBaseRunner({id:"R"+i,name:"走者"+(i+1),run:rating()})});
    if(random) {
      activeBatter={...activeBatter,run:rating(),power:rating()};
      selected.home.batters=selected.home.batters.map(entry=>({...entry,player:{...entry.player,infieldDefense:rating(),outfieldDefense:rating(),arm:rating()}}));
    }
    if(el("stress").checked){
      activeBatter={...activeBatter,name:"アレクサンダー・ロングネーム"};
      for(const b of ["first","second","third"])bases[b]=makeBaseRunner({id:b,name:"ランナー・"+b,run:7});
      scores.home=99;scores.away=105;count.balls=3;count.strikes=2;
    }
    startDefensePlay(hitLabels[key],"hit",power,0,normalize({x:angle,y:-1}),profile);
    defenseState.controlledRole=el("role").value;
    lastFrameTime=virtual;gameClock.remainder=0;
  }
  const advance=advanceGameFrame;
  advanceGameFrame=time=>{
    const delta=Math.min(75,Math.max(0,time-epoch));epoch=time;
    if(!paused)virtual+=delta*Number(el("rate").value);
    advance(virtual);
    if(gamePhase!=="defense" && el("loop").checked && !paused) {
      if(!end)end=virtual;
      if(virtual>end+700)restart();
    }
  };
  const drawActors=drawDefenseFielders;
  drawDefenseFielders=()=>{
    drawActors();
    const p=defenseState,c=p.coverage;
    if(!c)return;
    const t=(gameNow()-p.startTime)/1000;
    const lines=[t.toFixed(2)+" 秒　高さ "+getDefenseBallHeightAtPoint(0,t).toFixed(1),"送球　"+getBaseLabel(c.destination)];
    ctx.save();
    for(const f of p.fielders){
      const job=c.jobs[f.role],q=getDefenseFielderSimulationPosition(f);
      if(!job)continue;
      const label=f.role+"  "+fieldJobs[job.kind]+(job.base?" "+getBaseLabel(job.base):"");
      lines.push(label);
      if(!el("guides").checked)continue;
      ctx.strokeStyle=job.kind==="primary"?"#ffd34d":job.kind==="relay"?"#ff734a":"#c0ffff";
      ctx.lineWidth=3;ctx.setLineDash([12,6]);ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(job.aim.x,job.aim.y);ctx.stroke();
      ctx.setLineDash([]);ctx.beginPath();ctx.arc(job.aim.x,job.aim.y,12,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.arc(q.x,q.y,getFielderCatchRangeRadius(f,p.battedBall),0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
    const frame=matchView?.frame;
    const pos=p=>p?Math.round(p.x)+", "+Math.round(p.y):"固定";
    if(frame){
      lines.push(frame.mode+" ×"+frame.scale.toFixed(2)+" "+(frame.focus||"")+" "+frame.reason,
        "中心 "+pos(frame.center),"目標 "+pos(frame.goal));
      for(const actor of p.fielders){
        const screen=matchView.project(frame,getDefenseFielderDrawPosition(actor));
        if(screen.x<0||screen.x>1280||screen.y<0||screen.y>860)lines.push("画面外 "+actor.role);
      }
    }
    lines.push("予測落下点 "+Math.round(c.landing.x)+", "+Math.round(c.landing.y));
    for (const r of [p.runner,...p.baseRunners]) if(r && !r.isOut)lines.push((r.name||"打者")+" → "+getBaseLabel(r.targetBase));
    if(t>=interval||interval>t+.2 || paused){el("detail").textContent=lines.join("\n");interval=t+.09}
  };
  const hud=drawHud;
  drawHud=()=>{
    hud();
    const c=matchView?.frame;
    if(!c||!el("bounds").checked)return;
    ctx.save();
    ctx.strokeStyle="#feef65";ctx.lineWidth=2;ctx.setLineDash([12,6]);
    ctx.strokeRect(63,80,1154,716);
    if(c.goal){
      const a=matchView.project(c,c.goal);
      ctx.beginPath();ctx.moveTo(640,463);ctx.lineTo(a.x,a.y);ctx.stroke();
      ctx.beginPath();ctx.arc(a.x,a.y,14,0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
  };
  el("stress").onchange=restart;
  el("restart").onclick=restart;el("pattern").onchange=restart;
  el("role").onchange=()=>{defenseState.controlledRole=el("role").value};
  function setPause(state){paused=state;el("stop").textContent=paused?"再開":"一時停止"}
  el("stop").onclick=()=>setPause(!paused);
  el("step").onclick=()=>{setPause(true);virtual+=tickMs;advance(virtual)};
  restart();
})();
