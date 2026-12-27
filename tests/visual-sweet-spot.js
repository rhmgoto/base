"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path");
const {execFileSync}=require("node:child_process");
const {chromium}=require("playwright");
const root=path.join(__dirname,".."),url="http://127.0.0.1:8766/";
const out=path.join(root,"backups/sweet-browser");

async function run(){
  const output=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],
    {cwd:root,windowsHide:true,encoding:"utf8"});
  assert(output.includes("Game ready: "+url));console.log(output.trim());
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1700,height:1050},acceptDownloads:true}),errors=[];
    page.on("pageerror",e=>errors.push(e.stack));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    await page.locator("[data-menu-mode=practice]").click();
    await page.locator("#practicePitcherControlSelect").selectOption("manual");
    await page.locator("#practiceStartButton").evaluate(button=>button.click());
    await page.locator("#battingAnalyzerToggle").click();
    await page.evaluate(async()=>{await Promise.allSettled([duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=audioSettings.bgm=false;});
    const panel=page.locator("#battingAnalyzerPanel");
    const shot=async name=>page.screenshot({path:path.join(out,name+".png")});
    const image=async (selector,name)=>{
      const data=await page.locator(selector).evaluate(c=>c.toDataURL());
      fs.writeFileSync(path.join(out,name+".png"),Buffer.from(data.split(",")[1],"base64"));
    };
    const samples=[];
    const cases=[
      ["middle",{},-130],["slight",{meet:3},-130],["inside-fast",{speed:160,pitchType:"fast",course:"inside"},-70],
      ["pull",{course:"inside"},-190],["opposite",{course:"outside",meet:10},0],
      ["slider",{pitchType:"special",speed:130,curve:1},-200],
      ["shoot",{course:"inside",curve:-1},-145],
      ["jam",{position:"near",course:"inside"},-140],
      ["left",{side:"L"},-130],["meet3",{meet:3},-130],["meet10",{meet:10},-130],
      ["old-mode",{mode:"legacy"},-130],["new-mode",{mode:"threeRegion"},-130],
      ["comparison",{},-130]
    ];
    for(const [name,overrides,delay] of cases){
      let sample;
      for(let attempt=0;attempt<32;attempt++){
        const input={...overrides,rng:820001+attempt};
        sample=await page.evaluate(({overrides,delay})=>{
        let rng=overrides.rng??820001;
        const random=Math.random;
        Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
        showMenu();startGame("practice");
        gameClock.sampled=10000;inputLockedUntil=0;
        const host=byId("battingAnalyzerPanel"),sel=q=>host.querySelector(q);
        byId("battingAnalyzerToggle").click();
        const opts={position:"initial",course:"middle",pitchType:"normal",side:"R",meet:5,power:5,mode:"compare",
          speed:145,seed:820001,curve:0,method:"strong",pitcherId:"shohei",batterId:"otani",...overrides};
        for(const [k,v] of Object.entries(opts)){
          if(k==="rng")continue;
          const el=sel("[data-setting="+k+"]");
          if([...el.options??[]].length&&![...el.options].some(o=>o.value===String(v)))continue;
          el.value=String(v);
        }
        sel("[data-ui=zoom]").value="2";
        sel("[data-ui=lines]").value=opts.mode==="compare"?"both":opts.mode;
        const preset=sel("[data-ui=preset]");preset.value="1";preset.dispatchEvent(new Event("change",{bubbles:true}));
        sel("[data-action=deliver]").click();
        const swingAt=ball.plateTime+delay;
        let started=false,sprite;
        const realSprite=battingAnalyzer.sprite;
        battingAnalyzer.sprite=(...args)=>{
          realSprite(...args);
          const [index,angle,len]=args,t=ctx.getTransform();
          const project=(x,y)=>{const p=t.transformPoint({x,y});return [p.x,p.y];};
          sprite={index,from:project(0,0),to:project(Math.cos(angle)*len,Math.sin(angle)*len),time:gameNow()};
        };
        try{
          for(let n=1;n<=900&&!battingAnalyzer.inspect().pitch?.result;n++){
            gameClock.sampled=10000+n*tickMs;
            if(!started&&ball.inPitch&&gameNow()>=swingAt){startSwing(gameNow(),"strong");started=true;}
            if(ball.inPitch&&gameNow()>=swingAt-5){draw();battingAnalyzer.render();}
            update(tickMs);battingAnalyzer.tick();
          }
          draw();battingAnalyzer.render();
          const p=battingAnalyzer.inspect().pitch,m=p?.contact;
          return {rng:overrides.rng,options:p?.test,cue:matchEvents.impact?.id,frozen:battingAnalyzer.frozen(),label:p?.result?.label,
            pair:p?.comparison,impact:m?.impact,nearest:m?.nearest,delay:p?.events.find(e=>e.type==="swing")?.time-p?.plateTime,
            full:m&&getRawBatSegment(m.progress),sampleTime:m?.sampleTime,sprite,side:p?.batter?.side,
            direction:p?.result?.direction?.x,overflow:host.scrollWidth-host.clientWidth};
        }finally{battingAnalyzer.sprite=realSprite;Math.random=random;
          gameClock.offset=lastFrameTime-gameClock.sampled;gameClock.remainder=0;gameClock.sampled=null;}
        },{overrides:input,delay:delay+(name==="opposite"?attempt%3*13:0)});
        if(name==="slight"&&!(sample.impact?.score>=.68&&sample.impact?.score<1))continue;
        if(name==="opposite"&&!(sample.label!=="ファウル"&&sample.direction>.05&&sample.impact?.score===1))continue;
        if(name==="pull"&&(sample.label==="ファウル"||sample.direction>=-.1))continue;
        break;
      }
      samples.push({name,...sample});
      console.log(name,sample.label,sample.impact?.label,sample.direction?.toFixed(2),sample.delay?.toFixed(2),sample.impact?.t.toFixed(2),sample.overflow);
      if(name==="slight")assert(sample.impact.score<1&&sample.impact.score>=.68);
      if(name==="opposite")assert(sample.direction>0&&sample.label!=="ファウル");
      assert(sample.frozen&&sample.nearest,"no contact "+name);
      if(!overrides.mode)assert(sample.pair);
      if(name==="slider")assert.equal(sample.cue,"tip");
      if(name==="jam")assert.equal(sample.cue,"jam");
      await image("[data-ui=zoomCanvas]",name);
      if(name==="comparison"){
        await shot("overview");
        await panel.locator("[data-ui=pair]").screenshot({path:path.join(out,"table.png")});
        for(const meet of [3,5,10]){
          await panel.locator("[data-setting=meet]").fill(String(meet));
          await page.waitForTimeout(90);
          await panel.locator(".ba-sweet").screenshot({path:path.join(out,"band-"+meet+".png")});
        }
        await panel.locator("[data-setting=meet]").fill("5");
      }
    }
    fs.writeFileSync(path.join(out,"samples.json"),JSON.stringify(samples,null,2));
    const action=k=>panel.locator("[data-action="+k+"]").click();
    await panel.locator("details").nth(1).locator("summary").click();
    await panel.locator("[data-setting=reps]").fill("2");
    await action("paired");
    await page.waitForFunction(()=>battingAnalyzer.inspect().results===1134,null,{timeout:140000});
    await page.waitForFunction(()=>document.querySelector("[data-ui=report]").open);
    for(let n=9;n<=16;n++){
      await panel.locator("[data-ui=chart]").selectOption(String(n));
      await image("[data-ui=chartCanvas]","chart-"+n);
    }
    for(const fmt of ["csv","json"]){
      const [file]=await Promise.all([page.waitForEvent("download"),action(fmt)]);
      await file.saveAs(path.join(out,"pairs."+fmt));
    }
    const data=JSON.parse(fs.readFileSync(path.join(out,"pairs.json"),"utf8")).data;
    assert.equal(data.length,1134);assert(data.some(r=>r.pitch.comparison?.legacy.flight));
    assert(fs.readFileSync(path.join(out,"pairs.csv"),"utf8").includes("新最終品質"));
    await panel.locator("[data-ui=mode]").selectOption("legacy");
    await action("close");
    await page.evaluate(()=>{showMenu();modeSelect.value="single";startGame("single");});
    assert.equal(await page.evaluate(()=>battingAnalyzer.mode()),"threeRegion");
    assert.deepEqual(errors,[]);
    console.log("Browser comparison and both exports passed");
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
