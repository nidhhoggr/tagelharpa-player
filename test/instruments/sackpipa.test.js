import Instrument, { possibleTunings } from "folktabs-core/src/js/instruments/sackpipa";
import instrumentConfig from "../support/sackpipaConfig";

const pitchToNoteName = require("folktabs-core/src/js/abcjs/src/synth/pitch-to-note-name");

// Same options the app passes: the shared instrument config plus abcjs's pitch table.
const make = (overrides = {}) => new Instrument({ ...instrumentConfig, pitchToNoteName, ...overrides });
const sorted = (a) => [...a].sort((x, y) => x - y);
const fakeSong = (pitches) => ({ getDistinctPitches: () => pitches });

describe("E/A chanter (the default)", () => {
  test("offers the three tunings", () => {
    expect(possibleTunings).toEqual(["E/A", "D/G", "C/F"]);
  });

  test("playable pitches with the first group plugged", () => {
    expect(sorted(make().getPlayableNotes({ pitchesOnly: true })))
      .toEqual([62, 64, 66, 67, 68, 69, 71, 72, 74, 76, 77]);
  });

  test("playable pitches with the first group unplugged swap C for Db", () => {
    const inst = make({ isFirstGroupPlugged: false });
    expect(sorted(inst.getPlayableNotes({ pitchesOnly: true })))
      .toEqual([62, 64, 66, 67, 68, 69, 71, 73, 74, 76, 77]);
  });

  test("pitch range spans the lowest to the highest playable pitch", () => {
    expect(make().pitchRange).toEqual({ min: 62, max: 77, total: 15 });
  });

  // Documents the current range-based semantics. PR 6 replaces isPitchInRange with a
  // set-membership isPlayable(pitch), which a fixed-scale chanter needs.
  test("isPitchInRange is true for any pitch between min and max, playable or not", () => {
    const inst = make();
    expect(inst.isPitchInRange({ pitchIndex: 62 })).toBe(true);
    expect(inst.isPitchInRange({ pitchIndex: 63 })).toBe(true); // Eb: in range, not playable
    expect(inst.isPitchInRange({ pitchIndex: 77 })).toBe(true);
    expect(inst.isPitchInRange({ pitchIndex: 61 })).toBe(false);
    expect(inst.isPitchInRange({ pitchIndex: 78 })).toBe(false);
  });

  test("getPeno describes extra notes only", () => {
    const inst = make();
    expect(inst.getPeno({ pitchIndex: 77 }).note_name).toBe("F");
    expect(inst.getPeno({ pitchIndex: 62 })).toBeUndefined();
  });
});

describe("compatibility", () => {
  test("splits a song's pitches into compatible and incompatible", () => {
    const res = make().getCompatiblePitches({ abcSong: fakeSong([62, 63, 64]) });
    expect(res.compatible).toEqual([62, 64]);
    expect(res.incompatible).toEqual([63]);
    expect(sorted(res.unplayable)).toEqual([66, 67, 68, 69, 71, 72, 74, 76, 77]);
  });

  test("getCompatibleNotes maps the same pitches to note names", () => {
    const res = make().getCompatibleNotes({ abcSong: fakeSong([62, 63, 64]) });
    expect(res.compatible).toEqual([pitchToNoteName[62], pitchToNoteName[64]]);
    expect(res.incompatible).toEqual([pitchToNoteName[63]]);
  });
});

describe("tuning", () => {
  test.each([["E/A", "ea"], ["D/G", "dg"], ["C/F", "cf"]])("abbreviates %s as %s", (key, abbr) => {
    const inst = make();
    inst.setTuningKey(key);
    expect(inst.getTuningKeyAbbr()).toBe(abbr);
  });

  test("setTuningKey switches key, index and range", () => {
    const inst = make();
    inst.setTuningKey("D/G");
    expect(inst.tuningKey).toBe("D/G");
    expect(inst.tuningKeyIndex).toBe(1);
    expect(inst.pitchRange.min).toBe(60);
  });

  test("setTuningKey ignores keys it does not know", () => {
    const inst = make();
    inst.setTuningKey("X/Y");
    expect(inst.tuningKey).toBe("E/A");
  });

  test("setTuningKey() with no argument resets to the default tuning, index and range", () => {
    const inst = make();
    const defaultRange = { ...inst.pitchRange };
    inst.setTuningKey("C/F");
    inst.setTuningKey();
    expect(inst.tuningKey).toBe("E/A");
    expect(inst.tuningKeyIndex).toBe(0);
    expect(inst.pitchRange).toEqual(defaultRange);
  });

  test("getTuningKeyByIndex wraps around", () => {
    const inst = make();
    expect(inst.getTuningKeyByIndex(3)).toBe("E/A");
    expect(inst.getTuningKeyByIndex(4)).toBe("D/G");
  });

  test("getTuningKeyByIndex rejects non-numbers", () => {
    expect(() => make().getTuningKeyByIndex(NaN)).toThrow();
  });
});

describe("extra notes are per tuning", () => {
  test("the E/A chanter has its squeezed high F; D/G does not", () => {
    const inst = make();
    expect(inst.pitchRange.max).toBe(77);
    inst.setTuningKey("D/G");
    expect(inst.pitchRange.max).toBe(74);
    expect(sorted(inst.getPlayableNotes({ pitchesOnly: true }))).not.toContain(77);
  });

  test("C/F does not get them either", () => {
    const inst = make();
    inst.setTuningKey("C/F");
    expect(inst.pitchRange).toEqual({ min: 58, max: 72, total: 14 });
  });

  test("switching back to E/A restores them", () => {
    const inst = make();
    inst.setTuningKey("D/G");
    inst.setTuningKey("E/A");
    expect(inst.pitchRange.max).toBe(77);
    expect(inst.getPeno({ pitchIndex: 77 }).note_name).toBe("F");
  });

  test("their descriptions follow the tuning", () => {
    const inst = make();
    inst.setTuningKey("D/G");
    expect(inst.getPeno({ pitchIndex: 77 })).toBeUndefined();
  });

  test("a song's high F is incompatible on D/G but compatible on E/A", () => {
    const inst = make();
    expect(inst.getCompatiblePitches({ abcSong: fakeSong([74, 77]) }).incompatible).toEqual([]);
    inst.setTuningKey("D/G");
    expect(inst.getCompatiblePitches({ abcSong: fakeSong([74, 77]) }).incompatible).toEqual([77]);
  });

  test("a tuning with its own extra notes gets exactly those", () => {
    const inst = make({
      playableExtraNotes: { 0: { F: [77] }, 1: { Eb: [75] } },
      playableExtraNotesOptions: { 0: { 77: { note_name: "F" } }, 1: { 75: { note_name: "Eb" } } },
    });
    inst.setTuningKey("D/G");
    expect(inst.pitchRange.max).toBe(75);
    expect(inst.getPeno({ pitchIndex: 75 }).note_name).toBe("Eb");
    expect(inst.getPeno({ pitchIndex: 77 })).toBeUndefined();
  });

  test("constructing at a tuning uses that tuning's extra notes", () => {
    const inst = make({ tuningKeyIndex: 1 });
    expect(inst.tuningKey).toBe("D/G");
    expect(inst.pitchRange.max).toBe(74);
  });

  test("the config's extra notes are not modified", () => {
    const before = JSON.stringify(instrumentConfig.playableExtraNotes);
    const inst = make();
    inst.setTuningKey("D/G");
    inst.setTuningKey("E/A");
    expect(JSON.stringify(instrumentConfig.playableExtraNotes)).toBe(before);
  });
});

describe("what the instrument says about itself", () => {
  test("midiProgram is the bagpipe from the config", () => {
    expect(make().midiProgram).toBe(109);
  });

  test("another instrument can have another midiProgram", () => {
    expect(make({ midiProgram: 71 }).midiProgram).toBe(71);
  });

  test("the sackpipa has pluggable groups", () => {
    expect(make().capabilities).toEqual({ pluggableGroups: true, drones: true });
  });

  test("capabilities can be turned off, without losing the others", () => {
    expect(make({ capabilities: { pluggableGroups: false } }).capabilities.pluggableGroups).toBe(false);
  });

  test("isPlayable agrees with the pitch range", () => {
    const inst = make();
    [61, 62, 70, 77, 78].forEach((pitchIndex) => {
      expect(inst.isPlayable({ pitchIndex })).toBe(inst.isPitchInRange({ pitchIndex }));
    });
    expect(inst.isPlayable({ pitchIndex: 77 })).toBe(true);
    expect(inst.isPlayable({ pitchIndex: 78 })).toBe(false);
  });

  test("isPlayable follows the tuning", () => {
    const inst = make();
    inst.setTuningKey("D/G");
    expect(inst.isPlayable({ pitchIndex: 77 })).toBe(false);
    expect(inst.isPlayable({ pitchIndex: 60 })).toBe(true);
  });
});

describe("drones", () => {
  const dronePitches = (inst) => inst.getDrones().map((d) => d.pitch);

  test("each tuning has the drones of the config: E and A, D and G, C and F", () => {
    expect(dronePitches(make())).toEqual([64, 57]);
    expect(dronePitches(make({ tuningKeyIndex: 1 }))).toEqual([62, 55]);
    expect(dronePitches(make({ tuningKeyIndex: 2 }))).toEqual([60, 53]);
  });

  test("they follow the tuning when it is switched", () => {
    const inst = make();
    inst.setTuningKey("D/G");
    expect(dronePitches(inst)).toEqual([62, 55]);
    inst.setTuningKey("C/F");
    expect(dronePitches(inst)).toEqual([60, 53]);
  });

  test("the config can turn them off", () => {
    expect(make({ dronesOn: false }).getDrones()).toEqual([]);
  });
});

describe("plugs", () => {
  test("they are the first and second group, by the fgp and sgp parameters", () => {
    expect(make().getPlugSlots()).toEqual([
      { index: 0, param: "fgp", plugged: true },
      { index: 1, param: "sgp", plugged: false },
    ]);
  });

  test("they follow the options", () => {
    const slots = make({ isFirstGroupPlugged: false, isSecondGroupPlugged: true }).getPlugSlots();
    expect(slots.map(({ plugged }) => plugged)).toEqual([false, true]);
  });

  test("the E/A chanter has the first to toggle, the D/G and C/F chanters both", () => {
    expect(make().getPlugs().map(({ index }) => index)).toEqual([0]);
    ["D/G", "C/F"].forEach((tuningKey) => {
      const inst = make();
      inst.setTuningKey(tuningKey);
      expect(inst.getPlugs().map(({ index }) => index)).toEqual([0, 1]);
    });
  });

  //each plug picks one of two notes
  describe("the notes the plugs rule out", () => {
    const notesOf = (tuningKey, options) => {
      const inst = make(options);
      inst.setTuningKey(tuningKey);
      return inst.getTuningNotes();
    };
    const pitches = (notes) => Object.keys(notes).reduce((all, n) => all.concat(notes[n]), []).sort();

    test("D/G: plugged plays Bb and the high C, unplugged plays B and Db", () => {
      const plugged = notesOf("D/G", { isFirstGroupPlugged: true, isSecondGroupPlugged: true });
      expect(plugged).toHaveProperty("Bb");
      expect(plugged).not.toHaveProperty("B");
      expect(plugged).not.toHaveProperty("Db");
      expect(plugged.C).toEqual([60, 72]);
      const unplugged = notesOf("D/G", { isFirstGroupPlugged: false, isSecondGroupPlugged: false });
      expect(unplugged).toHaveProperty("B");
      expect(unplugged).not.toHaveProperty("Bb");
      expect(unplugged).toHaveProperty("Db");
      expect(unplugged.C).toEqual([60]);
    });

    test("C/F: plugged plays Ab and the high Bb, unplugged plays A and B", () => {
      const plugged = notesOf("C/F", { isFirstGroupPlugged: true, isSecondGroupPlugged: true });
      expect(plugged).toHaveProperty("Ab");
      expect(plugged).not.toHaveProperty("A");
      expect(plugged).not.toHaveProperty("B");
      expect(plugged.Bb).toEqual([58, 70]);
      const unplugged = notesOf("C/F", { isFirstGroupPlugged: false, isSecondGroupPlugged: false });
      expect(unplugged).toHaveProperty("A");
      expect(unplugged).not.toHaveProperty("Ab");
      expect(unplugged).toHaveProperty("B");
      expect(unplugged.Bb).toEqual([58]);
    });

    test("the plugs are independent, and each plugged chanter has the same number of notes", () => {
      const count = (first, second) => pitches(notesOf("D/G", { isFirstGroupPlugged: first, isSecondGroupPlugged: second })).length;
      expect(count(true, true)).toBe(count(false, false));
      expect(count(true, false)).toBe(count(false, true));
    });

    test("they are all played when the groups may be played unplugged individually", () => {
      const notes = notesOf("D/G", { isFirstGroupPlugged: false, isSecondGroupPlugged: false, canPlayUnpluggedGroupsIndividually: true });
      expect(notes).toHaveProperty("Bb");
      expect(notes.C).toEqual([60, 72]);
    });

    test("the pitch range follows the plugs", () => {
      const inst = make({ isFirstGroupPlugged: false, isSecondGroupPlugged: false });
      inst.setTuningKey("C/F");
      expect(inst.pitchRange.min).toBe(58);
      expect(inst.pitchRange.max).toBe(72);
    });
  });

  test("the options that plug each", () => {
    const inst = make();
    expect(inst.getPlugOptions(0, false)).toEqual({ isFirstGroupPlugged: false });
    expect(inst.getPlugOptions(1, true)).toEqual({ isSecondGroupPlugged: true });
    expect(inst.getPlugOptions(2, true)).toEqual({});
  });
});
