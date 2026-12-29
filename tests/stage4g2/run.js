"use strict";
// Run from the repository root. Each process has its own game, clock and RNG.
const {execFile}=require("node:child_process");
const {promisify}=require("node:util");
const {path,assert}=require("./engine");
const execute=promisify(execFile);
const jobs=["checks","counts","physics A speed","physics D speed","physics A control","physics D0 control","physics D control"];
for(const [stage,parts] of [["A",2],["D",5]]){
  for(let i=0;i<parts;i++)jobs.push(`hitting ${stage} ${i} ${parts} 80`);
}
for(const [label,parts,n] of [["A",6,100],["B",3,40],["C",3,40],["D0",3,40],["D1",3,40],["D",7,100],["direct",3,30],["nine",2,6]]){
  const stage=["direct","nine"].includes(label)?"D":label;
  for(let i=0;i<parts;i++)jobs.push(`series ${stage} ${i} ${parts} ${n} ${label} ${label==="nine"?9:3}`);
}
async function run(command){
  const [file,...args]=command.split(" ");
  const r=await execute(process.execPath,[path.join(__dirname,file+".js"),...args],{windowsHide:true});
  console.log(command,r.stdout.trim());
}
async function main(){
  const workers=Number(process.argv[2]||4);
  assert(Number.isInteger(workers)&&workers>=1&&workers<=12);
  await Promise.all(Array.from({length:workers},async()=>{while(jobs.length)await run(jobs.shift())}));
  await run("export");
}
main().catch(e=>{console.error(e);process.exitCode=1});
