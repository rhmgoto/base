"use strict";
const {out,fs,dir,path,assert}=require("./engine");
const sum=(a,k)=>a.reduce((s,x)=>s+(x[k]||0),0);
const ratio=(x,y,f=1)=>y?+(f*x/y).toFixed(4):"";
const avg=(a,k)=>ratio(sum(a,k),a.length);
function read(stage,n){
  const list=fs.readdirSync(dir).filter(f=>f.startsWith(stage+"-")&&f.endsWith(".jsonl"))
    .flatMap(f=>fs.readFileSync(path.join(dir,f),"utf8").trim().split(/\r?\n/).filter(Boolean).map(JSON.parse));
  if(n)assert.equal(list.length,n,stage);
  return list;
}
function csv(name,rows){
  const keys=Object.keys(rows[0]);
  fs.writeFileSync(path.join(out,name+".csv"),[keys,...rows.map(r=>keys.map(k=>r[k]))].join("\n")+"\n");
  console.log(name,rows.length);
}
function group(a,key){
  const groups=new Map();
  for(const x of a){const k=key(x);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}
  return groups.values();
}
function pitches(o){
  const p=sum(o,"p"),r=k=>ratio(sum(o,k),p,100);
  return {p,slow:r("slow"),normal:r("normal"),fast:r("fast"),special:r("special"),strike:r("record"),
    normalStrike:ratio(sum(o,"normalK"),sum(o,"normal"),100),center:r("middle"),inside:r("inside"),
    outside:r("outside"),bait:r("bait"),fastCenter:ratio(sum(o,"fastMid"),sum(o,"fast"),100),kmh:ratio(sum(o,"kmh"),p)};
}
function offense(o){
  const ab=sum(o,"atBats"),pa=sum(o,"plateAppearances"),hits=sum(o,"hits"),hr=sum(o,"homeRuns");
  return {pa,ab,avg:ratio(hits,ab),slg:ratio(hits+sum(o,"doubles")+2*sum(o,"triples")+3*hr,ab),
    hr,bb:ratio(sum(o,"walks"),pa,100),k:ratio(sum(o,"strikeouts"),pa,100),runs:avg(o,"r")};
}
function games(){
  const all=[],counts=[],raw=[],mix=[];
  for(const stage of ["A","B","C","D0","D1","D","direct","nine"]){
    const a=read(stage,["A","D"].includes(stage)?500:stage==="direct"?120:stage==="nine"?30:200).sort((x,y)=>x.a-y.a||x.i-y.i);
    for(const x of a)raw.push({stage,a:x.a,z:x.z,i:x.i,seed:x.seed,club:x.club,first:x.i%2?"home":"away",seconds:x.seconds,
      runs:x.away.r,against:x.home.r,throws:x.home.p,slow:x.home.slow||0,normal:x.home.normal||0,fast:x.home.fast||0,special:x.home.special||0});
    for(const b of group(a,r=>r.a+'-'+r.z)){
      assert.equal(b.length,new Set(b.map(x=>x.i)).size);
      const identity={stage,lv:b[0].a,opp:b[0].z},o=b.map(x=>x.home),bat=b.map(x=>x.away);
      const wins=b.filter(x=>x.away.r>x.home.r).length,draw=b.filter(x=>x.away.r===x.home.r).length;
      const against=offense(o),atBat=offense(bat);
      for(const type of ["slow","normal","fast","special"]){
        const list=o.map(r=>r.byType[type]||{}),sw=sum(list,"sw"),ab=sum(list,"ab");
        mix.push({...identity,type,n:sum(list,"n"),sw,ab,avg:ratio(sum(list,"hits"),ab),slg:ratio(sum(list,"tb"),ab),
          hr:ratio(sum(list,"hr"),ab,100),miss:ratio(sum(list,"miss"),sw,100),foul:ratio(sum(list,"foul"),sw,100)});
      }
      all.push({...identity,n:b.length,wins,draw,win:ratio(wins,b.length,100),...pitches(o),
        crossings:sum(o,"plate"),actualCenter:ratio(sum(o,"mid"),sum(o,"plate"),100),
        actualInside:ratio(sum(o,"in"),sum(o,"plate"),100),actualOutside:ratio(sum(o,"plate")-sum(o,"mid")-sum(o,"in"),sum(o,"plate"),100),
        first:ratio(sum(o,"firstK"),sum(o,"first"),100),perGame:avg(o,"p"),
        bend:ratio(sum(o,"bend"),sum(o,"p"),100),accel:ratio(sum(o,"accel"),sum(o,"p"),100),
        brake:ratio(sum(o,"brake"),sum(o,"p"),100),stamina:avg(o,"cost"),changes:avg(bat,"changes"),
        ...atBat,against:against.runs,oppAvg:against.avg,oppSlg:against.slg,oppHr:against.hr,oppBB:against.bb,oppK:against.k,seconds:avg(b,"seconds")});
      for(let balls=0;balls<=3;balls++)for(let strikes=0;strikes<=2;strikes++){
        counts.push({...identity,balls,strikes,...pitches(o.map(x=>x.counts[balls+"-"+strikes]||{}))});
      }
    }
  }
  csv("series",all);csv("by-type",mix);csv("counts",counts);csv("games",raw);
}
function hitting(){
  const rows=[];
  for(const stage of ["A","D"]){
    const a=read("hit_"+stage,80*(stage==="D"?210:70));
    for(const bin of group(a,x=>[x.group,x.name,x.lv].join("/"))){
      for(const b of bin[0].group==="single"?[bin,...group(bin,x=>x.x)]:[bin]){
        const {lv,group:mode,name}=b[0],sw=b.filter(x=>x.sw),ab=b.filter(x=>x.result&&!["hbp","walk","sacrificeFly","sacrificeBunt"].includes(x.result));
        const bases=ab.map(x=>["single","double","triple","homer"].indexOf(x.result)+1);
        const fair=ab.filter(x=>x.exit),rate=f=>ratio(sw.filter(f).length,sw.length,100);
        rows.push({stage,lv,mode,name,x:b.length>80?"all":b[0].x,n:b.length,sw:sw.length,ab:ab.length,
          avg:ratio(bases.filter(Boolean).length,ab.length),slg:ratio(bases.reduce((a,b)=>a+b,0),ab.length),hr:ratio(bases.filter(x=>x===4).length,ab.length,100),
          miss:rate(x=>x.miss),contact:rate(x=>!x.miss),foul:rate(x=>x.kind==="foul"),core:rate(x=>x.region==="core"),
          perfect:rate(x=>x.rank==="PERFECT!"),great:rate(x=>["GREAT!","PERFECT!"].includes(x.rank)),
          fair:fair.length,exit:avg(fair,"exit"),hard:ratio(fair.filter(x=>x.exit>=150).length,fair.length,100),
          timing:avg(sw,"t"),mae:ratio(sw.reduce((a,x)=>a+Math.abs(x.t),0),sw.length),early:rate(x=>x.t< -12),late:rate(x=>x.t>12),
          guess:avg(b,"guess"),observed:avg(b,"v"),surprise:avg(b,"surprise")});
      }
    }
  }
  csv("hitting",rows);
}
if(process.argv[2]!=="hit")games();
if(process.argv[2]!=="games")hitting();
