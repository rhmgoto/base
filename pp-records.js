"use strict";
// 表示用の台帳。採点・順位は script.js の旧計算で確定し、ここから記録処理へ書き戻さない。
const PpRecords = (() => {
  const ledger = new Map();
  const round = n => Number(n.toFixed(2));
  const key = (team, id) => team + ":" + id;
  const playerId = player => player?.id || player?.playerId || player?.name;
  const empty = () => ({ counts: {}, pending: [], bonuses: [], history: [], previous: null });
  function account(team, id) {
    const k = key(team, id);
    if (!ledger.has(k)) ledger.set(k, empty());
    return ledger.get(k);
  }

  // 旧イベントには守備・走塁の合計しか残らない。元の判定が確定したところで種類を控える。
  function tally(team, player, type) {
    if (!MVP_CONFIG.enabled || !playerId(player)) return;
    const counts = account(team, playerId(player)).counts;
    counts[type] = (counts[type] || 0) + 1;
  }
  function field(team, player, {error, caught, assistBase, doublePlay}) {
    if (error) return tally(team, player, "error");
    if (caught) tally(team, player, "catch");
    if (assistBase) tally(team, player, assistBase === "home" ? "homeAssistOut" : "assistOut");
    if (doublePlay) tally(team, player, "doublePlay");
  }
  function steal(team, player, out, defense, catcher) {
    tally(team, player, out ? "caughtStealing" : "stolenBase");
    if (out) tally(defense, catcher, "stopSteal");
  }
  function bonus(team, player, reasons, beforeCap) {
    if (!beforeCap || !playerId(player)) return;
    const cfg = MVP_CONFIG.special, list = account(team, playerId(player)).pending;
    // 旧判定の優先度70/85/95/100だけが加点。104/106は見出し用。
    let rest = beforeCap;
    const add = (label, points) => { list.push({label, points}); rest -= points; };
    for (const r of reasons) {
      if (r.priority === 70) add("勝ち越し打", cfg.goAheadHit);
      if (r.priority === 85) add("逆転打", cfg.comebackHit);
      if (r.priority === 95) add("満塁本塁打", cfg.grandSlam);
    }
    if (reasons.some(r => r.priority === 100))
      add(rest === cfg.walkOffHomeRun ? "サヨナラ本塁打" : "サヨナラ打", rest);
    if (beforeCap > cfg.plateAppearanceCap) {
      list.push({label: "1打席上限（" + beforeCap + " → " + cfg.plateAppearanceCap + "）",
        points: cfg.plateAppearanceCap - beforeCap});
    }
  }

  function basicItems(candidate, counts) {
    const b = candidate.battingRecord || {}, p = candidate.pitchingRecord || {};
    const cfg = MVP_CONFIG, items = [];
    const add = (group, label, count, unit) => {
      if (count) items.push({group, label, count, unit, points: round(count * unit)});
    };
    const singles = Math.max(0, (b.hits || 0) - (b.doubles || 0) - (b.triples || 0) - (b.homeRuns || 0));
    add("batting", "単打", singles, cfg.batting.single);
    add("batting", "二塁打", b.doubles, cfg.batting.double);
    add("batting", "三塁打", b.triples, cfg.batting.triple);
    add("batting", "本塁打", b.homeRuns, cfg.batting.homeRun);
    add("batting", "四球", b.walks, cfg.batting.walk);
    add("batting", "死球", b.hbp, cfg.batting.hbp);
    add("batting", "打点", b.rbi, cfg.batting.rbi);
    add("batting", "犠飛", b.sacrificeFlies, cfg.batting.sacrificeFly);
    add("batting", "犠打", b.sacrificeBunts, cfg.batting.sacrificeBunt);
    add("batting", "併殺打", b.groundedIntoDoublePlays, cfg.batting.groundedIntoDoublePlay);
    add("pitching", "投球アウト", p.outs, cfg.pitching.out);
    add("pitching", "奪三振", p.strikeouts, cfg.pitching.strikeout);
    add("pitching", "被安打", p.hitsAllowed, cfg.pitching.hitAllowed);
    add("pitching", "与四死球", p.walksAllowed, cfg.pitching.walkAllowed);
    add("pitching", "失点", p.runsAllowed, cfg.pitching.runAllowed);
    add("pitching", "自責点", p.earnedRunsAllowed, cfg.pitching.earnedRunAllowed);
    add("pitching", "被本塁打", p.homeRunsAllowed, cfg.pitching.homeRunAllowed);
    add("fielding", "捕球", counts.catch, cfg.fielding.catch);
    add("fielding", "送球アウト", counts.assistOut, cfg.fielding.assistOut);
    add("fielding", "本塁補殺", counts.homeAssistOut, cfg.fielding.homeAssistOut);
    add("fielding", "盗塁阻止", counts.stopSteal, cfg.fielding.assistOut);
    add("fielding", "併殺", counts.doublePlay, cfg.fielding.doublePlay);
    add("fielding", "失策", counts.error, cfg.fielding.error);
    add("running", "得点", b.runs, cfg.batting.run);
    add("running", "盗塁成功", counts.stolenBase, cfg.batting.stolenBase);
    add("running", "盗塁失敗", counts.caughtStealing, cfg.batting.caughtStealing);
    return items;
  }

  // 特別点も旧計算が採用した理由だけを明細化する。達成条件をここで再判定しない。
  function achievements(candidate, event) {
    const cfg = MVP_CONFIG.special, labels = [];
    const add = (label, points) => labels.push({label, points});
    for (const r of candidate.reasons.slice(event?.reasons?.length || 0)) {
      switch (r.priority) {
        case 76: add("1試合2本塁打", cfg.twoHomeRuns); break;
        case 62: add("1試合3安打", cfg.threeHits); break;
        case 110: add("サイクル安打", cfg.cycle); break;
        case 48: add("完投", cfg.completeGame); break;
        case 120: add("完全試合", cfg.perfectGame); break;
        case 115: add("無安打完封", cfg.noHitShutout); break;
        case 92: add("完封", cfg.shutout); break;
        case 38: add("セーブ", cfg.save); break;
        case 52: {
          const count = Object.values(event.strikeoutsByHalf).reduce((n, k) => n + Math.floor(k / 3), 0);
          add("1イニング3奪三振", round(count * cfg.threeStrikeoutInning));
          break;
        }
      }
    }
    return labels;
  }
  function differences(now, old = []) {
    const diff = new Map(old.map(item => [item.label, -item.points]));
    for (const item of now) diff.set(item.label, (diff.get(item.label) || 0) + item.points);
    const changes = [];
    for (const [label, amount] of diff) if (round(amount)) changes.push({label, points: round(amount)});
    return changes;
  }
  function baseLabel(bases) {
    if (!bases) return "―";
    const on = [bases.first && "一", bases.second && "二", bases.third && "三"].filter(Boolean);
    return on.length === 3 ? "満塁" : on.length ? on.join("・") + "塁" : "走者なし";
  }
  function playerReason(play, row, details) {
    const labels = new Set(details.map(d => d.label));
    if (labels.has("盗塁阻止")) return "盗塁阻止";
    if (labels.has("盗塁成功")) return labels.has("得点") ? "本盗成功" : "盗塁成功";
    if (labels.has("盗塁失敗")) return "盗塁失敗";
    if (play?.team === row.team && row.id !== play.batterId && labels.has("得点")) return "本塁生還";
    if (play?.team && play.team !== row.team) {
      const assist = play.involved?.find(p =>
        p.team === row.team && p.id === row.id && p.text.endsWith("送球アウト"));
      const defense = ["捕球","送球アウト","本塁補殺","併殺","失策"]
        .filter(k => labels.has(k)).map(k => k === "送球アウト" && assist ? assist.text : k);
      if (defense.length) return defense.join("・");
      if (labels.has("1イニング3奪三振")) return "1イニング3奪三振";
      for (const k of ["奪三振","被本塁打","被安打","与四死球","失点","投球アウト"]) {
        if (labels.has(k)) return k !== "失点" && labels.has("失点") ? k + "・失点" : k;
      }
    }
    if (play?.code && play.title === "アウト") return play.code;
    return play?.title || play?.text || details[0]?.label || "勝利確率変動";
  }
  function recordChange(row, state, levels, play, final) {
    const old = state.previous;
    const playId = play?.id ?? null;
    const additions = state.pending.concat(differences(levels, old?.levels));
    state.pending = [];
    for (const item of additions) state.bonuses.push({...item, playId});
    const details = differences(row.items, old?.items);
    details.push(...additions.map(item => ({...item, group: "special"})));
    const basic = round(row.basic - (old?.basic || 0));
    const wpa = row.wpa - (old?.wpa || 0), wpaScore = row.wpaScore - (old?.wpaScore || 0);
    const special = round(row.special - (old?.special || 0));
    const rawDelta = row.raw - (old?.raw || 0);
    // 旧画面と同じ小数2桁の累積値を差し引いて、表示上も最終値と一致させる。
    const delta = round(row.total - (old?.total || 0));
    state.previous = {...row, levels};
    if (!basic && !wpa && !special && !details.length && !rawDelta) return null;
    const reason = final ? "試合終了時の評価" : playerReason(play, row, details);
    const change = {basic, wpa, wpaScore, special, delta, rawDelta, total: row.total, reason};
    state.history.push({playId, inning: play?.inning ?? inning, half: play?.half ?? half,
      outs: play?.before?.outs ?? null, bases: baseLabel(play?.before?.bases), details, ...change});
    return {team: row.team, id: row.id, ...change};
  }

  function collect(final, commit, play) {
    const data = createGameMvpData({final});
    const standings = calculateActivityPointStandings(data, {allTeams: true, readOnly: true});
    const output = [], teamRank = {away: 0, home: 0};
    for (const c of standings) {
      const {team, playerId: id} = c;
      const event = data.mvpGameRecords[team][id];
      if (!c.battingRecord && !c.pitchingRecord && !event && getTeamActivePitcher(team)?.id !== id) continue;
      const state = commit ? account(team, id) : ledger.get(key(team, id)) || empty();
      const items = basicItems(c, state.counts);
      const parts = {batting:0, pitching:0, fielding:0, running:0};
      for (const item of items) parts[item.group] = round(parts[item.group] + item.points);
      const row = {team, id, name:c.playerName, ...parts, items, basic:round(c.basicScore),
        wpa:c.wpa * 100, wpaScore:c.wpaScore, special:round(c.specialBonus),
        raw:c.totalScore, total:round(c.totalScore)};
      const levels = achievements(c, event);
      if (commit) {
        const change = recordChange(row, state, levels, play, final);
        if (change) output.push(change);
      } else {
        const pending = state.pending.concat(differences(levels, state.previous?.levels));
        output.push({...row, rank: output.length + 1, teamRank: ++teamRank[team],
          bonuses: state.bonuses.concat(pending.map(item => ({...item, playId:null}))),
          history: state.history.slice()});
      }
    }
    return output;
  }
  return {
    reset() { ledger.clear(); },
    field, steal, bonus,
    capture(play, final = false) { return collect(final, true, play); },
    rows(final = false) { return collect(final, false, null); }
  };
})();
