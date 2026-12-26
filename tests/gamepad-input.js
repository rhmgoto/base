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
