"use strict";
// Convert cpu-series or cpu-matrix JSON into a Markdown comparison.
const fs = require("node:fs");
const path = require("node:path");

function total(series) {
  const sum = {};
  for (const team of Object.values(series.board)) {
    for (const [key,n] of Object.entries(team)) sum[key]=(sum[key]||0)+n;
  }
  return sum;
}
function percent(n,d) { return d ? ((n||0)*100/d).toFixed(1)+"%" : "—"; }
function interval(wins,n) {
  if(!n)return "—";
  const z=1.96,k=z*z/n,p=wins/n;
  const center=(p+k/2)/(1+k);
  const offset=z*Math.sqrt((p*(1-p)+k/4)/n)/(1+k);
  return [center-offset,center+offset].map(x=>(x*100).toFixed(1)).join("～")+"%";
}
function batting(s) { return s.atBats?(s.hits/s.atBats).toFixed(3).replace(/^0\./,"."):"—"; }
function read(file) {
  const buf=fs.readFileSync(file);
  const encoding=buf[0]===255&&buf[1]===254?"utf16le":"utf8";
  return JSON.parse(buf.toString(encoding).replace(/^\uFEFF/,""));
}
function table(labels,rows) {
  const line=cells=>"|"+cells.join("|")+"|";
  return [line(labels),line(labels.map((_,i)=>i?"---:":"---")),...rows.map(line)].join("\n");
}
function report(files) {
  const rows=[];
  for (const file of files) for (const series of [read(file)].flat()) {
    const s=total(series),c=series.counts,n=series.games;
    const {style,ratingA,ratingB,learn,park}=series.config;
    const conditions=[path.basename(file,".json"),series.teams.join("/"),series.innings+"回",
      series.levels.join("対"),style,park,ratingA,ratingB,learn==="off"?"学習なし":""].filter(Boolean).join(" ");
    rows.push([conditions,n,c.winsA,c.winsB,c.ties,percent(c.winsB,n),interval(c.winsB,n),
      percent(c.first,n),(s.runs/n).toFixed(2),batting(s),s.hits,s.doubles,s.triples,s.homeRuns,
      percent(s.strikeouts,s.pa),percent(s.walks,s.pa),(s.stolen||0)+"/"+(s.steals||0),s.groundedIntoDoublePlays,s.changes]);
  }
  return table(["条件","試合","A勝","B勝","分","B勝率","95%区間","先攻勝率","合計点/試合","打率",
    "安打","二塁打","三塁打","本塁打","三振率","四球率","盗塁","併殺","継投"],rows);
}
if(require.main===module) {
  if(process.argv.length<3)throw Error("Usage: node tests/cpu-report.js series.json [matrix.json ...]");
  console.log(report(process.argv.slice(2)));
}
module.exports={total,percent,interval,batting,table,read};
