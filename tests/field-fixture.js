"use strict";
// Original fixed batted-ball fixtures. The random stream after startGame
// also generates runner ratings, fielder arms and contact rolls. Restore
// its recorded position (dab5804), independent of the unused opening pitch.
const setupDraws={
  41307:12,42337:14,41235:13, // H.2 横っ飛び併殺、返球中の進塁
  130:11, // H.1の走速度で捕球後にハンブルする打球
  2:11,41:11,41010:11,41017:11,41047:11,42738:11,79190:11,190208:11,2153968:11,
  41003:12,41005:12,41089:12,41091:12,41099:12,55433:12,118785:12,1512529:12,
  7919:13,41014:13,41032:13,41042:13,41062:13,41093:13,41115:13,41194:13,1773856:13,
  41009:14,41043:14,41095:14,41104:14,41174:14,41180:14,41503:14,42484:14,966118:14,
  41125:15,41151:15,1869984:15,2155832:15
};
// Keep the same contact, players and bases. Advance the seeded stream only
// after contact so these recovery cases still hit the reduced error chances.
const recoveryDraws={7919:16,118785:18,130:11,41042:10,41032:85};
module.exports=(source,level)=>source
  .replace(/\}\s*$/, `
    const skip=${JSON.stringify(recoveryDraws)}[seed]??0;
    for(let n=0;n<skip;n++)Math.random();
  }`)
  .replace("function startTrial(seed){","function startTrial(seed,offset=0){")
  .replace("power,0,direction,profile","power,0,offset?normalize({x:direction.x+offset,y:direction.y}):direction,profile")
  .replace('startGame("watch");',`cpuAI?.configure({away:${level},home:${level}});startGame("watch");`)
  .replace("const rating=",`
    const draws=${JSON.stringify(setupDraws)}[seed];
    assert(draws,"Missing recorded field fixture "+seed);
    rng=seed>>>0;
    for(let n=0;n<draws;n++)Math.random();
    const rating=`);

// Replay the recorded races for scoring, baserunning and presentation tests.
// Live games and the speed/catch tests use the current defense unchanged.
module.exports.recordedPace = `
  const liveMove = getFieldingMoveSpeed, liveThrow = getThrowProfile;
  getFieldingMoveSpeed = rating => liveMove(rating) / 1.08;
  getThrowProfile = (...args) => {
    const p = liveThrow(...args);
    return {...p, throwSpeed:p.throwSpeed/1.08, throwTime:p.throwTime*1.08};
  };
`;
