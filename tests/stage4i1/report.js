"use strict";
// Generate the measurement appendix from real game logs.
const fs=require("fs"),assert=require("assert/strict");
const dir="backups/stage4i1/";
const sum=(a,f)=>a.reduce((s,r)=>s+(+f(r)||0),0);
const n=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):"—";
const avg=(a,f,d=2)=>n(sum(a,f)/a.length,d);
const pct=(a,f)=>n(100*sum(a,f)/a.length);
const hit=p=>["single","double","triple","homer"].includes(p.result);
const extra=p=>hit(p)&&p.result!=="single";
const ab=p=>hit(p)||["out","strikeout","error","fielderChoice"].includes(p.result);
const ba=a=>n(sum(a,hit)/sum(a,ab),3);
const foul=p=>p.kind==="foul"||p.rolled;
const fair=p=>p.tr&&!foul(p);
const core=p=>p.c?.part==="core"&&p.c.u>=.2&&p.c.u<=.8;
const flush=p=>p.full&&core(p)&&Math.abs(p.c.dt)<=25&&p.c.z<=55;
const call=p=>p.kind==="ball";
const chaseMiss=p=>p.plannedZone&&!p.zone&&Math.abs(p.error)>1e-8&&!p.bait;
const sequence=(p,f)=>{let len=0,best=0;for(const r of p)if(r.result){len=f(r)?len+1:0;best=Math.max(best,len)}return best};
const names=["かんたん","ふつう","つよい","かなりつよい","最強"];
const clubs={tigers:"タイガース",dodgers:"ドジャース",samurai:"侍ジャパン",allstar:"オールスター"};
const sections=new Map();
function row(title,columns,values){
  if(!sections.has(title))sections.set(title,["### "+title,"","|"+columns.join("|")+"|","|"+"---|".repeat(columns.length)]);
  assert.equal(values.length,columns.length,title);
  sections.get(title).push("|"+values.join("|")+"|");
}
function prep(g){
  for(const t of g.turns){
    let pending=[];
    t.starts=0;t.pa=[];
    let prev;
    for(const p of t.p){
      if(!pending.length)t.starts++;
      if(!p.iw){
        p.prev=prev?.type;
        pending.push(p);prev=p;
      }
      if(p.result){
        if(!p.iw)t.pa.push({len:pending.length,f:sum(pending,foul),f2:sum(pending,x=>x.strikes===2&&foul(x))});
        pending=[];
      }
    }
  }
  return g;
}
function summarize(label,g,team=null){
  const sides=g.flatMap(h=>["away","home"].filter(k=>!team||h[k]===team).map(k=>({g:h,k,rec:Object.values(h.records[k==="away"?0:1][0])})));
  const b=sides.flatMap(s=>s.rec),score=k=>sum(b,r=>r[k]),rate=k=>n(score(k)/g.length);
  const t=sides.flatMap(s=>s.g.turns.filter(t=>t.team===s.k)),p=t.flatMap(v=>v.p).filter(r=>!r.iw);
  const x=[label,g.length,score("atBats"),n(score("hits")/score("atBats"),3),rate("runs"),rate("hits"),
    n((score("hits")-score("doubles")-score("triples")-score("homeRuns"))/g.length),...["doubles","triples","homeRuns","walks","hbp","strikeouts"].map(rate),n(p.length/g.length)];
  row(team?"チーム別・自軍のみ":label.includes("／")?"難易度別・両軍合計":"試合平均・両軍合計",
    ["方式","試合","総打数","打率","得点","安打","単打","二","三","本","四","死","三振","球数"],x);
  if(team)return;
  if(!label.includes("／")){
    const times=g.map(v=>v.sec).sort((a,b)=>a-b);
    const q=f=>n(times[Math.ceil(g.length*f)-1],1);
    row("試合時間・秒",["方式","平均","中央値","P90","P95","最大","600秒以上%","延長数","継投試合"],
      [label,avg(g,h=>h.sec,1),n((times[g.length/2-1]+times[g.length/2])/2,1),q(.9),q(.95),q(1),pct(g,h=>h.sec>=600),
      sum(g,h=>h.turns.at(-1).inn>(+label[0]||3)),sum(g,h=>h.records.some(v=>Object.values(v[1]).filter(r=>r.pitchCount>0).length>1))]);
    for(const [scope,u] of [["全",t],["1–2",t.filter(v=>v.inn<=2)]]){
      const balls=v=>sum(v.p,r=>!r.iw);
      row("半イニング",["方式","回","攻撃数","人数","球数","秒","8人%","10人%","12人%","15人%","20球%","30球%","連安","連出","最多点"],
        [label,scope,u.length,avg(u,v=>v.starts),avg(u,balls),avg(u,v=>v.sec),...[8,10,12,15].map(i=>pct(u,v=>v.starts>=i)),
        ...[20,30].map(i=>pct(u,v=>balls(v)>=i)),...[hit,r=>hit(r)||["walk","hbp","error"].includes(r.result)].map(f=>Math.max(...u.map(v=>sequence(v.p,f)))),Math.max(...u.map(v=>v.runs))]);
    }
    const first=p.filter(r=>!r.balls&&!r.strikes),pa=t.flatMap(v=>v.pa);
    row("完了打席と初球",["方式","完了","球/打席","初球B%","初球振%","1球%","≦2%","≧5%","≧6%","≧8%","≧10%","F≧2%","2S後F数","2S後F≧2%"],
      [label,pa.length,avg(pa,v=>v.len,3),pct(first,call),pct(first,r=>r.swing),pct(pa,v=>v.len===1),pct(pa,v=>v.len<=2),
       ...[5,6,8,10].map(i=>pct(pa,v=>v.len>=i)),pct(pa,v=>v.f>=2),sum(pa,v=>v.f2),pct(pa,v=>v.f2>=2)]);
    const f=p.filter(foul);
    const why=r=>r.rolled?"field":r.bunt?"bunt":r.cause;
    row("ファウルの内訳",["方式","判定","全F","確率","方向","時間","延長","バント","野外転出","捕球等アウト","2S後"],
       [label,sum(p,r=>r.kind==="foul"),f.length,...["chance","direction","timing","extension","bunt","field"].map(k=>sum(f,r=>why(r)===k)),sum(f,r=>r.result==="out"),sum(f,r=>r.strikes===2)]);
    const counts=Array.from({length:12},(_,i)=>[Math.floor(i/3),i%3]);
    row("カウント別ボール判定率 %",["方式",...counts.map(a=>a.join("-"))],[label,...counts.map(([b,s])=>pct(p.filter(r=>r.balls===b&&r.strikes===s),call))]);
    if(g.length===600)quality(label,p.filter(r=>r.c&&!r.bunt));
  }
  const seen=p.filter(r=>r.x!=null),iw=sum(t,v=>sum(v.p,r=>r.iw));
  row("配球・実測と意図",["方式","実球","B%","通過既知","内通過%","外通過%","誘い%","誘い外%","制球外%","四球%","敬遠","回避球"],
    [label,p.length,pct(p,call),seen.length,pct(seen,r=>r.zone),pct(seen,r=>!r.zone),pct(p,r=>r.bait),pct(seen,r=>r.bait&&!r.zone),seen.every(r=>r.plannedZone!=null)?pct(seen,chaseMiss):"—",
      n(100*(score("walks")-iw)/score("plateAppearances")),iw,sum(p,r=>r.avoid)]);
  row("球種とコース %",["方式","制球","速球","遅球","決め","狙い内","中央","外","実測内","中央","外"],
    [label,...["normal","fast","slow","special"].map(k=>pct(p,r=>r.type===k)),...["内角","中央","外角"].map(k=>pct(p,r=>r.course?.startsWith(k))),...[-1,0,1].map(k=>pct(seen,r=>r.side===k))]);
  const s=p.filter(r=>r.swing&&!r.bunt&&Number.isFinite(r.timing)),mean=sum(s,r=>r.timing)/s.length;
  row("CPU打撃と時間誤差",["方式","振%","空振/振%","見逃%","F判定%","フェア%","計時数","平均ms","SD","早%","遅%","追加あり%","追加絶対ms"],
    [label,pct(p,r=>r.swing),pct(p.filter(r=>r.swing),r=>r.miss),pct(p,r=>!r.swing),pct(p,r=>r.kind==="foul"),pct(p,fair),s.length,n(mean),
      n(Math.sqrt(sum(s,r=>(r.timing-mean)**2)/s.length)),pct(s,r=>r.timing< -25),pct(s,r=>r.timing>25),pct(s,r=>!!r.extra),avg(s.filter(r=>r.extra),r=>Math.abs(r.extra))]);
  const changes=[r=>r.prev==="fast"&&r.type==="slow",r=>r.prev==="slow"&&["fast","special"].includes(r.type),
    r=>r.prev==="fast"&&r.type==="fast",r=>Math.abs(r.delta)>=30,r=>r.guess,r=>r.guess===false];
  row("最終球の条件別打率（打数）",["方式","速→遅","遅→速・決","速→速","差30以上","予測的中","予測外"],
    [label,...changes.map(f=>{const d=p.filter(r=>ab(r)&&f(r));return ba(d)+" ("+d.length+")"})]);
}
function quality(label,contacts){
  const bands={
    全接触:()=>true,"黄0–30":r=>r.c.z<=30,"30–55":r=>r.c.z>30&&r.c.z<=55,
    "55–70":r=>r.c.z>55&&r.c.z<=70,"70–85":r=>r.c.z>70&&r.c.z<=85,
    "85–100":r=>r.c.z>85&&r.c.z<=100,黄外:r=>r.c.z>100,
    中央:r=>!r.side&&r.c.edge<=-1,内端:r=>r.side<0&&r.c.edge>=-.35&&r.c.edge<=0,
    外端:r=>r.side>0&&r.c.edge>=-.35&&r.c.edge<=0,僅か外:r=>r.c.edge>0&&r.c.edge<=.35,
    芯中央:core,芯端:r=>r.c.part==="core"&&!core(r),根元:r=>r.c.part==="root",先端:r=>r.c.part==="tip",
    会心:flush,"会心9–18度":r=>flush(r)&&r.angle>=9&&r.angle<=18,ライン:r=>r.line,
    "ライン下位":r=>r.line&&["GOOD","FAIR","MISS"].includes(r.c.grade),
    "ライン上位":r=>r.line&&["GREAT!","PERFECT!"].includes(r.c.grade)
  };
  for(const k of ["PERFECT!","GREAT!","GOOD","FAIR","MISS"])bands[k]=r=>r.c.grade===k;
  for(const [key,f] of Object.entries(bands)){
    const d=contacts.filter(f),a=d.filter(fair);
    row("接触別 "+label,["条件","件","安%","長%","本%","初速","角度","距離","ゴ%","ラ%","飛%","F%","線%","内安%","壁%","突破%","二塁打"],
      [key,d.length,pct(d,hit),pct(d,extra),pct(d,r=>r.result==="homer"),...["speed","angle","dist"].map(k=>avg(a,r=>r[k],1)),
      ...["grounder","liner","fly"].map(k=>pct(d,r=>fair(r)&&r.tr===k)),pct(d,foul),pct(d,r=>r.line),pct(d,r=>r.inf&&r.result==="single"),pct(d,r=>r.wall),
      d.some(r=>r.plannedZone!=null)?pct(d,r=>fair(r)&&r.past):"—",sum(d,r=>r.result==="double")]);
  }
}
for(const [file,label] of Object.entries({"A-3":"A","R-3":"R","S-3":"S","P-3":"S＋","final-3":"正式","final-7":"7回","final-9":"9回"})){
  const g=fs.readFileSync(dir+file+".jsonl","utf8").trim().split("\n").map(s=>prep(JSON.parse(s)));
  summarize(label,g);
  if(g.length===600){
    names.forEach((k,i)=>summarize(label+"／"+k,g.filter(v=>v.lv===i+1)));
    for(const [id,k] of Object.entries(clubs))summarize(label+"／"+k,g.filter(v=>v.away===id||v.home===id),id);
  }
}
const input=JSON.parse(fs.readFileSync(dir+"player.json","utf8"));
const bounds=require("../audit-harness").simulate(1,()=>Object.fromEntries([2,5,9].map(m=>[m,sweetSpotBounds(m)])));
function center(r){
  const {start,end}=bounds[r.M],u=(r.pos-start)/(end-start);
  return u>=.2&&u<=.8;
}
const tests={全体:r=>true,右:r=>r.side==="R",左:r=>r.side==="L",中央正時:r=>!r.e&&!r.dx&&!r.curve,
  内端引張:r=>r.dx===-46&&r.e<0&&r.e>=-22&&!r.curve,
  外端流し:r=>r.dx===46&&r.e>0&&r.e<=22&&!r.curve,
  僅か外:r=>r.edge>0&&r.edge<=.35,黄端:r=>r.band==="edge",芯:r=>r.region==="core",根元:r=>r.region==="root",先端:r=>r.region==="tip"};
tests.芯中央=r=>tests.芯(r)&&center(r);
tests.芯端=r=>tests.芯(r)&&!center(r);
for(const m of ["2/2","2/9","5/5","9/2","9/9"]){
  tests[m]=r=>r.M+"/"+r.P===m;
  tests[m+"中央正時"]=r=>tests[m](r)&&tests.中央正時(r);
}
for(const k of [-53,-46,-26,0,26,46,53])tests["狙い"+k]=r=>r.dx===k&&!r.curve;
for(const k of [-74,-22,-12,0,12,22,74])tests[k+"ms"]=r=>r.e===k;
["制球","遅球","速球","決め","内変化","外変化","クロス"].forEach((k,i)=>tests[k]=r=>r.pitch===i);
for(const [k,f] of Object.entries(tests)){
  const [a,b]=input.map(d=>d.filter(f));
  const field=d=>d.filter(r=>r.tr&&!r.foul);
  row("プレイヤー入力・A→正式",["条件","入力","接触","安打","二塁打","本塁打","初速","空振%","引張%","流し%"],
    [k,a.length,sum(b,r=>r.contact),...[hit,r=>r.result==="double",r=>r.result==="homer"].map(fn=>sum(a,fn)+"→"+sum(b,fn)),
    ...[d=>avg(field(d),r=>r.v,1),d=>pct(d.filter(r=>r.sw),r=>!r.contact),d=>pct(field(d),r=>r.dir< -15),d=>pct(field(d),r=>r.dir>15)].map(fn=>fn(a)+"→"+fn(b))]);
}
const marker="## 実測表";
const file="BATTING-STAGE4I1.md";
const intro=fs.existsSync(file)?fs.readFileSync(file,"utf8").split(marker)[0].trim():"";
fs.writeFileSync(file,[intro,marker,...[...sections.values()].map(x=>x.join("\n"))].join("\n\n")+"\n");

