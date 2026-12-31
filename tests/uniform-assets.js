"use strict";

// Offline quality checks for regenerated kits (Node.js + sharp).
const assert=require("node:assert/strict");
const path=require("node:path");
const sharp=require("sharp");
const {styles,palette,extra}=require("../uniforms");
const root=path.join(__dirname,"../assets");
const original=name=>sharp(path.join(root,name+".png")).ensureAlpha();
const names={pitch:"pitcher_codex/pitcher_6",bat:"batter_swing_codex/batter_swing_6",field:"field-motion/away"};
// Face, hands, mitt, ball, bat, belt. The field sheet is a scaled source.
const samples={
  pitch:[[255,148],[246,212],[706,176],[1167,202],[1352,885]],
  bat:[[276,170],[215,226],[162,72],[440,744],[1082,750]],
  field:[[154,131],[212,238],[895,1407],[678,1407]],
  extra:[[55,538],[175,181],[175,429],[311,517],[120,2098],[211,2061]]
};
async function raw(kind){
  if(names[kind])return original(names[kind]).raw().toBuffer({resolveWithObject:true});
  const width=1740,height=2436,data=Buffer.alloc(width*height*4);
  for(const [file,x,y,w,h,l,t] of Object.values(extra)){
    const img=await original(file).extract({left:x,top:y,width:w,height:h}).raw().toBuffer();
    for(let i=0;i<h;i++)img.copy(data,4*((i+t)*width+l),4*i*w,4*(i+1)*w);
  }
  return {info:{width,height},data};
}
(async()=>{
  for(const kind of ["pitch","bat","field","extra"]){
    const {data:source,info:{width,height}}=await raw(kind);
    for(const id of Object.keys(styles))for(const alt of [false,true]){
      const file=palette(id,alt).key+"-"+kind+".webp";
      const {info,data}=await sharp(path.join(root,"uniforms",file)).raw().toBuffer({resolveWithObject:true});
      assert.deepEqual([info.width,info.height,info.channels],[width,height,4],file);
      for(let i=3;i<data.length;i+=4)if(data[i]!==source[i])assert.fail(file+" alpha at pixel "+(i-3)/4);
      for(const [x,y] of samples[kind]){
        const i=4*(y*width+x);
        assert(source[i+3]>128,file+" empty landmark "+[x,y]);
        for(let c=0;c<3;c++)assert(Math.abs(source[i+c]-data[i+c])<=1,file+" color at "+[x,y]);
      }
    }
    console.log(kind,"10 kits, original alpha and landmarks OK");
  }
})().catch(e=>{console.error(e);process.exitCode=1});
