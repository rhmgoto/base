'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),E=require('../audit35/engine');
const [job,v='base',count]=process.argv.slice(2),dir='backups/stage4f4/';
fs.mkdirSync(dir,{recursive:true});
const ref='12a2407d628d20f7f4512e2b6a38c5f8711670ad';
const old=()=>cp.execFileSync('git',['show',ref+':script.js'],{encoding:'utf8',maxBuffer:4000000}).replaceAll('\r','');
const source=v==='base'?old():E.read('script.js');
const names=['base','A','B','C','D','E','live','d24','d17','low','test'];
if(!names.includes(v)||!['grid','manual','scan','cliff','focus','border','move','blind','league','confirm','parks','check'].includes(job))throw Error(job+' '+v);
const file=dir+job+'-'+v+'.jsonl',tmp=file+'.'+process.pid+'.tmp',fd=fs.openSync(tmp,'w');
const emit=r=>fs.writeSync(fd,JSON.stringify(r)+'\n');
let variant=source;
if(!['base','live'].includes(v)) variant=E.replace(source,'const strikePreset = "final";','const strikePreset = "'+v+'";');
if(['league','parks','confirm','check'].includes(job)){
 // 既存の対戦・記録ハーネスにシード、球場と観測項目だけを追加する。
 const mod={};
 let js=E.replace(E.read('tests/stage4d-audit/cpu.js'),'small\'?20:320','small\'?20:'+Number(count||100));
 js=E.replace(js,'if(craft)g=',`g=g.replace('357000+pair','${job==='check'?4816000:job==='confirm'?4975120:job==='parks'?5394120:4371100}+pair')
 .replace('    args.setup?.(i);','    ${job==='parks'?'applyStadiumPreset(Object.keys(stadiumPresets)[Math.floor(i/2)%Object.keys(stadiumPresets).length]);':''}args.setup?.(i);')
 .replace('mode,first:firstBatTeam','mode,park:getCurrentStadium().id,first:firstBatTeam')
 .replace('v:f.exitSpeedKmh','wall:!!f.wallHit,angle:f.launchAngleDegrees,fence:!!f.fenceOver,v:f.exitSpeedKmh');if(craft)g=`);
 js=E.replace(js,'T:c.timingScore','score:getSwingExecutionGrade(c)?.score,T:c.timingScore');
 js=E.replace(js,'role:d.chosenFielder?.role,caught:','direct:!!(d.wallContactTime!=null&&d.battedBall?.wallHit),twoOut:d.completedThrowOuts?.some(x=>x.targetBase==="second"&&x.startBase==="batter"),shock:d.hardImpact?.kind,role:d.chosenFielder?.role,caught:');
 new Function('module','require',js)(mod,require);
 mod.exports(variant,job,emit,0,1);
}else require('./grid')(variant,job,emit,+count);
fs.closeSync(fd);fs.renameSync(tmp,file);console.log(job,v);
