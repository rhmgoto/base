const vm = require("vm");
const {createGameContext} = require("./audit-harness");

const gameCount = Number(process.argv[2] || 32);
const seed = Number(process.argv[3] || 260717);
const teamAKey = process.argv[4] || "dodgers";
const teamBKey = process.argv[5] || "samurai";
const requestedInnings = Number(process.argv[6] || 9);
const context = createGameContext(seed);

const simulationCode = `
(() => {
  const frameMs = 1000 / 60;
  const maxFramesPerGame = 2500000;
  const battedLabels = [
    hitLabels.softGrounder,
    hitLabels.grounder,
    hitLabels.hardGrounder,
    hitLabels.scorchingGrounder,
    hitLabels.gapGrounder,
    hitLabels.lineEdgeGrounder,
    hitLabels.centerReturnGrounder,
    hitLabels.single,
    hitLabels.cleanHit,
    hitLabels.outfieldLiner,
    hitLabels.lineLiner,
    hitLabels.lineDrop,
    hitLabels.fenceLiner,
    hitLabels.frontDrop,
    hitLabels.lineEdge,
    hitLabels.centerReturnLiner,
    deepDriveLabel,
    superDeepDriveLabel,
    hitLabels.chaseFly,
    hitLabels.toweringFly,
    hitLabels.fenceEdgeFly,
    hitLabels.popup,
    hitLabels.routineFly,
    "バントゴロ",
    hitLabels.foul
  ];
  const resultKeys = ["out", "single", "double", "triple", "homer", "error", "foul", "foulOut", "other"];
  const byLabel = Object.fromEntries(battedLabels.map((label) => [
    label,
    { total: 0, ...Object.fromEntries(resultKeys.map((key) => [key, 0])), wallHit: 0, overFielderFly: 0, deepNonHomer: 0, runs: 0 }
  ]));
  const games = [];
  const seriesTeams = ["${teamAKey}", "${teamBKey}"];
  const battingTotals = Object.fromEntries(seriesTeams.map((team) => [team, {}]));
  const pitchingTotals = Object.fromEntries(seriesTeams.map((team) => [team, {}]));
  const teamTotals = Object.fromEntries(seriesTeams.map((team) => [team, {
    games: 0, wins: 0, losses: 0, runs: 0, runsAllowed: 0, hits: 0, homeRuns: 0,
    strikeouts: 0, walks: 0, hbp: 0, sacrificeBunts: 0, sacrificeFlies: 0,
    errorsReached: 0, shutouts: 0, scorelessGames: 0, oneRunGames: 0,
    extraInningGames: 0, mercyGames: 0, noHitters: 0, perfectGames: 0
  }]));
  const noContact = { strikeout: 0, walk: 0, hbp: 0 };
  const physicalResults = { wallHit: 0, fenceOver: 0, overFielderFly: 0, deepNonHomer: 0 };
  let currentContact = null;
  let currentResult = null;
  let currentGameIndex = -1;

  function addBattingRecord(teamKey, record) {
    if (!record || !(record.plateAppearances > 0)) return;
    const totals = battingTotals[teamKey];
    const aggregate = totals[record.id] || {
      id: record.id, name: record.name, games: 0, plateAppearances: 0, atBats: 0,
      runs: 0, hits: 0, rbi: 0, doubles: 0, triples: 0, homeRuns: 0,
      strikeouts: 0, walks: 0, hbp: 0, sacrificeBunts: 0, sacrificeFlies: 0,
      errorsReached: 0
    };
    aggregate.games += 1;
    ["plateAppearances", "atBats", "runs", "hits", "rbi", "doubles", "triples", "homeRuns",
      "strikeouts", "walks", "hbp", "sacrificeBunts", "sacrificeFlies", "errorsReached"]
      .forEach((stat) => { aggregate[stat] += record[stat] || 0; });
    totals[record.id] = aggregate;
  }

  function addPitchingRecord(teamKey, record) {
    if (!record || !((record.outs || 0) > 0 || (record.pitchCount || 0) > 0)) return;
    const totals = pitchingTotals[teamKey];
    const aggregate = totals[record.id] || {
      id: record.id, name: record.name, games: 0, gamesStarted: 0, wins: 0, losses: 0,
      saves: 0, holds: 0, outs: 0, pitchCount: 0, hitsAllowed: 0, homeRunsAllowed: 0,
      strikeouts: 0, walksAllowed: 0, runsAllowed: 0, earnedRunsAllowed: 0
    };
    aggregate.games += 1;
    aggregate.gamesStarted += Number(Boolean(record.started));
    aggregate.wins += Number(Boolean(record.win));
    aggregate.losses += Number(Boolean(record.loss));
    aggregate.saves += Number(Boolean(record.save));
    aggregate.holds += Number(Boolean(record.hold));
    ["outs", "pitchCount", "hitsAllowed", "homeRunsAllowed", "strikeouts", "walksAllowed", "runsAllowed", "earnedRunsAllowed"]
      .forEach((stat) => { aggregate[stat] += record[stat] || 0; });
    totals[record.id] = aggregate;
  }

  function summarizeBattingRecord(record) {
    const singles = Math.max(0, record.hits - record.doubles - record.triples - record.homeRuns);
    const obpDenominator = record.atBats + record.walks + record.hbp + record.sacrificeFlies;
    const obp = obpDenominator ? (record.hits + record.walks + record.hbp) / obpDenominator : 0;
    const slg = record.atBats ? (singles + record.doubles * 2 + record.triples * 3 + record.homeRuns * 4) / record.atBats : 0;
    return {
      ...record,
      average: record.atBats ? record.hits / record.atBats : 0,
      onBasePercentage: obp,
      sluggingPercentage: slg,
      ops: obp + slg
    };
  }

  function summarizePitchingRecord(record) {
    return {
      ...record,
      innings: formatPitcherInningsFromOuts(record.outs),
      era: record.outs ? record.earnedRunsAllowed * 27 / record.outs : null,
      whip: record.outs ? (record.walksAllowed + record.hitsAllowed) * 3 / record.outs : null,
      strikeoutsPerNine: record.outs ? record.strikeouts * 27 / record.outs : null
    };
  }

  function ensureLabel(label) {
    if (!byLabel[label]) {
      byLabel[label] = { total: 0, ...Object.fromEntries(resultKeys.map((key) => [key, 0])), wallHit: 0, overFielderFly: 0, deepNonHomer: 0, runs: 0 };
    }
    return byLabel[label];
  }


  const originalShowBattingFeedback = showBattingFeedback;
  showBattingFeedback = function(contact, result = {}) {
    currentContact = {
      label: result?.label || result?.battedProfile?.label || "打球",
      team: battingTeam,
      batter: activeBatter?.name || "",
      inning,
      half
    };
    return originalShowBattingFeedback(contact, result);
  };

  // A result is committed once, after all runner and throw animations.
  // Read the official batter outcome rather than parsing transient effects.
  const originalPA = recordBatterPlateAppearance;
  recordBatterPlateAppearance = function(result, options) {
    currentResult = result;
    return originalPA(result, options);
  };
  const originalFinishDefensePlay = finishDefensePlay;
  finishDefensePlay = function() {
    const play = defenseState;
    if (play.pickoff || play.resolved) return originalFinishDefensePlay();
    const event = currentContact || { label: play.battedBall?.label || "打球" };
    const scoreBefore = { ...scores };
    currentResult = null;
    const returnValue = originalFinishDefensePlay();
    // Waiting for a tag, return, error recovery or the 900 ms hold is not
    // another batted ball. The engine can also replace defenseState here.
    if (!play.resolved) return returnValue;
    const finalResult = play.foulPlay ? (play.outcome?.caught ? "foulOut" : "foul")
      : ["sacrificeBunt","sacrificeFly","fielderChoice"].includes(currentResult) ? "out"
      : resultKeys.includes(currentResult) ? currentResult : "other";
    const entry = ensureLabel(event.label);
    const battedBall = play.battedBall;
    const wasWallHit = Boolean(battedBall?.wallHit);
    const wasFenceOver = Boolean(battedBall?.fenceOver);
    const wasOverFielderFly = Boolean(battedBall?.battedProfile?.unifiedOverFielderFly);
    const wasDeepNonHomer = Boolean(battedBall?.isDeep && !wasFenceOver);
    entry.total += 1;
    entry[finalResult] += 1;
    entry.wallHit += Number(wasWallHit);
    entry.overFielderFly += Number(wasOverFielderFly);
    entry.deepNonHomer += Number(wasDeepNonHomer);
    entry.runs += Math.max(0, scores.away - scoreBefore.away) + Math.max(0, scores.home - scoreBefore.home);
    physicalResults.wallHit += Number(wasWallHit);
    physicalResults.fenceOver += Number(wasFenceOver);
    physicalResults.overFielderFly += Number(wasOverFielderFly);
    physicalResults.deepNonHomer += Number(wasDeepNonHomer);
    games[currentGameIndex].battedBalls += 1;
    games[currentGameIndex].results[finalResult] = (games[currentGameIndex].results[finalResult] || 0) + 1;
    currentContact = null;
    return returnValue;
  };


  for (let gameIndex = 0; gameIndex < ${gameCount}; gameIndex += 1) {
    currentGameIndex = gameIndex;
    const awayKey = gameIndex % 2 === 0 ? "${teamAKey}" : "${teamBKey}";
    const homeKey = gameIndex % 2 === 0 ? "${teamBKey}" : "${teamAKey}";
    modeSelect.value = "watch";
    awayPresetSelect.value = awayKey;
    homePresetSelect.value = homeKey;
    firstBatSelect.value = "away";
    inningsSelect.value = "${requestedInnings}";
    stadiumSelect.value = "fireworks";
    selectedTeamPresetBySide = { ...defaultTeamPresetBySide };
    menuSelection = cloneMenuSelection(defaultMenuSelection);
    games.push({
      game: gameIndex + 1,
      awayKey,
      homeKey,
      away: teamPresets[awayKey].label,
      home: teamPresets[homeKey].label,
      awayRuns: 0,
      homeRuns: 0,
      innings: 0,
      battedBalls: 0,
      strikeouts: 0,
      walks: 0,
      hbp: 0,
      results: {}
    });
    currentContact = null;
    currentResult = null;
    startGame("watch");
    if (!cpuAI?.live() || !computerPitchPlan?.humanControls) throw new Error("Missing live CPU strategy");

    let frames = 0;
    while (gamePhase !== "gameover" && frames < maxFramesPerGame) {
      __advanceTime(frameMs);
      update(frameMs);
      frames += 1;
    }
    if (gamePhase !== "gameover") {
      throw new Error(\`game \${gameIndex + 1} did not finish after \${frames} frames\`);
    }
    const game = games[gameIndex];
    const players = [...getBattingGameRecordEntries("away"), ...getBattingGameRecordEntries("home")];
    const total = key => players.reduce((sum, record) => sum + (record[key] || 0), 0);
    for (const [key, stat] of [["strikeout","strikeouts"],["walk","walks"],["hbp","hbp"]]) {
      game[stat] = total(stat);
      noContact[key] += game[stat];
    }
    const fairOrCaught = game.battedBalls - (game.results.foul || 0);
    if (fairOrCaught + game.strikeouts + game.walks + game.hbp !== total("plateAppearances")) {
      throw new Error("Game " + game.game + " batted balls do not reconcile with plate appearances");
    }
    const hits = ["single","double","triple","homer"].reduce((n,k)=>n + (game.results[k] || 0),0);
    if (hits !== total("hits")) throw new Error("Game " + game.game + " hit count mismatch");
    games[gameIndex].awayRuns = scores.away;
    games[gameIndex].homeRuns = scores.home;
    games[gameIndex].innings = inning;
    games[gameIndex].frames = frames;
    games[gameIndex].message = message;
    games[gameIndex].lineScore = { away: [...inningScores.away], home: [...inningScores.home] };
    games[gameIndex].awayHits = getTeamHitsFromBatters("away");
    games[gameIndex].homeHits = getTeamHitsFromBatters("home");
    games[gameIndex].awayAchievement = getPitchingAchievement("away", true)?.label || null;
    games[gameIndex].homeAchievement = getPitchingAchievement("home", true)?.label || null;
    getBattingGameRecordEntries("away").forEach((record) => addBattingRecord(awayKey, record));
    getBattingGameRecordEntries("home").forEach((record) => addBattingRecord(homeKey, record));
    getPitcherGameRecordEntries("away").forEach((record) => addPitchingRecord(awayKey, record));
    getPitcherGameRecordEntries("home").forEach((record) => addPitchingRecord(homeKey, record));

    [["away", awayKey, homeKey], ["home", homeKey, awayKey]].forEach(([side, teamKey, opponentKey]) => {
      const opponentSide = side === "away" ? "home" : "away";
      const ownRuns = scores[side];
      const opponentRuns = scores[opponentSide];
      const summary = teamTotals[teamKey];
      summary.games += 1;
      summary.runs += ownRuns;
      summary.runsAllowed += opponentRuns;
      summary.hits += getTeamHitsFromBatters(side);
      const battingEntries = getBattingGameRecordEntries(side);
      summary.homeRuns += battingEntries.reduce((sum, record) => sum + (record.homeRuns || 0), 0);
      summary.strikeouts += battingEntries.reduce((sum, record) => sum + (record.strikeouts || 0), 0);
      summary.walks += battingEntries.reduce((sum, record) => sum + (record.walks || 0), 0);
      summary.hbp += battingEntries.reduce((sum, record) => sum + (record.hbp || 0), 0);
      summary.sacrificeBunts += battingEntries.reduce((sum, record) => sum + (record.sacrificeBunts || 0), 0);
      summary.sacrificeFlies += battingEntries.reduce((sum, record) => sum + (record.sacrificeFlies || 0), 0);
      summary.errorsReached += battingEntries.reduce((sum, record) => sum + (record.errorsReached || 0), 0);
      summary.wins += Number(ownRuns > opponentRuns);
      summary.losses += Number(ownRuns < opponentRuns);
      summary.shutouts += Number(ownRuns > opponentRuns && opponentRuns === 0);
      summary.scorelessGames += Number(ownRuns === 0);
      summary.oneRunGames += Number(Math.abs(ownRuns - opponentRuns) === 1);
      summary.extraInningGames += Number(inning > ${requestedInnings});
      summary.mercyGames += Number(message.includes("コールドゲーム"));
      const achievement = getPitchingAchievement(side, true);
      summary.noHitters += Number(achievement?.label === "ノーヒットノーラン");
      summary.perfectGames += Number(achievement?.label === "完全試合");
    });
  }

  const totals = games.reduce((summary, game) => {
    summary.awayRuns += game.awayRuns;
    summary.homeRuns += game.homeRuns;
    summary.battedBalls += game.battedBalls;
    summary.strikeouts += game.strikeouts;
    summary.walks += game.walks;
    summary.hbp += game.hbp;
    if (game.awayRuns > game.homeRuns) summary.awayWins += 1;
    else if (game.homeRuns > game.awayRuns) summary.homeWins += 1;
    else summary.ties += 1;
    if (game.innings > ${requestedInnings}) summary.extraInningGames += 1;
    Object.entries(game.results).forEach(([key, value]) => {
      summary.results[key] = (summary.results[key] || 0) + value;
    });
    return summary;
  }, {
    awayWins: 0,
    homeWins: 0,
    ties: 0,
    awayRuns: 0,
    homeRuns: 0,
    extraInningGames: 0,
    battedBalls: 0,
    strikeouts: 0,
    walks: 0,
    hbp: 0,
    results: {}
  });

  return {
    seed: ${seed},
    requestedInnings: ${requestedInnings},
    stadium: stadiumPresets[currentStadiumId]?.name || currentStadiumId,
    teams: Object.fromEntries(seriesTeams.map((team) => [team, teamPresets[team].label])),
    games,
    teamTotals,
    battingTotals: Object.fromEntries(seriesTeams.map((team) => [team, Object.values(battingTotals[team]).map(summarizeBattingRecord).sort((a, b) => b.ops - a.ops)])),
    pitchingTotals: Object.fromEntries(seriesTeams.map((team) => [team, Object.values(pitchingTotals[team]).map(summarizePitchingRecord).sort((a, b) => b.outs - a.outs)])),
    byLabel,
    physicalResults,
    noContact,
    totals
  };
})()
`;

const result = vm.runInContext(simulationCode, context, { filename: "watch-match-simulation-eval.js" });
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
