"use strict";
const {dir,fs,path}=require("./engine");
function games(label){
  return fs.readdirSync(dir).filter(f=>f.startsWith(label+"-")&&f.endsWith(".jsonl")).flatMap(f=>
    fs.readFileSync(path.join(dir,f),"utf8").trim().split("\n").filter(Boolean).map(x=>JSON.parse(x))).sort((a,b)=>a.i-b.i);
}
const sum=(list,key)=>list.reduce((a,r)=>a+(r[key]||0),0);
const ratio=(x,n,k=100)=>n?+(x*k/n).toFixed(k===1?3:2):0;
function series(label){
  const map={};
  for(const r of games(label))(map[r.a+"v"+r.z]??=[]).push(r);
  return Object.keys(map).sort().map(id=>{
    const rows=map[id],a=rows.map(r=>r.away),b=rows.map(r=>r.home),n=a.length;
    const H=k=>sum(a,k),P=k=>sum(b,k);
    const ab=H("atBats"),pa=H("plateAppearances"),sw=H("sw"),m=P("first"),p=P("p");
    const wins=rows.filter(r=>r.away.r>r.home.r).length,draw=rows.filter(r=>r.away.r===r.home.r).length;
    return {label,id,n,wins,draw,win:ratio(wins,n),split:ratio(wins+draw/2,n),R:ratio(H("r"),n,1),RA:ratio(P("r"),n,1),
      ab,avg:ratio(H("hits"),ab,1),slg:ratio(H("hits")+H("doubles")+2*H("triples")+3*H("homeRuns"),ab,1),
      hr:H("homeRuns"),pa,sw,miss:ratio(H("miss"),sw),K:ratio(H("strikeouts"),pa),called:ratio(H("called"),pa),calledK:ratio(H("called"),H("strikeouts")),
      perfect:ratio(H("perfect"),sw),great:ratio(H("great"),sw),foul:ratio(H("foul"),sw),
      p,per:ratio(p,m,1),half:ratio(p,P("innings"),1),firstK:ratio(P("firstK"),m),firstBall:ratio(m-P("firstK"),m),
      ...Object.fromEntries(["record","middle","inside","bait","normal","fast","slow","special","accel","brake","bend"].map(k=>[k,ratio(P(k),p)])),
      kmh:ratio(P("kmh"),p,1),plate:P("plate"),mid:ratio(P("mid"),P("plate")),zone:ratio(P("zone"),P("plate")),
      BB:ratio(P("walks"),P("plateAppearances")),unintentional:ratio(P("free"),m),
      ...Object.fromEntries(["two","three","consecutive","long","full","foul"].map(k=>["pit_"+k,ratio(P(k),m)])),
      changes:P("changes"),subs:H("subs"),sec:ratio(sum(rows,"seconds"),n,1)};
  });
}
function csv(name,rows){
 const keys=Object.keys(rows[0]);
 fs.writeFileSync(path.join(__dirname,"../../docs/stage4g1",name+".csv"),[keys.join(","),...rows.map(r=>keys.map(k=>r[k]).join(","))].join("\n")+"\n");
}
module.exports={games,sum,ratio,series,csv};
if(require.main===module)for(const label of process.argv.slice(2))for(const r of series(label))
  console.log(...("label id n win R RA avg slg miss K calledK perfect great per firstK BB middle mid".split(" ").map(k=>r[k])));
