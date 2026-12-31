"use strict";
// node tests/pitch-distribution.js [games per level, multiple of 8]
// Only the away team's pitches are counted. Home bats at Lv3 throughout.
const fs = require("node:fs");
const path = require("node:path");
const { Worker, workerData, isMainThread } = require("node:worker_threads");
const { simulate, root } = require("./audit-harness");

function survey(level, games) {
  const clubs = ["dodgers", "tigers", "samurai", "allstar"];
  const pitches = [];
  let seed, game, club, pending, checked = 0, maxError = 0, thrown = 0, runs = 0;
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const release = releasePendingPitch, finish = cpuAI.finish;
  const middle = field.plateX;
  const half = getHomePlateEdgeXAtY(field.plateY, 1) - middle;
  assert.equal(gameRecords, null);
  // Replay the same release (including real scatter, not the nominal CPU plan)
  // with no bat or body in the way. updateBall uses no RNG in a watch match.
  function uninterrupted() {
    const original = ball, player = activePitcher, clock = gameClock.sampled, msg = message;
    const randomState = seed;
    try {
      activePitcher = { ...player };
      ball = { ...original, trail: [] };
      // Advance the raw clock in both runs. gameNow rounds sampled watch time.
      gameClock.sampled = clock;
      for (let i = 0; i < 500 && !hasBallPassedHomePlate(); ++i) {
        updateBall(tickMs);
        gameClock.sampled += tickMs;
      }
      assert.equal(seed, randomState);
      assert.ok(Number.isFinite(ball.plateCrossingX) && hasBallPassedHomePlate());
      return { x: ball.plateCrossingX, zone: +ball.touchedPlate, speed: ball.speedScale };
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
    pitches.push([level,game,club,p.balls,p.strikes,p.type,p.aim,p.gap,p.side,p.radius,
      kind,+reached,x,p.zone,+(Math.abs(ball.curvePower) > .01),ball.speedScale,p.speed,p.late]);
    pending = null;
  };
  for (game = 0; game < games; ++game) {
    seed = 471000 + game * 137;
    club = clubs[Math.floor(game / 2) % clubs.length];
    modeSelect.value = "watch";
    inningsSelect.value = "3";
    firstBatSelect.value = game % 2 ? "home" : "away";
    stadiumSelect.value = "fireworks";
    awayPresetSelect.value = homePresetSelect.value = club;
    assert(teamPresets[club]);
    for (const team of teamIds) applyTeamPresetMenuSelection(team, club);
    cpuAI.configure({away:level,home:3});
    gameClock.sampled = 10000;
    startGame("watch");
    assert.equal(gamePhase, "playing");
    assert.equal(firstBatTeam, firstBatSelect.value);
    assert.equal(currentStadiumId, "fireworks");
    assert.equal(maxInnings, 3);
    assert.equal(cpuAI.inspect().levels.away.index, level - 1);
    let ticks = 0;
    while (gamePhase !== "gameover") {
      assert(++ticks < 200000);
      gameClock.sampled += tickMs;
      update(tickMs);
    }
    assert(!pending);
    runs += scores.home;
  }
  assert.equal(pitches.length, thrown);
  assert(checked > 0 && maxError < 1e-6, "Uninterrupted trajectories must match the recorded crossings");
  return {level, games, half, checked, maxError, thrown, runs, pitches};
}

const dir = path.join(root, "backups", "pitch-distribution", process.argv[3] || "");
if (isMainThread) {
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
  const header = "level,game,club,balls,strikes,type,aim,gap,side,radius,result,reached,xOut,touchesPlate,bend,speedScale,plateSpeedScale,lateShift";
  fs.writeFileSync(path.join(workerData.dir, "lv" + level + "-" + games + ".csv"),
    [header,...pitches.map(row => row.join(","))].join("\n") + "\n");
}
