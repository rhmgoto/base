'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[];
 try{
 const page=await browser.newPage();
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())});
 for(const dir of ['stage4d1-audit','stage4d2'])for(const file of ['index','direction']){
  await page.goto(pathToFileURL(path.resolve('docs',dir,file+'.html')).href);
  assert.deepEqual(errors,[]);
  for(const width of [1366,390]){
   await page.setViewportSize({width,height:900});
   assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),file+width);
   if(width===1366&&dir==='stage4d2')await page.screenshot({path:'backups/direction/'+file+'.jpg'});
  }
  if(file==='index'){
    assert.equal(await page.locator('article svg').count(),36);
    assert(await page.evaluate(()=>![...document.querySelectorAll('article')].some(a=>/NaN|Infinity|undefined/.test(a.innerHTML)||!a.querySelector('table tr:nth-child(2)'))));
  }else{
   const info=await page.evaluate(()=>{
    const select=(k,v)=>{nodes[k].value=v;update();return document.querySelector('article:last-child div').textContent};
    let a=[select('side','L'),select('sample','match'),select('random','off')];
    for(const s of Object.values(nodes))for(const o of s.options){s.value=o.value;update()}
    return a;
   });
   console.log(info);assert(info[0].includes('未計測')&&info[1].includes('表示')&&info[2].includes('B9'));
  }
  assert.deepEqual(errors,[]);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
