"use strict";
// Run after the archived engine, new engine, and both game series.
const fs=require("node:fs"),assert=require("node:assert/strict");
const load=name=>fs.readFileSync("backups/sweet-"+name,"utf8");
const read=k=>load(k+".jsonl").trim().split("\n").map(JSON.parse);
const old=read("base"),modern=read("tuned");
assert.equal(old.length,modern.length);
for(const [i,r] of modern.entries()){
  const o=old[i];
  assert.deepEqual(o.geometry,r.geometry);
  assert.equal(o.miss,r.miss);
  if(o.method==="bunt"||!o.geometry[1])assert.deepEqual(o,r);
}
const trials=rows=>rows.filter(r=>r.method!=="bunt"),hits=rows=>rows.filter(r=>r.geometry[1]);
const A=trials(old),B=trials(modern),a=hits(A),b=hits(B);
const lines=[],p=t=>lines.push(t,""),title=s=>p("## "+s);
function table(header,rows){
  const put=xs=>lines.push("| "+xs.join(" | ")+" |");
  put(header.split(" "));put(header.split(" ").map(()=> "---"));
  for(const row of rows)put(row);lines.push("");
}
const fixed=(x,d=1)=>Number.isFinite(x)?x.toFixed(d):"—";
const rate=(n,m,d=1)=>fixed(100*n/m,d);
const pct=(r,f,d)=>rate(r.filter(f).length,r.length,d);
const mean=(r,k,scale=1,d=1)=>{
  const v=r.map(x=>x[k]).filter(Number.isFinite);
  return fixed(scale*v.reduce((s,x)=>s+x,0)/v.length,d);
};
const fraction=(r,k)=>mean(r,k,100);
const clip=(r,k)=>pct(r,x=>x[k]<0||x[k]>1);
const end=r=>r.t===0||r.t===1;
const hr=r=>r.homer&&!r.fieldFoul&&!r.foul;
const foul=r=>r.foul||r.fieldFoul;
const types=r=>["grounder","liner","fly"].map(k=>pct(r,x=>x.trajectory===k));
const division=(r,k)=>[pct(r,x=>x[k]<=0),pct(r,x=>x[k]>=1),clip(r,k)];
const quantiles=(rows,key)=>{
  const v=rows.map(r=>r[key]).sort((x,y)=>x-y);
  return [.05,.25,.5,.75,.95].map(q=>fixed(v[Math.floor(q*v.length)]*100));
};
const standard=x=>x.id==="meet5";
const ids={meet1:"M1",meet3:"M3",meet5:"M5／B",meet7:"M7",meet10:"M10",A:"A",C:"C",D:"D",E:"E",power8:"M5・P8",
  cpu:"CPU初期",near:"本塁寄り",away:"離れる",front:"投手寄り",back:"捕手寄り",speed100:"100km/h",speed130:"130km/h",speed160:"160km/h",
  weak:"ハーフ",grounder:"ゴロ",slider:"右変化・決め球",shoot:"左変化・直球",cut:"半分右・速球",curve:"右変化・遅い球",change:"直進・遅い球",special:"直進・決め球"};
const lanes={inBall:"内ボール",inEdge:"内際",inside:"内角",middle:"中央",outside:"外角",outEdge:"外際",outBall:"外ボール"};
const situations=[...Object.keys(ids).map(id=>[ids[id],x=>x.id===id]),...Object.keys(lanes).map(lane=>[lanes[lane],x=>standard(x)&&x.lane===lane]),
  ...["R","L"].map(side=>[side==="R"?"右打":"左打",x=>x.side===side&&standard(x)])];
p("# スイートスポットの測定表");
p("生成元は tests/sweet-spot-report.js。空欄相当の「—」は分母または記録がない場合。割合・評価・品質は百分率、速度は km/h、角度は度、飛距離は m。平均は有効な数値のみで計算。打球種は飛行開始時の分類で、ファウルは打撃時と守備開始時に判明したものの和集合。ポップは専用ラベルの割合。フェンス越えはフェアの候補で、公式の本塁打数とは異なる。");
title("全試行と入力範囲");
const summary=[];
for(const [label,filter] of [["全域",()=>true],["入力帯",x=>x.geometry[0]>=-220&&x.geometry[0]<=-120]]){
  for(const [kind,rows] of [["旧",A],["新",B]]){
    const list=rows.filter(filter),r=hits(list);
    summary.push([label+kind,list.length,r.length,rate(r.length,list.length),pct(list,x=>x.miss),pct(list,x=>x.kind==="hbp"),pct(r,end),
      fraction(r,"sweet"),pct(r,x=>x.sweet<=(kind==="旧"?.150001:.200001)),...[.7,.9,1].map(v=>pct(r,x=>x.sweet>=v)),
      fraction(r,"initial"),fraction(r,"total"),fraction(r,"internal"),fraction(r,"quality"),fixed(100*Math.max(...r.map(x=>x.quality??0))),
      mean(r,"exit"),mean(r,"angle"),mean(r,"distance"),...types(r),pct(r,x=>x.pop),pct(r,foul),pct(r,hr)]);
  }
}
table("範囲 試行 接触 接触率 空振 死球 旧線端点 芯評価 最低 70以上 90以上 100 初期 総合 内部 最終 最高 速度 角度 距離 ゴロ ライナー 飛 ポップ ファウル 越え",summary);
p("入力帯は実入力が到達予定の220～120ms前の部分集合。人間のプレイログではない。早期ファウルで最終品質なしは旧 "+a.filter(r=>r.quality==null).length+" 件、新 "+b.filter(r=>r.quality==null).length+" 件。接触時点でのファウル率は旧 "+pct(a,r=>r.foul)+"%、新 "+pct(b,r=>r.foul)+"%。");
title("改修前の接触位置分布");
const bins=Array.from({length:22},()=>[]);
for(const r of a)bins[r.t===0?0:r.t===1?21:Math.ceil(20*r.t)].push(r);
table("旧線位置 件数 接触比 全試行比 芯評価 深さ 時機 ゾーン 総合 最終 速度 角度 ゴロ ライナー 飛 ファウル",bins.map((r,i)=>[
  i===0?"0":i===21?"100":(i-1)*5+"超～"+5*i+(i===20?"未満":""),r.length,rate(r.length,a.length,2),rate(r.length,A.length,2),
  ...["sweet","depth","timing","zone","total","quality"].map(k=>fraction(r,k)),mean(r,"exit"),mean(r,"angle"),...types(r),pct(r,foul)]));
title("丸める前の投影と補助の影響");
table("投影先 0以下 100以上 外側合計 P5 P25 中央 P75 P95",[["判定線",a,"raw"],["仮想全長",a,"full"],["新評価線",b,"evalT"]].map(([k,r,key])=>[k,...division(r,key),...quantiles(r,key)]));
table("旧判定線 件数 平均超過率 平均超過座標 平均超過球数 垂直距離",["根元端","内側","先端端"].map((label,i)=>{
  const r=a.filter(x=>i===0?x.t===0:i===2?x.t===1:!end(x));return [label,r.length,fraction(r,"over"),mean(r,"units"),mean(r,"balls",1,2),mean(r,"normalDistance")];
}));
const low=a.filter(x=>x.sweet===.15);
p("旧最低 "+low.length+" 件中、端点 "+low.filter(end).length+" 件（"+pct(low,end)+"%）。超過は根元側を負、先端側を正とする。通常の到達距離に対する距離比で最初の3行を分類。補助やトリミング向きの集計は重複あり。外角フラグは際どいストライクの外角側、リーチは救済を含む outsideReachUse の実使用。");
table("内訳 件数 0端 100端 最低 垂直距離",[["通常90%未満",x=>x.limit<.9],["自然端90～100%",x=>x.limit>=.9&&x.rescue===0],
  ["救済",x=>x.rescue>0],["リーチ",x=>x.outside>0],["外角フラグ",x=>x.assist],["際どい帯使用",x=>x.edge>0],
  ["旧芯17.78%",x=>x.trim<.5],["旧芯94.28%",x=>x.trim>.5]].map(([k,f])=>{
  const r=a.filter(f);return [k,r.length,pct(r,x=>x.t===0),pct(r,x=>x.t===1),pct(r,x=>x.sweet===.15),mean(r,"normalDistance")];}));
title("条件別の比較");
p("Mはミート、Pはパワー。M5／Bは標準位置、145km/h、直球、強振、M5・P5。後半のコースと左右の行はこの条件を分解。先頭の接触率と旧判定線の両端は両方式で共通。各組は旧→新。");
const change=(r,s,f)=>f(r)+"→"+f(s);
const metrics=(label,filter)=>{
  const r=a.filter(filter),s=b.filter(filter);
  return [label,s.length,rate(s.length,B.filter(filter).length),pct(r,x=>x.t===0),pct(r,x=>x.t===1),
    ...["root","core","tip"].map(k=>pct(s,x=>x.region===k)),...[...["sweet","quality"].map(k=>v=>fraction(v,k)),v=>mean(v,"exit"),v=>pct(v,x=>x.trajectory==="liner"),v=>pct(v,foul),v=>pct(v,hr)].map(f=>change(r,s,f))];
};
table("条件 件数 接触率 0端 100端 根元 芯 先端 芯評価 最終 速度 ライナー ファウル 越え",situations.map(v=>metrics(...v)));
table("位置 内角芯 中央芯 外角芯 外際芯 外ボール芯",["meet5","cpu","near","away","front","back"].map(id=>[ids[id],...["inside","middle","outside","outEdge","outBall"].map(lane=>pct(b.filter(r=>r.id===id&&r.lane===lane),r=>r.region==="core"))]));
title("部位ごとの結果");
table("部位 件数 接触比 芯評価 最終 速度 角度 距離 ゴロ ライナー 飛 ポップ ファウル 越え",[["根元","root"],["芯","core"],["先端","tip"],["どん詰まり","root",.30],["先端低評価","tip",.45]].map(([name,k,cut])=>{
  const r=b.filter(x=>x.region===k&&(!cut||x.sweet<cut));
  return [name,r.length,rate(r.length,b.length),fraction(r,"sweet"),fraction(r,"quality"),mean(r,"exit"),mean(r,"angle"),mean(r,"distance"),...types(r),pct(r,x=>x.pop),pct(r,foul),pct(r,hr)];
}));
for(const [k,label,limits] of [["exit","速度",[70,90,110,130,150]],["angle","角度",[0,10,20,35,50]]]){
  table(label+" "+limits.map((n,i)=>(i?limits[i-1]+"以上～":"")+n+"未満").join(" ")+" "+limits.at(-1)+"以上",[a,b].map((r,i)=>[i?"新":"旧",...[...limits,Infinity].map((v,j)=>pct(r,x=>x[k]>=(limits[j-1]??-Infinity)&&x[k]<v))]));
}
title("追加試験　24シードの選手タイプ別比較");
p("直球145km/h、中央と内外角、両打席、入力指定−220～−120ms。各タイプ3,024件ずつ。乱数は65001から173ずつ離した24系列。方向・打球種は乱数分岐後の集計。");
const oldTypes=read("types-old"),newTypes=read("types-lift");
assert.equal(oldTypes.length,15120);assert.equal(oldTypes.length,newTypes.length);
newTypes.forEach((r,i)=>assert.deepEqual(r.geometry,oldTypes[i].geometry));
table("タイプ 接触 新芯率 初期 総合 最終 速度 ゴロ ライナー 飛 ファウル 越え 芯の越え率",["A","meet5","C","D","E"].map(id=>{
  const byId=r=>r.id===id;
  const before=hits(oldTypes.filter(byId)),after=hits(newTypes.filter(byId));
  return [ids[id],after.length,pct(after,r=>r.region==="core"),...[
    ...["initial","total","quality"].map(k=>v=>fraction(v,k)),v=>mean(v,"exit"),
    ...[0,1,2].map(i=>v=>types(v)[i]),v=>pct(v,foul),v=>pct(v,hr)
    ].map(f=>change(before,after,f)),pct(after.filter(r=>r.region==="core"),hr)];
}));
title("CPU同士の3回制各100試合");
const games=["before","lift"].map(k=>JSON.parse(load("games-"+k+".json")));
table("方式 打席 打数 打率 出塁率 長打率 HR HR/打席 三振/打席 平均合計点 無得点側 0対0 秒 0点 1点 2点 3点 4点 5点以上",games.map((rows,i)=>{
  const sum=key=>rows.reduce((s,r)=>s+r[key],0),scores=rows.flatMap(r=>[r.away,r.home]);
  const ab=sum("atBats"),h=sum("hits"),bb=sum("walks")+sum("hbp"),pa=sum("plateAppearances");
  return [i?"新":"旧",pa,ab,fixed(h/ab,3),fixed((h+bb)/(ab+bb+sum("sacrificeFlies")),3),fixed(sum("totalBases")/ab,3),
    sum("homeRuns"),rate(sum("homeRuns"),pa,2),rate(sum("strikeouts"),pa),fixed((sum("away")+sum("home"))/rows.length,2),
    pct(scores,x=>!x),pct(rows,r=>r.away+r.home===0),mean(rows,"seconds"),...[0,1,2,3,4,5].map(n=>scores.filter(x=>Math.min(x,5)===n).length)];
}));
p("得点分布はチーム単位の件数、無得点側は200チーム中の割合。秒はゲーム内の更新回数から算出。");
fs.writeFileSync("docs/sweet-spot-data.md",lines.join("\n"));
console.log("Paired contact and miss checks passed",old.length);
