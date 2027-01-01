"use strict";
// node tests/cpu-pitch-response.js [games per matchup, multiple of 8]
const fs = require("node:fs");
const path = require("node:path");
const {Worker, workerData, isMainThread} = require("node:worker_threads");
const {simulate, root} = require("./audit-harness");
const {survey} = require("./pitch-distribution");
const games = Number(workerData?.games ?? process.argv[2] ?? 120);
const dir = path.join(root, "backups", "cpu-pitch-response", "adaptive-"+games);
const file = (bat, pitch) => path.join(dir, "bat" + bat + "-pitch" + pitch + ".json");
if (!isMainThread) {
  const bat = workerData.bat;
  for (let pitch=2; pitch<=5; pitch++) {
    const {pitches,...info} = simulate(321, survey, pitch, games, bat, true);
    fs.writeFileSync(file(bat,pitch),JSON.stringify(pitches));
    console.log(bat,info.level,info.games,info.thrown,info.maxError);
  }
} else if (process.argv.includes("--report")) {
  report();
} else {
  if (!Number.isInteger(games) || games<8 || games%8) throw Error("Use a positive multiple of 8.");
  fs.mkdirSync(dir,{recursive:true});
  for (let bat=1; bat<=5; bat++) {
    const job = new Worker(__filename,{workerData:{bat,games}});
    job.on("exit",code=>{ if(code) process.exitCode=code; });
  }
}

// node tests/cpu-pitch-response.js 120 --report > docs/cpu-pitch-response-adaptive.md
function report() {
  const rows = [];
  for(let bat=1; bat<=5; bat++) for(let pitch=2; pitch<=5; pitch++) {
    const data = JSON.parse(fs.readFileSync(file(bat,pitch),"utf8"));
    for(const p of data) {
      p.group = +(p.bendSwitch!==null) + 2*(p.speedSwitch!==null);
      p.late = p.bend>=.7 || p.speed>=.7;
      p.k = +(p.pa==="strikeout");
      p.hr = +(p.pa==="homer");
      p.whiff = p.bunt ? 0 : p.miss;
      p.attempt = p.bunt ? 0 : p.swing;
      p.foul = +(p.attempt && p.kind==="foul");
      p.location = !p.zone ? (p.x<0 ? "inBall":"awayBall") : Math.abs(p.x)<18 ? "mid" : p.x<0 ? "in":"away";
      rows.push(p);
    }
  }
  const levels = ["","かんたん","ふつう","つよい","かなりつよい","最強"];
  const log = console.log;
  const rate = (n,d) => d ? (n*100/d).toFixed(1)+"%" : "—";
  const avg = (h,ab) => ab ? (h/ab).toFixed(3).replace(/^0/,"") : "—";
  function total(a) {
    const t={attempt:0,whiff:0,foul:0,ab:0,hit:0,k:0,hr:0,zone:0};
    for(const p of a) for(const k in t) t[k]+=p[k];
    return t;
  }
  function table(pairs) {
    log("| 区分 | 投球 | ゾーン内 | スイング | 空振り | 空振り率 | ファウル率 | 打数 | 安打 | 被打率 | 三振 | 被本塁打 |");
    log("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
    for(const [name,a] of pairs) {
      const t=total(a);
      log("| "+[name,a.length,rate(t.zone,a.length),t.attempt,t.whiff,rate(t.whiff,t.attempt),rate(t.foul,t.attempt),t.ab,t.hit,avg(t.hit,t.ab),t.k,t.hr].join(" | ")+" |");
    }
    log("");
  }
  const split = (a,label="")=>[[label+"通常球",a.filter(p=>!p.group)],[label+"魔球",a.filter(p=>p.group)]];
  const [[,ordinary],[,magic]]=split(rows);
  log("# CPU打者の二段変化への対応と反復学習　改修後の検証\n");
  log("[改修前の集計](cpu-pitch-response.md)と同じ組み合わせ、同じ開始時の乱数シードを使用。打席の結果によって以降の試合展開や配球も変わるため、1球ずつ同一の比較ではない。\n");
  log("大花火スタジアムの3回制で、CPU投手4段階（ふつう以上）とCPU打者5段階を総当たり。各組み合わせ"+games+"試合、計"+games*20+"試合で対象投手の"+rows.length+"球を集計。ドジャース、タイガーズ、侍ジャパン、オールスターの同一チーム対戦を均等に割り当て、先攻・後攻を交互にした。各試合で打数と安打数をゲームの公式記録と照合した。\n");
  log("- 魔球は横の曲げ方または加減速が一球の途中で逆に切り替わった球。通常球には直球、単方向の変化球、手前から一度だけ曲がる球などを含む。打者に当たった場合や早い接触でも分類が偏らないよう、同じリリースから本塁まで飛ばした軌道を使った。横の切り返しは逆方向への変化が作用したことを指し、球自体が左右両方に動くとは限らない。");
  log("- 空振り率とファウル率はバントを除いたスイングのうち、それぞれ空振りとファウルの割合。被打率は打席を終えた投球に対応する安打数÷打数。見逃し三振を含め、四死球・犠打・犠飛を除く。");
  log("- 同じ打席内の前の球の効果は切り分けられない。各表の内訳は独立した実験ではなく、同じ試合を条件別に集計したもの。\n");
  log("## 全体と変化の組み合わせ\n");
  table([...split(rows),["横だけ切り返し",magic.filter(p=>p.group===1)],["緩急だけ切り返し",magic.filter(p=>p.group===2)],["横・緩急とも切り返し",magic.filter(p=>p.group===3)]]);
  log("## 打者が見た軌道と反復学習\n");
  log("打者は投手の操作を参照せず、見えている球の移動から変化の切り返しを推定する。球筋を追う時間や横方向の速度上限の影響で、実際の指示と判別結果が異なる場合がある。魔球"+magic.length+"球のうち"+magic.filter(p=>p.readDelay).length+"球、通常球"+ordinary.length+"球のうち"+ordinary.filter(p=>p.readDelay).length+"球で、打者の最終判断に切り返しの影響が出た。見送りも含む。\n");
  log("打線で共有する履歴は同じ投手の直近14球まで。横の方向と緩急の順番は別々に覚え、同じ方向の切り返しを繰り返すほど読み違いが小さくなる。他の球を挟むと効果が薄れ、投手交代や試合終了でリセットする。\n");
  log("同じ軌道、同じ基礎タイミングのまま経験回数だけを変えるテストは `node tests/cpu-reversal.js` で再現できる。出力の数値は減速後に加速する球に対するスイング予定時刻の追加の遅れ（ミリ秒）で、実戦の平均ではない。\n");
  log("## 打者側の難易度別\n");
  table(levels.slice(1).flatMap((name,i)=>split(rows.filter(p=>p.battingLevel===i+1),name+"・")));
  log("## 詳細な動き別\n");
  log("手前は投球距離の70％以降に初めて横変化または緩急が生じた場合。横と緩急の両方を切り返す球は、両方の方向別集計に含む。\n");
  table([["通常球・手前の変化なし",ordinary.filter(p=>!p.late)],["通常球・手前で変化",ordinary.filter(p=>p.late)],
    ["横・内→外",magic.filter(p=>p.bendSwitch!==null&&p.dir<0)],["横・外→内",magic.filter(p=>p.bendSwitch!==null&&p.dir>0)],
    ["緩急・加速→減速",magic.filter(p=>p.speedSwitch!==null&&p.shift>0)],["緩急・減速→加速",magic.filter(p=>p.speedSwitch!==null&&p.shift<0)]]);
  log("## コース別\n");
  table([["内角","in"],["中央付近（左右18px未満）","mid"],["外角","away"],["ゾーン外","out"]].flatMap(([n,c])=>split(rows.filter(p=>c==="out"?!p.zone:p.location===c),n+"・")));
  log("## 球種別\n");
  table([["制球","normal"],["速球","fast"],["遅球","slow"],["決め球","special"]].flatMap(([n,c])=>split(rows.filter(p=>p.type===c),n+"・")));
  log("## 2ストライク後の魔球の選択\n");
  log("投手側の難易度別に、本塁までの軌道で集計。併用は合計で1球とし、直前に同じ投手が投げた球といずれかの切り返しが重なれば連投に数えた。\n");
  log("| 投手 | 投球数 | 減速→加速 | 内→外 | いずれか | 連投数 |");
  log("|---|---:|---:|---:|---:|---:|");
  for(const lv of [2,3,4,5,0]){
    let n=0, speed=0, bend=0, either=0, repeats=0, prev;
    for(const p of rows){
      if(lv && p.level!==lv)continue;
      const up=p.speedSwitch!==null && p.shift<0;
      const away=p.bendSwitch!==null && p.dir<0;
      if(p.s===2){
        n++; speed+=up; bend+=away; either+=up||away;
        if(prev && prev.p.battingLevel===p.battingLevel && prev.p.level===p.level &&
          prev.p.game===p.game && prev.p.pitcher===p.pitcher &&
          ((up&&prev.up)||(away&&prev.away)))repeats++;
      }
      prev={p,up,away};
    }
    log("| "+[levels[lv]||"全体",n,rate(speed,n),rate(bend,n),rate(either,n),repeats].join(" | ")+" |");
  }
  log("\n## 2ストライク後の決め球としての成績\n");
  log("三振率は2ストライク後の全投球に対して、その球で三振を取った割合。緩急の方向別には横の切り返しを併用した球も含む。\n");
  log("| 投球 | 投球数 | 空振り率 | 三振率 | 被打率 | 被本塁打÷打数 |");
  log("|---|---:|---:|---:|---:|---:|");
  for (const [label,group] of [...split(rows),["横だけ切り返し",magic.filter(p=>p.group===1)],
    ["加速→減速",magic.filter(p=>p.speedSwitch!==null&&p.shift>0)],
    ["減速→加速",magic.filter(p=>p.speedSwitch!==null&&p.shift<0)]]) {
    const pitches=group.filter(p=>p.s===2), t=total(pitches);
    log("| "+[label,pitches.length,rate(t.whiff,t.attempt),rate(t.k,pitches.length),avg(t.hit,t.ab),rate(t.hr,t.ab)].join(" | ")+" |");
  }
  log("");

  log("## 条件をそろえた比較\n");
  log("投打の難易度、球種、ストライク数、ボール数（0〜1、2〜3）、コース（内・中央・外・内のボール・外のボール）が同じ組に分けた。スイングと打数は別々に集計。各組で両者の分母の小さい方を共通の重みにし、一方しかない組を除いた。投打の個人差や配球順などは残るため、因果効果を示す数値ではない。\n");
  log("| 比較対象 | 通常球の空振り率 | 対象の空振り率 | 重み合計 | 通常球の被打率 | 対象の被打率 | 重み合計 |");
  log("|---|---:|---:|---:|---:|---:|---:|");
  const groupBy = list => {
    const map = new Map();
    for(const p of list) {
      const key=[p.level,p.battingLevel,p.type,p.s,+(p.b>=2),p.location].join("/");
      if(!map.has(key)) map.set(key,[]);
      map.get(key).push(p);
    }
    return new Map(Array.from(map,([k,a])=>[k,total(a)]));
  };
  const baseline=groupBy(ordinary);
  function matched(name,list) {
    const sub=groupBy(list);
    const cells=[name];
    for(const [n,d,fmt] of [["whiff","attempt",rate],["hit","ab",avg]]) {
      let a=0,b=0,w=0;
      for(const [key,t] of sub) {
        const u=baseline.get(key);
        if(!u || !u[d] || !t[d]) continue;
        const weight=Math.min(u[d],t[d]);
        a+=weight*u[n]/u[d]; b+=weight*t[n]/t[d]; w+=weight;
      }
      cells.push(fmt(a,w),fmt(b,w),w);
    }
    log("| "+cells.join(" | ")+" |");
  }
  matched("魔球全体",magic);
  matched("横だけ切り返し",magic.filter(p=>p.group===1));
  matched("加速→減速（横の切り返し併用含む）",magic.filter(p=>p.speedSwitch!==null&&p.shift>0));
  matched("減速→加速（同上）",magic.filter(p=>p.speedSwitch!==null&&p.shift<0));
  matched("横・緩急とも切り返し",magic.filter(p=>p.group===3));
  log("\n## 集計のばらつき\n");
  // Resample entire games within each matchup so pitches in the same game
  // stay together. Intervals describe pooled, unadjusted differences.
  const batches = new Map();
  for (const p of rows) {
    const key=p.level+"/"+p.battingLevel;
    if(!batches.has(key)) batches.set(key, Array.from({length:games},()=>Array(8).fill(0)));
    const v=batches.get(key)[p.game], i=p.group?4:0;
    v[i]+=p.whiff; v[i+1]+=p.attempt; v[i+2]+=p.hit; v[i+3]+=p.ab;
  }
  let seed=1707;
  const draws=[],avgs=[];
  for(let k=0;k<2000;k++) {
    const t=Array(8).fill(0);
    for(const batch of batches.values()) for(let j=0;j<games;j++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const v=batch[Math.floor(seed/4294967296*games)];
      for(let i=0;i<8;i++) t[i]+=v[i];
    }
    draws.push(100*(t[4]/t[5]-t[0]/t[1]));
    avgs.push(t[6]/t[7]-t[2]/t[3]);
  }
  function interval(nums,n) {
    nums.sort((a,b)=>a-b);
    return [nums[50],nums[1949]].map(x=>(x>0?"+":"")+x.toFixed(n)).join(" ～ ");
  }
  log("難易度の組み合わせごとに試合単位で2,000回再抽出した。条件調整前の差（魔球引く通常球）の95％ブートストラップ区間は、空振り率が"+interval(draws,1)+"ポイント、被打率が"+interval(avgs,3)+"。\n");
  log("再集計には `node tests/cpu-pitch-response.js "+games+"` の後に `node tests/cpu-pitch-response.js "+games+" --report` を実行する。");
}
