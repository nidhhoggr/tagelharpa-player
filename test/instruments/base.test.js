import Instrument, { noteNameToPitch, DRONE_VOLUME, DRONE_TRANSPOSE_LIMIT, disabledDronesToMask, maskToDisabledDrones } from "../../src/js/instruments/base";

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

  test("has no plugs unless it says so", () => {
    const inst = new Whistle();
    expect(inst.getPlugSlots()).toEqual([]);
    expect(inst.getPlugs()).toEqual([]);
    expect(inst.getPlugOptions(0, true)).toEqual({});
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

describe("noteNameToPitch", () => {
  test("names notes as abcjs does: C4 is 60", () => {
    expect(["C4", "E4", "A3", "A2", "D4", "G3", "F4", "B3", "C5"].map(noteNameToPitch)).toEqual([60, 64, 57, 45, 62, 55, 65, 59, 72]);
  });
  test("reads sharps and flats", () => {
    expect([noteNameToPitch("F#4"), noteNameToPitch("Bb3"), noteNameToPitch("Cb4")]).toEqual([66, 58, 59]);
  });
  test("says nothing for what is not a note", () => {
    ["", "H4", "E", "4", "E44", null, undefined, 64].forEach((name) => expect(noteNameToPitch(name)).toBeUndefined());
  });
});

describe("drones", () => {
  const sequence = (totalDuration = 1) => ({ totalDuration, tracks: [[{ cmd: "program", channel: 0, instrument: 109 }]] });

  test("a tuning's drones come from dronesEnabled by tuning index", () => {
    const inst = new Whistle({ dronesEnabled: { 0: ["D4", "G3"], 1: ["C4"] } });
    expect(inst.getDrones()).toEqual([
      { index: 0, name: "D4", note: "D4", pitch: 62, volume: DRONE_VOLUME },
      { index: 1, name: "G3", note: "G3", pitch: 55, volume: DRONE_VOLUME },
    ]);
    inst.setTuningKey("C");
    expect(inst.getDrones().map((d) => d.pitch)).toEqual([60]);
  });

  test("a plain list is the drones of every tuning", () => {
    const inst = new Whistle({ dronesEnabled: ["A3"], tuningKeyIndex: 1 });
    expect(inst.getDrones().map((d) => d.pitch)).toEqual([57]);
  });

  test("there are none when none are given for the tuning, or when they are off", () => {
    expect(new Whistle().getDrones()).toEqual([]);
    expect(new Whistle({ dronesEnabled: { 1: ["C4"] } }).getDrones()).toEqual([]);
    const inst = new Whistle({ dronesEnabled: ["A3"] });
    inst.setDronesOn(false);
    expect(inst.getDrones()).toEqual([]);
    expect(new Whistle({ dronesEnabled: ["A3"], dronesOn: false }).getDrones()).toEqual([]);
  });

  test("a name that is not a note is left out", () => {
    expect(new Whistle({ dronesEnabled: ["A3", "nonsense"] }).getDrones().map((d) => d.pitch)).toEqual([57]);
  });

  test("addDronesToSequence adds a track per drone that covers the tune", () => {
    const inst = new Whistle({ dronesEnabled: ["D4", "G3"], midiProgram: 109 });
    const result = inst.addDronesToSequence({ sequence: sequence(2.5), secondsPerWholeNote: 2 });
    expect(result.tracks).toHaveLength(3);
    const [, high, low] = result.tracks;
    expect(high[0]).toEqual({ cmd: "program", channel: 0, instrument: 109 });
    const notes = high.filter((e) => e.cmd === "note");
    expect(notes.map((n) => n.pitch)).toEqual(notes.map(() => 62));
    expect(low.find((e) => e.cmd === "note").pitch).toBe(55);
    //a note is started again every 2 seconds, which is every whole note here
    expect(notes.map((n) => n.start)).toEqual([0, 1, 2]);
    //and none goes on after the tune
    notes.forEach((n) => expect(n.start + n.duration).toBeLessThanOrEqual(2.501));
    expect(notes[0].duration).toBeGreaterThan(1);
  });

  test("addDronesToSequence leaves the sequence alone when there is nothing to add", () => {
    const sameSequence = (inst, params) => { const s = sequence(); return inst.addDronesToSequence({ sequence: s, ...params }) === s && s.tracks.length === 1; };
    expect(sameSequence(new Whistle(), { secondsPerWholeNote: 2 })).toBe(true);
    expect(sameSequence(new Whistle({ dronesEnabled: ["A3"] }), { secondsPerWholeNote: 0 })).toBe(true);
    expect(new Whistle({ dronesEnabled: ["A3"] }).addDronesToSequence({ sequence: { tracks: [] }, secondsPerWholeNote: 2 })).toEqual({ tracks: [] });
  });
});

describe("transposing and disabling drones", () => {
  const pitches = (inst) => inst.getDrones().map((d) => d.pitch);
  const make = (options = {}) => new Whistle({ dronesEnabled: ["D4", "G3"], ...options });

  test("the drones move by the semitones given, up or down", () => {
    expect(pitches(make({ droneTranspose: 2 }))).toEqual([64, 57]);
    expect(pitches(make({ droneTranspose: -5 }))).toEqual([57, 50]);
    expect(pitches(make())).toEqual([62, 55]);
  });

  test("the transposition stays within an octave either way, and is a whole number", () => {
    expect(make({ droneTranspose: 30 }).droneTranspose).toBe(DRONE_TRANSPOSE_LIMIT);
    expect(make({ droneTranspose: -30 }).droneTranspose).toBe(-DRONE_TRANSPOSE_LIMIT);
    expect(make({ droneTranspose: 1.6 }).droneTranspose).toBe(2);
    expect(make({ droneTranspose: "x" }).droneTranspose).toBe(0);
  });

  test("a disabled drone is left out, the others keep their index", () => {
    expect(make({ disabledDrones: [0] }).getDrones().map((d) => [d.index, d.pitch])).toEqual([[1, 55]]);
    expect(make({ disabledDrones: [1] }).getDrones().map((d) => [d.index, d.pitch])).toEqual([[0, 62]]);
    expect(make({ disabledDrones: [0, 1] }).getDrones()).toEqual([]);
  });

  test("they work together, and the count ignores both", () => {
    const inst = make({ disabledDrones: [0], droneTranspose: -2 });
    expect(pitches(inst)).toEqual([53]);
    expect(inst.getDroneCount()).toBe(2);
    expect(new Whistle().getDroneCount()).toBe(0);
  });

  test("a sequence only gets the drones that are on", () => {
    const sequence = { totalDuration: 1, tracks: [[]] };
    make({ disabledDrones: [1], droneTranspose: 1 }).addDronesToSequence({ sequence, secondsPerWholeNote: 2, program: 109 });
    expect(sequence.tracks).toHaveLength(2);
    expect(sequence.tracks[1].find((e) => e.cmd === "note").pitch).toBe(63);
  });

  test("the disabled drones go to and from a number for the url", () => {
    expect(disabledDronesToMask([])).toBe(0);
    expect(disabledDronesToMask([0])).toBe(1);
    expect(disabledDronesToMask([1])).toBe(2);
    expect(disabledDronesToMask([1, 0, 1])).toBe(3);
    expect([0, 1, 2, 3, 5].map(maskToDisabledDrones)).toEqual([[], [0], [1], [0, 1], [0, 2]]);
  });
});

describe("the extra drone", () => {
  const make = (options = {}) => new Whistle({ dronesEnabled: ["D4", "G3"], ...options });
  const extra = (inst) => inst.getDrones().find((d) => d.extra);

  test("it is off unless it is asked for, and then it starts on the bass drone's note", () => {
    expect(make().extraDroneOn).toBe(false);
    expect(extra(make())).toBeUndefined();
    expect(make().getDrones()).toHaveLength(2);
    expect(extra(make({ extraDroneOn: true }))).toMatchObject({ pitch: 55, index: 2 });
    expect(make({ extraDroneOn: true }).getExtraDroneNoteName()).toBe("G");
  });

  test("it moves on its own: the other drones do not follow it, and it does not follow them", () => {
    const inst = make({ extraDroneOn: true, extraDroneTranspose: 3, droneTranspose: -2 });
    expect(inst.getDrones().map((d) => d.pitch)).toEqual([60, 53, 58]);
    expect(inst.getExtraDroneNoteName()).toBe("Bb");
  });

  test("it is not switched off with the others, nor by all of them being off", () => {
    expect(make({ extraDroneOn: true, disabledDrones: [0, 1] }).getDrones().map((d) => d.pitch)).toEqual([55]);
    expect(make({ extraDroneOn: true, dronesOn: false }).getDrones().map((d) => d.pitch)).toEqual([55]);
  });

  test("muted, it is silent but still on", () => {
    const inst = make({ extraDroneOn: true, extraDroneMuted: true });
    expect(extra(inst)).toBeUndefined();
    expect(inst.getDrones()).toHaveLength(2);
    expect(inst.extraDroneOn).toBe(true);
  });

  test("its transposition is rounded and stays within the limit", () => {
    expect(make({ extraDroneTranspose: 30 }).extraDroneTranspose).toBe(DRONE_TRANSPOSE_LIMIT);
    expect(make({ extraDroneTranspose: -30 }).extraDroneTranspose).toBe(-DRONE_TRANSPOSE_LIMIT);
    expect(make({ extraDroneTranspose: "x" }).extraDroneTranspose).toBe(0);
  });

  test("the sequence gets it as a track of its own", () => {
    const sequence = { totalDuration: 1, tracks: [[]] };
    make({ extraDroneOn: true, extraDroneTranspose: 2, disabledDrones: [0, 1] })
      .addDronesToSequence({ sequence, secondsPerWholeNote: 2, program: 109 });
    expect(sequence.tracks).toHaveLength(2);
    expect(sequence.tracks[1].find((e) => e.cmd === "note").pitch).toBe(57);
  });
});

describe("the names of the drones", () => {
  const names = (options) => new Whistle({ dronesEnabled: ["E4", "A3"], ...options }).getDroneNoteNames();

  test("are the notes without their octave", () => {
    expect(names()).toEqual(["E", "A"]);
    expect(new Whistle().getDroneNoteNames()).toEqual([]);
  });

  test("follow the transposition, in flats, past the octave and below it", () => {
    expect(names({ droneTranspose: 1 })).toEqual(["F", "Bb"]);
    expect(names({ droneTranspose: 3 })).toEqual(["G", "C"]);
    expect(names({ droneTranspose: -5 })).toEqual(["B", "E"]);
    expect(names({ droneTranspose: -12 })).toEqual(["E", "A"]);
  });

  test("do not leave out a disabled drone", () => {
    expect(names({ disabledDrones: [0] })).toEqual(["E", "A"]);
  });
});
