"use strict";

// Completed match snapshots are immutable. The small index is written in the same
// transaction and avoids loading every pitch and play when opening the tables.
const CareerStats = (() => {
  const dbName = "simplestBaseballGames";
  const version = 1;
  const format = "simplest-baseball/matches";
  const modes = { single: "1人用", versus: "2人対戦", watch: "観戦" };
  const sides = ["away", "home"];
  const sideName = { away: "A", home: "B" };
  const blank = "—";
  const finite = Number.isFinite;
  const word = s => typeof s === "string" && s.trim() !== "";
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const sum = values => values.every(finite) ? values.reduce((a, b) => a + b, 0) : null;
  const ratio = (a, b) => finite(a) && b > 0 ? a / b : null;
  const careerId = (game, p) => JSON.stringify([game.teams[p.team], p.team, p.id]);
  const eligible = g => g?.final === true && word(g.mode) && Object.hasOwn(modes, g.mode);
  function ordinaryMatch(g) {
    return eligible(g) && typeof window !== "undefined" && window.top === window
      && typeof gamePhase !== "undefined" && gamePhase === "gameover"
      && !(typeof scenarioTest !== "undefined" && scenarioTest.active)
      && !(typeof gameShow !== "undefined" && gameShow?.lab);
  }
  const groups = {
    bat: "plateAppearances atBats hits totalBases doubles triples homeRuns rbi strikeouts walks hbp sacrificeFlies sacrificeBunts groundedIntoDoublePlays",
    pitch: "outs pitchCount hitsAllowed homeRuns strikeouts walksAllowed hbp runsAllowed earnedRunsAllowed",
    field: "putouts assists errors great dives jumps doublePlays homeAssists caughtStealing",
    run: "runs steals caught outs extra tagUps firstToThird secondToHome",
    pp: "total batting pitching fielding running wpa special"
  };
  const keys = Object.fromEntries(Object.entries(groups).map(([group, list]) => [group, list.split(" ")]));
  const invalid = () => { throw new Error("試合記録の形式が正しくありません。元のJSONファイルを確認してください。") };
  const object = v => !!v && typeof v === "object" && !Array.isArray(v);
  const list = v => Array.isArray(v) && v.every(object);
  const score = s => sides.every(t => count(s?.[t]));
  const optional = v => v == null || finite(v);
  // The report renders numeric cells and chart coordinates directly. Treat every
  // imported field as untrusted, including nested per-play and per-pitch details.
  const half = a => count(a.inning) && ["top","bottom"].includes(a.half);
  const numbers = (record,names) => names.every(name=>finite(record[name]));
  const counts = (record,names) => names.every(name=>count(record[name]));
  const ppLines = lines => list(lines) && lines.every(a=>word(a.label) && finite(a.points));
  function validPP(pp) {
    return object(pp) && counts(pp,["rank","teamRank"]) && numbers(pp,["raw","wpaScore","basic"])
      && ppLines(pp.items) && pp.items.every(a=>finite(a.count)&&finite(a.unit))
      && ppLines(pp.bonuses) && list(pp.history) && pp.history.every(a=>
        half(a) && ppLines(a.details) && optional(a.outs) && numbers(a,["basic","wpa","wpaScore","special","delta","total"]));
  }
  function validate(g) {
    if (!eligible(g) || !word(g.id) || !word(g.date) || !finite(Date.parse(g.date)) || !word(g.stadium)
        || !sides.includes(g.firstBatTeam) || g.mode === "single" && !sides.includes(g.playerTeam)
        || !half(g) || !g.inning || !count(g.maxInnings) || !g.maxInnings || g.maxInnings > Math.max(9,g.inning)
        || g.difficulty != null && !word(g.difficulty) || g.winner != null && !sides.includes(g.winner)
        || !Array.isArray(g.players) || !Array.isArray(g.plays) || !Array.isArray(g.pitches)) invalid();
    const seen = new Set();
    for (const team of sides) {
      const scores = g.inningScores?.[team];
      if (!word(g.teams?.[team]) || !count(g.scores?.[team]) || !Array.isArray(scores)
          || scores.length!==g.inning || !scores.every(count) || sum(scores)!==g.scores[team]
          || !g.players.some(p => p?.team === team)) invalid();
    }
    for (const p of g.players) {
      if (!word(p?.id) || !word(p.name) || !sides.includes(p.team)
          || !Array.isArray(p.awards) || !p.awards.every(word)
          || p.order != null && !count(p.order) || !optional(p.cost) || !object(p.abilities)
          || !["run","meet","power"].every(k=>optional(p.abilities[k]))
          || !word(p.role) || !validPP(p.pp) || !object(p.bat)
          || p.bat.splashHits!=null && (!count(p.bat.splashHits)||p.bat.splashHits>p.bat.homeRuns)
          || !counts(p.bat,["runs","singles","rispAtBats","rispHits"])
          || p.pitch != null && (!counts(p.pitch,["battersFaced","atBats","doubles","triples","rispAtBats","rispHits"])
            || !optional(p.pitch.stamina) || !optional(p.pitch.maxStamina)
            || ["started","win","loss","save","hold"].some(k=>k in p.pitch && typeof p.pitch[k]!=="boolean"))) invalid();
      const id = careerId(g,p);
      if (seen.has(id)) invalid();
      seen.add(id);
      for (const [key, fields] of Object.entries(keys)) {
        if (p[key] == null && key === "pitch") continue;
        if (!object(p[key]) || !(key==="pp" ? numbers(p.pp,fields) : counts(p[key],fields))) invalid();
      }
    }
    if (!list(g.plays) || !list(g.pitches)) invalid();
    if (g.mvp != null) {
      const m = g.mvp;
      if (!sides.includes(m.team) || !word(m.id)) invalid();
      const appeared = seen.has(careerId(g,m));
      if (m.unplayed === true) {
        // The old zero-point tie break can select a reserve. This is an
        // award-only reference, never an additional player or a second MVP.
        if (appeared || !word(m.name) || m.total !== 0 || (g.winner && g.winner !== m.team)
            || g.players.some(p=>p.awards.includes("MVP") || ((!g.winner || g.winner===p.team) && p.pp.raw>0))) invalid();
      } else if (!appeared || (m.unplayed != null && m.unplayed !== false)) invalid();
    }
    for (const a of g.plays) {
      if (!count(a.id) || !half(a) || !sides.includes(a.team) || !word(a.kind) || !word(a.result)
          || !word(a.text) || !count(a.rbi) || !optional(a.order) || !count(a.count?.balls) || !count(a.count?.strikes)
          || !Array.isArray(a.tags) || !a.tags.every(word) || !Array.isArray(a.pitchIds) || !a.pitchIds.every(count)
          || !list(a.involved) || (a.featured!=null&&!count(a.featured)) || !list(a.pp) || !a.pp.every(x=>finite(x.delta)) || !count(a.runs)) invalid();
      for (const state of [a.before,a.after]) {
        if (!count(state?.outs) || !score(state.scores) || !object(state.bases)
            || !sides.every(t=>optional(state.wp?.[t]))) invalid();
      }
    }
    for (const p of g.pitches) {
      if (!count(p.id) || !half(p) || !sides.includes(p.team) || !word(p.type)
          || !optional(p.x) || !optional(p.y) || !optional(p.speed)) invalid();
    }
    return g;
  }
  function compact(g) {
    const {id,date,teams,scores,inning,maxInnings,mode,difficulty,playerTeam,stadium,final} = g;
    const players = g.players.map(p => {
      const awards = new Set(p.awards);
      if (g.mvp?.team === p.team && g.mvp?.id === p.id) awards.add("MVP");
      const data = {id:p.id, name:p.name, team:p.team, order:p.order, role:p.role, awards:[...awards]};
      for (const [key, fields] of Object.entries(keys)) {
        data[key] = p[key] ? Object.fromEntries(fields.map(k => [k, p[key][k]])) : null;
      }
      if (data.pitch) {
        data.pitch.intentionalAllowed=p.pitch.intentionalAllowed??0;
        for (const k of ["started","win","loss","save","hold"]) data.pitch[k] = p.pitch[k];
      }
      data.bat.splashHits=p.bat.splashHits??0;
      data.bat.intentionalWalks=p.bat.intentionalWalks??0;
      return data;
    });
    const summary = {id,date,teams,scores,inning,maxInnings,mode,difficulty,playerTeam,stadium,final,players};
    if (g.mvp?.unplayed) summary.mvp = {...g.mvp};
    return summary;
  }
  function serialize(games) {
    return JSON.stringify({format, version, exportedAt:new Date().toISOString(), games});
  }
  function parseBackup(json) {
    const file = JSON.parse(json, (k,v) => {
      if (["__proto__","prototype","constructor","toString","valueOf"].includes(k) || typeof v === "number" && !finite(v)) invalid();
      return v;
    });
    if (file?.format !== format || file.version !== version || !Array.isArray(file.games)) invalid();
    file.games.forEach(validate);
    return file.games;
  }
  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, version);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(new Error("他のタブのゲームを終了してから再試行してください。"));
      };
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of ["games","summaries"]) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, {keyPath:"id"});
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        if (blocked) db.close(); else resolve(db);
      };
    });
  }
  async function transaction(names, mode, run) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(names,mode);
        tx.onabort = () => reject(tx.error || new Error("記録の処理を中断しました。"));
        try {
          const result = run(tx);
          tx.oncomplete = () => resolve(result());
        } catch (e) {
          tx.abort();
          reject(e);
        }
      });
    } finally { db.close() }
  }
  const read = (store, id) => transaction([store],"readonly", tx => {
    const source = tx.objectStore(store);
    const request = id == null ? source.getAll() : source.get(id);
    return () => request.result;
  });
  async function load(id) {
    const record = await read("games",id);
    if (record?.version !== version || record.id !== id || record.game?.id !== id) invalid();
    return validate(record.game);
  }
  async function backup() {
    const records = await read("games");
    if (records.some(record => record.version !== version)) invalid();
    return serialize(records.map(record => record.game));
  }
  // IndexedDB serializes overlapping read/write transactions across tabs.
  // Check and add in the same transaction. A quota failure rolls both stores back.
  async function insert(games) {
    const unique = new Map();
    for (const game of games) if (!unique.has(game.id)) unique.set(game.id,game);
    return transaction(["games","summaries"],"readwrite", tx => {
      let added = 0;
      const store = tx.objectStore("games");
      const summaries = tx.objectStore("summaries");
      for (const [id, game] of unique) {
        const check = store.getKey(id);
        check.onsuccess = () => {
          if (check.result !== undefined) return;
          store.add({id,version,game});
          summaries.add(compact(game));
          added++;
        };
      }
      return () => ({added, skipped:games.length-added});
    });
  }
  const restore = async text => insert(parseBackup(text));
  function problem(error) {
    if (error?.name === "QuotaExceededError") return "保存容量が足りません。ブラウザーの空き容量を確認してください。";
    if (error instanceof SyntaxError) return "JSONの内容を確認してください。";
    if (error?.name === "Error") return error.message;
    return "このブラウザーでのデータ保存の許可と空き容量を確認してください。";
  }
  async function save(snapshot) {
    try {
      if (!ordinaryMatch(snapshot)) return {status:"excluded",message:""};
      const result = await insert([validate(snapshot)]);
      return result.added ? {status:"saved",message:"試合記録を保存しました"} :
        {status:"duplicate",message:"保存済みの試合です"};
    } catch (error) {
      return {status:"error",message:"試合記録を保存できませんでした。" + problem(error)};
    }
  }

  const modeName = g => modes[g.mode] || blank;
  const level = g => g.mode === "versus" ? blank : String(g.difficulty || blank);
  const club = (g,p) => sideName[p.team] + "　" + g.teams[p.team];
  const control = (g,p) => g.mode === "watch" || (g.mode === "single" && p.team !== g.playerTeam) ? "cpu" : "player";
  function matches(g,f) {
    return (!f.mode || g.mode === f.mode) && (!f.level || level(g) === f.level)
      && (!f.innings || g.maxInnings === +f.innings);
  }
  function appears(g,p,f) {
    return (!f.club || club(g,p) === f.club) && (!f.control || control(g,p) === f.control);
  }
  function tally(result,source,key) {
    const row = result[key], record = source[key];
    if (!record) return;
    for (const k of keys[key]) row[k] = sum([k in row ? row[k] : 0,record[k]]);
  }
  function accumulate(row,g,p) {
    row.games++;
    row.matchIds.push(g.id);
    if (g.date >= row.lastDate) {
      row.lastDate=g.date;
      row.name=p.name;
    }
    for (const k of Object.keys(keys)) tally(row,p,k);
    const b = row.bat, t = row.pitch, pp = row.pp;
    b.splashHits=(b.splashHits||0)+(count(p.bat.splashHits)?p.bat.splashHits:0);
    b.intentionalWalks=(b.intentionalWalks||0)+(count(p.bat.intentionalWalks)?p.bat.intentionalWalks:0);
    t.intentionalAllowed=(t.intentionalAllowed||0)+(count(p.pitch?.intentionalAllowed)?p.pitch.intentionalAllowed:0);
    if (p.order != null || p.bat?.plateAppearances > 0 || p.run?.runs || p.run?.steals || p.run?.caught) b.games++;
    if (p.pitch) {
      t.games++;
      for (const k of ["started","win","loss","save","hold"]) if (p.pitch[k]) t[k]++;
      if (p.pitch.started && p.pitch.outs > 0 && g.players.filter(q => q.team===p.team && q.pitch).length === 1) {
        t.complete++;
        if (g.scores[p.team === "away" ? "home" : "away"] === 0) t.shutouts++;
      }
    }
    pp.best = pp.best == null ? p.pp.total : Math.max(pp.best,p.pp.total);
    for (const title of p.awards) {
      if (title === "MVP") pp.mvp++; else pp.awards++;
    }
  }
  function calculateRates(row) {
    const {bat:b,pitch:t,run:r,field:f,pp} = row;
    b.avg = ratio(b.hits,b.atBats);
    const reached = sum([b.hits,b.walks,b.hbp]);
    b.obp = ratio(reached,sum([b.atBats,b.walks,b.hbp,b.sacrificeFlies]));
    b.slg = ratio(b.totalBases,b.atBats);
    b.ops = sum([b.obp,b.slg]);
    t.era = finite(t.earnedRunsAllowed) ? ratio(27*t.earnedRunsAllowed,t.outs) : null;
    const runners = sum([t.walksAllowed,t.hitsAllowed]);
    t.whip = finite(runners) ? ratio(3*runners,t.outs) : null;
    t.innings = finite(t.outs) ? Math.floor(t.outs/3) + "." + t.outs%3 : null;
    f.rate = ratio(sum([f.putouts,f.assists]),sum([f.putouts,f.assists,f.errors]));
    r.rate = ratio(r.steals,sum([r.steals,r.caught]));
    // Each game's official PP is already a two-decimal score.
    pp.total = Math.round(pp.total*100)/100;
    pp.mean = ratio(pp.total,row.games);
    return row;
  }
  function aggregate(games,filters={}) {
    const rows = new Map(), seen = new Set();
    for (const g of games) {
      if (!eligible(g) || !matches(g,filters) || seen.has(g.id)) continue;
      seen.add(g.id);
      for (const p of g.players) {
        if (!appears(g,p,filters)) continue;
        const id = careerId(g,p);
        if (!rows.has(id)) rows.set(id,{
          id,playerId:p.id,team:p.team,club:club(g,p),name:p.name,games:0,lastDate:"",matchIds:[],
          bat:{games:0},pitch:{games:0,started:0,win:0,loss:0,save:0,hold:0,complete:0,shutouts:0},
          field:{},run:{},pp:{mvp:0,awards:0,best:null}
        });
        accumulate(rows.get(id),g,p);
      }
    }
    return [...rows.values()].map(calculateRates);
  }

  const tabs = ["過去の試合","通算打撃成績","通算投手成績","通算守備・走塁","通算PPランキング","個人賞獲得履歴"];
  const tableColumns = [
    [["date","試合日時"],["away","チームA"],["score","得点"],["home","チームB"],["stadium","球場"],
      ["innings","回"],["mode","モード"],["level","CPU"],["mvp","MVP"]],
    [["bat.games","試合"],["bat.avg","打率","rate"],["bat.plateAppearances","打席"],["bat.atBats","打数"],["bat.hits","安打"],
      ["bat.homeRuns","本塁打"],["bat.splashHits","水上弾"],["bat.rbi","打点"],["run.runs","得点"],["bat.obp","出塁率","rate"],
      ["bat.slg","長打率","rate"],["bat.ops","OPS","rate"],["bat.doubles","二塁打"],["bat.triples","三塁打"],
      ["bat.totalBases","塁打"],["bat.strikeouts","三振"],["bat.walks","四球"],["bat.intentionalWalks","敬遠"],["bat.hbp","死球"],
      ["run.steals","盗塁"],["run.caught","盗塁死"],["bat.sacrificeBunts","犠打"],["bat.sacrificeFlies","犠飛"],
      ["bat.groundedIntoDoublePlays","併殺打"]],
    [["pitch.games","登板"],["pitch.era","防御率","decimal"],["pitch.win","勝利"],["pitch.loss","敗戦"],
      ["pitch.save","セーブ"],["pitch.hold","ホールド"],["pitch.outs","投球回","outs"],["pitch.pitchCount","球数"],
      ["pitch.strikeouts","奪三振"],["pitch.whip","WHIP","decimal"],["pitch.started","先発"],
      ["pitch.hitsAllowed","被安打"],["pitch.homeRuns","被本塁打"],["pitch.walksAllowed","与四球"],["pitch.intentionalAllowed","与敬遠"],
      ["pitch.hbp","与死球"],["pitch.runsAllowed","失点"],["pitch.earnedRunsAllowed","自責点"],
      ["pitch.complete","完投"],["pitch.shutouts","完封"]],
    [["games","試合"],["field.rate","守備率","rate"],["field.putouts","刺殺"],["field.assists","補殺"],
      ["field.errors","失策"],["field.great","好守備"],["field.doublePlays","併殺"],
      ["run.steals","盗塁"],["run.caught","盗塁死"],["run.rate","盗塁成功率","rate"],["run.outs","走塁死"],
      ["field.dives","飛び込み捕球"],["field.jumps","ジャンプ捕球"],["field.homeAssists","本塁補殺"],
      ["field.caughtStealing","盗塁阻止"],["run.extra","追加進塁"],["run.tagUps","タッチアップ"],
      ["run.firstToThird","一塁→三塁"],["run.secondToHome","二塁→本塁"]],
    [["pp.total","通算PP","decimal"],["games","試合"],["pp.mean","平均PP","decimal"],["pp.best","最高PP","decimal"],
      ["pp.mvp","MVP"],["pp.awards","部門賞"],["pp.batting","打撃","decimal"],["pp.pitching","投球","decimal"],
      ["pp.fielding","守備","decimal"],["pp.running","走塁","decimal"],["pp.wpa","WPA","decimal"],
      ["pp.special","特別","decimal"]],
    [["date","試合日時"],["award","個人賞"],["name","選手名"],["club","所属"],["pp","PP","decimal"],
      ["away","チームA"],["score","得点"],["home","チームB"]]
  ];
  const playerHead = [["name","選手名"],["club","所属"]];
  const explanations = {
    "bat.avg":"安打 ÷ 打数", "bat.slg":"塁打 ÷ 打数", "bat.ops":"出塁率と長打率の合計",
    "bat.obp":"（安打＋四死球）÷（打数＋四死球＋犠飛）", "bat.games":"打順に入った試合数。代走を含む",
    "pitch.outs":"3アウトで1回。小数点の後は端数のアウト数", "pitch.era":"自責点 × 27 ÷ 投球アウト数",
    "pitch.whip":"投球1回あたりの被安打と与四球の合計。死球を除く", "field.rate":"（刺殺＋補殺）÷（刺殺＋補殺＋失策）",
    "run.rate":"盗塁成功数 ÷（盗塁成功数＋盗塁死）", "pp.wpa":"各プレーで動いた勝利確率の累積。単位は％ポイント",
    "pp.total":"各試合で確定した総合パフォーマンスポイントの合計", "pp.mean":"通算PP ÷ 出場試合数",
    "pp.best":"1試合で最も高かった確定PP", "pp.special":"各試合で獲得した特別ボーナスの合計",
    "pp.awards":"MVPを除く個人賞の合計。複数受賞を含む", "level":"対戦時のCPU難易度", "innings":"実際の回数。延長・短縮時は設定回数を併記",
    "pp.batting":"打撃の基本点の合計（重み付け前）", "pp.pitching":"投球の基本点の合計（重み付け前）",
    "pp.fielding":"守備の基本点の合計（重み付け前）", "pp.running":"走塁の基本点の合計（重み付け前）",
    "pp":"その試合で確定した総合パフォーマンスポイント"
  };
  const defaults = ["date","bat.hits","pitch.strikeouts","field.putouts","pp.total","date"];
  const plain = new Set(["date","name","award","club","stadium","mode","away","home","score","mvp","level","innings"]);
  const value = (entry,key) => key.split(".").reduce((row,k) => row?.[k],entry);
  const dateLabel = new Intl.DateTimeFormat("ja-JP", {year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  function formatCell(record,[key,,type]) {
    const v = value(record,key);
    if (v == null || (typeof v === "number" && !finite(v))) return blank;
    if (type === "outs") return record.pitch.innings;
    if (type === "rate") return v.toFixed(3).replace(/^0\./,".");
    if (type === "decimal") return v.toFixed(2);
    if (key === "date") return dateLabel.format(new Date(v));
    return String(v);
  }
  // A spreadsheet must not interpret a roster name as a formula.
  function escapeCell(cell) {
    const text = String(cell);
    const unsafe = /^[\s\uFEFF]*[=+\-@]/.test(text) && !/^-\d+(\.\d+)?$/.test(text);
    return '"' + (unsafe ? "'" : "") + text.replace(/"/g,'""') + '"';
  }
  function csv(columns,rows) {
    const lines = [columns.map(col => col[1]), ...rows.map(row => columns.map(col => formatCell(row,col)))];
    return "\uFEFF"+lines.map(line => line.map(escapeCell).join(",")).join("\r\n");
  }

  const esc = s => String(s ?? "").replace(/[<>&"']/g,c => "&#"+c.charCodeAt(0)+";");
  const unique = values => [...new Set(values)].sort((a,b) => a.localeCompare(b,"ja",{numeric:true}));
  const compare = (a,b) => typeof a === "number" ? a-b : String(a).localeCompare(String(b),"ja",{numeric:true});
  function historyRow(g) {
    const mvp=g.mvp?.unplayed?g.mvp:g.players.find(p=>p.awards.includes("MVP"));
    return {
      id:g.id,date:g.date,away:g.teams.away,home:g.teams.home,score:g.scores.away+" − "+g.scores.home,
      stadium:g.stadium,innings:g.maxInnings===g.inning?g.inning:g.inning+"（"+g.maxInnings+"）",
      level:level(g),mode:modeName(g),mvp:mvp?mvp.name+"（"+sideName[mvp.team]+(mvp.unplayed?"・未出場":"")+"）":blank
    };
  }
  function* awardEntries(g) {
    if(g.mvp?.unplayed) yield [g.mvp,"MVP"];
    for(const p of g.players) for(const award of p.awards) yield [p,award];
  }
  function download(data,mime,file) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([data],{type:mime}));
    link.download = file;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }
  let active = null;
  function mount(container,openMatch,onClose,previewGames) {
    const preview = Array.isArray(previewGames);
    const root = document.createElement("div");
    root.className = "career";
    container.replaceChildren(root);
    let games=[], rows=[], columns=[], filters={}, choices=[], tab=0, player=null, filterIndex=-1, sortIndex=-1;
    let status="", failed=false, loading=true, footerIndex=-1;
    const states = defaults.map(sort=>({sort,dir:-1,selected:0,left:0,top:0}));
    const historyState = {sort:"date",dir:-1,selected:0,left:0,top:0};
    const state = () => player ? historyState : states[tab];
    const table = () => root.querySelector(".career-scroll");
    const ranking = () => tab>0 && tab<5 && !player;
    const badge = t => '<span class="career-badge '+(t==="away"?"blue":"red")+'">'+sideName[t]+'</span>';
    function notify(text,error=false) {
      status=text; failed=error;
      const line=root.querySelector(".career-message");
      if(line) { line.textContent=text; line.classList.toggle("error",error); }
    }
    function remember() {
      const el = table();
      if(el) Object.assign(state(),{left:el.scrollLeft,top:el.scrollTop});
      filterIndex=sortIndex=footerIndex=-1;
      status="";
      failed=false;
    }
    function data() {
      const filtered=games.filter(g=>matches(g,filters)&&g.players.some(p=>appears(g,p,filters)));
      const common = [...playerHead,...tableColumns[tab]];
      if(player) {
        const selected = new Set(player.matchIds);
        rows=filtered.filter(g=>selected.has(g.id)).map(g=>historyRow(g));
        columns=tableColumns[0];
      } else if(tab===0) {
        rows=filtered.map(historyRow);
        columns=tableColumns[0];
      } else if(tab===5) {
        rows=[];
        for(const g of filtered) for(const [p,award] of awardEntries(g)) {
          if(!appears(g,p,filters) || (filters.award && filters.award!==award))continue;
          rows.push({...historyRow(g),team:p.team,club:club(g,p),
            name:p.unplayed?p.name+"（未出場）":p.name,pp:p.unplayed?p.total:p.pp.total,award});
        }
        columns=tableColumns[5];
      } else {
        rows=aggregate(filtered,filters).filter(r=>tab===1?r.bat.games>0:tab===2?r.pitch.games>0:true);
        columns=common;
      }
      const {sort,dir}=state();
      rows.sort((a,b)=>{
        const l=value(a,sort),r=value(b,sort);
        if(l==null || r==null) return l==null ? (r==null?0:1) : -1;
        return compare(l,r)*dir;
      });
      state().selected=Math.min(state().selected,Math.max(0,rows.length-1));
      return player?rows.length:filtered.length;
    }
    function options() {
      const clubs=unique(games.flatMap(g=>sides.map(team=>club(g,{team}))));
      const levels=unique(games.map(level).filter(s=>s!==blank));
      const lengths=unique(games.map(g=>String(g.maxInnings)));
      choices=[
        ["mode","全モード",Object.entries(modes)],
        ["control","全操作側",[["player","プレイヤー側"],["cpu","CPU側"]]],
        ["club","全チーム",clubs.map(v=>[v,v])],
        ["level","全難易度",levels.map(v=>[v,v])],
        ["innings","全回数",lengths.map(v=>[v,v+"回制"])]
      ];
      if(tab===5) choices.push(["award","全個人賞",unique(games.flatMap(g=>Array.from(awardEntries(g),entry=>entry[1]))).map(v=>[v,v])]);
      return choices.map(([key,label,values],i)=>
        '<select data-filter="'+key+'" aria-label="'+label+'" class="'+(filterIndex===i?"aim":"")+'">'+
        [["",label],...values].map(([v,name])=>'<option value="'+esc(v)+'"'+((filters[key]||"")===v?" selected":"")+'>'+esc(name)+'</option>').join("")+
        '</select>').join("");
    }
    function cell(row,col) {
      const k=col[0],v=esc(formatCell(row,col));
      if(k==="club") return badge(row.team)+esc(row.club.slice(2));
      if(k==="away" || k==="home") return badge(k)+v;
      if(k==="award" && row.award==="MVP")return '<strong class="career-gold">★ MVP</strong>';
      if(k==="pp.total" || k==="pp")return '<b class="'+(value(row,k)<0?"negative":"positive")+'">'+v+'</b>';
      return v;
    }
    function rowClass(key) {
      if(["name","date","club","home","away","mvp","award"].includes(key)) return "text";
      return plain.has(key)?"center":"num";
    }
    function body() {
      if(!rows.length) return '<div class="career-empty"><strong>'+(
        loading?"試合記録を読み込んでいます":failed?"記録を読み込めませんでした":!games.length?"まだ試合記録がありません":"この条件の記録はありません")+
        '</strong><span>'+esc(loading?"":failed?status:games.length?"条件を変更してください":"終了した試合がここに並びます。JSONからの復元もできます。")+'</span></div>';
      const {sort,dir,selected}=state();
      const th=columns.map(([key,label],i)=>{
        const isSort=key===sort, direction=isSort?(dir===1?"ascending":"descending"):"none";
        return '<th scope="col" aria-sort="'+direction+'" class="'+rowClass(key)+(i===sortIndex?" aim":"")+'"><button type="button" data-sort="'+i+'" title="'+
          esc(explanations[key]||label+"で並べ替え")+'">'+label+(isSort?(dir===1?" ↑":" ↓"):"")+'</button></th>';
      }).join("");
      const tr=rows.map((row,i)=>{
        const td=columns.map((col,j)=>{
          const content=cell(row,col);
          return '<td class="'+rowClass(col[0])+'">'+(j?content:'<button type="button" data-open="'+i+'" tabindex="'+(i===selected?"0":"-1")+'">'+content+'</button>')+'</td>';
        }).join("");
        return '<tr data-entry="'+i+'" class="'+(i===selected?"chosen":"")+'"><td class="index">'+(i+1)+'</td>'+td+'</tr>';
      }).join("");
      return '<table aria-label="'+tabs[player?0:tab]+'"><thead><tr><th scope="col" class="index">'+(ranking()?"順":"#")+'</th>'+th+'</tr></thead><tbody>'+tr+'</tbody></table>';
    }
    function draw() {
      const count=data();
      const hint=ranking()?"選手を選ぶと出場試合を表示（所属・A/B別）":"行を選ぶと試合の詳細を表示";
      const nav=tabs.map((name,i)=>'<button type="button" data-tab="'+i+'" aria-pressed="'+(i===tab)+'">'+name+'</button>').join("");
      const title=player?'<button type="button" data-do="back">◀ 一覧</button><strong>'+badge(player.team)+esc(player.name)+' の出場試合</strong>':
        options()+'<button type="button" data-do="clear" class="'+(filterIndex===choices.length?"aim":"")+'">条件解除</button>';
      const info=status||(preview?"プレビュー専用の記録":"保存先はこのブラウザーです。別の端末へはJSONで移せます。");
      root.innerHTML='<div class="career-tabs">'+nav+'</div>'+
        '<div class="career-tools">'+title+'<strong class="career-count">'+count+' 試合'+(ranking()?" ／ "+rows.length+" 人":"")+'</strong></div>'+
        '<div class="career-scroll">'+body()+'</div>'+
        '<div class="career-controls"><span>'+hint+'</span><span>先頭で ↑ 見出し・並べ替え'+(player?"":"　もう一度 ↑ 絞り込み")+'</span></div>'+
        '<div class="career-bottom"><span class="career-message '+(failed?"error":"")+'" role="status">'+esc(info)+'</span>'+
        (preview?"":'<button type="button" data-do="backup" '+(!games.length?"disabled":"")+'>JSON保存</button>'+
          '<button type="button" data-do="restore">JSON読込</button><input type="file" accept="application/json,.json" aria-label="試合記録のJSON" hidden>')+
        '<button type="button" data-do="csv" '+(!rows.length?"disabled":"")+'>CSV出力</button></div>';
      table().scrollLeft=state().left;
      table().scrollTop=state().top;
      root.querySelector('[data-tab][aria-pressed=true]')?.scrollIntoView?.({block:"nearest",inline:"nearest"});
      root.querySelector(".career-tools .aim")?.scrollIntoView?.({block:"nearest",inline:"nearest"});
    }
    async function refresh() {
      try {
        games=preview?previewGames.map(compact):await read("summaries");
        games.sort((a,b)=>compare(b.date,a.date));
      } catch(e) {
        notify(problem(e),true);
      }
      loading=false;
      draw();
    }
    function back() {
      if(filterIndex>=0 || sortIndex>=0 || footerIndex>=0){remember();draw();return}
      if(!player) {active=null;return onClose()}
      remember();player=null;draw();
    }
    function resetRows() {
      player=null;
      for(const s of states) Object.assign(s,{selected:0,left:0,top:0});
    }
    function switchTab(i) {
      remember();player=null;tab=(i+tabs.length)%tabs.length;draw();
    }
    async function activate(i) {
      const row=rows[i];
      if(!row)return;
      select(i);remember();
      if(ranking()){
        player=row;
        Object.assign(historyState,{selected:0,left:0,top:0});
        draw();
      } else {
        try {
          const game=preview?previewGames.find(g=>g.id===row.id):await load(row.id);
          if(root.isConnected && !root.closest("[hidden]")) openMatch(game);
        } catch(e) {notify("試合を開けませんでした。"+problem(e),true)}
      }
    }
    function select(i) {
      if(!rows.length)return;
      const el=table(), n=Math.max(0,Math.min(rows.length-1,i));
      const old=el.querySelector(".chosen"), next=el.querySelector('[data-entry="'+n+'"]');
      if(old){old.classList.remove("chosen");old.querySelector("button").tabIndex=-1}
      state().selected=n;
      next.classList.add("chosen");next.querySelector("button").tabIndex=0;
      const r=next.getBoundingClientRect(), edge=el.getBoundingClientRect(), top=el.querySelector("thead").getBoundingClientRect().bottom;
      if(r.top<top) el.scrollTop+=r.top-top;
      if(r.bottom>edge.top+el.clientHeight) el.scrollTop+=r.bottom-edge.top-el.clientHeight;
    }
    function sortBy(i) {
      const [key,title]=columns[i];
      remember();
      const s=state();
      s.dir=s.sort===key?-s.dir:(plain.has(key)&&key!=="date"||key==="pitch.era"||key==="pitch.whip"?1:-1);
      Object.assign(s,{sort:key,top:0,selected:0});
      draw();notify(title+"　"+(explanations[key]||"")+(s.dir===1?"　昇順":"　降順"));
    }
    function filter(name,next) {
      const i=filterIndex;
      remember();filters[name]=next;resetRows();filterIndex=i;draw();
    }
    root.onclick=async event=>{
      // Drawing a fresh table detaches the clicked button before the outer report sees it.
      event.stopPropagation();
      const t=event.target.closest("button,tr[data-entry]");
      if(!t)return;
      const d=t.dataset;
      if(d.tab!=null)return switchTab(+d.tab);
      if(d.sort!=null)return sortBy(+d.sort);
      if(d.open!=null || d.entry!=null)return activate(+(d.open??d.entry));
      if(d.do==="back")return back();
      if(d.do==="clear"){remember();filters={};resetRows();draw();return}
      const stamp=new Date().toISOString().slice(0,10);
      try {
        if(d.do==="backup" && !preview) download(await backup(),"application/json","baseball-"+stamp+".json");
        if(d.do==="restore" && !preview)root.querySelector('input[type="file"]').click();
        if(d.do==="csv")download(csv(columns,rows),"text/csv;charset=utf-8",tabs[player?0:tab]+"-"+stamp+".csv");
      } catch(e){notify("出力できませんでした。"+problem(e),true)}
    };
    root.onchange=async e=>{
      const t=e.target;
      if(t.dataset.filter) return filter(t.dataset.filter,t.value);
      if(t.type!=="file" || preview || !t.files[0])return;
      const file=t.files[0];
      t.value="";
      try {
        const result=await restore(await file.text());
        remember();filters={};resetRows();await refresh();
        if(!failed)notify(result.added+"試合を復元しました。重複 "+result.skipped+"試合は変更していません。");
      } catch(err){notify("復元できませんでした。"+problem(err),true)}
    };
    function selectFooter(index){
      const buttons=[...root.querySelectorAll(".career-bottom button:enabled")];
      if(!buttons.length)return;
      footerIndex=(index+buttons.length)%buttons.length;
      buttons.forEach((button,i)=>button.classList.toggle("aim",i===footerIndex));
      buttons[footerIndex].scrollIntoView({block:"nearest",inline:"nearest"});
      notify("左右でファイル操作を選択　ボタン2 決定　ボタン1 一覧へ");
    }
    const filterHelp="左右で条件を選択　上下で値を変更　ボタン2 決定";
    active=(code,pad)=>{
      if(code==="back") return back();
      if(code==="previous" || code==="next")return switchTab(tab+(code==="previous"?-1:1));
      const left=code==="left"||code==="scrollL", horizontal=left||code==="right"||code==="scrollR";
      const up=code==="up", vertical=up||code==="down", step=(left||up)?-1:1;
      if(footerIndex>=0){
        if(code==="ok")return root.querySelector(".career-bottom button.aim")?.click();
        if(horizontal)return selectFooter(footerIndex+step);
        if(up)return back();
        return;
      }
      // Navigate from the first row up to column headings, then up again to filters.
      if(pad&&filterIndex<0){
        if(sortIndex>=0){
          if(code==="down")return back();
          if(up&&!player)code="mode";
          else if(up)return;
        }else if(up&&state().selected===0){
          code=rows.length?"detail":"mode";
        }else if(code==="down"&&state().selected>=rows.length-1){
          return selectFooter(0);
        }else if(code==="left"||code==="right"){
          return switchTab(tab+step);
        }
      }
      if(code==="mode" && !player) {
        remember();filterIndex=0;draw();notify(filterHelp);return;
      }
      if(code==="detail" && rows.length) {
        remember();sortIndex=columns.findIndex(([k])=>k===state().sort);
      } else if(filterIndex>=0) {
        if(code==="ok"){
          if(filterIndex===choices.length)return root.querySelector('[data-do="clear"]').click();
          return back();
        }
        if(horizontal){const n=choices.length+1;filterIndex=(filterIndex+step+n)%n;draw()}
        if(vertical&&filterIndex<choices.length){
          const select=root.querySelector("select.aim"),n=select.options.length;
          filter(select.dataset.filter,select.options[(select.selectedIndex+step+n)%n].value);
        }
        notify(filterIndex===choices.length?"ボタン2 条件をすべて解除　ボタン1 一覧へ":filterHelp);
        return;
      } else if(sortIndex>=0) {
        if(code==="ok")return sortBy(sortIndex);
        if(horizontal||vertical)sortIndex=(sortIndex+step+columns.length)%columns.length;
      } else {
        if(code==="ok")return activate(state().selected);
        if(vertical)return select(state().selected+step);
        if(horizontal) {
          const el=table();
          if(el.scrollWidth>el.clientWidth)el.scrollLeft+=step*el.clientWidth*.36;
          else if(!pad)switchTab(tab+step);
        }
        return;
      }
      draw();
      const header=table().querySelector("th.aim");
      const key=columns[sortIndex][0];
      table().scrollLeft=header.offsetLeft-table().clientWidth*.46;
      state().left=table().scrollLeft;
      notify("左右で列を選択　ボタン2 並べ替え"+(player?"":"　↑ 絞り込み")+"　"+(explanations[key]||columns[sortIndex][1]));
    };
    draw();
    return refresh();
  }
  return {mount, navigate(code,pad=false){return active?.(code,pad)}, save, load, restore, backup, aggregate, serialize, parseBackup, compact};
})();
