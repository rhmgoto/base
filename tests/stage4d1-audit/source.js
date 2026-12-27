'use strict';
const E=require('../audit35/engine'),cp=require('node:child_process');
const baseline=E.read('docs/stage4d1-audit/start.txt').trim().split('\n').pop();
const old=f=>cp.execFileSync('git',['show',baseline+':'+f],{maxBuffer:6000000,encoding:'utf8'}).replaceAll('\r','');
module.exports=v=>v==='live'?E.read('script.js'):v==='R0'?old('script.js'):require('./variants')(old('script.js'),v);
module.exports.old=old;
