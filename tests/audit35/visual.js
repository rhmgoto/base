"use strict";
// Run the two existing Chrome suites with their built-in open-game.ps1 check and fresh output locations.
const fs=require("fs"),path=require("path"),{createRequire}=require("module");
const file=path.resolve(__dirname,"../visual-"+process.argv[2]+".js");
const code=fs.readFileSync(file,"utf8").replace(/const out=path.join\(root,"backups\/[^"]+"\);/,
 'const out=path.join(root,"backups/audit35/'+process.argv[2]+'");');
if(!code.includes("backups/audit35/"))throw Error("output folder");
new Function("require","__dirname",code)(createRequire(file),path.dirname(file));

