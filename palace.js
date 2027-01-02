"use strict";
window.PalaceArt=(()=>{
  const art=new Image();art.src="assets/stadiums/palace/night.png";
  const P=Palace.points,B=Bayside,home=defenseField.bases.home;
  const outline=[...P,{x:3260,y:-290},{x:1990,y:666},{x:1080,y:1130},{x:640,y:1200},{x:200,y:1130},{x:-710,y:666},{x:-1980,y:-290},P[0]];
  const gold="#ffcf66",navy="#081335";
  const path=(g,ps)=>{g.beginPath();for(const p of ps)g.lineTo(p.x,p.y)};
  function stroke(g,ps,c,w){path(g,ps);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
  function rect(g,x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  function text(g,s,x,y,n,w,c=gold){
    g.textAlign="center";g.font="900 "+n+"px 'Yu Gothic', sans-serif";
    g.lineWidth=n*.13;g.strokeStyle=navy;g.strokeText(s,x,y,w);g.fillStyle=c;g.fillText(s,x,y,w);
  }
  function emblem(g,x,y,k){
    g.save();g.translate(x,y);g.scale(k,k);
    if(art.naturalWidth)g.drawImage(art,246,677,129,121,-98,-76,196,152);
    g.restore();
  }
  const plane=(a,r)=>{const p=B.polar(a,r);p.y-=3*B.Z;return p};
  let bg,duel,loaded;
  function build(){
    if(bg&&loaded===art.naturalWidth)return;
    loaded=art.naturalWidth;
    bg=document.createElement("canvas");bg.width=4352;bg.height=3520;
    const g=bg.getContext("2d");g.scale(.64,.64);g.translate(2760,3900);
    rect(g,-2760,-3900,6800,5500,navy);
    if(loaded){
      // Project the illuminated skyline separately from the lower decks.
      g.drawImage(art,0,0,1672,302,-2704,-3650,6688,1480);
      for(let i=0;i<P.length-1;i++){
        const a=P[i],b=P[i+1],x=(a.x+2704)/4,w=(b.x-a.x)/4;
        const edge=301+68*Math.pow(Math.abs(x-836)/600,2);
        g.drawImage(art,x,231,w+.35,edge-231,a.x,-2518,4*w+2,a.y+2518);
      }
      // Extend the garden around the exposed outer ends of the two decks.
      for(const s of [-1,1]){
        g.save();g.translate(640,0);g.scale(s,1);
        for(let j=0;j<6;j++)for(let k=0;k<5;k++)
          g.drawImage(art,1349,196,159,63,1800+k*347,-2330+j*213,350,218);
        for(let j=0;j<9;j++)for(let k=0;k<6;k++)
          g.drawImage(art,4,351,55,142,1780+k*267,-1250+j*376,270,380);
        for(let j=0;j<38;j++)for(let k=0;k<28;k++){
          const x=1810+k*67+Math.cos(j*133+k*12)*36,y=-2350+j*39+Math.sin(j*183+k*17)*72;
          g.fillStyle=["#103435","#304c16","#172a23","#506619"][(j+k*3)%4];
          g.beginPath();g.arc(x,y,53+13*Math.sin(x),0,7);g.fill();
          for(let i=0;i<14;i++)rect(g,x+32*Math.sin(i*31+y),y+31*Math.cos(x+i),8,7,i>11&&k%2?gold:"#95c13468");
        }
        g.restore();
      }
    }
    rect(g,-2700,-290,6680,1930,"#10183a");
    for(let j=0;j<23;j++)for(let k=0;k<135;k++)BayArt.spectator(g,-2650+49*k,-268+j*40,1.4,(k*91+j*43)%257);
    for(let i=90;i<outline.length-1;i++){
      const a=outline[i],b=outline[i+1],n=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/44);
      for(let j=0;j<24;j++)for(let k=0;k<n;k++){
        const u=k/n,x=a.x+(b.x-a.x)*u;
        BayArt.spectator(g,x+Math.sign(x-640)*j*17,a.y+(b.y-a.y)*u+j*36,1.38,(k*157+j*43)%691);
      }
    }
    for(let j=0;j<35;j++)for(let k=0;k<138;k++){
      const x=-2640+48*k,y=1480-j*41;
      if(y>1290-Math.abs(x-640)*.54)BayArt.spectator(g,x,y,1.52,(k*57+j*67)%367);
    }
    BayArt.fieldPaint(g,outline,P,true);
    for(const s of [-1,1])emblem(g,640+1050*s,422,1.32);
    // Pool and terrace use the same polar boundaries as the first-contact test.
    for(const s of [-1,1]){
      const row=r=>Array.from({length:41},(_,i)=>plane(s*(23+i*.5),r));
      if(loaded){
        // Fit the cabanas and the canopy along the rear of the curved deck.
        for(let j=0;j<20;j++){
          const a=plane(s*(23+j),120),b=plane(s*(24+j),120);
          const w=s<0?15:16;
          g.save();g.transform((b.x-a.x)/w,(b.y-a.y)/w,0,1,a.x,a.y);
          if(s<0){g.translate(w,0);g.scale(-1,1);g.drawImage(art,452-(j+1)*w,217,w,79,0,-291,w+.6,298)}
          else g.drawImage(art,1217+j*w,231,w,75,0,-285,w+.6,293);
          g.restore();
        }
      }
      const deck=[...row(121),...P.filter((_,i)=>(i-45)*s>=22).sort((a,b)=>s*(b.x-a.x))];
      path(g,deck);g.fillStyle=s<0?"#236187":"#74392f";g.fill();
      g.save();path(g,[...row(s<0?105:106),...row(s<0?120:121).reverse()]);g.closePath();g.clip();
      if(s<0){
        const water=g.createLinearGradient(-1600,-2690,-1600,-1810);
        water.addColorStop(0,"#0545b5");water.addColorStop(.48,"#07c5ec");water.addColorStop(1,"#0243ad");
        rect(g,-2660,-3100,2200,1700,water);
        for(let i=0;i<920;i++)rect(g,-2400+(i*157)%1550,-2880+(i*71)%1321,8+i%48,3,"#adffff65");
      }else{
        rect(g,1900,-3100,2100,1900,"#b9754c");
        for(let i=0;i<135;i++)rect(g,1900,-3000+i*14,1800,2,"#64363768");
      }
      g.restore();
      stroke(g,row(s<0?105:106),s<0?"#18bcfb":"#8b4530",32);
      stroke(g,row(s<0?105:106),s<0?"#bcffff":gold,7);
      for(let i=0;i<42;i++){
        const p=plane(s*(23+i*.48),s<0?105:106);
        stroke(g,[p,{x:p.x,y:p.y+32+i%5*6}],s<0?"#75faffad":"#ffba6280",7);
      }
      for(let i=0;i<12;i++){
        const p=plane(s*(24+i*1.65),s<0?120:114);
        if(s>0){
          g.fillStyle="#fff1d8";g.beginPath();g.ellipse(p.x,p.y,44,24,0,0,7);g.fill();
          rect(g,p.x-5,p.y-23,10,23,"#ffc250");
        }
        BayArt.spectator(g,p.x+44,p.y-23,1.35,i);
      }
    }
    for(const s of [-1,1]){
      const outer=P[s<0?0:90];
      stroke(g,[outer,plane(s*43,106)],gold,7);
      const border=P.filter((_,i)=>s*(i-45)>=22);
      path(g,[...border,...border.slice().reverse().map(q=>({x:q.x,y:q.y+98}))]);g.fillStyle="#733426";g.fill();
    }
    const top=P.map(p=>({x:p.x,y:p.y-p.fenceHeight}));
    path(g,[...P,...top.slice().reverse()]);g.fillStyle="#07392e";g.fill();
    for(let i=0;i<P.length;i+=2)stroke(g,[P[i],top[i]],"#031f23",4);
    stroke(g,P,"#031a28",8);stroke(g,top,gold,8);
    for(const i of [0,90]){
      const p=P[i];rect(g,p.x-8,p.y-554,16,554,"#ffc128");rect(g,p.x-6,p.y-554,5,554,"#fff59c");
    }
    for(const i of [2,23,45,67,88])text(g,[2,88].includes(i)?"90 m":i===45?"112 m":"106 m",P[i].x,P[i].y-20,29,123);
  }
  const digits=[["10001","10001","10001","11111","10001","10001","10001"],["11110","10001","10001","11110","10100","10010","10001"]];
  function lights(g,t,age){
    const active=age>=0;
    const progress=(delay)=>reliefSmooth(delay,delay+.26,age)*(1-reliefSmooth(2.55,3.22,age));
    for(const side of [-1,1]){
      const x=640+side*1472;
      const power=progress(side<0?.1:.42);
      g.save();
      if(active){
        g.globalAlpha=progress(0);
        rect(g,x-487,-3340,974,840,"#080d31ba");
        g.globalAlpha=power;g.shadowColor="#ffb42d";g.shadowBlur=10;
        for(let j=0;j<7;j++)for(let i=0;i<5;i++)if(digits[side<0?0:1][j][i]==="1"){
          for(let k=0;k<3;k++)rect(g,x+(i-2)*177-58+k*43,-3294+j*111,36,81,"#fff5a1");
        }
        rect(g,x-501,-3340,9,840*power,gold);rect(g,x+492,-3340,9,840*power,gold);
      }else for(let i=0;i<28;i++){
        g.globalAlpha=.14+.12*Math.sin(t*.84+i*72);
        rect(g,x+(i%7-3)*125,-3221+Math.floor(i/7)*145,22,57,gold);
      }
      g.restore();
      const p=plane(10*side,119);
      for(let j=-8;j<=8;j++){
        const f=progress(.18+.045*(j+8)),x0=p.x+side*j*14;
        const h=(155+Math.sin(t*2+j)*19+f*314)*(1-Math.abs(j)*.08);
        g.beginPath();g.moveTo(x0,p.y);g.quadraticCurveTo(x0+j*8,p.y-2*h,x0+j*16,p.y);
        g.strokeStyle=f>.6?"#ffcf69":"#51bdff";g.lineWidth=10;g.stroke();g.strokeStyle="white";g.lineWidth=3;g.stroke();
        for(let k=0;k<4;k++)rect(g,x0+j*8+Math.sin(j+t+k)*13,p.y-h+((t*110+k*39+j*14)%121),5,7,"#ffffffcd");
      }
    }
    text(g,active?"HOME RUN!":"GRAND PALACE",640,-2255,68,735,active?gold:"white");
    for(let i=0;i<36;i++){
      const p=plane(-24-i*.5,106+(i*7)%13);
      rect(g,p.x,p.y,19+Math.sin(t*3+i)*17,3,"#beffff");
      const q=plane(24+i*.5,120);
      rect(g,q.x,q.y-97,8,10,"#fff1b9");
    }
    for(let i=0;i<8;i++)rect(g,-261+(i*241+t*25)%1820,-3021,10,22,"#172044");
  }
  function paint(g,t,l=null,elapsed=t,show=-1){
    build();g.save();rect(g,-9000,-9000,18000,18000,navy);
    g.drawImage(bg,-2760,-3900,6800,5500);
    lights(g,t,l?elapsed-l.start:show);
    if(l&&elapsed>=l.time&&l.kind!=="screen"){
      if(l.kind==="hotel"){
        const v=reliefSmooth(0,.62,elapsed-l.time);
        for(let i=0;i<16;i++){
          const a=i*2.4;
          stroke(g,[l,{x:l.x+v*120*Math.cos(a),y:l.y+v*120*Math.sin(a)}],"#fff6af",5);
        }
        g.restore();return;
      }
      if(l.kind==="balcony"){
        rect(g,l.x-178,l.y+24,356,46,navy);
        rect(g,l.x-178,l.y+24,356,7,gold);
      }
      const u=elapsed-l.time;
      for(let i=-2;i<=2;i++){
        const h=Math.max(0,Math.sin(u*5+i*.21));
        if(l.kind==="pool"){
          const p=plane(clamp(Math.atan2((l.x-640)/B.X,(788-l.y-3*B.Z)/B.Y)*180/Math.PI+i*1.65,-43,-23),120);
          BayArt.spectator(g,p.x,p.y-22-24*h,1.5,13+i,h);
        }else if(!l.water)BayArt.spectator(g,l.x+i*57,l.y+20-32*h,1.45,13+i,h);
        if(l.kind==="terrace")text(g,Math.floor(l.x/130)%2?(i%2?"●":"◒"):(i%2?"✦":"◆"),l.x+i*45,l.y-40-h*(107+i*20),28,42,"white");
      }
    }
    g.restore();
  }
  function overview(g,s){
    const intro=s.kind==="opening",t=s.t,hr=s.kind==="hr";
    const k=intro?reliefSmooth(.2,2.78,t):hr?.08+.92*reliefSmooth(.82,1.48,t):1;
    const sx=hr?.29-.086*reliefSmooth(.82,1.48,t):.52-.316*k,sy=hr?.34-.2*reliefSmooth(.82,1.48,t):.48-.34*k;
    const pan=intro?Math.sin(k*Math.PI)**2:0;
    const map=p=>[640+(p.x-640+1130*pan)*sx,360+(p.y+2780-1690*k+320*pan)*sy];
    const [x,y]=map({x:0,y:0});g.save();g.translate(x,y);g.scale(sx,sy);
    paint(g,t,null,t,s.kind==="hr"?t:-1);g.restore();
    if(intro&&t>3){
      g.save();g.globalAlpha=reliefSmooth(3,3.4,t);
      rect(g,0,489,1280,177,"#051238db");emblem(g,202,572,.8);
      text(g,"GRAND PALACE STADIUM",696,565,65,859);
      text(g,"グランドパレス・スタジアム",696,626,35,825,"white");g.restore();
    }
    const b=defenseField.bases;
    return [home,b.first,b.second,b.third,home].map(map);
  }
  function matchup(g){
    if(!matchupFieldBackground.naturalWidth)return false;
    if(!duel){
      duel=document.createElement("canvas");duel.width=1280;duel.height=860;
      const c=duel.getContext("2d");c.filter="hue-rotate(6deg) saturate(1.28) contrast(1.12)";
      c.drawImage(matchupFieldBackground,0,0);c.filter="none";
      for(let i=-13;i<13;i+=2){
        path(c,[{x:640+i*49,y:0},{x:689+i*49,y:0},{x:710+i*70,y:860},{x:640+i*70,y:860}]);
        c.fillStyle="#012f4d27";c.fill();
      }
      c.globalCompositeOperation="soft-light";
      rect(c,0,0,1280,860,"#ec624453");c.globalCompositeOperation="source-over";
      const light=c.createRadialGradient(640,395,95,640,395,780);
      light.addColorStop(0,"#ffecbd13");light.addColorStop(1,"#03094778");rect(c,0,0,1280,860,light);
    }
    g.drawImage(duel,0,0);
    for(const p of getHomePlatePoints().slice(0,2)){
      const x=p.x<640?0:1280;drawFireworksChalk(p,{x,y:p.y-Math.abs(x-p.x)/B.slope},5.5);
    }
    return true;
  }
  return {paint,overview,matchup,ready:art.decode(),release(){bg=duel=null},flight:BayArt.flight,banner:BayArt.banner,camera:BayArt.camera};
})();
