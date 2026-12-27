'use strict';
const E=require('../audit35/engine'),cp=require('node:child_process');
const baseline=E.read('docs/stage4d35/start.txt').trim().split('\n').pop();
const old=()=>cp.execFileSync('git',['show',baseline+':script.js'],{maxBuffer:6000000,encoding:'utf8'}).replaceAll('\r','');
module.exports=v=>v==='live'?E.read('script.js'):v==='F0'?old():require('./trial')(old(),v);
module.exports.old=old;

