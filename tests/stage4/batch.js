"use strict";
const {spawn}=require("child_process"),path=require("path");
const queue=process.argv.slice(2),start=Date.now();
function next(){
 if(!queue.length||process.exitCode)return;
 const cmd=queue.shift().split(" ");
 const p=spawn(process.execPath,[path.join(__dirname,"run.js"),...cmd],{windowsHide:true,stdio:"inherit"});
 p.on("exit",code=>{console.log(cmd.join(" "),code,Math.round((Date.now()-start)/1000));if(code!==0)process.exitCode=1;next()});
}
for(let i=0;i<Number(process.env.STAGE4_JOBS||5);i++)next();

