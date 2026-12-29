"use strict";
const {simulate}=require("./engine");
const {csv}=require("./stats");
function patterns(){
  const ai=BaseballStrategy,style={power:0,contact:0,defense:0,speed:0};
  const s={b:{power:6,meet:6,run:7},p:{fastKmh:152,stuff:6,control:7,slowChange:7,leftBreak:5,rightBreak:6},
    next:{power:8,meet:6},balls:0,strikes:0,inning:1,length:3,lead:0,outs:0,pitcher:"P",batter:"B",outside:1,stamina:1};
  const base={type:"normal",side:0,zone:true,swing:true,miss:false,solid:false,timing:0,bunt:false,full:false,
    pitcher:"P",batter:"B",balls:0,strikes:0,change:0,bend:0};
  const fast={type:"fast",velocity:160,pace:"quick"},slow={type:"slow",velocity:110,pace:"offSpeed"};
  const cases={
    fast:()=>fast,slow:()=>slow,outside:()=>({side:1}),inside:()=>({side:-1}),
    firstFast:i=>i%3?{...slow,strikes:i%3}:fast,
    twoSpecial:i=>i%3===2?{type:"special",velocity:175,strikes:2}:{...slow,strikes:i%3},
    alternate:i=>i%2?slow:fast,switched:i=>i<12?fast:slow,reverse:i=>i<12?slow:fast,
    alwaysSwing:()=>({}),chase:()=>({zone:false}),patient:()=>({zone:false,swing:false}),
    neutralFast:()=>fast,late:()=>({...fast,timing:85}),neutralSlow:()=>slow,early:()=>({...slow,timing:-85,breaking:true}),
    steal:()=>({steal:true}),bunt:()=>({bunt:true}),insideStrong:()=>({side:-1,solid:true}),insideMiss:()=>({side:-1,miss:true})
  };
  const rows=[];
  for(const d of ai.levels)for(const [key,make]of Object.entries(cases))for(const length of [0,3,8,16,24]){
    const state={...s,strikes:key==="twoSpecial"?2:0};
    const h=Array.from({length},(_,i)=>({...base,...make(i)}));
    let seed=236114;
    const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    const read=ai.scout(h,state,true,!!d.adapt,d),arm=ai.scout(h,state,false,!!d.adapt,d);
    const row={lv:d.index+1,key,length};
    const add=(key,flag)=>row[key]=(row[key]||0)+Number(flag);
    for(let i=0;i<800;i++){
      const a=ai.approach(state,d,read,style,rng),p=ai.pitch(state,d,arm,style,rng);
      add("fast",a.target==="fast");add("slow",a.target==="slow");add("special",a.target==="special");
      add("away",a.side>0);add("zip",p.type==="fast"||p.type==="special");add("soft",p.type==="slow");
      add("bait",p.tempt);add("middle",!p.side);add("inside",p.side<0);
    }
    rows.push(row);
  }
  const find=(key,n=24)=>rows.find(r=>r.lv===5&&r.key===key&&r.length===n);
  assert(find("fast").fast>find("fast",0).fast);
  assert(find("slow").slow>find("slow",0).slow);
  assert(find("alternate").fast>find("alternate").slow);
  assert(find("switched").slow>find("switched").fast);
  assert(find("twoSpecial").special>find("twoSpecial",0).special);
  assert(find("firstFast").fast>find("firstFast",0).fast);
  assert(find("firstFast").fast>find("firstFast").slow);
  assert(find("chase").bait>find("patient").bait);
  assert(find("late").zip>find("neutralFast").zip);
  assert(find("early").soft>find("neutralSlow").soft);
  assert(find("insideMiss").inside>find("insideStrong").inside);
  return rows;
}
const result=simulate("D+",patterns);
csv("learning",result);
console.log(result.length*800,"paired decisions");
