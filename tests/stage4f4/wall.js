'use strict';
// Practice stops the extra-base read. Play the measured wall candidates again
// under the regular game's automatic baserunning from the start of defense.
const fs=require('node:fs'),E=require('../audit35/engine'),assert=require('node:assert/strict');
const dir='backups/stage4f4/',v=process.argv[2]||'live';
const src=v==='base'?require('node:child_process').execFileSync('git',['show','12a2407:script.js'],{encoding:'utf8',maxBuffer:4e6}):E.read('script.js').replace('const strikePreset = "final";','const strikePreset = "'+(v==='live'?'final':v)+'";');
const pool=new Set(fs.readFileSync(dir+'grid-'+v+'.jsonl','utf8').trim().split('\n').map(JSON.parse)
 .filter(r=>r.direct&&r.method==='strong'&&!r.foul).map(r=>r.slot));
const mod={};
const change=E.replace(E.read('tests/stage4f4/grid.js'),'const result=begin(...args)',`
   assert.equal(getCurrentStadium().id,"fireworks");
   gameMode="single";playerTeam=battingTeam;defenseControlMode={home:"auto",away:"auto"};
   const result=begin(...args)`);
new Function('require','module',change)(require,mod);
const results=[];
mod.exports(src,'grid',r=>results.push(r),+process.argv[3],r=>pool.has(r.slot));
const counts={};
for(const r of results) {
 const k=r.result+(r.lost2?'-out':'');
 counts[k]=(counts[k]||0)+1;
}
console.log(v,results.length,counts);
fs.writeFileSync(dir+'wall-'+v+'.jsonl',results.map(r=>JSON.stringify(r)).join('\n')+'\n');
