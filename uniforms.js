"use strict";

// 共通の色見本と刺繍の原図。ブラウザーと tools/build-uniforms.js で共有する。
(() => {
  const white="#f8faff", royal="#164bc4", navy="#152346", japan="#132044",
    midnight="#1b2357", pink="#ff268a", black="#202027", purple="#58247d";
  const styles={
    dodgers:{cap:royal,mark:"D",thread:white,under:royal,shoe:royal,double:true,
      regular:[white,royal],second:[royal,white]},
    tigers:{cap:navy,mark:"T",thread:"#ff7a17",under:"#101c39",shoe:navy,double:true,
      regular:[navy,"#ff7a17"],second:[white,"#ff7a17",navy]},
    samurai:{cap:japan,mark:"J",thread:"#e21932",under:japan,shoe:japan,
      regular:[white,"#d82035",japan],second:[japan,"#ed263d",white]},
    allstar:{cap:midnight,mark:"star",thread:pink,under:"#101637",shoe:midnight,seam:pink,double:true,
      regular:["#222b63",pink],second:[white,pink,midnight]},
    dendos:{cap:black,mark:"D",thread:"#e9bb55",under:purple,shoe:black,seam:"#e9bb55",
      regular:[black,"#e9bb55"],second:[purple,"#e9bb55"]}
  };
  const motifs={
    D:"M-18-21H2C32-21 29 21-5 21H-24L-22 15H-17L-11-15H-19ZM-1-14L-7 14C12 15 19-15-1-14Z",
    T:"M-19-21H19V-9H13L12-14H5V14L11 15V21H-11V15L-5 14V-14H-12L-13-9H-19Z",
    J:"M-5-21H18V-15H13V7C13 27-18 27-18 9Q-18 1-10 4Q-5 6-9 11C-8 17 3 17 3 7V-15H-5Z",
    star:"M0-24L7-8L24-7L11 5L15 22L0 13L-15 22L-11 5L-24-7L-7-8Z"
  };
  // 星の稜線は帽子・胸・動くパーツで共通。
  const facets=[
    ["#ff89c9","M0 0L-7-8L0-24ZM0 0L7-8L24-7ZM0 0L-24-7L-11 5Z"],
    ["#cf096e","M0 0L24-7L11 5ZM0 0L15 22L0 13ZM0 0L-15 22L-11 5Z"]
  ];
  function palette(id,alt=false){
    const style=styles[id];
    const [jersey,trim,pipe=trim]=alt?style.second:style.regular;
    const pants=id==="dendos"?(alt?"#41414d":"#26262e"):white;
    return {...style,id,alt,key:id+(alt?"-second":""),jersey,pants,trim,pipe,
      armShade:[{dodgers:"#092276",tigers:"#070d23",samurai:"#091232",allstar:"#080c25",dendos:"#341448"}[id],
        {dodgers:"#2157d7",tigers:"#283c6e",samurai:"#253c77",allstar:"#2e3878",dendos:"#79329f"}[id],style.under],
      sleeveShade:jersey===white?["#999bbc",white,"#d5d4e7"]:[style.under,jersey,style.cap],
      legShade:id==="dendos"?(alt?["#242432","#585863",pants]:["#14141b","#41414b",pants]):["#b6b3d4","#fff","#f5f4ff"],
      stripes:id==="samurai"&&!alt,socks:id==="dendos"?purple:style.cap,
      badge:alt?({dodgers:"#12317c",tigers:"#9a4306",samurai:"#b31230",allstar:"#ad105d",dendos:purple})[id]:style.cap};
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
    module.exports={styles,motifs,facets,palette,resolve,extra};
    return;
  }

  const root=new URL("assets/uniforms/",document.currentScript.src);
  const paths=Object.fromEntries(Object.entries(motifs).map(([k,v])=>[k,new Path2D(v)]));
  const starFacets=facets.map(([color,d])=>[color,new Path2D(d)]);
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
    g.stroke(path);g.fillStyle=p.thread;g.fill(path,"evenodd");
    if(p.mark==="star")for(const [color,face] of starFacets){g.fillStyle=color;g.fill(face)}
    g.restore();
  }
  // 選手選択の上着と帽子。試合と同じ配色・刺繍で、組み合わせの変更時だけ描く。
  function drawLineupUniform(canvas,p,label){
    if(canvas.dataset.kit===p.key)return;
    const g=canvas.getContext("2d"), ink="#0a1235";
    g.save();
    g.scale(canvas.width/164,canvas.height/124);
    g.clearRect(0,0,164,124);
    g.lineJoin=g.lineCap="round";
    function paint(d,fill,stroke,width=1){
      const path=new Path2D(d);
      if(fill){g.fillStyle=fill;g.fill(path)}
      if(stroke){g.lineWidth=width;g.strokeStyle=stroke;g.stroke(path)}
    }
    function sheen(x,y,x2,y2,...colors){
      const grad=g.createLinearGradient(x,y,x2,y2);
      colors.forEach((color,i)=>grad.addColorStop(i/(colors.length-1),color));
      return grad;
    }
    const sleeves="M13 45Q7 70 9 96Q16 103 30 101L38 48ZM110 44L121 96H141L134 44Z";
    const shirt="M48 8Q66 3 86 5C102 14 122 5 139 49Q129 58 108 62L105 110Q64 120 28 111L32 63Q18 61 5 52Q14 32 23 23Q29 17 48 8Z";
    for(const d of [sleeves,shirt])paint(d,"white","white",8);
    paint(sleeves,p.under,ink,2.5);
    paint(sleeves,sheen(9,0,32,0,"#00052fa3","#ffffff38","#00001db0"));
    paint("M11 58Q17 66 31 66M11 93Q18 98 28 97",null,"#ffffff70",1.5);
    paint(shirt,p.jersey);
    g.save();
    g.clip(new Path2D(shirt));
    if(p.stripes)for(let i=0;i<145;i+=9)paint("M"+i+" 0l-5 120",null,p.pipe,1.1);
    paint(shirt,sheen(7,0,139,5,"#070b3955","#ffffff36","#050e3760","#ffffff0a","#ffffff22","#0d134857","#ffffff18","#05093888"));
    paint(shirt,sheen(65,6,79,113,"#ffffff4f","#ffffff00","#00022604","#00032130"));
    paint("M2 48Q19 58 33 59M106 57Q122 49 140 45",null,p.trim,5);
    if(p.double)paint("M6 40Q20 50 34 51M106 49Q124 41 138 37",null,p.trim,3);
    paint("M31 73Q35 43 30 31Q40 43 31 73M108 74Q102 40 109 26Q95 46 108 74","#04083161");
    paint("M31 106Q58 112 104 105",null,"#08082944",1.5);
    paint("M45 8Q44 17 55 25L51 115H65L68 33C69 24 88 24 92 7",p.jersey,p.pipe,2.6);
    paint("M48 7Q68 4 86 5Q84 14 62 23Q47 17 48 7Z",p.cap,ink,1.6);
    paint("M51 10Q62 13 83 8",null,p.trim,2);
    for(let y=31;y<105;y+=18){
      const x=63-y*.044;
      paint("M"+x+" "+y+"a2.3 2.3 0 1 0 .01 0",sheen(x,y,x,y+5,"white","#8388a4"),"#10113288");
    }
    if(p.mark==="star")crest(g,p,86,44,23,-.08);
    g.restore();
    paint(shirt,null,ink,2.6);

    // 手前に重ねた帽子のクラウンと、左向きのつば。
    const crown="M81 99C82 70 96 57 122 57C151 57 162 75 158 108Q155 114 141 110Z";
    const brim="M81 98Q103 89 144 109Q133 124 113 117Q87 107 73 112Q59 114 81 98Z";
    for(const d of [crown,brim])paint(d,"white","white",8);
    paint("M117 58Q119 51 128 55L130 60Z",p.cap,ink,2);
    paint(crown,p.cap,ink,3);
    const light=g.createRadialGradient(111,68,0,111,68,50);
    light.addColorStop(0,"#ffffff55");light.addColorStop(.5,"#ffffff06");light.addColorStop(1,"#000021a8");
    paint(crown,light);
    paint("M122 58Q144 65 140 105M122 58Q102 60 92 95",null,"#04082670",1.6);
    paint("M92 74Q100 61 122 60Q143 59 151 76",null,"#ffffff69",2);
    crest(g,p,113,79,31,.04,1.06);
    paint(brim,p.cap,ink,3);
    paint(brim,sheen(100,95,94,117,"#ffffff34","#ffffff00","#030625ae"));
    paint("M72 109Q85 103 109 112Q129 122 141 109",null,p.seam||"#ffffff66",1.6);
    g.restore();
    canvas.dataset.kit=p.key;
    canvas.setAttribute("aria-label",label+"の"+(p.alt?"セカンド":"通常")+"ユニフォーム");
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
      const preview=el.closest(".lineup-heading").querySelector(".lineup-uniform");
      drawLineupUniform(preview,p,teamPresets[p.id].label);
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
