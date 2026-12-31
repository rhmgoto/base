"use strict";

// 共通の色見本と刺繍の原図。ブラウザーと tools/build-uniforms.js で共有する。
(() => {
  const white="#f8faff", royal="#164bc4", navy="#152346", japan="#132044",
    red="#cb1931", gold="#f5c448", black="#202027", purple="#58247d";
  const styles={
    dodgers:{cap:royal,mark:"D",thread:white,under:royal,shoe:royal,double:true,
      regular:[white,royal],second:[royal,white]},
    tigers:{cap:navy,mark:"T",thread:"#ff7a17",under:"#101c39",shoe:navy,double:true,
      regular:[navy,"#ff7a17"],second:[white,"#ff7a17",navy]},
    samurai:{cap:japan,mark:"J",thread:"#e21932",under:japan,shoe:japan,
      regular:[white,"#d82035",japan],second:[japan,"#ed263d",white]},
    allstar:{cap:red,mark:"star",thread:gold,under:"#870e24",shoe:red,seam:gold,
      regular:[red,gold],second:[white,gold,red]},
    dendos:{cap:black,mark:"D",thread:"#e9bb55",under:purple,shoe:black,seam:"#e9bb55",
      regular:[black,"#e9bb55"],second:[purple,"#e9bb55"]}
  };
  const motifs={
    D:"M-18-21H2C32-21 29 21-5 21H-24L-22 15H-17L-11-15H-19ZM-1-14L-7 14C12 15 19-15-1-14Z",
    T:"M-19-21H19V-9H13L12-14H5V14L11 15V21H-11V15L-5 14V-14H-12L-13-9H-19Z",
    J:"M-5-21H18V-15H13V7C13 27-18 27-18 9Q-18 1-10 4Q-5 6-9 11C-8 17 3 17 3 7V-15H-5Z",
    star:"M0-24L7-8L24-7L11 5L15 22L0 13L-15 22L-11 5L-24-7L-7-8Z"
  };
  function palette(id,alt=false){
    const style=styles[id];
    const [jersey,trim,pipe=trim]=alt?style.second:style.regular;
    const pants=id==="dendos"?(alt?"#41414d":"#26262e"):white;
    return {...style,id,alt,key:id+(alt?"-second":""),jersey,pants,trim,pipe,
      armShade:[{dodgers:"#092276",tigers:"#070d23",samurai:"#091232",allstar:"#520f23",dendos:"#341448"}[id],
        {dodgers:"#2157d7",tigers:"#283c6e",samurai:"#253c77",allstar:"#bc1634",dendos:"#79329f"}[id],style.under],
      sleeveShade:jersey===white?["#999bbc",white,"#d5d4e7"]:[style.under,jersey,style.cap],
      legShade:id==="dendos"?(alt?["#242432","#585863",pants]:["#14141b","#41414b",pants]):["#b6b3d4","#fff","#f5f4ff"],
      stripes:id==="samurai"&&!alt,socks:id==="dendos"?purple:style.cap,
      badge:alt?({dodgers:"#12317c",tigers:"#9a4306",samurai:"#b31230",allstar:"#951d35",dendos:purple})[id]:style.cap};
  }
  function resolve(a,b){
    // 白同士は侍を紺に、暗色同士はタイガースを白に。順序を逆にしても同じ組み合わせ。
    const clash=(id,other)=>id==="samurai"&&other==="dodgers"||id==="tigers"&&other==="dendos";
    return {away:palette(a,clash(a,b)),home:palette(b,a===b||clash(b,a))};
  }
  // 旧ポーズの元絵の切り出しと、まとめた画像上の配置。表示寸法は各サイドの既存値を使う。
  const extra={
    waiting:["pitchers-waiting",425,44,375,820,0,0],
    set:["team-a-pitcher",235,77,250,658,380,0],
    windup:["team-a-pitcher",666,78,311,674,635,0],
    release:["team-a-pitcher",1164,190,413,573,951,0],
    stance:["batter-sprites",300,44,368,766,1369,0],
    swing:["batter-sprites",909,86,799,709,0,827],
    follow:["batter-follow",341,66,797,794,804,827],
    hbp:["batter-hbp",397,48,896,805,0,1627]
  };
  if(typeof module!=="undefined" && module.exports){
    module.exports={styles,motifs,palette,resolve,extra};
    return;
  }

  const root=new URL("assets/uniforms/",document.currentScript.src);
  const paths=Object.fromEntries(Object.entries(motifs).map(([k,v])=>[k,new Path2D(v)]));
  function crest(g,p,x,y,size,angle=0,aspect=1){
    // 親のポーズを反転しても文字の向きは正立させる。
    const t=g.getTransform();
    const sign=t.a*t.d-t.b*t.c<0?-1:1;
    g.save();g.translate(x,y);g.rotate(angle);g.scale(sign*size*aspect/48,size/48);
    g.lineJoin="round";
    const path=paths[p.mark];
    g.translate(0,2);g.lineWidth=3;g.strokeStyle="#09091e99";g.stroke(path);g.translate(0,-2);
    g.lineWidth=p.mark==="J"?4:1.3;
    g.strokeStyle=p.mark==="J"?"#fff":"#ffffffb3";
    g.stroke(path);g.fillStyle=p.thread;g.fill(path,"evenodd");g.restore();
  }
  const cache=new Map(), builders=new Map();
  let pair, portrait;
  function load(p,kind){
    const key=p.key+"/"+kind;
    if(cache.has(key))return cache.get(key);
    const item={};
    const img=new Image();
    img.src=new URL(p.key+"-"+kind+".webp",root);
    item.ready=img.decode().then(()=>{
      if(cache.get(key)!==item)return;
      item.data=builders.has(kind)?builders.get(kind)(img,p):img;
    }).catch(error=>{
      item.failed=true;
      console.warn("ユニフォーム素材を読み込めません",img.src,error);
    });
    cache.set(key,item);
    return item;
  }
  function select(next){
    if(pair && next.away.key===pair.away.key && next.home.key===pair.home.key)return;
    pair=next;
    // 2組分だけ保持する。遅れて完了した旧試合の読み込みは現試合に書き込まない。
    for(const key of cache.keys()){
      if(!Object.values(pair).some(p=>key.startsWith(p.key+"/")))cache.delete(key);
    }
    for(const side of ["away","home"]){
      const p=pair[side];
      const el=side==="away"?awayPresetSelect:homePresetSelect;
      el.style.boxShadow="inset 0 -4px "+p.trim+", inset 0 0 0 2px "+p.badge;
      el.style.color=p.badge;
      for(const kind of ["extra",...builders.keys()])load(p,kind);
    }
  }
  const sync=()=>select(resolve(getSelectedTeamPresetId("away"),getSelectedTeamPresetId("home")));
  const get=(side,kind)=>cache.get(pair[side].key+"/"+kind);
  uniforms={
    sync,crest,resolve,extra,team:side=>pair[side],
    register(kind,build){builders.set(kind,build);for(const p of Object.values(pair))load(p,kind)},
    image:(side,kind)=>get(side,kind)?.data,
    pending:(side,kind)=>{const item=get(side,kind);return item&&!item.data&&!item.failed},
    get ready(){return Promise.all(Array.from(cache.values(),it=>it.ready))},
    async portrait(p){
      const cached=cache.get(p.key+"/field");
      if(cached){await cached.ready;if(cached.data)return cached.data}
      // 履歴に別の球団が出る場合も試合用の組を変えない。MVPには待機姿勢が不要。
      if(portrait?.img.uniform.key!==p.key){
        const img=new Image();
        img.uniform=p;
        img.src=new URL(p.key+"-field.webp",root);
        portrait={img,rest:[],ready:img.decode()};
      }
      const sheet=portrait;
      await sheet.ready;
      return sheet;
    },
    report(teams){
      const id=side=>Object.keys(styles).find(k=>teamPresets[k].label===teams[side]);
      return id("away")&&id("home")?resolve(id("away"),id("home")):pair;
    }
  };
  sync();
})();
