// Reproducible, full CPU games. Usage: node tests/audit-series.js 100 2312
const { simulate } = require("./audit-harness");
const seed = Number(process.argv[3] || 2312);
const size = Number(process.argv[2] || 100);


function series(countGames, seed) {
  const frame = 1000 / 60;
  const rows = [];
  let row, randomState;
  Math.random = () => ((randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0) / 4294967296);
  const steal = recordMvpStealResult;
  recordMvpStealResult = function(runner, out, before) {
    row.attempts++;
    if (!out) row.stolen++;
    return steal(runner, out, before);
  };
  const fields = ["atBats", "hits", "doubles", "triples", "homeRuns", "strikeouts", "walks", "groundedIntoDoublePlays", "errorsReached"];
  for (let i = 0; i < countGames; i++) {
    randomState = seed + i;
    row = { seed: randomState, attempts: 0, stolen: 0, ballsInPlay: 0, errors: 0 };
    modeSelect.value = "watch";
    inningsSelect.value = "3";
    startGame("watch");
    assert.equal(gamePhase,"playing");
    let frames = 0, defense = null;
    let hadError = false;
    while (gamePhase !== "gameover") {
      if (++frames > 180000) throw Error(JSON.stringify({ seed: row.seed, gamePhase, inning, half, count, message, scores }));
      __advanceTime(frame);
      update(frame);
      if (gamePhase === "defense") {
        if (defense !== defenseState) {
          defense = defenseState;
          hadError = false;
          if (defense.battedBall) row.ballsInPlay++;
        }
        if (!hadError && (defense.errorRecovery || defense.outcome?.fieldingError)) {
          row.errors++;
          hadError = true;
        }
      }
      if (frames % 30 === 0) {
        assert.ok(count.outs >= 0 && count.outs <= 3 && Number.isFinite(ball.x + ball.y), "seed " + row.seed);
        for (const s of teamIds) assert.ok(Number.isInteger(scores[s]) && scores[s] >= 0);
      }
    }
    row.frames = frames;
    row.runs = scores.away + scores.home;
    const entries = teamIds.flatMap(id => Object.values(batterGameRecords[id]));
    for (const k of fields) row[k] = entries.reduce((n, rec) => n + (rec[k] || 0), 0);
    row.singles = row.hits - row.doubles - row.triples - row.homeRuns;
    assert.ok(row.singles >= 0);
    const final = () => JSON.stringify([gamePhase, scores, count, bases, batterGameRecords, inning, half]);
    const snapshot = final();
    for (let j = 0; j < 120; j++) { __advanceTime(frame); update(frame); }
    assert.equal(final(), snapshot, "Game changed after end, seed " + row.seed);
    rows.push(row);
    if ((i + 1) % 10 === 0) console.error("Completed", i + 1);
  }
  const total = {};
  for (const key of Object.keys(row)) if (key !== "seed") total[key] = rows.reduce((n, r) => n + r[key], 0);
  return { size: rows.length, total, average: total.hits / total.atBats, seconds: total.frames / 60 / rows.length, rows };
}
console.log(JSON.stringify(simulate(seed, series, size, seed), null, 2));
