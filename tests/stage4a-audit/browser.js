const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
 const p=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto(require('node:url').pathToFileURL(path.resolve('docs/stage4a-audit/index.html')).href);
 await p.screenshot({path:'backups/stage4a-audit/view.png'});
 const check=async()=>{
   assert.ok(await p.locator('#chart td,#chart svg').count());
   assert.doesNotMatch(await p.locator('#chart').innerHTML(),/NaN|undefined|Infinity/);
   assert.equal(errors.length,0,errors.join());
 };
 for(let i=1;i<=18;i++){
   await p.locator('nav button').nth(i-1).click();
   await p.waitForFunction(i=>document.querySelector('header').textContent.startsWith('図 '+String(i).padStart(2,'0')),i);
   await check();
   const href=await p.locator('footer a').getAttribute('href');
   assert(fs.existsSync('docs/stage4a-audit/'+href));
   if(i===5)assert.equal(await p.locator('svg').count(),3);
   for(const f of await p.locator('select').all()){
     await f.selectOption({index:(await f.locator('option').count())-1});await check()
   }
 }
 console.log('18/18 charts, sources and filters OK')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
