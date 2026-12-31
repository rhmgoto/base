const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { assert } = require('./check-utils');
const harness = fs.readFileSync(path.join(__dirname, 'baserunning.js'), 'utf8')
  .split('const unit = createGameContext();')[0];
const context = new Function('require', '__dirname', harness + '\nreturn createGameContext();')(require, __dirname);
const result = vm.runInContext(`(() => {
  const checks = {};
  for (const trajectory of ['grounder', 'liner', 'fly']) {
    const origin = { x: 600, y: 1600 };
    const landing = { x: 800, y: 900 };
    const target = { x: 900, y: 550 };
    const hit = { origin, target, trajectory, isGrounder: trajectory === 'grounder',
      isLiner: trajectory === 'liner', power: 0.7, ballTime: 1.2, maxHeight: 160 };
    defenseState = { ...createDefenseState(), active: true, origin, target,
      landingTarget: landing, battedBall: hit, duration: 10000,
      outcome: { caught: false } };
    const duration = hit.isGrounder ? getDefenseGrounderTravelSeconds()
      : hit.ballTime + getDefenseRollDuration(hit, landing, target);
    let previous = null;
    let smooth = true;
    for (let t = 0; t <= duration + 0.1; t += 1 / 120) {
      const p = getDefenseBallPoint(0, 0, t);
      const h = getDefenseBallHeightAtPoint(0, t);
      if (![p.x, p.y, h].every(Number.isFinite) || h < 0) smooth = false;
      if (previous && (Math.hypot(p.x - previous.x, p.y - previous.y) > 20
        || Math.abs(h - previous.h) > 12)) smooth = false;
      previous = { ...p, h };
    }
    checks[trajectory + 'Continuous'] = smooth;
    checks[trajectory + 'StopsOnGround'] = Math.abs(previous.h) < 0.001;
    // 捕球で軌道の終点・時刻が書き換わっても、接触した位置が保たれる。
    const contactTime = 0.63;
    const contact = getDefenseBallPoint(0, 0, contactTime);
    ball.x = contact.x; ball.y = contact.y;
    const contactHeight = getDefenseBallHeightAtPoint(0, contactTime);
    const glove = { x: contact.x + 18, y: contact.y - 9 };
    startDefenseCatchVisual({ role: 'SS', fielding: 5 }, glove, contactTime, !hit.isGrounder);
    defenseState.target = glove;
    defenseState.outcome = { caught: true, needsThrow: hit.isGrounder, fieldingTime: contactTime };
    const after = getDefenseBallPoint(0, 0, contactTime);
    const afterHeight = getDefenseBallHeightAtPoint(0, contactTime);
    checks[trajectory + 'CatchContinuous'] = Math.hypot(after.x - contact.x, after.y - contact.y) < 0.001
      && Math.abs(afterHeight - contactHeight) < 0.001;
    const held = getDefenseBallPoint(0, 0, contactTime + 1);
    checks[trajectory + 'HeldAtGlove'] = Math.hypot(held.x - glove.x, held.y - glove.y) < 0.001;
    ball.active = true;
    drawMiniDefenseField(1010, 104, 240, 176);
  }
  for (const power of [0.1, 0.7, 1.3]) {
    let lastSpeed = Infinity;
    let previous = 0;
    let slowing = true;
    for (let i = 1; i <= 1000; i++) {
      const p = getNaturalRollingProgress(i / 1000, { power });
      const speed = p - previous;
      if (speed < 0 || speed > lastSpeed + 1e-10) slowing = false;
      previous = p; lastSpeed = speed;
    }
    checks['rollDecelerates' + power] = slowing && previous === 1;
    checks['rollStopsSmoothly' + power] = lastSpeed < 0.00001;
  }
  // 野手に遮られない打球を、打撃から停止まで同じ時計で追う。
  const origin = { ...defenseField.bases.home };
  const direction = { x: 0, y: -1 };
  const atDepth = depth => ({ x: origin.x, y: origin.y - depth });
  const pointAt = time => getDefenseBallPoint(0, 0, time);
  const heightAt = time => getDefenseBallHeightAtPoint(0, time);
  for (const [trajectory, depth, ballTime, flags] of [
    ['grounder', 620, 0.37, { isGrounder: true, isLineEdgeGrounder: true, power: 0.96, exitSpeedKmh: 140 }],
    ['liner', 1030, 1.25, { isLiner: true, isLineDrop: true, power: 0.68, exitSpeedKmh: 127 }],
    ['fly', 1020, 2.81, { isFrontDrop: true, isSoftDrop: true, power: 0.55, exitSpeedKmh: 95 }]
  ]) {
    const landing = atDepth(depth);
    const hit = { origin, direction, trajectory, target: landing, flightDistance: depth,
      landingDistance: depth, ballTime, maxHeight: 120, ...flags };
    const target = hit.isGrounder ? atDepth(1700) : getDefenseFieldingTarget(hit, { kind: 'single' });
    defenseState = { ...createDefenseState(), active: true, origin, landingTarget: landing, target,
      battedBall: hit, duration: 10000, outcome: { caught: true, needsThrow: true, fieldingTime: 7 } };
    const end = ballTime + getDefenseRollDuration(hit, landing, target);
    const step = 1 / 120;
    const before = pointAt(ballTime - step).y - pointAt(ballTime).y;
    const after = pointAt(ballTime).y - pointAt(ballTime + step).y;
    checks[trajectory + 'KeepsMomentum'] = after > before * 0.6 && after <= before;
    checks[trajectory + 'TouchesDown'] = Math.abs(heightAt(ballTime)) < 0.001
      && heightAt(ballTime + 0.14) > 0 && heightAt(ballTime + 0.8) === 0;
    checks[trajectory + 'RollsOnGround'] = pointAt(ballTime + 0.8).y - target.y > 150;
    let speed = before;
    let slowing = true;
    for (let t = ballTime; t < end; t += step) {
      const delta = pointAt(t).y - pointAt(t + step).y;
      if (delta < -1e-8 || delta > speed + 1e-8) slowing = false;
      speed = delta;
    }
    checks[trajectory + 'SlowsToRest'] = slowing && speed < 0.1 && Math.abs(pointAt(end).y - target.y) < 0.001;
    const during = pointAt(ballTime + 0.5);
    defenseState.outcome = { caught: false };
    checks[trajectory + 'IndependentOfPickupEstimate'] = Math.abs(during.y - pointAt(ballTime + 0.5).y) < 0.001;
  }
  const nearFence = getFenceIntersectionFromPoint(origin, direction).travelDistance - 12;
  const deep = { origin, direction, target: atDepth(nearFence), flightDistance: nearFence,
    landingDistance: nearFence, trajectory: 'liner', isLiner: true, power: 1, ballTime: 2 };
  const stop = getDefenseFieldingTarget(deep, { kind: 'double' });
  checks.noReverseAtFence = stop.y < deep.target.y && !isPastOutfieldFence(stop);
  for (const grounder of [true, false]) {
    const origin = { ...defenseField.bases.home };
    const hit = { origin, target: { x: origin.x + 900, y: origin.y - 120 },
      direction: normalize({ x: 1, y: -0.15 }), isFoulBall: true,
      isGrounder: grounder, trajectory: grounder ? 'grounder' : 'fly',
      ballTime: 1.2, maxHeight: grounder ? 8 : 260, power: 0.7 };
    const target = getFoulBallFieldingTarget(hit);
    defenseState = { ...createDefenseState(), active: true, foulPlay: true,
      startTime: performance.now(), duration: 15000, origin, target, landingTarget: hit.target,
      battedBall: hit, outcome: { kind: 'foul', caught: false, fieldingTime: 1.2 },
      chosenFielder: { role: 'SS', x: origin.x - 200, y: origin.y - 400 } };
    gamePhase = 'defense';
    const end = getFoulBallTravelEndSeconds();
    checks['foulNoPhantomHolder' + grounder] = !hasFielderSecuredBall(2.3);
    hit.isFoulBall = false; defenseState.foulPlay = false;
    checks['uncaughtFairBallNoPhantomHolder' + grounder] = !hasFielderSecuredBall(2.3);
    hit.isFoulBall = true; defenseState.foulPlay = true;
    checks['foulTrackedUntilSettled' + grounder] = !shouldResolveDefensePlayNow(end + 0.5)
      && shouldResolveDefensePlayNow(end + 1.21)
      && getDefenseDuration(hit, defenseState.outcome, null, null, target) >= (end + 1.2) * 1000;
    checks['foulCameraCoversPath' + grounder] = isInfieldOverviewActive();
    const camera = getInfieldOverviewCamera();
    for (const p of [origin, hit.target, target]) {
      const x = p.x * camera.scale + camera.x, y = p.y * camera.scale + camera.y;
      checks['foulFrame' + grounder + p.x] = x >= 0 && x <= canvas.width && y >= 145 && y <= canvas.height;
    }
    const catchTime = 0.7;
    const contact = getDefenseBallPoint(0, 0, catchTime);
    Object.assign(ball, contact);
    const glove = { x: contact.x + 12, y: contact.y - 8 };
    completeUnifiedCircleCatch({ role: 'SS', fielding: 20, arm: 5, speed: 5 }, glove, catchTime);
    const captured = getDefenseBallPoint(0, 0, catchTime);
    checks['foulCatchNoWarp' + grounder] = Math.hypot(captured.x - contact.x, captured.y - contact.y) < 0.001;
    const later = getDefenseBallPoint(0, 0, catchTime + 0.5);
    checks['foulCatchHolds' + grounder] = Math.hypot(later.x - glove.x, later.y - glove.y) < 0.001;
    checks['foulCatchKeepsCamera' + grounder] = getInfieldOverviewCamera().scale === camera.scale;
    let ballsDrawn = 0;
    const drawIcon = drawBaseballIcon;
    drawBaseballIcon = () => { ballsDrawn++; };
    drawDefenseCatchBallTransition(catchTime + 0.5, 8, 0.35);
    drawBaseballIcon = drawIcon;
    checks['foulCatchStaysVisible' + grounder] = ballsDrawn === 1;
  }
  checks.flyVisiblyAboveGrounder = getInfieldBallDisplayHeight(180, { isGrounder: false }) > 100
    && getInfieldBallDisplayHeight(12, { isGrounder: true }) < 8;
  checks.catchStyleSelection = getDefenseCatchStyle(0.3, 0, false) === 'normal'
    && getDefenseCatchStyle(0.9, 0, false) === 'scoop'
    && getDefenseCatchStyle(0.9, 1, true) === 'stretch'
    && getDefenseCatchStyle(0.3, getLiveCircleCatchReachHeight(), true) === 'jump';
  for (const style of ['normal', 'stretch', 'jump', 'scoop']) {
    for (const overview of [false, true]) {
      const point = { x: 650, y: 750 };
      defenseState = { ...createDefenseState(), active: true,
        outcome: { caught: true }, battedBall: { isGrounder: style === 'scoop' },
        catchVisual: { point, fromX: 710, shadowX: 710, shadowY: 750,
          fromY: 710, heightAtContact: 40, startTime: 1, duration: 0.2, catchStyle: style } };
      const initial = getDefenseCatchMotion(point.x, point.y, 1, overview);
      const expectedY = overview ? 750 - getInfieldBallDisplayHeight(40) : 710;
      checks['gloveContactsBall' + style + overview] = Math.abs(initial.gloveWorld.x - 710) < 0.001
        && Math.abs(initial.gloveWorld.y - expectedY) < 0.001;
      let continuous = true, previous = null;
      const scale = 1.08 * (overview ? 1.28 : 1);
      for (let i = 0; i <= 100; i++) {
        const motion = getDefenseCatchMotion(point.x, point.y, 1 + i / 100, overview);
        const gx = motion.glove.x, gy = motion.glove.y * motion.bodyScaleY;
        const renderedX = point.x + scale * (motion.leanX + gx * Math.cos(motion.rotation) - gy * Math.sin(motion.rotation));
        const renderedY = point.y + scale * (motion.drop - motion.lift + gx * Math.sin(motion.rotation) + gy * Math.cos(motion.rotation));
        if (Math.hypot(renderedX - motion.gloveWorld.x, renderedY - motion.gloveWorld.y) > 0.001) continuous = false;
        if (previous && Math.hypot(motion.gloveWorld.x - previous.x, motion.gloveWorld.y - previous.y) > 8) continuous = false;
        previous = motion.gloveWorld;
      }
      const rest = getDefenseCatchMotion(point.x, point.y, 2, overview);
      checks['gloveTracksBall' + style + overview] = continuous;
      checks['catchReturnsToRest' + style + overview] = rest.amount === 0 && rest.lift === 0 && rest.leanX === 0
        && Math.hypot(rest.gloveWorld.x - (point.x - 33 * scale), rest.gloveWorld.y - (point.y + 25 * scale)) < 0.001;
      checks['catchBodyAction' + style + overview] = style === 'jump' ? initial.lift > 0
        : style === 'stretch' ? Math.abs(initial.rotation) > 0
        : style === 'scoop' ? initial.drop > 0 && initial.bodyScaleY < 1
        : initial.lift === 0 && initial.drop === 0 && initial.rotation === 0;
    }
  }
  // 守備画面で最初の更新を行う前に、打球からの移動時間が消えないこと。
  startGame('versus');
  for (const label of ['centerReturnGrounder', 'popup']) {
    startDefensePlay(hitLabels[label], 'hit', 0.35, 0, normalize({x: -0.35, y: -1}),
      {unifiedDistanceRatio: 0.23, quality: 0.5});
    const play = defenseState;
    const firstFrame = 1000 / 60;
    __advanceTime(firstFrame);
    updateDefensePlay(performance.now());
    const infield = play.fielders.filter(f => isInfielderRole(f.role));
    checks[label + 'ImmediateInfieldStep'] = isInfieldOverviewActive() && infield.length === 3
      && infield.every(f => {
        const target = getDefenseFielderMovementTarget(f, firstFrame / 1000);
        const pos = getDefenseFielderDrawPosition(f);
        return target && Math.hypot(pos.x - f.x, pos.y - f.y) > 0.22
          && (pos.x - f.x) * (target.x - f.x) + (pos.y - f.y) * (target.y - f.y) > 0;
      });
    checks[label + 'OutfieldTimingUnchanged'] = play.fielders.filter(f => !isInfielderRole(f.role))
      .every(f => f.currentX === f.x && f.currentY === f.y);
    if (label === 'popup') {
      const cover = infield.filter(f => f.role !== play.chosenFielder.role);
      checks.popupCoverLimited = cover.length === 2 && cover.every(f => {
        const target = getDefenseFielderMovementTarget(f, 0);
        return target && Math.hypot(target.x - f.x, target.y - f.y) < 60;
      });
    }
  }
  for (const role of ['P', '2B', 'SS']) {
    checks[role + 'StartAndArrival'] = [1, 5, 10].every(fielding => {
      const f = {role, fielding, x: 0, y: 0};
      return getFielderReactionDelay(f) === 0 && getFielderRunDistance(f, 1 / 120) > 0
        && [0.01, 0.25, 0.5, 1, 1.5, 3].every(t => {
          const target = {x: getFielderRunDistance(f, t), y: 0};
          return Math.abs(getDefenseFielderArrivalTime(f, target) - t) < 1e-8;
        });
    });
  }
  // 同じ打者・初速でも、回転によって内野を越えて沈む球と伸びる球が生まれる。
  activeBatter = { ...activeBatter, meet: 7, power: 6 };
  const drive = (angle, driveSpin) => makeContactDrive({
    swingType: 'strong', unifiedQuality: .67, exitVelocity: .9, liftGrade: .7,
    direction: {x: 0, y: -1}, driveSpin
  }, angle, false).battedProfile.driveArc;
  const low = drive(8, 0), sink = drive(16, 0), carry = drive(16, .8);
  checks.lowDriveClearsInfield = low.trajectory === 'liner' && low.angle > 10
    && low.rangeMeters > 45 && low.rangeMeters < 75;
  checks.linerDropsShort = sink.speedKmh === carry.speedKmh && sink.rangeMeters > 45
    && sink.rangeMeters < 75 && carry.rangeMeters > 75 && sink.seconds < carry.seconds;
  checks.flyUnaffected = drive(25, 0).rangeMeters === drive(25, .8).rangeMeters;
  return checks;
})()`, context);
for (const [name, passed] of Object.entries(result)) assert(passed, name);
console.log('Defense ball motion checks passed', result);
