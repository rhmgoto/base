'use strict';
// Replay only affected contacts in a private random stream. Never feed shadow results into live play.
const E=require('../audit35/engine');
module.exports=src=>{
 const original=require('./source').old();
 const f=original.slice(original.indexOf('function buildContactProfile(')).split('\n}')[0]+'\n}';
 src=E.replace(src,'const contact = buildContactProfile(bestHit, mode, true, reach);',
 'const contact = buildContactProfile(bestHit, mode, true, reach);if(contact.swingTiming?.course)contact.baseCopy=baseContact(bestHit,mode,false,reach);');
 return src+'\n'+f.replace('function buildContactProfile','function baseContact')+'\n'+instrumentPlay;
};
function instrumentPlay(c,resolve,log){
 if(!c.baseCopy)return resolve(c);
 const t=c.swingTiming.course;
 log.active=+(t.tq!==c.timingScore||c.swingTiming.relief!==c.baseCopy.swingTiming.relief);
 if(!log.active)return resolve(c);
 const orig=Math.random,values=[];
 try{
  Math.random=()=>{const v=orig();values.push(v);return v};
  const main=resolve(c);
  let i=0;
  Math.random=()=>values[i++]??.5;
  const before=resolve(c.baseCopy);
  const q=main.battedProfile?.unifiedQuality,base=before.battedProfile?.unifiedQuality;
  if(Number.isFinite(q)&&Number.isFinite(base)&&i<=values.length)log.dq=q-base;
  return main;
 }finally{Math.random=orig}
}
