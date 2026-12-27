"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path");
const {execFileSync}=require("node:child_process");
const {chromium}=require("playwright");
const root=path.join(__dirname,".."),url="http://127.0.0.1:8766/";
const out=path.join(root,"backups/quality-1/batting-browser");

async function run(){
  const output=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],
    {cwd:root,windowsHide:true,encoding:"utf8"});
  assert(output.includes("Game ready: "+url));console.log(output.trim());
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1700,height:1050},acceptDownloads:true}),errors=[];
    page.on("pageerror",e=>errors.push(String(e)));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    await page.locator("[data-menu-mode=practice]").click();
    await page.locator("#practicePitcherControlSelect").selectOption("manual");
    await page.locator("#practiceStartButton").evaluate(button=>button.click());
    await page.locator("#battingAnalyzerToggle").click();
    await page.evaluate(async()=>{await Promise.allSettled([duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=false;audioSettings.bgm=false;});
    const shot=n=>page.screenshot({path:path.join(out,n+".png")});
    const action=n=>page.locator('[data-action="'+n+'"]').click();
    const select=(n,v)=>page.locator('[data-setting="'+n+'"]').selectOption(v);
    const field=(n,v)=>page.locator('[data-setting="'+n+'"]').fill(String(v));
    const panel=page.locator("#battingAnalyzerPanel");
    assert(await panel.isVisible());
    assert.equal(await panel.locator("[data-ui=mode]").inputValue(),"zoneTiming");
    await shot("01-overview");
    await panel.locator("details").first().locator("summary").click();
    await panel.locator("[data-layer=heat]").check();
    await panel.locator("details").nth(1).locator("summary").click();
    await field("speed",130);
    await action("deliver");
    await page.waitForFunction(()=>ball.inPitch);
    await page.evaluate(()=>{
      const swingAt=ball.plateTime-182;
      function swing(){
        if(!isPitching)return;
        if(gameNow()<swingAt)requestAnimationFrame(swing);else startSwing(gameNow());
      }
      swing();
    });
    await page.waitForFunction(()=>battingAnalyzer.inspect().pitch?.result);
    const result=await page.evaluate(()=>battingAnalyzer.inspect().pitch);
    console.log("live result",result.result.label);
    if(result.contact)assert(await page.evaluate(()=>battingAnalyzer.frozen()));
    await action(result.contact?"impact":"miss");
    await panel.locator('[data-ui="zoom"]').selectOption("3");
    await shot("02-impact-or-closest");
    const before=await page.evaluate(()=>battingAnalyzer.inspect().cursor);
    await page.keyboard.press("Shift+ArrowLeft");
    // Focus a game element if the previous panel control still has focus.
    if((await page.evaluate(()=>battingAnalyzer.inspect().cursor))===before){
      await page.evaluate(()=>document.activeElement.blur());
      await page.keyboard.press("Shift+ArrowLeft");
    }
    assert((await page.evaluate(()=>battingAnalyzer.inspect().cursor))<before);
    await action("start");
    await panel.locator('[data-ui="rate"]').selectOption("0.25");
    await action("play");
    await page.waitForFunction(()=>battingAnalyzer.inspect().cursor>1);
    await action("live");
    await page.waitForFunction(()=>!isPitching&&!ball.active&&!isInputLocked()&&gamePhase==="playing");
    await select("course","insideEdge");
    await select("position","near");
    await select("side","R");
    await field("offset",2.5);
    await action("deliver");
    await page.waitForFunction(()=>battingAnalyzer.inspect().pitch?.result);
    const hbp=await page.evaluate(()=>battingAnalyzer.inspect().pitch);
    console.log("inside result",hbp.result.label);
    assert.equal(hbp.result.kind,"hbp");
    assert(await page.evaluate(()=>battingAnalyzer.frozen()));
    await action("impact");
    await shot("03-inside");
    await action("live");
    await page.waitForFunction(()=>!isPitching&&!ball.active&&!isInputLocked()&&gamePhase==="playing");
    await action("deliver");
    await page.waitForFunction(()=>battingAnalyzer.inspect().pitch?.result);
    const previous=await page.evaluate(()=>battingAnalyzer.inspect().pitch);
    for(const field of ["startX","targetX","targetY","framesToPlate","speedKmh"]) {
      assert.equal(previous.delivery[field],hbp.delivery[field],field);
    }
    assert.equal(previous.result.kind,hbp.result.kind);
    await select("course","middle");
    await select("position","initial");
    await action("sweep");
    await page.waitForFunction(()=>battingAnalyzer.inspect().results===243,{},{timeout:120000});
    await shot("04-tests");
    assert.deepEqual(await page.evaluate(()=>battingAnalyzer.inspect().pitch),previous);
    for(const format of ["csv","json","png"]){
      await panel.locator('[data-ui="scope"]').selectOption("tests");
      const [file]=await Promise.all([page.waitForEvent("download"),action(format)]);
      assert(file.suggestedFilename().endsWith("."+format));
      await file.saveAs(path.join(out,"export."+format));
    }
    const csv=fs.readFileSync(path.join(out,"export.csv"));
    assert.deepEqual([...csv.subarray(0,3)],[239,187,191]);
    const data=JSON.parse(fs.readFileSync(path.join(out,"export.json"),"utf8"));
    assert.equal(data.data.length,243);
    assert(data.data.some(r=>r.pitch.contact?.swingTiming));
    assert(csv.toString("utf8").includes("入力ずれms"));
    await field("meet",10);
    await select("course","outsideEdge");
    await field("offset",-.025);
    await action("zones");
    const summary=panel.locator("[data-ui=zoneSummary]");
    await summary.locator("table").waitFor({timeout:120000});
    assert.equal(await page.evaluate(()=>battingAnalyzer.inspect().results),1134);
    assert.equal(await summary.locator("tr").count(),15);
    assert((await summary.textContent()).includes("外際 ③"));
    await summary.screenshot({path:path.join(out,"05-zone-comparison.png")});
    await panel.locator("[data-ui=chart]").selectOption("18");
    await panel.locator("[data-ui=chartCanvas]").screenshot({path:path.join(out,"06-timing.png")});
    assert.deepEqual(await page.evaluate(()=>battingAnalyzer.inspect().pitch),previous);
    await action("close");
    assert(!await panel.isVisible());
    await page.keyboard.press("F8");
    assert(await panel.isVisible());
    await page.evaluate(()=>{showMenu();modeSelect.value="single";startGame("single");});
    await page.waitForFunction(()=>gamePhase==="playing"&&byId("battingAnalyzerToggle").hidden);
    await page.evaluate(()=>{showMenu();modeSelect.value="versus";startGame("versus");});
    await page.waitForFunction(()=>gamePhase==="playing"&&byId("battingAnalyzerToggle").hidden);
    assert.deepEqual(errors,[]);
    console.log("Batting analyzer browser checks passed");
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});

