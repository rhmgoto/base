"use strict";
// node tests/cpu-walk-audit.js [--report]
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const {isMainThread,Worker,workerData}=require("node:worker_threads");
const {root,simulate}=require("./audit-harness");
const {survey}=require("./pitch-distribution");
const dir=path.join(root,"backups","walk-audit");
const file=(bat,pitch,take)=>path.join(dir,[bat,pitch,take?"take":"normal"].join("-")+".json");
const levels=[1,2,3,4,5], games=48;
if (!isMainThread) {
  const bat=workerData;
  for (const takeOutside of [false,true]) for (const pitch of levels) {
    const audit={takeOutside,games:[]};
    const {pitches,maxError}=simulate(321,survey,pitch,games,bat,true,audit);
    assert.equal(audit.games.length,games);
    assert(pitches.every(p=>p.zone || p.swing || p.kind==="hbp" || p.kind==="ball"));
    fs.writeFileSync(file(bat,pitch,takeOutside),JSON.stringify({totals:audit.games,pitches}));
    console.log(bat,pitch,takeOutside,pitches.length,maxError);
  }
} else if (process.argv.includes("--report")) {
  report();
} else {
  fs.mkdirSync(dir,{recursive:true});
  for (const bat of levels) {
    const worker=new Worker(__filename,{workerData:bat});
    worker.on("exit",code=>{if(code)process.exitCode=code;});
  }
}

function report(){
  const lv=["全体","かんたん","ふつう","つよい","かなりつよい","最強"];
  const sum=(a,f)=>a.reduce((n,p)=>n+Number(f(p)),0);
  const pct=(n,d,places=1)=>d?(100*n/d).toFixed(places)+"%":"—";
  const log=console.log;
  function table(head,rows){
    log("| "+head.join(" | ")+" |");
    log("|---|"+"---:|".repeat(head.length-1));
    for(const row of rows)log("| "+row.join(" | ")+" |");
    log("");
  }
  function read(take){
    return levels.flatMap(pitch=>levels.map(bat=>{
      const data=JSON.parse(fs.readFileSync(file(bat,pitch,take),"utf8"));
      assert.equal(data.totals.length,games);
      if(!take && pitch>=2 && process.argv.includes("--verify-previous")){
        const old=path.join(root,"backups","cpu-pitch-response","adaptive-48","bat"+bat+"-pitch"+pitch+".json");
        assert(JSON.stringify(data.pitches)===fs.readFileSync(old,"utf8"),old);
      }
      return {bat,pitch,...data};
    }));
  }
  function stat(groups,team="home"){
    const a=groups.flatMap(g=>g.pitches);
    const records=groups.flatMap(g=>g.totals.map(t=>t[team]));
    const pa=sum(records,r=>r.pa),bb=sum(records,r=>r.bb),ibb=sum(records,r=>r.ibb);
    const hbp=sum(records,r=>r.hbp),n=a.length;
    const out=sum(a,p=>!p.zone),swing=sum(a,p=>p.swing&&!p.zone),balls=sum(a,p=>p.kind==="ball");
    const third=sum(a,p=>p.b===2&&p.kind==="ball");
    const early=sum(a,p=>p.b===0&&!!p.pa);
    const inSwing=sum(a,p=>p.zone&&p.swing);
    const last=a.filter(p=>p.b===3);
    if(team==="home"){
      assert.equal(hbp+balls+swing,out);
      assert.equal(bb,sum(last,p=>p.kind==="ball"));
    }
    return {ng:records.length,pa,bb,ibb,hbp,n,out,swing,balls,third,early,inSwing,last,
      rate:pct(bb,pa,2),reach:pct(third,pa),per:(n/pa).toFixed(2),off:pct(out,n),chase:pct(swing,out),
      inRate:pct(inSwing,n-out),ballRate:pct(balls,n)};
  }
  const all=read(false), take=read(true), old=all.filter(g=>g.pitch>=2);
  const original=stat(old),other=stat(old,"away");
  const subset=(groups,k,i)=>stat(groups.filter(g=>!i||g[k]===i));
  const rank=[...levels,0], totals=stat(all);
  if(process.argv.includes("--verify-previous"))assert.equal(original.bb,34);
  log("# CPU同士の対戦で四球が少ない理由\n");
  log("大花火スタジアムの3回制で、投打の難易度25通りを各48試合、計1,200試合ずつ検証。4チームの同一チーム対戦を均等に使用し、先攻と後攻を交互に設定。通常の試合と、検証環境で対象打線にゾーン外を見送らせる試合で同じ開始シードを使った。\n");
  const alt=stat(take);
  log("## 主な結果\n");
  log("通常四球は対象打線の"+totals.pa+"打席で"+totals.bb+"個（"+totals.rate+"）。ゾーン外を見送る実験では"+alt.pa+"打席で"+alt.bb+"個（"+alt.rate+"）だった。低難易度でボール球に手を出すことが四球を減らす一方、見送るだけでは四球が生まれにくい。\n");
  log("3ボールに進んだ打席は"+totals.third+"打席（"+totals.reach+"）。そこからのゾーン外スイングは"+sum(totals.last,p=>!p.zone&&p.swing)+"球にとどまる。調整する場合は、3ボール以前に打席が終わる理由に注目したい。\n");
  log("## 前回の960試合の集計範囲\n");
  log("前回は投手「ふつう」以上の4段階、打者5段階で、設定上のチームAが投げた通常四球だけを数えた。両軍の打者成績から申告敬遠を分けて集計し、対象側の通常四球と4球目のボール判定の数を試合ごとに照合した。\n");
  table(["投球側","相手打席","通常四球","申告敬遠","四球計","死球","通常四球率"],
    [["前回の対象側",original],["反対側",other],["両軍合計",{
      pa:original.pa+other.pa,bb:original.bb+other.bb,ibb:original.ibb+other.ibb,hbp:original.hbp+other.hbp
    }]].map(([name,t])=>[name,t.pa,t.bb,t.ibb,t.bb+t.ibb,t.hbp,pct(t.bb,t.pa,2)]));
  log("## 全5段階の比較\n");
  log("以降は「かんたん」の投手を追加した1,200試合で対象側が投げた"+totals.n+"球を集計。各難易度240試合。反対側も数えると同じ組み合わせが重複するため、各試合で片側に統一した。\n");
  log("- ゾーン外はバットや体に当たらず本塁まで進んだ場合に、球が本塁に一度も触れない軌道。実際の投球を複製して判定した。");
  log("- ゾーン外スイング率はゾーン外の球に手を出した割合。バントを含み、死球はゾーン外の見送りとして分母に含む。ボール判定率は全投球のうち実際にカウントに加わった割合。");
  log("- 四球率は通常四球を全打席で割った値。3ボール到達は3個目のボール判定を数え、フルカウントからのファウルによる重複を避けた。球数は投球数÷打席数。\n");
  for(const [key,title] of [["pitch","投手"],["bat","打者"]]){
    log("### CPU"+title+"の難易度別\n");
    table([title,"打席","投球数","ゾーン外","ゾーン外スイング","ゾーン内スイング","ボール判定","球数／打席","3ボール到達","通常四球","四球率"],
      rank.map(i=>{const t=subset(all,key,i);return [lv[i],t.pa,t.n,t.off,t.chase,t.inRate,t.ballRate,t.per,t.third,t.bb,t.rate];}));
  }
  const pitches=all.flatMap(g=>g.pitches);
  log("### 初球の打撃判断\n");
  log("投球なしの申告敬遠は分母から除外。初球決着は初球で打席が終了した割合で、死球も含む。\n");
  table(["打者","初球数","初球スイング率","初球のゾーン内スイング率","初球決着率"],
    rank.map(i=>{
      const a=pitches.filter(p=>(!i||p.battingLevel===i)&&!p.b&&!p.s), z=a.filter(p=>p.zone);
      return [lv[i],a.length,pct(sum(a,p=>p.swing),a.length),pct(sum(z,p=>p.swing),z.length),pct(sum(a,p=>!!p.pa),a.length)];
    }));
  log("### 投球前のボールカウント別\n");
  table(["ボール数","投球数","ゾーン外","ゾーン外率","うち振った数","うち死球","ボール判定","ボール判定率"],
    [0,1,2,3].map(b=>{
      const a=pitches.filter(p=>p.b===b), t=a.filter(p=>!p.zone), balls=sum(a,p=>p.kind==="ball");
      return [b,a.length,t.length,pct(t.length,a.length),sum(t,p=>p.swing),sum(t,p=>p.kind==="hbp"),balls,pct(balls,a.length)];
    }));
  log("ボールがまだ一つもない時点で決着した打席は"+totals.early+"打席（全打席の"+pct(totals.early,totals.pa)+"）。\n");
  log("### 12カウントの内訳\n");
  table(["ボール－ストライク","投球数","ゾーン外率","ゾーン外スイング率","ボール判定数","ボール判定率","その球で打席終了"],
    [0,1,2,3].flatMap(b=>[0,1,2].map(s=>{
      const a=pitches.filter(p=>p.b===b&&p.s===s), t=a.filter(p=>!p.zone), balls=sum(a,p=>p.kind==="ball");
      const ended=sum(a,p=>!!p.pa)+(b===3?balls:0);
      return [b+"－"+s,a.length,pct(t.length,a.length),pct(sum(t,p=>p.swing),t.length),balls,pct(balls,a.length),pct(ended,a.length)];
    })));

  log("### ボール数ごとのゾーン外率\n");
  table(["投手","0ボール","1ボール","2ボール","3ボール"],
    levels.map(i=>[lv[i],...[0,1,2,3].map(b=>{
      const a=pitches.filter(p=>p.level===i&&p.b===b);
      return pct(sum(a,p=>!p.zone),a.length)+"（"+a.length+"球）";
    })]));
  log("### ストライク数ごとのゾーン外スイング率\n");
  table(["打者","0ストライク","1ストライク","2ストライク"],
    rank.map(i=>[lv[i],...[0,1,2].map(s=>{
      const a=pitches.filter(p=>(!i||p.battingLevel===i)&&p.s===s&&!p.zone);
      return pct(sum(a,p=>p.swing),a.length)+"（"+a.length+"球）";
    })]));
  log("## 比較実験　ゾーン外へのスイングを止めるとどうなるか\n");
  log("検証用の独立した環境で、対象打線がゾーン外を振ろうとしたときだけ見送りに変更。配球、ゾーン内の打撃判断、能力値、判定処理は共通。見送りでその後の配球や試合展開も変わるため、増えた四球がすべて特定のスイングに由来するとは限らない。ゾーンを完全に見切る極端な比較であり、実装する強さの目標値ではない。\n");
  const bunts=sum(take.flatMap(g=>g.pitches),p=>!p.zone&&p.bunt);
  assert.equal(alt.swing,bunts);
  log("実験側のゾーン外"+alt.out+"球のうち、通常のスイングは0回。すでに構えていたバントが"+bunts+"回あり、集計に含めた。\n");
  for(const [key,title] of [["pitch","投手"],["bat","打者"]]){
    table([title,"通常四球","見送り時の四球","通常四球率","見送り時の四球率","通常の3ボール到達","見送り時の3ボール到達","通常の球数／打席","見送り時の球数／打席"],
      rank.map(i=>{const t=subset(all,key,i),u=subset(take,key,i);
        return [lv[i],t.bb,u.bb,t.rate,u.rate,t.reach,u.reach,t.per,u.per];}));
  }
  log("## 対戦別の通常四球数／打席数\n");
  log("各組48試合で四球の件数が少ないため、1組ごとの細かな順位よりも難易度別の全体傾向を重視する。\n");
  table(["投手側 ↓ ／ 打者側 →",...levels.map(i=>lv[i])],
    levels.map(i=>[lv[i],...levels.map(j=>{
      const t=stat(all.filter(g=>g.pitch===i&&g.bat===j));
      return t.bb+"／"+t.pa;
    })]));
  log("再現手順は `node tests/cpu-walk-audit.js` を実行し、続けて `node tests/cpu-walk-audit.js --report` を実行する。");
}
