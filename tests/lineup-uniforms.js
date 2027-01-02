"use strict";
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const {chromium} = require("playwright");
const {styles, resolve} = require("../uniforms");
const url = "http://127.0.0.1:8766/";

async function main() {
  const boot = execFileSync("powershell", ["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],
    {windowsHide:true, encoding:"utf8"});
  assert(boot.includes("Game ready: " + url));
  console.log(boot.trim());
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url);
    await page.click("[data-menu-mode=versus]");
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const choose = async (a,b) => {
      await page.selectOption("#awayPresetSelect",a);
      await page.selectOption("#homePresetSelect",b);
      const pair = resolve(a,b);
      const kits = await page.locator(".lineup-uniform").evaluateAll(icons => icons.map(icon => icon.dataset.kit));
      assert.deepEqual(kits, [pair.away.key,pair.home.key]);
    };
    for (const [width,height,mode,a,b] of [
      [1800,875,"single","dodgers","dendos"], [1280,720,"watch","allstar","allstar"],
      [1024,768,"versus","samurai","tigers"], [844,390,"watch","dendos","allstar"],
      [1920,1080,"single","allstar","samurai"]
    ]) {
      await page.setViewportSize({width,height});
      await page.selectOption("#modeSelect",mode);
      await choose(a,b);
      await page.screenshot({path:"backups/lineup-icons/"+width+".png"});
      const issues = await page.evaluate(() => {
        const problems = [];
        for (const icon of document.querySelectorAll(".lineup-uniform")) {
          const r = icon.getBoundingClientRect();
          if (!r.width || r.top<0 || r.bottom>icon.parentElement.nextElementSibling.getBoundingClientRect().top+1)
            problems.push(icon.dataset.kit+" outside header");
          for (const el of document.querySelectorAll(".lineup-heading > :not(canvas), .lineup-cpu, #startButton")) {
            const box = el.getBoundingClientRect();
            if (box.left<r.right && box.right>r.left && box.top<r.bottom && box.bottom>r.top)
              problems.push(icon.dataset.kit+" overlaps "+el.className);
          }
        }
        return problems;
      });
      errors.push(...issues.map(issue => width+" "+issue));
    }
    for (const a of Object.keys(styles)) for (const b of Object.keys(styles)) await choose(a,b);
    await choose("allstar","allstar");
    await page.click("#startButton");
    await page.waitForFunction(() => gamePhase === "playing");
    const match = await page.evaluate(async () => {
      await uniforms.ready;
      return ["away","home"].map(side => uniforms.image(side,"field").img.src.split("/").pop());
    });
    assert.deepEqual(match,["allstar-field.webp","allstar-second-field.webp"]);
    assert.deepEqual(errors,[]);
    console.log("All 25 kit pairs, 5 layouts and same-team match start passed.");
  } finally {
    await browser.close();
  }
}
main().catch(e => {console.error(e);process.exitCode=1});
