"use strict";
const {replace}=require("../audit35/engine");
module.exports=function variant(source,v){
 const edit=(from,to)=>source=replace(source,from,to);
 const entry='  const grounderSwing = profile.swingType === "grounder";\n  let trajectory';
 const before='function makeUnifiedResultProfile(';
 if(v==='B'){
   edit(entry, '  const grounderSwing = profile.swingType === "grounder";\n'+
   '  if (profile.swingType === "strong" && contact.swingTiming && !grounderSwing && trajectoryRoll < .68 * clamp((quality-.48)/.22,0,1) * clamp((zoneScore-.5)/.45,0,1) * (1-.75*getPowerDriveScore())) {\n'+
   '    const pressed = {...unifiedProfile, restrained:true};\n    return trajectoryRoll < .19 ? makeUnifiedGrounderResult(pressed,quality) : makeUnifiedLinerResult(pressed,quality);\n  }\n  let trajectory');
   edit('if (!profile || result.kind !== "hit") return result;','if (!profile || profile.restrained || result.kind !== "hit") return result;');
   return source;
 }
 const f=driveSource(v);
 edit(before,f+'\n\n'+before);
 edit(entry,`  if (contact.swingTiming && !contact.classicFlight && profile.swingType === "strong") {
    // Reuse the existing fair portion of the foul roll. No extra contact or quality draw.
    const fairRoll = (roll - outsideFoulChance) / (1 - outsideFoulChance);
    const drive = getSolidContactArc(contact, unifiedProfile, fairRoll, trajectoryRoll);
    if (drive) return drive;
  }
`+entry);
 edit('if (!profile || result.kind !== "hit") return result;','if (!profile || profile.driveArc || result.kind !== "hit") return result;');
 edit('  const isHardOutfieldBounceProfile = Boolean(battedProfile?.hardOutfieldBounce);',
 '  const driveArc = battedProfile?.driveArc;\n  const isHardOutfieldBounceProfile = Boolean(battedProfile?.hardOutfieldBounce);');
 edit('  const isLiner = isHardOutfieldBounce','  const isLiner = driveArc ? driveArc.trajectory === "liner" : isHardOutfieldBounce');
 edit('  if (!isBunt && trajectory === "fly" && !isPopupFly && !isFrontDrop) {\n    direction', '  if (!driveArc && !isBunt && trajectory === "fly" && !isPopupFly && !isFrontDrop) {\n    direction');
 edit('  if (!isBunt && trajectory === "fly" && !isPopupFly && !isFrontDrop) {\n    const baseFlyDepthScale', '  if (!driveArc && !isBunt && trajectory === "fly" && !isPopupFly && !isFrontDrop) {\n    const baseFlyDepthScale');
 edit('  const isHardOutfieldHit = isHardOutfieldBounce',`  // Convert the free-flight range once, in the actual direction of play.
  if (driveArc) {
    const metersPerUnit = getMetersPerBattedBallFieldUnit({ direction, fenceTravelDistance });
    distance = driveArc.rangeMeters * (getCurrentStadium().airCarryScale ?? 1) / metersPerUnit;
    landingDistance = distance;
  }
  const isHardOutfieldHit = isHardOutfieldBounce`);
 edit('  const possibleHomerFlightDistance = getPossibleHomeRunFlightDistance(', '  const possibleHomerFlightDistance = driveArc ? distance : getPossibleHomeRunFlightDistance(');
 edit('  let possibleHomerHeight = isFenceEdgeFly','  let possibleHomerHeight = driveArc ? distance * driveArc.heightRatio : isFenceEdgeFly');
 edit('  if (!isFenceLiner && !isLiner) {\n    const homerQuality','  if (!driveArc && !isFenceLiner && !isLiner) {\n    const homerQuality');
 edit('        maxHeight: possibleHomerHeight,\n        trajectory','        maxHeight: possibleHomerHeight,\n        isLiner: driveArc && isLiner,\n        trajectory');
 edit('  const possibleWallHit = clearsFenceNaturally','  const possibleWallHit = !driveArc && clearsFenceNaturally');
 edit('  const flyWallHit = trajectory === "fly"','  const flyWallHit = driveArc ? false : trajectory === "fly"');
 edit('  const maxHeight = fenceOver\n    ? possibleHomerHeight','  const maxHeight = driveArc || fenceOver\n    ? possibleHomerHeight');
 edit('  const ballTime = (baseBallTime /',`  const ballTime = driveArc
    ? driveArc.seconds * (flightDistance / distance) * lowGravityTimeScale
    : (baseBallTime /`);
 edit('  const launchAngleDegrees = getBattedBallLaunchAngleDegrees({','  const launchAngleDegrees = driveArc ? Math.round(driveArc.angle) : getBattedBallLaunchAngleDegrees({');
 edit('  const exitSpeedKmh = getDisplayExitSpeedKmh({','  const exitSpeedKmh = driveArc ? Math.round(driveArc.speedKmh) : getDisplayExitSpeedKmh({');
 edit('  const arcHeight = getBattedBallFlightHeight(t, battedBall);',`  if (battedBall.battedProfile?.driveArc) {
    return getBattedBallFlightHeight(t * battedBall.flightDistance / battedBall.distance, battedBall);
  }
  const arcHeight = getBattedBallFlightHeight(t, battedBall);`);
 if(['D10','D11','D12','D13','D14','D15','D16'].includes(v)){
  edit('if (!driveArc && !isBunt && trajectory === "fly" && !isPopupFly && !isFrontDrop) {\n    direction', 'if (!isBunt && trajectory === "fly" && !isPopupFly && !isFrontDrop) {\n    direction');

  edit('  const exitSpeedKmh = driveArc ? Math.round(driveArc.speedKmh)', '  const exitSpeedKmh = battedProfile?.groundSpeedKmh ?? (driveArc ? Math.round(driveArc.speedKmh)');
  edit('    launchAngle: launchAngleDegrees\n  });','    launchAngle: launchAngleDegrees\n  }));');
 }
 if(v==='D16'){
   // Match the final in-flight interception fix on the isolated candidate too.
   const current=require('../audit35/engine').read("script.js");
   for (const fn of ['alignFieldingTimeWithBallArrival','getDefenseBallHeightAtPoint']){
     const extract=s=>{const i=s.indexOf('function '+fn+'(');return s.slice(i,s.indexOf('\n}',i)+2)};
     edit(extract(source),extract(current));
   }
 }
 return source;
};
function driveSource(v){
 const code=getSolidContactArc.toString().replaceAll("\r","");
 if(v==='D16')return driveSource('D13')
  .replace('137 + (q - .65)', '137 - 7 * (1 - ramp(power, 3, 5)) * (1 - precision) + (q - .65)')
  .replace('.035 * ramp(power, 7, 10)', '.102 * ramp(power, 8, 10)')
  .replace('(.16 + .28', '(.14 + .29');
 if(['D13','D14','D15'].includes(v)){
  const high={D13:'.035',D14:'.055',D15:'.025'}[v];
  return driveSource("D11")
   .replace('const solid =','const power = clamp(getSwingAdjustedBatterPowerRating(), 1, 10);\n  const slug = ramp(power, 4, 10);\n  const solid = (1 - .32 * ramp(power, 7, 10)) *')
   .replace('  const power = clamp(getSwingAdjustedBatterPowerRating(), 1, 10);\n  const slug = ramp(power, 4, 10);\n  const precision','  const precision')
   .replace('(.71 + .23', '(.71 - '+high+' * ramp(power, 7, 10) + .23')
   .replace('solid * .38','solid * (.16 + .28 * ramp(power, 3, 7) + .10 * precision)')
   .replace('10 + 4 * slug - 1.8 * precision','11 + 3 * slug - 2.8 * precision');
 }
 if(v==='C')return code.replace('18 + 10 * slug - 2 * precision','20').replace('19 - 3 * slug - 3 * precision','19');
 if(v==='D')return code;
 if(['D10','D11','D12','D13','D14','D15'].includes(v)){
   const slope=v==='D10'?'.26':v==='D11'?'.38':'.46';
   return driveSource('D8')
    .replace('10 + 5 * slug - 2 * precision','10 + 4 * slug - 1.8 * precision')
    .replace('18 + 10 * slug - 1.2 * precision','18.5 + 9 * slug - 1.5 * precision')
    .replace('136 + (q - .65) * 86 + 3.4','137 + (q - .65) * 88 + 3.55')
    .replace('solidGrounder: true','groundSpeedKmh: Math.round(speedKmh)')
    .replace('const driveArc =', 'const lineDrive = trajectory === "liner" && fairRoll < solid * '+slope+' * ramp(angle, 9, 16) * ramp(speedKmh, 113, 148);\n  const driveArc =')
    .replace('label: trajectory === "liner"', 'label: lineDrive ? hitLabels.lineLiner : trajectory === "liner"');
 }
 if(v==='D7'||v==='D8'||v==='D9'){
   const width=v==='D7'?'12 + 3 * slug - 2 * precision':v==='D8'?'10 + 5 * slug - 2 * precision':'13 + 2 * slug - 3 * precision';
   return code
    .replace('122 + (q - .65) * 79 + 4.5 * (power - 5)','136 + (q - .65) * 86 + 3.4 * (power - 5)')
    .replace('18 + 10 * slug - 2 * precision','18 + 10 * slug - 1.2 * precision')
    .replace('19 - 3 * slug - 3 * precision',width)
    .replace('4 * u ** 3','8 * u ** 3')
    .replace('9.80665 * .71','9.80665 * (.71 + .23 * (1 - ramp(angle, 15, 30)))')
    .replace('theta) * .82','theta) * .83 * (1 + .55 * (1 - ramp(angle, 18, 32)) * (1 - .85 * slug))')
    .replace('strength = clamp(speedKmh / 145, .65, 1.32)','strength = clamp(speedKmh / 127, .65, 1.4)');
 }
 if(v==='D4'||v==='D5'||v==='D6')return code
  .replace('122 + (q - .65) * 79 + 4.5 * (power - 5)','135 + (q - .65) * 89 + 3.35 * (power - 5)')
  .replace('18 + 10 * slug - 2 * precision','19 + 8 * slug - 1.5 * precision')
  .replace('19 - 3 * slug - 3 * precision','17 - 3 * precision')
  .replace('9.80665 * .71','9.80665 * (.72 + .20 * (1 - ramp(angle, 15, 30)))')
  .replace('theta) * .82','theta) * .88 * (1 + '+({D4:'.58',D5:'.85',D6:'.42'}[v])+' * (1 - ramp(angle, 18, 34)))');
 if(v==='D2'||v==='D3')return code
  .replace('122 + (q - .65) * 79 + 4.5 * (power - 5)','135 + (q - .65) * 83 + 3.15 * (power - 5)')
  .replace('18 + 10 * slug - 2 * precision','20 + 7 * slug - 2 * precision')
  .replace('19 - 3 * slug - 3 * precision','18 - 1 * slug - 3 * precision')
  .replace('9.80665 * .71',v==='D2'?'9.80665 * (.72 + .18 * (1 - ramp(angle, 12, 28)))':'9.80665 * (.69 + .23 * (1 - ramp(angle, 17, 29)))')
  .replace('theta) * .82','theta) * .91');
 throw Error(v);
}

// For squared-up full swings, quality governs energy, not the elevation class.
function getSolidContactArc(contact, profile, fairRoll, spreadRoll) {
  const q = profile.unifiedQuality;
  const {timingScore, sweetSpotScore, zoneScore, barrelScore} = contact;
  const ramp = (x, lo, hi) => {
    const u = clamp((x - lo) / (hi - lo), 0, 1);
    return u * u * (3 - 2 * u);
  };
  const solid = ramp(q, .48, .67) * ramp(zoneScore, .48, .96)
    * ramp(timingScore, .68, .97) * ramp(sweetSpotScore, .7, .99);
  if (fairRoll >= solid) return null;

  const power = clamp(getSwingAdjustedBatterPowerRating(), 1, 10);
  const slug = ramp(power, 4, 10);
  const precision = ramp(activeBatter.meet, 5, 10) * (1 - slug);
  const u = 2 * spreadRoll - 1;
  const center = 18 + 10 * slug - 2 * precision;
  const width = 19 - 3 * slug - 3 * precision;
  const angle = center + width * u + 4 * u ** 3 + 4 * (barrelScore - .5);
  const trajectory = angle < 8 ? "grounder" : angle < 22 ? "liner" : "fly";
  const speedKmh = clamp(122 + (q - .65) * 79 + 4.5 * (power - 5)
    + 12 * (profile.liftGrade - .55) + 6 * (profile.exitVelocity - .8), 88, 184);
  const strength = clamp(speedKmh / 145, .65, 1.32);
  if (trajectory === "grounder") {
    return makeGrounderOutResultFromProfile({
      ...makeUnifiedResultProfile(profile, trajectory, .48 * strength),
      launchAngle: angle, solidGrounder: true
    }, strength, {classification: "hard", keepProfileDirection: true, power: strength});
  }
  // Degrees, km/h and metres. A drag-adjusted range with a common apex and flight time.
  const theta = degreesToRadians(angle);
  const speed = speedKmh / 3.6;
  const rangeMeters = speed ** 2 * Math.sin(2 * theta) / 9.80665 * .71;
  const heightRatio = Math.tan(theta) / 4;
  const seconds = rangeMeters / (speed * Math.cos(theta) * .82);
  const driveArc = {angle, speedKmh, trajectory, rangeMeters, heightRatio, seconds};
  return {
    label: trajectory === "liner" ? hitLabels.outfieldLiner : hitLabels.fly,
    kind: "hit", power: strength, direction: profile.direction,
    battedProfile: {...profile, driveArc, unifiedTrajectory: trajectory}
  };
}

