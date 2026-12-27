'use strict';
const E=require('../audit35/engine');
const combined={
 F11:[6,1,0,2,3],F12:[6,1,0,3,3],F7:[6,1,0,2,4],F8:[0,1,0,2,0],F9:[6,0,0,1,3],F10:[0,0,0,2,3],
 F1:[1,1,1,1,0],F2:[4,2,1,2,3],F3:[4,2,1,2,4],F4:[4,2,2,1,0],F5:[1,1,0,3,3],F6:[3,3,3,3,4],
 CENTER0:[4,0,0,0,0],CENTER1:[4,0,0,0,0],CENTER2:[4,0,0,0,0]
};
const curves=[[1,.98,.85,.65,.50,.30,.10,0],[1,.99,.89,.72,.57,.32,.10,0],[1,1,.92,.77,.62,.35,.11,0],[1,1,.94,.82,.68,.40,.12,0]];
function config(v){
 const get=k=>v.startsWith(k)?Number(v.slice(k.length))||0:0;
 const [a,b,c,d,e]=combined[v]||['A','B','C','D','E'].map(get);
 return {a,b,c,d,e,back:get('BACK'),center:v==='CENTER0'?0:v==='CENTER2'?.5:1,
 speed:[1,.97,.95,.92,.90][d],width:1+b*.05,curve:curves[c],fix:v.startsWith('F')&&v!=='F0'||v==='FIX',reach:[0,0,0,.05,.10,.15,0,.1][e]};
}
function missingSample(previous,sweep,samples){
 let best=null;
 // Only run after the original nearest sample failed. No quality lookup.
 for(let j=0;j<=samples;j++){
  const u=j/samples,p=previous+sweep*u;
  if(p>maxRegularSwingContactProgress)break;
  const x=lerp(ball.prevX,ball.x,u),y=lerp(ball.prevY,ball.y,u);
  const bat=getBatSegment(p),batContact=closestPointOnSegment(x,y,bat.x1,bat.y1,bat.x2,bat.y2);
  if(best&&batContact.distance>=best.distanceToBat)continue;
  const h={x,y,swingProgress:p,batContact,distanceToBat:batContact.distance};
  if(!getSwingReach(h).isContact)continue;
  best=h;
  if(window.battingAnalyzer?.recording())best.analysis={sampleRatio:u,samples,bat};
 }
 return best;
}
function apply(s,v){
 const cfg=config(v),{a,b,c,d,e,back,center,width,curve,speed,fix,reach}=cfg;
 const edit=(x,y)=>s=E.replace(s,x,y);
 if(fix){
  edit('function findBestSwingContact() {',missingSample+'\nfunction findBestSwingContact() {');
  edit('  return bestHit;\n}',`  if(bestHit&&!isBuntStanceActive()&&Math.abs(ball.y-field.plateY)<230&&!getSwingReach(bestHit).isContact){
    bestHit=missingSample(previousProgress,sweep,samples*2)??bestHit;
  }
  return bestHit;
}`);
 }
 if(a||b||back){
 const front=['extension','extension*1.25','extension*1.5','extension*1.75','Math.max(extension,([8,10,12,15,18,21,24,27,30,33][meet-1]??0)*scale)','extension+7.5*scale','extension+4*scale'][a];
 const rear=['extension','extension*1.1','extension*1.2','extension+3*scale'][back];
 edit('  const extension = baseExtension * 1.44;', '  const extension = baseExtension * 1.44;const front='+front+',rear='+rear+';');
 edit('sidePad) * zoneScale, 14 * scale, 50 * scale);','sidePad) * zoneScale, 14 * scale, 50 * scale)*'+width+';');
 edit('sidePad * 0.85) * zoneScale, 10 * scale, 40 * scale);','sidePad * 0.85) * zoneScale, 10 * scale, 40 * scale)*'+width+';');
 edit('22 * scale + extension;', '22 * scale + rear;');
 s=s.replaceAll('y: plateTop - extension','y: plateTop - front');
 edit('function getPolygonCenter(points = []) {',`function getBattingZoneCenter(points){
   const p=getPolygonCenter(points);
   p.y+=${center}*((points[2].y-points[0].y)-(points[3].y-field.plateY-22*field.plateScale))/3;
   return p;
 }
 function getPolygonCenter(points = []) {`);
 s=s.replace('points,getPolygonCenter(points),getGoodContact','points,getBattingZoneCenter(points),getGoodContact').replace('const center = getPolygonCenter(points);','const center = getBattingZoneCenter(points);');
 }
 if(c){
 const old=s.split('  const scoreCurve = [')[1].split('  ];')[0];
 edit('  const scoreCurve = ['+old+'  ];','  const scoreCurve = '+JSON.stringify([0,20,50,80,100,130,170,190].map((rate,j)=>({rate,score:curve[j]})))+';');
 }
 if(d){
 edit('const actualPitchSpeedReductionScale = 0.72;','const easeSpeed='+speed+';const actualPitchSpeedReductionScale = 0.72*easeSpeed;');
 edit('const bendStrength = (0.11 + Math.sin(progress * Math.PI) * 0.07) * ability;', 'const bendStrength = (0.11 + Math.sin(progress * Math.PI) * 0.07) * ability * easeSpeed ** 2;');
 s=s.replaceAll('4.25 * ability * pitchBendEffect','4.25 * ability * pitchBendEffect * easeSpeed').replaceAll('6.1 * pitchBendEffect','6.1 * pitchBendEffect * easeSpeed');
 edit('ratingEffect * staminaMultiplier * frameScale * accelerateScale;', 'ratingEffect * staminaMultiplier * frameScale * accelerateScale * easeSpeed;');
 }
 if(e===1||e===2)edit('const batLengthMultiplier = 0.648 * 0.85 * 0.9;', 'const batLengthMultiplier = 0.648 * 0.85 * 0.9*'+(1+e*.05)+';');
 if(e===6)edit('const batThicknessMultiplier = 1.5;', 'const batThicknessMultiplier = 1.5*1.05;');
 if(v==='F7'||v==='F9')edit('? edgeStrikeContactTuning.outsideReferenceReachBonus','? edgeStrikeContactTuning.outsideReferenceReachBonus * 1.08');
 if(reach){
  edit('  const naturalContactRange = baseContactRange','  const originalRange = baseContactRange');
  edit('  const contactRescueExtension = ball.radius * 2;',`  const extra=outsideContactPoint&&!outsideStrikeZone&&!isBuntStanceActive()?Math.min(12,originalRange*${reach}*clamp(getOutsideContactDepth(bestHit.x)/40,0,1)):0;
  const naturalContactRange=originalRange+extra;
  const contactRescueExtension = ball.radius * 2${e===7?'-extra':''};`);
 }
 return s;
}
module.exports=apply;Object.assign(module.exports,{config,combined,curves,missingSample});
