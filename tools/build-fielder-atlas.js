"use strict";

// Optional art build. Run with Node + Playwright, e.g. node tools/build-fielder-atlas.js [chrome.exe].
// All clip paths and pivots use the source's 512 px artboard. Never write into the source directory.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const assets = path.join(__dirname, "..", "assets");
const source = path.join(assets, "fielder_ready_codex");
const metadata = JSON.parse(fs.readFileSync(path.join(source, "fielder_ready.json"), "utf8"));

async function paint({ sheet, frames, red }) {
  const raw = new Image();
  raw.src = sheet;
  await raw.decode();
  const atlas = document.createElement("canvas");
  atlas.width = 2048;
  atlas.height = 2496;
  const g = atlas.getContext("2d", {willReadFrequently: true});
  g.lineJoin = g.lineCap = "round";
  const ink = "#07071a";
  function fill(d, color, outline = ink, width = 5) {
    const p = typeof d === "string" ? new Path2D(d) : d;
    g.fillStyle = color;
    g.fill(p);
    if (outline) { g.strokeStyle = outline; g.lineWidth = width; g.stroke(p); }
  }
  function line(d, color, width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke(new Path2D(d));
  }
  function oval(x,y,w,h,color,outline = null,angle=0) {
    const p = new Path2D();
    p.ellipse(x,y,w,h,angle,0,Math.PI*2);
    fill(p,color,outline);
  }
  function shade(x1,y1,x2,y2,...colors) {
    const grad = g.createLinearGradient(x1,y1,x2,y2);
    colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c));
    return grad;
  }
  function part(i, x, y, clip = null) {
    const f = frames[i];
    g.save();
    g.translate(x,y);
    if (clip) g.clip(new Path2D(clip));
    g.drawImage(raw, f.x, f.y, 512,512,0,0,512,512);
    g.restore();
  }
  // Neck cuts skirt the hair and chin. Each view keeps its own visor and gaze.
  const heads = [
    [247,278,"M84 5H420V242H326L314 254Q245 304 177 254L129 271H84Z"],
    [228,279,"M69 7H400V244L352 245L319 247Q278 285 204 278Q147 274 113 234H69Z"],
    [239,260,"M64 8H425V228L352 234Q318 225 280 244L264 256L248 254Q190 278 156 229H64Z"],
    [242,254,"M63 4H416V221L352 243L309 243Q252 240 218 244L185 257H63Z"],
    [269,254,"M97 5H410V244L335 245L300 254L290 248L262 256L240 247L193 248H97Z"],
    [273,247,"M79 4H432V246H309L292 238L229 237L207 241L158 231H79Z"],
    [268,254,"M72 5H451V258H285L258 241L226 238L193 236L161 255H72Z"],
    [273,269,"M94 3H443V244L394 259L335 270Q248 280 194 239L134 236H94Z"]
  ];
  // Crown centres, visible ear guards and visor profiles in source coordinates.
  const helmets = [
    [246,153,122,145,350,"M130 162Q244 72 363 161Q373 190 338 179Q248 145 155 181Q123 189 130 162Z"],
    [240,150,122,134,316,"M127 141Q171 90 313 164Q291 198 216 168Q147 135 103 183Q74 165 127 141Z"],
    [272,150,118,282,0,"M166 111Q207 116 248 143Q173 177 115 155Q69 131 166 111Z"],
    [255,154,122,185,0,"M154 111Q155 151 196 158Q128 177 104 156Q81 133 154 111Z"],
    [270,158,120,171,369,null],
    [255,158,119,0,329,"M363 106Q442 112 418 146Q403 163 322 158Q358 145 363 106Z"],
    [222,146,116,0,225,"M331 100Q436 126 401 145Q337 180 260 146Q296 132 331 100Z"],
    [249,151,126,185,373,"M183 151Q303 83 382 141Q420 170 388 180Q358 139 268 165Q212 189 183 151Z"]
  ];
  function helmet(i) {
    const [x,y,w,l,r,visor] = helmets[i];
    const grad = g.createRadialGradient(-47,-91,7,4,-60,141);
    ["#6979bb","#344883","#182961","#0a1135"].forEach((c,j)=>grad.addColorStop(j/3,c));
    g.save(); g.translate(x,y);
    g.transform(w/117,i===1||i===2||i===3?.12:i===5||i===6||i===7?-.11:0,0,1,0,0);
    const crown = i===0||i===1||i===7
      ? "M-119 4C-144 -182 132 -185 119 3L108 23Q0 -46 -110 18Z"
      : "M-119 4C-144 -182 132 -185 119 3Q118 25 107 26Q-6 43 -109 21Q-116 18 -119 4Z";
    fill(crown,grad);
    fill("M-113 7C-125 -99 -29 -149 51 -113C-44 -127 -98 -62 -105 7Z","#a2c0ff99",null);
    oval(-55,-91,27,13,"#d6e8ffad",null,-.45);
    oval(-24,-102,7,4,"#fff9");
    line("M67 -96Q114 -63 112 -14","#91adf990",5);
    const vent = i>=1 && i<=3 ? 61:-64;
    for(const dx of [-12,7]) oval(vent+dx,-27,5,11,"#080c27","#233771",-.23);
    g.restore();
    for (const ear of [l,r]) {
      if (!ear) continue;
      const small = (i===1 && ear===l)||(i===7 && ear===r)||i===4;
      g.save();g.translate(ear,y+9);g.scale(small ? .48 : 1,1);
      fill("M-25 -5Q-29 61 -2 67Q34 67 28 1",shade(-20,0,28,0,"#101736","#374876","#151f51"));
      oval(1,39,12,14,"#09112d","#52629b");
      oval(0,38,7,9,"#03051b");
      g.restore();
    }
    if (visor) {
      fill(visor,shade(0,110,0,178,"#6f7eb8","#314689","#0e183d"));
      g.save();g.clip(new Path2D(visor));g.translate(0,6);
      line(visor,"#b6ccff84",4);
      g.restore();
    }
  }

  for (const f of frames) {
    const i=f.index, x=f.x, y=f.y;
    part(i,x,y);
    const [cx,cy,mask]=heads[i];
    for(const runner of [false,true]) {
      g.save();
      g.translate(x+256-cx,1024+y/512*288+280-cy+(runner?576:0));
      part(i,0,0,mask);
      if (runner) helmet(i);
      g.restore();
    }
  }
  // The lower strip is one shared kit of cloth, cleats and leather. The
  // fabric extends under neighbouring joints at every angle.
  g.translate(0,2176);
  const shoes = [
    [0,130,449,"M81 487L85 429L119 414Q145 405 174 430L176 488Z"],
    [1,154,449,"M90 486V424L130 408L207 428L214 486Z"],
    [2,232,444,"M181 481V423L215 419L256 430L277 424L289 481Z"],
    [3,180,450,"M119 485V443L146 428L217 426L232 437V486Z"],
    [4,161,451,"M108 487L130 436L156 420L198 425L211 487Z"],
    [5,329,450,"M266 489L269 441Q297 404 342 422L390 427V489Z"],
    [6,169,448,"M109 487L110 433Q125 413 162 418L190 412L231 431L238 488Z"],
    [7,338,448,"M282 487L288 429L309 415Q348 440 394 440V487Z"]
  ];
  shoes.forEach(([i,x,y,mask],d)=>part(i,64+128*d-x,64-y,mask));
  part(0,1104-363,79-374,"M309 397Q299 374 324 343Q350 307 385 313L435 325V439L364 431L334 420Z");
  g.save();g.translate(1264,79);
  fill("M-36 35Q-58 -45 15 -52Q48 -41 42 -7L15 42Q-22 61 -36 35Z",
    shade(-52,-32,24,15,"#e99831","#c46315","#79300c"),"#321308",4);
  line("M-16 48Q20 26 24 -39","#622404",4);
  line("M-13 46Q26 17 27 -39","#ffa838",3);
  g.restore();
  part(3,1264-140,79-373,"M84 433V316H169L157 332Q155 347 191 361L175 373L151 420L145 430Z");
  g.save();g.translate(1400,79);
  oval(26,-1,11,17,"#ffc28d","#2f120b",.2);
  g.restore();
  part(0,1400-126,79-365,"M85 404V332L116 328Q148 320 167 353L162 377L141 375L126 398Z");
  // Closed grip, with thumb, knuckles and a short cuff for the uncovered hands.
  g.save();g.translate(1518,76);
  fill("M-33 5Q-35 -35 -1 -34Q33 -37 34 -9Q44 7 31 19Q27 33 14 32Q-5 42 -17 31Q-35 29 -33 5Z",
    shade(-13,-29,11,32,"#fff0ca","#ffc395","#eb8557"));
  line("M-27 -3Q-22 -16 -6 -14L11 -10Q21 -2 11 3L-3 4M-17 29L-18 19M-2 32L-3 22M14 30L14 19","#8d3b21",3);
  oval(-11,-23,10,4,"#fff5d1");g.restore();

  const cloth=()=>shade(-42,0,42,6,"#121836","#35478b","#202e6b","#121836");
  const white=()=>shade(-39,0,42,4,"#b7b5d2","#fffaff","#f0ebff","#a19bbd");
  const edge="#191632";
  for(let n=0;n<4;n++) {
    g.save();g.translate(64+128*n,201);
    if(n===0) {
      fill("M-36 -3C-31 -41 27 -49 37 -3L41 46Q1 66 -41 46Z",cloth());
      line("M-38 35Q0 53 38 35","#fd2533",9);
      line("M-28 28L-24 -6","#8fa0f175",5);
    } else if(n===1) {
      fill("M-29 2Q-22 -30 17 -21Q37 -15 29 10L22 66Q-2 75 -23 64Z",cloth());
      line("M-23 52Q0 63 23 53","#0d1036",4);
    } else {
      const thigh=n===2;
      fill(thigh?"M-44 0C-51 -55 34 -60 43 -6L36 66C34 103 -33 102 -37 64Z":
        "M-36 3Q-33 -31 0 -28Q42 -27 35 11L31 59Q-2 82 -32 59Z",white(),edge);
      fill(thigh?"M-34 -8Q-15 40 27 31Q13 50 -32 20Z":"M-28 17Q-1 37 18 20Q13 42 -27 33Z","#a59abd6b",null);
      line(thigh?"M-34 16L-28 54":"M-27 46Q-10 56 23 50","#fff",5);
    }
    g.restore();
  }
  for(const f of frames) {
    const h = Math.sin(-f.index*Math.PI/4), front=Math.cos(f.index*Math.PI/4);
    g.save();g.translate(608+192*f.index,257);
    g.scale(1-.15*Math.abs(h),1);
    fill("M-66 -4Q-1 -42 66 -4Q90 37 50 48Q0 37 -50 48Q-90 37 -66 -4Z",white(),edge);
    fill("M-67 -98C-86 -68 -55 -47 -65 -14Q-5 6 65 -14C55 -48 85 -67 67 -99Q0 -131 -67 -98Z",
      shade(-70,-79,58,-18,"#304180","#19255a","#10163f"));
    if(front>-.1) {
      g.save();g.translate(44*h,0);g.scale(.55+.45*front,1);
      line("M-35 -98Q-35 -74 -11 -59V-12M35 -98Q35 -74 11 -59V-12","#ff263a",7);
      for(const y of [-51,-29]) oval(0,y,3,4,"#5a6eb1",ink);
      g.restore();
    }
    line("M-57 -31Q-8 -21 43 -30","#0a103577",6);
    fill("M-64 -16Q0 0 64 -16L65 2Q0 17 -65 2Z",cloth(),ink,4);
    for (const x of [-47,47]) fill("M"+(x-5)+" -12h11v21h-11Z","#fbf9ff",edge,3);
    if(front>.1){g.translate(h*48,0);fill("M-13 -6h26v14h-26Z","#101633","#dfd9f7",4);}
    g.restore();
  }
  if(red) {
    // Match duel-motion's blue fabric ramp. Keep skin, whites, ink and leather.
    const im=g.getImageData(0,0,atlas.width,atlas.height),p=im.data;
    const unit=n=>Math.min(1,Math.max(0,n));
    for(let i=0;i<p.length;i+=4) {
      const r=p[i],v=p[i+1],b=p[i+2],c=b-Math.max(r,v);
      if(p[i+3]<10||c<9||r>160||b<28||b<r*1.27) continue;
      const a=unit((c-9)/16)*unit((b-28)/20)*unit((160-r)/36);
      p[i]=r+(b*1.38+7-r)*a;
      p[i+1]=v+(r*.85-v)*a;
      p[i+2]=b+(v+c*.12-b)*a;
    }
    g.putImageData(im,0,0);
  }
  const packed = document.createElement("canvas");
  packed.width=1280;packed.height=1560;
  const c=packed.getContext("2d");
  c.imageSmoothingQuality="high";
  c.drawImage(atlas,0,0,1280,1560);
  return packed.toDataURL().split(",")[1];
}

(async()=>{
  const executablePath = process.argv[2] || (process.platform==="win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined);
  const browser = await chromium.launch({executablePath,headless:true});
  try {
    const page=await browser.newPage();
    const sheet="data:image/png;base64,"+fs.readFileSync(path.join(source,metadata.sheet)).toString("base64");
    for(const team of ["away","home"]) {
      const data=await page.evaluate(paint,{sheet,frames:metadata.frames,red:team==="home"});
      const dir=path.join(assets,"field-motion");
      fs.mkdirSync(dir,{recursive:true});
      fs.writeFileSync(path.join(dir,team+".png"),Buffer.from(data,"base64"));
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
