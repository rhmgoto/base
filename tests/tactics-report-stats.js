"use strict";
// Rebuild the comparison with node tests/tactics-report-stats.js > docs/tactics-data/comparison.md
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,"../docs/tactics-data/"+name+".json"),"utf8").replace(/^\uFEFF/,""));
const a=read("before"),b=read("after");
assert.deepEqual(a.cfg,b.cfg);
const out=console.log,p=(v,t)=>t?(100*(v||0)/t).toFixed(2)+"%":"—",ab=(v,t)=>t?(v/t).toFixed(3):"—";
const old=a.totals,now=b.totals;
const pair=(title,items)=>{
  out("\n## "+title+"\n\n|項目|改修前|改修後|\n|---|---:|---:|");
  for(const [label,fn] of items)out("|"+label+"|"+[old,now].map(s=>typeof fn==="string"?s[fn]||0:fn(s)).join("|")+"|");
};
const share=(n,d)=>s=>p(s[n],s[d]);
out("# 第8弾　通常のCPU対戦の比較\n");
out("各版 "+a.cfg.games+" 試合、"+a.cfg.innings+" 回制、延長あり。乱数の開始値 "+a.cfg.seed+"〜"+(a.cfg.seed+a.cfg.games-1)+"、同じ順序で "+a.cfg.workers+" 並列。選手編成、難易度の組み合わせ、先攻を両版で揃えた。判断内容が変わると乱数の消費順も変わる。得点、安打などは両チームの合計。");
pair("試合と打席",[
  ["1試合の得点",s=>(s.runs/s.games).toFixed(2)],["得点","runs"],["打席","plateAppearances"],["打数","atBats"],
  ["打率",s=>ab(s.hits,s.atBats)],["安打","hits"],["二塁打","doubles"],["三塁打","triples"],["本塁打","homeRuns"],
  ["三振","strikeouts"],["三振／打席",share("strikeouts","plateAppearances")],["四球","walks"],["四球／打席",share("walks","plateAppearances")],
  ["併殺打","groundedIntoDoublePlays"],["犠飛","sacrificeFlies"],["先攻勝率",share("firstWon","games")],["後攻勝率",share("lastWon","games")],["延長","extraInnings"],
  ["平均試合時間（ゲーム内秒）",s=>(s.seconds/s.games).toFixed(1)],
  ...["かんたん","ふつう","つよい","かなりつよい","最強"].map((k,i)=>[k+" 勝率",s=>p(s["wins."+(i+1)],s.games*2/5)])
]);
out("\n難易度は両軍の全25組を均等に割り当て、同レベルの対戦も含めた。編成と難易度の相関、短い試合の偶然性があるので、難易度単独の効果は切り分けられない。平均時間は60Hzの更新数から換算し、演出の待ち時間を含めない。");
pair("戦術と走塁",[
  ["バントを実行した球","motion.bunt"],["送りの実行球（スクイズ系含む）","bunt.sacrifice"],["犠打","sacrificeBunts"],
  ["犠打／送りの実行球",share("sacrificeBunts","bunt.sacrifice")],["セーフティーバント実行球","bunt.safety"],
  ["バスター実行球","swings.buster"],["エンドラン発進","starts.hitRun"],["同作戦の接触（ファウル含む）","contacts.hitRun"],
  ["スクイズ発進","starts.squeeze"],["セーフティースクイズ作戦","orders.safetySqueeze"],
  ["重盗の作戦で発進","starts.double"],["重盗として盗塁記録が残った組",s=>(s["attempts.double"]||0)/2],
  ["遅らせた発進","starts.delayed"],["盗塁企図（人）",s=>s.steals+s.caught],["盗塁","steals"],["盗塁死","caught"],["盗塁成功率",s=>p(s.steals,s.steals+s.caught)],
  ["追加進塁","extra"],["一塁から三塁","firstToThird"],["二塁から本塁","secondToHome"],["走塁死（盗塁死を除く）","outs"],["タッチアップ","tagUps"]
]);
out("\n発進は投球に合わせたスタート。打球に移った場合、ファウル、死球なども含む。盗塁企図は確定した成功と失敗の和。重盗は一・三塁で三塁走者が見送る場合や打者が打つ場合がある。タッチアップと追加進塁は到達した走者数。改修後は送球を見て進んだ打者走者も追加進塁に含む。");
const bunts=Object.entries(now).filter(([k])=>k.startsWith("buntResult.sacrifice.")).reduce((v,[,n])=>v+n,0);
out("\n送りの実行球にはファウルや空振りも含める。改修後に実際のバントで完結した送り・スクイズ系 "+bunts+" 打席中、犠打は "+(now["buntResult.sacrifice.sacrificeBunt"]||0)+" 件（"+p(now["buntResult.sacrifice.sacrificeBunt"],bunts)+"）。改修前には新しい作戦の区別がない。");
pair("スイング",[
  ["スイング数","swings"],["強振動作",share("motion.strong","swings")],["ハーフ動作",share("motion.weak","swings")],["ゴロ動作",share("motion.grounder","swings")],["バント動作",share("motion.bunt","swings")],
  ["空振り率",share("miss","swings")]
]);
out("\n旧版には通常狙いという分類がなく、フライも強振動作に含まれる。上表は共通の動作、下表は改修後の方針。見送った最終球は打撃方法別の打数から除外した。\n");
out("|方針|実行球|使用率|最終球がこの方針の打数|安打|打率|\n|---|---:|---:|---:|---:|---:|");
for(const [k,label] of Object.entries({full:"フル",normal:"通常",half:"ハーフ",ground:"ゴロ",fly:"フライ",sacrifice:"送り・スクイズ系",safety:"セーフティー",buster:"バスター"})){
  const n=now["swings."+k]||0,h=now["hits."+k]||0,t=now["ab."+k]||0;
  out("|"+[label,n,p(n,now.swings),t,h,ab(h,t)].join("|")+"|");
}
const types=["fast","normal","slow","special"],names=["速球","直球","遅い球","決め球"];
pair("投球",[
  ["投球数","pitches"],["ストライク率",share("strike","pitches")],["明示的な失投（制球・暴投・疲労）",s=>p(s.pitches-s["control.none"],s.pitches)],
  ...names.flatMap((k,i)=>[[k+"の使用率",share("types."+types[i],"pitches")],[k+"のストライク率",share("strike."+k,"ball."+k)]]),
  ...["leftOut","left","middle","right","rightOut"].map((k,i)=>[["画面左外","左","中央","右","画面右外"][i],share("zone."+k,"pitches")])
]);
out("\nストライク率には接触、ファウル、ボール球を振った場合も含む。記録された横位置は接触時または本塁付近の実測値。判定の全区間や投手の狙いとは異なる。明示的な失投は投球生成時の区分で、通常のばらつきを含めない。\n\n## カウント別配球\n\n左が改修前、右が改修後。ボール数、ストライク数の順。\n\n|カウント|球数|速球|直球|遅い球|決め球|\n|---|---:|---:|---:|---:|---:|");
for(let i=0;i<4;i++)for(let j=0;j<3;j++){
  const k=i+"-"+j,rows=[old,now].map(s=>{
    const n=types.map(t=>s["counts."+k+"."+t]||0),total=n.reduce((a,b)=>a+b,0);
    return [total,...n.map(v=>p(v,total))];
  });
  out("|"+k+"|"+rows[0].map((v,l)=>v+" → "+rows[1][l]).join("|")+"|");
}
