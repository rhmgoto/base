'use strict';
const E=require('../audit35/engine');
const config=v=>{
 let a=0,b=0,c=0,d=0,e=0;
 if(v.startsWith('R'))[a,b,c,d,e]=[
 [0,0,0,0,0],[5,0,0,0,0],[5,8,0,0,0],[5,8,1,0,0],[5,8,0,0,3],
 [5,8,1,0,3],[5,8,1,1,3],[5,6,1,0,1],[5,7,3,0,2],
 [5,8,1,0,2],[5,6,2,0,3],[5,7,1,0,3],[5,8,1,0,6],[5,8,1,0,7],[5,8,1,0,8]
 ][+v.slice(1)];
 else ({a,b,c,d,e}={a,b,c,d,e,[v[0].toLowerCase()]:+v.slice(1)});
 return {a,b,c,d,e};
};
function basic(e,a){
 const x=Math.abs(e),sign=Math.sign(e),u=Math.min(x/260,1);
 if(a<2){const k=Math.max(0,Math.min(1,(x-15)/13));return sign*Math.atan((.24+1.08*u)*(a===1?k*k*(3-2*k):+(x>20.8)))*180/Math.PI}
 if(a===2)return sign*Math.min(70,.71*x);
 if(a===3)return sign*68*Math.tanh((.35*x+.010*x*x)/68);
 if(a===4)return sign*65*Math.tanh(.92*x/65);
 return Math.atan(e*.0155)*180/Math.PI;
}
function scatterScale(s,c){
 if(c===4)return .8+.32*(1-s)**2;
 return 1-[0,.15,.3,.43][c]*s*s*(3-2*s);
}
function initial(timingPull,spin,launchAngle,contact){
 const {a,b,c,d}=dirConfig;
 const u=Math.abs(timingPull);
 const spread=launchAngle<15?.2+clamp(spin,0,1)*.1:0;
 const p=launchAngle<22?.56:.42;
 const openRoll=u<.46?Math.random():1;
 const open=openRoll<p?(Math.random()<.5?-1:1)*randomBetween(.26,launchAngle<18?.74:.56):0;
 const one=randomBetween(-1,1),two=randomBetween(-1,1),three=randomBetween(-1,1);
 const g=(1-u*.82),s=contact?.sweetSpotScore??1;
 let wobble=one*(.3+spread)*g,rotation=two*.18*spin*g;
 let wide=open;
 if(b===4&&openRoll>=p*.45)wide=0;
 if(b===5)wide*=.45;
 if(b===6){wide*=.49;wobble*=.9}
 const scale=scatterScale(s,c);
 const dir=-getPullSide();
 const raw=basic(timingPull*260,a)*dir;
 const lane=d?clamp((contact.x-field.plateX)/52.34,-1,1)*d*2.5:0;
 const vertical=launchAngle<8?.65-three*.09:launchAngle<22?1.01-three*.15:.93-three*.15;
 let delta=0,turn=0;
 if(b===7||b===8){
   const radius=b===7?34:31;
   delta=(radius*(one+three)*.5 + (b===8?open*25:0))*scale;
   turn=two*spin*6*scale;
 }else if(b!==9){
   const k=([1,.75,.60,.5][b]??1)*scale;
   const base=(a<2?Math.tan(raw*Math.PI/180)/vertical:Math.tan(raw*Math.PI/180));
   const biased=base+k*(wide+wobble)/vertical;
   delta=Math.atan(biased)*180/Math.PI-raw;
   turn=Math.atan(biased+k*rotation/vertical)*180/Math.PI-raw-delta;
 }
 if(!a&&!d&&b<7&&u>=.24&&Math.sign(raw+delta+turn)!==Math.sign(raw)){
   turn=Math.atan2(Math.sign(raw)*(.18+u*.32),vertical)*180/Math.PI-raw-delta;
 }
 const angle=clamp(raw+lane+delta+turn,-85,85);
 return {x:Math.sin(angle*Math.PI/180),y:-Math.cos(angle*Math.PI/180)};
}
function redirected(base,target,profile,stage){
 if(!profile||!base||!target||profile.isBunt||profile.isFoul||!profile.preserveUnifiedDirection)return target;
 if(dirConfig.e>=6&&stage==='line'){
   const sign=dirConfig.e===6?Math.sign(base.x):Math.tanh(base.x/(dirConfig.e===8?.06:.105));
   const angle=Math.atan2(Math.abs(target.x),-target.y)*sign;
   return {x:Math.sin(angle),y:-Math.cos(angle)};
 }
 let factor=[1,.75,.5,1-.68*(profile.directionSweet??1),profile.launchAngle>32?.76:.38,0,1-.68*(profile.directionSweet??1),1-.68*(profile.directionSweet??1),1-.68*(profile.directionSweet??1)][dirConfig.e];
 if(stage==='kind'&&dirConfig.e)factor*=.65;
 if(dirConfig.b===9)factor=0;
 if(factor===1)return target;
 const start=Math.atan2(base.x,-base.y);
 const end=Math.atan2(target.x,-target.y);
 const a=start+(end-start)*factor;
 return {x:Math.sin(a),y:-Math.cos(a)};
}
function variant(src,v){
 const cfg=config(v);
 const edit=(x,y)=>src=E.replace(src,x,y);
 const old=src.slice(src.indexOf('function getPhysicsHitDirection('),src.indexOf('function keepClearTimingDirection('));
 edit(old,'const dirConfig='+JSON.stringify(cfg)+';\n'+[basic,scatterScale,initial,redirected].join('\n')+'\n'+old.replace('function getPhysicsHitDirection','function originalPhysics')+
 'function getPhysicsHitDirection(timingPull,spin,launchAngle,contact){return contact?.swingTiming&&getCurrentSwingType()!=="bunt"?initial(timingPull,spin,launchAngle,contact):originalPhysics(timingPull,spin,launchAngle)}\n');
 edit('getPhysicsHitDirection(timingPull, spin, launchAngle);','getPhysicsHitDirection(timingPull, spin, launchAngle,contact);');
 edit('exitVelocity: finalExitVelocity,','directionSweet:impactScore,exitVelocity: finalExitVelocity,');
 edit('result.direction = nudgeGoodContactDirectionFair(', 'if(contact.swingTiming)result.direction=redirected(contact.battedProfile?.direction,result.direction,result.battedProfile,"kind");\n  result.direction = nudgeGoodContactDirectionFair(');
 edit('direction = getLineLinerDirection({ ...(battedProfile || {}), direction });','direction = redirected(direction,getLineLinerDirection({ ...(battedProfile || {}), direction }),battedProfile,"line");');
 edit('direction = getVariedFlyLandingDirection(direction, battedProfile, {','direction = redirected(direction,getVariedFlyLandingDirection(direction, battedProfile, {');
 edit('isFenceEdgeFly\n    });\n  }\n  const isSoftDrop','isFenceEdgeFly\n    }),battedProfile,"fly");\n  }\n  const isSoftDrop');
 return src;
}
module.exports=Object.assign(variant,{config,basic,scatterScale});
