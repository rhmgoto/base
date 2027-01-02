"use strict";

// Browser integration + the plates linked from UNIFORM-STAGE5A.md.
// node tests/uniforms.js [chrome.exe]  (Node.js + Playwright)
const {execFileSync}=require("node:child_process");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright");
const root=path.join(__dirname,".."),out=process.env.UNIFORM_CAPTURE_DIR||path.join(root,"docs","uniform-stage5a");
const url="http://127.0.0.1:8766/";
async function check(){
  const teams=["dodgers","tigers","samurai","allstar","dendos"];
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const clock=t=>gameClock.sampled=t;
  let now=30000;
  const snaps={};
  const save=(key,c=canvas)=>snaps[key]=c.toDataURL("image/png").split(",")[1];
  function board(w,h,cols,labels){
    const c=document.createElement("canvas"),g=c.getContext("2d");
    c.width=w*cols;c.height=h*Math.ceil(labels.length/cols);
    g.textAlign="center";g.font="bold 22px Meiryo,sans-serif";
    for(const [i,label] of labels.entries()){
      const x=(i%cols)*w,y=Math.floor(i/cols)*h;
      const light=g.createLinearGradient(0,y,0,y+h);
      light.addColorStop(0,"#fafbff");light.addColorStop(.87,"#dce6f7");light.addColorStop(1,"#f6f9ff");
      g.fillStyle=light;g.fillRect(x,y,w,h);
      g.fillStyle="#142244";g.fillText(label,x+w/2,y+h-26,w-12);
      g.fillStyle=teams.length===labels.length?uniforms.resolve(teams[i],"allstar").away.cap:"#23457f";
      g.fillRect(x+w*.21,y+h-15,w*.58,4);
    }
    return {c,cell(i,fn){
      g.save();g.translate(w*(i%cols)+w/2,Math.floor(i/cols)*h+h-65);
      g.beginPath();g.rect(-w/2,65-h,w,h-55);g.clip();fn(g);g.restore();
    }};
  }
  // Render directly with the live game's draw functions. No canvas substitutions.
  function actor(g,fn,obj,scale,foot){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.save();ctx.translate(640,610);ctx.scale(scale,scale);ctx.translate(-obj.x,-obj.y-foot);fn();ctx.restore();
    g.drawImage(canvas,-640,-610);
  }
  function field(g,side,action,dir,x,y,height,t=0,age=0,show=false){
    const m={team:side,x,y,height,dir,action,time:t,seed:2,runner:show||action.startsWith("runner"),show,cheer:1,
      phase:.47,stride:t,level:1,age,worldHeight:height,dirt:true,
      moving:["run","sprint","runnerRun","runnerPass"].includes(action),speed:265};
    FieldMotion.cue(m,action,age,.36);
    const pose=FieldMotion.render(g,m);
    check(Number.isFinite(pose?.top),action+" failed");
    return pose;
  }
  async function match(a,b,mode="versus"){
    if(gamePhase!=="menu")showMenu();
    clock(now+=30000);
    awayPresetSelect.value=a;homePresetSelect.value=b;modeSelect.value=mode;
    startGame(mode);
    check(gamePhase==="playing"&&gameMode===mode,[a,b,mode,gamePhase,message].join(" "));
    gameShow.reset();inputLockedUntil=0;
    await uniforms.ready;
    for(const [side,id,other] of [["away",a,b],["home",b,a]]){
      const alt=(side==="home"&&a===b)||(id==="samurai"&&other==="dodgers")||(id==="tigers"&&other==="dendos");
      const key=id+(alt?"-second":"");
      check(uniforms.team(side).key===key,key+" resolution");
      for(const kind of ["extra","field","pitch","bat"]){
        const part=uniforms.image(side,kind);
        const img=kind==="field"?part?.img:part?.[0]?.image||part;
        check(img?.src.endsWith("/"+key+"-"+kind+".webp")&&img.naturalWidth>0,key+" "+kind);
      }
    }
    check(uniforms.team("away").jersey!==uniforms.team("home").jersey,"clash");
    draw();
  }
  await document.fonts.ready;
  // Switch before image decoding completes. Old promises must not change the new pair.
  for(const id of teams){
    awayPresetSelect.value=id;
    awayPresetSelect.dispatchEvent(new Event("change"));
  }
  await uniforms.ready;
  check(uniforms.image("away","field").img.uniform.key==="dendos","stale image after rapid selection");
  const labels=teams.map(t=>teamPresets[t].label);
  const primary=board(238,515,5,labels),second=board(238,515,5,labels),bats=board(266,395,5,labels);
  const fielders=board(240,542,5,labels);
  for(const [i,id] of teams.entries()){
    await match(id,id);
    activePitcher={...activePitcher,throws:"R"}; activeBatterSide="R";
    for(const [side,plate] of [["away",primary],["home",second]]){
      battingTeam=side==="away"?"home":"away";
      plate.cell(i,g=>{
        g.beginPath();g.ellipse(0,-3,86,11,0,0,2*Math.PI);g.fillStyle="#26345128";g.fill();
        actor(g,drawPitcher,pitcher,3.12,72);
      });
    }
    battingTeam="away";
    bats.cell(i,g=>actor(g,drawBatter,batter,1.56,58));
    if(id==="allstar"){
      const kit=uniforms.team("away"),alt=uniforms.team("home");
      check(kit.mark==="star"&&kit.thread==="#ff268a"&&kit.trim===kit.thread&&kit.seam===kit.thread,"pink star and trim");
      check(kit.jersey==="#222b63"&&kit.cap===alt.cap&&kit.pants===alt.jersey&&kit.thread===alt.thread,"midnight and alternate");
      const lineup=board(294,470,4,["投手","打者","野手","セカンド"]);
      battingTeam="home";
      lineup.cell(0,g=>actor(g,drawPitcher,pitcher,2.82,72));
      battingTeam="away";
      lineup.cell(1,g=>actor(g,drawBatter,batter,1.76,58));
      lineup.cell(2,g=>field(g,"away","ready",0,0,0,334));
      lineup.cell(3,g=>actor(g,drawPitcher,pitcher,2.82,72));
      save("midnight",lineup.c);
    }
    fielders.cell(i,g=>{
      field(g,"away","ready",0,0,-241,210);
      field(g,"away","runnerRun",7,-21,0,203,.13);
    });
  }
  for(const [key,b] of Object.entries({regular:primary,second,batters:bats,fielders}))save(key,b.c);
  const motion=board(306,310,4,["投球開始","足上げ","リリース直前","投球後","構え","スイング","インパクト","打撃後",
    "走行","ゴロ捕球","フライ捕球","送球","全力疾走","滑り込み","飛びつき","本塁通過"]);
  await match("samurai","dendos");
  resetBall();resetSwing();
  activePitcher={...activePitcher,throws:"L"};activeBatterSide="L";
  check(setPitcherReady(),"pitch ready");
  startPitch("normal");
  const release=pendingPitch.releaseTime;
  for(const [i,t] of [0,480,904,1000].entries()){
    if(i===3){clock(release);releasePendingPitch()}
    clock(release-940+t);
    motion.cell(i,g=>actor(g,drawPitcher,pitcher,1.34,96));
  }
  motion.cell(4,g=>actor(g,drawBatter,batter,.99,58));
  startSwing(gameNow(),"strong");
  for(const [i,t] of [swingTimeAtProgress(.38),swingTimeAtProgress(.62),381].entries()){
    clock(swingState.startTime+t);
    motion.cell(i+5,g=>actor(g,drawBatter,batter,1,58));
  }
  for(const [i,[name,d,time,age]] of [["run",1,.21,0],["groundCatch",7,1,0],["flyCatch",1,1,0],["throw",7,1,-.06],
    ["runnerRun",6,.23,0],["runnerSlide",7,1,0],["runnerDive",7,1,0],["runnerPass",7,.57,0]].entries()){
    motion.cell(i+8,g=>field(g,i<4?"home":"away",name,d,0,0,174,time,age));
  }
  save("motion",motion.c);
  const series=["守備走行","捕球","送球","疾走","滑り込み","本塁打演出"];
  const sequence=board(264,250,4,series.flatMap(label=>[1,2,3,4].map(n=>label+"  "+n)));
  for(const [row,[action,dir,ages]] of [
    ["run",7,[0,.23,.46,.76]],["groundCatch",7,[-.18,0,.12,.34]],
    ["throw",1,[-.32,-.18,-.06,.14]],["runnerRun",6,[0,.24,.48,.75]],
    ["runnerSlide",7,[-.35,-.16,0,.25]],["sprint",1,[0,.22,.47,.68]]
  ].entries())for(const [i,t] of ages.entries()){
    sequence.cell(row*4+i,g=>field(g,row===3||row===4?"away":"home",action,dir,dir===1?13:-16,0,152,1+t,t,row===5));
  }
  save("sequence",sequence.c);
  const special=board(314,316,4,["バント","死球","左投手","右打者"]);
  resetBall();resetSwing();startBuntStance();
  check(isBuntStanceActive(),"bunt");
  special.cell(0,g=>actor(g,drawBatter,batter,1,58));
  resetSwing();hbpPose.active=true;
  special.cell(1,g=>actor(g,drawBatter,batter,.96,58));hbpPose.active=false;
  special.cell(2,g=>actor(g,drawPitcher,pitcher,1.56,72));
  activeBatterSide="R";special.cell(3,g=>actor(g,drawBatter,batter,1,58));
  save("special",special.c);

  await match("tigers","dendos");
  function scene(key,time){
    gameShow.scene.t=time;gameShow.render(gameShow.scene);
    save(key,gameShow.layer.querySelector("canvas"));
    gameShow.reset();
  }
  gameShow.start("opening");scene("opening",1.2);
  gameShow.start("hr",{hr:true,team:"home",runs:1,batter:selected.home.batters[0].player.name,title:"ソロホームラン"},{score:{away:0,home:1}});
  scene("homer",gameShow.scene.goal+.22);

  await match("allstar","dodgers");draw();save("duel");
  for(const [key,type,dx,power,ratio,frame] of [["infield","grounder",-.56,.5,0,24],["outfield","fly",.4,.92,.74,155]]){
    await match("allstar","dodgers");
    bases.first=makeBaseRunner(selected.away.batters[1].player);
    defenseControlMode[fieldingTeam()]="auto";
    startDefensePlay(hitLabels[type],"hit",power,0,normalize({x:dx,y:-1}),ratio?{unifiedDistanceRatio:ratio}:null);
    const t=defenseState.startTime;
    for(let i=0;i<=frame;i++){clock(t+i*1000/60);updateDefensePlay(gameNow());if(!(i%4))draw()}
    check(defenseState.active,key+" play ended");
    draw();save(key);
  }
  await match("allstar","allstar");
  const p=uniforms.team("away"),q=uniforms.team("home");
  check(changePitcher("home","yamamoto"),"relief");

  const bench=()=>getAvailableBenchEntries("away")[0].player;
  check(substituteCurrentBatter("away",bench()),"pinch hit");
  bases.first=makeBaseRunner(selected.away.batters[1].player);
  check(substituteRunner("away","first",bench()),"pinch run");
  check(substituteDefender("home","SS",getAvailableBenchEntries("home")[0].player),"defense");
  draw();changeSide();draw();
  check(battingTeam==="home"&&p===uniforms.team("away")&&q===uniforms.team("home"),"side change");
  finishGameEnd();check(gamePhase==="gameover","end");
  matchReport.open();
  const badges=document.querySelectorAll("#matchReport .scoreStrip b");
  check(badges.length===2&&badges[0].style.background!==badges[1].style.background,"result badges");
  matchReport.hide();
  await match("allstar","allstar");await match("tigers","dendos");
  for(const a of teams)for(const b of teams)await match(a,b);
  for(const mode of ["single","watch","practice","pitchPractice","homerDerby"])await match("dodgers","samurai",mode);
  const start=performance.now();
  let calls=0;
  const random=Math.random;
  Math.random=()=>{calls++;return random()};
  for(let i=0;i<1000;i++)field(ctx,i%2?"away":"home",i%2?"runnerRun":"run",i%8,430,454,112,i*.01);
  Math.random=random;
  check(!calls,"renderer used RNG");
  const ms=performance.now()-start;
  return {snaps,ms};
}
(async()=>{
  const boot=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],{cwd:root,encoding:"utf8"});
  assert(boot.includes("Game ready: "+url));console.log(boot.trim());
  const browser=await chromium.launch({headless:true,executablePath:process.argv[2]||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:960}});
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
    page.on("console",m=>{if(m.type()==="warning"&&m.text().includes("ユニフォーム"))errors.push(m.text())});
    await page.addInitScript(()=>{
      let seed=105;
      Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      window.requestAnimationFrame=()=>0;
    });
    await page.goto(url);
    const {snaps,ms}=await page.evaluate(check);
    assert.deepEqual(errors,[]);
    fs.mkdirSync(out,{recursive:true});
    for(const [name,data] of Object.entries(snaps))fs.writeFileSync(path.join(out,name+".png"),Buffer.from(data,"base64"));
    console.log("25 pairings, changes, rematches, practice, animations passed.",Object.keys(snaps),"1000 draws (ms)",ms);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
