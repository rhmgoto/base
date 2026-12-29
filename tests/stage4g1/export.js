"use strict";
const {fs,path,dir}=require("./engine");
const {games,sum,ratio,series,csv}=require("./stats");
const assert=require("node:assert/strict");
function summarize(group,rows,key){
  const n=rows.length,percent=test=>ratio(rows.filter(test).length,n);
  const sw=rows.filter(r=>r.sw),contact=sw.filter(r=>!r.miss);
  const hit=contact.filter(r=>["single","double","triple","homer"].includes(r.result));
  const ab=rows.filter(r=>r.result).length;
  const r={...key,n,sw:sw.length,swing:percent(x=>x.sw),take:percent(x=>!x.sw),ab,
    avg:ratio(hit.length,ab,1),slg:ratio(hit.reduce((s,r)=>s+["","single","double","triple","homer"].indexOf(r.result),0),ab,1),
    dx:ratio(rows.reduce((s,r)=>s+Math.abs(r.dx),0),n,1)};
  for(const [sample,items] of [["all",sw],["contact",contact]]){
    const N=items.length,rate=test=>ratio(items.filter(test).length,N);
    const fair=items.filter(x=>x.result&&x.exit);
    group.push({...r,sample,N,miss:rate(x=>x.miss),touch:rate(x=>!x.miss),core:rate(x=>x.region==="core"),
      err:ratio(sum(items,"t"),N,1),mae:ratio(items.reduce((s,r)=>s+Math.abs(r.t),0),N,1),
      surprise:ratio(sum(items,"surprise"),N,1),early:rate(x=>x.t< -12),late:rate(x=>x.t>12),
      foul:rate(x=>!x.miss&&!x.result),perfect:rate(x=>x.rank==="PERFECT!"),great:rate(x=>["PERFECT!","GREAT!"].includes(x.rank)),
      hard:rate(x=>x.result&&x.exit>=150),fair:fair.length,exit:ratio(sum(fair,"exit"),fair.length,1),angle:ratio(sum(fair,"angle"),fair.length,1)});
  }
}
function grid(label){
  const out=[];
  const rows=fs.readdirSync(dir).filter(f=>f.startsWith("hit_"+label+"_")).flatMap(f=>
    fs.readFileSync(path.join(dir,f),"utf8").trim().split("\n").map(JSON.parse));
  assert.equal(rows.length,label==="duels"?4800:26800);
  for(const key of [...new Set(rows.map(x=>x.name))].sort())for(let lv=1;lv<=5;lv++){
    const all=rows.filter(r=>r.name===key&&r.lv===lv);
    if(all[0].group==="curve"&&label!=="duels")for(const bats of ["L","R"])for(const arm of ["L","R"])
      summarize(out,all.filter(r=>r.arm===arm&&r.bats===bats),{label,key,lv,bats,arm});
    summarize(out,all,{label,key,lv,bats:"both",arm:"both"});
  }
  return out;
}
function counts(label){
  const out=[];
  for(let lv=1;lv<=5;lv++){
    const rows=games(label).filter(r=>r.a===lv).map(r=>r.home.counts);
    for(let b=0;b<4;b++)for(let k=0;k<3;k++){
      const count=b+"-"+k,items=rows.map(r=>r[count]).filter(Boolean);
      out.push({label,lv,count,...Object.fromEntries(["p","record","middle","bait","inside","plate","mid","zone","in","normal","fast","slow","special","kmh"].map(k=>[k,sum(items,k)]))});
    }
  }
  return out;
}
function takes(label){
  const rows=JSON.parse(fs.readFileSync(path.join(dir,"take_"+label+".json"),"utf8"));
  assert.equal(sum(rows,"n"),72000);
  return rows.map(r=>({label,...Object.fromEntries(("lv control energy count n crossed zone hbp middle inner bait mid in out normal fast slow special accel brake bend under120 over150 kmh command").split(" ").map(k=>[k,r[k]||0]))}));
}
const labels=["A","D+"];
if(process.argv[2]!=="games"){
  csv("hitting",labels.flatMap(grid));
  csv("duels",grid("duels"));
  csv("take",labels.flatMap(takes));
}
if(process.argv[2]!=="grid"){
  const names=["A","B0","B","C","D","final","direct","fixed"];
  const all=names.flatMap(series);
  assert(all.every(r=>r.n===100));
  assert.equal(all.length,39);
  let pitches=0;
  for(const label of names){
    for(const [id,rows] of Object.entries(Object.groupBy(games(label),r=>r.a+"v"+r.z))){
      assert.equal(rows.length,100);
      assert.equal(new Set(rows.map(r=>r.seed)).size,50);
      const stats=all.find(x=>x.label===label&&x.id===id);
      assert.equal(rows.filter(x=>x.away.r>x.home.r).length,stats.win);
      for(const [i,x]of rows.entries()){
        assert.equal(x.i,i);assert.equal(x.seed,471000+(i>>1)*137);
        assert.equal(x.club,rows[i-i%2].club);
        for(const t of [x.away,x.home]){
          pitches+=t.p;
          assert(t.sw<=t.p&&t.miss<=t.sw&&t.hits<=t.atBats&&(t.zone||0)<=(t.plate||0));
          for(const k of ["p","record"])assert.equal(sum(Object.values(t.counts),k),t[k]);
        }
      }
    }
  }
  console.log("verified",sum(all,"n"),"games",pitches,"pitches");
  csv("series",all);
  csv("counts",["A","final"].flatMap(counts));
  csv("clubs",names.flatMap(label=>{
    const records=games(label),groups=Object.groupBy(records,r=>[r.a,r.z,r.club,r.i%2].join("/"));
    return Object.values(groups).map(group=>{
      const {a,z,club,i}=group[0],bat=group.map(r=>r.away);
      return {label,a,z,club,first:i%2?"home":"away",n:group.length,wins:group.filter(x=>x.away.r>x.home.r).length,
        draws:group.filter(x=>x.away.r===x.home.r).length,runs:sum(bat,"r"),atBats:sum(bat,"atBats"),hits:sum(bat,"hits"),hr:sum(bat,"homeRuns"),sw:sum(bat,"sw"),miss:sum(bat,"miss")};
    });
  }));
}
