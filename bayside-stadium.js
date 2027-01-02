"use strict";
// Bayside. World space is shared by the opening crane, the live camera and the HR chase.
// Static scenery is painted once. All animation uses phase offsets, never gameplay RNG.
window.BayArt=(()=>{
  const B=Bayside,P=B.points,home=getFenceCenter(),tau=2*Math.PI;
  const art=new Image(); art.src="assets/stadiums/bayside/harbor.png";
  const rnd=i=>{const n=Math.sin(i*411.73+7.31)*31763;return n-Math.floor(n)};
  const mix=(a,b,t)=>a+(b-a)*t, ease=(a,b,t)=>reliefSmooth(a,b,t);
  const point=(x,y)=>({x,y}),above=(p,h)=>point(p.x,p.y-h);
  const between=(a,b,t)=>point(mix(a.x,b.x,t),mix(a.y,b.y,t));
  const canvasOf=(w,h)=>{const c=document.createElement("canvas");c.width=w;c.height=h;return c};
  const L=-3080,T=-3760,W=7440,H=5400,scale=.64;
  let cache,duel,stamp="",crowd=[],palms=[],flags=[],waterTile;
  const rect=(g,x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
  const path=(g,ps)=>{g.beginPath();for(const p of ps)g.lineTo(p.x,p.y)};
  function fill(g,ps,c){path(g,ps);g.closePath();g.fillStyle=c;g.fill()}
  function line(g,ps,c,w=2){path(g,ps);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
  function dot(g,x,y,r,c,h=r){g.beginPath();g.ellipse(x,y,r,h,0,0,tau);g.fillStyle=c;g.fill()}
  function grad(g,y,d,...cs){const f=g.createLinearGradient(0,y,0,y+d);cs.forEach((c,i)=>f.addColorStop(i/(cs.length-1),c));return f}
  function label(g,s,x,y,size,c,w,edge=0){
    g.font="1000 "+size+"px 'Arial Black','Yu Gothic',sans-serif";g.textAlign="center";g.textBaseline="middle";
    if(edge){g.lineJoin="round";g.lineWidth=edge;g.strokeStyle="#03234d";g.strokeText(s,x,y,w)}
    g.fillStyle=c;g.fillText(s,x,y,w);
  }
  function tile(g,img,x,y,w,h,dw,dh){
    const a=canvasOf(dw*2,dh*2),c=a.getContext("2d");
    if(img.naturalWidth)for(const i of [-1,1])for(const j of [-1,1]){
      c.setTransform(i,0,0,j,dw,dh);c.drawImage(img,x,y,w,h,0,0,dw,dh);
    }
    return g.createPattern(a,"repeat");
  }
  function harbor(g){
    rect(g,L,T,W,H,grad(g,T,3650,"#19a6ff","#007bc3","#00c5ce","#44e4d1"));
    if(!art.naturalWidth)return;
    // Use just the skyline, including bridge and cranes, with the park silhouetted out.
    g.save();
    g.translate(-2704,-3790);
    // Blend the two unobstructed horizon bands into one continuous waterfront.
    const skyline=canvasOf(1700,181),sky=skyline.getContext("2d");
    sky.drawImage(art,1003,0,669,170,826,0,874,181);
    sky.globalCompositeOperation="destination-in";
    const fade=sky.createLinearGradient(826,0,912,0);
    fade.addColorStop(0,"transparent");fade.addColorStop(1,"black");
    rect(sky,0,0,1700,181,fade);
    sky.globalCompositeOperation="destination-over";
    sky.drawImage(art,349,0,401,170,0,0,916,181);
    g.drawImage(skyline,0,0,6800,917);
    g.scale(-1,1);
    g.drawImage(skyline,0,0,95,181,0,0,380,917);
    g.drawImage(skyline,1605,0,95,181,-7180,0,380,917);
    g.restore();
    rect(g,L,-3080,W,810,grad(g,-3080,810,"#008ac500","#008ccbe6","#039dcd"));
    // Overlap the skyline crop with a tree-lined breakwater at the waterline.
    for(const [x,w] of [[-3080,798],[91,1100]]){
      for(let i=0;i<610;i++){
        const u=rnd(i),r=13+22*rnd(i+661);
        const y=-2875-Math.sin(Math.PI*u)*(32+81*rnd(i+187));
        dot(g,x+u*w,y,r,["#216470","#237067","#41855c","#71984b"][i%4]);
      }
      rect(g,x-33,-2878,w+66,14,"#61989b");
      rect(g,x-33,-2864,w+66,8,"#d3e8d6");
    }
    rect(g,L,-2270,W,3900,grad(g,-2270,3900,"#039dcd","#05bdd0","#22dfce"));
    waterTile=tile(g,art,1363,208,118,29,353,87);
    g.globalAlpha=.54;rect(g,L,-2876,W,4400,waterTile);g.globalAlpha=1;
    for(let i=0;i<12500;i++){
      const x=L+W*rnd(i),y=-2850+rnd(i+4819)*4130;
      const dx=6+36*rnd(i*7);
      line(g,[point(x,y),point(x+dx*.45,y+2),point(x+dx,y-1)],i%4?"#d7ffff45":"#00478236",1.3+rnd(i+1)*3);
    }
  }
  const green="#104237";
  function spectator(g,x,y,k,i,cheer=0){
    const jersey=["#fdf3d7","#ee4736","#fff","#0074a6","#164476","#ffc63d","#defafe"][i%7];
    const skin=i%4?"#ffc289":"#ba7452";
    g.save();g.translate(x,y-9*cheer);g.scale(k,k);
    dot(g,0,0,14,"#152e46",17);dot(g,0,1,12,jersey,15);
    for(const s of [-1,1]){
      line(g,[point(s*8,-4),point(s*14,-1-23*cheer)],jersey,7);
      dot(g,s*14,-2-24*cheer,3.7,skin);
    }
    dot(g,0,-14,12,"#402f34");dot(g,0,-13,9,skin);
    dot(g,-3,-14,1.45,"#241a22");dot(g,3,-14,1.45,"#241a22");
    dot(g,0,-9,2,"#ac4542",1.4);
    if(i%5){dot(g,0,-22,11,i%3?"#104671":"#d43a24",6);rect(g,-12,-22,23,3,jersey)}
    g.restore();
  }
  function palm(g,x,y,h){
    const a=x+Math.sin(x)*h*.13;
    line(g,[point(x,y),point(a,y-h)],"#493426",18);
    for(let i=0;i<20;i++){
      const p=between(point(x,y),point(a,y-h),i/20);
      line(g,[p,point(p.x+5,p.y-h/23)],i%2?"#b57739":"#d49b45",10);
    }
    palms.push({x:a,y:y-h,s:h/245});
  }
  function fronds(g,p,t){
    g.save();g.translate(p.x,p.y);g.scale(p.s,p.s);
    for(let i=0;i<11;i++){
      const dx=Math.cos(i*2.39)*119,dy=Math.sin(i*2.39)*95+20,wind=6*Math.sin(t*1.4+p.x+i/3);
      const leaf=u=>point(u*(dx+wind),u*dy-203*u*(1-u));
      const col=["#064837","#4b8e21","#97b726","#186327"][i%4];
      const ps=[];
      for(let j=0;j<=12;j++)ps.push(leaf(j/12));
      line(g,ps,col,6);
      for(let j=1;j<12;j++){
        const a=ps[j],l=Math.sin(j/12*Math.PI)*37;
        fill(g,[a,ps[j+1],point(a.x+dx*.13,a.y+l)],col);
        fill(g,[a,ps[j+1],point(a.x-dx*.03,a.y-l*.48)],i%3?"#458224":"#abc737");
      }
      line(g,ps,"#d5d940a1",1.7);
    }
    g.restore();
  }
  function bricks(g,w,h){
    rect(g,0,0,w,h,"#ffbc87");
    for(let j=0;j<h/11;j++)for(let i=-1;i<w/31;i++)
      rect(g,i*31+j%2*15,j*11,29.8,9.6,["#9b432b","#bd5937","#a34a2c","#af4d2a","#873f30"][Math.floor(5*rnd(j*139+i))]);
    for(let i=0;i<w*h/44;i++)rect(g,rnd(i)*w,rnd(i+355)*h,4,1.5,i%2?"#ffd99555":"#40162044");
    rect(g,0,0,w,h,grad(g,0,h,"#361c26a1","#d66c391c","#44132e77"));
  }
  function arch(g,x,y,w,h,window){
    g.save();g.translate(x,y);g.beginPath();g.arc(0,w,w,Math.PI,tau);g.lineTo(w,h);g.lineTo(-w,h);g.closePath();
    g.fillStyle=window?"#12364a":"#35111b50";g.fill();
    g.strokeStyle=window?"#f6c38a":"#6b291e";g.lineWidth=6;g.stroke();
    for(let i=0;i<17;i++){
      const a=Math.PI+i*Math.PI/16;
      line(g,[point(Math.cos(a)*w,w+Math.sin(a)*w),point(Math.cos(a)*(w+10),w+Math.sin(a)*(w+10))],"#dc8b53",5);
    }
    if(window){rect(g,-2,1,4,h,"#94afa6");rect(g,-w,w,w*2,4,"#94afa6")}
    g.restore();
  }
  function shops(g){
    g.save();g.translate(-2510,-1800);g.transform(1,-.53,0,1,0,0);
    rect(g,-15,-16,1250,30,"#56301b");
    bricks(g,1230,310);
    for(let i=0;i<13;i++){
      arch(g,50+i*94,28,32,108,true);
      if(i%3===0&&i!==6)flags.push(point(-2460+i*94,-1930-i*50));
    }
    for(let i=0;i<5;i++){
      const x=i*243;
      rect(g,x,164,228,144,"#17333d");
      label(g,["HOT DOGS","PIER 9","BAYSIDE","GRILL","LEMONADE"][i],x+110,168,26,"#ffde90",202);
      for(let j=0;j<16;j++){
        const s=x+j*15;
        fill(g,[point(s,188),point(s+16,188),point(s+39,227),point(s+22,227)],j%2?(i%2?"#12805c":"#de3e28"):"#fff6d7");
        dot(g,s+30,226,8,j%2?(i%2?"#075c4b":"#bd2a16"):"#ecd5b4",9);
      }
    }
    g.restore();
    for(const [x,y,h] of [[-2410,-1930,416],[-2100,-2230,328],[-1290,-2510,300],[-765,-2480,270],[8,-2420,259],[1210,-2370,278],[1670,-2400,305]])palm(g,x,y,h);
    if(art.naturalWidth){
      for(let i=0;i<2;i++)rect(g,-2020+190*i,-2110,32,250,green);
      g.save();g.translate(-1900,-2120);g.scale(3.5,3.5);g.translate(-296,-166);
      path(g,[[245,212],[234,173],[238,151],[246,138],[250,125],[261,124],[267,127],[274,114],[293,111],[305,116],[310,122],[316,120],[328,126],[337,139],[339,149],[350,145],[357,146],[359,157],[335,207],[324,215]].map(([x,y])=>point(x,y)));
      g.closePath();g.clip();g.drawImage(art,0,0);g.restore();
    }
  }

  function stands(g,a,b,rows,k=1){
    const n=Math.ceil(Math.abs(b.x-a.x)/(32*k));
    g.save();
    const d=rows*25*k;
    fill(g,[above(a,d+28),above(b,d+28),b,a],"#172e3b");
    for(let j=rows-1;j>=0;j--){
      const h=j*25*k;
      line(g,[above(a,h),above(b,h)],j%6?"#488680":"#ead3ae",j%6?5:12);
      for(let i=0;i<n;i++){
        const seed=31*j+i*181+13,u=(i+.36+.2*rnd(seed))/n,p=above(between(a,b,u),h+13);
        if(i%14===0){rect(g,p.x-14,p.y-10,27,20,"#bca893");continue}
        const id=Math.floor(711*rnd(seed+2));
        spectator(g,p.x,p.y,k,id);
        if(id%12===0)crowd.push({...p,k,id});
      }
      if(j%6===0){
        line(g,[above(a,h),above(b,h)],green,12);
        line(g,[above(a,h+8),above(b,h+8)],"#fddbbc",3);
      }
    }
    g.restore();
  }
  const loop=[...P,point(3440,-404),point(2800,200),point(1330,1140),point(640,1220),point(-50,1140),point(-1520,220),point(-2280,-475),P[0]];
  function fieldPaint(g,outline=loop,fence=P,palace=false){
    const b=defenseField.bases;
    g.save();path(g,outline);g.clip();
    rect(g,L,-2400,W,4000,grad(g,-2400,3600,"#348425","#78ad15","#368a24"));
    const grass=tile(g,matchupFieldBackground,90,6,315,176,363,209);
    g.globalAlpha=.44;rect(g,L,-2400,W,4000,grass);g.globalAlpha=1;
    for(let i=-21;i<=21;i++){
      const x=640+i*167;
      fill(g,[point(x,-2440),point(x+168,-2440),point(640+(i+1)*257,1250),point(640+i*257,1250)],i%2?"#06480c2d":"#e1fa332c");
    }
    for(let i=0;i<16;i++)rect(g,L,-2450+i*249,W,123,"#fcffcb09");
    if(palace){
      rect(g,L,-2400,W,4000,grad(g,-2400,3400,"#176335","#49a83a","#12603b"));
      for(let j=0;j<20;j++)for(let i=-10;i<=10;i++){
        const x=640+322*i,y=-2420+j*286;
        fill(g,[point(x-162,y),point(x,y-144),point(x+162,y),point(x,y+144)],"#00452a66");
      }
      g.globalAlpha=.26;rect(g,L,-2400,W,4000,grass);g.globalAlpha=1;
    }
    const clay=tile(g,matchupFieldBackground,453,667,106,157,145,190);
    function dirt(){
      g.fillStyle="#c26235";g.fill();g.globalAlpha=.5;g.fillStyle=clay;g.fill();g.globalAlpha=1;
      g.fillStyle="#d655254f";g.fill();
    }
    g.lineJoin="round";line(g,outline,"#7b3e29",219);line(g,outline,palace?"#773d36":"#b95c38",206);
    g.globalAlpha=.25;line(g,outline,clay,196);g.globalAlpha=1;
    line(g,outline,"#341e2557",83);
    if(palace)for(const s of [-1,1]){
      const p=s<0?fence[0]:fence.at(-1);
      const edge=[p,point(p.x,p.y+120),point(640+s*252,901),point(640,952)];
      fill(g,[...edge,point(640,1700),point(640+s*3300,1700),point(640+s*3300,p.y)],grad(g,-970,2200,"#101c42","#172961","#081435"));
      line(g,edge,"#efbf56",6);
    }
    g.shadowColor="#2128046b";g.shadowBlur=8;
    g.beginPath();g.moveTo(b.third.x-104,b.third.y-14);
    g.bezierCurveTo(118,-575,1162,-575,b.first.x+104,b.first.y-14);
    g.lineTo(640,889);g.closePath();dirt();
    const diamond=[point(640,-136),point(1244,274),point(640,708),point(36,274)];
    fill(g,diamond,"#63a524");g.globalAlpha=.76;fill(g,diamond,grass);g.globalAlpha=1;
    if(palace){g.save();path(g,diamond);g.clip();for(let x=0;x<1300;x+=92)rect(g,x,-160,46,990,"#00382444");g.restore()}
    for(const p of [b.first,b.second,b.third,home]){
      g.beginPath();g.ellipse(p.x,p.y,p===home?185:100,p===home?131:75,0,0,tau);dirt();
      for(let i=0;i<164;i++){
        const x=p.x+rnd(i+3)*134-67,y=p.y+rnd(i+31)*87-42;
        rect(g,x,y,4+rnd(i+1)*6,2,i%2?"#80361f4f":"#fff3ca42");
      }
    }
    g.shadowBlur=0;
    const m=B.mound;
    dot(g,m.x,m.y+11,130,"#4629185a",79);
    g.beginPath();g.ellipse(m.x,m.y,131,80,0,0,tau);dirt();
    dot(g,m.x,m.y,131,grad(g,m.y-80,160,"#ffdf8d77","#ffffff00","#6e280fac"),80);
    rect(g,m.x-31,m.y-3,62,12,"#774528");rect(g,m.x-31,m.y-7,62,12,"#fff3d7");
    for(const p of [fence[0],fence.at(-1)])line(g,[home,p],"#fffcef",6);
    for(const p of [b.first,b.second,b.third]){
      const ps=[point(p.x-32,p.y),above(p,19),point(p.x+32,p.y),above(p,-19)];
      fill(g,ps.map(q=>above(q,-6)),"#9c7762");fill(g,ps,"#fffdf0");
    }
    fill(g,[home,point(614,769),point(614,748),point(666,748),point(666,769)],"#fffef7");
    g.lineWidth=4;g.strokeStyle="#fffbe9cf";
    for(const x of [544,682])g.strokeRect(x,714,54,115);
    g.strokeRect(607,798,66,76);
    g.restore();
  }
  function wall(g,i){
    const a=P[i],b=P[i+1],h=a.fenceHeight;
    const c=above(a,h),d=above(b,h),brick=i>=B.seaStart;
    const dx=b.x-a.x,dy=b.y-a.y,w=Math.hypot(dx,dy);
    g.save();g.transform(dx/w,dy/w,0,1,c.x,c.y);
    g.beginPath();g.rect(0,0,w+2,h+2);g.clip();
    if(brick){
      bricks(g,w+4,h+5);
      const n=Math.round(w/174);
      for(let j=0;j<n;j++)arch(g,(j+.5)*w/n,18,Math.min(62,h*.48),h,false);
      for(let j=0;j<=n;j++){
        const x=j*w/n;
        rect(g,x-9,0,22,h,"#56281ea1");rect(g,x-10,0,6,h,"#efa477");
      }
    }else{
      rect(g,0,0,w+3,h+3,grad(g,0,h,"#285b46","#106146","#073932"));
      for(let j=0;j<w;j+=103){rect(g,j,0,4,h,"#042b25");rect(g,j+5,0,2,h,"#2c8463")}
    }
    g.restore();
    if(brick){
      const e=above(B.shore[i],h),f=above(B.shore[i+1],h);
      fill(g,[c,d,f,e],"#dfb290");line(g,[e,f],"#31616a",8);
      line(g,[above(e,32),above(f,32)],green,5);
      const n=Math.ceil(w/52);
      for(let j=0;j<n;j++){
        const u=(j+.5)/n,p=between(c,d,u),q=between(e,f,u);
        line(g,[q,above(q,32)],green,5);
        if(j%5===0){
          line(g,[q,above(q,103)],"#133b44",6);
          dot(g,q.x,q.y-99,13,"#11323d",19);dot(g,q.x,q.y-99,8,"#ffe794",13);
          dot(g,q.x,q.y-120,4,green);
          for(let l=0;l<20;l++)dot(g,p.x+rnd(j+l)*53-25,p.y-12*rnd(l),6,["#115b26","#ef6e3e","#ffcf68"][l%3]);
        }else{
          const z=between(p,q,.52);
          spectator(g,z.x,z.y-18,1.25,j+i);
          crowd.push({x:z.x,y:z.y-18,k:1.25,id:j+i});
        }
        line(g,[p,above(p,32)],green,4);
      }
      line(g,[above(c,28),above(d,28)],green,4);
    }
    line(g,[c,d],green,11);line(g,[above(c,4),above(d,4)],"#ffca58",4);
    if(a.ft || b.angle===45){
      const m=between(c,d,b.angle===45?.72:.14);
      label(g,(b.angle===45?309:a.ft)+" FT",m.x,m.y+h*.52,24,"#fff3bc",112,3);
    }
  }
  function board(g){
    const x=640,y=-2340;
    g.save();g.translate(x,y);
    for(const s of [-1,1]){
      rect(g,s*398-16,-392,32,410,"#143538");
      rect(g,s*398-17,-392,6,402,"#ffde98");
      flags.push(point(x+s*400,y-479));
    }
    fill(g,[point(-380,8),point(-380,-342),point(0,-410),point(380,-342),point(380,8)],"#092e2a");
    rect(g,-362,-312,724,270,"#ffdc90");rect(g,-353,-304,706,255,"#10242b");
    for(let i=-9;i<=9;i++)dot(g,i*37,-381+Math.abs(i)*6,5,"#ffefa8");
    g.save();dot(g,0,-389,57,"#fdcf67");g.clip();
    if(art.naturalWidth)g.drawImage(art,848,113,42,41,-65,-452,130,127);
    g.restore();
    g.restore();
  }
  function scoresOnBoard(g,t,flash){
    g.save();g.translate(640,-2340);
    const teams=[firstBatTeam,getSecondBatTeam()];
    if(flash){
      label(g,"HOME RUN!",0,-162,82,Math.sin(t*13)>0?"#ffda73":"#f5ffde",621);
    }else{
      label(g,"B A Y S I D E     •     B A L L P A R K",0,-266,28,"#ffe5a1",620);
      const from=Math.max(1,inning-8);
      for(let i=0;i<12;i++)label(g,i<9?i+from:"RHE"[i-9],-128+i*40,-205,25,"#e0bf75",35);
      teams.forEach((team,j)=>{
        const y=-148+j*57;
        label(g,teamLabel(team),-248,y,27,"#fff3c3",176);
        const data=Object.values(batterGameRecords?.[team]||{});
        const hits=data.reduce((a,b)=>a+b.hits,0);
        const errors=gameRecords?.teamErrors?.(team)??"–";
        for(let i=0;i<12;i++){
          const v=i<9?inningScores[team]?.[i+from-1]:[scores[team],hits,errors][i-9];
          label(g,v??"·",-128+i*40,y,28,i===9?"#ffcc5b":"#fafad4",38);
        }
      });
    }
    g.restore();
  }

  function build(){
    const key=art.naturalWidth+"-"+matchupFieldBackground.naturalWidth;
    if(cache&&key===stamp)return;
    stamp=key;crowd=[];flags=[];palms=[];
    cache=canvasOf(W*scale,H*scale);const g=cache.getContext("2d");
    g.scale(scale,scale);g.translate(-L,-T);g.lineJoin="round";
    harbor(g);
    fill(g,[point(L,-1630),point(-870,-2630),point(1780,-2440),point(2000,-2070),point(470,209),point(L,1360)],green);
    for(let i=0;i<3700;i++){
      const x=L+rnd(i)*4280,y=-1720-865*ease(-2820,-1000,x)+rnd(i+57)*372;
      dot(g,x,y,35+rnd(i+4)*22,["#135539","#216d38","#4e8a2d","#84ae2d"][i%4]);
    }
    shops(g);
    const balcony=[point(-2350,-1430),point(-1330,-2030),point(-715,-2530)];
    for(const sign of [-1,1]){
      const a=point(-2100,-1375+sign*24),b=point(-1320,-2000+sign*24);
      line(g,[a,b],green,42);line(g,[a,b],sign<0?"#eeb776":"#237565",9);
    }
    for(let i=0;i<2;i++)stands(g,balcony[i],balcony[i+1],5,.84);
    stands(g,point(-2290,-1170),point(-2042,-1470),10,.92);
    for(let i=0;i<B.seaStart;i++){
      const a=P[i],b=P[i+1];
      if(i<2)stands(g,above(a,65),above(b,65),i===0?14:9);
      else{
        fill(g,[a,b,above(b,136),above(a,136)],"#204d35");
        for(let j=0;j<580;j++){
          const p=between(a,b,rnd(j)),h=101+82*rnd(j+84);
          dot(g,p.x,p.y-h,16+rnd(j*13)*27,["#145d33","#379a2a","#83bc2c","#267c37"][j%4]);
          if(j%5===0)dot(g,p.x,p.y-h,9,j%2?"#ff9560":"#ff5151");
        }
      }
    }
    board(g);
    for(let i=P.length-1;i<loop.length-1;i++){
      const a=loop[i],b=loop[i+1],s=(a.x+b.x)>1280?1:-1;
      const shift=p=>point(p.x+s*900,p.y+970);
      fill(g,[a,b,shift(b),shift(a)],"#174554");
      for(let j=0;j<23;j++){
        const base=between(a,shift(a),j/24),end=between(b,shift(b),j/24);
        const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/38);
        for(let k=0;k<n;k++){
          const p=between(base,end,(k+.5)/n);
          if(k%15)spectator(g,p.x,p.y,1.35,Math.floor(rnd(k+j*44)*320));
        }
        if(j%8===0)line(g,[base,end],"#ead7a7",12);
      }
    }
    stands(g,point(-2460,-620),point(-2010,-1090),14);
    fieldPaint(g);
    for(let i=0;i<P.length-1;i++)wall(g,i);
    for(const p of [P[0],P.at(-1)]){
      const q=above(p,525),w=p===P[0]?1:-1;
      line(g,[p,q],"#ba7610",22);line(g,[p,q],"#ffdf21",16);
      line(g,[point(q.x-4,p.y),point(q.x-4,q.y)],"#fff382",4);
      for(let j=0;j<6;j++)rect(g,q.x+9*w,q.y+j*21,w*33,3,"#ffdf21");
      rect(g,q.x+40*w,q.y,3,107,"#ffdf21");
    }
    line(g,loop.slice(P.length-1),"#184838",21);
    line(g,loop.slice(P.length-1),"#fcdda1",5);
  }
  // Free water starts beyond the promenade. A short response and limited
  // pursuit distance keep the boats on their own side of the quay.
  const fleet=Array.from({length:16},(_,i)=>{
    const f=(i+.5)/16*(P.length-1-B.seaStart),j=B.seaStart+Math.floor(f);
    return B.offset(between(B.shore[j],B.shore[j+1],f%1),5+[1,8,3,15,7,0,17,5,11,22,2,15,7,24,13,3][i]);
  });
  function kayak(g,p,i,t,l,age){
    const k=1.02+Math.sin(i)*.12;
    const dx=l?l.x-p.x:0,dy=l?l.y-p.y:0,r=Math.hypot(dx,dy);
    const paddle=l&&age>.12&&r<760;
    let d=paddle?Math.min(.48,Math.max(0,1-126/r))*ease(.13+rnd(i)*.46,2+rnd(i),age):0;
    if(d){
      // Keep clear of the promenade and reserve space between neighbouring hulls.
      const quay=B.crossing(p,{x:dx,y:dy},B.shore);
      if(quay)d=Math.min(d,Math.max(0,quay.travelDistance-78/r));
      for(const q of fleet){
        if(q===p)continue;
        const x=q.x-p.x,y=(q.y-p.y)*2,sep=Math.hypot(x,y);
        const approach=(dx*x+2*dy*y)/sep;
        if(approach>0)d=Math.min(d,Math.max(0,(sep-148)*.5/approach));
      }
    }
    g.save();g.translate(p.x+d*dx,p.y+d*dy+Math.sin(2.4*t+i)*4);
    g.scale(k,k);g.rotate(.13*Math.sin(.7*t+i)+.13+(paddle?Math.atan2(dy,Math.abs(dx))*Math.sign(dx)*d:0));
    const col=["#f14a22","#ffbd0c","#e93528","#ff8010"][i%4];
    dot(g,0,10,73,"#00356e69",13);dot(g,0,6,80,"#d7fcffb0",11);
    fill(g,[point(-71,-5),point(-42,11),point(26,14),point(75,-5),point(12,-2)],"#b23412");
    dot(g,0,-4,72,col,11);dot(g,0,-5,38,"#702830",8);dot(g,0,0,27,col,6);
    line(g,[point(-67,-5),point(-24,2),point(36,1),point(65,-4)],"#ffeb7b",3);
    spectator(g,0,-18,1.12,11+i);
    g.translate(0,-19);g.rotate(.45*Math.sin(t*(paddle?8:2.4)+i)+.27);
    line(g,[point(-52,0),point(52,0)],"#2d3541",4);
    for(const s of [-1,1])dot(g,s*51,0,12,"#fff38e",5);
    g.restore();
  }
  function boats(g,t){
    for(let i=0;i<6;i++){
      const x=-2140+(i*839+t*(i===0?16:32))%5260,y=-2830+i%3*71;
      g.save();g.translate(x,y);g.scale(i?.77:1,1);
      line(g,[point(-211,6),point(72,3)],"#ffffff9c",4);
      if(!i&&art.naturalWidth){
        g.beginPath();g.moveTo(-167,-35);g.lineTo(-55,-46);g.lineTo(-55,-74);g.lineTo(50,-74);g.lineTo(96,-42);g.lineTo(160,-34);g.lineTo(136,0);g.lineTo(-130,0);g.clip();
        g.drawImage(art,532,138,134,39,-170,-90,340,96);
      }else{
        fill(g,[point(-56,-14),point(65,-16),point(31,0),point(-37,0)],"#fbfeff");
        if(i!==4){
          fill(g,[point(0,-130),point(-3,-24),point(-53,-19)],"#fbfeff");
          fill(g,[point(4,-123),point(6,-24),point(45,-26)],"#dcf2ff");
        }else rect(g,-16,-35,37,22,"#ffffff");
      }
      g.restore();
    }
  }
  function paint(g,t,landing=null,elapsed=t){
    build();const age=landing?elapsed-landing.time:-1;
    g.save();
    rect(g,-9000,-9000,20000,17000,"#00afcb");
    rect(g,-9000,-9000,20000,6132,"#1baff9");
    g.drawImage(cache,L,T,W,H);
    if(waterTile){
      rect(g,L+W,-2780,3450,4460,grad(g,-2780,4460,"#038ec6","#02b1c9","#28dfc7"));
      g.globalAlpha=.54;rect(g,L+W,-2780,3450,4460,waterTile);g.globalAlpha=1;
    }
    const m=g.getTransform(),visible=(x,y,r)=>x*m.a+m.e> -r*m.a&&x*m.a+m.e<g.canvas.width+r*m.a&&y*m.d+m.f> -r*m.d&&y*m.d+m.f<g.canvas.height+r*m.d;
    if(visible(500,-2800,3400))boats(g,t);
    if(visible(640,-2330,532))scoresOnBoard(g,t,landing?.kind==="board"&&age>=0);
    for(const p of palms)if(visible(p.x,p.y,224))fronds(g,p,t);
    for(const p of flags){
      line(g,[p,above(p,-137)],"#dec895",5);
      const a=Math.sin(t*4+p.x)*10;
      fill(g,[p,point(p.x+43,p.y+5+a),point(p.x+96,p.y+8),point(p.x+37,p.y+33+a),above(p,-29)],p.x>0?"#ff6620":"#ffba0a");
    }
    for(const p of crowd)if(visible(p.x,p.y,50)){
      const cheer=age>-.25&&Math.abs(p.x-landing.x)<578;
      spectator(g,p.x,p.y,p.k,p.id,Math.max(0,Math.sin(t*(cheer?8:2)+p.id)*(cheer?1.3:.45)+(cheer?.58:-.17)));
    }
    g.save();
    path(g,[...B.shore.slice(B.seaStart),point(4600,-430),point(5200,-2920),point(1550,-2910)]);
    g.closePath();g.clip();
    for(let i=0;i<620;i++){
      const x=1600+rnd(i)*2820,y=-2820+rnd(i*3+15)*2150;
      if(!visible(x,y,54))continue;
      const a=Math.sin(t*(2+2*rnd(i))+i*13);
      if(a>0)rect(g,x+7*a,y,5+a*30,1+2*a,"#e7ffffbc");
    }
    fleet.forEach((p,i)=>{if(visible(p.x,p.y,430))kayak(g,p,i,t,landing?.splash?landing:null,age)});
    g.restore();
    if(visible(500,-2800,3400)){
      for(let i=0;i<17;i++)rect(g,1450+(t*67+i*207)%2520,-3172-(i%4),19,7,i%3?"#fffade":"#ed632c");
      for(let i=0;i<4;i++){
        const x=-1830+(t*135+i*91)%4830,y=-3260+Math.sin(i*19)*69;
        line(g,[point(x-20,y+Math.sin(t*5+i)*8),point(x,y+6),point(x+21,y+Math.sin(t*5+i)*8)],"#517793",4);
      }
      for(let i=0;i<7;i++){
        const x=-2070+(i*967+t*9)%5760,y=-3530+Math.sin(i)*45;
        const c=g.createRadialGradient(x,y,0,x,y,95);
        c.addColorStop(0,"#ffffffe0");c.addColorStop(1,"#ffffff00");
        dot(g,x,y,108,c,79);
      }
    }
    g.restore();
  }
  function overview(g,s){
    const t=s.t,opening=s.kind==="opening";
    const toWater=opening?ease(.12,1.65,t):1,back=opening?ease(1.32,2.82,t):1;
    const z=mix(.56,.207,back),zy=mix(.56,.146,back);
    const x=mix(mix(2640,3040,toWater),640,back),y=mix(mix(-3060,-1510,toWater),-1190,back);
    g.save();g.translate(640,360);g.scale(z,zy);g.translate(-x,-y);paint(g,t);g.restore();
    if(opening){
      const a=ease(3.1,3.53,t);
      g.save();g.globalAlpha=a;
      rect(g,0,470,1280,250,grad(g,470,250,"#02173500","#01254ecf","#061535"));
      label(g,"BAYSIDE BALLPARK",640,550-18*a,68,"#fff9d5",1040,11);
      label(g,"ベイサイド・ボールパーク",640,593-14*a,27,"#7fedff",785,5);
      for(const [j,k] of ["away","home"].entries()){
        const xx=j?897:383;
        label(g,teamLabel(k),xx,634,34,j?"#ffb7a7":"#8fdaff",370,6);
        label(g,"先発　"+getTeamActivePitcher(k).name,xx,677,23,"white",366,4);
      }
      label(g,"VS",640,652,45,"#ffcc44",128,6);g.restore();
    }
    return [home,defenseField.bases.first,defenseField.bases.second,defenseField.bases.third,home].map(p=>[640+(p.x-x)*z,360+(p.y-y)*zy]);
  }
  function matchup(g){
    if(!matchupFieldBackground.naturalWidth)return false;
    if(!duel){
      duel=canvasOf(1280,860);const c=duel.getContext("2d");
      c.filter="saturate(1.22) hue-rotate(-11deg) brightness(1.03)";
      c.drawImage(matchupFieldBackground,0,0);c.filter="none";
      for(let i=-5;i<5;i+=2){
        const x=640+i*166;
        fill(c,[point(x,0),point(x+166,0),point(640+(i+1)*240,860),point(640+i*240,860)],"#2b530915");
      }
    }
    g.drawImage(duel,0,0);
    for(const p of getHomePlatePoints().slice(0,2)){
      const x=p.x<640?0:1280;
      drawFireworksChalk(p,point(x,p.y-Math.abs(x-p.x)/B.slope),5.5);
    }
    return true;
  }

  function flight(g,l,t){
    const q=l.pointAt(t),age=t-l.time;
    g.save();
    if(age<0){
      const tail=l.pointAt(t-.045);
      line(g,[tail,q],"#fffac594",6);
      dot(g,q.x,q.y,12,"#03183694");drawBaseballIcon(q.x,q.y,9);
    }else if(l.splash||l.water){
      g.translate(l.x,l.y);
      for(let j=0;j<5;j++){
        const v=age-.102*j;if(v<0)continue;
        g.globalAlpha=clamp(1-v*.79,0,1);
        g.lineWidth=3+j%2*2;g.strokeStyle=j%2?"#e8ffff":"#9bfaff";
        g.beginPath();g.ellipse(0,0,18+117*v,6+42*v,0,0,tau);g.stroke();
      }
      g.globalAlpha=1-ease(.33,1.5,age);
      for(let j=0;j<185;j++){
        const dir=rnd(j)*tau,speed=28+rnd(j+483)*218;
        const u=clamp((age-.09*rnd(3*j))/(.4+.48*rnd(j+1)),0,1);
        const x=Math.cos(dir)*u*speed*.83,y=Math.sin(dir)*u*speed*.29;
        const h=4*u*(1-u)*(35+180*rnd(j*7)*(1-speed/355));
        const r=(1-u)*rnd(j+61)*8+1.8;
        if(u<1){
          line(g,[point(x*.79,y-h*.66),point(x,y-h)],j%2?"#b0ffff68":"#fbffff85",r);
          dot(g,x,y-h,r,j%3?"white":"#6ff4ff",r*1.45);
        }
        dot(g,x*.57,y*.66,2+4*rnd(j),"#d2ffffaa",2.5);
      }
      g.globalAlpha=1-ease(.24,.77,age);const h=182*Math.sin(Math.min(1,age/.8)*Math.PI)**.68;
      for(let j=-9;j<=9;j++){
        const z=h*(1-Math.abs(j)*.071)*(.6+.55*rnd(j+8));
        fill(g,[point(-25,0),point(j*6,-z),point(28,0)],grad(g,-z||-1,z||1,"white","#c2faff","#42cbea69"));
      }
    }else if(age<.55){
      for(let i=0;i<17;i++)dot(g,q.x+Math.cos(i*7)*86*age,q.y-76*age*rnd(i),4,"#ffed95");
    }
    g.restore();
  }
  function banner(g,l,t,hit){
    const age=t-l.time;
    if(!(l.splash||l.title)||age<.17)return;
    g.save();g.translate(640,253);const z=.54+.46*ease(.17,.4,age)+.09*Math.sin(Math.PI*ease(.25,.56,age));
    g.scale(z,z);g.rotate(-.045);g.transform(1,0,-.12,1,0,0);
    for(let i=-1;i<=1;i+=2)for(let j=0;j<15;j++){
      dot(g,i*(373+rnd(j)*147),-72+rnd(j+1)*122,3+10*rnd(j+98),"#dcffff",3+rnd(j+5)*7);
    }
    label(g,l.title||"SPLASH HIT!",0,10,108,"#0088c9",848,23);
    label(g,l.title||"SPLASH HIT!",0,-2,108,grad(g,-41,98,"white","#fafeff","#68e7ff"),848,9);
    label(g,hit.flightDistanceMeters+" m",0,86,48,"#fff6aa",388,9);
    g.restore();
  }
  function camera(l,t){
    const p=l.pointAt(t),fixed=getInfieldOverviewCamera();
    const f=ease(0,.64,t),stop=ease(l.start-.28,l.time+.14,t);
    const z=mix(fixed.scale,.74+(l.kind==="stands"?-.21:l.splash?.07:.02)*stop,f)*(matchView?.prefs.camera===2?.91:1);
    const focus=between(p,l,.36*stop);
    if(l.kind==="stands")focus.y-=255*stop;
    return {x:clamp(mix(fixed.x,640-focus.x*z,f),110-p.x*z,1170-p.x*z),
      y:clamp(mix(fixed.y,488-focus.y*z,f),126-p.y*z,763-p.y*z),scale:z};
  }
  function release(){cache=duel=waterTile=null;palms=[];flags=[];crowd=[]}
  return {fieldPaint,spectator,paint,overview,matchup,flight,camera,banner,release,ready:art.decode().catch(()=>{})};
})();
