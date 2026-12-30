"use strict";

// Exercise the real polling and fixed-step path. Direct calls to the button
// handler miss errors in pad discovery, team assignment and resume handling.
const { simulate } = require("./audit-harness");

function exercise() {
  const frame = 1000 / 60;
  const createPad = index => ({
    index, connected: true,
    // Rounded idle readings from the two attached controllers (15 buttons).
    axes: [.004, .004, .004, 0, 0, .004, 0, 0, 0, 3.286],
    buttons: Array.from({ length: 15 }, () => ({ pressed: false, value: 0 }))
  });
  const a = createPad(0), b = createPad(1);
  let pads = [a, b, null, null];
  navigator.getGamepads = () => pads;
  draw = () => {};
  function press(pad, index, down = true) {
    pad.buttons[index].pressed = down;
    pad.buttons[index].value = Number(down);
  }
  function advance(ticks = 1) {
    __advanceTime(ticks * frame);
    gameLoop(performance.now());
  }
  function start(mode = "single") {
    modeSelect.value = mode;
    firstBatSelect.value = "away";
    startGame(mode);
    assert.equal(gamePhase, "playing");
    if (isSwitchBatterChoicePending()) confirmSwitchBatterChoice();
    advance();
  }

  start();
  assert.equal(getGamepadForTeam("away"), a);
  assert.equal(getGamepadForTeam("home"), b);
  assert.deepEqual(getBatterGamepadMove(), { x: 0, y: 0 });
  const initial = { x: batter.x, y: batter.y };
  a.axes[0] = -.7;
  a.axes[1] = -.7;
  advance(3);
  assert(batter.x < initial.x && batter.y < initial.y, "left stick moves the batter on both axes");
  a.axes[0] = a.axes[1] = 0;
  press(a, 2);
  advance(3);
  assert.equal(swingState.isSwinging, true, "button 2 triggers a swing");
  assert.equal(swingState.type, "strong");
  assert(Math.abs(gameNow() - swingState.startTime) < .01, "no backdating into catch-up ticks");

  // Start a new game with a selection press and an unrelated button held.
  press(a, 10);
  press(b, 3);
  a.axes[0] = .8;
  start();
  assert(!swingState.isSwinging, "the menu press must not carry into play");
  assert(getBatterGamepadMove().x > 0, "a held button must not suppress the stick");
  press(a, 2, false);
  advance();
  press(a, 2);
  advance();
  assert(swingState.isSwinging, "only the released button needs rearming");
  press(a, 2, false);
  a.axes[0] = 0;
  press(b, 3, false);
  press(a, 3);
  start();
  assert.equal(isBuntButtonHeld(), false);
  press(a, 3, false);
  advance();
  press(a, 3);
  advance();
  assert.equal(isBuntButtonHeld(), true);
  press(a, 3, false);

  // Losing focus and returning with button 2 held requires a fresh press.
  start();
  suspendMatch();
  document.hasFocus = () => false;
  press(a, 2);
  advance(180);
  document.hasFocus = () => true;
  advance();
  assert(gameClock.suspended);
  press(a, 2, false);
  advance();
  press(a, 2);
  advance();
  assert(!gameClock.suspended, "a spare axis and a held unrelated button must not prevent resume");
  advance(3);
  assert(!swingState.isSwinging, "resuming must not also swing");
  press(a, 2, false);
  advance();
  press(a, 2);
  advance();
  assert(swingState.isSwinging);
  press(a, 2, false);

  // Both players can use the same button number independently.
  press(a, 2);
  start("versus");
  press(b, 7);
  advance();
  assert(pitcherReady);
  press(b, 7, false);
  press(b, 2);
  advance();
  assert.equal(pendingPitch?.typeKey, "fast");
  assert(!swingState.isSwinging);
  press(a, 2, false);
  press(b, 2, false);
  for (let i = 0; i < 100 && !ball.inPitch; i++) advance();
  assert(ball.inPitch);
  press(a, 2);
  advance();
  assert(swingState.isSwinging && swingState.type === "strong");

  // A missing pad must release its suppression even if its index is reused.
  start();
  pads = [null, null, null, null];
  advance();
  assert.equal(getGamepadForTeam("away"), null);
  const replacement = createPad(0);
  replacement.axes = [0, 0, -1, -1];
  pads[0] = replacement;
  press(replacement, 1);
  advance();
  assert(swingState.isSwinging && swingState.type === "weak");
  press(replacement, 1, false);
  advance();
  press(replacement, 2);
  advance();
  assert(gamepadState.previousButtons.away.has(2), "replacement inherits no held buttons");

  pads = [null, b, null, null];
  for (const mode of ["single", "practice", "homerDerby"]) {
    press(b, 2, false);
    start(mode);
    b.axes[0] = .8;
    const x = batter.x;
    press(b, 2);
    advance();
    assert(batter.x > x && swingState.isSwinging, mode + " with only a nonzero device index");
    b.axes[0] = 0;
  }
  return "stick, swings, hold isolation, pause/resume, two pads, reconnect, practice, derby";
}
console.log("Gamepad checks passed", simulate(411, exercise));

function pitchAimChecks() {
  const pad = index => ({
    index, connected: true, axes: [0, 0, 0, 0],
    buttons: Array.from({length: 16}, () => ({pressed: false, value: 0}))
  });
  const a = pad(0), b = pad(1);
  navigator.getGamepads = () => [a, b, null, null];
  draw = () => {};
  const press = (index, down) => { b.buttons[index] = {pressed: down, value: Number(down)}; };
  const tick = () => { __advanceTime(tickMs); gameLoop(performance.now()); };
  const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-6, actual + " vs " + expected);
  modeSelect.value = "versus";
  firstBatSelect.value = "away";
  startGame("versus");
  if (isSwitchBatterChoicePending()) confirmSwitchBatterChoice();
  a.axes[0] = -1; // Only the fielding team's pad may set the pitch target.
  function aim(button, axis, dpad = null, hat = 3.286) {
    resetBall();
    resetSwing();
    activePitcher.currentStamina = getPitcherMaxStamina(activePitcher);
    b.buttons.forEach((_, index) => press(index, false));
    b.axes[0] = 0;
    b.axes[9] = 3.286;
    tick();
    press(7, true);
    tick();
    press(7, false);
    b.axes[0] = axis;
    b.axes[9] = hat;
    if (dpad !== null) press(dpad, true);
    press(button, true);
    const random = Math.random;
    Math.random = () => .5; // Isolate input from control scatter.
    tick();
    Math.random = random;
    assert(pendingPitch);
    near(pendingPitch.targetX, pendingPitch.intendedX);
    return pendingPitch.intendedX;
  }

  for (const [button, type] of [[1, "normal"], [2, "fast"], [0, "slow"], [3, "special"]]) {
    const radius = getPitchRadius(type);
    for (const side of [-1, 1]) {
      const edge = getHomePlateEdgeXAtY(field.plateY, side);
      const corner = edge + side * (radius - 3.5);
      near(aim(button, side * .15), field.plateX);
      assert.equal(pendingPitch.typeKey, type);
      near(aim(button, side * .325), (field.plateX + corner) / 2);
      for (const fraction of [.5, .55, .6, .7, .75, .8]) near(aim(button, side * fraction), corner);
      // The stick still interpolates from the grazing corner, including the
      // original 3.5px overlap. A true half-ball gap is just past halfway.
      near(aim(button, side * .85), (corner + edge + side * 3 * radius) / 2);
      const half = .8 + .1 * (radius + 3.5) / (2 * radius + 3.5);
      near(aim(button, side * half), edge + side * 2 * radius);
      near(aim(button, side * .9), edge + side * 3 * radius);
      near(aim(button, side * .95), edge + side * 3.5 * radius);
      near(aim(button, side), edge + side * 4 * radius);
      near(aim(button, -side, side < 0 ? 14 : 15), corner);
      near(aim(button, -side, null, side < 0 ? .714 : -.429), corner);
    }
    // Holding both the pitch button and the stick must neither bend nor slow
    // a straight pitch. Releasing and reapplying the stick still adds break.
    for (const reapply of [false, true]) {
      const away = -getPullSide();
      const locked = aim(button, away);
      if (reapply) b.axes[0] = 0;
      for (let i = 0; i < 90 && !ball.inPitch; i++) tick();
      assert(ball.inPitch);
      tick();
      near(ball.targetX, locked);
      near(ball.curvePower, 0);
      near(ball.speedScale, 1);
      if (reapply) {
        b.axes[0] = away;
        tick();
        assert.notEqual(ball.curvePower, 0);
      } else {
        for (let i = 0; i < 180 && ball.plateCrossingX == null; i++) tick();
        near(ball.plateCrossingX, locked);
        near(ball.speedScale, 1);
      }
    }
  }
  return "four pitches, both edges, analog range, D-pad, hat, release and bend";
}
console.log("Pitch aim checks passed", simulate(286, pitchAimChecks));
