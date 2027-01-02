"use strict";
// All views, including the archive, consume the same immutable game snapshot.
const ReportViews=(()=>{
  const esc=v=>String(v??"").replace(/[<>&"']/g,x=>"&#"+x.charCodeAt(0)+";");
  const missing="―",num=(x,n=2)=>Number.isFinite(x)?x.toFixed(n):missing;
  const signed=(x,n=2)=>Number.isFinite(x)?(x>0?"+":"")+num(x,n):missing;
  const rate=(x,y)=>y>0&&Number.isFinite(x)?num(x/y,3).replace(/^0\./,"."):missing;
  const percent=(x,y)=>y>0&&Number.isFinite(x)?num(100*x/y,1)+"%":missing;
  const teamIDs=["away","home"],opp=t=>t==="away"?"home":"away";
  const role=k=>({CA:"捕",C:"中",R:"右",L:"左",SS:"遊","2B":"二",DH:"指",P:"投",pitcher:"投"}[k]||k||missing);
  const badge=t=>`<i class="side ${t==="away"?"a":"b"}">${t==="away"?"A":"B"}</i>`;
  const icon=(id="ball")=>`<svg viewBox="${id==="fastball"?"0 0 91 52":"0 0 48 48"}" aria-hidden="true"><use href="#lineup-${id}"/></svg>`;
  const inGame=p=>p.inning+"回"+(p.half==="top"?"表":"裏");
  const score=o=>o.away+" − "+o.home;
  const chips=(a,i,cmd="mode")=>`<div class="switchers">${a.map((s,k)=>`<button data-do="${cmd}" data-id="${k}" aria-pressed="${i===k}">${esc(s)}</button>`).join("")}</div>`;
  const sit=s=>{
    if(!s)return missing;
    const b=Object.values(s.bases||{}).map((r,i)=>r?["一","二","三"][i]:"").filter(Boolean);
    return s.outs>=3?"チェンジ":(s.outs||"無")+"死 "+(b.length===3?"満塁":b.length?b.join("・")+"塁":"走者なし");
  };
  const group=(p,t,id)=>p.team===t&&String(p.id)===String(id);
  const forBatter=(a,p)=>a.kind==="pa"&&a.team===p.team&&a.batterId===p.id;
  const forPitcher=(a,p)=>a.team===p.team&&a.pitcherId===p.id;
  const classify=s=>["single","double","triple","homer","strikeout","walk","hbp","sacrificeBunt","sacrificeFly","error"].includes(s)?s:"out";
  const color=x=>x>0?"positive":x<0?"negative":"neutral";
  const pp=(x,sign=false)=>`<b class="${color(x)}">${sign?signed(x):num(x)}</b>`;
  const cost=p=>p.cost>0?p.pp.total/p.cost:null;
  const ip=o=>Number.isFinite(o)?Math.floor(o/3)+"回"+(o%3?" "+o%3+"/3":""):missing;
  const empty=t=>`<div class="empty">${t}</div>`;
  const note=t=>`<div class="guide">${t}</div>`;
  const rank=i=>`<span class="rank r${i}">${i}</span>`;
  const awardNames=["MVP","ベストバッター賞","ベストピッチャー賞","ゴールデングラブ賞","ベストランナー賞","掘り出し物賞"];
  const categories=["batting","pitching","fielding","running"];
  const categoriesJa=["打撃","投球","守備","走塁"];
  const awardIcons=[
    "M9 5h14v7q0 9-7 10-7-1-7-10zM9 8H4q0 10 7 9M23 8h5q0 10-7 9M16 22v5m-6 0h12",
    "M5 27 14 16 23 4q5-2 5 4L16 18 6 28zm-2-2 5 5",
    "M16 3a13 13 0 1 0 .1 0M7 7q12 9 0 18M25 7q-12 9 0 18",
    "M8 26 3 14q0-4 4-2l3 5L8 6q1-4 4 0l2 6V4q2-4 4 0v8l2-7q3-3 4 1l-2 8 3-5q4-2 3 3l-4 14zM9 28h15",
    "M4 11q7 4 13-1l4 6 8 4v4H4zM7 24v3m5-3v3m9-3v3m5-3v3M17 14l-3 2m7 1-3 2",
    "M3 12 9 5h14l6 7-13 16zM3 12h26M16 28l-6-16 6-7 6 7z"
  ];
  function awards(d){
    const list=d.players.slice().sort((a,b)=>a.pp.rank-b.pp.rank);
    const winner=d.mvp?.unplayed?{...d.mvp,role:"未出場",pp:{total:0}}:d.mvp&&list.find(p=>group(p,d.mvp.team,d.mvp.id));
    return [winner,...categories.map(k=>list.filter(p=>p.pp[k]>1e-9).sort((a,b)=>b.pp[k]-a.pp[k])[0]),
      list.filter(p=>cost(p)>0).sort((a,b)=>cost(b)-cost(a))[0]];
  }
  function decorate(d){
    if(d?.final){
      const winners=awards(d);
      for(const p of d.players)p.awards=awardNames.filter((_,i)=>winners[i]===p);
    }
    return d;
  }
  const team=(d,t)=>badge(t)+" "+esc(d.teams[t]);
  const selectPlayer=(d,p,type="pp")=>`data-do="player" data-id="${d.players.indexOf(p)}" data-view="${type}"`;
  function teamControl(d,t){
    return `<div class="clubName"><button data-do="team" aria-label="前のチーム">◀</button>${team(d,t)}<button data-do="team" aria-label="次のチーム">▶</button></div>`;
  }
  const head=(title,right="")=>`<div class="subhead"><div>${title}</div>${right}</div>`;
  function innings(d){
    const n=Math.max(d.maxInnings,d.inning);
    const columns=Array.from({length:n},(_,i)=>i+1);
    return `<div class="lineScroll"><table class="scoreboard"><thead><tr><th>チーム</th>${columns.map(i=>`<th>${i}</th>`).join("")}<th>R</th><th>H</th><th>E</th></tr></thead><tbody>`+
      [d.firstBatTeam,opp(d.firstBatTeam)].map((t,j)=>{
        const players=d.players.filter(p=>p.team===t);
        const hits=players.reduce((s,p)=>s+(p.bat?.hits||0),0), errors=players.reduce((s,p)=>s+(p.field?.errors||0),0);
        return `<tr><td>${team(d,t)}</td>${columns.map(i=>`<td>${i>d.inning?"–":i===d.inning&&j===1&&d.half==="top"?d.final?"×":"–":d.inningScores[t][i-1]??0}</td>`).join("")}<td>${d.scores[t]}</td><td>${hits}</td><td>${errors}</td></tr>`;
      }).join("")+"</tbody></table></div>";
  }
  function highlights(p){
    if(p.unplayed)return "旧MVP判定による選出";
    const b=p.bat,q=p.pitch,f=p.field,r=p.run;
    return [b?.homeRuns&&b.homeRuns+"本塁打",b?.hits&&b.hits+"安打",b?.rbi&&b.rbi+"打点",q&&ip(q.outs)+" "+q.strikeouts+"奪三振",r?.steals&&r.steals+"盗塁",f?.assists&&f.assists+"補殺",f?.putouts&&f.putouts+"刺殺",b?.runs&&b.runs+"得点",b?.walks&&b.walks+"四球"].filter(Boolean).slice(0,3).join("　")||esc(role(p.role));
  }
  function summary(d,s){
    const m=awards(d)[0],win=d.final?d.winner?team(d,d.winner)+" の勝利":"引き分け":inGame(d)+"　試合途中";
    const top=t=>d.players.filter(p=>p.team===t).sort((a,b)=>a.pp.rank-b.pp.rank).slice(0,3);
    const prize=d.final&&s.mode===1;
    const nameOf=k=>d.players.filter(p=>p.pitch?.[k]).map(p=>badge(p.team)+" "+esc(p.name)).join(" / ");
    const homers=d.players.filter(p=>p.bat?.homeRuns).map(p=>badge(p.team)+" "+esc(p.name)+(p.bat.homeRuns>1?" "+p.bat.homeRuns+"本":"")+(p.bat.splashHits?" 🌊 SPLASH HIT ×"+num(p.bat.splashHits):"")).join("・");
    let body=`<div class="recap">${head(`<strong>${d.final?"GAME SET":""}</strong> ${win} <small>${esc(d.endReason)}</small>`,d.final?chips(["ハイライト","個人賞"],s.mode):"")}${innings(d)}`;
    if(prize){
      body+='<div class="prizes">'+awards(d).map((p,i)=>{
        const why=!p?"":i===0?highlights(p):i===5?"コスト "+p.cost+"　効率 "+num(cost(p)):categoriesJa[i-1]+"基本 "+num(p.pp[categories[i-1]])+"　"+highlights(p);
        return `<button class="award" ${p&&!p.unplayed?selectPlayer(d,p)+" data-row":"disabled"}><svg viewBox="0 0 32 32"><path d="${awardIcons[i]}"/></svg><span>${awardNames[i]}</span><strong>${p?badge(p.team)+" "+esc(p.name)+" "+pp(p.pp.total)+" PP":"該当者なし"}</strong><small>${why}</small></button>`;
      }).join("")+"</div>";
    }else{
      const star=d.final?m:top(d.firstBatTeam).concat(top(opp(d.firstBatTeam))).sort((a,b)=>a.pp.rank-b.pp.rank)[0];
      body+=`<div class="leaders"><button class="star" ${star&&!star.unplayed?selectPlayer(d,star)+" data-row":"disabled"}><span>★ ${d.final?"MVP":"暫定 1位"} ★</span>${star?`<canvas width="240" height="240"></canvas><b>${esc(star.name)}</b><small>${team(d,star.team)}　${esc(role(star.role))}</small><strong>${num(star.pp.total)} PP</strong><small>${highlights(star)}</small>`:"該当者なし"}</button>`+
        teamIDs.map(t=>`<section class="leader ${t}"><h3>${team(d,t)} <small>PP TOP 3</small></h3>${top(t).map((p,k)=>`<button ${selectPlayer(d,p)} data-row>${rank(k+1)}<b>${esc(p.name)}</b>${pp(p.pp.total)}<small>${highlights(p)}</small></button>`).join("")}</section>`).join("")+"</div>";
    }
    return body+`<div class="decisions">${d.final?["win","loss","hold","save"].map((k,i)=>`<span><b>${["勝 W","敗 L","ホールド H","セーブ S"][i]}</b> ${nameOf(k)||missing}</span>`).join(""):"試合途中のPPは暫定値です。"}<span><b>本塁打</b> ${homers||missing}</span></div></div>`;
  }
  const sum=(rows,key)=>rows.reduce((s,r)=>s+(r[key]??0),0);
  function totals(rows){
    const o={};
    for(const row of rows)for(const [k,v]of Object.entries(row))if(typeof v==="number")o[k]=(o[k]||0)+v;
    return o;
  }
  function bat(p){
    const b=p.bat||{};
    return {...b,steals:p.run.steals,caught:p.run.caught,errors:p.field.errors};
  }
  function battingRates(b){
    const bases=b.hits+b.walks+b.hbp,den=b.atBats+b.walks+b.hbp+b.sacrificeFlies;
    return {...b,avg:rate(b.hits,b.atBats),obp:rate(bases,den),slg:rate(b.totalBases,b.atBats),
      ops:den&&b.atBats?num(bases/den+b.totalBases/b.atBats,3):missing,risp:rate(b.rispHits,b.rispAtBats)};
  }
  function pitching(q){
    return {...q,ip:ip(q.outs),era:q.outs?num(q.earnedRunsAllowed*27/q.outs):missing,avg:rate(q.hitsAllowed,q.atBats),
      whip:q.outs?num((q.hitsAllowed+q.walksAllowed)*3/q.outs):missing};
  }
  function field(p,running){
    const f=p.field,r=p.run;
    return running?{...r,attempt:r.steals+r.caught,success:percent(r.steals,r.steals+r.caught),basic:p.pp.running,credit:p.pp.running*.6}:
      {...f,chances:f.putouts+f.assists+f.errors,percentage:rate(f.putouts+f.assists,f.putouts+f.assists+f.errors),basic:p.pp.fielding,credit:p.pp.fielding*.6};
  }
  const help={
    OPS:"出塁率と長打率の合計",WHIP:"投球1回あたりに許した安打と四球の合計",WPA:"プレーによる自チームの推定勝利確率の変化。10ポイントで評価1点",
    PP:"総合評価。基本点×0.6 ＋ WPA評価×0.4 ＋ 特別ボーナス",効率:"編成コスト1あたりの総合PP",防御率:"自責点×27÷投球アウト数（9回換算）",
    得点圏:"二・三塁に走者がいる打席での打率",打率:"安打数÷打数",出塁率:"（安打＋四死球）÷（打数＋四死球＋犠飛）",長打率:"塁打数÷打数",守備率:"（刺殺＋補殺）÷守備機会"
  };
  const header=(title,k,sort)=>{
    const h=help[title],dir=sort&&sort.key===k?(sort.asc?"▲":"▼"):"";
    return `<th>${h||sort?`<button data-do="${sort?"sort":"hint"}" data-key="${k}" title="${esc(h||"並べ替え")}" data-label="${title}">${title}${dir}</button>`:title}</th>`;
  };
  function resultCell(a){
    return `<button class="result ${classify(a.result)}" data-do="pa" data-id="${a.id}">${a.result==="homer"?"☆":""}${esc(a.code)}</button>`;
  }
  function frame(columns,body,foot="",cls="",sorting=null){
    return `<div class="gridScroll" data-scroll><table class="stats ${cls}"><thead><tr>${columns.map(([k,t])=>header(t,k,sorting)).join("")}</tr></thead><tbody>${body}</tbody>${foot?"<tfoot><tr>"+foot+"</tr></tfoot>":""}</table></div>`;
  }
  const asCells=(cols,r)=>cols.map(([k])=>"<td>"+(r[k]??missing)+"</td>").join("");
  const compact="avg:打率 atBats:打 runs:得 hits:安 rbi:点 strikeouts:振 walks:四 hbp:死 sacrificeBunts:犠 steals:盗 errors:失 homeRuns:本";
  const fullBat="plateAppearances:打席 atBats:打数 runs:得点 hits:安打 singles:単打 doubles:二塁打 triples:三塁打 homeRuns:本塁打 totalBases:塁打 rbi:打点 strikeouts:三振 walks:四球 intentionalWalks:敬遠 hbp:死球 sacrificeBunts:犠打 sacrificeFlies:犠飛 steals:盗塁 caught:盗塁死 groundedIntoDoublePlays:併殺打 errors:失策 avg:打率 obp:出塁率 slg:長打率 ops:OPS risp:得点圏";
  const pitchingCols="ip:投球回 pitchCount:球数 battersFaced:打者 hitsAllowed:被安 doubles:二塁打 triples:三塁打 homeRuns:被本 strikeouts:奪振 walksAllowed:四球 intentionalAllowed:与敬遠 hbp:死球 runsAllowed:失点 earnedRunsAllowed:自責 era:防御率 avg:被打率 whip:WHIP";
  const columns=s=>s.split(" ").map(x=>x.split(":"));
  function batView(d,s){
    const book=!s.mode,cols=columns(book?compact:fullBat);
    const list=d.players.filter(p=>p.team===s.team).sort((a,b)=>(a.order??99)-(b.order??99)||a.entrySequence-b.entrySequence);
    const innings=Array.from({length:book?Math.max(d.inning,d.maxInnings):0},(_,i)=>["i"+i,(i+1)+"回"]);
    const body=list.map((p,i)=>{
      const a=d.plays.filter(x=>forBatter(x,p)),sub=p.order&&list[i-1]?.order===p.order;
      const pos=["打","走","守"].includes(p.entry)?p.entry:role(p.role);
      return `<tr data-row ${selectPlayer(d,p,"bat")}><td>${!p.order?"–":sub?"↳":`<em><span>${p.order}</span></em>`}</td><td>${esc(pos)}</td><td class="playerName">${esc(p.name)}</td><td class="pt" ${selectPlayer(d,p)}>${pp(p.pp.total)}</td>`+
        asCells(cols,battingRates(bat(p)))+
        innings.map((_,i)=>'<td class="results">'+a.filter(x=>x.inning===i+1).map(resultCell).join("")+"</td>").join("")+"</tr>";
    }).join("");
    const total=`<td colspan="3">チーム合計</td><td class="pt">${pp(list.reduce((v,p)=>v+p.pp.total,0))}</td>`+
      asCells(cols,battingRates(totals(list.map(bat))))+innings.map(()=>"<td></td>").join("");
    return head(teamControl(d,s.team),chips(["スコアブック","詳細成績"],s.mode))+
      frame([...columns("order:順 role:守 name:選手名 total:PP"),...cols,...innings],body,total,"lineup "+(book?"compact":"wide"))+
      note(book?'<span class="single">● 安打</span><span class="homer">☆ 本塁打</span><span class="walk">● 四死球</span><span class="sacrificeFly">● 犠打・犠飛</span><span class="error">● 失策出塁</span><small>打席を選ぶと投球履歴　／　PP は評価内訳</small>':"率は当試合のみ　｜　犠打は犠牲バント　｜　分母が0の項目は ―　｜　見出しで指標の説明");
  }
  function decisionBadge(q,final){
    if(!final)return q.provisional ? '<small class="pendingDecision">'+esc(q.provisional)+'</small>' : missing;
    const key=["win","loss","hold","save"].find(k=>q[k]);
    return key ? '<b class="pitchDecision '+key+'">'+({win:"勝 W",loss:"敗 L",hold:"ホ H",save:"セ S"})[key]+'</b>' : missing;
  }
  function pitchView(d,s){
    const list=d.players.filter(p=>p.team===s.team&&p.pitch).sort((a,b)=>a.pitch.order-b.pitch.order);
    const cols=columns(pitchingCols);
    const body=list.map(p=>{
      const q=p.pitch;
      return `<tr data-row ${selectPlayer(d,p,"pitch")}><td class="playerName">${esc(p.name)}</td><td class="pt" ${selectPlayer(d,p)}>${pp(p.pp.total)}</td><td>${q.started?"先発":"救援"}</td><td>${decisionBadge(q,d.final)}</td>`+asCells(cols,pitching(q))+"</tr>";
    }).join("");
    return head(teamControl(d,s.team),"<small>防御率は9回換算</small>")+
      (list.length?frame([...columns("name:投手名 total:PP started:登板 win:記録"),...cols],body,
        '<td>チーム合計</td><td colspan="3"></td>'+asCells(cols,pitching(totals(list.map(p=>p.pitch)))),"pin pitch"):
        empty("まだ登板記録はありません"))+note("投手を選ぶと判定理由・球種別分析を表示　｜　投球回の分数はアウト数を表します");
  }
  function gloveView(d,s){
    const run=s.mode===1;
    const list=d.players.filter(p=>p.team===s.team);
    const cols=columns(run?"runs:得点 attempt:企図 steals:盗塁 caught:盗塁死 success:成功率 extra:追加進塁 tagUps:タッチアップ outs:走塁死 firstToThird:一→三 secondToHome:二→本 basic:基本点 credit:反映PP":"chances:機会 putouts:刺殺 assists:補殺 errors:失策 doublePlays:併殺 great:好守 dives:ダイブ jumps:跳捕 homeAssists:本塁補殺 caughtStealing:盗塁阻止 percentage:守備率 basic:基本点 credit:反映PP");
    const body=list.map(p=>{
      const r=field(p,run);
      return `<tr data-row ${selectPlayer(d,p,"field")}><td class="playerName">${esc(p.name)}</td><td>${esc(role(p.role))}</td>`+
        asCells(cols,{...r,basic:num(r.basic),credit:pp(r.credit)})+"</tr>";
    }).join("");
    return head(teamControl(d,s.team),chips(["守備成績","走塁成績"],s.mode))+
      frame([["name","選手名"],["role","守"],...cols],body,"","pin glove")+
      note((run?"追加進塁・タッチアップは参考記録":`刺殺とPPの捕球評価は別集計　｜　ダイブ・跳捕は成功数${d.unassignedPutouts?.[s.team]?"　｜　受け手を特定できない刺殺 "+num(d.unassignedPutouts[s.team],0):""}`)+"　｜　反映PP ＝ 基本点 × 0.6");
  }
  const rankingCols=columns("rank:順位 team:球団 role:守 name:選手名 total:PP cost:コスト batting:打撃 pitching:投球 fielding:守備 running:走塁 basic:基本計 wpaScore:WPA special:特別 efficiency:効率");
  const rankModes=["総合","Aのみ","Bのみ",...categoriesJa,"WPA","コスト効率"];
  const rankKey=i=>[null,null,null,...categories,"wpaScore","efficiency"][i]||"total";
  function rankings(d,s){
    const list=d.players.filter(p=>![1,2].includes(s.mode)||p.team===teamIDs[s.mode-1]);
    const sort=s.sort||{key:rankKey(s.mode),asc:false};
    const value=(p,k)=>k==="efficiency"?cost(p):k==="total"?p.pp.raw:k==="team"?d.teams[p.team]:p.pp[k]??p[k];
    const compare=(k,asc)=>(a,b)=>{
      const x=value(a,k),y=value(b,k);
      if(x==null||y==null)return (x==null)-(y==null);
      return (asc?1:-1)*(typeof x==="number"?x-y:String(x).localeCompare(String(y),"ja"))||a.pp.rank-b.pp.rank;
    };
    const ordered=list.slice().sort(compare(rankKey(s.mode),false));
    const ranked=p=>rankKey(s.mode)==="efficiency"&&cost(p)==null?null:ordered.indexOf(p)+1;
    const body=list.sort(sort.key==="rank"?(a,b)=>((ranked(a)||999)-(ranked(b)||999))*(sort.asc?1:-1):compare(sort.key,sort.asc)).map(p=>{
      const v=p.pp,place=ranked(p);
      const m=d.final&&d.mvp&&group(p,d.mvp.team,d.mvp.id);
      return `<tr data-row ${selectPlayer(d,p)}><td>${place?rank(place):missing}</td><td title="${esc(d.teams[p.team])}">${badge(p.team)}</td><td>${esc(role(p.role))}</td><td class="playerName">${esc(p.name)}${m?'<small class="mvp">MVP</small>':""}</td><td class="pt">${pp(v.total)}</td><td>${p.cost??missing}</td>`+
        rankingCols.slice(6).map(([key])=>`<td class="${key===rankKey(s.mode)?"pt":""}">${pp(value(p,key))}</td>`).join("")+"</tr>";
    }).join("");
    return head("PPランキング",chips(rankModes,s.mode))+
      frame(rankingCols,body,"","ranking",sort)+note("打撃・投球・守備・走塁は基本点　｜　PP ＝ 基本計 × 0.6 ＋ WPA × 0.4 ＋ 特別　｜　効率 ＝ PP ÷ コスト");
  }
  function ppDetail(p){
    const v=p.pp;
    const metrics=[...categories.map(k=>v[k]),v.wpaScore,v.special],max=Math.max(1,...metrics.map(Math.abs));
    const bars=metrics.map((x,i)=>`<div class="metric"><b>${[...categoriesJa,"WPA","特別"][i]}</b><span><i style="${x<0?"right":"left"}:50%;width:${Math.abs(x)*50/max}%"></i></span>${pp(x,true)}</div>`).join("");
    return `<div class="paper split" data-scroll><div><h3>評価の構成　<small>重み付け前</small></h3>${bars}
      <div class="formula"><div>基本　${num(v.basic)} × 0.6 ${pp(v.basic*.6)}</div>
      <div>WPA　${num(v.wpaScore)} × 0.4 ${pp(v.wpaScore*.4)}</div>
      <div>特別ボーナス ${pp(v.special)}</div><div>総合 PP ${pp(v.total)}</div></div>
      <p>累積の勝利確率変動 ${signed(v.wpa)} ポイント ÷ 10 ＝ WPA評価 ${num(v.wpaScore)}</p></div>
      <div><h3>基本評価の内訳</h3>${v.items.length?`<table class="stats"><thead><tr><th>プレー</th><th>回数</th><th>単価</th><th>基本点</th></tr></thead><tbody>${v.items.map(a=>`<tr><td>${esc(a.label)}</td><td>${a.count}</td><td>${signed(a.unit)}</td><td>${pp(a.points,true)}</td></tr>`).join("")}</tbody></table>`:empty("該当する基本点はありません")}
      <h3>特別ボーナス　<small>1打席の上限 3.00</small></h3>
      ${v.bonuses.map(a=>`<div class="bonusLine">${esc(a.label)} ${pp(a.points,true)}</div>`).join("")||"該当なし"}
      </div></div>`+note("採点は丸める前の数値で計算。表示上の合計には端数の差が生じる場合があります。");
  }
  function history(p){
    const body=p.pp.history.map((a,i)=>`<tr data-row data-do="expand" data-id="${i}"><td>${a.playId==null?"試合終了時":inGame(a)}</td><td>${a.playId==null?"―":(a.outs||"無")+"死 "+esc(a.bases)}</td><td class="eventName">▸ ${esc(a.reason)}</td><td>${pp(a.basic,true)}</td><td>${signed(a.wpa)}</td><td>${pp(a.special,true)}</td><td class="pt">${pp(a.delta,true)}</td><td>${pp(a.total)}</td></tr>
      <tr class="extra" hidden><td colspan="8">${a.details.map(r=>esc(r.label)+" "+signed(r.points)).join("　／　")}　WPA評価 ${signed(a.wpaScore)} × 0.4</td></tr>`).join("");
    return (body?frame(columns("i:回 b:状況 e:プレー a:基本点 w:WPA s:特別 d:獲得PP t:累積PP"),body,"","history"):empty("PPが変動したプレーはまだありません"))+
      note("選択で内訳を展開　｜　WPAは勝利確率の変化（ポイント）　｜　獲得PPは表示上の累積値の差");
  }
  function statLine(p){
    const b=p.bat,a=p.abilities;
    return `<div class="snapshot"><b>${p.order?p.order+"番　":""}${esc(role(p.role))}　${esc(p.entry)}</b>
      ${[["ミート",a.meet],["パワー",a.power],["走力",a.run]].filter(v=>v[1]!=null).map(v=>v.join(" ")).join("　")}<strong>${b.atBats}打数 ${b.hits}安打　${b.homeRuns}本塁打　${b.rbi}打点${b.splashHits?"　SPLASH HIT "+num(b.splashHits):""}</strong></div>`;
  }
  function battingDetail(d,p){
    const list=d.plays.filter(a=>forBatter(a,p));
    return statLine(p)+(list.length?`<div class="paper" data-scroll>${list.map((a,i)=>{
      const c=a.contact,j=a.pp?.find(r=>group(r,p.team,p.id)),q=d.players.find(b=>group(b,opp(p.team),a.pitcherId));
      return `<button class="atBat" data-row data-do="pa" data-id="${a.id}"><span>第${i+1}打席　${inGame(a)}</span><span>${sit(a.before)}　対 ${esc(q?.name??missing)}</span><b class="${classify(a.result)}">${esc(a.code)}　${a.rbi}打点</b><span>${a.pitchIds.length}球　${a.count?`${a.count.balls}B ${a.count.strikes}S`:missing}</span><b>WPA ${signed(j?.wpa)} pt　${pp(j?.delta,true)} PP　›</b>
        ${c?`<small>${esc(c.direction)} ${esc(c.trajectory)}　打球速度 ${num(c.speed,1)} km/h　角度 ${num(c.angle,1)}°　タイミング ${c.timing==null?missing:signed(c.timing,0)} ms　芯 ${percent(c.sweet,1)}</small>`:""}</button>`;
    }).join("")}</div>`:empty("完了した打席はありません"))+note("打席を選択すると、投球の順番と判定位置を確認できます。");
  }
  function fieldDetail(d,p){
    const list=d.plays.flatMap(a=>a.involved.filter(j=>group(j,p.team,p.id)).map(j=>({a,j})));
    return statLine(p)+(list.length?frame(columns("i:回 t:試合状況 a:打席結果 f:関連プレー s:得点"),list.map(({a,j})=>`<tr><td>${inGame(a)}</td><td>${sit(a.before)}</td><td>${esc(a.code)}</td><td class="eventName">${esc(j.text)}</td><td>${score(a.after.scores)}</td></tr>`).join("")):empty("関連するプレーの記録はありません"));
  }
  const count=(a,k)=>a.filter(x=>x[k]).length;
  const unique=(a,k)=>Array.from(new Set(a.map(x=>x[k]).filter(x=>x!=null)));
  function pitchStats(a){
    const v=a.map(x=>x.speed).filter(Number.isFinite);
    const ab=count(a,"atBat");
    return {top:v.length?num(Math.max(...v),0):missing,mean:v.length?num(v.reduce((n,x)=>n+x,0)/v.length,1):missing,
      strike:count(a,"strike"),miss:count(a,"miss"),whiff:percent(count(a,"miss"),count(a,"swing")),avg:rate(count(a,"hit"),ab)};
  }
  function analyze(d,p){
    const a=d.pitches.filter(j=>forPitcher(j,p)),z=pitchStats(a),q=p.pitch;
    const first=a.filter(x=>x.first);
    const title=`<div class="snapshot"><b>${ip(q.outs)}　${q.pitchCount}球</b>最高 ${z.top} ／ 平均 ${z.mean} km/h　${q.strikeouts}奪三振　${q.runsAllowed}失点（自責${q.earnedRunsAllowed}） <strong>スタミナ ${percent(q.stamina,q.maxStamina)}</strong></div>`;
    const body=unique(a,"type").map(t=>{
      const group=a.filter(x=>x.type===t),g=pitchStats(group);
      return `<tr><td class="playerName">${esc(t)}</td><td>${group.length}</td><td class="usage"><div style="width:${percent(group.length,a.length)}"></div>${percent(group.length,a.length)}</td><td>${g.top}</td><td>${g.mean}</td><td>${g.strike}</td><td>${group.filter(x=>x.strike===false).length}</td><td>${g.miss}</td><td>${count(group,"foul")}</td><td>${count(group,"hit")}</td><td>${count(group,"homer")}</td><td>${g.whiff}</td><td>${g.avg}</td></tr>`;
    }).join("");
    const metrics=[["初球ストライク",percent(count(first,"strike"),first.length)],["ストライク率",percent(z.strike,a.length)],["空振り率",z.whiff],
      ["対右 被打率",pitchStats(a.filter(x=>x.hand==="R")).avg],["対左 被打率",pitchStats(a.filter(x=>x.hand==="L")).avg],["得点圏 被打率",rate(q.rispHits,q.rispAtBats)]];
    const reason=q.decisionReason ? `<div class="decisionReason">${decisionBadge(q,d.final)} <b>${d.final?"判定理由":"暫定"}</b>　${esc(q.decisionReason)}</div>` : "";
    return title+reason+(body?frame(columns("t:球種 n:球数 p:割合 h:最高 m:平均 k:ストライク b:ボール s:空振り f:ファウル a:被安 r:被本 w:空振り率 avg:被打率"),body,"","pitchMix"):empty("投球の記録はありません"))+
      `<div class="metrics">${metrics.map(([name,v])=>`<div>${name}<b>${v}</b></div>`).join("")}</div><div class="snapshot">回別球数　${unique(a,"inning").map(n=>n+"回 "+a.filter(x=>x.inning===n).length+"球").join("　")}</div>`+
      note("空振り率 ＝ 空振り ÷ スイング　｜　被打率はその球種で打数が確定した打席を対象に集計");
  }
  const mapModes=["投球位置","ヒートマップ","被安打","空振り"];
  function plot(a,mode,numbered=false,zoom=false){
    // This game judges the footprint on the plate, not a vertical TV strike zone.
    const pts=a.map((p,i)=>({...p,n:i+1})).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
    const field=Math.max(.56, ...pts.map(p=>Math.max(Math.abs(p.x-.5),Math.abs(p.y-.5))+.09));
    const z=175/(zoom?1.05:field),x=c=>210+(c-.5)*z,y=c=>210+(c-.5)*z;
    const outline=[[0,0],[1,0],[.8611,.56],[.5,1],[.1389,.56]].map(([i,j])=>x(i)+","+y(j)).join(" ");
    let svg=`<svg class="zone" viewBox="0 0 420 420" role="img" aria-label="投球位置　捕手側からの俯瞰"><defs><clipPath id="plateZone"><polygon points="${outline}"/></clipPath></defs>
      <rect width="420" height="420" rx="18" fill="#082653"/><path d="M0 210H420M210 0V420" stroke="#3c5883" stroke-dasharray="3 8"/>
      <polygon points="${outline}" fill="#20497c" stroke="white" stroke-width="3"/>
      <g clip-path="url(#plateZone)" stroke="#a6d3fa" stroke-dasharray="5 4">${[1/3,2/3].map(n=>`<path d="M${x(n)} 0V420M0 ${y(n)}H420"/>`).join("")}</g>`;
    if(mode===1){
      const cells=new Map();
      for(const p of pts){
        const k=[Math.floor((x(p.x)-210)/22),Math.floor((y(p.y)-210)/22)].join(",");
        cells.set(k,(cells.get(k)||0)+1);
      }
      for(const [k,n]of cells){
        const [i,j]=k.split(",").map(Number);
        svg+=`<rect x="${210+i*22}" y="${210+j*22}" rx="5" width="21" height="21" fill="${["#278ff1","#18c7ca","#ffc23b","#ff7821","#f63848"][Math.min(4,n-1)]}" opacity=".85"><title>${n}球</title></rect>`;
      }
    }else{
      const shade=p=>mode===2?p.hit?"#ff6653":"#708dad":mode===3?p.miss?"#ffdf3b":"#708dad":p.strike?"#ffcf31":"#42d5fa";
      for(const p of pts)svg+=`<g transform="translate(${x(p.x)},${y(p.y)})"><title>${p.n}球目　${esc(p.type)}　${esc(p.result)}</title><circle r="${numbered?11:6}" fill="${shade(p)}" stroke="white" stroke-width="1.4"/>${numbered?`<text y="5" text-anchor="middle" font-size="14" fill="#001f4a">${p.n}</text>`:""}</g>`;
    }
    return svg+`<g text-anchor="middle" fill="white" font-size="15"><text x="210" y="22">投手側</text><text x="210" y="408">捕手側</text></g></svg>`;
  }
  const filter=(name,k,values,v)=>`<label>${name}<select data-filter="${k}"><option value="">すべて</option>${values.map(([key,label])=>`<option value="${esc(key)}" ${v===String(key)?"selected":""}>${esc(label)}</option>`).join("")}</select></label>`;
  function mapView(d,s,p){
    const data=d.pitches.filter(x=>forPitcher(x,p)),m=s.map;
    const list=data.filter(x=>["type","hand","inning"].every(k=>!m[k]||String(x[k])===m[k]));
    const valid=list.filter(x=>Number.isFinite(x.x)&&Number.isFinite(x.y));
    const zoom=m.scale!=="full",shown=zoom?valid.filter(p=>Math.max(Math.abs(p.x-.5),Math.abs(p.y-.5))<=1.16):valid;
    return `<div class="mapWrap" data-scroll>${plot(shown,m.view,false,zoom)}
      <div><h3>投球コース　<span>位置記録 ${valid.length} ／ 対象 ${list.length}球</span></h3>${chips(mapModes,m.view,"plot")}
      <div class="filters">${filter("球種","type",unique(data,"type").map(v=>[v,v]),m.type)}
      ${filter("打席","hand",[["R","右打者"],["L","左打者"]],m.hand)}
      ${filter("回","inning",unique(data,"inning").map(v=>[v,v+"回"]),m.inning)}
      <label>表示<select data-filter="scale"><option value="zoom">中央拡大</option><option value="full" ${zoom?"":"selected"}>全範囲</option></select></label></div>
      <p>${shown.length<valid.length?`範囲外 ${valid.length-shown.length}球　`:""}${valid.length?['<i style="color:#cb8800">●</i> ストライク　<i style="color:#0284bd">●</i> ボール','同じ区画の球数　<span class="scale"></span>　1 → 5球以上',"赤い点　被安打 "+count(valid,"hit")+"球","黄色の点　空振り "+count(valid,"miss")+"球"][m.view]:"条件に合う投球位置の記録はありません"}</p>
      <div class="metrics"><div>ストライク率<b>${percent(count(list,"strike"),list.length)}</b></div><div>空振り率<b>${pitchStats(list).whiff}</b></div><div>被打率<b>${pitchStats(list).avg}</b></div></div>
      <p>捕手側から見下ろしたホームベース。上下は球の高さではなく奥行きです。白枠は判定範囲、破線は9分割の目安です。</p></div></div>`;
  }
  function pitches(d,a){
    const rows=d.pitches.filter(p=>a.pitchIds.includes(p.id));
    const bat=d.players.find(p=>group(p,a.team,a.batterId)),pitch=d.players.find(p=>group(p,opp(a.team),a.pitcherId));
    return head(inGame(a)+"　"+esc(bat?.name)+"　対　"+esc(pitch?.name),`<b class="${classify(a.result)}">${esc(a.code)}</b>`)+
      `<div class="mapWrap">${plot(rows,0,true)}${frame(columns("n:球順 k:球種 v:球速 r:投球結果"),rows.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.type)}</td><td>${num(x.speed,0)} km/h</td><td>${esc(x.result)}</td></tr>`).join(""))}</div>`+
      note("捕手側からの俯瞰　｜　数字は投球順　｜　上が投手側、下が捕手側　｜　位置が未記録の球は図から除外");
  }
  const personalTabs=p=>["pp","history","bat",...(p.pitch?["pitch","map"]:[]),"field","tactics"];
  const methods=new Map([["full","フルスイング"],["normal","通常スイング"],["half","ハーフスイング"],
    ["ground","ゴロ狙い"],["fly","フライ狙い"],["sacrifice","バント"],["safety","バント"],
    ["bunt","バント"],["buster","バスター"],["take","見送り"]]);
  const method=q=>methods.get(q.tactic?.method);
  const textValue=v=>typeof v==="string"&&v.length?v:missing;
  const recorded=v=>Number.isFinite(v)?v:missing;
  function tacticsTable(title,headings,rows){
    return `<table class="stats pin" aria-label="${esc(title)}"><thead><tr>${headings.map(h=>"<th scope=col>"+esc(h)+"</th>").join("")}</tr></thead><tbody>${
      rows.map(row=>"<tr>"+row.map(v=>"<td>"+esc(v)+"</td>").join("")+"</tr>").join("")
    }</tbody></table>`;
  }
  function tactics(d,p){
    const pitches=d.pitches,plays=d.plays;
    if(!pitches.some(q=>method(q)||q.plan?.purpose)&&!plays.some(a=>a.orderType)){
      return empty(pitches.length?"この試合には戦術の判断記録がありません。":"まだ戦術の記録はありません。");
    }
    // A pitch belongs to the defending team. A completed PA belongs to the
    // attacking team. A steal can end an inning without closing a PA.
    const pa=new Map(plays.filter(a=>a.kind==="pa"&&!a.intentional).map(a=>[a.id,a]));
    const ending=q=>{
      const a=pa.get(q.playId);
      return a&&a.team===opp(q.team)&&a.batterId===q.batterId&&a.pitchIds.at(-1)===q.id?a:null;
    };
    const seen=pitches.filter(q=>q.team===opp(p.team)&&q.batterId===p.id);
    const thrown=pitches.filter(q=>forPitcher(q,p));
    const selected=seen.filter(method);
    const sections=[];
    if(selected.length){
      const rows=[];
      for(const name of new Set(methods.values())){
        const group=selected.filter(q=>method(q)===name);
        if(!group.length)continue;
        const last=group.filter(ending),ab=count(last,"atBat"),hits=count(last,"hit");
        rows.push([name,group.length,count(group,"swing"),percent(count(group,"miss"),count(group,"swing")),
          last.length,ab,hits,count(last,"homer"),rate(hits,ab),
          last.map(q=>textValue(ending(q).code)).join("　")||missing]);
      }
      const closed=selected.map(ending).filter(Boolean);
      const tag=t=>closed.filter(a=>a.tags.includes(t)).length;
      const result=k=>closed.filter(a=>a.result===k).length;
      sections.push(`<h3>打撃方法別　<small>記録 ${selected.length} ／ ${seen.length}球</small></h3>`+
        tacticsTable("打撃方法別",["打撃方法","選択","スイング","空振り率","打席","打数","安打","本塁打","打率","打席結果"],rows)+
        `<p>選択は見送りを含む各球の方針。打席結果と打率は最終球の方針にだけ集計します。</p>`+
        `<p>犠打成功 ${result("sacrificeBunt")}　犠打失敗 ${tag("犠打失敗")}　バント安打 ${tag("バント安打")}　犠飛 ${result("sacrificeFly")}　進塁打 ${tag("進塁打")}　併殺打 ${recorded(p.bat.groundedIntoDoublePlays)}</p>`);
    }else if(seen.length)sections.push("<p>この打者の打撃方法は未記録です。</p>");
    if(thrown.length){
      const stats=list=>{
        const contacts=list.map(ending).filter(a=>["ゴロ","ライナー","飛球"].includes(a?.contact?.trajectory));
        const z=pitchStats(list);
        return [list.length,percent(list.length,thrown.length),z.strike,z.miss,z.whiff,z.avg,
          percent(contacts.filter(a=>a.contact.trajectory==="ゴロ").length,contacts.length)];
      };
      const rows=unique(thrown,"type").map(t=>[textValue(t),...stats(thrown.filter(q=>q.type===t))]);
      const planned=thrown.filter(q=>typeof q.plan?.course==="string"&&q.plan.course.length);
      const labels=["球数","投球割合","ストライク","空振り","空振り率","被打率","ゴロ率"];
      let html=`<h3>投球内容　<small>全 ${thrown.length} 球</small></h3>`+
        tacticsTable("球種別",["球種",...labels],rows);
      if(planned.length){
        const byCourse=[...new Set(planned.map(q=>q.plan.course))].map(c=>[c,...stats(planned.filter(q=>q.plan.course===c))]);
        const goals=new Map();
        for(const q of planned){
          const key=(q.plan.policy?textValue(q.plan.policy)+"・":"")+textValue(q.plan.purpose);
          if(key!==missing)goals.set(key,(goals.get(key)||0)+1);
        }
        html+=`<h3>CPUの配球　<small>狙いの記録 ${planned.length} ／ ${thrown.length}球</small></h3>`+
          tacticsTable("狙ったコース別",["狙ったコース",...labels],byCourse)+
          (goals.size?"<p>"+[...goals].sort((a,b)=>b[1]-a[1]).map(([goal,n])=>esc(goal)+" "+n+"球").join("　")+"</p>":"");
      }else html+="<p>CPUによるコース選択の記録はありません。</p>";
      sections.push(html+"<p>投球割合の分母は全投球。ゴロ率は打球の種類が記録された打席を対象にしています。</p>");
    }
    const r=p.run;
    if(!p.pitch||seen.length||Object.values(r).some(v=>Number.isFinite(v)&&v>0)){
      const steals=plays.filter(a=>a.kind==="steal"&&a.team===p.team&&a.runnerId===p.id&&["steal","caught"].includes(a.result));
      const attempts=Number.isFinite(r.steals)&&Number.isFinite(r.caught)?r.steals+r.caught:null;
      const orders=k=>steals.filter(a=>a.orderType===k).length;
      sections.push("<h3>走塁</h3>"+tacticsTable("走塁",["盗塁企図","盗塁成功","盗塁死","成功率","重盗参加","ディレード","追加進塁","タッチアップ","走塁死"],
        [[recorded(attempts),recorded(r.steals),recorded(r.caught),percent(r.steals,attempts),orders("double"),orders("delayed"),
          recorded(r.extra),recorded(r.tagUps),recorded(r.outs)]])+
        `<p>一塁から三塁へ ${recorded(r.firstToThird)} 回　　二塁から生還 ${recorded(r.secondToHome)} 回　　好走塁（追加進塁とタッチアップ） ${recorded(r.extra+r.tagUps)} 回</p>`);
    }
    return sections.length?`<div class="paper tactics" data-scroll>${sections.join("")}</div>`+
      note("空振り率 ＝ 空振り ÷ スイング　｜　― は対象なし・未記録") : empty("この選手の戦術記録はまだありません。");
  }
  function person(d,s){
    const p=d.players[s.person],v=p.pp;
    if(s.pa!=null)return pitches(d,d.plays.find(a=>a.id===s.pa));
    const choices=personalTabs(p);
    const names={pp:"PP内訳",history:"獲得履歴",bat:"打席別",pitch:"投手記録・球種別",map:"ヒートマップ",field:"関連プレー",tactics:"戦術分析"};
    return `<div class="bio"><button data-do="back">◀ 一覧</button><strong>${team(d,p.team)}　${esc(p.name)}</strong> ${esc(role(p.role))}　コスト ${p.cost??missing}　総合 ${v.rank}位 ／ チーム ${v.teamRank}位 <b>${pp(v.total)} PP</b></div>`+
      chips(choices.map(k=>names[k]),choices.indexOf(s.detail),"personal")+
      ({pp:()=>ppDetail(p),history:()=>history(p),bat:()=>battingDetail(d,p),pitch:()=>analyze(d,p),map:()=>mapView(d,s,p),field:()=>fieldDetail(d,p),tactics:()=>tactics(d,p)})[s.detail]();
  }
  const graphPlays=d=>d.plays.filter(a=>a.before?.wp&&a.after?.wp);
  function graph(d,s){
    const plays=graphPlays(d),t=s.team;
    if(!plays.length)return empty("プレーが確定すると勝利確率が表示されます");
    const start=d.start?.wp?.[t]??plays[0].before.wp[t];
    const delta=a=>a.after.wp[t]-a.before.wp[t];
    const max=plays.reduce((a,b)=>delta(a)>delta(b)?a:b),min=plays.reduce((a,b)=>delta(a)<delta(b)?a:b);
    const w=Math.max(950,plays.length*22),x=i=>56+(w-90)*i/plays.length,y=v=>205-v*175;
    const color=t==="away"?"#125ede":"#d4204e",u=Math.max(0,Math.min(s.point??plays.length-1,plays.length-1));
    const a=plays[u],dots=[0,25,50,75,100].map(n=>`<path d="M53 ${y(n/100)} H${w-23}" stroke="${n===50?"#7896b8":"#d3e1f4"}" stroke-dasharray="${n===50?"6 4":"none"}"/><text x="46" y="${y(n/100)+5}" text-anchor="end">${n}%</text>`).join("");
    const path=plays.map((j,i)=>`L${x(i+.12)} ${y(j.before.wp[t])} L${x(i+1)} ${y(j.after.wp[t])}`).join(" ");
    const marks=plays.map((j,i)=>{
      const important=j===max||j===min||/逆転|同点|決勝|サヨナラ/.test(j.tags.join(""))||(d.final&&i===plays.length-1);
      const cx=x(i+1),cy=y(j.after.wp[t]);
      return (i===0||plays[i-1].inning!==j.inning?`<path d="M${x(i)} 24V210" stroke="#aeccde"/><text x="${x(i)+2}" y="230">${j.inning}回</text>`:"")+
      `<g data-do="point" data-id="${i}" role="button" aria-label="${inGame(j)+" "+esc(j.text)}"><title>${inGame(j)} ${esc(j.text)}</title>${i===u?`<path d="M${cx} 17V212" stroke="${color}" stroke-dasharray="3 4"/>`:""}<circle cx="${cx}" cy="${cy}" r="${i===u?10:important?7:4}" fill="${i===u?"#fff":important?"#ffcf1b":color}" stroke="${color}" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="11" fill="transparent"/></g>`;
    }).join("");
    return `<div class="curveTitle">${teamControl(d,t)}<b>ゲーム内推定勝利確率</b><small>開始 ${percent(start,1)}　金色は重要プレー</small></div>
      <div class="curve" data-scroll><svg viewBox="0 0 ${w} 240" style="min-width:${w*.85}px"><defs><linearGradient id="wpFill" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".2"/><stop offset="1" stop-color="${color}" stop-opacity=".02"/></linearGradient></defs>${dots}
      <path d="M56 ${y(start)} ${path} V205H56Z" fill="url(#wpFill)"/><path d="M56 ${y(start)} ${path}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>${marks}</svg></div>
      <div class="pointDetail"><button data-do="delta" data-id="-1">◀</button><div><b>${inGame(a)}　${sit(a.before)}　${esc(a.text)}</b>　${score(a.before.scores)} → ${score(a.after.scores)}
      <strong>${percent(a.before.wp[t],1)} → ${percent(a.after.wp[t],1)}　${pp(delta(a)*100,true)} pt</strong>
      <small>${[a===max&&delta(a)>0?"最大上昇":"",a===min&&delta(a)<0?"最大低下":"",...a.tags,d.final&&u===plays.length-1&&!a.tags.includes("試合終了")?"試合終了":""].filter(Boolean).map(esc).join("　")}　${(a.pp||[]).map(r=>badge(r.team)+" "+esc(d.players.find(p=>group(p,r.team,r.id))?.name)+" "+signed(r.delta)+" PP").join("　")}</small></div><button data-do="delta" data-id="1">▶</button></div>`;
  }
  function flow(d,s){
    const title=head("試合経過",chips(["全プレー","得点・重要プレー","勝利確率"],s.mode));
    if(s.mode===2)return title+graph(d,s);
    const plays=d.plays.filter(a=>!s.mode||a.featured||a.runs||a.tags?.length||a.result==="homer");
    return title+(plays.length?frame(columns("i:回 o:打順 b:選手 t:プレー a:プレー後 s:スコア wp:勝率変動"),plays.map(a=>{
      const p=d.players.find(j=>a.kind==="change"?group(j,a.changeTeam,a.nextId):group(j,a.team,a.runnerId??a.batterId))||d.players.find(j=>a.involved.some(v=>group(j,v.team,v.id)));
      const wp=a.before.wp&&a.after.wp?(a.after.wp[a.team]-a.before.wp[a.team])*100:null;
      return `<tr data-row ${p?selectPlayer(d,p,a.kind==="pa"?"bat":"field"):""}><td>${inGame(a)}</td><td>${a.kind==="change"?missing:a.order||missing}</td><td>${p?badge(p.team)+" "+esc(p.name):missing}</td><td class="eventName">${a.featured?'<b class="keyPlay" title="ハイライト">★</b> ':""}${esc(s.mode&&a.featured&&a.title?a.title:p&&a.text.startsWith(p.name+"　")?a.text.slice(p.name.length+1):a.text)} ${a.tags.map(j=>`<small>${esc(j)}</small>`).join(" ")}</td><td>${sit(a.after)}</td><td>${score(a.after.scores)}</td><td>${pp(wp,true)} pt</td></tr>`;
    }).join(""),"","flow"):empty("該当するプレーはありません"))+note("★ ハイライト　｜　勝率変動は攻撃側から見た変化（パーセントポイント）");
  }
  function page(d,s){
    // 旧試合の球種名は表示と集計の時だけ読み替え、保存済みの原本には触れない。
    if(s.person!=null && d.pitches?.some(p=>p.type==="直球")){
      d={...d,pitches:d.pitches.map(p=>p.type==="直球"?{...p,type:"制球"}:p)};
    }
    return s.person!=null?person(d,s):[summary,batView,pitchView,gloveView,rankings,flow][s.tab](d,s);
  }
  return {esc,help,page,personalTabs,innings,icon,awards,decorate,awardNames,rankKey,rankingCols,ip,role,classify,battingRates,pitching};
})();
