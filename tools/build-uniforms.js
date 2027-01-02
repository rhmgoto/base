"use strict";

// node tools/build-uniforms.js [dodgers ...]   (Node.js + sharp)
// 画素の分類は原画ごとに一度だけ行う。原画とアルファは書き換えない。
const sharp=require("sharp"), fs=require("node:fs"), path=require("node:path");
const {palette,styles,motifs,facets,extra}=require("../uniforms");
const masks=require("./uniform-masks");
const assets=path.resolve(__dirname,"../assets"), out=path.join(assets,"uniforms");
const source=name=>sharp(path.join(assets,name+".png")).ensureAlpha();
const raw=(width,height)=>({width,height,channels:4});
const clamp=n=>Math.min(1,Math.max(n,0));
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const svg=(w,h,content)=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${content}</svg>`);
const cloth=1,cap=2,pants=3,shoes=4,sleeve=5,keep=6,sock=7,belt=8,
  piping=9,sidePanel=10,shoeTrim=11,toe=12;
function rectangle(x,y,w,h){return "M"+x+" "+y+"h"+w+"v"+h+"h-"+w+"Z"}
function pose(m){
  const area=(d,n)=>d?`<path d="${d}" fill="rgb(${n},0,0)"/>`:"";
  const end="V1100H0Z";
  return area(rectangle(0,0,1900,1100),cloth)+area(rectangle(0,0,1900,m.cap),cap)+
    area(m.belt+end,pants)+area(m.feet+end,shoes)+area(m.toe,toe)+area(m.arm,sleeve)+area(m.protect,keep);
}
function mark(p,[x,y,size,angle=0,aspect=1]){
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size/48*aspect} ${size/48})" stroke-linejoin="round">
    <path d="${motifs[p.mark]}" transform="translate(0 2)" stroke="#10102a" stroke-width="4" opacity=".6"/>
    <path d="${motifs[p.mark]}" stroke="white" stroke-width="${p.mark==="J"?5:1}" fill="${p.thread}" fill-rule="evenodd" paint-order="stroke"/>
    ${p.mark==="star"?facets.map(([color,d])=>`<path fill="${color}" d="${d}"/>`).join(""):""}</g>`;
}
async function sheet(kind){
  const field=kind==="field", packed=kind==="extra";
  const width=packed?1740:field?1280:1536,height=packed?2436:field?1560:1024;
  const cells=[],badges=[];
  let original;
  if(packed){
    original=Buffer.alloc(width*height*4);
    for(const [name,[file,x,y,w,h,left,top]] of Object.entries(extra)){
      const img=source(file), meta=await img.metadata();
      const crop=await img.extract({left:x,top:y,width:w,height:h}).raw().toBuffer();
      for(let row=0;row<h;row++)crop.copy(original,4*((row+top)*width+left),4*row*w,4*(row+1)*w);
      const mask=masks.extra[name];
      const scale=mask.width?meta.width/mask.width:1;
      cells.push({left,top,w,h,mask,scale,x:mask.width?x:0,y:mask.width?y:0});
    }
  }else{
    const name={pitch:"pitcher_codex/pitcher_6",bat:"batter_swing_codex/batter_swing_6",field:"field-motion/away"}[kind];
    original=await source(name).raw().toBuffer();
    const w=field?320:512,cols=field?4:3;
    masks[kind].forEach((mask,i)=>cells.push({left:i%cols*w,top:Math.floor(i/cols)*w,w,h:w,mask,scale:w/512,x:0,y:0}));
  }
  // 原画の守備待機、分割した頭とヘルメット。背面の5方向には刺繍を出さない。
  if(field){
    for(const [row,head] of [[0,0],[1024,1],[1600,2]]){
      for(const [i,x,y,s,a,r] of [[0,246,head===2?86:93,70,0,1],[1,199,94,58,10,.76],[7,292,95,58,-10,.76]]){
        const shift=head?(i===0?9:i===1?28:-17):0;
        badges.push([(i%4*512+x+shift)*.625,(row+Math.floor(i/4)*(head?288:512)+y)*.625,s*.625,a,r]);
      }
    }
    cells.push({left:0,top:640,w:1280,h:920,scale:.625,x:0,y:640,parts:true,mask:{}});
  }
  const len=width*height;
  const material=new Uint8Array(len),dark=new Float32Array(len),mix=new Float32Array(len),
    pin=new Float32Array(len),edge=new Float32Array(len);
  for(const cell of cells){
    const {left,top,w,h,mask:m,scale,x:px,y:py,parts}=cell;
    const transform=`translate(${-px} ${-py}) scale(${scale})`;
    const map=parts?null:await sharp(svg(w,h,`<g transform="${transform}" shape-rendering="crispEdges">${pose(m)}</g>`)).raw().toBuffer();
    const lines=await sharp(svg(w,h,`<g transform="${transform}" fill="none" stroke-width="${m.width?2.1:4.2}">
      <path d="${m.cuff||""}" stroke="red"/><path d="${m.seam||""}" stroke="lime"/>
      </g>`)).raw().toBuffer();
    for(let row=0;row<h;row++)for(let col=0;col<w;col++){
      const j=(top+row)*width+left+col,i=j*4,u=(row*w+col)*4;
      const r=original[i],g=original[i+1],b=original[i+2];
      if(!original[i+3])continue;
      const x=(col+px)/scale,y=(row+py)/scale;
      let region=parts?cap:map[u];
      if(parts && y>=2176){
        const v=y-2176;
        region=v<136?(x<1024?shoes:keep):x<128?cloth:x<256?sleeve:x<512?(x>384&&v>244?sock:pants):
          v>267?pants:v>247?belt:cloth;
      }
      if(region===keep)continue;
      const blue=b-Math.max(r,g),l=(r+g*2+b)/4;
      const bright=r>85&&b>85&&b>=r-6&&g>=r-35;
      const warm=r>52 && r>g*2.25 && (b>g*.8||r>g*3.3) && b<r*1.15 && (!packed||y>=m.cap+3);
      const solid=clamp((blue-5)/13)*clamp((b-22)/24);
      let strength=solid;
      const isLine=region===cloth||region===sleeve;
      // 白い脇パネルも上着扱い。白手袋、バット、グローブ、ボールは対象外。
      const panel=region===cloth&&bright&&!field&&(
        kind==="pitch"?y>208&&y<276&&x>164&&x<310:
        kind==="bat"?x<329&&x>155&&y>=(top?219:left===512?222:246):
        m.width?y>=(m.width===570?118:117)&&!(x>295&&x<421&&y<120):y>355&&x>80&&x<270);
      if(warm&&isLine){
        region=piping;strength=clamp((r-g-9)/38);
      }else if(region===pants||region===sock){
        if(!bright){
          if(!solid)continue;
          region=belt;
        }else strength=clamp((l-78)/64);
      }else if(panel){
        region=sidePanel;strength=clamp((l-90)/60);
      }else if(bright&&region===shoes&&g>155&&b>=r-2){
        region=shoeTrim;strength=clamp((l-112)/60);
      }else if((kind==="bat"||packed)&&r>110&&region!==cap)continue;
      if(strength===0)continue;
      material[j]=region;mix[j]=strength;
      dark[j]=region===piping ? .65+r/490 : bright&&region!==cap?l/239:(l-8)/41;
      const spacing=field?24:packed?(m.width?7.5:23):14;
      let offset=x-(m.tilt||0)*y+Math.sin(y/26+x/58)*1.45;
      if(region===pants&&m.legs){
        const [split,hip,knee,ankle,thigh,calf,farThigh,farCalf]=m.legs;
        const a=clamp((y-hip)/(knee-hip)),b=clamp((y-knee)/(ankle-knee));
        offset=x-a*(x<split?thigh:farThigh)-b*(x<split?calf:farCalf)+Math.sin(y/16);
      }
      const distance=Math.abs(offset-Math.round(offset/spacing)*spacing);
      pin[j]=clamp(1.25-distance/(spacing*.082))*(field ? .52 : .83);
      if(lines[u+3])edge[j]=(lines[u+1]?1:-1)*lines[u+3]/255;
      if(parts&&y>2320){
        if(x<128&&Math.abs(y-2403+((x-64)/14)**2)<3.5)edge[j]=-1;
        if((x>256&&x<512)&&Math.abs(x%128-42)<3)edge[j]=1;
      }
    }
  }
  return async function paint(p){
    const data=Buffer.from(original);
    const jersey=rgb(p.jersey),trim=rgb(p.trim),ink=rgb("#162253"),white=rgb("#f9faff");
    const colors=[null,jersey,rgb(p.cap),rgb(p.pants),rgb(p.shoe),rgb(p.under),null,rgb(p.socks),
      rgb(p.cap),trim,jersey,(p.id==="tigers"||p.id==="dendos"||p.id==="allstar")?trim:white,
      p.id==="dodgers"?white:rgb(p.shoe)];
    const seam=p.seam?rgb(p.seam):null,pipe=rgb(p.pipe);
    for(let j=0;j<len;j++){
      const mat=material[j];if(!mat)continue;
      const i=j*4, y=Math.floor(j/width);
      const t=dark[j];
      const front=kind==="extra"?(y<820&&j%width<375?y>274&&Math.abs(j%width-174)<24:false):
        kind==="pitch"?(y%512>230):kind==="bat"?y%512>242:field&&y>1440&&j%width>320;
      let color=mat===piping&&front?pipe:colors[mat], accent, amount=0;
      if(mat===cloth||mat===sidePanel||mat===pants){
        if(p.stripes){accent=ink;amount=pin[j]}
        if(edge[j]>0&&seam){accent=seam;amount=edge[j]}
        if(edge[j]<0&&p.double){accent=trim;amount=-edge[j]}
      }
      const pale=color[0]>235&&color[1]>235;
      const fromWhite=mat===pants||mat===sidePanel||mat===shoeTrim||mat===sock;
      const value=fromWhite?clamp(1+(t-1)*2.55):clamp(.12+.88*t);
      const light=fromWhite?Math.max(0,t-.94)*.66:Math.max(0,t-1)*.135;
      for(let k=0;k<3;k++){
        let v=color[k];
        if(pale)v=fromWhite?data[i+k]:v*(.57+.41*clamp(t*.95)+.06*clamp(t-1))+(k===2?10:0);
        else v=v*value+(255-v)*light;
        if(amount)v+=amount*(accent[k]*(.76+.24*value)-v);
        data[i+k]=Math.round(Math.max(0,Math.min(255,data[i+k]+mix[j]*(v-data[i+k]))));
      }
    }
    const stamps=badges.map(pt=>mark(p,pt));
    if(p.id==="allstar")stamps.push(`<path d="${masks.visor[kind]}" stroke="${p.trim}" stroke-width="${packed?6:field?4:3.5}" stroke-linecap="round" fill="none"/>`);
    if(p.id==="allstar"&&field){
      stamps.push(mark(p,[173,181,16]),mark(p,[402,1483,17]));
    }
    if(p.id==="allstar"&&packed)stamps.push(mark(p,masks.extra.waiting.chest));
    let output=sharp(data,{raw:raw(width,height)});
    if(stamps.length)output=output.composite([{input:svg(width,height,stamps.join("")),blend:"atop"}]);
    await output.webp({lossless:true,effort:3}).toFile(path.join(out,p.key+"-"+kind+".webp"));
  };
}
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const list=process.argv.slice(2);
  const kits=(list.length?list:Object.keys(styles)).flatMap(id=>[palette(id),palette(id,true)]);
  for(const kind of ["pitch","bat","field","extra"]){
    const paint=await sheet(kind);
    for(let i=0;i<kits.length;i+=2)await Promise.all(kits.slice(i,i+2).map(paint));
    console.log(kind,kits.length);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
