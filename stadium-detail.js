"use strict";
// Material samples in source pixels. No screen-space game elements in the samples.
window.Detail=(()=>{
  const src={},tiles=new Map();
  let version=0;
  const ready=Promise.all(["day","night","pool","port"].map(async name=>{
    const img=new Image();img.src="assets/stadiums/detail/"+name+".png";
    try{await img.decode();src[name]=img;version++;tiles.clear()}catch{}
  }));
  const noise=i=>{const u=Math.sin(i*31.371+7)*43126;return u-Math.floor(u)};
  function material(g,key,night=false){
    const id=key+night;
    const [name,x,y,w,h,fallback]={
      turf:[night?"night":"day",1210,638,310,354,night?"#224912":"#627d18"],
      soil:[night?"night":"day",641,219,251,94,"#ac603a"],
      sea:["port",913,125,108,75,"#118ccb"],
      aqua:["pool",352,271,155,48,"#08779d"]
    }[key];
    if(!src[name])return fallback;
    if(!tiles.has(id)){
      const c=document.createElement("canvas"),a=c.getContext("2d");
      const ground=key==="turf"||key==="soil";
      c.width=ground?1024:768;c.height=ground?1024:384;
      const patch=(x0,y0,W,H)=>{
        a.save();a.translate(x0,y0);a.scale(W/w,H/h);a.drawImage(src[name],x,y,w,h,0,0,w,h);a.restore();
      };
      // Overlapping feathered patches straddle both sides of each wrap.
      const b=document.createElement("canvas");b.width=w;b.height=h;
      const p=b.getContext("2d");p.drawImage(src[name],x,y,w,h,0,0,w,h);
      p.scale(w,h);const fade=p.createRadialGradient(.5,.5,.23,.5,.5,.5);
      fade.addColorStop(0,"white");fade.addColorStop(1,"transparent");p.globalCompositeOperation="destination-in";p.fillStyle=fade;p.fillRect(0,0,1,1);
      for(let j=0;j<4;j++)for(let i=0;i<4;i++)patch(i*c.width/4,j*c.height/4,c.width/4,c.height/4);
      for(let i=0;i<Math.ceil(7*c.width*c.height/w/h);i++){
        const X=noise(i)*c.width,Y=noise(i+574)*c.height;
        for(const dx of [0,X<c.width/2?c.width:-c.width])for(const dy of [0,Y<c.height/2?c.height:-c.height]){
          a.save();a.translate(X+dx,Y+dy);a.rotate((noise(i+19)-.5)*(ground?1.1:.055));
          a.scale(i%2?1:-1,.85+noise(i+44)*.36);a.drawImage(b,-w/2,-h/2);a.restore();
        }
      }
      tiles.set(id,c);
    }
    return g.createPattern(tiles.get(id),"repeat");
  }
  function duel(g,n){
    g.fillStyle=material(g,"turf",n);g.fillRect(0,0,1280,860);
    const dirt=material(g,"soil",n);
    g.fillStyle=dirt;g.shadowColor="#180c04aa";g.shadowBlur=9;
    g.beginPath();g.moveTo(538,148);g.lineTo(242,450);g.lineTo(-4,278);g.lineTo(-4,350);
    g.lineTo(433,666);g.quadraticCurveTo(325,732,308,860);g.lineTo(972,860);g.quadraticCurveTo(955,732,847,666);
    g.lineTo(1284,350);g.lineTo(1284,278);g.lineTo(1038,450);g.lineTo(742,148);g.closePath();
    g.moveTo(320,500);g.bezierCurveTo(560,229,720,229,960,500);
    g.lineTo(763,641);g.quadraticCurveTo(640,612,517,641);g.closePath();g.fill("evenodd");
    g.shadowBlur=0;
    const copy=matchupFieldBackground;
    g.save();g.clip("evenodd");g.globalAlpha=.56;g.drawImage(copy,0,0);g.restore();
    g.beginPath();g.ellipse(640,121,120,60,0,0,7);g.shadowBlur=11;g.shadowOffsetY=7;g.fill();g.shadowBlur=g.shadowOffsetY=0;
    g.save();g.clip();g.drawImage(copy,0,0);g.restore();
    const light=g.createRadialGradient(n?640:390,330,90,640,400,780);
    light.addColorStop(0,n?"#effaff0a":"#fff29911");light.addColorStop(1,n?"#04103c58":"#41220333");g.fillStyle=light;g.fillRect(0,0,1280,860);
  }
  function panel(g,a,b,h){
    const d=b.x-a.x;
    g.save();g.transform(1,(b.y-a.y)/d,0,1,a.x,a.y-h);
    const f=g.createLinearGradient(0,0,0,h);
    ["#467568","#143f34","#11342c","#09221f"].forEach((v,i)=>f.addColorStop([0,.09,.66,1][i],v));
    g.fillStyle=f;g.fillRect(0,0,d+1,h);
    g.fillStyle="#001e1c";g.fillRect(0,0,3,h);g.fillStyle="#79ada449";g.fillRect(3,2,2,h-5);
    g.restore();
  }
  function blit(g,c,x,y,w,h){
    const m=g.getTransform();
    if(m.a<=0||m.d<=0||m.b||m.c){g.drawImage(c,x,y,w,h);return}
    const dx=w/c.width,dy=h/c.height;
    const left=Math.max(0,Math.floor((-m.e/m.a-x)/dx)-1);
    const top=Math.max(0,Math.floor((-m.f/m.d-y)/dy)-1);
    const width=Math.min(c.width,Math.ceil(((g.canvas.width-m.e)/m.a-x)/dx)+1)-left;
    const height=Math.min(c.height,Math.ceil(((g.canvas.height-m.f)/m.d-y)/dy)+1)-top;
    if(width>0&&height>0)g.drawImage(c,left,top,width,height,x+left*dx,y+top*dy,width*dx,height*dy);
  }
  return {blit,src,ready,get version(){return version},material,duel,panel};
})();
