// Exercise the real motion script in the game VM. Trace Canvas transforms
// instead of relying on screenshots for launch and bat-segment geometry.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const harness = fs.readFileSync(path.join(__dirname, "baserunning.js"), "utf8")
  .split("const unit = createGameContext();")[0];
const source = fs.readFileSync(path.join(root, "duel-motion.js"), "utf8");

function createContext(fail = false) {
  const game = new Function("require", "__dirname", harness + "\nreturn createGameContext(123);")(require, __dirname);
  game.loaded = [];
  game.Image = class {
    async decode() {
      if (fail) throw new Error("simulated missing sprite");
      const file = fs.readFileSync(path.join(root, this.src));
      this.width = this.naturalWidth = file.readUInt32BE(16);
      this.height = this.naturalHeight = file.readUInt32BE(20);
      game.loaded.push(this.src);
    }
  };
  game.Path2D = class {};
  game.document.createElement = () => ({ getContext: () => ({
    clip() {}, translate() {}, drawImage() {}, getImageData: () => ({ data: [] }), putImageData() {}
  }) });
  vm.runInContext(source, game, { filename: "duel-motion.js" });
  return game;
}

async function main() {
  const missing = createContext(true);
  await vm.runInContext("duelMotion.ready", missing);
  assert.ok(vm.runInContext('!duelMotion.bat("away") && !duelMotion.pitch("home")', missing));
  const game = createContext();
  await vm.runInContext("duelMotion.ready", game);
  assert.equal(game.loaded.length, 2);
  for (const prefix of ["pitcher", "batter_swing"]) {
    const dir = path.join(root, "assets", prefix + "_codex");
    const atlas = JSON.parse(fs.readFileSync(path.join(dir, prefix + ".json"), "utf8"));
    assert.ok(game.loaded.includes("assets/" + prefix + "_codex/" + atlas.sheet));
    const files = atlas.files || atlas.order.map((_, i) => "pitch_" + (i + 1) + ".png");
    assert.equal(files.length, 6);
    for (const filename of files) {
      const file = fs.readFileSync(path.join(dir, filename));
      assert.equal(file.readUInt32BE(16), atlas.frameWidth);
      assert.equal(file.readUInt32BE(20), atlas.frameHeight);
    }
  }
  game.assert = assert;
  vm.runInContext(`(() => {
    const stack = [];
    let m = [1,0,0,1,0,0], tip, held = [], calls = [];
    const point = (x,y) => [m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
    ctx.save = () => stack.push(m);
    ctx.restore = () => { m = stack.pop(); };
    ctx.translate = (x,y) => { m = [...m.slice(0,4), ...point(x,y)]; };
    ctx.scale = (x,y) => { m = [m[0]*x,m[1]*x,m[2]*y,m[3]*y,m[4],m[5]]; };
    ctx.rotate = a => {
      const [x,y,u,v,e,f] = m, c = Math.cos(a), s = Math.sin(a);
      m = [c*x+s*u,c*y+s*v,c*u-s*x,c*v-s*y,e,f];
    };
    ctx.createLinearGradient = () => ({ addColorStop() {} });
    ctx.drawImage = (img,...args) => calls.push([...m,...args]);
    ctx.bezierCurveTo = (x,y,u,v) => {
      if (x === u && y === -7 && v === 7) tip = point(x-2, 0);
    };
    drawBaseballIcon = (x,y) => held.push(point(x,y));
    const advanceTo = time => __advanceTime(time - performance.now());
    // Locate a landmark in a cropped sheet part after all Canvas transforms,
    // including the mirror for a left-handed pitcher.
    function landmark(width, height, offsetX, offsetY) {
      const call = calls.find(c => c[8] === width && c[9] === height);
      assert.ok(call, "Missing pitch part " + width + "x" + height);
      const [a,b,c,d,e,f] = call;
      const x = call[10] + offsetX, y = call[11] + offsetY;
      return [a*x+c*y+e, b*x+d*y+f];
    }
    modeSelect.value = "versus";
    startGame("versus");
    for (const side of ["R","L"]) {
      const left = side === "L";
      battingTeam = left ? "home" : "away";
      activePitcher = { ...activePitcher, throws: side };
      activeBatterSide = side;
      resetBall(); resetSwing(); inputLockedUntil = 0;
      pitcher.x = field.centerX + (left ? -83 : 83);
      batter.x = left ? 770 : 510;
      setPitcherReady();
      startPitch("normal");
      const launch = pendingPitch.releaseTime;
      assert.equal(launch - pitcher.windupTime, 940);
      const { startX, startY } = pendingPitch;
      held = [];
      const rubberY = pitcher.y + 72;
      const plantX = pitcher.x + (left ? -12 : 12);
      const plantY = rubberY + (494 - 425) * .3;
      function checkPlant(spike) {
        assert.ok(Math.hypot(spike[0]-plantX, spike[1]-plantY) < .01, "Lead foot slipped after landing");
      }
      for (const elapsed of [0,165,319,470,570,610,638]) {
        advanceTo(launch-940+elapsed);
        calls = [];
        drawPitcher(); drawBatter();
        if (elapsed >= 470) {
          const back = landmark(83,200,41,191);
          assert.ok(Math.abs(back[1]-rubberY) < .01, "Pivot foot slipped during leg lift");
        }
      }
      assert.equal(held.length, 0);
      const delivery = [640,660,695,725,751,752,820,880,906,925,939.999];
      let previousToe = -Infinity;
      for (const elapsed of delivery) {
        advanceTo(launch-940+elapsed);
        calls = [];
        drawPitcher();
        if (elapsed < 752) {
          const back = landmark(141,165,22,157);
          const front = landmark(80,213,40,208);
          assert.ok(Math.abs(back[1]-rubberY) < .01, "Pivot foot slid toward home");
          assert.ok(front[1] > previousToe && front[1] <= plantY + .01);
          previousToe = front[1];
        } else if (elapsed < 875) checkPlant(landmark(222,482,133,474));
        else if (elapsed < 920) checkPlant(landmark(203,477,88,469));
        else checkPlant(landmark(307,461,145,452));
      }
      assert.ok(Math.abs(previousToe-plantY) < .1);
      assert.equal(held.length, delivery.length);
      const [x,y] = held.at(-1);
      assert.ok(Math.hypot(x-startX,y-startY) < .01);
      const fingers = landmark(141,211,114,200);
      assert.ok(Math.hypot(fingers[0]-x,fingers[1]+ball.radius-y) < .01);
      advanceTo(launch);
      releasePendingPitch();
      for (const elapsed of [0,48,116,224,300]) {
        advanceTo(launch+elapsed);
        calls = [];
        drawPitcher();
        checkPlant(landmark(307,461,145,452));
      }
      assert.equal(held.length, delivery.length);
      assert.equal(ball.pitchStartTime, launch);
      assert.ok(ball.active && ball.inPitch);
      assert.equal(ball.x, startX);
      assert.equal(ball.y, startY);
      for (const type of ["strong","weak","grounder"]) {
        resetSwing();
        startSwing(performance.now(),type);
        for (const progress of [.42,.53,.62,.71,.82]) {
          advanceTo(swingState.startTime + progress * swingState.duration / batJudgmentSpeedMultiplier);
          const actual = getBatSegment(progress);
          tip = null;
          drawBatter();
          assert.ok(tip && Math.hypot(tip[0]-actual.x2,tip[1]-actual.y2)<.001, side + " " + type + " " + progress);
          assert.equal(stack.length,0);
        }
      }
      resetSwing(); startBuntStance();
      assert.ok(!duelMotion.bat(battingTeam));
      resetSwing(); hbpPose.active = true;
      assert.ok(!duelMotion.bat(battingTeam));
      hbpPose.active = false;
      finishPitch("ストライク","strike");
      resetBall(); resetSwing(); setPitcherReady();
      assert.ok(openPauseMenu(battingTeam));
      calls = [];
      drawBatter(); drawPitcher();
      const paused = calls;
      __advanceTime(2200);
      calls = [];
      drawBatter(); drawPitcher();
      assert.deepEqual(calls,paused);
      closePauseMenu();
      assert.ok(!swingState.isSwinging && !ball.inPitch && !pendingPitch);
    }
  })()`, game);
  console.log("Duel motion checks passed");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
