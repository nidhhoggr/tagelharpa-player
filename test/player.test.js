import makePlayer from "./support/makePlayer";
import Instrument from "../src/js/instruments/sackpipa";
import Tagelharpa from "../src/js/instruments/tagelharpa";
import { instrument as tagelharpaConfig } from "../src/js/config/base";
import FakeInstrument from "./support/fakeInstrument";
import CustomSelect from "../src/js/vanilla-js-dropdown";
import { FakeElement, installFakeDom } from "./support/fakeDom";
import testConfig from "./support/config";

const instrumentConfig = testConfig.instrument;

// _updateTuning does the real work (re-renders the tune); stand in for it with what matters
// here: it switches the instrument to the tuning at that index.
function playerWithFakeTuning() {
  const player = makePlayer();
  player._updateTuning = jest.fn((index) => {
    player.instrument.setTuningKey(player.instrument.possibleTunings[index]);
  });
  return player;
}

describe("tuning buttons", () => {
  test("tuningDown steps through the tunings and wraps to the first", () => {
    const player = playerWithFakeTuning();
    const seen = [];
    for (let i = 0; i < 4; i++) {
      player.tuningDown();
      seen.push(player.instrument.tuningKey);
    }
    expect(seen).toEqual(["D/G", "C/F", "E/A", "D/G"]);
    expect(player._updateTuning.mock.calls.map(([index]) => index)).toEqual([1, 2, 0, 1]);
  });

  test("tuningUp steps back through the tunings and wraps to the last", () => {
    const player = playerWithFakeTuning();
    const seen = [];
    for (let i = 0; i < 4; i++) {
      player.tuningUp();
      seen.push(player.instrument.tuningKey);
    }
    expect(seen).toEqual(["C/F", "D/G", "E/A", "C/F"]);
    expect(player._updateTuning.mock.calls.map(([index]) => index)).toEqual([2, 1, 0, 2]);
  });

  test("passes the tuning it came from", () => {
    const player = playerWithFakeTuning();
    player.tuningDown();
    expect(player._updateTuning).toHaveBeenCalledWith(1, { from: 0 });
  });

  test("after wrapping, the instrument's index and pitch range match the tuning", () => {
    const player = playerWithFakeTuning();
    const first = { ...player.instrument.pitchRange };
    player.tuningDown();
    player.tuningDown();
    player.tuningDown();
    expect(player.instrument.tuningKey).toBe("E/A");
    expect(player.instrument.tuningKeyIndex).toBe(0);
    expect(player.instrument.pitchRange).toEqual(first);
  });
});

describe("plug groups from the URL", () => {
  const restore = (clientParams) => {
    const player = makePlayer({ clientParams });
    player.instrumentReload = jest.fn();
    player.setCurrentSongFromClientParam = jest.fn();
    player.processClientParams(player.evaluateClientParams());
    return player;
  };

  test("fgp=0 unplugs the first group (it defaults to plugged)", () => {
    expect(makePlayer().instrumentOptions.isFirstGroupPlugged).toBe(true);
    expect(restore({ fgp: "0" }).instrumentOptions.isFirstGroupPlugged).toBe(false);
  });

  test("fgp=1 plugs the first group", () => {
    expect(restore({ fgp: "1" }).instrumentOptions.isFirstGroupPlugged).toBe(true);
  });

  test("sgp=1 plugs the second group, and sgp=0 leaves it unplugged", () => {
    expect(restore({ sgp: "1" }).instrumentOptions.isSecondGroupPlugged).toBe(true);
    expect(restore({ sgp: "0" }).instrumentOptions.isSecondGroupPlugged).toBe(false);
  });

  test("sgp=0 turns off a second group that was on", () => {
    const player = makePlayer({ clientParams: { sgp: "0" } });
    player.instrumentOptions.isSecondGroupPlugged = true;
    player.instrumentReload = jest.fn();
    player.setCurrentSongFromClientParam = jest.fn();
    player.processClientParams(player.evaluateClientParams());
    expect(player.instrumentOptions.isSecondGroupPlugged).toBe(false);
  });

  test("leaves both alone when the URL has neither", () => {
    const player = restore({});
    expect(player.instrumentOptions.isFirstGroupPlugged).toBe(true);
    expect(player.instrumentOptions.isSecondGroupPlugged).toBe(false);
  });
});

describe("durational margins from the URL", () => {
  const withButtons = (clientParams) => {
    const player = makePlayer({ clientParams });
    const button = () => ({ hide: jest.fn(), show: jest.fn() });
    player.domBinding = { disableDurationalMargins: button(), enableDurationalMargins: button() };
    return player;
  };

  test("ddm=1 disables them", () => {
    const player = withButtons({ ddm: "1" });
    player.disableDurationalMarginsFromClientParam();
    expect(player.isEnabled.disableDurationalMargins).toBe(true);
    expect(player.domBinding.enableDurationalMargins.show).toHaveBeenCalled();
  });

  test("drs=1 alone does not disable them", () => {
    const player = withButtons({ drs: "1" });
    player.disableDurationalMarginsFromClientParam();
    expect(player.isEnabled.disableDurationalMargins).toBe(false);
    expect(player.domBinding.enableDurationalMargins.show).not.toHaveBeenCalled();
  });

  test("ddm=0 leaves them enabled", () => {
    const player = withButtons({ ddm: "0" });
    player.disableDurationalMarginsFromClientParam();
    expect(player.isEnabled.disableDurationalMargins).toBe(false);
  });
});

describe("handleError", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function errorPlayer(overrides = {}) {
    const player = makePlayer();//replaces the global window
    global.window.location.reload = jest.fn();
    Object.assign(player.options, { errorReloadLimit: 5, errorReloadDisabled: false, errorReloadResetDuration: 20000 }, overrides);
    //updateState normally persists and then calls onFinish; run it straight through
    player.updateState = jest.fn((args) => args.onFinish?.());
    return player;
  }

  test("reloads with the error count bumped, after a delay", () => {
    const player = errorPlayer();
    player.handleError({ message: "boom" });
    expect(player.updateState).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2000);
    expect(player.updateState).toHaveBeenCalledWith(expect.objectContaining({ errorReloadCount: 1 }));
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });

  test("a rejected promise (PromiseRejectionEvent) is handled", () => {
    const player = errorPlayer();
    player.handleError({ reason: new Error("rejected") });
    jest.advanceTimersByTime(2000);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });

  test("an AudioBufferSourceNode error does not reload", () => {
    const player = errorPlayer();
    const reason = new Error("Failed to set the 'buffer' property on 'AudioBufferSourceNode': nope");
    player.handleError({ reason });//unhandledrejection
    player.handleError({ message: reason.message });//error event
    jest.advanceTimersByTime(2000);
    expect(player.updateState).not.toHaveBeenCalled();
    expect(window.location.reload).not.toHaveBeenCalled();
  });

  test("does not reload when errorReloadDisabled", () => {
    const player = errorPlayer({ errorReloadDisabled: true });
    player.handleError({ message: "boom" });
    jest.advanceTimersByTime(2000);
    expect(window.location.reload).not.toHaveBeenCalled();
  });

  test("at the limit it stops reloading and resets the count after errorReloadResetDuration", () => {
    const player = errorPlayer();
    player.errorReloadCount = 5;
    player.handleError({ message: "boom" });
    jest.advanceTimersByTime(2000);
    expect(window.location.reload).not.toHaveBeenCalled();
    expect(player.errorReloadCount).toBe(5);
    jest.advanceTimersByTime(18000);
    expect(player.errorReloadCount).toBe(0);
  });
});

describe("onKeyDown", () => {
  function keyPlayer() {
    const player = makePlayer();
    player.ldCover = { isOn: () => false };
    Object.assign(player, {
      start: jest.fn(),
      songPrev: jest.fn(),
      songNext: jest.fn(),
      reloadWindow: jest.fn(),
      enableFullscreen: jest.fn(),
    });
    return player;
  }
  const key = (keyCode, extra = {}) => ({ keyCode, preventDefault: jest.fn(), ...extra });
  const { keyCodes } = makePlayer().playerOptions;

  test.each([
    ["prev", "songPrev"],
    ["play", "start"],
    ["next", "songNext"],
    ["refresh", "reloadWindow"],
    ["esc", "reloadWindow"],
    ["fullscreen", "enableFullscreen"],
  ])("%s runs %s and stops the browser acting on the key too", (name, method) => {
    const player = keyPlayer();
    const evt = key(keyCodes[name]);
    player.onKeyDown(evt);
    expect(player[method]).toHaveBeenCalledTimes(1);
    expect(evt.preventDefault).toHaveBeenCalled();
  });

  test("F5 is not left to the browser (it would reload without the player's state)", () => {
    const player = keyPlayer();
    const evt = key(116);
    player.onKeyDown(evt);
    expect(evt.preventDefault).toHaveBeenCalled();
  });

  test("other keys are left alone", () => {
    const player = keyPlayer();
    const evt = key(65);
    player.onKeyDown(evt);
    expect(evt.preventDefault).not.toHaveBeenCalled();
    expect(player.start).not.toHaveBeenCalled();
  });

  test("ignores shortcuts while the song editor is open", () => {
    const player = keyPlayer();
    player.ldCover = { isOn: () => true };
    const evt = key(keyCodes.play);
    player.onKeyDown(evt);
    expect(player.start).not.toHaveBeenCalled();
    expect(evt.preventDefault).not.toHaveBeenCalled();
  });

  test("ignores keys typed into an input", () => {
    const player = keyPlayer();
    const evt = key(keyCodes.fullscreen, { target: { tagName: "INPUT" } });
    player.onKeyDown(evt);
    expect(player.enableFullscreen).not.toHaveBeenCalled();
    expect(evt.preventDefault).not.toHaveBeenCalled();
  });
});

describe("noteScrollerItemOnClick", () => {
  function clickPlayer() {
    const player = makePlayer();
    player.assessState = jest.fn();
    player.synthControl = { randomAccessBy: jest.fn() };
    player.audioParams = { visualObj: { noteTimings: { 2: { start: 0 } } } };
    return player;
  }

  //a note's <section>, the h4/div inside it, and the pnWrapper div around it
  function noteDom(ensindex = "7") {
    const section = {
      localName: "section",
      dataset: { ensindex, notetimingindex: "2", percentage: "0_5" },
      closest: (sel) => (sel === "section[data-ensindex]" ? section : null),
      querySelector: () => null,
    };
    const child = { localName: "h4", closest: (sel) => (sel === "section[data-ensindex]" ? section : null), querySelector: () => null };
    const wrapper = { localName: "div", closest: () => null, querySelector: (sel) => (sel === "section[data-ensindex]" ? section : null) };
    return { section, child, wrapper };
  }

  test.each(["section", "child", "wrapper"])("a click on the %s seeks to the note and records its index", (where) => {
    const player = clickPlayer();
    const dom = noteDom("7");
    player.noteScrollerItemOnClick({ target: dom[where] });
    expect(player.assessState).toHaveBeenCalledWith({ currentNoteIndex: 7 });
    expect(player.synthControl.randomAccessBy).toHaveBeenCalledWith({ percent: 0.5 });
  });

  test("an explicit currentNoteIndex wins", () => {
    const player = clickPlayer();
    const dom = noteDom("7");
    player.getNoteScrollerItem = () => dom.section;
    player.noteScrollerItemOnClick(undefined, { currentNoteIndex: 3 });
    expect(player.assessState).toHaveBeenCalledWith({ currentNoteIndex: 3 });
  });

  test("a click that is not on a note does nothing", () => {
    const player = clickPlayer();
    player.noteScrollerItemOnClick({ target: { closest: () => null, querySelector: () => null } });
    player.noteScrollerItemOnClick(undefined);
    player.noteScrollerItemOnClick({});
    expect(player.assessState).not.toHaveBeenCalled();
    expect(player.synthControl.randomAccessBy).not.toHaveBeenCalled();
  });
});

describe("abc clickListener", () => {
  function listenerPlayer() {
    const player = makePlayer();
    player.noteScrollerItemOnClick = jest.fn();
    player.assessState = jest.fn();
    player.setNoteDiagram = jest.fn();
    player.synthControl = { visualObj: { millisecondsPerMeasure: () => 1000 } };
    player.abcjs = { synth: { playEvent: jest.fn(() => Promise.resolve()) } };
    return player;
  }

  //clickListener returns nothing; let the playEvent promise settle
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  test("a clicked note selects it in the scroller", () => {
    const player = listenerPlayer();
    player.abcOptions.clickListener({ midiPitches: [{ cmd: "note", pitch: 60, duration: 1, ensIndexes: [4] }] });
    return settle().then(() => {
      expect(player.noteScrollerItemOnClick).toHaveBeenCalledWith(undefined, { currentNoteIndex: 4 });
      expect(player.assessState).toHaveBeenCalledWith({ currentNoteIndex: 4 });
    });
  });

  test("a note with no usable index does not assess state with undefined", () => {
    const player = listenerPlayer();
    player.abcOptions.clickListener({ midiPitches: [{ cmd: "note", pitch: 60, duration: 1 }] });
    return settle().then(() => {
      expect(player.noteScrollerItemOnClick).not.toHaveBeenCalled();
      expect(player.assessState).not.toHaveBeenCalled();
    });
  });
});

describe("instrumentReload", () => {
  function reloadPlayer() {
    const player = makePlayer();
    player.ioc.Instrument = Instrument;
    const classList = { remove: jest.fn(), add: jest.fn() };
    player.domBinding = { firstGroup: { classList }, secondGroup: { classList } };
    player._updateTuning = jest.fn();
    player.updateState = jest.fn();
    return player;
  }

  test("builds a new instrument from the updated options", () => {
    const player = reloadPlayer();
    const before = player.instrument;
    player.instrumentReload({ isFirstGroupPlugged: false });
    expect(player.instrument).not.toBe(before);
    expect(player.instrument.isFirstGroupPlugged).toBe(false);
    expect(player.instrumentOptions.isFirstGroupPlugged).toBe(false);
  });

  test("keeps the tuning the chanter is in, and does not store it in the options", () => {
    const player = reloadPlayer();
    player.instrument.setTuningKey("C/F");
    player.instrumentReload({ isFirstGroupPlugged: false });
    expect(player.instrument.tuningKey).toBe("C/F");
    expect(player._updateTuning).toHaveBeenCalledWith(2);
    expect(player.instrumentOptions).not.toHaveProperty("tuningKeyIndex");
  });

  test("does not keep skipUpdate or tuning in the instrument options", () => {
    const player = reloadPlayer();
    player.instrumentReload({ isSecondGroupPlugged: true, skipUpdate: true, tuning: "D/G" });
    expect(player.instrumentOptions).not.toHaveProperty("skipUpdate");
    expect(player.instrumentOptions).not.toHaveProperty("tuning");
    expect(player.instrumentOptions.isSecondGroupPlugged).toBe(true);
  });

  test("skipUpdate skips the tuning and state update, otherwise they run", () => {
    const player = reloadPlayer();
    player.instrumentReload({ skipUpdate: true });
    expect(player._updateTuning).not.toHaveBeenCalled();
    expect(player.updateState).not.toHaveBeenCalled();
    player.instrumentReload();
    expect(player._updateTuning).toHaveBeenCalledTimes(1);
    expect(player.updateState).toHaveBeenCalledTimes(1);
  });

  test("a later reload without skipUpdate still updates (the flag does not stick)", () => {
    const player = reloadPlayer();
    player.instrumentReload({ skipUpdate: true });
    player.instrumentReload({ isFirstGroupPlugged: true });
    expect(player._updateTuning).toHaveBeenCalledTimes(1);
  });

  test("changing the plug groups does not write into the shared config", () => {
    const config = JSON.stringify(instrumentConfig);
    const player = reloadPlayer();
    player.instrumentReload({ isFirstGroupPlugged: false, isSecondGroupPlugged: true, skipUpdate: true });
    expect(JSON.stringify(instrumentConfig)).toBe(config);
    //and not into the options the player was built with
    expect(player.options.instrument.isFirstGroupPlugged).toBe(true);
    expect(player.options.instrument.isSecondGroupPlugged).toBe(false);
    expect(player.options.instrument).not.toHaveProperty("skipUpdate");
  });
});

// The player works from what the instrument says about itself, so these run it with an
// instrument that is not the sackpipa.
describe("a player with a different instrument", () => {
  const buttons = () => ({ hide: jest.fn(), show: jest.fn(), classList: { remove: jest.fn(), add: jest.fn() } });
  const fakeButton = (index) => {
    const classes = new Set();
    return {
      dataset: { plug: String(index) },
      style: {},
      classes,
      classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
    };
  };
  const fakeContainer = (children) => ({ style: {}, querySelectorAll: () => children });

  function otherPlayer(clientParams = {}) {
    const player = makePlayer({ clientParams });
    player.ioc.Instrument = FakeInstrument;
    player.instrument = new FakeInstrument();
    player.domBinding = { firstGroup: buttons(), secondGroup: buttons(), noteDiagram: { removeAttribute: jest.fn() } };
    player._updateTuning = jest.fn();
    player.updateState = jest.fn();
    return player;
  }

  test("plays with the instrument's MIDI program", () => {
    const player = otherPlayer();
    player.applyInstrument();
    expect(player.audioParams.options.program).toBe(71);
  });

  test("the sackpipa keeps the bagpipe", () => {
    const player = makePlayer();
    player.applyInstrument();
    expect(player.audioParams.options.program).toBe(109);
  });

  test("an instrument without a MIDI program leaves the configured one", () => {
    const player = otherPlayer();
    const configured = player.audioParams.options.program;
    player.instrument.midiProgram = undefined;
    player.applyInstrument();
    expect(player.audioParams.options.program).toBe(configured);
  });

  test("instrumentReload applies the new instrument's sound", () => {
    const player = makePlayer();
    player.ioc.Instrument = FakeInstrument;
    player.domBinding = { firstGroup: buttons(), secondGroup: buttons() };
    player._updateTuning = jest.fn();
    player.updateState = jest.fn();
    player.instrumentReload({ midiProgram: 71 });
    expect(player.audioParams.options.program).toBe(71);
  });

  test("the sackpipa has plugs on E/A, the other instrument has none", () => {
    expect(makePlayer().hasPlugs()).toBe(true);
    expect(otherPlayer().hasPlugs()).toBe(false);
  });

  test("the plug button does nothing", () => {
    const player = otherPlayer();
    player.instrumentReload = jest.fn();
    player.togglePlug(0);
    player.togglePlug(1);
    expect(player.instrumentReload).not.toHaveBeenCalled();
  });

  test("the plug controls are hidden when the instrument loads", () => {
    const player = otherPlayer();
    const button = fakeButton(0);
    player.domBinding.plugControls = fakeContainer([button]);
    player.instrumentReload();
    expect(player.domBinding.plugControls.style.display).toBe("none");
    expect(button.style.display).toBe("none");
  });

  test("fgp and sgp in the URL are not read", () => {
    const toSet = otherPlayer({ fgp: "0", sgp: "1" }).evaluateClientParams();
    expect(toSet).not.toHaveProperty("plugOptions");
  });

  test("they are read for the sackpipa", () => {
    const toSet = makePlayer({ clientParams: { fgp: "0", sgp: "1" } }).evaluateClientParams();
    expect(toSet.plugOptions).toEqual({ isFirstGroupPlugged: false, isSecondGroupPlugged: true });
  });

  test("the note diagram asks the instrument whether a pitch is playable", () => {
    const player = otherPlayer();
    player.playerOptions.showNoteDiagram = true;
    const diagram = (pitchIndex) => {
      player.setNoteDiagram({ pitchIndex, currentNote: "n" });
      return player.domBinding.noteDiagram.innerHTML;
    };
    expect(diagram(62)).not.toContain("unplayable-note");
    expect(diagram(63)).toContain("unplayable-note");//in the middle of its notes, so not "out of range"
  });

  test("the tuning buttons use the instrument's tunings", () => {
    const player = otherPlayer();
    player.tuningDown();
    player.tuningUp();
    expect(player._updateTuning.mock.calls.map(([index]) => index)).toEqual([0, 0]);
  });
});

describe("changeSong", () => {
  function songPlayer() {
    const player = makePlayer();
    player.synthControl = { stop: jest.fn() };
    player.unsetUrlTransposition = jest.fn();
    player.unsetUrlTempo = jest.fn();
    player.unsetUrlTuning = jest.fn();
    player.onChangeSong = jest.fn();
    player.stop = jest.fn();
    return player;
  }

  test("does not take the chanter back to the tuning before, only forgets it", () => {
    const player = songPlayer();
    player.songSelector = { selectByIndex: jest.fn() };
    const back = jest.fn();
    player.onUnsetClientParamTuning = back;
    const hide = jest.fn();
    player.domBinding = { unsetUrlTuning: { hide } };
    player.changeSong({ currentTuneIndex: 1 });
    expect(back).not.toHaveBeenCalled();
    expect(player.onUnsetClientParamTuning).toBeUndefined();
    expect(hide).toHaveBeenCalled();
    expect(player.unsetUrlTuning).not.toHaveBeenCalled();
    //the transposition and tempo still go back
    expect(player.unsetUrlTransposition).toHaveBeenCalled();
    expect(player.unsetUrlTempo).toHaveBeenCalled();
  });

  test("only reflects the song in the dropdown, silently", () => {
    const player = songPlayer();
    player.songSelector = { selectByIndex: jest.fn() };
    player.currentTuneIndex = 7;
    player.changeSong({ currentTuneIndex: 7 });
    expect(player.songSelector.selectByIndex).toHaveBeenCalledWith(7, { silent: true });
  });

  test("a selector that reports changes does not call changeSong again", () => {
    const player = songPlayer();
    let depth = 0;
    //like the dropdown: selecting reports onChange (which calls changeSong) unless silent
    player.songSelector = {
      selectByIndex: jest.fn((index, { silent } = {}) => {
        if (!silent && depth++ < 20) player.changeSong({ currentTuneIndex: index });
      }),
    };
    player.currentTuneIndex = 3;
    player.changeSong({ currentTuneIndex: 3 });
    expect(player.stop).toHaveBeenCalledTimes(1);
  });
});

// The real dropdown wired to the real changeSong, the way reloadSongSelector does it. Without
// the browser's rule that element.click() ignores a nested click on the same element, every
// song change used to call changeSong again, without end.
describe("changeSong with the real dropdown", () => {
  afterEach(() => { FakeElement.clickGuard = true; });

  function wired() {
    const player = makePlayer();
    player.synthControl = { stop: jest.fn() };
    player.unsetUrlTransposition = jest.fn();
    player.unsetUrlTempo = jest.fn();
    player.unsetUrlTuning = jest.fn();
    player.onChangeSong = jest.fn();
    player.stop = jest.fn();
    let calls = 0;
    const realChangeSong = player.changeSong.bind(player);
    player.changeSong = (args) => {
      if (++calls > 25) throw new Error("changeSong is recursing");
      return realChangeSong(args);
    };
    const { select } = installFakeDom(["One", "Two", "Three"]);
    player.songSelector = new CustomSelect({
      elem: select,
      onChange: (songIndex) => {
        player.currentTuneIndex = songIndex;
        player.changeSong({ currentTuneIndex: songIndex });
      },
    });
    return { player, calls: () => calls };
  }

  test.each([true, false])("one song change is one changeSong (click guard: %s)", (guard) => {
    FakeElement.clickGuard = guard;
    const { player, calls } = wired();
    player.currentTuneIndex = 2;
    player.changeSong({ currentTuneIndex: 2 });
    expect(calls()).toBe(1);
    expect(player.stop).toHaveBeenCalledTimes(1);
    expect(player.songSelector.getSelectedIndex()).toBe(2);
  });

  test.each([true, false])("choosing a song in the dropdown is one changeSong (click guard: %s)", (guard) => {
    FakeElement.clickGuard = guard;
    const { player, calls } = wired();
    player.songSelector.selectByIndex(1);
    expect(calls()).toBe(1);
    expect(player.currentTuneIndex).toBe(1);
    expect(player.songSelector.getSelectedIndex()).toBe(1);
  });
});

describe("setTune", () => {
  //setTune used to drop a call when it got the same arguments three times in a row
  test("does the work every time, however often it is called with the same arguments", () => {
    const player = makePlayer();
    player.settingTuneStart = jest.fn();
    player.settingTuneFinish = jest.fn();
    player.noteScroller = undefined;
    const song = { abc: "X:1\nK:C\nC", name: "x", original: {} };
    const args = { userAction: true, isSameSong: true, currentSong: song, calledFrom: "stop" };
    const results = [];
    for (let i = 0; i < 5; i++) {
      results.push(player.setTune(args).catch(() => {}));
    }
    return Promise.all(results).then(() => {
      expect(player.settingTuneStart).toHaveBeenCalledTimes(5);
    });
  });
});

describe("the play button", () => {
  function buttonPlayer() {
    const player = makePlayer();
    const names = new Set();
    player.domBinding = {
      start: {
        dataset: { tooltip: "Play" },
        classList: {
          contains: (n) => names.has(n),
          toggle: jest.fn((n, on) => (on ? names.add(n) : names.delete(n))),
        },
      },
    };
    return player;
  }
  const running = (isRunning) => ({ timer: { isRunning } });

  test("isPlaying follows the synth timer", () => {
    const player = makePlayer();
    expect(player.isPlaying()).toBe(false);
    player.synthControl = running(true);
    expect(player.isPlaying()).toBe(true);
    player.synthControl = running(false);
    expect(player.isPlaying()).toBe(false);
    player.synthControl = {};
    expect(player.isPlaying()).toBe(false);
  });

  test("shows pause while playing, and play again once paused", () => {
    const player = buttonPlayer();
    const { start } = player.domBinding;
    player.synthControl = running(true);
    player.updatePlayButton();
    expect(start.classList.contains("playing")).toBe(true);
    expect(start.dataset.tooltip).toBe("Pause");
    player.synthControl = running(false);
    player.updatePlayButton();
    expect(start.classList.contains("playing")).toBe(false);
    expect(start.dataset.tooltip).toBe("Play");
  });

  test("only touches the button when the state changed", () => {
    const player = buttonPlayer();
    player.synthControl = running(true);
    player.updatePlayButton();
    player.updatePlayButton();
    player.updatePlayButton();
    expect(player.domBinding.start.classList.toggle).toHaveBeenCalledTimes(1);
  });

  test("does nothing without a play button, or before there is a synth", () => {
    const player = makePlayer();
    player.domBinding = {};
    expect(() => player.updatePlayButton()).not.toThrow();
    const withButton = buttonPlayer();
    withButton.updatePlayButton();
    expect(withButton.domBinding.start.classList.toggle).not.toHaveBeenCalled();
  });
});

describe("drones in the audio", () => {
  const visualObj = (totalDuration = 4) => ({
    setUpAudio: jest.fn(() => ({ totalDuration, tracks: [[{ cmd: "program", channel: 0, instrument: 109 }]] })),
    getMeterFraction: () => ({ num: 4, den: 4 }),
    millisecondsPerMeasure: () => 2000, //a whole note is 2 seconds
  });
  const droneTracks = (sequence) => sequence.tracks.slice(1).map((track) => track.find((e) => e.cmd === "note").pitch);

  test("a tune's audio gets the drones of the tuning", () => {
    const player = makePlayer();
    const vo = visualObj();
    player.adaptSequenceToInstrument(vo);
    expect(droneTracks(vo.setUpAudio({}))).toEqual([64, 57]);
    player.instrument.setTuningKey("D/G");
    expect(droneTracks(vo.setUpAudio({}))).toEqual([62, 55]);
  });

  test("they are not added when the instrument has none, or has them off", () => {
    const player = makePlayer();
    player.instrument.capabilities.drones = false;
    const vo = visualObj();
    const original = vo.setUpAudio;
    player.adaptSequenceToInstrument(vo);
    expect(vo.setUpAudio).toBe(original);
    player.instrument.capabilities.drones = true;
    player.instrument.setDronesOn(false);
    player.adaptSequenceToInstrument(vo);
    expect(vo.setUpAudio({}).tracks).toHaveLength(1);
  });
});

describe("controls for the drones", () => {
  const el = () => ({ classList: { toggle: jest.fn() }, innerText: "", dataset: {} });
  function dronePlayer(instrumentOverrides = {}) {
    const player = makePlayer();
    player.ioc.Instrument = Instrument;
    player.instrumentOptions = { ...player.instrumentOptions, ...instrumentOverrides };
    player.instrument = new Instrument(player.instrumentOptions);
    player.domBinding = {
      droneControls: el(), currentDroneTranspose: el(), dronesToggle: el(), droneToggle1: el(), droneToggle2: el(),
      extraDroneControls: el(), currentExtraDrone: el(), extraDroneToggle: el(), extraDroneMute: el(),
      firstGroup: { classList: { remove() {}, add() {} } }, secondGroup: { classList: { remove() {}, add() {} } },
    };
    player._updateTuning = jest.fn();
    player.updateState = jest.fn();
    return player;
  }

  test("the buttons move the drones a semitone and stop an octave from where they began", () => {
    const player = dronePlayer();
    player.droneUp();
    player.droneUp();
    expect(player.instrument.droneTranspose).toBe(2);
    player.droneDown();
    expect(player.instrument.droneTranspose).toBe(1);
    expect(player.domBinding.currentDroneTranspose.innerText).toBe("F/Bb");
    for (let i = 0; i < 30; i += 1) player.droneDown();
    expect(player.instrument.droneTranspose).toBe(-12);
    expect(player.domBinding.currentDroneTranspose.innerText).toBe("E/A");
    expect(player.instrument.getDrones().map((d) => d.pitch)).toEqual([52, 45]);
  });

  test("the drone controls name the drones of the tuning, when it is changed", () => {
    const player = dronePlayer();
    delete player._updateTuning; //the real one, with the tune set stubbed out
    player.setTune = jest.fn(({ onSuccess }) => onSuccess());
    player.updateDroneControls();
    expect(player.domBinding.currentDroneTranspose.innerText).toBe("E/A");
    player._updateTuning(1);
    expect(player.instrument.tuningKey).toBe("D/G");
    expect(player.domBinding.currentDroneTranspose.innerText).toBe("D/G");
    player._updateTuning(0);
    expect(player.domBinding.currentDroneTranspose.innerText).toBe("E/A");
  });

  test("each drone can be turned off and on, and the tune is reloaded to hear it", () => {
    const player = dronePlayer();
    player.droneToggle2();
    expect(player.instrument.getDrones().map((d) => d.index)).toEqual([0]);
    expect(player.domBinding.droneToggle2.classList.toggle).toHaveBeenCalledWith("off", true);
    expect(player._updateTuning).toHaveBeenCalledTimes(1);
    player.droneToggle1();
    expect(player.instrument.getDrones()).toEqual([]);
    player.droneToggle2();
    expect(player.instrument.getDrones().map((d) => d.index)).toEqual([1]);
  });

  test("the drones' notes are shown instead of the transposition, and follow it", () => {
    const player = dronePlayer();
    player.updateDroneControls();
    expect(player.domBinding.currentDroneTranspose.innerText).toBe("E/A");
    player.droneUp();
    expect(player.domBinding.currentDroneTranspose.innerText).toBe("F/Bb");
    player.droneDown();
    player.droneDown();
    expect(player.domBinding.currentDroneTranspose.innerText).toBe("Eb/Ab");
  });

  test("the toggles say what pressing them does", () => {
    const player = dronePlayer();
    player.updateDroneControls();
    expect(player.domBinding.droneToggle1.dataset.tooltip).toBe("Turn off drone 1 (E)");
    expect(player.domBinding.droneToggle2.dataset.tooltip).toBe("Turn off drone 2 (A)");
    expect(player.domBinding.dronesToggle.dataset.tooltip).toBe("Turn off both drones");
    player.droneToggle2();
    expect(player.domBinding.droneToggle2.dataset.tooltip).toBe("Turn on drone 2 (A)");
    expect(player.domBinding.dronesToggle.dataset.tooltip).toBe("Turn on both drones");
  });

  test("all off greys out 1 and 2 as well, and each can be turned back on alone", () => {
    const player = dronePlayer();
    const off = (name) => player.domBinding[name].classList.toggle.mock.calls.filter(([c]) => c === "off").pop()[1];
    player.dronesToggle();
    expect(player.instrument.getDrones()).toEqual([]);
    expect([off("dronesToggle"), off("droneToggle1"), off("droneToggle2")]).toEqual([true, true, true]);
    player.droneToggle1();
    expect(player.instrument.getDrones().map((d) => d.index)).toEqual([0]);
    expect([off("dronesToggle"), off("droneToggle1"), off("droneToggle2")]).toEqual([true, false, true]);
    player.droneToggle2();
    expect([off("dronesToggle"), off("droneToggle1"), off("droneToggle2")]).toEqual([false, false, false]);
  });

  test("All turns every drone on unless they all are on, and then turns them all off", () => {
    const player = dronePlayer();
    player.droneToggle1();
    player.dronesToggle();
    expect(player.instrument.getDrones().map((d) => d.index)).toEqual([0, 1]);
    player.dronesToggle();
    expect(player.instrument.getDrones()).toEqual([]);
    player.dronesToggle();
    expect(player.instrument.getDrones().map((d) => d.index)).toEqual([0, 1]);
  });

  test("a drone can be turned on when the config or the url had the drones off", () => {
    const player = dronePlayer({ dronesOn: false });
    player.droneToggle2();
    expect(player.instrument.dronesOn).toBe(true);
    expect(player.instrument.getDrones().map((d) => d.index)).toEqual([1]);
  });

  test("the choices survive a change of tuning", () => {
    const player = dronePlayer();
    player.droneUp();
    player.droneToggle1();
    player.instrumentReload({ skipUpdate: true });
    expect(player.instrument.droneTranspose).toBe(1);
    expect(player.instrument.disabledDrones).toEqual([0]);
  });

  test("the controls are hidden when the instrument has no drones", () => {
    const player = dronePlayer({ dronesEnabled: {} });
    player.updateDroneControls();
    expect(player.domBinding.droneControls.classList.toggle).toHaveBeenLastCalledWith("hidden", true);
    player.droneUp();
    expect(player.instrument.droneTranspose).toBe(0);
    expect(player._updateTuning).not.toHaveBeenCalled();
  });

  test("they are shown for an instrument with drones", () => {
    const player = dronePlayer();
    player.updateDroneControls();
    expect(player.domBinding.droneControls.classList.toggle).toHaveBeenLastCalledWith("hidden", false);
    expect(player.domBinding.droneToggle2.classList.toggle).toHaveBeenCalledWith("hidden", false);
  });

  test("the url sets them, and the player passes them on to the instrument", () => {
    const player = makePlayer({ clientParams: { dro: "0", drd: "2", drt: "-3" } });
    const toSet = player.evaluateClientParams();
    expect(toSet).toMatchObject({
      "instrumentOptions.dronesOn": false,
      "instrumentOptions.disabledDrones": [1],
      "instrumentOptions.droneTranspose": -3,
    });
  });
});

describe("the extra drone's controls", () => {
  const el = () => ({ classList: { toggle: jest.fn() }, innerText: "", dataset: {} });
  function extraPlayer() {
    const player = makePlayer();
    player.ioc.Instrument = Instrument;
    player.instrument = new Instrument(player.instrumentOptions);
    player.domBinding = {
      droneControls: el(), currentDroneTranspose: el(), dronesToggle: el(), droneToggle1: el(), droneToggle2: el(),
      extraDroneControls: el(), currentExtraDrone: el(), extraDroneToggle: el(), extraDroneMute: el(),
      firstGroup: { classList: { remove() {}, add() {} } }, secondGroup: { classList: { remove() {}, add() {} } },
    };
    player._updateTuning = jest.fn();
    player.updateState = jest.fn();
    return player;
  }

  test("it is added and removed with its toggle, and its row is only shown while it is on", () => {
    const player = extraPlayer();
    const { extraDroneControls } = player.domBinding;
    player.updateDroneControls();
    expect(extraDroneControls.classList.toggle).toHaveBeenLastCalledWith("hidden", true);
    expect(player.domBinding.extraDroneToggle.innerText).toBe("+");
    player.extraDroneToggle();
    expect(player.instrument.extraDroneOn).toBe(true);
    expect(extraDroneControls.classList.toggle).toHaveBeenLastCalledWith("hidden", false);
    expect(player.domBinding.extraDroneToggle.innerText).toBe("\u2212");
    player.extraDroneToggle();
    expect(player.instrument.extraDroneOn).toBe(false);
    expect(player.domBinding.extraDroneToggle.innerText).toBe("+");
  });

  test("its arrows move it alone, within an octave, and do nothing while it is off", () => {
    const player = extraPlayer();
    player.extraDroneUp();
    expect(player.instrument.extraDroneTranspose).toBe(0);
    player.extraDroneToggle();
    player.extraDroneUp();
    player.extraDroneUp();
    player.extraDroneUp();
    expect(player.instrument.extraDroneTranspose).toBe(3);
    expect(player.instrument.droneTranspose).toBe(0);
    expect(player.domBinding.currentExtraDrone.innerText).toBe("C");
    for (let i = 0; i < 30; i += 1) player.extraDroneDown();
    expect(player.instrument.extraDroneTranspose).toBe(-12);
  });

  test("the drones' own transposition leaves it where it is", () => {
    const player = extraPlayer();
    player.extraDroneToggle();
    player.extraDroneUp();
    player.droneUp();
    expect(player.instrument.extraDroneTranspose).toBe(1);
    expect(player.instrument.droneTranspose).toBe(1);
  });

  test("it is kept when the tune or the tuning reloads the instrument", () => {
    const player = extraPlayer();
    player.extraDroneToggle();
    player.extraDroneUp();
    player.instrumentReload();
    expect(player.instrument).toMatchObject({ extraDroneOn: true, extraDroneTranspose: 1 });
  });

  test("it can be muted, and sounds again when unmuted, keeping its note", () => {
    const player = extraPlayer();
    player.extraDroneMute();
    expect(player.instrument.extraDroneMuted).toBe(false);
    player.extraDroneToggle();
    player.extraDroneUp();
    player.extraDroneMute();
    expect(player.instrument).toMatchObject({ extraDroneOn: true, extraDroneMuted: true, extraDroneTranspose: 1 });
    expect(player.instrument.getDrones().some((d) => d.extra)).toBe(false);
    expect(player.domBinding.extraDroneMute.classList.toggle).toHaveBeenLastCalledWith("active", true);
    player.extraDroneMute();
    expect(player.instrument.getDrones().some((d) => d.extra)).toBe(true);
  });

  test("it can be removed, which unmutes it, and the + brings it back where it was", () => {
    const player = extraPlayer();
    player.extraDroneToggle();
    player.extraDroneUp();
    player.extraDroneMute();
    player.extraDroneRemove();
    expect(player.instrument).toMatchObject({ extraDroneOn: false, extraDroneMuted: false, extraDroneTranspose: 1 });
    expect(player.domBinding.extraDroneControls.classList.toggle).toHaveBeenLastCalledWith("hidden", true);
    player.extraDroneToggle();
    expect(player.instrument).toMatchObject({ extraDroneOn: true, extraDroneTranspose: 1 });
  });

  test("the url sets it and the player passes it on to the instrument", () => {
    const player = makePlayer({ clientParams: { dre: "1", drx: "-4", drm: "1" } });
    expect(player.evaluateClientParams()).toMatchObject({
      "instrumentOptions.extraDroneOn": true,
      "instrumentOptions.extraDroneTranspose": -4,
      "instrumentOptions.extraDroneMuted": true,
    });
    player.ioc.Instrument = Instrument;
    player.setCurrentSongFromClientParam = jest.fn();
    player._updateTuning = jest.fn();
    player.updateState = jest.fn();
    player.domBinding = { firstGroup: { classList: { remove() {}, add() {} } }, secondGroup: { classList: { remove() {}, add() {} } } };
    player.processClientParams(player.evaluateClientParams());
    expect(player.instrument).toMatchObject({ extraDroneOn: true, extraDroneMuted: true, extraDroneTranspose: -4 });
  });
});

describe("drone client params reach the instrument", () => {
  test("processClientParams keeps them in the options the instrument is built from", () => {
    const player = makePlayer({ clientParams: { dro: "0", drd: "1", drt: "5" } });
    player.ioc.Instrument = Instrument;
    player.setCurrentSongFromClientParam = jest.fn();
    player._updateTuning = jest.fn();
    player.updateState = jest.fn();
    player.domBinding = { firstGroup: { classList: { remove() {}, add() {} } }, secondGroup: { classList: { remove() {}, add() {} } } };
    player.processClientParams(player.evaluateClientParams());
    expect(player.instrument).toMatchObject({ dronesOn: false, disabledDrones: [0], droneTranspose: 5 });
  });

  test("a url without them leaves the config's", () => {
    const player = makePlayer();
    expect(player.evaluateClientParams()).not.toHaveProperty("instrumentOptions.dronesOn");
  });
});

describe("the plug controls", () => {
  const button = (index) => {
    const classes = new Set();
    return {
      dataset: { plug: String(index) },
      style: {},
      classes,
      classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
    };
  };

  function plugPlayer(tuningKey = "E/A") {
    const player = makePlayer();
    player.ioc.Instrument = Instrument;
    const buttons = [button(0), button(1)];
    player.domBinding = { plugControls: { style: {}, querySelectorAll: () => buttons } };
    player.instrument.setTuningKey(tuningKey);
    player.buttons = buttons;
    return player;
  }

  test("the E/A chanter shows its one plug, plugged by default, with a tooltip to unplug it", () => {
    const player = plugPlayer();
    player.updatePlugControls();
    const [first, second] = player.buttons;
    expect(player.domBinding.plugControls.style.display).toBe("");
    expect(first.style.display).toBe("");
    expect(first.classes.has("plugged")).toBe(true);
    expect(first.dataset.tooltip).toBe("Unplug the chanter");
    expect(second.style.display).toBe("none");
  });

  test("it follows the plug when toggled", () => {
    const player = plugPlayer();
    player.instrumentReload = jest.fn(function reload(options) {
      Object.assign(player.instrumentOptions, options);
      player.instrument = new player.ioc.Instrument(player.instrumentOptions);
      player.updatePlugControls();
    });
    player.togglePlug(0);
    expect(player.instrumentReload).toHaveBeenCalledWith({ isFirstGroupPlugged: false });
    expect(player.buttons[0].classes.has("plugged")).toBe(false);
    expect(player.buttons[0].dataset.tooltip).toBe("Plug the chanter");
  });

  test("the D/G and C/F chanters show both plugs, with a tooltip for each (bottom scallop first)", () => {
    ["D/G", "C/F"].forEach((tuningKey) => {
      const player = plugPlayer(tuningKey);
      player.updatePlugControls();
      const [first, second] = player.buttons;
      expect(player.domBinding.plugControls.style.display).toBe("");
      expect(first.style.display).toBe("");
      expect(second.style.display).toBe("");
      expect(first.dataset.tooltip).toBe("Unplug the bottom plug of the chanter");
      expect(second.dataset.tooltip).toBe("Plug the top plug of the chanter");
    });
  });

  test("the second plug toggles by itself", () => {
    const player = plugPlayer("D/G");
    player.instrumentReload = jest.fn();
    player.togglePlug(1);
    expect(player.instrumentReload).toHaveBeenCalledWith({ isSecondGroupPlugged: true });
  });

  test("changing the song leaves the plugs as they are", () => {
    const player = plugPlayer();
    player.instrumentReload = jest.fn();
    player.setTune = jest.fn(() => Promise.resolve());
    player.stop({ changeSong: true });
    expect(player.instrumentReload).not.toHaveBeenCalled();
  });

  test("the plugs are saved and read by their own parameters", () => {
    const player = makePlayer();
    expect(player.instrument.getPlugSlots().map(({ param }) => param)).toEqual(["fgp", "sgp"]);
  });
});

describe("the note scroller and page scrolling", () => {
  test("initialising the scroller turns scrolling off, outside page view", () => {
    const player = makePlayer();
    player.disableScrolling = jest.fn();
    player.isEnabled.pageView = false;
    player.hpsOptions.disableScrolling();
    expect(player.disableScrolling).toHaveBeenCalledTimes(1);
  });

  test("initialising the scroller leaves scrolling alone in page view, so a song that loads late does not lock the page", () => {
    const player = makePlayer();
    player.disableScrolling = jest.fn();
    player.isEnabled.pageView = true;
    player.hpsOptions.disableScrolling();
    expect(player.disableScrolling).not.toHaveBeenCalled();
  });
});

describe("scrolling the page and the notes", () => {
  function pageStubs() {
    const body = {style: {}};
    const html = {style: {}};
    global.document = {
      querySelector: (selector) => (selector === "body" ? body : selector === "html" ? html : null),
      addEventListener: jest.fn(),
    };
    return {body, html};
  }

  afterEach(() => {
    delete global.document;
  });

  test("the page can be scrolled up and down, but never sideways", () => {
    const {body, html} = pageStubs();
    const player = makePlayer();
    player.disableScrolling();
    expect(body.style.overflow).toBe("visible");
    expect(html.style.overflowX).toBe("hidden");
    expect(html.style.overflowY).toBe("auto");
    expect(player.isEnabled.scrolling).toBe(false);
  });

  test("that is the same on a phone", () => {
    const {body, html} = pageStubs();
    const player = makePlayer();
    player.options.isMobileBuild = true;
    player.disableScrolling();
    expect(body.style.overflow).toBe("visible");
    expect(html.style.overflowY).toBe("auto");
  });

  test("the wheel over the notes does not scroll the page, anywhere else it does", () => {
    pageStubs();
    const player = makePlayer();
    const notes = {contains: (el) => el === inside};
    const inside = {};
    player.domBinding = {scrollingNotesWrapper: notes};
    player.keepWheelOverNotesFromScrollingPage();
    const [type, listener, options] = global.document.addEventListener.mock.calls[0];
    expect(type).toBe("wheel");
    expect(options).toEqual({passive: false});
    const over = {target: inside, preventDefault: jest.fn()};
    listener(over);
    expect(over.preventDefault).toHaveBeenCalled();
    const elsewhere = {target: {}, preventDefault: jest.fn()};
    listener(elsewhere);
    expect(elsewhere.preventDefault).not.toHaveBeenCalled();
    player.isEnabled.pageView = true;
    const inPageView = {target: inside, preventDefault: jest.fn()};
    listener(inPageView);
    expect(inPageView.preventDefault).not.toHaveBeenCalled();
  });
});

describe("changing the tempo quickly", () => {
  function tempoPlayer() {
    jest.useFakeTimers();
    const player = makePlayer();
    player.tempo = 99;
    player.setTempo = jest.fn();
    player.domBinding = { currentTempo: { innerText: "" } };
    return player;
  }
  afterEach(() => jest.useRealTimers());

  test("each step shows at once, and the tune is set once the steps pause", () => {
    const player = tempoPlayer();
    player.tempoUp();
    player.tempoUp();
    player.tempoUp(5);
    expect(player.domBinding.currentTempo.innerText).toBe(106);
    expect(player.setTempo).not.toHaveBeenCalled();
    jest.advanceTimersByTime(250);
    expect(player.setTempo).toHaveBeenCalledTimes(1);
    expect(player.tempo).toBe(106);
    expect(player.setTempo).toHaveBeenCalledWith(undefined, { from: 99 });
  });

  test("stays within the limits", () => {
    const player = tempoPlayer();
    const { min, max } = player.playerOptions.tempoLimits;
    player.tempoUp(1000);
    expect(player.domBinding.currentTempo.innerText).toBe(max);
    player.tempoDown(1000);
    expect(player.domBinding.currentTempo.innerText).toBe(min);
  });

  test("going back to where it started sets nothing", () => {
    const player = tempoPlayer();
    player.tempoUp(3);
    player.tempoDown(3);
    jest.advanceTimersByTime(1000);
    expect(player.setTempo).not.toHaveBeenCalled();
    expect(player.tempo).toBe(99);
  });

  test("a step at the limit does nothing", () => {
    const player = tempoPlayer();
    player.tempo = player.playerOptions.tempoLimits.max;
    player.tempoUp();
    jest.advanceTimersByTime(1000);
    expect(player.setTempo).not.toHaveBeenCalled();
  });

  describe("on the number", () => {
    function scrubPlayer() {
      const player = tempoPlayer();
      const handlers = {};
      player.domBinding.currentTempo.addEventListener = (name, fn) => { handlers[name] = fn; };
      player.bindTempoScrub();
      return { player, handlers };
    }

    test("dragging up raises it and releasing sets it straight away", () => {
      const { player, handlers } = scrubPlayer();
      handlers.pointerdown({ clientY: 300 });
      handlers.pointermove({ clientY: 270 });
      expect(player.domBinding.currentTempo.innerText).toBe(109);
      expect(player.setTempo).not.toHaveBeenCalled();
      handlers.pointerup({});
      expect(player.setTempo).toHaveBeenCalledTimes(1);
      expect(player.tempo).toBe(109);
    });

    test("dragging down lowers it, from where the drag started", () => {
      const { player, handlers } = scrubPlayer();
      handlers.pointerdown({ clientY: 300 });
      handlers.pointermove({ clientY: 330 });
      handlers.pointermove({ clientY: 309 });
      expect(player.domBinding.currentTempo.innerText).toBe(96);
    });

    test("moving the pointer without pressing does nothing", () => {
      const { player, handlers } = scrubPlayer();
      handlers.pointermove({ clientY: 10 });
      expect(player.domBinding.currentTempo.innerText).toBe("");
    });

    test("the wheel changes it by one, or by five with shift, and does not scroll the page", () => {
      const { player, handlers } = scrubPlayer();
      const preventDefault = jest.fn();
      handlers.wheel({ deltaY: -100, preventDefault });
      handlers.wheel({ deltaY: 100, shiftKey: true, preventDefault });
      expect(player.domBinding.currentTempo.innerText).toBe(95);
      expect(preventDefault).toHaveBeenCalledTimes(2);
      jest.advanceTimersByTime(250);
      expect(player.setTempo).toHaveBeenCalledTimes(1);
    });
  });
});

describe("the loading screen", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    delete global.document;
  });

  function screenPlayer() {
    const player = makePlayer();
    player.isEnabled.disableDurationalMargins = true; //so settingTuneFinish touches nothing else
    global.document = { querySelector: jest.fn(() => ({ style: {} })) };
    return player;
  }

  test("a tempo change does not bring it up, so the mouse keeps working", () => {
    const player = screenPlayer();
    player.isTuneChangeQuiet = true;
    player.settingTuneStart(0);
    player.settingTuneFinish();
    jest.advanceTimersByTime(2000);
    expect(global.document.querySelector).not.toHaveBeenCalled();
  });

  test("any other change does", () => {
    const player = screenPlayer();
    player.isTuneChangeQuiet = false;
    player.settingTuneStart(0);
    jest.advanceTimersByTime(200);
    expect(global.document.querySelector).toHaveBeenCalledWith(".preloader");
  });
});

describe("play while a tune is loading", () => {
  test("waits for the load instead of starting the half built tune, then starts once", () => {
    const player = makePlayer();
    player.synthControl = { play: jest.fn(() => Promise.resolve()), pause: jest.fn(), destroy: jest.fn(), stop: jest.fn() };
    player.updatePlayButton = jest.fn();
    const end = player.beginTuneLoad();
    player.start();
    player.start();
    expect(player.synthControl.play).not.toHaveBeenCalled();
    expect(player.synthControl.destroy).not.toHaveBeenCalled();
    expect(player.startAfterTuneLoads).toBe(true);
    const start = jest.spyOn(player, "start").mockImplementation(() => {});
    end();
    expect(start).toHaveBeenCalledTimes(1);
    expect(player.startAfterTuneLoads).toBe(false);
    end();
    expect(start).toHaveBeenCalledTimes(1);
  });

  test("with several loads going, it starts after the last one", () => {
    const player = makePlayer();
    const first = player.beginTuneLoad();
    const second = player.beginTuneLoad();
    player.start();
    const start = jest.spyOn(player, "start").mockImplementation(() => {});
    first();
    expect(start).not.toHaveBeenCalled();
    second();
    expect(start).toHaveBeenCalledTimes(1);
  });

  test("a load that never finishes does not hold play back for good", () => {
    jest.useFakeTimers();
    try {
      const player = makePlayer();
      player.beginTuneLoad();
      expect(player.tuneLoads).toBe(1);
      jest.advanceTimersByTime(31000);
      expect(player.tuneLoads).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("the play button while the audio is made", () => {
  function loadingPlayer(isLoaded) {
    const player = makePlayer();
    const classes = new Set();
    player.domBinding = {
      start: {
        classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
        setAttribute: jest.fn(),
      },
    };
    let finish;
    player.synthControl = { isLoaded, play: jest.fn(() => new Promise((resolve) => { finish = resolve; })), pause: jest.fn() };
    player.updatePlayButton = jest.fn();
    return { player, classes, finish: () => finish() };
  }

  beforeEach(() => {
    global.document = { querySelector: () => ({}), querySelectorAll: () => [] };
  });

  afterEach(() => {
    delete global.document;
  });

  test("shows loading until the audio starts, and ignores presses meanwhile", () => {
    const { player, classes, finish } = loadingPlayer(false);
    player.start();
    expect(classes.has("loading")).toBe(true);
    player.start();
    expect(player.synthControl.play).toHaveBeenCalledTimes(1);
    finish();
    return Promise.resolve().then(() => Promise.resolve()).then(() => {
      expect(classes.has("loading")).toBe(false);
      expect(player.isAudioLoading).toBe(false);
      expect(player.updatePlayButton).toHaveBeenCalled();
    });
  });

  test("a tune whose audio is made already starts at once, with no loading shown", () => {
    const { player, classes } = loadingPlayer(true);
    player.start();
    expect(classes.has("loading")).toBe(false);
    expect(player.synthControl.play).toHaveBeenCalledTimes(1);
  });
});

describe("full screen on a phone", () => {
  test("pressing play does not enter it", () => {
    const player = makePlayer();
    expect(player.onStartCbQueue).toEqual([]);
    player.enableFullscreen = jest.fn();
    global.document = { querySelector: () => ({}), querySelectorAll: () => [] };
    try {
      player.synthControl = { isLoaded: true, play: jest.fn(() => Promise.resolve()), pause: jest.fn() };
      player.updatePlayButton = jest.fn();
      player.start();
      expect(player.enableFullscreen).not.toHaveBeenCalled();
      expect(player.synthControl.pause).not.toHaveBeenCalled();
    } finally {
      delete global.document;
    }
  });
});

describe("a player with the tagelharpa", () => {
  const pitchToNoteName = require("../src/js/abcjs/src/synth/pitch-to-note-name");

  //the tagelharpa has eight tunings, and no plugs
  function playerWithTagelharpa() {
    const player = makePlayer();
    player.instrument = new Tagelharpa({ ...tagelharpaConfig, pitchToNoteName });
    player._updateTuning = jest.fn((index) => {
      player.instrument.setTuningKey(player.instrument.possibleTunings[index]);
    });
    return player;
  }

  test("tuningDown goes through the tunings and wraps to the first, tuningUp goes back the other way", () => {
    const player = playerWithTagelharpa();
    const { possibleTunings } = player.instrument;
    expect(possibleTunings).toHaveLength(8);
    for (let i = 0; i < possibleTunings.length; i++) player.tuningDown();
    expect(player._updateTuning.mock.calls.map(([index]) => index)).toEqual([1, 2, 3, 4, 5, 6, 7, 0]);
    expect(player.instrument.tuningKey).toBe("gCG");
    player._updateTuning.mockClear();
    for (let i = 0; i < 3; i++) player.tuningUp();
    expect(player._updateTuning.mock.calls.map(([index]) => index)).toEqual([7, 6, 5]);
    expect(player.instrument.tuningKey).toBe("A#D#A#"); //wrapped under the first
  });

  test("the pitch range follows the tuning", () => {
    const player = playerWithTagelharpa();
    expect(player.instrument.pitchRange).toEqual({ min: 55, max: 79, total: 24 });
    player.tuningDown(); //DAD
    expect(player.instrument.tuningKey).toBe("DAD");
    expect(player.instrument.pitchRange).toEqual({ min: 50, max: 74, total: 24 });
    player.tuningUp();
    expect(player.instrument.pitchRange).toEqual({ min: 55, max: 79, total: 24 });
  });

  test("it has no plugs, and drones for its strings", () => {
    const player = playerWithTagelharpa();
    expect(player.getPlugs()).toEqual([]);
    expect(player.hasPlugs()).toBe(false);
    expect(player.hasDrones()).toBe(true); //its open strings
  });

  test("fgp and sgp in the URL do nothing", () => {
    const player = playerWithTagelharpa();
    player.clientParams = { fgp: "0", sgp: "1" };
    const toSet = player.evaluateClientParams();
    expect(JSON.stringify(toSet)).not.toMatch(/GroupPlugged/);
  });
});
