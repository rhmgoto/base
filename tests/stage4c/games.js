'use strict';
const E=require('./base'),write=E.writer('games');
let code=require('../stage4b/league')(E.read('tests/audit35/games.js'),'games');
code=E.replace(code,'scores:g.scores,players:', 'snapshot:g,scores:g.scores,players:');
code=E.replace(code,'err:c.timeDiff','bunt:!!r.battedProfile?.isBunt,side:activeBatterSide,edge:c.swingTiming?.edge,err:c.timeDiff');
code=E.replace(code,'record.push({...last,...flight','record.push({...last,...flight,grade:battingFeedback.grade');
const handler={...E,read:E.load,writer:()=>row=>{
 const {snapshot,lines,i,seed,draws,checksum,ticks,scores}=row;
 const {date,id,...official}=snapshot;
 const data=lines.filter(l=>l.t!=null&&!l.bunt).map(l=>[l.grade,l.m,l.p,l.k,l.err,l.t,l.s,l.d,l.z,l.q,l.v,l.angle,l.outcome,l.foul,l.side,l.x,l.edge]);
 write({i,seed,draws,checksum,ticks,scores,n:lines.length,plays:official.plays.length,official:E.hash(official),physics:E.hash(lines.map(({grade,...rest})=>rest)),data});
},simulate:(ext,fn,args,transform)=>E.simulate(ext,fn,args,()=>transform(E.load('script.js')))};
new Function("require","process",code)(id=>id==="./engine"?handler:require(id),{argv:['node','games','live',E.count||'320','0']});
