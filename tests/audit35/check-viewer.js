"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{
 const browser=await require("playwright").chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1270,height:850}}),errors=[];
  p.on("pageerror",e=>errors.push(String(e)));
  await p.setContent(fs.readFileSync("docs/audit35/index.html","utf8"));
  assert.equal(await p.locator("nav button").count(),15);
  for(let i=0;i<15;i++){
    await p.locator("nav button").nth(i).click();
    if(i===8){
      assert.equal(await p.locator("#metric option").count(),7);
      for(let j=0;j<7;j++){
        await p.selectOption("#metric",{index:j});
        assert.equal(await p.locator(".heat td").count(),100);
      }
    }else assert(await p.locator("svg rect,svg circle").count());
    assert(!/NaN|undefined/.test(await p.locator("#panel").innerHTML));
    if(i===5)await p.screenshot({path:"backups/audit35/view.png"});
  }
  await p.setViewportSize({width:375,height:810});
  for(let i=0;i<15;i++){
    await p.selectOption("#menu",{index:i});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual(errors,[]); console.log("15 charts, 7 heat maps, desktop and mobile passed");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

