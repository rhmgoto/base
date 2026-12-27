'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[];
 try {
  const page=await browser.newPage({viewport:{width:1366,height:890}}),dir=path.resolve('docs/stage4d-audit');
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())});
  for(const file of ['index','direction']){
   await page.goto(pathToFileURL(path.join(dir,file+'.html')).href);
   console.log(file,await page.title(),errors);
   assert.deepEqual(errors,[]);
   if(file==='index'){
    assert.equal(await page.locator('article').count(),30);
    assert.equal(await page.locator('svg').count(),28);
    assert.equal(await page.locator('main').evaluate(m=>/NaN|undefined|Infinity/.test(m.innerHTML)),false);
    const games=await page.evaluate(()=>data.cpu);
    assert(games.length===9);
    assert.equal(games.find(r=>r.v==='B3').hr,474);
    await page.locator('#f26 details').evaluate(d=>d.open=true);
    await page.locator('#f26').scrollIntoViewIfNeeded();
   }else{
    assert.equal(await page.locator('#nine button').count(),9);
    const text=fs.readFileSync(dir+'/flight.csv','utf8').trim().split(/\r?\n/),head=text.shift().split(',');
    for(const row of text){
     const fields=row.split(','),e=Number(fields[head.indexOf('e')]);
     if(Math.abs(e)>40||e%10)continue;
     await page.locator('#nine button').nth(e/10+4).click();
     const numbers=await page.locator('#stats b').allTextContents();
     ['pullSw','middleSw','pushSw','missSw','foulSw'].forEach((k,i)=>assert(Math.abs(Number(fields[head.indexOf(k)])*100-parseFloat(numbers[i]))<.051));
     assert.equal(await page.locator('#amount').textContent(),'1000 振');
    }
    await page.locator('#nine button').nth(4).click();
    await page.screenshot({path:'backups/stage4d-audit/park.png'});
    const choose=(id,x)=>page.selectOption('#'+id,x);
    await choose('job','main');
    for(const v of ['A','B3','C','D3','E2b'])await choose('method',v);
    await choose('noise','75');await choose('hand','L');await choose('type','10/10');await choose('lane','9975');
    await choose('outcome','hit');await choose('shape','2');
    await choose('job','speed');await choose('job','scatter');await choose('noise','0');
    assert.equal(await page.evaluate(()=>Object.values(db).some(g=>g.some(r=>r.slice(1,4).some(v=>!Number.isFinite(v))))),false);
   }
   for(const width of [390,1366]){
     await page.setViewportSize({width,height:890});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }
  }
  assert.deepEqual(errors,[]);console.log('30 figures, nine timings, CSV labels, condition filters, viewport and offline checks passed');
 }finally{await browser.close()}
})();
