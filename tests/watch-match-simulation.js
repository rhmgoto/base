const vm = require("vm");
const {createGameContext} = require("./audit-harness");

const gameCount = Number(process.argv[2] || 20);
const seed = Number(process.argv[3] || 260717);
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
  const noContact = { strikeout: 0, walk: 0, hbp: 0 };
  const physicalResults = { wallHit: 0, fenceOver: 0, overFielderFly: 0, deepNonHomer: 0 };
  let currentContact = null;
  let currentResult = null;
  let currentGameIndex = -1;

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
    modeSelect.value = "watch";
    awayPresetSelect.value = "tigers";
    homePresetSelect.value = "dodgers";
    firstBatSelect.value = "away";
    inningsSelect.value = "3";
    stadiumSelect.value = "fireworks";
    selectedTeamPresetBySide = { ...defaultTeamPresetBySide };
    menuSelection = cloneMenuSelection(defaultMenuSelection);
    games.push({
      game: gameIndex + 1,
      away: "タイガース",
      home: "ドジャース",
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
    if (game.innings > 3) summary.extraInningGames += 1;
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
    requestedInnings: 3,
    stadium: stadiumPresets[currentStadiumId]?.name || currentStadiumId,
    teams: { away: "タイガース", home: "ドジャース" },
    games,
    byLabel,
    physicalResults,
    noContact,
    totals
  };
})()
`;

const result = vm.runInContext(simulationCode, context, { filename: "watch-match-simulation-eval.js" });
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
