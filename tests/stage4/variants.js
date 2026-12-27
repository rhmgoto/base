"use strict";
const {replace}=require("../audit35/engine");
// Continue the measured line only. Project the plate polygon onto its normal,
// expanding by the ball radius. Negative distance is inside, in ball diameters.
function plateMarginAtContact(hit) {
  const len = Math.hypot(ball.vx, ball.vy) || 1;
  const nx = ball.vy / len, ny = -ball.vx / len;
  const offsets = getHomePlatePoints().map(p => (hit.x - p.x) * nx + (hit.y - p.y) * ny);
  return (Math.max(Math.min(...offsets), -Math.max(...offsets)) - ball.radius) / (2 * ball.radius);
}

function contactZoneRelief(t, s, z, edge, rescue) {
  const smooth = (a, b, x) => {
    const u = clamp((x - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u);
  };
  const mastery = smooth(.68, .98, t) * smooth(.78, 1, s);
  const fade = (1 - smooth(.72, .92, z)) * (1 - smooth(-.10, .85, edge));
  return (1 - z) * mastery * fade * (1 - smooth(.55, 1, rescue)) * .92;
}

module.exports=(src,key)=>{
 const edit=(a,b)=>src=replace(src,a,b);
 const cap=key!=="C",scale=key!=="B",initial=["E","F"].includes(key),weighted=key==="F";
 edit("function buildContactProfile(",plateMarginAtContact+"\n"+contactZoneRelief+"\nfunction buildContactProfile(");
 edit("  const rawQuality = swingTiming",`  if(swingTiming && isContact){
    swingTiming.edge=plateMarginAtContact(bestHit);
    swingTiming.relief=contactZoneRelief(timingScore,sweetSpotScore,zoneScore,swingTiming.edge,contactRescueUse);
  }
  const rawQuality = swingTiming`);
 if(cap)edit(".26 + zone), 0, 1)",".26 + zone + (scores.swingTiming.relief||0)), 0, 1)");
 if(scale)edit(".32 + .46 * zoneScore",".32 + .46 * (zoneScore+(contact.swingTiming.relief||0))");
 if(initial)edit("(.48 + .52 * zoneScore)","(.48 + .52 * (zoneScore+(swingTiming.relief||0)))");
 if(weighted){
  edit("zone * .26 + hiddenResultScore","(zone+(scores.swingTiming.relief||0)) * .26 + hiddenResultScore");
  edit("+ zoneScore * 0.2\n      + timingScore","+ (zoneScore+(contact.swingTiming?.relief||0)) * 0.2\n      + timingScore");
 }
 return src;
};

