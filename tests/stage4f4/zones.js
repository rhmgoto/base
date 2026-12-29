'use strict';
// Define pitch opportunities even on misses. Replay the same inputs without a swing.
const E=require('../audit35/engine'),fs=require('node:fs'),{plans}=require('./grid');
let ui=E.replace(E.read('batting-analyzer.js'),'startPitch(settings.pitchType,{ targetX,','startPitch(settings.pitchType,{ pitcherX:640+settings.release,targetX,');
ui=E.replace(ui,'throws:settings.throws||arm.throws','stuff:settings.stuff,throws:settings.throws||arm.throws');
ui=E.replace(ui,'        update(settings.dt||tickMs);','        if(ball.inPitch&&isBallInStrikeZone())settings.strike=true;update(settings.dt||tickMs);');
function classify(rows){
 const cache=new Map();
 return rows.map(a=>{
  const k=JSON.stringify([a.side,a.M,a.P,a.throws,a.position,a.targetX,a.release,a.pitchType,a.curve,a.speed,a.stuff]);
  if(!cache.has(k)){
   const setting={...a,method:'take',batterId:a.P===19?'bonds':'otani',pitcherId:'shohei',course:'x',mode:'stage4',meet:a.M,power:a.P,dt:a.input?tickMs:5,observe:true,exact:true,delay:0};
   const u=window.battingAnalyzer.runTrial(setting);
   cache.set(k,{yellow:u.timeInside>0,strike:!!setting.strike||u.pitch.result.label.includes('ストライク')});
  }
  return cache.get(k);
 });
}
for(const j of ['grid','manual']){
 const rows=E.simulate(ui,classify,plans(j));
 fs.writeFileSync('backups/stage4f4/'+j+'-zones.json',JSON.stringify(rows));
 console.log(j,rows.length,rows.filter(r=>r.strike).length,rows.filter(r=>r.yellow).length);
}
