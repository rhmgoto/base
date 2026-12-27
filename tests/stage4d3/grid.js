'use strict';
// Same isolated practice driver including defense and official hit recording as 4-D.2.
const E=require('../audit35/engine');
module.exports=(source,rows,emit)=>{
 let code=E.read('tests/stage4d1-audit/grid.js');
 const edit=(a,b)=>code=E.replace(code,a,b);
 edit(' const m={};new Function',` change('const r=resolve(c,...args);', 'const r=resolve(c,...args); Object.assign(a,c.swingTiming?.course,{rescue:c.contactRescueUse,grade:getSwingExecutionGrade(c)?.score});');
 change('   return orig(dt);', '   if(ball.inPitch){a.trace=(Math.imul(31,a.trace||0)+Math.round(ball.x*1e5)+Math.imul(371,Math.round(ball.y*1e5)))>>>0;a.frames=(a.frames||0)+1;}return orig(dt);');
 change(' E.simulate(', " edit('if (ball.inPitch && settings.position!==\\\"current\\\") Object.assign(batter,batterPosition(settings.position));','if (ball.inPitch && settings.position!==\\\"current\\\") { const target=batterPosition(settings.position),origin=batterPosition(\\\"initial\\\"),frac=a.move?clamp((getPitchProgress()-.1)/.65,0,1):1;Object.assign(batter,target);if(frac<1){batter.x=origin.x+frac*(target.x-origin.x);batter.y=origin.y+frac*(target.y-origin.y);} }');\\n E.simulate(");
 const m={};new Function`);
 const m={};new Function('module','require',code)(m,require);
 m.exports(source,rows,a=>{
  for(const key of 'profile pre before built origin target field catch initial lastPoint land pass infield outfield home roster'.split(' '))delete a[key];
  emit(a);
 },()=>{},'live','timing');
};
