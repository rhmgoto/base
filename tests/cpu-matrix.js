// Six matched baseball series or paired one-variable roster trials.
// node tests/cpu-matrix.js levels 150 8200 > levels.json
const {execFile} = require("node:child_process");
const path = require("node:path");
const mode=process.argv[2]||"levels";
const n=Number(process.argv[3]||150),seed=Number(process.argv[4]??8200);
if(!["levels","ability","style"].includes(mode)||!Number.isInteger(n)||n<1||!Number.isInteger(seed)){
  throw Error("Usage: node tests/cpu-matrix.js levels|ability|style [games per pair] [seed]");
}
const pairs=[[1,2],[2,3],[3,4],[4,5],[1,5],[2,2]];
const attributes=[["power",4,8],["meet",4,8],["run",4,8],["arm",4,8],
  ["fastKmh",135,165],["outfieldDefense",4,8],["rightBreak",4,8],["control",4,8],["stamina",4,8]];
const strategies=["speed","contact","power","defense"];
const jobs=mode==="levels"?pairs.map(([a,b])=>["a="+a,"b="+b]):
  mode==="style"?strategies.map(style=>["style="+style]):
  attributes.map(([key,lo,hi])=>["ratingA="+key+":"+lo,"ratingB="+key+":"+hi]);
const results=[];
let head=0;
async function worker(){
  while(head<jobs.length){
    const index=head++,args=jobs[index];
    results[index]=await new Promise((resolve,reject)=>{
      execFile(process.execPath,[path.join(__dirname,"cpu-series.js"),"teamA=dodgers","teamB=dodgers",
        "order=swap","games="+n,"seed="+seed,...args],{windowsHide:true},(e,out)=>{
        if(e)reject(e);else resolve(JSON.parse(out));
      });
    });
    console.error("Finished",index+1,args.join(", "),n);
  }
}
Promise.all(Array.from({length:Math.min(4,jobs.length)},worker))
  .then(()=>console.log(JSON.stringify(results,null,2)))
  .catch(err=>{console.error(err);process.exitCode=1});
