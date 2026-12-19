import Instrument from "../../src/js/instruments/base";

const pitchToNoteName = require("../../src/js/abcjs/src/synth/pitch-to-note-name");

// The smallest real instrument: it says which notes each tuning has, and the base class does the rest.
class Whistle extends Instrument {
  constructor(options = {}) {
    super({ possibleTunings: ["D", "C"], pitchToNoteName, ...options });
    this.init();
  }
  getTuningNotes({ tuningKey }) {
    return tuningKey === "D"
      ? { D: [62, 74], E: 64, Gb: 66, G: 67, A: 69, B: 71 }
      : { C: [60, 72], D: 62, E: 64, F: 65, G: 67, A: 69 };
  }
}
const sorted = (a) => [...a].sort((x, y) => x - y);
const fakeSong = (pitches) => ({ getDistinctPitches: () => pitches });

describe("the base instrument", () => {
  test("needs at least one tuning", () => {
    expect(() => new Instrument()).toThrow(/at least one tuning/);
    expect(() => new Instrument({ possibleTunings: [] })).toThrow(/at least one tuning/);
  });

  test("a subclass must say what notes it has", () => {
    class Bare extends Instrument {
      constructor() { super({ possibleTunings: ["x"] }); }
    }
    expect(() => new Bare().init()).toThrow(/must implement getTuningNotes/);
  });

  test("keeps its own copy of the tunings", () => {
    const tunings = ["D", "C"];
    const inst = new Whistle({ possibleTunings: tunings });
    tunings.push("Bb");
    expect(inst.possibleTunings).toEqual(["D", "C"]);
  });

  test("has no capabilities unless it says so", () => {
    expect(new Whistle().capabilities).toEqual({ pluggableGroups: false });
    expect(new Whistle({ capabilities: { pluggableGroups: true } }).capabilities).toEqual({ pluggableGroups: true });
  });

  test("starts in the first tuning, or the one it is given", () => {
    expect(new Whistle().tuningKey).toBe("D");
    expect(new Whistle({ tuningKeyIndex: 1 }).tuningKey).toBe("C");
  });
});

describe("what a subclass gets from the base instrument", () => {
  test("playable pitches, notes and the range come from getTuningNotes", () => {
    const inst = new Whistle();
    expect(sorted(inst.getPlayableNotes({ pitchesOnly: true }))).toEqual([62, 64, 66, 67, 69, 71, 74]);
    expect(inst.getPlayableNotes({ notesOnly: true })).toEqual(["D", "E", "Gb", "G", "A", "B"]);
    expect(inst.pitchRange).toEqual({ min: 62, max: 74, total: 12 });
    expect(inst.getLowestPlayablePitch()).toBe(62);
    expect(inst.getHighestPlayablePitch()).toBe(74);
  });

  test("switching tuning switches the notes and the range", () => {
    const inst = new Whistle();
    inst.setTuningKey("C");
    expect(inst.tuningKeyIndex).toBe(1);
    expect(inst.pitchRange).toEqual({ min: 60, max: 72, total: 12 });
    expect(inst.getTuningKeyAbbr()).toBe("c");
  });

  test("an unknown tuning is ignored, no tuning means the first", () => {
    const inst = new Whistle();
    inst.setTuningKey("C");
    inst.setTuningKey("nope");
    expect(inst.tuningKey).toBe("C");
    inst.setTuningKey();
    expect(inst.tuningKey).toBe("D");
  });

  test("tuning lookups", () => {
    const inst = new Whistle();
    expect(inst.getTuningKeyByIndex(1)).toBe("C");
    expect(inst.getTuningKeyByIndex(3)).toBe("C");//wraps
    expect(inst.getTuningKeyIndex({ tuning: "C" })).toBe(1);
    expect(() => inst.getTuningKeyByIndex("x")).toThrow();
  });

  test("isPlayable is the pitch range unless overridden", () => {
    const inst = new Whistle();
    expect([61, 62, 74, 75].map((pitchIndex) => inst.isPlayable({ pitchIndex }))).toEqual([false, true, true, false]);
  });

  test("song compatibility", () => {
    const inst = new Whistle();
    const result = inst.getCompatiblePitches({ abcSong: fakeSong([62, 65, 74]) });
    expect(result.compatible).toEqual([62, 74]);
    expect(result.incompatible).toEqual([65]);
    expect(inst.getCompatibleNotes({ abcSong: fakeSong([62, 65]) }).incompatible).toEqual([pitchToNoteName[65]]);
  });

  test("extra notes are per tuning and widen the range", () => {
    const inst = new Whistle({
      playableExtraNotes: { 0: { F: [77] } },
      playableExtraNotesOptions: { 0: { 77: { note_name: "F" } } },
    });
    expect(inst.pitchRange.max).toBe(77);
    expect(inst.getPeno({ pitchIndex: 77 }).note_name).toBe("F");
    inst.setTuningKey("C");
    expect(inst.pitchRange.max).toBe(72);
    expect(inst.getPeno({ pitchIndex: 77 })).toBeUndefined();
  });

  test("a subclass can override isPlayable for notes that are not one range", () => {
    class Gappy extends Whistle {
      isPlayable({ pitchIndex }) { return this.getPlayableNotes({ pitchesOnly: true }).includes(pitchIndex); }
    }
    const inst = new Gappy();
    expect(inst.isPlayable({ pitchIndex: 65 })).toBe(false);//inside the range, not a note
    expect(inst.isPlayable({ pitchIndex: 64 })).toBe(true);
  });
});
