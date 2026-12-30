'use strict';
// Run after games.js. Replay real swings with a separate, temporary browser profile.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),cp=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../../backups/flight-variety');
const samples=Object.assign({},...fs.readdirSync(dir).filter(f=>/^after-\d+\.json$/.test(f))
  .map(f=>require(path.join(dir,f)).samples));
(async()=>{
  const url='http://127.0.0.1:8766/';
  const ready=cp.execFileSync('powershell',['-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{encoding:'utf8',windowsHide:true});
  console.log(ready.trim());assert(ready.includes('Game ready: '+url));
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:960}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const raf=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>fn.name==='gameLoop'?0:raf(fn);
    });
    await page.goto(url);
    await page.locator('[data-menu-mode=practice]').waitFor({state:'visible'});
    await page.evaluate(async()=>{
      audioSettings.soundEffects=audioSettings.bgm=false;
      await Promise.all([fireworksDefenseBackground.decode(),FieldMotion.ready,document.fonts.ready,duelMotion.ready]);
      gameClock.sampled=10000;
    });
    for(const key of ['liner','loft','wall','big','dip']){
      assert(samples[key],key);
      const {shots,...trace}=await page.evaluate(({s,key})=>{
        let rng=s.seed;
        Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
        gameClock.sampled+=800;
        modeSelect.value='watch';stadiumSelect.value='fireworks';firstBatSelect.value='away';
        awayPresetSelect.value=s.away;homePresetSelect.value=s.home;
        applyTeamPresetMenuSelection('away',s.away);applyTeamPresetMenuSelection('home',s.home);
        cpuAI.configure({away:s.lv,home:s.lv});startGame('watch');gameShow?.reset();
        battingTeam=s.battingTeam;activeBatter=s.batter;
        rng=s.seed;
        startDefensePlay(...s.args);
        const d=defenseState,h=d.battedBall,path=d.livePath,shots={};
        const guide=drawBattedBallGuide;
        drawBattedBallGuide=target=>{
          if((h.fenceOver||h.wallHit) && (d.clearedFence || Math.hypot(target.x-path.fence.point.x,target.y-path.fence.point.y)>.01))
            throw Error('Guide reveals stands '+key);
          return guide(target);
        };
        const end=Math.min(path.wallTime,path.groundTime);
        const positions={air:end*.55,approach:end-.1,edge:end,after:end+.25};
        let maxStep=0,last=null;
        for(let i=0;i<650 && defenseState===d && gamePhase==='defense';i++){
          const t=(gameNow()-d.startTime)/1000;
          const camera=matchView.camera();
          if(t<end && (key==='liner'||key==='loft') && (camera.mode==='本塁打'||message.includes('飛距離')))throw Error('Early reveal '+key);
          if(last && t<end+.54)maxStep=Math.max(maxStep,Math.hypot(camera.x+ball.x*camera.scale-last.x-ball.x*last.scale,camera.y+ball.y*camera.scale-last.y-ball.y*last.scale));
          last=camera;
          for(const [name,time] of Object.entries(positions))if(t>=time && !shots[name]){
            draw();
            const c=document.createElement('canvas');c.width=800;c.height=538;
            c.getContext('2d').drawImage(canvas,0,0,c.width,c.height);
            shots[name]=c.toDataURL('image/jpeg',.94).split(',')[1];
          }
          if(t>end+.6)break;
          gameClock.sampled+=tickMs;update(tickMs);
        }
        drawBattedBallGuide=guide;
        return {shots,angle:h.launchAngleDegrees,speed:h.exitSpeedKmh,dist:h.flightDistanceMeters,
          over:!!d.clearedFence,wall:d.wallContactTime!=null,ground:d.surfaceContact==='ground',maxStep};
      },{s:samples[key],key});
      console.log(key,trace);
      for(const [name,data] of Object.entries(shots))fs.writeFileSync(path.join(dir,key+'-'+name+'.jpg'),Buffer.from(data,'base64'));
      assert.equal(trace.over,['liner','loft','big'].includes(key));
      if(key==='wall')assert(trace.wall);
      if(key==='dip')assert(trace.ground);
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
