"use strict";
stadiumSound=StadiumAudio;
matchReport=(()=>{
  const audio=StadiumAudio, {prefs}=audio;
  Object.assign(audioSettings,{bgm:prefs.bgm,soundEffects:prefs.soundEffects});
  audio.mix();updateAudioToggleButtons();
  if(!prefs.bgm)pauseAllBgm();
  const controls=byId("stadiumOptions");
  for(const [id,name] of Object.entries({master:"全体",music:"BGM",effects:"効果音",
      style:"演出",shake:"小さな画面揺れ",gentle:"光を抑える",shortHR:"本塁打を短縮",shortEnd:"試合終了を短縮"})){
    const row=document.createElement("label"),field=document.createElement(id==="style"?"select":"input");
    const value=document.createElement("output");row.append(name,field,value);
    if(id==="style"){
      for(const text of ["標準","豪華","シンプル"])field.add(new Option(text,text));
      field.value=prefs[id];
    }else if(typeof prefs[id]==="boolean"){
      field.type="checkbox";field.checked=prefs[id];
    }else{
      field.type="range";field.min=0;field.max=100;
      value.textContent=field.value=prefs[id];
    }
    field.oninput=()=>{
      prefs[id]=field.type==="range"?Number(field.value):id==="style"?field.value:field.checked;
      if(field.type==="range")value.textContent=field.value;
      audio.mix(true);
    };
    controls.append(row);
  }
  document.addEventListener("pointerdown",()=>{
    if(!gameClock.suspended)audio.unlock();
  },true);
  const root=document.createElement("section");
  root.id="matchReport";root.hidden=true;root.setAttribute("aria-label","試合結果");
  document.body.append(root);
  const V=ReportViews,esc=V.esc;
  const tabs=["試合結果","打撃成績","投手成績","守備・走塁","PPランキング","試合経過"];
  const leave=["再試合","チーム編成へ","メイン画面へ"];
  const overlay=byId("suspendedMatch"),noticePref=byId("notifyPP");
  let s={},data=null,box,archive,context="",saved=null,ask=-1,answer=false;
  let pauseOrigin="pauseRecords";
  let mode=[],memory=new Map(),search=null,scrollKey="",alertTimer;
  const query=v=>root.querySelector(v),all=v=>Array.from(root.querySelectorAll(v));
  const prefKey="baseball.pp.notice";
  try{noticePref.selectedIndex=Number(localStorage.getItem(prefKey)??1)}catch{}
  noticePref.onchange=()=>{try{localStorage.setItem(prefKey,String(noticePref.selectedIndex))}catch{}};
  const layout=()=>`<div class="sky" aria-hidden="true"></div><div id="recordArchive" hidden></div><div id="recordPanel"></div>`;
  const hints=(items)=>items.map(([key,label])=>`<span><kbd class="${key==="2"?"ok":key==="1"?"back":""}">${key}</kbd> ${label}</span>`).join("");
  function start(){
    root.innerHTML=layout();root.hidden=false;
    box=query("#recordPanel");archive=query("#recordArchive");
    clearMatchInput();gameShow.pad();
    if(typeof shell.inert==="boolean")shell.inert=true;
    root.tabIndex=-1;root.focus({preventScroll:true});
  }
  function hide(){
    root.hidden=true;root.replaceChildren();context="";data=null;ask=-1;
    if(typeof shell.inert==="boolean")shell.inert=false;
    if(overlay)overlay.inert=false;
  }
  function save(){
    const d=V.decorate(gameRecords?.snapshot());
    if(!d?.final||d.id===saved?.id)return;
    saved={id:d.id,message:"記録を保存中…"};
    CareerStats.save(d).then(r=>{
      if(saved?.id!==d.id)return;
      saved={id:d.id,...r};
      if(data?.id===d.id&&context==="result")saveStatus();
    });
  }
  function saveStatus(){
    const el=query(".saveStatus");if(!el)return;
    el.textContent=data?.id===saved?.id?saved.message:"";
    if(saved?.status==="error")el.className="saveStatus failed";
  }
  function open(tab=0){
    if(typeof tab!=="number")tab=0;
    const d=V.decorate(gameRecords?.snapshot());
    if(!d)return;
    start();
    if(gameClock.suspended){
      pauseOrigin=tab===4?"pauseRanking":"pauseRecords";
      overlay.inert=true;
    }
    display(d,gameClock.suspended?"live":"result",tab);
    if(!gameClock.suspended)updateCurrentBgm();
  }
  function career(preview){
    start();
    archive.innerHTML=`<div class="boardTop"><strong>${V.icon("fastball")}記録・成績</strong><button class="return" data-do="back">◀ メインに戻る</button></div><div class="careerHost"></div>
      <div class="commands">${hints([["←→","タブ"],["↑↓","選択"],["↑","先頭から見出しへ"],["LT RT","横移動"],["2","決定"],["1","戻る"]])}</div>`;
    showArchive();
    CareerStats.mount(query(".careerHost"),d=>display(d,"past"),()=>{hide();clearMatchInput();byId("openRecords").focus()},preview);
  }
  function showArchive(){
    root.setAttribute("aria-label","記録・成績");context="career";data=null;archive.hidden=false;box.hidden=true;root.focus({preventScroll:true});
  }
  function display(d,source,tab=0){
    data=d;context=source;archive.hidden=true;box.hidden=false;
    mode=tabs.map(()=>0);memory.clear();scrollKey="";ask=-1;search=null;
    s={tab,team:d.firstBatTeam,person:null,pa:null,point:null,mode:0,sort:null,row:0,map:{view:0}};
    const title=source==="live"?"試合途中":source==="past"?"過去の試合":"試合結果";
    root.setAttribute("aria-label",title);
    box.innerHTML=`<div class="boardTop"><strong>${V.icon("fastball")}${title}</strong>
      <div class="scoreStrip"><b>${esc(d.teams.away)}</b><span>${d.scores.away} − ${d.scores.home}</span><b>${esc(d.teams.home)}</b></div>
      <div class="park">${esc(d.stadium)} <span>${d.inning}回${source==="live"?(d.half==="top"?"表":"裏")+"・暫定PP":"終了"}</span></div></div>
      <nav class="recordTabs">${tabs.map((t,k)=>`<button data-do="tab" data-id="${k}">${t}</button>`).join("")}</nav>
      <div class="recordBody"></div><div class="commands"></div><div class="recHint" hidden></div>`;
    if(uniforms){
      const kits=uniforms.report(d.teams);
      box.querySelectorAll(".scoreStrip b").forEach((node,i)=>{
        const p=i?kits.home:kits.away;
        node.style.background="linear-gradient("+p.badge+",#101631)";
        node.style.boxShadow="inset 0 -3px "+p.thread;
      });
    }
    draw();
  }
  function stateKey(){return [s.tab,s.team,s.mode,s.person,s.detail,s.pa].join("-")}
  function remember(){
    const el=query("[data-scroll]");if(!scrollKey)return;
    memory.set(scrollKey,{row:s.row,left:el?.scrollLeft||0,top:el?.scrollTop||0});
  }
  function cursor(move=false){
    const rows=all("[data-row]"),buttons=all('[data-do="leave"]');
    s.row=Math.max(0,Math.min(rows.length+buttons.length-1,s.row));
    rows.forEach((r,i)=>r.classList.toggle("selected",!search?.header&&s.row===i));
    buttons.forEach((b,i)=>b.classList.toggle("target",!search?.header&&s.row===rows.length+i));
    if(move)(rows[s.row]||buttons[s.row-rows.length])?.scrollIntoView({block:rows[s.row]?"center":"nearest",inline:"nearest"});
    if(search){
      const cell=all(search.selector)[search.at];
      if(cell){cell.classList.add("target");cell.scrollIntoView({block:"nearest",inline:"nearest"})}
    }
  }
  function draw(){
    const el=query(".recordBody");
    scrollKey=stateKey();
    const old=memory.get(scrollKey);
    s.row=old?.row||0;
    el.innerHTML=V.page(data,s);
    all(".recordTabs button").forEach((b,k)=>b.setAttribute("aria-pressed",k===s.tab));
    const bar=box.querySelector(".commands"),personal=s.person!=null;
    const keys=[];
    if(personal){
      if(s.pa==null)keys.push(["←→","詳細切替"]);
    }else{
      const horizontal=s.tab===5&&s.mode===2?"プレー":"タブ";
      keys.push(["←→",context==="result"&&!s.tab?"移動":horizontal]);
      if(query(reportHeader))keys.push(["↑",context==="result"&&!s.tab?"表示切替":"先頭から表示切替へ"]);
    }
    keys.push(["↑↓","選択"]);
    if(s.tab!==0||personal)keys.push(["LT RT","横移動"]);
    keys.push(["2","決定"],["1","戻る"]);
    bar.innerHTML=hints(keys)+(context==="result"&&!personal&&s.tab===0?
      '<span class="saveStatus" role="status"></span>'+leave.map((l,i)=>`<button data-do="leave" data-id="${i}">${l}</button>`).join(""):
      '<button data-do="back">'+(personal?"戻る":context==="live"?"ポーズへ":context==="past"?"履歴へ":"結果へ")+"</button>");
    if(context==="result")saveStatus();
    const scroll=query("[data-scroll]");
    if(scroll&&old){scroll.scrollLeft=old.left;scroll.scrollTop=old.top}
    if(query(".curve")){
      const marker=query('.curve [data-id="'+(s.point??data.plays.length-1)+'"]');
      marker?.scrollIntoView({inline:"center",block:"nearest"});
    }
    if(!personal&&s.tab===0&&!s.mode){
      const img=query(".star canvas"),star=data.players[Number(query(".star")?.dataset?.id)];
      if(img&&star)(uniforms?uniforms.portrait(uniforms.report(data.teams)[star.team]):FieldMotion.ready).then(sheet=>{
        if(!img.isConnected)return;
        FieldMotion.render(img.getContext("2d"),{team:star.team,uniformSheet:uniforms?sheet:null,x:110,y:219,height:177,dir:7,runner:!star.pitch,
          action:"celebrate",seed:3,time:.42,cheer:.86,phase:0,stride:0});
      });
    }
    cursor();root.focus({preventScroll:true});
  }
  function more(text){
    const el=query(".recHint");if(!el)return;
    clearTimeout(alertTimer);el.hidden=false;el.textContent=text;
    alertTimer=setTimeout(()=>el.hidden=true,3400);
  }
  function back(){
    if(ask>=0){ask=-1;query(".leaveConfirm")?.remove();root.focus();return}
    if(context==="career")return CareerStats.navigate("back");
    if(search){search=null;draw();return}
    remember();
    if(s.pa!=null){s.pa=null;return draw()}
    if(s.person!=null){s.person=null;s.detail=null;return draw()}
    if(context==="live"){
      hide();clearMatchInput();gameClock.resumeArmed=false;
      focusPause(byId(pauseOrigin));return;
    }
    if(context==="past")return showArchive();
    if(s.tab||s.mode){s.tab=0;mode[0]=s.mode=0;return draw()}
    confirmLeave(2);
  }
  function confirmLeave(id){
    ask=id;answer=false;
    const cover=document.createElement("div");cover.className="leaveConfirm";
    cover.innerHTML=`<div role="alertdialog"><h3>${["同じ編成で再試合しますか？","チーム編成へ移動しますか？","メイン画面に戻りますか？"][id]}</h3>
      <p>${saved?.status==="error"?"この試合の保存に失敗しています。":"現在の試合結果画面を閉じます。"}</p>
      <button data-do="back" class="target">キャンセル</button><button data-do="accept">${leave[id]}</button></div>`;
    root.append(cover);root.focus();
  }
  function action(cmd,i,el){
    if(cmd==="back")return back();
    if(cmd==="accept"&&ask>=0){
      const next=ask;hide();clearMatchInput();
      if(next===0)return startGame();
      showMenu();if(next===1)updateMenuModeView("versus");return;
    }
    if(ask>=0)return;
    if(cmd==="leave")return confirmLeave(i);
    if(cmd==="expand"){
      const r=el.nextElementSibling;r.hidden=!r.hidden;return;
    }
    if(cmd==="hint")return more(el.dataset.label+"　"+V.help[el.dataset.label]);
    remember();search=null;
    if(cmd==="tab"){s.tab=i;s.person=null;s.pa=null;s.detail=null;s.mode=mode[i]}
    if(cmd==="team")s.team=s.team==="away"?"home":"away";
    if(cmd==="mode"){mode[s.tab]=s.mode=i;if(s.tab===4)s.sort=null}
    if(cmd==="player"){
      s.person=i;s.detail=el.dataset.view;s.map={view:0};s.pa=null;
    }
    if(cmd==="personal"){
      const p=data.players[s.person];
      s.detail=V.personalTabs(p)[i];
    }
    if(cmd==="pa"){
      const a=data.plays.find(x=>x.id===i);
      if(s.person==null){s.person=data.players.findIndex(p=>p.team===a.team&&p.id===a.batterId);s.detail="bat";s.map={view:0}}
      s.pa=i;
    }
    if(cmd==="plot")s.map.view=i;
    if(cmd==="point")s.point=i;
    if(cmd==="delta")s.point=Math.max(0,Math.min((s.point??data.plays.length-1)+i,data.plays.length-1));
    if(cmd==="sort"){
      const key=el.dataset.key,prior=s.sort||{key:V.rankKey(s.mode),asc:false};
      s.sort={key,asc:prior.key===key?!prior.asc:["rank","name","team","role"].includes(key)};
      if(V.help[el.dataset.label])more(el.dataset.label+"　"+V.help[el.dataset.label]);
    }
    draw();
  }
  root.onclick=e=>{
    if(e.target.closest(".career"))return;
    const el=e.target.closest("[data-do]");if(!el)return;
    const r=el.closest("[data-row]");if(r)s.row=all("[data-row]").indexOf(r);
    action(el.dataset.do,Number(el.dataset.id),el);
  };
  root.onchange=e=>{
    if(!e.target.matches(".mapWrap select"))return;
    s.map[e.target.dataset.filter]=e.target.value;draw();
  };
  function navigate(code){
    if(!code)return;
    if(context==="career")return CareerStats.navigate(code);
    const horizontal=code==="left"||code==="right",vertical=code==="up"||code==="down";
    const dir=["left","previous","up","scrollL"].includes(code)?-1:1;
    if(code==="back")return back();
    if(ask>=0){
      if(code==="ok")return answer?action("accept"):back();
      if(horizontal){answer=code==="right";all(".leaveConfirm button").forEach((b,k)=>b.classList.toggle("target",k===+answer))}
      return;
    }
    if(code==="previous"||code==="next")return action("tab",(s.tab+dir+6)%6);
    const scroll=query("[data-scroll]");
    if(code==="scrollL"||code==="scrollR"){scroll?.scrollBy({left:dir*250});return}
    if(code==="detail"&&s.pa==null){
      if(!s.detail&&s.tab===4)search={selector:".ranking th button",at:4};
      else if(s.detail==="map")search={selector:".filters select",at:0};
      if(search){cursor();more("左右で列・条件を選択　上下で条件変更　ボタン2 決定");return}
    }
    if(search){
      const list=all(search.selector),x=list[search.at];
      if(code==="ok"){
        if(x.tagName==="BUTTON")x.click();else{search=null;draw()}
      }else if(vertical&&x.tagName==="SELECT"){
        x.selectedIndex=(x.selectedIndex+dir+x.options.length)%x.options.length;
        s.map[x.dataset.filter]=x.value;draw();
      }else if(vertical||horizontal){
        x.classList.remove("target");search.at=(search.at+dir+list.length)%list.length;cursor();
      }
      return;
    }
    const personal=s.person!=null;
    if(!personal&&s.tab===5&&s.mode===2&&horizontal)return action("delta",dir);
    if((personal&&horizontal)||code==="mode"){
      const list=all(personal?'.recordBody [data-do="personal"]':'.recordBody [data-do="mode"]');
      if(s.detail==="map"&&code==="mode")return action("plot",(s.map.view+1)%4);
      if(list.length)return list[(list.findIndex(b=>b.getAttribute("aria-pressed")==="true")+dir+list.length)%list.length].click();
    }
    if(horizontal&&!personal){
      if([1,2,3].includes(s.tab))return action("team");
      if(s.tab===5&&s.mode===2)return;
      return action("tab",(s.tab+dir+6)%6);
    }
    if(code==="detail"&&!personal&&s.tab===5&&s.mode===2)return action("team");
    const rows=all("[data-row]"),buttons=all('[data-do="leave"]');
    if(vertical){
      const end=rows.length+buttons.length;
      if(!end){scroll?.scrollBy({top:dir*145});return}
      s.row=(s.row+dir+end)%end;
      cursor(true);
    }
    if(code==="ok"){
      const item=rows[s.row]||buttons[s.row-rows.length];item?.click();
    }
  }
  function key(e){
    e.stopImmediatePropagation();
    if(e.code==="Tab"){
      const focusables=all(ask>=0?".leaveConfirm button":"button:not(:disabled),select,summary").filter(b=>b.getClientRects().length);
      if(focusables.length){e.preventDefault();focusables[(focusables.indexOf(document.activeElement)+(e.shiftKey?-1:1)+focusables.length)%focusables.length].focus()}
      return;
    }
    if(e.target?.matches?.("input,select")&&e.code!=="Escape")return;
    if(e.target?.matches?.("button")&&["Space","Enter"].includes(e.code)&&!e.repeat){e.preventDefault();return e.target.click()}
    e.preventDefault();
    const code=({ArrowLeft:"left",ArrowRight:"right",ArrowUp:"up",ArrowDown:"down",Space:"ok",Enter:"ok",Escape:"back",PageUp:"previous",PageDown:"next",KeyQ:"previous",KeyE:"next",KeyX:"mode",KeyY:"detail",BracketLeft:"scrollL",BracketRight:"scrollR"})[e.code];
    if(code&&e.target?.matches?.("button"))root.focus({preventScroll:true});
    if(e.repeat&&!["up","down","scrollL","scrollR"].includes(code))return;
    navigate(code);
  }
  // Follow the visible rows. Disabled substitutions keep their column but cannot receive focus.
  function pauseRows(){
    const rows=Array.from(overlay.querySelectorAll("#displayOptions select"),el=>[el]);
    const choices=overlay.querySelectorAll(".pauseChoices button");
    for(let i=0;i<choices.length;i+=2)rows.push([choices[i],choices[i+1]]);
    for(const detail of overlay.querySelectorAll("details")){
      rows.push([detail.querySelector("summary")]);
      if(detail.open)for(const el of detail.querySelectorAll("select,input"))rows.push([el]);
    }
    rows.push([byId("pauseExit"),byId("resumeMatchButton")]);
    return rows.filter(row=>row.some(el=>el&&!el.disabled));
  }
  function focusPause(el=byId("pauseRecords")){
    if(el.disabled)el=byId("resumeMatchButton");
    overlay.classList.add("padNav");
    el.focus({preventScroll:true});
    el.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  overlay.addEventListener("pointerdown",()=>overlay.classList.remove("padNav"));
  function pauseMove(code){
    if(code==="mode"&&!byId("pauseRanking").disabled)return open(4);
    if(code==="detail"&&!byId("pauseRecords").disabled)return open(0);
    const rows=pauseRows();
    const current=document.activeElement;
    const i=rows.findIndex(row=>row.includes(current));
    if(code==="back"){
      const detail=current?.closest("details[open]");
      if(!detail)return resumeMatch();
      detail.open=false;return focusPause(detail.querySelector("summary"));
    }
    if(i<0)return focusPause();
    const row=rows[i],col=row.indexOf(current);
    const dir=code==="left"||code==="up"?-1:1;
    if(code==="up"||code==="down"){
      const next=rows[(i+dir+rows.length)%rows.length];
      return focusPause(next[col]&&!next[col].disabled?next[col]:next.find(el=>el&&!el.disabled));
    }
    if(!["left","right","ok"].includes(code))return;
    if(row.length>1&&code!=="ok"){
      const other=row[col+dir];
      if(other&&!other.disabled)focusPause(other);
      return;
    }
    focusPause(current);
    if(current.tagName==="SELECT"){
      current.selectedIndex=(current.selectedIndex+dir+current.options.length)%current.options.length;
      current.dispatchEvent(new Event("input",{bubbles:true}));
      current.dispatchEvent(new Event("change",{bubbles:true}));
    }else if(current.type==="range"){
      current.value=Number(current.value)+dir*5;
      current.dispatchEvent(new Event("input",{bubbles:true}));
    }else if(code==="ok")current.click();
    else if(current.tagName==="SUMMARY")current.parentElement.open=dir>0;
    else if(current.type==="checkbox"&&current.checked!==(dir>0))current.click();
  }
  const reportHeader='.recordBody [data-do="team"],.recordBody [data-do="mode"]';
  function reportMove(code){
    if(context==="career")return CareerStats.navigate(code,true);
    if(ask>=0)return navigate(code);
    // Keep tab switching available with just the stick, even on team-specific tables.
    if(!search&&s.person==null){
      if(context==="result"&&s.tab===0&&query('[data-do="leave"].target')){
        const count=all("[data-row]").length;
        if(code==="left"||code==="right"){
          s.row=count+(s.row-count+(code==="left"?-1:1)+leave.length)%leave.length;
          return cursor(true);
        }
        if(code==="back"&&count){s.row=count-1;return cursor(true)}
      }
      if(code==="up"&&s.row===0){
        const list=all(reportHeader);
        if(list.length){
          remember();
          search={selector:reportHeader,at:Math.max(0,list.findIndex(b=>b.getAttribute("aria-pressed")==="true")),header:true};
          cursor();more("左右で表示を選択　ボタン2 決定　ボタン1 一覧へ");return;
        }
      }
      if(code==="left"||code==="right"){
        if(s.tab!==5||s.mode!==2)return navigate(code==="left"?"previous":"next");
      }
    }
    if(search?.header&&["ok","back","down","up"].includes(code)){
      query(".recHint").hidden=true;
      if(code!=="ok")return back();
    }
    navigate(code);
  }
  function pausePad(){
    gameShow.pad(context==="live"?reportMove:pauseMove);
  }
  byId("pauseRecords").onclick=()=>open(0);
  byId("pauseRanking").onclick=()=>open(4);
  byId("openRecords").onclick=()=>career();
  function innings(){
    const d=gameRecords.snapshot();
    return V.innings({...d,firstBatTeam,inning,maxInnings,half,inningScores,scores,final:gamePhase==="gameover"});
  }
  let recent=null,toast=null;
  function notify(play){
    recent=gameRecords?.snapshot();toast=null;
    const players=(play.pp||[]).filter(r=>r.delta!==0).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
    const level=noticePref.selectedIndex;
    if(!recent)return;
    if(!level||!players.length||level===1&&!players.some(j=>Math.abs(j.delta)>=.75||j.special||Math.abs(j.wpa)>=10)&&!play.tags.length&&!play.runs)return;
    toast={time:null,lines:players.slice(0,level===2?2:1).map(r=>({name:recent.players.find(p=>p.id===r.id&&p.team===r.team)?.name,reason:r.reason||play.text,delta:r.delta}))};
  }
  function liveInfo(){
    if(isAnyPracticeMode()||!gameRecords)return;
    recent??=gameRecords.snapshot();
    if(!recent)return;
    const b=recent.players.find(p=>p.team===battingTeam&&p.id===activeBatter.id);
    const p=recent.players.find(p=>p.team===fieldingTeam()&&p.id===activePitcher.id);
    return {b,p,plays:recent.plays.filter(x=>x.kind==="pa"&&x.team===battingTeam&&x.batterId===activeBatter.id).slice(-4),toast};
  }
  return {open,hide,key,innings,root,navigate,focusPause,pausePad,save,career,notify,liveInfo,
    resetInfo(){recent=toast=null},tick(){gameShow.pad(reportMove,ask<0)},get active(){return !root.hidden}};
})();
