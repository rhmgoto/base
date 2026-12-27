'use strict';
const E=require('../audit35/engine'),fs=require('node:fs');
const dir='backups/pitch-speed/',out='docs/pitch-speed/';
for(const p of [dir,out])fs.mkdirSync(p,{recursive:true});
function source(mode){
 const s=E.read('script.js');
 if(!s.includes('const actualPitchSpeedReductionScale = 0.72;'))throw Error('Unexpected game version');
 return mode==='old'?E.replace(s,'const actualPitchSpeedReductionScale = 0.72;','const actualPitchSpeedReductionScale = 0.8;'):s;
}
module.exports={...E,source,dir,out};
