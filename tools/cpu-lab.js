// Installed exclusively by the local development page.
(() => {
  const ui=name=>parent.document.getElementById(name);
  const clock=performance.now.bind(performance);
  let origin=clock(),sim=origin,paused=false,rng=0,latest=null;
  for(const id of ["a","b"])BaseballStrategy.levels.forEach((d,i)=>{
    ui(id).add(new Option(d.name,i+1,i===1,i===1));
  });
  for(const key of ["配球","打席方針","打撃判断","投球結果","打席結果","守備位置","送球判断","進塁判断","盗塁評価","連携戦術","バントの構え","バント警戒","バント再判断","継投","選手起用","交代"]){
    ui("filter").add(new Option(key));
  }
  Object.defineProperty(performance,"now",{value:()=>sim});
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  const advance=advanceGameFrame;
  const fmt=n=>Number.isFinite(n)?Number(n.toFixed(3)):n;
  const labels={take:"見送り",strong:"強振",weak:"軽打",bunt:"バント",grounder:"ゴロ狙い",out:"インプレー",hit:"インプレー",ball:"ボール",strike:"ストライク",foul:"ファウル",hbp:"死球"};
  const results={out:"アウト",single:"単打",double:"二塁打",triple:"三塁打",homer:"本塁打",walk:"四球",hbp:"死球",
    error:"失策",fielderChoice:"野選",strikeout:"三振",sacrificeFly:"犠飛",sacrificeBunt:"犠打"};
  const subs={PH:"代打",PR:"代走",DEF:"守備固め"};
  function describe(r){
    switch(r.event){
      case "配球": return (r.plan.purpose||r.plan.goal)+"　"+pitchTypes[r.plan.type].label;
      case "打席方針": return pitchTypes[r.a.target].label+"待ち　"+labels[r.a.swing];
      case "打撃判断": return labels[r.action]+"　予測横位置 "+Math.round(r.x);
      case "投球結果": return pitchTypes[r.type].label+"　"+(labels[r.kind]||r.kind);
      case "打席結果": return r.batter+"　"+(results[r.result]||r.result);
      case "守備位置": return "外野の深さ "+fmt(r.depth);
      case "送球判断": return getBaseLabel(r.base);
      case "進塁判断": return (r.action||getBaseLabel(r.base)+(r.advance?"へ進む":"を見送る"))+"　"+(r.reason||"");
      case "連携戦術": return r.kind+"　"+r.reason;
      case "バントの構え": return r.method;
      case "バント警戒": return "前進 "+fmt(r.forward);
      case "バント再判断": return r.method+"　"+(r.reason||"");
      case "継投": return r.replace?"交代":"続投";
      case "盗塁評価": return (r.kind||"盗塁")+"　作戦採用率 "+Math.round(r.chance*100)+"%　"+(r.reason||"");
      default: return subs[r.kind||r.choices?.[0]?.kind]||"候補なし";
    }
  }
  function paint(){
    const data=cpuAI.inspect(),all=data.trace;
    if(latest&&latest===all.at(-1))return;
    latest=all.at(-1);
    const rows=all.filter(r=>!ui("filter").value||r.event===ui("filter").value);
    ui("state").textContent="投球履歴　A攻撃 "+data.history.away.length+"球　B攻撃 "+data.history.home.length+"球";
    const output=ui("events");
    output.replaceChildren(...rows.reverse().map(r=>{
      const box=document.createElement("details"),title=document.createElement("summary"),raw=document.createElement("pre");
      title.textContent=r.inning+(r.half==="top"?"表":"裏")+"　"+r.event+"　"+describe(r);
      raw.textContent=JSON.stringify(r,(_,v)=>typeof v==="number"?fmt(v):v,2);
      box.append(title,raw);return box;
    }));
    ui("info").textContent=latest?"直近の判断　"+latest.event+"　"+describe(latest):"";
  }
  function pause(value){
    paused=value;ui("stop").textContent=paused?"再開":"一時停止";
    if(gameClock.suspended)resumeMatch();
  }
  function start(){
    pause(false);latest=null;rng=Number(ui("seed").value)>>>0;
    setSoundEffectsEnabled(false);setBgmEnabled(false);
    cpuAI.debug(true);
    cpuAI.configure({away:+ui("a").value,home:+ui("b").value,learning:ui("learn").checked});
    awayPresetSelect.value="tigers";homePresetSelect.value="dodgers";modeSelect.value="watch";
    inningsSelect.value="3";firstBatSelect.value="away";startGame("watch");
    lastFrameTime=sim;gameClock.remainder=0;origin=clock();paint();
  }
  advanceGameFrame=now=>{
    if(!paused)sim+=Math.min(60,Math.max(0,now-origin))*Number(ui("speed").value);
    origin=now;advance(sim);paint();
  };
  ui("filter").onchange=()=>{latest=null;paint()};
  ui("stop").onclick=()=>pause(!paused);ui("start").onclick=start;
  ui("step").onclick=()=>{pause(true);sim+=1000/60;advance(sim);paint()};
  start();
})();
