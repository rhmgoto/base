"use strict";
// node tests/pitch-distribution.js [games per level, multiple of 8] [output subfolder]
// Only the away team's pitches are counted. Home bats at Lv3 throughout.
const fs = require("node:fs");
const path = require("node:path");
const { Worker, workerData, isMainThread } = require("node:worker_threads");
const { simulate, root } = require("./audit-harness");

function survey(level, games, battingLevel = 3, response = false, walkAudit = null) {
  const clubs = ["dodgers", "tigers", "samurai", "allstar"];
  const pitches = [];
  let seed, game, club, pending, checked = 0, maxError = 0, thrown = 0, runs = 0;
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const release = releasePendingPitch, finish = cpuAI.finish;
  const middle = field.plateX;
  const half = getHomePlateEdgeXAtY(field.plateY, 1) - middle;
  assert.equal(gameRecords, null);
  // Link the official scorer to the last pitch, including delayed fielding
  // outcomes. A "hit" at the instant of contact need not become a base hit.
  let last, gameStart;
  let intentional;
  if (walkAudit?.takeOutside) {
    // Counterfactual in the isolated test engine only. The original read
    // and movement still run. Veto an actual swing on an off-plate path.
    const observe = BaseballStrategy.observe;
    BaseballStrategy.observe = function(...args) {
      const read = observe(...args);
      if (pending && !pending.zone && read && read.action !== "wait" && read.action !== "take") {
        return {...read,action:"take",method:"take"};
      }
      return read;
    };
  }
  if (response) {
    const score = recordBatterPlateAppearance;
    recordBatterPlateAppearance = function(result, options) {
      if (walkAudit && result === "walk" && count.balls < 4) intentional[battingTeam]++;
      // Intentional walks may be awarded without a pitch.
      if (battingTeam === "home" && result !== "walk") {
        assert(last && !last.pa && last.batter === activeBatter.id && !pending);
        last.pa = result;
        last.ab = +!["walk","hbp","sacrificeFly","sacrificeBunt"].includes(result);
        last.hit = +scoringHitTypes.has(result);
      }
      return score(result, options);
    };
  }
  // Replay the same release (including real scatter, not the nominal CPU plan)
  // with no bat or body in the way. updateBall uses no RNG in a watch match.
  function uninterrupted() {
    const original = ball, player = activePitcher, clock = gameClock.sampled, msg = message;
    const randomState = seed;
    try {
      activePitcher = { ...player };
      ball = { ...original, trail: [] };
      const startY = ball.y;
      let bendStart = null, speedStart = null;
      let firstBend = 0, firstSpeed = 0, bendSwitch = null, speedSwitch = null;
      let reversedCurve = false, left = false, right = false;
      for (let i = 0; i < 500 && !hasBallPassedHomePlate(); ++i) {
        const travel = (ball.y - startY) / (field.plateY - startY);
        const speed = ball.speedScale, curve = ball.curvePower;
        const x = ball.x;
        updateBall(tickMs);
        if (travel < 1) {
          left ||= ball.x < x;
          right ||= ball.x > x;
          if (curve !== ball.curvePower) {
            bendStart ??= travel;
            firstBend ||= Math.sign(ball.curvePower - curve);
            if ((ball.curvePower - curve) * firstBend < 0) bendSwitch ??= travel;
            reversedCurve ||= ball.curvePower * firstBend < 0;
          }
          if (speed !== ball.speedScale) {
            speedStart ??= travel;
            firstSpeed ||= Math.sign(ball.speedScale - speed);
            if ((ball.speedScale - speed) * firstSpeed < 0) speedSwitch ??= travel;
          }
        }
        // Advance the raw clock in both runs. gameNow rounds sampled watch time.
        gameClock.sampled += tickMs;
      }
      assert.equal(seed, randomState);
      assert.ok(Number.isFinite(ball.plateCrossingX) && hasBallPassedHomePlate());
      return { x: ball.plateCrossingX, zone: +ball.touchedPlate, speed: ball.speedScale,
        bendStart, speedStart, curve: Math.sign(ball.curvePower),
        firstBend, firstSpeed, bendSwitch, speedSwitch, reversedCurve, turns: left && right };
    } finally {
      activePitcher = player;
      ball = original;
      gameClock.sampled = clock;
      message = msg;
    }
  }
  releasePendingPitch = function() {
    const throwing = pendingPitch && fieldingTeam() === "away";
    release();
    if (!throwing || !ball.inPitch) return;
    assert(!pending);
    thrown++;
    const decision = computerPitchPlan.decision;
    const flight = uninterrupted();
    const shift = computerPitchPlan.speedChangeSegments[0];
    const sign = -getPullSide();
    pending = { balls: count.balls, strikes: count.strikes, speed: flight.speed,
      motion: [flight.bendStart, flight.speedStart, flight.curve * sign,
        (ball.targetX - middle) * sign, decision.edgeFraction, +!!shift?.holdToPlate,
        flight.firstBend * sign, flight.firstSpeed, flight.bendSwitch, flight.speedSwitch,
        +flight.reversedCurve, +flight.turns, activePitcher.name, activeBatter.name, decision.goal],
      late: shift?.holdToPlate && shift.start >= .70 ? shift.direction : 0,
      type: currentPitchType, aim: decision.course, gap: decision.outsideBalls || 0,
      side: activeBatterSide, radius: ball.radius, sign, x: flight.x, zone: flight.zone };
  };
  cpuAI.finish = function(kind, ...rest) {
    finish(kind, ...rest);
    if (!pending) return;
    const p = pending, record = cpuAI.lastPitch();
    assert(record && p.type === record.type && p.aim === record.course);
    const reached = record.actual.atPlate;
    if (reached) {
      checked++;
      maxError = Math.max(maxError, Math.abs(record.actual.x - p.x));
    }
    const x = ((reached ? record.actual.x : p.x) - middle) * p.sign;
    if (response) {
      const swing = cpuAI.inspect().history.home.at(-1);
      assert(swing.kind === kind && swing.batter === activeBatter.id);
      const [bend, speed,,,,, dir, shift, bendSwitch, speedSwitch,, turns] = p.motion;
      last = {level,battingLevel,game,club,batter:swing.batter,pitcher:swing.pitcher,
        b:p.balls,s:p.strikes,type:p.type,x,zone:p.zone,bend,speed,dir,shift,bendSwitch,speedSwitch,turns,
        kind,swing:+swing.swing,miss:+swing.miss,bunt:+swing.bunt,pa:null,ab:0,hit:0,
        seenBend:swing.reverseBend,seenSpeed:swing.reverseSpeed,readDelay:swing.readDelay};
      pitches.push(last);
    } else {
      pitches.push([level,game,club,p.balls,p.strikes,p.type,p.aim,p.gap,p.side,p.radius,
        kind,+reached,x,p.zone,+(Math.abs(ball.curvePower) > .01),ball.speedScale,p.speed,p.late,...p.motion]);
    }
    pending = null;
  };
  for (game = 0; game < games; ++game) {
    last = null;
    gameStart = pitches.length;
    if (walkAudit) intentional = {away:0,home:0};
    seed = 471000 + game * 137;
    if (response) seed += level * 1000000 + battingLevel * 10000000;
    club = clubs[Math.floor(game / 2) % clubs.length];
    modeSelect.value = "watch";
    inningsSelect.value = "3";
    firstBatSelect.value = game % 2 ? "home" : "away";
    stadiumSelect.value = "fireworks";
    awayPresetSelect.value = homePresetSelect.value = club;
    assert(teamPresets[club]);
    for (const team of teamIds) applyTeamPresetMenuSelection(team, club);
    cpuAI.configure({away:level,home:battingLevel});
    gameClock.sampled = 10000;
    startGame("watch");
    assert.equal(gamePhase, "playing");
    assert.equal(firstBatTeam, firstBatSelect.value);
    assert.equal(currentStadiumId, "fireworks");
    assert.equal(maxInnings, 3);
    assert.equal(cpuAI.inspect().levels.away.index, level - 1);
    assert.equal(cpuAI.inspect().levels.home.index, battingLevel - 1);
    let ticks = 0;
    while (gamePhase !== "gameover") {
      assert(++ticks < 200000);
      gameClock.sampled += tickMs;
      update(tickMs);
    }
    assert(!pending);
    if (response) {
      const records = Object.values(batterGameRecords.home);
      const rows = pitches.slice(gameStart);
      if (walkAudit) {
        const totals = {};
        for (const team of teamIds) {
          const sum = key => Object.values(batterGameRecords[team]).reduce((n,r)=>n+r[key],0);
          totals[team] = {pa:sum("plateAppearances"),bb:sum("walks")-intentional[team],
            ibb:intentional[team],hbp:sum("hbp")};
        }
        assert.equal(totals.home.bb,rows.filter(p=>p.b===3 && p.kind==="ball").length);
        assert.equal(totals.home.pa,rows.filter(p=>p.pa).length+totals.home.bb+totals.home.ibb);
        walkAudit.games.push(totals);
      }
      for (const [fieldName, key] of [["hits","hit"],["atBats","ab"]]) {
        assert.equal(rows.filter(r => r[key]).length, records.reduce((n,r) => n+r[fieldName],0));
      }
    }
    runs += scores.home;
  }
  assert.equal(pitches.length, thrown);
  assert(checked > 0 && maxError < 1e-6, "Uninterrupted trajectories must match the recorded crossings");
  return {level, games, half, checked, maxError, thrown, runs, pitches};
}

const dir = path.join(root, "backups", "pitch-distribution", process.argv[3] || "");
if (require.main !== module) {
  module.exports = {survey};
} else if (isMainThread) {
  const games = Number(process.argv[2] ?? 200);
  if (!Number.isInteger(games) || games < 8 || games % 8) throw new Error("Use a positive multiple of 8.");
  fs.mkdirSync(dir, {recursive:true});
  for (let level = 1; level <= 5; level++) {
    const job = new Worker(__filename, {workerData: {level,games,dir}});
    job.on("exit", code => { if (code) process.exitCode = code; });
  }
} else {
  const {level,games} = workerData;
  const {pitches,...info} = simulate(321, survey, level, games);
  console.log(JSON.stringify(info));
  const header = "level,game,club,balls,strikes,type,aim,gap,side,radius,result,reached,xOut,touchesPlate,bend,speedScale,plateSpeedScale,lateShift"
    + ",bendStart,speedStart,bendOut,straightXOut,edgeFraction,holdToPlate"
    + ",firstBendOut,firstSpeed,bendSwitch,speedSwitch,reversedCurve,turns,pitcher,batter,goal";
  fs.writeFileSync(path.join(workerData.dir, "lv" + level + "-" + games + ".csv"),
    [header,...pitches.map(row => row.join(","))].join("\n") + "\n");
}
