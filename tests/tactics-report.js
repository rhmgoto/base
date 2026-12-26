"use strict";
// Snapshot-only UI tests and a complete match in the isolated Node engine.
const fs=require("node:fs");
const path=require("node:path");
const {simulateWith,root}=require("./audit-harness");
const sources=["pp-records","game-records","report-views","career-stats"]
  .map(name=>fs.readFileSync(path.join(root,name+".js"),"utf8")).join("\n");

function checks(){
  const V=ReportViews;
  const view=(game,person=0)=>V.page(game,{person,detail:"tactics"});
  const table=(html,label)=>{
    const match=html.split('aria-label="'+label+'">')[1];
    assert.ok(match,"Missing "+label);
    const body=match.split("</tbody>")[0].split("<tbody>")[1];
    return [...body.matchAll(/<tr>(.*?)<\/tr>/g)].map(m=>[...m[1].matchAll(/<td>(.*?)<\/td>/g)].map(v=>v[1]));
  };
  const player=team=>({id:"same",team,role:"DH",name:"A&B",cost:5,pp:{rank:1,teamRank:1,total:0},
    bat:{groundedIntoDoublePlays:0},run:{steals:1,caught:1,extra:2,tagUps:1,outs:0,firstToThird:1,secondToHome:2}});
  const game={teams:{home:"H",away:"A"},players:[player("away"),{...player("home"),role:"P",pitch:{}}],
    plays:[],pitches:[]};
  const pa=(id,pitchIds,result,code,trajectory,tags=[])=>game.plays.push({id,kind:"pa",team:"away",
    batterId:"same",pitchIds,result,code,tags,contact:trajectory?{trajectory}:null});
  const pitch=(id,playId,method,extra={})=>game.pitches.push({id,playId,batterId:"same",pitcherId:"same",
    team:"home",type:"直球",tactic:{method},plan:{course:"外角",purpose:"緩急"},swing:true,strike:true,...extra});
  pitch(1,1,"full",{miss:true});
  pitch(2,1,"half",{hit:true,atBat:true});
  pa(1,[1,2],"single","中安","ゴロ");
  pitch(3,2,"full",{hit:true,homer:true,atBat:true,type:"決め球",plan:{course:"内角",purpose:"詰まらせる"}});
  pa(2,[3],"homer","左本","飛球");
  pitch(4,3,"sacrifice");
  pa(3,[4],"sacrificeBunt","投犠","ゴロ");
  pitch(5,4,"safety",{hit:true,atBat:true});
  pa(4,[5],"single","遊安","ゴロ",["バント安打"]);
  // An incomplete plate appearance, and the same roster id on the other side.
  pitch(6,null,"full",{swing:false,strike:false});
  pitch(7,null,"ground",{team:"away",hit:true,atBat:true});
  game.plays.push({kind:"steal",runnerId:"same",team:"away",orderType:"double",result:"steal"},
    {kind:"steal",runnerId:"same",team:"away",orderType:"delayed",result:"caught"},
    {kind:"steal",runnerId:"same",team:"home",orderType:"double",result:"caught"});
  assert.deepEqual(V.personalTabs(game.players[0]),["pp","history","bat","field","tactics"]);
  assert.deepEqual(V.personalTabs(game.players[1]),["pp","history","bat","pitch","map","field","tactics"]);
  const original=JSON.stringify(game);
  const bat=view(game),pitcherView=view(game,1);
  assert.ok(bat.includes('data-id="4" aria-pressed="true">戦術分析'));
  assert.ok(pitcherView.includes('data-id="6" aria-pressed="true">戦術分析'));
  assert.deepEqual(table(bat,"打撃方法別"),[
    ["フルスイング","3","2","50.0%","1","1","1","1","1.000","左本"],
    ["ハーフスイング","1","1","0.0%","1","1","1","0","1.000","中安"],
    ["バント","2","2","0.0%","2","1","1","0","1.000","投犠　遊安"]
  ]);
  assert.ok(bat.includes("犠打成功 1")&&bat.includes("バント安打 1")&&bat.includes("一塁から三塁へ 1 回"));
  assert.ok(bat.includes("好走塁（追加進塁とタッチアップ） 3 回"));
  assert.deepEqual(table(bat,"走塁")[0],["2","1","1","50.0%","1","1","2","1","0"]);
  assert.deepEqual(table(pitcherView,"球種別"),[
    ["直球","5","83.3%","4","1","25.0%","1.000","100.0%"],
    ["決め球","1","16.7%","1","0","0.0%","1.000","0.0%"]
  ]);
  assert.equal(table(pitcherView,"狙ったコース別")[0][1],"5");
  assert.ok(pitcherView.includes("緩急 5球"));
  assert.equal(JSON.stringify(game),original);
  const old=JSON.parse(original);
  old.pitches.forEach(q=>{delete q.tactic;delete q.plan});
  old.plays.forEach(a=>delete a.orderType);
  assert.ok(view(old).includes("戦術の判断記録がありません"));
  assert.ok(!view(old,1).includes("<table"));
  const manual=JSON.parse(original);
  manual.pitches.forEach(q=>delete q.plan);
  assert.ok(view(manual,1).includes("コース選択の記録はありません"));
  assert.ok(!view(manual,1).includes("狙ったコース別"));
  const text='<img src=x onerror="bad()">';
  game.plays[0].code=text;
  game.pitches[0].plan={course:text,purpose:text};
  game.pitches[2].type=text;
  game.pitches[5].tactic={method:"__proto__"};
  for(const html of [view(game),view(game,1)]){
    assert.ok(html.includes("&#60;img"));
    assert.ok(!/<img|NaN|undefined|Infinity/.test(html));
  }
  // Verify records from a live game and the same saved match. No storage or
  // browser is used. Opening the tab must not change the snapshot or PP.
  modeSelect.value="watch";inningsSelect.value="1";
  startGame("watch");
  for(let frame=0;frame<180000&&gamePhase!=="gameover";frame++){
    __advanceTime(1000/60);
    update(1000/60);
  }
  assert.equal(gamePhase,"gameover");
  const data=V.decorate(GameRecords.snapshot());
  const saved=CareerStats.parseBackup(CareerStats.serialize([data]))[0];
  const frozen=JSON.stringify(saved);
  const known=data.pitches.filter(q=>q.tactic?.method);
  assert.ok(known.length>0);
  assert.ok(data.pitches.every(q=>q.plan?.course&&q.plan?.purpose));
  let selected=0,delivered=0;
  const oldRandom=Math.random;
  Math.random=()=>{throw Error("view consumed RNG")};
  for(let i=0;i<saved.players.length;i++){
    const html=view(data,i);
    assert.equal(view(saved,i),html);
    assert.ok(!/NaN|undefined|Infinity/.test(html));
    if(html.includes('aria-label="打撃方法別"'))for(const row of table(html,"打撃方法別"))selected+=Number(row[1]);
    if(html.includes('aria-label="球種別"'))for(const row of table(html,"球種別"))delivered+=Number(row[1]);
  }
  Math.random=oldRandom;
  assert.equal(JSON.stringify(saved),frozen);
  assert.equal(selected,known.length);
  assert.equal(delivered,data.pitches.length);
  return {players:data.players.length,selected,delivered};
}
console.log("Tactical report checks passed",simulateWith(sources,80525,checks));
