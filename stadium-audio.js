"use strict";
// 音は試合の乱数を一切消費しない。短い打音は初回操作でバッファ化。
const StadiumAudio = (() => {
  const defaults = {master:80, music:35, effects:85, crowd:65, ambience:65, umpire:70,
    style:"標準", shake:false, gentle:false, shortHR:false, shortEnd:false, soundEffects:true, bgm:true};
  const key = "simplest.stadium.v1";
  const prefs = {...defaults};
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    for (const [k,v] of Object.entries(defaults)) {
      if (typeof saved?.[k] !== typeof v) continue;
      prefs[k] = typeof v==="number" ? clamp(saved[k],0,100) : saved[k];
    }
    if (!["標準","豪華","シンプル"].includes(prefs.style)) prefs.style="標準";
  } catch {}
  let state = 71311;
  const rng = () => (state = (Math.imul(1664525,state)+1013904223)>>>0)/4294967296;
  // file: pages and sandboxed frames can play their media, but routing
  // an opaque media element through Web Audio permanently silences it.
  const localFiles = typeof window!=="undefined" &&
    (window.location?.protocol==="file:" || window.origin==="null");
  let clipPack;
  function localClips(){
    if(!clipPack)clipPack=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="audio/local-effects.js";
      script.onload=()=>{resolve(window.stadiumClips);delete window.stadiumClips;script.remove()};
      script.onerror=()=>{script.remove();reject(Error("local effects"))};
      document.head.append(script);
    });
    return clipPack;
  }
  const bus = {}, samples = {}, active = new Set(), recent = new Map(), history = [];
  const meter = {max:0, missed:0, failed:[], stolen:0};
  const calls = ["strike","ball","out","safe","foul","playball","change","gameset"];
  // 表示名、バス、音色、基音、減衰を含む長さ、ゲイン、優先度
  const bank = {
    perfect:["芯・ジャスト","bat","metal",1620,.49,.92,9],
    hard:["強打","bat","metal",1370,.31,.82,9],
    normal:["通常打","bat","wood",930,.21,.78,9],
    jam:["詰まり","bat","wood",387,.13,.68,9],
    tip:["先端","bat","metal",2040,.17,.58,9],
    nick:["かすり・チップ","bat","wood",2650,.092,.54,9],
    bunt:["バント","bat","wood",610,.088,.48,9],
    step:["踏み込み","pitch","grit",114,.115,.35,3],
    arm:["腕の振り","pitch","air",420,.15,.24,3],
    release:["リリース","pitch","snap",510,.084,.41,6],
    pass:["球の風切り","pitch","air",1000,.119,.27,4],
    swing:["スイング","pitch","air",745,.196,.45,5],
    drive:["強振","pitch","air",546,.232,.51,5],
    mitt:["ミット","glove","snap",272,.16,.68,7],
    pop:["剛速球ミット","glove","snap",382,.179,.79,7],
    ground:["ゴロ捕球","glove","snap",167,.093,.45,5],
    fly:["フライ捕球","glove","snap",227,.13,.55,6],
    liner:["ライナー捕球","glove","snap",357,.116,.69,6],
    catch:["送球を受ける","glove","snap",246,.112,.49,5],
    receive:["強い送球を受ける","glove","snap",287,.134,.6,6],
    error:["はじく","glove","rattle",381,.202,.53,6],
    dive:["着地","glove","grit",104,.238,.52,5],
    tag:["タッチ","glove","snap",193,.09,.45,5],
    dirt:["土のバウンド","ball","grit",168,.115,.39,4],
    grass:["芝のバウンド","ball","grit",119,.089,.26,3],
    bound:["強いバウンド","ball","wood",220,.12,.44,4],
    roll:["転がり","ball","rattle",132,.29,.18,2],
    fence:["フェンス","ball","rattle",84,.358,.68,6],
    foul:["ファウル落下","ball","grit",194,.178,.34,5],
    transfer:["握り替え","throw","grit",227,.085,.24,3],
    toss:["近距離の送球","throw","air",864,.134,.34,4],
    throw:["遠投","throw","air",523,.242,.48,5],
    run:["足音","runner","grit",146,.08,.21,1],
    base:["ベースを踏む","runner","snap",154,.114,.37,4],
    turn:["方向転換","runner","grit",232,.145,.3,2],
    slide:["スライディング","runner","grit",372,.386,.45,4],
    back:["帰塁","runner","grit",247,.24,.35,3],
    tap:["決定","ui","wood",1260,.081,.36,3],
    page:["切り替え","ui","air",1327,.095,.33,2],
    lift:["見出しの登場","special","air",549,.298,.43,6],
    stamp:["見出しの決め","special","snap",98,.33,.67,8],
    shine:["トロフィーの光","special","metal",2240,.48,.42,7],
    launch:["花火の打ち上げ","special","rise",856,.52,.27,4],
    boom:["開花","special","boom",74,.86,.71,7],
    crackle:["しだれ・残響","special","rattle",1690,.755,.29,3],
    walla:["スタンドのざわめき","ambience","recording",0,4.779,.46,1],
    gasp:["どよめき","crowd","swell",648,1.31,.48,4],
    sigh:["ため息","crowd","swell",379,1.64,.39,4],
    clap:["拍手","crowd","clap",1360,1.92,.46,4],
    cheer:["大歓声","crowd","swell",819,3.51,.89,8],
    firework:["花火・遠景","special","boom",94,1.25,.32,4],
    barrel:["会心の響き","bat","metal",1390,.224,.29,9],
    rush:["会心のどよめき","crowd","swell",645,.89,.24,4],
    oldHit:["打球音（hit2.mp3）","bat","recording",0,1.463,.75,9]
  };
  const callNames=["ストライク","ボール","アウト","セーフ","ファウル","プレイボール","チェンジ","ゲームセット"];
  calls.forEach((k,i)=>bank["call_"+k]=[callNames[i],"umpire","wood",[1000,530,778,1135,502,986,864,682][i],.109,.36,6]);
  // Keep the inactive definitions available for later tuning. Only build and
  // play this set, including when a presentation requests a legacy cue.
  const enabled = new Set([
    "swing", "drive", "oldHit", "barrel", "rush", "bunt", "arm", "ground", "toss",
    "dirt", "grass", "bound", "roll", "fence", "foul"
  ]);
  let ac, limiter, output, duck, duckUntil=0, unlocked=false, silent=false;
  const TAU=2*Math.PI;
  function build([,,kind,hz,seconds], variant=0) {
    const rate=32000, length=Math.ceil(rate*seconds);
    const b=ac.createBuffer(1,length,rate), x=b.getChannelData(0);
    const f=hz*(1+(variant-1)*.035), crowd=kind==="swell";
    let lo=0,body=0,high=0,sweep=0,peak=.001;
    for(let i=0;i<length;i++){
      const t=i/rate,p=t/seconds,z=TAU*f*t, n=rng()*2-1;
      lo+=.043*(n-lo);body+=.19*(n-body);high+=.55*(n-high);
      const grit=high-body,air=body-lo;
      let y=0;
      if(crowd){
        const env=Math.sin(Math.PI*p**(hz<450?.53:.88));
        y=(.29*air+.42*lo+.025*grit)*env;
      }else if(kind==="air"||kind==="rise"){
        sweep+=(.054+(.56-.31*p)*f/1410)*(n-sweep);
        y=(sweep-.48*lo+.11*grit)*Math.sin(Math.PI*p)**1.7;
        if(kind==="rise")y+=.128*Math.sin(z*(.69+.49*p))*Math.sin(Math.PI*p);
      }else if(kind==="grit"){
        y=(.55*Math.sin(z*(1-.28*p))*Math.exp(-13*p)+(lo+air+grit*.37)*Math.exp(-3*p)*(1+.3*Math.sin(179*t)));
      }else if(kind==="boom"){
        y=(.36*Math.sin(z*(1-.34*p))*Math.exp(-12*p)+lo*3+air*.43+grit*.7*Math.exp(-39*p))*Math.exp(-5*p);
      }else if(kind!=="clap"){
        const metal=kind==="metal", leather=kind==="snap";
        const low=leather?f:Math.min(265,f*.49);
        const pulse=Math.sin(TAU*low*t*(1-.17*p))*Math.exp(-Math.max(33,8/seconds)*t);
        const crack=(grit*1.4+air+lo)*Math.exp(-t*(leather?90:154));
        const tone=(Math.sin(z)+.38*Math.sin(z*1.53)+.2*Math.sin(z*2.42))*Math.exp(-p*(metal?5:10));
        y=pulse*.73+crack+tone*(metal?.48:leather?.071:.32);
        if(leather)y+=.88*(air+grit)*Math.exp(-125*Math.abs(t-.014));
        if(kind==="rattle")y*=hz>1000?.15:.6;
      }
      x[i]=y;
    }
    if(kind==="rattle"||kind==="clap"||crowd){
      const count=kind==="clap"?248:crowd?Math.ceil(seconds*49):hz>1000?56:9;
      for(let j=0;j<count;j++){
        const start=Math.floor(rng()*(length-1)), vol=rng()*(kind==="clap"?1:crowd?.15:.7)*(crowd?1:1-start/length);
        const f0=(crowd?190:hz)*(.67+.82*rng()), span=crowd?5000:Math.floor(240+1660*rng());
        for(let k=0;k<span && k+start<length;k++){
          const r=k/span, a=TAU*f0*k/rate*(1+.039*r);
          x[start+k]+=vol*(crowd?Math.sin(Math.PI*r)*(Math.sin(a)+.4*Math.sin(a*2)+.19*Math.sin(a*3)):
            Math.exp(-6*r)*(rng()-.5+.33*Math.sin(a)));
        }
      }
    }
    const tap=Math.floor(rate*(kind==="boom"?.137:.036));
    for(let i=0;i<length;i++){
      if(i>=tap && !crowd)x[i]+=x[i-tap]*(kind==="boom"?.29:.09);
      x[i]*=Math.min(1,i/(crowd?1500:13),(length-i)/(crowd?4500:157));
      peak=Math.max(peak,Math.abs(x[i]));
    }
    for(let i=0;i<length;i++)x[i]*=.86/peak;
    return b;
  }
  function ramp(node,value,duration=.026) {
    const t=ac.currentTime;
    node.gain.cancelScheduledValues(t);
    node.gain.setValueAtTime(node.gain.value,t);
    node.gain.linearRampToValueAtTime(value,t+duration);
  }
  function mix(save=false){
    prefs.soundEffects=audioSettings.soundEffects;
    prefs.bgm=audioSettings.bgm;
    if(save&&window===window.top)try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}
    if(output){
      ramp(output,prefs.master/100);
      for(const [k,b] of Object.entries(bus)){
        const v=k==="music"?(prefs.bgm?prefs.music:0):!prefs.soundEffects?0:prefs[k]??prefs.effects;
        ramp(b,v/100);
      }
    }
    musicVolume();
  }
  let directLevel=1,duckFrame=0;
  function musicVolume(){
    const volume=prefs.master*prefs.music/10000*directLevel;
    for(const track of Object.values(bgmTracks)){
      const next=duck?.connected?.has(track) ? .83 : volume;
      if(track.volume!==next)track.volume=next;
    }
  }
  // Match the music bus's temporary attenuation on native players as well.
  function syncDirectMusic(){
    duckFrame=0;
    directLevel=clamp(duck.gain.value,0,1);
    if(ac.currentTime>=duckUntil+.4)directLevel=1;
    else if(ac.state==="running")duckFrame=requestAnimationFrame(syncDirectMusic);
    musicVolume();
  }
  function muteEffects(){ if(!audioSettings.soundEffects) stop();mix(true); }
  let ready=Promise.resolve();
  async function replace(id,path){
    try{
      let bytes;
      if(localFiles){
        const encoded=(await localClips())[id];
        if(!encoded)throw Error("missing local effect");
        bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer;
      }else{
        const r=await fetch(path);
        if(!r.ok)throw Error("audio");
        bytes=await r.arrayBuffer();
      }
      samples[id]=[await ac.decodeAudioData(bytes)];
      if(id==="swing")samples.drive=samples.swing;
    }catch{meter.failed.push(id)}
  }
  function prepare(){
    if(unlocked||typeof window==="undefined")return;
    unlocked=true;
    try{
      ac=new (window.AudioContext||window.webkitAudioContext)({latencyHint:"interactive"});
      output=ac.createGain();limiter=ac.createDynamicsCompressor();
      Object.assign(limiter.threshold,{value:-9});
      limiter.ratio.value=10;limiter.attack.value=.003;limiter.release.value=.17;limiter.knee.value=5;
      output.connect(limiter).connect(ac.destination);
      for(const k of new Set(["music",...Object.values(bank).map(v=>v[1])])){
        bus[k]=ac.createGain();bus[k].connect(output);
      }
      duck=ac.createGain();duck.connect(bus.music);duck.connected=new Set();
      if(!localFiles)for(const track of Object.values(bgmTracks))try{
        ac.createMediaElementSource(track).connect(duck);duck.connected.add(track);
      }catch{}
      mix();
      for(const [k,d] of Object.entries(bank)){
        if(enabled.has(k) && d[2]!=="recording")samples[k]=Array.from({length:d[4]>.5?1:3},(_,i)=>build(d,i));
      }
      ready=Promise.all([replace("swing",sounds.swing.src),replace("oldHit",sounds.hit.src)]);
    }catch{meter.failed.push("Web Audio")}
  }
  function unlock(){
    prepare();
    if(ac?.state==="suspended"&&!gameClock.suspended&&!document.hidden)ac.resume().catch(()=>{});
  }
  function pause(on){
    silent=on;
    if(!ac)return;
    if(on)ac.suspend().catch(()=>{});
    else if(!document.hidden)ac.resume().then(()=>{
      if(localFiles&&!duckFrame&&directLevel!==1)syncDirectMusic();
    }).catch(()=>{});
  }
  function lower(db,hold=.16){
    if(!duck)return;
    const t=ac.currentTime, v=10**(-db/20);
    if(duckUntil>t && duck.gain.value<v)return;
    ramp(duck,v,.028);duckUntil=t+hold;
    duck.gain.setValueAtTime(v,duckUntil);
    duck.gain.linearRampToValueAtTime(1,duckUntil+.39);
    if(localFiles&&!duckFrame)duckFrame=requestAnimationFrame(syncDirectMusic);
  }
  function retire(h){
    if(!active.delete(h))return;
    try{ramp(h.g,0,.016);h.s.stop(ac.currentTime+.019)}catch{}
  }
  // Local stadium recordings. Use the existing mixer and retire the coastal layer
  // on pause/mute, leaving the standard effects and music untouched.
  let crowdLoad, nextWash=0, nextStand=0;
  const coast=new Set();
  function endBay(){
    for(const h of coast)retire(h);
    coast.clear();nextWash=nextStand=0;
  }
  function bay(now){
    if(!ac||silent||!audioSettings.soundEffects||!prefs.master||pauseMenuState.active||gameClock.suspended)return;
    if(!crowdLoad){crowdLoad=replace("cheer",sounds.cheer.src);ready=Promise.all([ready,crowdLoad])}
    const layer=(name,opts)=>{
      const h=play(name,{...opts,bay:true});
      if(h)coast.add(h);
    };
    for(const h of coast)if(!active.has(h))coast.delete(h);
    if(now>=nextStand && samples.cheer){
      layer("cheer",{bus:"ambience",vol:.093,rate:.82,filter:1250,attack:.45,fade:1.19});
      nextStand=now+9500;
    }
    if(now>=nextWash){
      const phase=Math.cos(now*.00046);
      if(inPalace())layer("rush",{bus:"ambience",rate:.51,vol:.16,filter:850});
      layer("swing",{bus:"ambience",vol:.115,rate:.24+.05*phase,filter:1360,attack:.24,fade:.35,pan:phase*.42});
      nextWash=now+3850+phase*1340;
    }
    const d=defenseState,l=d.bayLanding;
    if(gamePhase!=="defense"||!d.active||!(l?.splash||l?.title)||!d.clearedFence||l.skipped)return;
    const age=(now-d.startTime)/1000-l.time;
    if(age>=0&&!l.sound){
      l.sound=true;
      layer(l.kind==="terrace"?"toss":l.kind==="hotel"?"fence":"bound",{bus:"special",rate:.65,vol:1.2});
      layer("swing",{bus:"special",rate:.48,vol:1.38,pan:.23});
      layer("rush",{bus:"special",rate:1.34,vol:1.55,pan:-.22});
      layer("cheer",{bus:"crowd",vol:1.1,rate:1.08,length:2.35,fade:.64});
    }
    if(age>.16&&!l.glint){
      l.glint=true;layer("barrel",{bus:"special",rate:l.kind==="terrace"?1.94:l.kind==="hotel"?.82:1.35,vol:.44});
      if(l.title)layer("rush",{bus:"crowd",rate:.73,vol:1.2});
    }
  }
  function stop(){
    endBay();
    for(const h of active)retire(h);
    recent.clear();duckUntil=0;
    if(duck)ramp(duck,1,.04);
    if(duckFrame){cancelAnimationFrame(duckFrame);duckFrame=0}
    if(directLevel!==1){directLevel=1;musicVolume()}
  }
  function play(id,opts={}){
    if(!enabled.has(id)&&!(opts.bay && id==="cheer" && metricPark()))return;
    const d=bank[id], list=samples[id];
    if(!d||!list||!ac||silent||!audioSettings.soundEffects||gameClock.suspended||pauseMenuState.active)return;
    const [,,,,,gain,priority]=d, group=opts.bus??d[1], t=ac.currentTime;
    if(!prefs.master||!(prefs[group]??prefs.effects))return;
    const key=group+id;
    if(t-(recent.get(key)??-Infinity)<(opts.gap??(priority<=2?.145:.049)))return;
    if(active.size>=18){
      let victim=null;
      for(const h of active)if(!victim||victim.priority>h.priority)victim=h;
      if(!victim||victim.priority>priority){meter.missed++;return}
      retire(victim);meter.stolen++;
    }
    try{
      const s=ac.createBufferSource(),g=ac.createGain(),v=Math.floor(rng()*list.length);
      const original=id==="oldHit";
      s.buffer=list[v];
      s.playbackRate.value=(opts.rate??(id==="drive"?1.12:1))*(original?1:.975+.05*rng());
      let chain=s;
      if(opts.filter){
        const f=ac.createBiquadFilter();f.frequency.value=opts.filter;chain=chain.connect(f);
      }
      if(ac.createStereoPanner){
        const p=ac.createStereoPanner();p.pan.value=clamp(opts.pan??0,-.54,.54);
        chain=chain.connect(p);
      }
      chain.connect(g).connect(bus[group]);
      const volume=gain*(opts.vol??1)*(original?1:.95+.05*rng());
      const start=Math.min(opts.offset??0,s.buffer.duration*.8);
      const dur=Math.min(s.buffer.duration-start,opts.length??s.buffer.duration);
      const finish=t+dur/s.playbackRate.value;
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(volume,t+Math.min((finish-t)*.12,opts.attack??.001));
      g.gain.setValueAtTime(volume,Math.max(t+(finish-t)*.2,finish-(opts.fade??.009)));
      g.gain.linearRampToValueAtTime(0,finish);
      const log={...matchEvents?.source(),id,t,volume,v,rate:s.playbackRate.value,priority,group,playing:true};
      const h={id,priority:opts.bus?1:priority,g,s};
      s.onended=()=>{active.delete(h);log.playing=false;s.disconnect();g.disconnect()};
      active.add(h);s.start(t,start,dur);recent.set(key,t);
      meter.max=Math.max(meter.max,active.size);
      history.push(log);
      if(history.length>96)history.shift();
      if(group==="bat")lower(2.6);
      return h;
    }catch{meter.missed++}
  }
  function reset(){stop()}
  return {bay,endBay,defaults,prefs,bank,calls,enabled,meter,history,mix,muteEffects,play,lower,unlock,reset,stop,pause,
    get ready(){return ready},get count(){return active.size},get context(){return ac},get buffers(){return samples}};
})();
