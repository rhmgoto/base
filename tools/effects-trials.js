"use strict";
// tests/audit-random.js と同じ順で打球・能力を設定。検証専用のフレームで使用。
function startTrial(seed){
  let rng=seed>>>0;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  const keys=Object.keys(hitLabels).filter(k=>k!=="foul");
  const key=keys[Math.floor(Math.random()*keys.length)];
  const power=.18+2.15*Math.random(), direction=normalize({x:(Math.random()*2-1)*1.07,y:-1});
  const profile={quality:Math.random(),unifiedDistanceRatio:.12+Math.random()*1.08,launchAngle:-11+Math.random()*74,isBunt:seed%41===0};
  awayPresetSelect.value="tigers";homePresetSelect.value="dodgers";
  modeSelect.value="watch";firstBatSelect.value="away";startGame("watch");gameShow?.reset();
  const rating=()=>Math.floor(Math.random()*10)+1;
  count.outs=Math.floor(seed/8)%3;
  ["first","second","third"].forEach((k,i)=>{if(seed%8&(1<<i))bases[k]=makeBaseRunner({id:"r"+i,name:"走者",run:rating()})});
  activeBatter={...activeBatter,run:rating(),power:rating()};
  selected.home.batters=selected.home.batters.map(entry=>({...entry,player:{...entry.player,infieldDefense:rating(),outfieldDefense:rating(),arm:rating()}}));
  matchEvents?.begin();
  startDefensePlay(hitLabels[key],"hit",power,0,direction,profile);
}
