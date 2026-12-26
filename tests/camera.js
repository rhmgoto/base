// Run the renderer's real camera at different presentation rates over the same simulation.
const fs = require("node:fs"), path = require("node:path");
const { simulateWith, root } = require("./audit-harness");
const extension = `
document.getElementById("displayOptions").append=()=>{};
document.createElement=()=>({append(){},add(){}});
function Option() {}
`+fs.readFileSync(path.join(root,"match-view.js"),"utf8");
function test(size) {
  const baseline=[], stats={plays:0,frames:0,off:0,overlap:0,outOfView:0,maxSpeed:0,maxAccel:0,maxModes:0,reversals:0,modes:{}};
  const dt=1000/60;
  for(const hz of [0,30,60,90,120,144]) for(let i=0;i<size;i++){
    __advanceTime(1000-performance.now());
    let rng=41000+29*i;
    Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
    modeSelect.value="watch";
    startGame("watch");
    matchView.prefs.camera=(i+hz/30|0)%3;
    const direction=normalize({x:Math.random()*2-1,y:-1});
    ["first","second","third"].forEach((b,j)=>{if(i&(1<<j))bases[b]=makeBaseRunner({id:"r"+j,name:"走者",run:5})});
    startDefensePlay(Object.values(hitLabels)[i%Object.keys(hitLabels).length],"hit",.3+1.6*Math.random(),0,direction,
        {quality:Math.random(),unifiedDistanceRatio:.12+Math.random(),launchAngle:-11+Math.random()*74});
    let tick=0,next=0,last=null,changes=0,vx=0,vy=0;
    stats.plays++;
    while(gamePhase==="defense"){
      assert(++tick<3600);
      __advanceTime(dt);update(dt);
      if(!hz || gamePhase!=="defense" || tick*dt<next)continue;
      const c=matchView.camera();
      next+=1000/hz;
      while(next<tick*dt) {
        const same=matchView.camera();
        assert(Math.abs(c.x-same.x)+Math.abs(c.y-same.y)<.01,"same simulation time must not cause drift");
        next+=1000/hz;
      }
      stats.frames++;
      assert(Number.isFinite(c.x+c.y+c.scale)&&c.scale>0);
      stats.modes[c.mode]=(stats.modes[c.mode]||0)+1;
      if(!c.center)continue;
      const p=c.screen;
      if(p.x<0||p.x>1280||p.y<0||p.y>860)stats.off++;
      if(p.x<330 && p.y<180)stats.overlap++;
      const f=defenseState.fielders.find(f=>f.role===c.focus);
      if(f){
        const q=matchView.project(c,getDefenseFielderDrawPosition(f));
        if(q.x<0||q.x>1280||q.y<0||q.y>860)stats.outOfView++;
      }
      if(last){
        const step=(tick-last.tick)/60;
        const x=(c.center.x-last.center.x)*c.scale/step,y=(c.center.y-last.center.y)*c.scale/step;
        const speed=Math.hypot(x,y);
        if(speed>stats.maxSpeed) {stats.maxSpeed=Math.ceil(speed);stats.worst=[i,tick,c.mode,last.mode];}
        if(x*vx+y*vy< -10000)stats.reversals++;
        stats.maxAccel=Math.max(stats.maxAccel,Math.round(Math.hypot(x-vx,y-vy)/step));
        vx=x;vy=y;
        if(last.mode!==c.mode)changes++;
      }
      last={...c,tick};
    }
    stats.maxModes=Math.max(stats.maxModes,changes);
    const result=JSON.stringify([tick,scores,Object.values(bases).map(r=>r?.id),count,rng]);
    if(!hz)baseline.push(result);else assert.equal(result,baseline[i]);
  }
  assert.equal(stats.off,0);assert.equal(stats.overlap,0);
  return stats;
}
console.log("Camera",JSON.stringify(simulateWith(extension,123,test,Number(process.argv[2]||14))));
