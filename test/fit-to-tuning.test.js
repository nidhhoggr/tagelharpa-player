import abcjs from "folktabs-core/src/js/abcjs";
import {
  tonicPitchClass, pitchClassName, abcWithTransposition, measureSong, findFit, heardShift,
} from "../src/js/fit-to-tuning";
import {
  fittedSongCopy, fitSong, saveFittedSong, bindFitControls, isSongChanged,
} from "../src/js/fit-controls";

//E minor, from E4 (64) to E5 (76): too high for the C tuning (C3 to C5, 48 to 72)
const EM_SONG = "X:1\nT:A tune\nM:4/4\nL:1/4\nK:Em fgp=1\nE G B e |\n";
const CGC = { range: { min: 48, max: 72 }, stringPitches: [48, 55, 60] };
const LIMITS = { min: -12, max: 12 };
const find = (abc, extra = {}) => findFit({ abc, abcjs, abcOptions: {}, ...CGC, limits: LIMITS, ...extra });

describe("the key of a song", () => {
  test("is the pitch class of its tonic", () => {
    expect(tonicPitchClass({ root: "C", acc: "" })).toBe(0);
    expect(tonicPitchClass({ root: "E", acc: "b" })).toBe(3);
    expect(tonicPitchClass({ root: "F", acc: "#" })).toBe(6);
    expect(tonicPitchClass({ root: "C", acc: "b" })).toBe(11);
    expect(tonicPitchClass({})).toBeUndefined();
  });

  test("has a name, with a flat for a black key", () => {
    expect(pitchClassName(0)).toBe("C");
    expect(pitchClassName(10)).toBe("Bb");
    expect(pitchClassName(-1)).toBe("B");
  });
});

describe("a song's transposition", () => {
  test("goes in its first K: line, replacing the one it has", () => {
    expect(abcWithTransposition("T:x\nK:Em fgp=1\nabc\nK:A\n", -4)).toBe("T:x\nK:Em fgp=1 transpose=-4\nabc\nK:A\n");
    expect(abcWithTransposition("K:E transpose=2 tuning=0\n", -3)).toBe("K:E transpose=-3 tuning=0\n");
  });

  test("keeps the line ends of a file made on Windows", () => {
    expect(abcWithTransposition("K:Em\r\nabc\r\n", 5)).toBe("K:Em transpose=5\r\nabc\r\n");
  });
});

describe("measuring a song", () => {
  test("gives its lowest and highest pitch and its key", () => {
    const measured = measureSong({ abc: EM_SONG, abcjs });
    expect(measured.min).toBe(64);
    expect(measured.max).toBe(76);
    expect(measured.keySignature.root).toBe("E");
  });

  test("is as it is played when the player transposes it", () => {
    expect(measureSong({ abc: EM_SONG, abcjs, transposition: -2 }).min).toBe(heardShift({ abc: EM_SONG, abcjs, transposition: -2 }) + 64);
  });

  test("has nothing to measure in a song without notes", () => {
    expect(measureSong({ abc: "X:1\nT:x\nK:C\n", abcjs })).toBeUndefined();
  });
});

describe("fitting a song to a tuning", () => {
  test("puts its notes in the range and its tonic on a string, moving it the least", () => {
    const fit = find(EM_SONG);
    expect(fit.fits).toBe(true);
    expect(fit.keyMatches).toBe(true);
    expect(fit.shift).toBe(-4); //E minor to C minor: C is a string, and the top note is the C above
    expect(pitchClassName(fit.tonic)).toBe("C");
    const measured = measureSong({ abc: EM_SONG, abcjs, transposition: fit.transposition });
    expect(measured.min).toBe(60);
    expect(measured.max).toBe(72);
  });

  test("leaves a song that already fits and is in a key on a string", () => {
    const fit = find("X:1\nT:x\nM:4/4\nL:1/4\nK:C\nC E G c |\n"); //C4 to C5
    expect(fit).toMatchObject({ transposition: 0, shift: 0, fits: true, keyMatches: true });
  });

  test("goes to another key when the tuning's strings are other notes", () => {
    const dad = find(EM_SONG, { stringPitches: [50, 57, 62] }); //D, A, D
    expect(dad.keyMatches).toBe(true);
    expect([2, 9]).toContain(dad.tonic);
  });

  test("fits the range alone, moving it the least, when no string has the tonic", () => {
    const fit = find(EM_SONG, { stringPitches: [] });
    expect(fit).toMatchObject({ fits: true, keyMatches: false, shift: -4 });
  });

  test("says when the song is wider than the tuning", () => {
    const wide = "X:1\nT:x\nM:4/4\nL:1/4\nK:C\nC,, C c c'' |\n";
    const fit = find(wide);
    expect(fit.fits).toBe(false);
  });

  test("has no fit for a song without notes", () => {
    expect(find("X:1\nT:x\nK:C\n")).toBeUndefined();
  });
});

describe("a copy of a song to keep", () => {
  test("has the tuning, the transposition it sounds with, and the tuning in its title", () => {
    const copy = fittedSongCopy({ abc: "X:1\nT:A tune\nK:Em fgp=1 transpose=-2\nabc\n", shift: -4, tuningIndex: 2, tuningKey: "CGC" });
    expect(copy).toBe("X:1\nT:A tune (CGC)\nK:Em fgp=1 transpose=-4 tuning=2\nabc\n");
  });

  test("replaces the tuning a song has, and is not named for the tuning twice", () => {
    const copy = fittedSongCopy({ abc: "T:A tune (CGC)\nK:E tuning=0 transpose=0\n", shift: 3, tuningIndex: 2, tuningKey: "CGC" });
    expect(copy).toBe("T:A tune (CGC)\nK:E tuning=2 transpose=3\n");
  });
});

describe("the buttons", () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  const makePlayer = (extra = {}) => ({
    abcjs,
    abcOptions: {},
    transposition: 0,
    currentSong: { abc: EM_SONG },
    playerOptions: { transpositionLimits: LIMITS },
    instrument: { pitchRange: { min: 48, max: 72 }, getOpenStringPitches: () => [48, 55, 60], tuningKeyIndex: 2, tuningKey: "CGC" },
    setTransposition: jest.fn(),
    songs: { addSong: jest.fn() },
    ...extra,
  });

  test("fitting transposes the player's song, and the way back is the transposition it was at", () => {
    const player = makePlayer({ transposition: 3 });
    const message = fitSong(player);
    expect(player.setTransposition).toHaveBeenCalledWith(expect.any(Number), { from: 3 });
    expect(message).toMatch(/Fits CGC down 4, in a key on the string C/);
  });

  test("fitting says when it cannot", () => {
    const player = makePlayer({ currentSong: { abc: "X:1\nT:x\nM:4/4\nL:1/4\nK:C\nC,, C c c'' |\n" } });
    expect(fitSong(player)).toMatch(/wider than the CGC tuning/);
    expect(player.setTransposition).not.toHaveBeenCalled();
  });

  test("saving adds a copy of the song, as it sounds, and goes to it", () => {
    const player = makePlayer({ transposition: -2 });
    player.currentSong = { abc: abcWithTransposition(EM_SONG, -2) };
    const message = saveFittedSong(player);
    const { song, changeSong } = player.songs.addSong.mock.calls[0][0];
    const shift = heardShift({ abc: player.currentSong.abc, abcjs, transposition: -2 });
    expect(song).toContain(`transpose=${shift} tuning=2`);
    expect(song).toContain("T:A tune (CGC)");
    expect(changeSong).toBe(true);
    expect(message).toBe("Saved a copy for CGC.");
  });

  test("clicking runs them and shows what happened", () => {
    const listeners = {};
    const element = (name) => ({ addEventListener: (type, fn) => { listeners[name] = fn; }, style: {}, innerText: "" });
    const els = { ".fitToTuning": element("fit"), ".saveFitted": element("save"), ".fitStatus": element("status") };
    const player = makePlayer();
    const { setTransposition } = player; //the player's methods are watched once the buttons are bound
    bindFitControls({ player, root: { querySelector: (selector) => els[selector] } });
    listeners.fit();
    expect(setTransposition).toHaveBeenCalled();
    expect(els[".fitStatus"].innerText).toMatch(/^Fits CGC/);
    listeners.save();
    expect(els[".fitStatus"].innerText).toBe("Saved a copy for CGC.");
  });

  describe("whether the song has been changed", () => {
    const loaded = (extra = {}) => makePlayer({ tempo: 100, currentSong: { abc: EM_SONG, original: { transposition: 0, tempo: 100 } }, ...extra });

    test("is not, as it was loaded", () => {
      expect(isSongChanged(loaded())).toBe(false);
    });

    test("is, when it is transposed or its tempo is set", () => {
      expect(isSongChanged(loaded({ transposition: -2 }))).toBe(true);
      expect(isSongChanged(loaded({ tempo: 120 }))).toBe(true);
    });

    test("is not, when it is transposed as it says it is", () => {
      const player = loaded({ transposition: 2 });
      player.currentSong.original.transposition = 2;
      expect(isSongChanged(player)).toBe(false);
    });

    test("is compared with the tempo it had when it was first seen, if it has none", () => {
      const baselines = new WeakMap();
      const player = loaded({ tempo: 90 });
      player.currentSong.original.tempo = undefined;
      expect(isSongChanged(player, baselines)).toBe(false);
      player.tempo = 95;
      expect(isSongChanged(player, baselines)).toBe(true);
    });

    test("is not, with no song", () => {
      expect(isSongChanged({ currentSong: undefined })).toBe(false);
    });
  });

  describe("the save button", () => {
    const setup = () => {
      const save = { addEventListener() {}, style: { display: "none" } };
      const els = { ".fitToTuning": { addEventListener() {}, style: {} }, ".saveFitted": save, ".fitStatus": { style: {}, innerText: "" } };
      const player = makePlayer({ tempo: 100, currentSong: { abc: EM_SONG, original: { transposition: 0, tempo: 100 } } });
      player.setTempo = jest.fn((tempo) => { player.tempo = tempo; });
      player.setTune = jest.fn(() => Promise.resolve());
      bindFitControls({ player, root: { querySelector: (selector) => els[selector] } });
      jest.runAllTimers();
      return { player, save };
    };

    test("is not shown for a song that has not been changed", () => {
      expect(setup().save.style.display).toBe("none");
    });

    test("is shown once the song is transposed, and again not for another song", () => {
      const { player, save } = setup();
      player.setTransposition = jest.fn((semitones) => { player.transposition = semitones; });
      bindFitControls({ player, root: { querySelector: (selector) => ({ ".saveFitted": save })[selector] } });
      player.setTransposition(-2);
      jest.runAllTimers();
      expect(save.style.display).toBe("");
      player.currentSong = { abc: EM_SONG, original: { transposition: 0, tempo: 100 } };
      player.transposition = 0;
      player.setTune();
      jest.runAllTimers();
      expect(save.style.display).toBe("none");
    });

    test("is shown once the tempo is set", () => {
      const { player, save } = setup();
      player.setTempo(120);
      jest.runAllTimers();
      expect(save.style.display).toBe("");
    });
  });

  test("the buttons are optional", () => {
    expect(() => bindFitControls({ player: makePlayer(), root: { querySelector: () => null } })).not.toThrow();
  });
});
