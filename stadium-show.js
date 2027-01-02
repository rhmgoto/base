"use strict";
// 演出時計は秒単位。試合の時計、乱数、守備オブジェクトを更新しない。
gameShow=(()=>{
  const audio=StadiumAudio,{prefs,play}=audio;
  const layer=document.createElement("section");
  layer.id="stadiumShow";layer.hidden=true;
  layer.innerHTML='<canvas width="1280" height="720" aria-label="試合演出"></canvas><button type="button">スキップ　▶</button>';
  document.body.append(layer);
  const screen=layer.querySelector("canvas"),g=screen.getContext("2d");
  const tau=Math.PI*2, navy="#051943",gold="#ffdf55",white="#fff";
  const teamColor={
    get away(){return uniforms?.team("away").badge||"#0866d6"},
    get home(){return uniforms?.team("home").badge||"#e01d42"}
  }, light={away:"#51ccff",home:"#ff8e83"};
  const other=t=>t==="away"?"home":"away";
  const unit=x=>clamp(x,0,1), mix=(a,b,t)=>a+(b-a)*t;
  const ease=p=>1-(1-unit(p))**3;
  const smooth=x=>unit(x)**2*(3-2*unit(x));
  const rand=i=>{const x=Math.sin(i*24.236+99.87)*42536.545;return x-Math.floor(x)};
  const canvasOf=(w,h)=>{let c=document.createElement("canvas");c.width=w;c.height=h;return c};
  function gradient(c,y,h,colors){
    const a=c.createLinearGradient(0,y,0,y+h);
    colors.forEach((color,i)=>a.addColorStop(i/(colors.length-1),color));return a;
  }
  function box(c,x,y,w,h,r,color,stroke=null,n=2){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
    if(stroke){c.strokeStyle=stroke;c.lineWidth=n;c.stroke()}
  }
  function line(c,x,y,X,Y,color,w=1){
    c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=w;c.strokeStyle=color;c.stroke();
  }
  function poly(c,points,col){
    c.fillStyle=col;c.beginPath();for(const [x,y] of points)c.lineTo(x,y);c.closePath();c.fill();
  }
  const sans='"Yu Gothic UI","Meiryo",sans-serif';
  function text(str,x,y,size,color=white,w=1150,edge=0,face=sans){
    g.font="1000 "+size+"px "+face;g.textAlign="center";g.textBaseline="middle";g.lineJoin="round";
    if(edge){g.lineWidth=edge;g.strokeStyle=navy;g.strokeText(str,x,y,w)}
    g.fillStyle=color;g.fillText(str,x,y,w);
  }
  function star(c,x,y,r,color){
    c.save();c.translate(x,y);poly(c,[[0,-r],[-r*.19,-r*.18],[-r*.76,0],[-r*.19,r*.18],[0,r],[r*.19,r*.18],[r*.76,0],[r*.19,-r*.18]],color);c.restore();
  }
  const sprites=new Map();
  function lightAt(c,x,y,r,color,alpha){
    if(alpha<=.011||r<=0)return;
    if(!sprites.has(color)){
      const s=canvasOf(56,56),q=s.getContext("2d"),a=q.createRadialGradient(28,28,0,28,28,28);
      a.addColorStop(0,white);a.addColorStop(.09,"#fffde8");a.addColorStop(.21,color);
      a.addColorStop(.42,color+"72");a.addColorStop(1,color+"00");
      q.fillStyle=a;q.fillRect(0,0,56,56);sprites.set(color,s);
    }
    const old=c.globalAlpha;c.globalAlpha=unit(alpha)*old;c.drawImage(sprites.get(color),x-r,y-r,r*2,r*2);c.globalAlpha=old;
  }
  const palette=["#ff3351","#37a6ff","#ffd647","#ff78ef","#22ffca","#ffa236"];
  const kinds=["菊","牡丹","柳","二重芯","連発","大輪金"];
  const pool=Array.from({length:1450},()=>({}));
  const stats={peak:0,frames:0,worst:0,render:0};
  function plan(s,options){
    if(!s.night||s.kind==="opening"||s.kind==="mvp"||s.draw||s.compact)return [];
    const e=s.e, solo=e.runs<=1;
    let count=s.kind==="end"?6:e.walkoff?12:e.slam?8:e.reverse?7:solo?3:5;
    if(options.flower!=null)count=options.flower===4?6:1;
    else if(prefs.style==="シンプル")count=Math.ceil(count*.55);
    else if(prefs.style==="豪華")count+=e.slam||e.walkoff?2:1;
    const positions=[.18,.82,.5,.31,.71,.12,.88,.52,.25,.76,.37,.63,.15,.84];
    const series=[];let allocated=0;
    for(let i=0;i<count;i++){
      const end=i===count-1,big=end&&(s.kind==="end"||e.slam||e.walkoff);
      const type=options.flower??(big?5:[0,1,3,2,0,1,3,2][i%8]);
      const willow=type===2||type===5;
      const color=options.color||((willow||big)?"#ffab20":palette[i%palette.length]);
      const endFlight=s.duration-1.42;
      const pair=count>=6&&options.flower==null&&(s.kind==="end"||e.walkoff||e.slam);
      const wing=pair&&i>=count-3&&!end;
      const start=wing?endFlight-(count-i)*.115:Math.max(.25,.48+(endFlight-.48)*i/Math.max(1,count-1));
      const x=count===1||big?640:wing?(i===count-3?231:1049):1280*positions[i%positions.length];
      const y=type===5?179:wing?132:count===1?152:i%3===2?124:124+rand(i+2)*64;
      const size=(options.size||1)*(type===5?212:count===1?146:115+rand(i+31)*42);
      const n=Math.min(pool.length-allocated,Math.round((type===5?184:type===3?130:93)*(prefs.style==="豪華"?1.17:1)));
      const startIndex=allocated;
      for(let j=0;j<n;j++){
        const seed=allocated+49,a=j*2.39996+i*.21;
        const depth=1-j/n*2, sphere=Math.sqrt(Math.max(0,1-depth*depth));
        const core=type===3&&j%3===0;
        const v=size*(core?.43:1)*(.84+rand(seed)*.23)*(.21+.79*sphere);
        Object.assign(pool[allocated++],{dx:Math.cos(a)*v,dy:Math.sin(a)*v,
          color:wing?palette[i===count-3?0:1]:core?(color===palette[2]?palette[0]:palette[2]):color,
          life:(willow?1.75:1.27)*(.78+rand(seed+35)*.44),r:4+rand(seed+51)*5,seed});
      }
      series.push({type,start,x,y,size,color,willow,startIndex,n});
    }
    return series;
  }
  function fire(s){
    const t=s.t;let visible=0;
    g.save();g.globalCompositeOperation="lighter";g.lineCap="round";
    for(const f of s.bursts){
      const a=t-f.start;
      if(a<-.5||a>2.25)continue;
      const {x,y,color,type,willow}=f;
      if(a<0){
        const at=u=>[x+43*u*Math.sign(x-636),y+u*u*(407-y)];
        for(let j=0;j<14;j++){
          const u=-a*2+j*.024;
          if(u>1)break;
          const [X,Y]=at(u);lightAt(g,X+Math.sin(j*43)*j*.24,Y,11-j*.48,color,1-j/14);
          if(j===0)lightAt(g,X,Y,17,"#fff686",.87);
        }
        continue;
      }
      lightAt(g,x,y,183+f.size*.7,color,(prefs.gentle?.085:.21)*unit(1-a/1.38));
      lightAt(g,x,y,60,color,(prefs.gentle?.39:1)*unit(1-a/.245));
      lightAt(g,x,370,188,color,.12*unit(1-a/.8));
      // 柔らかな煙を風下へ
      if(a>.35)lightAt(g,x+a*31,y-a*23,90+53*a,"#9093bd",.055*unit(2-a));
      const dist=u=>(1-Math.exp(-2.26*u))*1.1;
      const gravity=willow?69:34;
      const position=dist(a),drop=gravity*a*a;
      for(let k=f.startIndex;k<f.startIndex+f.n;k+=s.density){
        const p=pool[k], progress=a/p.life;
        if(progress>=1)continue;
        visible++;
        const alpha=unit((1-progress)*2.3)*(.78+.22*Math.sin(a*32+p.seed));
        const X=x+p.dx*position+a*a*5,Y=y+p.dy*position+drop;
        const c=progress>.76?"#ff9955":type===1&&progress>.52?palette[4]:p.color;
        const len=type===1?.078:willow?.44:.238, tail=Math.max(0,a-len);
        g.globalAlpha=alpha*(willow?.78:.69);
        g.strokeStyle=c;g.lineWidth=(willow?2.24:1.83)*(1-progress*.66);
        g.beginPath();g.moveTo(X,Y);
        for(let j=1;j<=3;j++){
          const u=mix(a,tail,j/3),l=dist(u);
          g.lineTo(x+p.dx*l+u*u*5,y+p.dy*l+gravity*u*u);
        }
        g.stroke();g.globalAlpha=alpha;
        lightAt(g,X,Y,p.r*(type===1?1.5:1),c,.94);
        if((willow||type===0)&&p.seed%3===0){
          const u=Math.max(0,a-len*.61),v=dist(u);
          lightAt(g,x+p.dx*v,y+p.dy*v+gravity*u*u+5,4.3,"#ffcc58",.85);
        }
      }
      g.globalAlpha=1;
    }
    stats.peak=Math.max(stats.peak,visible);g.restore();
  }
  const backgrounds={};
  function stadium(night){
    const bg=canvasOf(1280,720),c=bg.getContext("2d");
    c.fillStyle=gradient(c,0,387,night?["#040d32","#122976","#6052b2"]:["#0690f7","#60d7ff","#fffce6"]);
    c.fillRect(0,0,1280,480);
    if(night)for(let i=0;i<300;i++)lightAt(c,rand(i)*1280,rand(i+211)*350,1+rand(i+401)*3,"#9dcfff",.95);
    const park=canvasOf(1280,720),p=park.getContext("2d");
    for(let i=0;i<81;i++){
      const h=rand(i+700)*61; p.fillStyle=night?"#252c6e":"#5ac198";p.fillRect(i*16,379-h,18,h+18);
      for(let l=0;l<h-12;l+=10)if(rand(i*l)>.56){p.fillStyle="#ffe590";p.fillRect(i*16+4,375-l,4,4)}
    }
    for(const x of [65,378,902,1215]){
      const y=x<200||x>1000?214:277;
      line(p,x,y,x,377,"#233b6a",16);line(p,x-4,y,x-4,377,"#88c0de",3);
      box(p,x-54,y-29,108,55,6,"#0e3158","#7db7e5",4);
      for(let i=-2;i<=2;i++)for(let j=-1;j<=1;j++)lightAt(p,x+i*19,y+15*j,28,"#dafaff",.99);
      lightAt(p,x,y,148,"#84c8ff",.31);
    }
    const ridge=x=>394-91*((x-640)/640)**2;
    for(let x=0;x<1280;x+=3){
      p.fillStyle="#0a305a";p.fillRect(x,ridge(x),3,170);
    }
    for(let r=0;r<13;r++){
      for(let x=0;x<1280;x+=8){
        const y=ridge(x)+7*r+rand(x*r)*5, j=rand(r*1231+x+137);
        p.fillStyle=["#4399ed","#fff2b0","#ee586a","#bad5ff","#6983bc","#4571cc","#7e4ab6"][Math.floor(j*7)];
        p.beginPath();p.ellipse(x+rand(r+x)*4,y,3.2,4.1,0,0,tau);p.fill();
      }
    }
    for(const [h,color,width] of [[0,"#9aeaff",4],[37,"#082866",10],[35,"#2bc6ff",2],[74,"#ffde54",6],[89,"#085495",24]]){
      p.beginPath();for(let x=0;x<=1280;x+=4)p.lineTo(x,ridge(x)+h);
      p.strokeStyle=color;p.lineWidth=width;p.stroke();
    }
    p.font="900 14px Arial";p.fillStyle="#cef3ff";p.textAlign="center";
    for(let x=95;x<1280;x+=182){p.save();p.translate(x,ridge(x)+94);p.rotate((640-x)*.00043);p.fillText("★ SIMPLEST BASEBALL ★",0,0);p.restore()}
    p.fillStyle=gradient(p,420,300,night?["#0b896f","#1dbc70","#117454"]:["#55bc21","#97d93f","#44b134"]);
    p.beginPath();for(let x=0;x<=1280;x+=4)p.lineTo(x,ridge(x)+102);
    p.lineTo(1280,720);p.lineTo(0,720);p.closePath();p.fill();
    p.save();p.clip();
    for(let i=-12;i<12;i+=2)poly(p,[[640+i*79,390],[719+i*79,390],[770+i*130,720],[640+i*130,720]],"#efff8d18");
    const bases=[[640,679],[949,597],[640,514],[331,597],[640,679]];
    p.lineJoin="round";
    for(const [width,col] of [[44,"#bc693f"],[39,"#f2ad68"]]){
      p.beginPath();for(const [x,y] of bases)p.lineTo(x,y);p.lineWidth=width;p.strokeStyle=col;p.stroke();
    }
    for(const [x,y,rx,ry] of [[640,597,79,25],[640,679,104,39],[640,514,56,16],[331,597,64,25],[949,597,64,25]]){
      p.fillStyle="#f3b570";p.beginPath();p.ellipse(x,y,rx,ry,0,0,tau);p.fill();
    }
    line(p,640,679,-40,498,"#fffcec",3);line(p,640,679,1320,498,"#fffcec",3);
    for(const [x,y] of bases){
      poly(p,[[x-19,y],[x,y+12],[x+19,y],[x,y-4]],"#cf8c59");
      poly(p,[[x-19,y-2],[x,y+6],[x+19,y-2],[x,y-10]],white);
    }
    p.restore();
    return {bg,park,bases};
  }
  const runStart=.18,stridesPerSecond=2.23;
  function player(team,x,y,height,dir,action,seed,t,cheer=1,runner=false,stride=t*stridesPerSecond+seed*.133){
    FieldMotion.render(g,{team,x,y,height,worldHeight:height,dir,action,seed,time:t,cheer,runner,show:true,
      stride,speed:246,moving:action==="sprint",strideLength:height*(runner?1.16:.87),phase:0});
  }
  function title(str,y,size,t,width=1066){
    const scale=.6+.4*ease(t/.26)+.078*Math.sin(unit(t/.38)*Math.PI);
    g.save();g.translate(640+360*(1-ease(t/.24)),y);g.scale(scale,scale);g.transform(1,-.041,-.155,1,0,0);
    const font='"Arial Black","Arial","Meiryo",sans-serif';
    g.font="1000 "+size+"px "+font;
    const w=Math.min(width,g.measureText(str).width);
    for(const v of [-1,1]){
      g.save();g.scale(v,1);
      for(let j=0;j<3;j++)poly(g,[[w/2-41,j*14-17],[w/2+104-j*18,j*12-25],[w/2+74-j*21,j*13-13],[w/2-46,j*14-1]],j===1?white:gold);
      g.restore();
    }
    text(str,0,13,size,"#9c3809",width,23,font);
    text(str,0,9,size,"#e5770c",width,14,font);
    text(str,0,1,size,white,width,9,font);
    const fill=gradient(g,-size*.41,size*.82,["#fffdf0","#fff28b","#ffdd31","#ffab0c","#ffec6c"]);
    text(str,0,0,size,fill,width,0,font);
    for(let j=0;j<11;j++){
      const z=unit(Math.sin(t*5+j*2.9));
      if(z>.16)star(g,mix(-w*.55,w*.55,j/10),Math.sin(j*31)*size*.42,21*z,white);
    }
    g.restore();
  }
  function ribbon(str,y,team,w=680,size=29){
    const x=640-w/2,col=teamColor[team]||"#10376c";
    g.save();g.translate(640,y);g.transform(1,0,-.19,1,0,0);
    box(g,-w/2,-28,w,58,14,gradient(g,-28,58,[col,navy]),"#fff8dc",3);
    for(let i=0;i<2;i++)for(let j=0;j<2;j++)box(g,(i?1:-1)*(w/2-22-j*11)-3,-16,6,32,2,j?white:gold);
    g.restore();text(str,640,y,size,white,w-89);
  }
  function top(s){
    const y=45;
    box(g,323,13,634,64,28,navy,"#88d7ff",2);
    for(const [i,k] of ["away","home"].entries()){
      const x=i?836:444;
      box(g,x-112,20,224,50,23,teamColor[k]);
      text((i?"B  ":"A  ")+teamLabel(k),x,y,25,white,193);
    }
    text(s.score.away+"  -  "+s.score.home,640,y,40,gold,149);
  }
  function particles(s){
    if(prefs.style==="シンプル"||s.draw)return;
    const count=prefs.style==="豪華"?140:72;
    for(let i=0;i<count;i++){
      const t=s.t,x=rand(i+500)*1280+Math.sin(t*3+i)*39;
      const y=((t*(105+rand(i+1)*108)+rand(i+90)*910)%910)-158;
      if(x>137&&x<1143&&y>421)continue;
      if(i%4===0)star(g,x,y,10*Math.abs(Math.cos(t*3+i)),i%8?gold:white);
      else{
        g.save();g.translate(x,y);g.rotate(t*3+i);g.fillStyle=[white,gold,light[s.winner]||gold,"#ff9269"][i%4];
        g.fillRect(-3,-7,7,14*Math.sin(t*6+i));g.restore();
      }
    }
  }
  function trophy(x,y,size){
    g.save();g.translate(x,y);g.scale(size,size);
    const col=gradient(g,-67,135,["#fffab1","#f3a60b","#ffef62","#c57209"]);
    g.lineWidth=10;g.strokeStyle="#ffc436";
    for(const side of [-1,1]){g.beginPath();g.ellipse(42*side,-29,27,31,0,0,tau);g.stroke()}
    box(g,-10,-1,20,44,7,col);box(g,-47,-71,94,91,[6,6,46,46],col,"#fff5bc",4);
    box(g,-51,-76,102,14,7,"#fff098","#ffbb23");box(g,-38,34,76,16,6,"#ffdb55");
    box(g,-43,48,86,25,5,navy,"#ffe272",4);star(g,0,-27,27,white);
    g.restore();
  }
  function mvp(s){
    const m=s.mvp;if(!m)return;
    const a=m.battingRecord,p=m.pitchingRecord;
    title("MVP",155,134,s.t,580);
    ribbon(teamLabel(m.team)+"　"+(m.kind==="pitcher"?"投手":m.role||"野手")+"　"+m.playerName,288,m.team,746,40);
    box(g,148,349,984,303,39,"#02183be9",gold,5);
    player(m.team,352,623,218,0,"celebrate",3,s.t,.84,!p);
    trophy(918,538,1.04);
    text((m.activityPoints??m.totalScore).toFixed(2)+" PP",640,425,52,gold,348);
    const line=p?formatMvpPitchingOuts(p.outs)+"　"+p.strikeouts+"奪三振　"+p.runsAllowed+"失点":
      a?a.atBats+"打数 "+a.hits+"安打　"+a.homeRuns+"本塁打　"+a.rbi+"打点":"";
    text(line,640,503,28,white,374);text(m.reason,666,581,26,"#ffeb9f",452);
  }
  function opening(s){
    const t=s.t;
    text(getCurrentStadium().name,640,66,36,gold,820,8);
    text(maxInnings+" 回制　／　先攻　"+teamLabel(firstBatTeam),640,120,27,white,874,6);
    const shift=(1-ease(t/.48))*600;
    for(const [i,k] of ["away","home"].entries()){
      g.save();g.translate((i?1:-1)*shift,0);
      const x=i?979:301;
      box(g,x-246,191,492,147,22,gradient(g,190,147,[teamColor[k],navy]),white,5);
      text((i?"B  ":"A  ")+teamLabel(k),x,238,45,white,444);
      text("先発　"+getTeamActivePitcher(k).name,x,302,28,"#ffea94",423);
      player(k,x+(i?60:-60),674,209,i?1:7,"celebrate",i+2,t,.53);
      g.restore();
    }
    if(t<1.78)title("VS",264,87,t,156);
    else title("PLAY BALL!",410,97,t-1.78,734);
  }
  function teamScene(s){
    const {t,winner:team,e,kind,goal}=s;
    if(s.draw){
      for(const [j,k] of ["away","home"].entries())for(let i=0;i<3;i++)
        player(k,199+j*618+i*129,603+i%2*29,132,0,"bow",i+j,t);
      return;
    }
    const ending=kind==="end", walk=kind==="walkoff",hr=e.hr&&!ending;
    const meet=ending?607:671;
    if(!ending&&t<goal){
      const stage=unit((t-runStart)/(goal-runStart)),lap=hr?stage*4:3+stage;
      const i=Math.min(Math.floor(lap),3),u=lap-i;
      const a=s.park.bases[i],b=s.park.bases[i+1];
      const X=mix(a[0],b[0],u),Y=mix(a[1],b[1],u);
      // 奥行きを縮めて描いたダイヤモンドでも、各塁間の向きは斜め45度。
      const dir=FieldMotion.direction(Math.sign(b[0]-a[0]),Math.sign(b[1]-a[1]));
      // 塁間の歩数を整数にし、短縮演出でもベースの効果音と接地をそろえる。
      const steps=Math.max(1,Math.round((goal-runStart)/(hr?4:1)*stridesPerSecond*2));
      player(team,X,Y,78+(Y-514)*.295,dir,"sprint",1,t,1,true,.18+lap*steps/2);
      if(t<goal*.74){
        player(other(team),640,606,86,1,"bow",1,t);
        if(t>.26&&Y>600&&s.names[0])text(s.names[0],X,Y-102-(Y-514)*.295,21,white,165,6);
      }
    }
    const total=ending||walk?Math.min(s.names.length,9):3;
    const actor=[];
    for(let i=1;i<total;i++){
      const side=i%2?1:-1,dist=(i+1)>>1;
      const toX=640+side*(123+(dist-1)*115),toY=meet-9+Math.cos(i*2.7)*18-(dist>2?24:0);
      // サヨナラでも三塁側の走路を空け、走者を追い越さずに出迎える。
      const delay=ending?.24+.148*i:goal*.68+.075*i;
      if(t<delay)continue;
      const f=smooth((t-delay)/(ending?1.08+i*.065:Math.max(.52,goal*.33)));
      const fromX=640+side*(i>4?565:615),fromY=i>4?511:726;
      const X=mix(fromX,toX,f),Y=mix(fromY,toY,f);
      const dir=f<.991?FieldMotion.direction(toX-fromX,toY-fromY):side>0?1:7;
      actor.push({x:X,y:Y,h:(i>4?76:131)*(1-f)+(114+8*(i%3))*f,dir,
        action:f<.991?"sprint":i<=2?"highFive":"celebrate",i});
    }
    if(t>=goal)actor.push({x:640,y:meet+13,h:157,dir:0,action:"celebrate",i:0});
    actor.sort((a,b)=>a.y-b.y);
    for(const a of actor)player(team,a.x,a.y,a.h,a.dir,a.action,3+a.i,t+.124*a.i,a.i===0?1:.67+rand(a.i)*.32,!ending);
    if(ending){
      player(other(team),s.lost?1072:1081,666,s.lost?138:104,1,"bow",4,t);
      if(!s.compact&&s.names[0])text(s.names[0],640,673,24,white,360,6);
    }
  }
  function render(s){
    const start=performance.now(),t=s.t;
    g.save();
    if(s.bay)s.park.bases=parkArt().overview(g,s);
    else {g.drawImage(s.park.bg,0,0);fire(s);g.drawImage(s.park.park,0,0);}
    if(!s.bay||s.kind!=="opening")particles(s);
    if(s.kind==="opening"){if(!s.bay)opening(s)}
    else if(s.kind==="mvp")mvp(s);
    else if(s.kind!=="flower"&&!(inPalace()&&s.kind==="hr"&&t<1.08)){
      top(s);
      teamScene(s);
      const ending=s.kind==="end",e=s.e;
      const sign=ending?(s.draw?"DRAW":s.compact?"GAME SET":s.lost?"GAME SET":"VICTORY!"):e.hr?"HOME RUN!!":"WALK-OFF!";
      const settle=s.bursts.length?smooth((t-s.duration+2.25)/.49):0;
      const y=mix(ending?246:241,303,settle);
      if(prefs.shake&&!prefs.gentle&&t<.29)g.translate(Math.sin(t*75)*2,Math.cos(t*75)*1.5);
      title(sign,y,s.compact?88:mix(121,78,settle),t,mix(945,705,settle));
      const winner=(gameMode==="versus"?(s.winner==="away"?"1P　":"2P　"):"")+teamLabel(s.winner||"away");
      if(ending){
        ribbon(s.draw?"引き分け":winner+(s.close?"　接戦を制して勝利！":"　勝利！"),mix(358,395,settle),s.winner,752,36);
        if(!s.draw&&e.title&&!s.compact&&settle<.06)text(e.title,640,420,24,white,560,7);
      }else{
        ribbon(e.title,mix(348,396,settle),s.winner,clamp(e.title.length*48+182,596,1068),38);
        const label=teamLabel(s.winner)+"　"+(e.batter||e.runner||"")+"　＋"+e.runs+"点　"+(e.distance||"");
        const w=clamp(25*label.length+64,462,875);
        box(g,640-w/2,mix(389,431,settle),w,43,19,"#031638db");
        text(label,640,mix(411,453,settle),25,white,w-24);
      }
    }
    g.restore();
    const ms=performance.now()-start;stats.frames++;stats.render+=ms;stats.worst=Math.max(ms,stats.worst);
  }
  let scene=null,held=new Set(),lab=null,skipEnd=false;
  let repeatDir="",repeatAt=0;
  function pad(action,repeatMovement=gameClock.suspended){
    const next=new Set(),down=[];
    const press=id=>{
      if(!held.has(id)&&!next.has(id))down.push(id);
      next.add(id);
    };
    for(const p of readGamepads()){
      for(const [id,i] of Object.entries({ok:gamepadButtons.A,back:gamepadButtons.B,pause:gamepadButtons.PAUSE,
        left:14,right:15,up:12,down:13,previous:gamepadButtons.LB,next:gamepadButtons.RB,
        mode:gamepadButtons.X,detail:gamepadButtons.Y,scrollL:6,scrollR:7})){
        // Button 12 also acts as D-pad up inside menus.
        if(id==="pause"&&(gameClock.suspended||matchReport?.active))continue;
        if(p.buttons?.[i]?.pressed)press(id);
      }
      const x=p.axes?.[0]||0,y=p.axes?.[1]||0;
      const dir=Math.abs(x)>Math.abs(y)?(x<0?"left":"right"):(y<0?"up":"down");
      if(Math.max(Math.abs(x),Math.abs(y))>(held.has(dir)?.32:.52))press(dir);
    }
    held=next;
    const code=down[0],now=performance.now();
    // Only repeat movement. A stick already tilted at pause must return to neutral first.
    if(!action||!repeatMovement||!next.has(repeatDir))repeatDir="";
    if(!action)return;
    if(code){
      repeatDir=repeatMovement&&["up","down","left","right"].includes(code)?code:"";
      repeatAt=now+420;
      action(code);
    }else if(repeatDir&&now>=repeatAt){
      repeatAt=now+145;
      action(repeatDir);
    }
  }
  function length(kind,e,compact,lost){
    let n=kind==="opening"?3.35:kind==="end"?(compact?1.28:lost?3.1:4.45):kind==="mvp"?3.48:
      kind==="walkoff"?(e.slam&&e.reverse?9.65:e.hr?7.26:5.1):kind==="flower"?4.4:e.slam?5.95:e.runs>1?4.95:4.15;
    if(kind==="end"||kind==="mvp")n*=prefs.shortEnd?.47:1;
    if(kind==="walkoff"||kind==="hr")n*=prefs.shortHR?.52:1;
    if(prefs.style==="シンプル"&&kind!=="opening")n*=.79;
    return n;
  }
  function start(kind,e={},options={}){
    e=e||{};
    if(kind==="end"&&skipEnd){skipEnd=false;return matchReport?.open()}
    const score={...scores,...options.score},draw=kind==="end"&&score.away===score.home;
    const winner=kind==="end"?(draw?null:score.away>score.home?"away":"home"):e.team||firstBatTeam;
    const lost=kind==="end"&&gameMode==="single"&&winner&&winner!==playerTeam;
    const compact=kind==="end"&&e.walkoff,night=getCurrentStadium().id==="fireworks";
    const bay=metricPark();
    const duration=bay && kind==="opening"?4.45:bay&&kind==="hr"?Math.min(length(kind,e,compact,lost),3.32):length(kind,e,compact,lost);
    const players=winner?[getTeamActivePitcher(winner),...selected[winner].batters
      .filter(r=>kind!=="end"||r.role!=="DH").map(r=>r.player)].filter(Boolean):[];
    const key=kind==="end"?(e.fielder||getTeamActivePitcher(winner||"away")?.name):
      e.walkoff&&!e.hr?(e.scorers?.at(-1)||e.runner||e.batter):e.batter;
    const names=[...new Set([key,...players.map(r=>r.name)].filter(Boolean))];
    const goal=kind==="end"?0:duration*(e.hr?.696:.48);
    const s={kind,t:0,e,duration,goal,slow:0,density:1,score,winner,names,draw,compact,lost,night,close:Math.abs(score.home-score.away)===1,
      bay,park:bay?{}:(backgrounds[night]??=stadium(night)),mvp:options.mvp||gameMvpResult,cues:[],options};
    s.bursts=plan(s,options);
    function add(time,id,opts){s.cues.push({time,id,opts})}
    if(kind==="opening"){
      add(0,"lift");add(.28,"clap",{vol:.62});add(bay?3.56:1.8,"call_playball");add(bay?3.01:1.96,"stamp");
    }else if(kind==="mvp"){
      add(0,"lift");add(.28,"shine");add(.54,"clap");
    }else if(kind!=="flower"){
      if(kind==="end")add(0,"call_gameset");
      if(!draw&&!compact){
        add(.02,"cheer",{vol:lost?.55:1,fade:.59});add(.115,"stamp");add(.36,"lift");
        if(e.walkoff||e.slam)add(duration*.44,"cheer",{rate:1.04,vol:.76,fade:.52});
      }
      add(.39,"clap",{vol:compact?.62:.92});
      if(kind!=="end"){
        for(let j=1;j<=4;j++)if(e.hr||j===4)add(runStart+(goal-runStart)*j/4,"base",{vol:j===4?1.13:.76});
        add(goal,"clap");
      }
    }
    for(const b of s.bursts){
      add(b.start-.47,"launch",{pan:(b.x-640)/1210});
      add(b.start+.118,"boom",{vol:b.type===5?.92:.62,pan:(b.x-640)/1200});
      if(b.willow||b.type===3)add(b.start+.26,"crackle",{vol:.79});
      if(b.type===5)add(b.start+.18,"firework",{vol:.53,length:1.18,fade:.43});
    }
    scene=s;layer.hidden=false;pad();clearMatchInput();
    render(s);sequence(s);
  }
  function sequence(s){
    for(const c of s.cues)if(!c.fired&&s.t>=c.time){
      c.fired=true;
      if(audio.enabled.has(c.id))play(c.id,c.opts);
    }
  }
  function finish(skip=false){
    if(!scene)return;
    const s=scene;
    if(skip)audio.stop();
    scene=null;
    if(lab){lab.done(s);if(scene)return}
    else if(s.kind==="end"&&!skip&&gameMvpResult)return start("mvp");
    else if(s.kind==="end"||s.kind==="mvp")matchReport?.open();
    else if(s.kind==="walkoff"&&skip)skipEnd=true;
    layer.hidden=true;
    matchEvents.clearCue();hitEffect.active=false;
    clearMatchInput();
  }
  function tick(ms){
    if(!scene||gameClock.suspended||document.hidden)return;
    pad(a=>{
      if(a==="ok")finish(true);
      if(a==="pause"&&matchInProgress())suspendMatch();
    });
    if(!scene||gameClock.suspended)return;
    if(lab?.hold)return;
    const s=scene;
    s.slow=clamp(s.slow+(ms>37?1:-2),0,18);
    s.density=s.slow>=16?3:s.slow>=8?2:1;
    s.t+=Math.min(100,ms)/1000*(lab?.speed||1);
    if(s.t>=s.duration)return finish();
    sequence(s);render(s);
  }
  function reset(){
    scene=null;skipEnd=false;layer.hidden=true;matchReport?.hide();
    audio.pause(false);
  }
  function impact(c,event,age,frame=null){
    if(!event||age<0||age>255)return;
    const strong=event.id==="perfect"?2:event.id==="hard"?1:0;
    const factor=(prefs.gentle?.63:1)*(prefs.style==="シンプル"?.78:1);
    const scale=[.45,.76,1][strong]*factor;
    c.save();
    if(frame&&age<77){c.globalAlpha=unit((77-age)/36);c.drawImage(frame,0,0);c.globalAlpha=1}
    c.translate(event.x,event.y);c.scale(scale,scale);c.globalCompositeOperation="lighter";
    const color=strong?"#ffbd21":"#d5efff";
    if(strong&&age<234){
      const a=event.direction||{x:0,y:-1};
      c.save();c.rotate(Math.atan2(a.y,a.x));c.globalAlpha=unit((232-age)/228)*.79;
      poly(c,[[0,-8],[40+age*.71,0],[0,8]],color);
      if(event.crisp>=.64 && age<112){
        c.globalAlpha=event.crisp*factor*(1-age/112);
        const x=age*.74;
        poly(c,[[x-12,-3],[x+52,0],[x-12,3]],white);
        star(c,0,0,16+event.crisp*8,white);
      }
      c.restore();
    }
    if(age<119){
      c.globalAlpha=unit(1-age/128)*factor;
      for(let i=0;i<5+strong*5;i++){
        c.rotate(tau/(5+strong*5));
        const r=22+age*.48;
        poly(c,[[r,3],[r+rand(i)*54+18,0],[r,-3]],i%2?white:color);
      }
      if(strong){c.strokeStyle="#ffd256";c.lineWidth=5*(1-age/120);c.beginPath();c.arc(0,0,18+age*.72,0,tau);c.stroke()}
    }
    c.globalAlpha=unit((195-age)/128);
    for(let i=0;i<4+strong*4;i++){
      const angle=i*2.39,r=23+age*(.2+rand(i)*.42);
      star(c,Math.sin(angle)*r,Math.cos(angle)*r,4+rand(i)*9,i%2?color:white);
    }
    c.globalAlpha=1;
    lightAt(c,0,0,64,color,unit((58-age)/40)*factor);
    lightAt(c,0,0,44,"#fffdf0",unit((60-age)/28));
    c.restore();
  }
  function live(){
    if(pauseMenuState.active||!matchInProgress())return;
    const event=matchEvents.impact;
    if(event)impact(ctx,event,gameNow()-event.at,matchEvents.savedFrame);
    const cue=matchEvents.banner(gameNow()),e=matchEvents.last;
    if(!cue||!e||ball.active||gamePhase==="defense"||pendingPitch||gameNow()-cue.at>890)return;
    const k=e.type==="strikeout",walk=e.type==="walk";
    if(!k&&!walk&&!e.runs&&e.level<3)return;
    const age=(gameNow()-cue.at)*.001;
    ctx.save();ctx.globalAlpha=unit((.89-age)*6);
    const pose=(team,x,action,runner,dir=0)=>FieldMotion.render(ctx,{team,x,y:291,height:94,action,dir,runner,seed:3,show:true,
      time:age,stride:age*2.1,worldHeight:94,speed:230,cheer:e.level>2?1:.71,moving:action==="sprint",phase:0});
    pose(other(e.team),475,k||cue.defense?"celebrate":"bow",false);
    pose(e.team,794+(walk?age*130:0),walk?"sprint":k||cue.defense?"bow":"celebrate",true,walk?6:1);
    ctx.restore();
  }
  layer.addEventListener("click",e=>{e.stopPropagation();if(!gameClock.suspended)finish(true)});
  window.addEventListener("keydown",e=>{
    if(matchReport?.active)return matchReport.key(e);
    if(gameClock.suspended||!scene)return;
    e.stopImmediatePropagation();
    if(e.code!=="Tab")e.preventDefault();
    if(e.repeat)return;
    if(scene){
      if(e.code==="Escape"&&matchInProgress())suspendMatch();
      else if(["Space","Enter","Escape"].includes(e.code))finish(true);
    }
  },true);
  document.addEventListener("visibilitychange",()=>{
    if(gamePhase==="gameover"||gamePhase==="menu"){
      audio.pause(document.hidden);
      if(document.hidden)pauseAllBgm();else updateCurrentBgm(true);
    }
  });
  return {start,reset,live,tick,impact,player,finish,stats,pad,kinds,render,layer,
    get scene(){return scene},get active(){return !!scene},set lab(v){lab=v}};
})();
