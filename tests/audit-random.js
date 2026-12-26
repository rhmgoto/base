// Full contact-to-resolution replays. node tests/audit-random.js [count] [first seed]
const { simulate } = require("./audit-harness");
const size = Number(process.argv[2] || 10000);
const seed = Number(process.argv[3] || 41000);
function randomPlays(size, firstSeed) {
  const dt = 1000 / 60;
  const labels = Object.keys(hitLabels).filter(key => key !== "foul");
  const stats = { relays:0, recoveries:0, relief:0, maxSwitches:0, ground:0, groundOut:0, air:0, airOut:0, dp:0, participants:0, hr:0, hits:0, fair:0, plays: 0, frames: 0, catches: 0, errors: 0, throws: 0, runs: 0, outs: 0, doubles: 0, triples: 0, failures: 0 };
  const baseNames = ["first", "second", "third"];
  const ids = () => Object.values(bases).filter(Boolean).map(r => r.id);
  const finishHalf = changeSide;
  let end;
  changeSide = function() {
    end = { ids: ids(), outs: count.outs };
    return finishHalf();
  };
  const rating = () => Math.floor(Math.random() * 10) + 1;
  const xy = o => o && [o.x, o.y, o.targetBase, o.currentBase, o.arrivalTime, o.isOut];
  for (let n = 0; n < size; n++) {
    const seed = firstSeed + n;
    let rng = seed >>> 0;
    Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);
    const mask = seed % 8, outs = Math.floor(seed / 8) % 3;
    const key = labels[Math.floor(Math.random() * labels.length)];
    const power = .18 + 2.15 * Math.random();
    const direction = normalize({x: (Math.random() * 2 - 1) * 1.07, y: -1});
    const profile = { quality: Math.random(), unifiedDistanceRatio: .12 + Math.random() * 1.08,
      launchAngle: -11 + Math.random() * 74, isBunt: seed % 41 === 0 };
    modeSelect.value = "watch";
    startGame("watch");
    count.outs = outs;
    baseNames.forEach((b,i) => {
      if (mask & (1 << i)) bases[b] = makeBaseRunner({ id:"R"+i, name:"R"+i, run:rating() });
    });
    activeBatter = { ...activeBatter, run:rating(), power:rating() };
    selected.home.batters = selected.home.batters.map(entry => ({...entry,player:{
      ...entry.player, infieldDefense:rating(),outfieldDefense:rating(),arm:rating()
    }}));
    const initial = { ...bases }, batter = activeBatter;
    const before = ids().concat(batter.id);
    end = null;
    let original, primary, swaps=0, relay=false;
    let ticks = 0, play, previous, error = false, threw = false;
    try {
      startDefensePlay(hitLabels[key], "hit", power, 0, direction, profile);
      play = defenseState;
      while (gamePhase === "defense") {
        if (++ticks > 3600) throw Error("play did not resolve");
        if (ticks % 15 === 1) previous = [ticks, ball.x, ball.y, play.chosenFielder?.role,
          play.throw?.targetBase, play.heldBallBase, xy(play.runner), ...play.baseRunners.map(xy)];
        __advanceTime(dt);
        update(dt);
        stats.frames++;
        error ||= !!(play.errorRecovery || play.outcome?.fieldingError);
        threw ||= Number.isFinite(play.throw?.endTime);
        if (!Number.isFinite(ball.x + ball.y) || count.outs < 0 || count.outs > 3) throw Error("invalid ball or count");
        if (play.errorRecovery) original=play.errorRecovery.originalRole;
        relay ||= !!play.throw?.relay;
        if (play.active && ticks % 6 === 0) {
          if (play.coverage) {
            const {jobs,cover}=play.coverage;
            let chosen=0;
            for(const f of play.fielders) {
              const job=jobs[f.role];
              if(!job || !Number.isFinite(job.aim.x+job.aim.y))throw Error("invalid assignment");
              if(job.kind==="primary")chosen++;
              if(job.kind==="relay" && isPastOutfieldFence(job.aim))throw Error("relay outside fence");
              if(Math.hypot(f.vx||0,f.vy||0)>getFielderSpeed(f)+.01) throw Error("fielder speed " +f.role);
            }
            if(chosen>1 || !cover[play.coverage.destination])throw Error("coverage");
            if(primary && primary!==play.coverage.primary)swaps++;
            primary=play.coverage.primary;
            if(swaps>26)throw Error("role cycling");
            if(play.throw?.relay && play.throw.relay.release>=play.throw.endTime)throw Error("late relay");
          }
          if (play.throw?.active && play.rundown?.moving) throw Error("two ball owners");
          if (play.active && !play.resolved && ball.inPitch) throw Error("pitch in play");
          for (const actor of [play.runner, ...play.baseRunners, ...play.fielders]) {
            if (actor && !Number.isFinite(actor.x + actor.y)) throw Error("invalid player coordinates");
          }
        }
      }
      const after = end || { ids: ids(), outs: count.outs };
      if (end && (ids().length || count.outs || count.balls || count.strikes)) throw Error("half not reset");
      const retired = after.outs - outs, runs = scores.away + scores.home;
      const total = after.ids.length + runs + retired;
      if (retired < 0 || retired > 3 - outs || runs < 0 || new Set(after.ids).size !== after.ids.length
          || after.ids.some(id => !before.includes(id)) || total > before.length
          || (!play.foulPlay && after.outs !== 3 && total !== before.length)) {
        throw Error(JSON.stringify({ before, after, runs, retired }));
      }
      const removed = (play.completedThrowOuts || []).map(o=>o.runner?.id).filter(Boolean);
      if (!end && removed.some(id => after.ids.includes(id))) throw Error("retired runner retained");
      if (original) {
        stats.recoveries++;
        if(play.chosenFielder?.role!==original)stats.relief++;
      }
      if(relay)stats.relays++;
      stats.maxSwitches=Math.max(stats.maxSwitches,swaps);
      if (threw) stats.throws++;
      if (error) stats.errors++;
      if (play.outcome?.caught) stats.catches++;
      stats.runs += runs;
      stats.outs += retired;
      stats.plays++;
      const rec = batterGameRecords.away[batter.id];
      if(!play.foulPlay) {
        stats.fair++;
        stats.participants += before.length;
        stats.hits+=rec?.hits || 0;
        stats.hr+=rec?.homeRuns || 0;
        if (retired>=2) stats.dp++;
        if (play.battedBall.isGrounder) {
          stats.ground++;
          if(retired) stats.groundOut++;
        } else {
          stats.air++;
          if(play.outcome?.caught && !play.outcome.needsThrow)stats.airOut++;
        }
      }
      stats.doubles += rec?.doubles || 0;
      stats.triples += rec?.triples || 0;
    } catch (e) {
      stats.failures++;
      if (stats.failures <= 12) console.error(JSON.stringify({ seed, replay: "node tests/audit-random.js 1 " + seed,
        key, direction, power, profile, mask, outs, initial, batter: [batter.id,batter.run,batter.power], ticks,
        previous, input:"CPU", message, gamePhase, scores, count, ball:xy(ball), hit:play?.battedBall?.target, outcome:play?.outcome?.label,
        fielders: play?.fielders.map(p => [p.role,p.arm,p.fielding,...xy(p)]), runners: [xy(play?.runner),...(play?.baseRunners||[]).map(xy)],
        errors:e.stack }));
    }
    if ((n + 1) % 500 === 0) console.error(n + 1, stats.failures);
  }
  return stats;
}
const results = simulate(seed, randomPlays, size, seed);
console.log(JSON.stringify(results));
if (results.failures) process.exitCode = 1;
