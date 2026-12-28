'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),E=require('../audit35/engine');
const [job,v='base',count]=process.argv.slice(2),dir='backups/stage4f2/';
fs.mkdirSync(dir,{recursive:true});
const ref='2feefd2a8d556757cf769b24bb31f29655cbc6a6';
const old=()=>cp.execFileSync('git',['show',ref+':script.js'],{encoding:'utf8',maxBuffer:4000000}).replaceAll('\r','');
const source=v==='base'?old():E.read('script.js');
const valid=job==='scale'?['base','92','95','96','98','100']:['base','before','A','B','C','D','live'];
if(!valid.includes(v)||!['grid','league','confirm','parks','scale','power'].includes(job))
 throw new Error('Usage: node tests/stage4f2/run.js grid|league|confirm|parks|scale|power variant [count]');
const file=dir+job+'-'+v+'.jsonl',tmp=file+'.'+process.pid+'.tmp',fd=fs.openSync(tmp,'w');
const emit=r=>fs.writeSync(fd,JSON.stringify(r)+'\n');
let variant=source;
if(['before','A','B','C','D'].includes(v)) variant=E.replace(source,'const defaultReward = "final";','const defaultReward = "'+v+'";');
if(job==='scale' && v!=='base')variant=E.replace(source,'carry: .96, focus: true','carry: '+Number(v)/100+', focus: true');
if(job==='league'||job==='parks'||job==='confirm'){
 // 既存の対戦・記録ハーネスにシード、球場と観測項目だけを追加する。
 const mod={};
 let js=E.replace(E.read('tests/stage4d-audit/cpu.js'),'small\'?20:320','small\'?20:'+Number(count||100));
 js=E.replace(js,'if(craft)g=',`g=g.replace('357000+pair','${job==='confirm'?2655000:job==='parks'?2410000:1941250}+pair')
 .replace('    args.setup?.(i);','    ${job==='parks'?'applyStadiumPreset(Object.keys(stadiumPresets)[Math.floor(i/2)%Object.keys(stadiumPresets).length]);':''}args.setup?.(i);')
 .replace('mode,first:firstBatTeam','mode,park:getCurrentStadium().id,first:firstBatTeam')
 .replace('v:f.exitSpeedKmh','wall:!!f.wallHit,fence:!!f.fenceOver,v:f.exitSpeedKmh');if(craft)g=`);
 js=E.replace(js,'T:c.timingScore','score:getSwingExecutionGrade(c)?.score,T:c.timingScore');
 new Function('module','require',js)(mod,require);
 mod.exports(variant,job,emit,0,1);
}else require('./grid')(variant,job,emit,+count);
fs.closeSync(fd);fs.renameSync(tmp,file);console.log(job,v);
