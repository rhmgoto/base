"use strict";
// Change expressions in a private string compiled for this one process. Never write the engine.
const {replace}=require("./engine");
module.exports=key=>src=>{
 const patch=(a,b)=>{src=replace(src,a,b)};
 if(/^t(30|45|60|80)$/.test(key)){
   patch("Math.abs(error) - 12","Math.abs(error) - "+Number(key.slice(1)));
   return src;
 }
 if(key==="liftOnly"){
   patch(".50 + .50 * (timingScore * zoneScore * contact.barrelScore) ** .7",".50 + .50 * (timingScore * zoneScore) ** .7");
   return src;
 }
 if(!["d50","d0","rescue"].includes(key))throw Error(key);
 // Keep measured depth untouched. Assign removed weights to the other terms proportionally.
 patch("const zoneReach = (68 + batterMeet",`if(swingTiming)swingTiming.keep=${key==="rescue"?"Number(contactRescueUse>0 || barrelScore<.3)":key==="d50"?".5":"0"};
  const zoneReach = (68 + batterMeet`);
 const weighted=(expr,other,weight,d="barrelScore",ctx="swingTiming")=>{
   const k=ctx+".keep";
   patch(expr,`((${other}) * (1 + ${weight}*(1-${k})/(1-${weight})) + ${weight}*${k}*${d})`);
 };
 weighted("(.42 * timingScore + .34 * barrelScore + .24 * zoneScore)",".42*timingScore+.24*zoneScore",.34);
 weighted("timing * .25 + sweetSpot * .12 + barrel * .13 + zone * .26 + hiddenResultScore * .24","timing*.25+sweetSpot*.12+zone*.26+hiddenResultScore*.24",.13,"barrel","scores.swingTiming");
 const shape="timingScore * 0.26 + barrelScore * 0.22 + sweetSpotScore * 0.2 + zoneScore * 0.32";
 weighted(shape,"timingScore*.26+sweetSpotScore*.2+zoneScore*.32",.22,"barrelScore","(swingTiming??{keep:1})");
 // Rescale sums without moving the original clamp/threshold.
 const k="(contact.swingTiming?.keep??1)";
 for(const [others,n,expr] of [["timingScore + sweetSpotScore",2,"timingScore + barrelScore + sweetSpotScore"],
    ["timingScore + sweetSpotScore + quality",3,"timingScore + barrelScore + sweetSpotScore + quality"],
    ["sweetSpotScore",1,"sweetSpotScore + barrelScore"],["quality + timingScore",2,"quality + barrelScore + timingScore"]]){
   patch("("+expr+")",`((${others})*(1+(1-${k})/${n})+barrelScore*${k})`);
 }
 patch(".50 + .50 * (timingScore * zoneScore * contact.barrelScore) ** .7",
    ".50 + .50 * (timingScore * zoneScore) ** .7 * (1 - contact.swingTiming.keep * (1 - contact.barrelScore ** .7))");
 // Low-power mastery needs driveBase + driveGain * sweet > .62. Stage 3 max .34.
 return src;
};
