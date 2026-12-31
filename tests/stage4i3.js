"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { root, simulateWith } = require("./audit-harness");
const extension = ["pp-records", "game-records"].map(file =>
  fs.readFileSync(path.join(root, file + ".js"), "utf8")).join("\n");

simulateWith(extension, 6717, function registrationAndChanges() {
  modeSelect.value = "versus";
  firstBatSelect.value = "away";
  awayPresetSelect.value = homePresetSelect.value = "dodgers";
  applyTeamPresetMenuSelection("away", "dodgers");
  applyTeamPresetMenuSelection("home", "dodgers");
  const full = cloneTeamSelection(menuSelection.home);
  assert.equal(getDefaultTeamPointLimit(), 66);
  assert.equal(getMenuTeamCost("home"), 66);
  assert.equal(getMenuBenchTeamCost("home"), 4);
  assert.deepEqual(pitcherRoles.map(role => full[role]),
    ["yamamoto", "ediaz", "dreyer", "robleski", "knack", "halvorsen", "stewart", "enriquez"]);
  assert.deepEqual(full.lineupOrder.map(role => full[role]),
    ["otani", "betts", "freeman", "willsmith", "tucker", "kimhyesong", "muncy"]);
  const old = cloneTeamSelection(teamPresets.tigers.selection);
  assert.equal(old.pitcher8, "");
  applyRosterPayload({ version: 3, batters, catchers, pitchers: pitchers.filter(p => !["stewart", "dreyer"].includes(p.id)) });
  assert(pitchers.some(p => p.id === "stewart") && pitchers.some(p => p.id === "dreyer"));
  for (const slots of [[], [6], [1, 4], [0, 1, 2, 3], [0, 1, 2, 3, 4, 5, 6]]) {
    menuSelection.home = cloneTeamSelection(full);
    reliefPitcherRoles.forEach((role, i) => {
      if (!slots.includes(i)) menuSelection.home[role] = "";
    });
    updateMenuPointStatus();
    assert.equal(startButton.disabled, slots.length === 0);
    startGame("versus");
    assert.equal(gamePhase, slots.length ? "playing" : "menu");
    assert.equal(selected.home.pitchers.length, slots.length + 1);
    assert.deepEqual(selected.home.pitchers.slice(1).map(p => p.rosterRole), slots.map(i => reliefPitcherRoles[i]));
    showMenu();
  }
  const replace = (role, playerId) => selectMenuPlayer({ dataset: { team: "home", role, playerId, kind: "pitcher" } });
  menuSelection.home = cloneTeamSelection(full);
  replace("pitcher8", "");
  assert.equal(menuSelection.home.pitcher8, "");
  assert.equal(getMenuTeamCost("home"), 64);
  replace("pitcher8", "ediaz");
  assert.equal(menuSelection.home.pitcher8, "");
  replace("pitcher8", "shohei");
  assert.equal(menuSelection.home.pitcher8, "");
  for (const [id, invalid] of [["ediaz", "重複"], ["shohei", "超過"]]) {
    menuSelection.home.pitcher8 = id;
    startGame("versus");
    assert.equal(gamePhase, "menu", invalid);
  }
  menuSelection.home = cloneTeamSelection(full);
  startGame("versus");
  const team = fieldingTeam();
  assert.equal(team, "home");
  const order = ["enriquez", "robleski", "ediaz", "halvorsen", "stewart", "dreyer", "knack"];
  const faced = [];
  assert.equal(changePitcher(team, "shohei"), false);
  assert.equal(changePitcher(team, "yamamoto"), false);
  for (const id of order) {
    gameRecords.prepare();
    recordPitchThrown(activePitcher);
    gameRecords.pitch("ball", "ボール");
    faced.push(activePitcher.id);
    assert(changePitcher(team, id));
    assert.equal(getReliefPitcherBoostMultiplier(), 1.2);
    assert.equal(activePitcher.pitchCount, 0);
    assert.equal(activePitcher.currentStamina, getPitcherMaxStamina(activePitcher));
    currentPitchType = "special";
    const firstBatterStuff = getEffectivePitcherStuff();
    markReliefBoostBatterFaced();
    assert.equal(getReliefPitcherBoostMultiplier(), 1.05);
    assert(Math.abs(firstBatterStuff / getEffectivePitcherStuff() - 1.2 / 1.05) < 1e-9);
    faced.forEach(previous => assert(!canUsePitcher(team, previous)));
  }
  gameRecords.prepare();
  recordPitchThrown(activePitcher);
  gameRecords.pitch("ball", "ボール");
  assert.deepEqual(selected.home.usedPitcherIds, ["yamamoto", ...order]);
  assert.equal(getNextUnusedPitcher(team), null);
  pauseMenuState.team = team;
  pauseMenuState.mode = "pitcher";
  assert(getPauseOptions().every(o => !o.action));
  assert(getPauseOptions().find(o => o.pitcherId === "knack").label.includes("現在登板中"));
  finishGameEnd();
  const data = gameRecords.snapshot();
  for (const id of selected.home.usedPitcherIds) {
    assert.equal(data.pitches.filter(p => p.team === team && p.pitcherId === id).length, 1);
    assert(data.players.find(p => p.team === team && p.id === id)?.pitch);
  }
  console.log("Registration, points, old data, non-sequential changes, relief boost and records passed");

  startGame("watch");
  const roster = selected.home.pitchers;
  const last = roster.at(-1);
  last.stuff = 30;
  last.control = 10;
  inning = maxInnings;
  activePitcher.currentStamina = 0;
  cpuAI.debug(true);
  assert(maybeAutoChangeCpuPitcher("home"));
  assert.equal(activePitcher.id, last.id);
  const decision = cpuAI.inspect().trace.findLast(entry => entry.event === "継投");
  assert.equal(decision.candidates.length, 7);
  assert.equal(maybeAutoChangeCpuPitcher("home"), false);
  console.log("CPU evaluated all seven relievers, chose the last slot on merit, and kept the fresh pitcher");
});

simulateWith(extension, 6819, function dendosRoster() {
  const staff = ["cyyoung", "maddux", "johnson", "clemens", "sawamura", "rivera", "hoffman", "wagner"];
  // An existing save predates the three new relievers and the changes to the starters.
  applyRosterPayload({
    version: 3, catchers,
    batters: batters.map(p => p.id === "ruth" ? { ...p, power: 20 } : p),
    pitchers: pitchers.filter(p => !staff.slice(5).includes(p.id))
      .map(p => p.id === "cyyoung" ? { ...p, stuff: 33 } : p)
  });
  assert.equal(batters.find(p => p.id === "ruth").power, 15);
  assert.equal(pitchers.find(p => p.id === "cyyoung").stuff, 13);
  modeSelect.value = "versus";
  firstBatSelect.value = "away";
  awayPresetSelect.value = homePresetSelect.value = "dendos";
  for (const team of teamIds) applyTeamPresetMenuSelection(team, "dendos");
  updateMenuPointStatus();
  assert.equal(startButton.disabled, false);
  startGame("versus");
  assert.equal(gamePhase, "playing");
  for (const team of teamIds) {
    assert.deepEqual(selected[team].pitchers.map(p => p.id), staff);
    assert.deepEqual(selected[team].batters.map(b => [b.role, b.player.id]), [
      ["SS", "nagashima"], ["2B", "sadaharu"], ["L", "henderson"], ["C", "bonds"],
      ["R", "ichiro"], ["CA", "johnnybench"], ["DH", "ruth"]
    ]);
    assert.deepEqual(getAvailableBenchEntries(team).map(b => b.player.id), ["nomura", "rose"]);
  }
  const team = fieldingTeam();
  for (const id of staff.slice(1)) {
    assert(changePitcher(team, id));
    assert.equal(activePitcher.id, id);
  }
  assert.equal(getNextUnusedPitcher(team), null);
  const [nomura, rose] = getAvailableBenchEntries(team);
  assert(substituteDefender(team, "CA", nomura.player));
  assert(substituteDefender(team, "L", rose.player));
  assert.equal(getAvailableBenchEntries(team).length, 0);
  console.log("Dendos saved roster, both lineups, seven pitching changes and both reserves passed");
});

simulateWith(extension, 8329, function cpuGames() {
  modeSelect.value = "watch";
  firstBatSelect.value = "away";
  const configs = [
    [13, 3, "dodgers", 1, "dodgers", 1],
    [29, 5, "dodgers", 7, "dodgers", 7],
    [103, 9, "dodgers", 1, "dodgers", 7],
    [21, 3, "tigers", 4, "dodgers", 7],
    [31, 5, "samurai", 4, "dodgers", 7]
  ];
  // Pitch selection changes which seeds reach extras. Always run the original
  // twelve matchups, then keep looking for a real tie if they all ended early.
  const requiredGames = configs.length + 12;
  for (let seed = 1; seed <= 48; seed++) configs.push([seed, 3, "dodgers", 7, "tigers", 4]);
  let extras = 0;
  for (const [index, [seed, length, away, awayRelief, home, homeRelief]] of configs.entries()) {
    if (index >= requiredGames && extras) break;
    let state = seed;
    Math.random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    inningsSelect.value = String(length);
    for (const [team, id, size] of [["away", away, awayRelief], ["home", home, homeRelief]]) {
      byId(team + "PresetSelect").value = id;
      applyTeamPresetMenuSelection(team, id);
      const occupied = reliefPitcherRoles.filter(role => menuSelection[team][role]);
      occupied.slice(0, occupied.length - size).forEach(role => { menuSelection[team][role] = ""; });
    }
    if (gamePhase !== "menu") showMenu();
    startGame("watch");
    assert.equal(gamePhase, "playing");
    assert.equal(selected.away.pitchers.length, awayRelief + 1);
    assert.equal(selected.home.pitchers.length, homeRelief + 1);
    let ticks = 0;
    while (gamePhase !== "gameover" && ++ticks < 500000) {
      __advanceTime(tickMs);
      update(tickMs);
    }
    assert.equal(gamePhase, "gameover", "CPU match stalled at seed " + seed);
    const data = gameRecords.snapshot();
    assert(data.pitches.length > 10);
    for (const team of teamIds) {
      const { pitchers, usedPitcherIds } = selected[team];
      const rosterIds = pitchers.map(p => p.id);
      assert.equal(new Set(usedPitcherIds).size, usedPitcherIds.length);
      assert(usedPitcherIds.every(id => rosterIds.includes(id)));
      const teamPitches = data.pitches.filter(p => p.team === team);
      assert(teamPitches.every(p => rosterIds.includes(p.pitcherId)));
      assert.equal(teamPitches.length, pitchers.reduce((sum, p) => sum + p.pitchCount, 0));
      assert.equal(scores[team], inningScores[team].reduce((sum, runs) => sum + runs, 0));
    }
    extras += Number(inning > length);
    if (inning > length) assert(Object.values(data.automaticTiebreakRunnerUsed).some(Boolean));
    console.log("CPU", seed, length, awayRelief, homeRelief, inning, scores,
      "pitchers", selected.away.usedPitcherIds.length, selected.home.usedPitcherIds.length);
  }
  assert(extras > 0);
  console.log("CPU extra-inning games", extras);
});
