'use strict';
// Extend the existing Stage 4-D isolated practice driver. Do not touch the game for data collection.
const E=require('../audit35/engine');
module.exports=(source,rows,emit,geometry,v,job)=>{
 let code=E.read('tests/stage4d-audit/grid.js');
 const change=(key,value)=>code=E.replace(code,key,value);
 change('a.pre=xy(r.direction);',`const h=c.impact;
   if(h)Object.assign(a,{region:h.region,axis:h.t,start:h.start,end:h.end});
   a.pre=xy(r.direction);`);
 change("method:a.take?'take':'strong'","method:a.method||'strong'");
 change('...m.swingTiming.trial,','');
 code=code.replaceAll('m.swingTiming.','m.swingTiming?.');
 change('a.plan=a.forecast+settings.delay;',`a.plan=a.forecast+settings.delay;
          if(a.fps){
           const tick=1000/a.fps, goal=a.plan;
           let k=goal-120+a.phase*tick,j=0;
           while(k<goal){
            k+=tick*(a.frame==='drop'&&j===6?3:a.frame==='vary'?[.45,1.6,.75,1.2][j%4]:1);j++;
           }
           a.idealPlan=goal;a.plan=k;
          }`);
 change('const {M,P,speed',`if(a.player){
    const h=getAllHitters().find(h=>h.id===a.player);
    if(!h)throw Error(a.player);
    Object.assign(a,{M:h.meet,P:h.power,side:h.bats,run:h.run});
  }
  const {M,P,speed`);
 change("batterId:'otani'","batterId:a.player||'otani'");
 change('run:5,meet:', 'run:a.player?hitter.run:5,meet:');
 change('const grid=E.read',`edit('      setupDelivery(settings);','      if(a.parkId)applyStadiumPreset(a.parkId);if(a.club){applyTeamPresetMenuSelection(fieldingTeam(),a.club);selected[fieldingTeam()]=createSelectedTeam(menuSelection[fieldingTeam()]);}setupDelivery(settings);');
 const grid=E.read`);
 change('a.role0=d.chosenFielder?.role;', 'a.role0=d.chosenFielder?.role;if(a.club)a.roster=selected[fieldingTeam()].batters.map(b=>b.player.id).join(",");');
 change('a.field=xy(d.target);',`a.park=getCurrentStadium().id;a.field=xy(d.target);a.outcome=d.outcome?.label;a.home=xy(origin);`);
 change('const b=flight(...args);',`a.before=xy(args[1]);
   const b=flight(...args);
   a.built=xy(b.direction);a.origin=xy(b.origin);a.target=xy(b.target);
   a.stadium=getCurrentStadium().id;a.isBunt=+!!args[3]?.isBunt;`);
 const add=(x,y)=>source=E.replace(source,x,y);
 add('const ballPoint = getDefenseBallPoint(progress, eased, elapsedSeconds);',`const ballPoint = getDefenseBallPoint(progress, eased, elapsedSeconds);
  if(a.origin && !a.catch && !(defenseState.throw&&elapsedSeconds>=defenseState.throw.startTime)){
    const dx=ballPoint.x-a.origin[0],dy=a.origin[1]-ballPoint.y,r=Math.hypot(dx,dy);
    if(r>15 && !a.initial)a.initial=[ballPoint.x,ballPoint.y];
    if(r>=740&&!a.infield)a.infield=[ballPoint.x,ballPoint.y,elapsedSeconds];
    if(r>=1660&&!a.outfield)a.outfield=[ballPoint.x,ballPoint.y,elapsedSeconds];
    if(r>0)a.lastPoint=[ballPoint.x,ballPoint.y,elapsedSeconds];
  }`);
 if(source.includes('const dirConfig=')){
  add('const angle=clamp(raw+lane+delta+turn,-85,85);',`Object.assign(globalTrace(),{baseAngle:raw,afterCourse:raw+lane,afterNoise:raw+lane+delta,scale,turn});const angle=clamp(raw+lane+delta+turn,-85,85);`);
  source+='\nfunction globalTrace(){return a;}\n';
 }else if(v==='live'){
   change('if(m)Object.assign(a,', 'if(p.spray)Object.assign(a,{baseAngle:p.spray.base,afterCourse:p.spray.base,afterNoise:p.spray.base+p.spray.drift,scale:p.spray.scale,turn:p.spray.turn});if(m)Object.assign(a,');
 }else if(v==='R0'){
   add('const x = keepClearTimingDirection(sideBias + centerDrift + openGrassDrift,',`a.baseAngle=Math.atan2(sideBias,-vertical)*180/Math.PI;
   const x = keepClearTimingDirection(sideBias + centerDrift + openGrassDrift,`);
 }
 const m={};new Function('require','module',code)(require,m);
 m.exports(source,rows,emit,geometry);
};
