'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),E=require('../audit35/engine');
const [job,v='base',count]=process.argv.slice(2),dir='backups/stage4f3/';
fs.mkdirSync(dir,{recursive:true});
const ref='d531f9641cdcc752bd93a55e7c1de34dfcbc0bee';
const old=()=>cp.execFileSync('git',['show',ref+':script.js'],{encoding:'utf8',maxBuffer:4000000}).replaceAll('\r','');
const source=v==='base'?old():E.read('script.js');
const names=['base','A','B','C','D','E','live','k1','k2','k3'];
if(!names.includes(v)||!['grid','manual','scan','cliff','league','confirm','parks','check'].includes(job))throw Error(job+' '+v);
const file=dir+job+'-'+v+'.jsonl',tmp=file+'.'+process.pid+'.tmp',fd=fs.openSync(tmp,'w');
const emit=r=>fs.writeSync(fd,JSON.stringify(r)+'\n');
let variant=source;
if(!['base','live'].includes(v)) variant=E.replace(source,'const impactPreset = "final";','const impactPreset = "'+v+'";');
if(['league','parks','confirm','check'].includes(job)){
 // 既存の対戦・記録ハーネスにシード、球場と観測項目だけを追加する。
 const mod={};
 let js=E.replace(E.read('tests/stage4d-audit/cpu.js'),'small\'?20:320','small\'?20:'+Number(count||100));
 js=E.replace(js,'if(craft)g=',`g=g.replace('357000+pair','${job==='check'?3183000:job==='confirm'?2655000:job==='parks'?2410000:1941250}+pair')
 .replace('    args.setup?.(i);','    ${job==='parks'?'applyStadiumPreset(Object.keys(stadiumPresets)[Math.floor(i/2)%Object.keys(stadiumPresets).length]);':''}args.setup?.(i);')
 .replace('mode,first:firstBatTeam','mode,park:getCurrentStadium().id,first:firstBatTeam')
 .replace('v:f.exitSpeedKmh','wall:!!f.wallHit,angle:f.launchAngleDegrees,fence:!!f.fenceOver,v:f.exitSpeedKmh');if(craft)g=`);
 js=E.replace(js,'T:c.timingScore','score:getSwingExecutionGrade(c)?.score,T:c.timingScore');
 js=E.replace(js,'role:d.chosenFielder?.role,caught:','shock:d.hardImpact?.kind,role:d.chosenFielder?.role,caught:');
 new Function('module','require',js)(mod,require);
 mod.exports(variant,job,emit,0,1);
}else require('./grid')(variant,job,emit,+count);
fs.closeSync(fd);fs.renameSync(tmp,file);console.log(job,v);
