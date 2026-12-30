"use strict";

// 大花火スタジアムだけの外野席。座席と通路はフェンス上端を基準に配置する。
// 試合の乱数を消費しない。背景作成時と捕球時は同じ座席・服・顔を使う。
const FireworksStands = (() => {
  const shirts=["#f5f1da","#2176b5","#d34b40","#1d987e","#fff8ed","#f2b437","#365690","#f8e9cf"];
  const caps=["#204e80","#d04a38","#224455","#168777","#f2cd58","#183759"];
  const skins=["#ffcf97","#f3b478","#ffe0ac","#cb8a54"];
  const ink="#172c36";
  const smooth=(a,b,v)=>{ const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t); };
  const mix=(a,b,t)=>a+(b-a)*t;
  const variation=i=>{const n=Math.sin(i*31.787)*4131.8;return n-Math.floor(n);};
  function line(c,color,w,x,y,u,v){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);
    c.strokeStyle=color;c.lineWidth=w;c.stroke();
  }
  function oval(c,color,x,y,w,h,outline=0){
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fill();
    if(outline){c.lineWidth=outline;c.strokeStyle=ink;c.stroke();}
  }
  function blend(c,y0,y1,...colors){
    const g=c.createLinearGradient(0,y0,0,y1);
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
    return g;
  }

  // 頭の中心を原点に、手だけは捕球座標まで動かせるよう別に描画する。
  function person(c,seat,lift=0,joy=false,active=false){
    const {id}=seat;
    const shirt=shirts[id%shirts.length], hat=caps[(id>>3)%caps.length], skin=skins[(id>>6)%skins.length];
    const hair=(id&256)?"#563325":"#28232a";
    c.save();
    c.translate(0,-lift);
    c.fillStyle=shirt;
    c.beginPath();c.moveTo(-12,19+lift);c.quadraticCurveTo(-16,5,0,5);
    c.quadraticCurveTo(16,5,12,19+lift);c.closePath();c.fill();
    c.strokeStyle=ink;c.lineWidth=1.5;c.stroke();
    if(active){
      c.fillStyle=blend(c,11,20+lift,"#14203200","#14203277");
      c.fillRect(-11,11,22,8+lift);
      line(c,"#ffffff88",1.6,0,15,0,18+lift);
    }
    line(c,"#ffffffaa",1.6,-6,8,0,15);line(c,"#ffffffaa",1.6,6,8,0,15);
    if(!active) {
      for(const side of [-1,1])oval(c,skin,side*9,16,2.9,2.9,1);
    }
    oval(c,hair,0,-1,12.5,11,1.2);
    oval(c,skin,0,1,11,9.6,.9);
    oval(c,"#ffffff38",-4,1,5,6);
    if(id%5){
      c.fillStyle=hat;c.beginPath();c.arc(0,-3.8,12,Math.PI,2*Math.PI);c.fill();c.strokeStyle=ink;c.lineWidth=1.5;c.stroke();
      oval(c,"#ffffff48",-4,-11,3,1.7);
      oval(c,hat,1,-4.3,13.5,2.6,1.1);
      oval(c,"#fff7d8",1,-9,1.5,1.9);
    } else {
      oval(c,hair,-4,-6,8,3.6);oval(c,hair,6,-6,5,3.5);
    }
    for(const side of [-1,1]){
      const x=side*4.6;
      if(joy){
        line(c,ink,1.7,x-2,2,x,0);line(c,ink,1.7,x,0,x+2,2);
      }else oval(c,"#352632",x,1,1.45,2.2);
      oval(c,"#ee806898",side*7,4,2,1.3);
    }
    oval(c,"#752c29",0,5.9,joy?3.7:2.4,joy?3.3:id%3?1.3:2.3);
    if(joy)oval(c,"#ff887b",0,7.5,2.5,1.3);
    c.restore();
  }

  function build(c,rim,s){
    const seats=[];
    const lip=s.apron+s.lowerRows*(s.lowerRun+s.lowerRise);
    const deck=lip+s.aisle, rear=deck+s.upperRows*(s.upperRun+s.upperRise);
    const start=s.boardHalf+2,end=3310;
    const stairs=[667,1056,1460,1880,2230,2690,3080];
    const gates=[501,1260,2056,2870];
    // 奥の階段ほど狭くし、左右の翼に向かって通路の上下に視差を付ける。
    const lane=(x,h)=>x+(h-100)*x*.00013;
    const flagY=x=>rim(x)-rear-68;
    c.lineJoin="round";
    for(const side of [-1,1]){
      const y=(x,h)=>rim(x*side)-h;
      const pole=side<0?2545:2554;
      function band(a,b,fill,lo=start,hi=end) {
        const n=Math.ceil((hi-lo)/20);
        c.beginPath();
        for(let i=0;i<=n;i++){
          const x=mix(lo,hi,i/n);c.lineTo(x*side,y(x,a));
        }
        for(let i=n;i>=0;i--){
          const x=mix(lo,hi,i/n);c.lineTo(x*side,y(x,b));
        }
        c.closePath();c.fillStyle=fill;c.fill();
      }
      function ramp(x,h,w,z,k,r,color) {
        c.beginPath();
        for(const [u,v] of [[x-w,h],[x+w,h],[z+r,k],[z-r,k]])c.lineTo(u*side,y(u,v));
        c.closePath();c.fillStyle=color;c.fill();
      }
      function rail(h,size) {
        for(let x=start+4;x<end;x+=47){
          const top=y(x,h+size);
          line(c,"#142d34",4,side*x,y(x,h),side*x,top);
          line(c,"#bcd5c6",1.7,side*x-1,y(x,h),side*x-1,top);
        }
        band(h+size*.46,h+size*.46+2,"#93acac");
        band(h+size-3,h+size+2,"#18353e");
        band(h+size,h+size+2,"#fff4ce");
      }
      // 後方通路、最上段の外壁、空気遠近。
      band(3,rear-7,"#102c37");
      band(rear-33,rear-7,"#617e79");band(rear-18,rear-10,"#c7c3a6");
      band(rear-10,rear-6,"#fff3c4");rail(rear-7,19);
      function rows(upper) {
        const count=upper?7:5;
        for(let i=count-1;i>=0;i--){
          const u=i/(count-1);
          const h=upper ? deck+22+u*151 : 37+u*109;
          const size=upper?mix(.86,.62,u):mix(1.16,.97,u);
          const spacing=34*size;
          band(h-18,h+6,upper?"#234953":"#12343c");
          band(h-12,h-9,upper?"#54757b":"#386558");
          for(let j=0;;j++){
            const x=start+spacing*(j+.62+.4*(i%2));
            if(x>end-spacing*.47)break;
            if(stairs.some(v=>Math.abs(x-lane(v,h))<(upper?23:31)+size*12))continue;
            if(upper && h<deck+98 && gates.some(v=>Math.abs(x-v)<66))continue;
            const key=(upper?4000:0)+(side===1?2000:0)+i*117+j;
            const id=Math.floor(variation(key+81)*65536);
            const py=y(x,h)+size*(variation(key+206)-.5)*6;
            c.save();c.translate(side*x,py);c.scale(size,size);
            oval(c,"#051721aa",2,11,17,11);
            oval(c,id%4?"#12656a":"#17677b",0,5,15,14,1.7);
            if(id%29){
              const seat={x:side*x,y:py,id,size,first:i===0,kind:upper?"upper":"lower"};
              if(x<pole-51 || x>pole+15)seats.push(seat);
              person(c,seat);
            }
            c.restore();
          }
          if(upper)band(h-11,h+13,"rgba(108,164,188,"+(.06+u*.16)+")");
        }
      }
      function steps(upper) {
        const base=upper?deck+4:10, distance=upper?rear-deck-32:lip-10;
        const runs=upper?16:12;
        for(const v of stairs){
          const width=t=>upper?21-t*6:30-t*8;
          for(let i=0;i<runs;i++){
            const t=i/runs,u=(i+1)/runs,a=base+t*distance,b=base+u*distance;
            const x=lane(v,a),z=lane(v,b);
            ramp(x,a,width(t),z,b+1,width(u),"#414e51");
            ramp(x,mix(a,b,.4),width(t),z,b,width(u),upper?"#a5aea6":"#ccc4a9");
            ramp(x,mix(a,b,.4),width(t),z,mix(a,b,.53),width(u),"#fff2c9");
          }
          for(const sign of [-1,1]){
            const a=lane(v,base)+sign*width(0),b=lane(v,base+distance)+sign*width(1);
            for(let j=0;j<=4;j++){
              const x=mix(a,b,j/4),fy=y(x,base+distance*j/4);
              line(c,"#233b40",3,x*side,fy,x*side,fy-15);
            }
            for(const [d,w,color] of [[0,5,"#163536"],[15,4,"#233440"],[16,1.8,"#fff3ce"]]){
              line(c,color,w,a*side,y(a,base)-d,b*side,y(b,base+distance)-d);
            }
          }
        }
      }
      rows(true);steps(true);
      // 通路の奥に引っ込んだ出入口。側壁と天井の見える幅は両翼で大きくなる。
      for(const [i,v] of gates.entries()){
        const x=v*side,back=side*(8+.011*v);
        c.save();c.translate(x,rim(x)-deck);
        c.transform(1,(rim(x+50)-rim(x-50))/100,0,1,0,0);
        c.fillStyle="#133632";c.fillRect(-69,-102,138,103);
        c.fillStyle="#829a88";c.fillRect(-65,-97,130,98);
        c.fillStyle="#0d202c";c.fillRect(-58,-85,116,85);
        c.fillStyle=blend(c,-84,2,"#0d1c2b","#253846","#45575a");
        c.fillRect(-54,-74,108,74);
        c.fillStyle="#4c625f";c.beginPath();c.moveTo(-58*side,0);c.lineTo(-58*side,-85);
        c.lineTo(-58*side+back,-66);c.lineTo(-58*side+back,-28);c.fill();
        for(let j=0;j<5;j++){
          const w=55-j*4;
          c.fillStyle=j%2?"#858b7e":"#a6a68f";
          c.fillRect(-w+back*j/6,-6*j-5,2*w,2.5);
        }
        line(c,"#edd89e",3,-17,-65,17,-65);
        c.fillStyle="#154e48";c.fillRect(-68,-107,136,22);
        c.fillStyle="#edce79";c.fillRect(-68,-107,136,2);
        c.font="bold 15px sans-serif";c.textAlign="center";
        c.fillText("GATE "+(side<0?4-i:i+5),0,-90);c.restore();
      }
      band(deck+2,deck+14,"#164445");
      band(deck+12,deck+15,"#c1ccb2");
      // 上段前の床面。奥の縁石、床の目地、手すりの影で水平面の幅を見せる。
      band(lip+36,deck+2,"#cdc8ac");
      band(deck-13,deck+2,"#a5a894");band(deck-6,deck+2,"#828b80");
      for(let x=start+16;x<end-14;x+=44){
        line(c,"#6b736578",1.5,x*side,y(x,lip+36),(x+12)*side,y(x+12,deck));
        line(c,"#35424960",3,x*side,y(x,lip+38),x*side+18,y(x,lip+38)-18);
      }
      band(lip+44,lip+47,"#fff5af");
      rows(false);steps(false);
      // 張り出したデッキの底と、客席へ落ちる影。
      for(let i=0;i<12;i++)band(lip-55+4*i,lip-50+4*i,"rgba(0,16,34,"+(.05+.047*i)+")");
      band(lip-9,lip+10,"#0a212b");
      for(let x=start+15;x<end-28;x+=69)ramp(x,lip-10,4,x+13,lip+9,6,"#31434a");
      band(lip+5,lip+38,"#154f4b");
      band(lip+6,lip+10,"#0b3134");band(lip+31,lip+38,"#55957b");
      band(lip+36,lip+40,"#fff0bf");
      // 沿弧のセクション表示。文字は左翼でも鏡像にしない。
      for(const [i,x] of [495,875,1260,1678,2070,2370,2650,2890,3180].entries()){
        const sx=side*x,sy=y(x,lip+21),slope=(rim(sx+60)-rim(sx-60))/120;
        c.save();c.translate(sx,sy);c.transform(1,slope,0,1,0,0);
        const w=i%2?220:92;
        c.fillStyle=i%2?(i===3?"#a13c28":"#143453"):"#123333";
        c.fillRect(-w/2,-16,w,32);c.strokeStyle="#e7c16e";c.lineWidth=1.7;c.strokeRect(-w/2,-16,w,32);
        c.fillStyle="#ffedb8";c.font="bold 18px sans-serif";c.textAlign="center";c.textBaseline="middle";
        c.fillText(i%2?"✳   O H A N A B I   ✳":"◂  "+(side<0?10-i:11+i)+"  ▸",0,1);
        c.restore();
      }
      rail(lip+39,21);
      band(4,13,"#0e373a");band(10,14,"#9da897");rail(13,20);
      // センター側の断面と、前面のポール・金網。ファウル側まで同じ列をつなぐ。
      ramp(start+7,6,7,start+11,rear-7,11,"#355958");
      ramp(start+2,6,2,start+3,rear-7,3,"#96ac9a");
      line(c,"#e6e3be",2,side*(start+14),y(start+14,6),side*(start+22),y(start+22,rear-7));
      c.save();c.translate(pole*side,y(pole,0));c.scale(-side,1);
      for(let j=0;j<=4;j++)line(c,"#ffd340",j===4?3:1.5,j*12,-443,j*12,-70);
      for(let j=0;j<31;j++)line(c,"#ffdd70",1.5,0,-443+j*12,48,-443+j*12);
      const gold=c.createLinearGradient(-7,0,7,0);
      gold.addColorStop(0,"#bd7618");gold.addColorStop(.42,"#fff58a");gold.addColorStop(1,"#d88a0d");
      c.fillStyle=gold;c.fillRect(-7,-445,14,455);c.restore();
    }
    return {flagY,findFan(contact,home){
      if(contact.kind!=="lower" && contact.kind!=="upper")return null;
      let best=null,score=Infinity;
      for(const seat of seats){
        if(seat.kind!==contact.kind)continue;
        const x=home.x+seat.x,y=home.y+seat.y;
        const dx=(contact.x-x)/seat.size,dy=(contact.y-y)/seat.size;
        if(Math.abs(dx)>29 || dy>10 || dy< -34)continue;
        const distance=Math.hypot(Math.abs(dx)-15,dy+15);
        if(distance<score){
          score=distance;
          best={...seat,x,y,dx,dy,hand:dx<0?-1:1,glove:seat.id%3!==1};
          if(seat.first && seat.kind==="lower"){
            best.rail=[-26,26].map(u=>(rim(seat.x+u*seat.size)-33-seat.y)/seat.size);
          }
        }
      }
      return best;
    }};
  }

  function pose(fan,age,reduced){
    const reach=smooth(-.22,-.008,age), raise=smooth(.07,.32,age);
    const recoil=Math.sin(Math.PI*Math.min(1,Math.max(0,age/.16)));
    const jump=reduced?0:Math.max(0,Math.sin((age-.11)*Math.PI/.32))*smooth(.11,.18,age)*(1-smooth(.56,.86,age));
    const lift=raise*(reduced?4:9+9*jump);
    const settle=smooth(.85,1.15,age);
    const lean=fan.hand*reach*(1-raise)*Math.max(-10,Math.min(7,Math.abs(fan.dx)-15));
    const x=mix(fan.hand*11,mix(fan.dx,fan.hand*(16+3*jump),raise),reach);
    const y=mix(15,mix(fan.dy,-26-lift+settle*7,raise),reach)+5*recoil;
    return {x,y,lift,lean,raise,jump};
  }
  function animate(c,landing,age,reduced){
    if(age<-.22)return;
    const f=landing.fan, {x,y,lift,lean,raise,jump}=pose(f,age,reduced);
    const hand=f.hand,shirt=shirts[f.id%shirts.length],skin=skins[(f.id>>6)%skins.length];
    c.save();c.translate(f.x,f.y);c.scale(f.size,f.size);
    c.lineCap="round";
    function arm(sign,tx,ty){
      const sx=lean+sign*8,sy=12-lift;
      const elbowX=mix(sx,tx,.5)+sign*4,elbowY=(sy+ty)*.5+3;
      for (const [color,w] of [[ink,8],[skin,5]]){
        line(c,color,w,elbowX,elbowY,tx,ty);
        line(c,color===ink?ink:shirt,w+2,sx,sy,elbowX,elbowY);
      }
    }
    const otherX=lean-hand*(10+raise*12),otherY=14-lift-raise*(28+6*jump);
    arm(-hand,otherX,otherY);
    oval(c,skin,otherX,otherY,3.9,4.2,1.3);
    c.save();c.beginPath();c.rect(-32,-70,64,84);c.clip();c.translate(lean,0);
    person(c,f,lift,age>.055,true);
    c.restore();
    if(f.rail){
      const [a,b]=f.rail;
      line(c,"#93acac",1.8,-26,a+8,26,b+8);
      line(c,"#18353e",4,-26,a,26,b);
      line(c,"#fff4ce",1.6,-26,a-1,26,b-1);
    }
    arm(hand,x,y);
    c.translate(x,y);c.scale(hand,1);c.rotate(.28);
    if(f.glove){
      oval(c,"#9c4c1b",0,1,10,9,1.8);
      for(let i=-1;i<=2;i++){
        const u=i*4-1;
        line(c,"#502d1c",6,u,0,u*1.35,-9+Math.abs(u)*.45);
        line(c,"#d78532",3.5,u,0,u*1.35,-9+Math.abs(u)*.45);
      }
      oval(c,"#6a3117",0,0,7,6);
      line(c,"#ffbf5b",1.7,-5,6,5,6);
    }else{
      oval(c,skin,0,1,7,6,1.6);
      for(let i=-1;i<=1;i++)line(c,skin,3.4,i*4,1,i*5,-6);
    }
    if(age>=0){
      // 球は着弾したフレームから手の中に一つだけ描き、握って掲げる。
      const r=mix(f.radius,5,smooth(0,.075,age));
      oval(c,"#fffefa",0,0,r,r,1.2);
      for(const sign of [-1,1]){
        c.beginPath();c.moveTo(sign*3,-3.4);c.quadraticCurveTo(sign*1,0,sign*3,3.4);
        c.strokeStyle="#bf3f38";c.lineWidth=.95;c.stroke();
      }
    }
    oval(c,f.glove?"#e19640":skin,-6,3,3.7,4.5,1.1);
    c.restore();
    if(!reduced && age>.22 && age<.68){
      c.save();c.translate(f.x+lean*f.size,f.y-lift*f.size);
      c.scale(f.size,f.size);
      c.globalAlpha=Math.sin((age-.22)*Math.PI/.46);
      c.lineCap="round";
      for (const n of [-1,0,1]){
        line(c,"#773f15",4,n*5,-20,n*8,-26+Math.abs(n)*2);
        line(c,"#ffef77",2.6,n*5,-20,n*8,-26+Math.abs(n)*2);
      }
      c.restore();
    }
  }
  return {build,animate,pose};
})();
