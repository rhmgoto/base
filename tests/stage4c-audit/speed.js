// Shadow evaluation replays the profile's random draws and shares the quality roll.
// Only replace the three inputs of the Arc D16 speed equation.
module.exports=(src,e)=>{
 const {replace}=require('../audit35/engine');
 const edit=(a,b)=>{src=replace(src,a,b)};
 const fn=n=>{const i=e.indexOf('function '+n+'('),j=e.indexOf('\n}',i);
  if(i<0||j<0)throw Error(n);
  return e.slice(i,j+2)};
 const q=fn('decideUnifiedBattedBallResult').split('  Object.assign(')[0]
   .replace('randomBetween(-0.09, 0.09)','shared').replace(/  window.battingAnalyzer\?\.qualityResult.*\n/,'');
 src+='\nconst alternate=(()=>{\n'+['buildContactProfile','getRawBattingFeedbackScore','getContactFeedbackScore','buildBattedBallProfile'].map(fn).join('\n')+'\n'+q+
 'return {quality,liftGrade,ev:profile.exitVelocity};}\nreturn {buildContactProfile,buildBattedBallProfile,compute:(c,roll)=>{shared=roll;return decideUnifiedBattedBallResult(c,c.battedProfile,getContactFeedbackScore(c),0)}};var shared;})();\n';
 const mark='  const contact = buildContactProfile(bestHit, mode, true, reach);';
 edit(mark,mark+'\n  if(contact.swingTiming)contact.twin=alternate.buildContactProfile(bestHit,mode,false,reach);');
 edit('  const profile = buildBattedBallProfile(contact);',`  let profile;
  if(!contact.twin)profile=buildBattedBallProfile(contact);
  else{
    const original=Math.random, draws=[],fork=original.fork?.();
    try{
      Math.random=()=>{const x=original();draws.push(x);return x};
      profile=buildBattedBallProfile(contact);
      Math.random=fork??(()=>{if(!draws.length)throw Error('different profile draws');return draws.shift()});
      contact.twin.battedProfile=alternate.buildBattedBallProfile(contact.twin);
      if(!fork&&draws.length)throw Error('unused draws');
    }finally{Math.random=original}
  }`);
 edit('  const qualityRoll = randomBetween(-0.09, 0.09);','  const qualityRoll = randomBetween(-0.09, 0.09);\n  if(contact.twin)contact.alt=alternate.compute(contact.twin,qualityRoll);');
 edit(' + (q - .65) * 88',' + (contact.alt.quality - .65) * 88');
 edit('12 * (profile.liftGrade - .55) + 6 * (profile.exitVelocity - .8)','12 * (contact.alt.liftGrade - .55) + 6 * (contact.alt.ev - .8)');
 return src;
};
