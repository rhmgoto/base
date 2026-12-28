'use strict';
// Replay only near-fence air catch candidates. A track flag is set only
// inside the actual warning area, after the outfielder's movement test.
const assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process');
const grid=require('./grid'),E=require('../audit35/engine');
const stats=['試験,方式,際候補捕球,際捕球,ジャンプ,直撃予測の際捕球,柵越え予測の際捕球'];
for(const job of ['grid','manual'])for(const v of ['base','live']){
 const src=v==='base'?cp.execFileSync('git',['show','d531f9641cdcc752bd93a55e7c1de34dfcbc0bee:script.js'],{encoding:'utf8',maxBuffer:4000000}).replaceAll('\r',''):E.read('script.js');
 const rows=fs.readFileSync('backups/stage4f3/'+job+'-'+v+'.jsonl','utf8').trim().split('\n').map(JSON.parse);
 const candidates=r=>r.method==='strong'&&r.trackCatch&&!r.foul;
 let n=0,catches=0,jumps=0,walls=0,hr=0;
 grid(src,job,r=>{
   assert(r.trackCatch && !r.direct && r.result===rows[r.slot].result);
   n++;catches+=r.track;jumps+=r.jump;walls+=r.wall*r.track;hr+=r.over*r.track;
 },0,r=>candidates(rows[r.slot]));
 assert.equal(n,rows.filter(candidates).length);
 stats.push([job,v,n,catches,jumps,walls,hr].join(','));
}
console.log(stats);
fs.writeFileSync('docs/stage4f3/track.csv','\ufeff'+stats.join('\n')+'\n');
