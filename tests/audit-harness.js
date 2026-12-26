const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const root = path.resolve(process.env.AUDIT_ROOT || path.join(__dirname, ".."));
const elements = new Map();

function makeElement(id) {
  if (elements.has(id)) return elements.get(id);
  const element = {
    id,
    value: "",
    dataset: {},
    attributes: {},
    className: "",
    innerHTML: "",
    textContent: "",
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains() { return false; }
    },
    addEventListener() {},
    setAttribute(name, value) { this.attributes[name] = String(value); },
    getAttribute(name) { return this.attributes[name] ?? null; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 860 }; },
    querySelector() { return makeElement(`${id}-child`); }
  };
  elements.set(id, element);
  return element;
}

function createCanvasContext() {
  const base = { measureText(text) { return { width: String(text).length * 12 }; } };
  return new Proxy(base, {
    get(target, prop) { return prop in target ? target[prop] : () => {}; },
    set(target, prop, value) { target[prop] = value; return true; }
  });
}

function createEnvironment(seed) {
  elements.clear();
  const canvas = makeElement("gameCanvas");
  canvas.width = 1280;
  canvas.height = 860;
  canvas.getContext = () => createCanvasContext();

  [
    "startMenu", "menuButton", "startButton", "practiceStartButton", "pitchingPracticeStartButton",
    "soundToggleButton", "bgmToggleButton", "menuSoundToggleButton", "menuBgmToggleButton",
    "menuPointStatus", "playerChooser", "chooserTitle", "chooserOptions", "chooserClose",
    "chooserTitleHome", "chooserOptionsHome", "chooserCloseHome", "modeSelect", "awayPresetSelect",
    "homePresetSelect", "firstBatSelect", "inningsSelect", "stadiumSelect", "practicePitcherControlSelect",
    "practicePitcherTypeSelect", "practiceBatterSelect", "practicePitcherSelect"

  ].forEach(makeElement);

  makeElement("modeSelect").value = seed === null ? "versus" : "watch";
  makeElement("awayPresetSelect").value = "tigers";
  makeElement("homePresetSelect").value = "dodgers";
  makeElement("firstBatSelect").value = "away";
  makeElement("inningsSelect").value = "3";
  makeElement("stadiumSelect").value = "fireworks";

  let now = 1000;
  let mathObject = Math;
  if (seed !== null) {
    let randomState = seed >>> 0;
    const seededMath = Object.create(Math);
    seededMath.random = () => {
      randomState = (randomState * 1664525 + 1013904223) >>> 0;
      return randomState / 4294967296;
    };
    mathObject = seededMath;
  }

  const context = {
    console,
    window: { addEventListener() {} },
    document: {
      getElementById: makeElement,
      querySelector() { return makeElement("gameShell"); },
      querySelectorAll() { return []; }
    },
    navigator: { getGamepads() { return []; } },
    Image: function Image() { this.complete = true; this.naturalWidth = 1800; },
    Audio: function Audio(src = "") {
      this.src = src;
      this.currentTime = 0;
      this.loop = false;
      this.muted = false;
      this.paused = true;
      this.play = () => Promise.resolve();
      this.pause = () => {};
    },
    performance: { now: () => now },
    requestAnimationFrame() {},
    setTimeout(callback) { callback(); return 0; },
    Math: mathObject,
    Set,
    Number,
    JSON,
    __advanceTime(ms) { now += ms; }
  };
  return context;
}

// Older snapshots predate the decision modules.
function engineFiles() {
  const files = ["script.js"];
  if (fs.existsSync(path.join(root, "cpu-strategy.js"))) files.push("cpu-strategy.js", "cpu-ai.js");
  return files;
}

function createGameContext(seed = null) {
  const context = createEnvironment(seed);
  vm.createContext(context);
  for (const filename of engineFiles()) vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"), context, {filename});
  return context;
}

function create(seed = 123) {
  const game = createGameContext(seed);
  game.assert = assert;
  return game;
}
function execute(game, fn, ...args) {
  game.testArgs = args;
  return vm.runInContext("(" + fn.toString() + ")(...testArgs)", game, { filename: fn.name + ".js" });
}
// Avoid VM proxy overhead for multi-million tick runs. The same, unmodified
// game code runs in a fresh closure with explicit browser globals.
function simulate(seed, scenario, ...args) {
  return simulateWith("", seed, scenario, ...args);
}
function simulateWith(extension, seed, scenario, ...args) {
  const env = { ...createEnvironment(seed), assert };
  const script = engineFiles().map(file=>fs.readFileSync(path.join(root,file),"utf8")).join("\n");
  const run = new Function(...Object.keys(env), "args", script + "\n" + extension + "\nreturn (" + scenario + ")(...args);");
  return run(...Object.values(env), args);
}
module.exports = { createGameContext, create, execute, simulate, simulateWith, root };
