import Instrument, { possibleTunings } from "../../src/js/instruments/tagelharpa";
import { instrument as instrumentConfig } from "../../src/js/config/base";

const pitchToNoteName = require("../../src/js/abcjs/src/synth/pitch-to-note-name");

const make = (overrides = {}) => new Instrument({ ...instrumentConfig, pitchToNoteName, ...overrides });
const fakeSong = (pitches) => ({ getDistinctPitches: () => pitches });

describe("the tagelharpa", () => {
  test("has one tuning", () => {
    expect(possibleTunings).toEqual(["gCG"]);
    expect(make().tuningKey).toBe("gCG");
  });

  test("plays the chromatic range G (55) to G (79)", () => {
    const inst = make();
    const pitches = inst.getPlayableNotes({ pitchesOnly: true }).sort((a, b) => a - b);
    expect(pitches).toEqual(Array.from({ length: 25 }, (_, i) => 55 + i));
    expect(inst.pitchRange).toEqual({ min: 55, max: 79, total: 24 });
  });

  test("names every note", () => {
    const notes = make().getPlayableNotes({ notesOnly: true });
    expect(notes.sort()).toEqual(["A", "Ab", "B", "Bb", "C", "D", "Db", "E", "Eb", "F", "G", "Gb"]);
  });

  test("isPlayable follows the playable pitches", () => {
    const inst = make();
    expect(inst.isPlayable({ pitchIndex: 55 })).toBe(true);
    expect(inst.isPlayable({ pitchIndex: 79 })).toBe(true);
    expect(inst.isPlayable({ pitchIndex: 54 })).toBe(false);
    expect(inst.isPlayable({ pitchIndex: 80 })).toBe(false);
  });

  test("plays with the viola, and has no pluggable groups", () => {
    const inst = make();
    expect(inst.midiProgram).toBe(41);
    expect(inst.capabilities.pluggableGroups).toBe(false);
  });

  test("the css class suffix for the tuning", () => {
    expect(make().getTuningKeyAbbr()).toBe("gcg");
  });

  test("compatibility of a song against the tuning", () => {
    const { compatible, incompatible, unplayable } = make().getCompatiblePitches({ abcSong: fakeSong([55, 60, 54, 80]) });
    expect(compatible).toEqual([55, 60]);
    expect(incompatible).toEqual([54, 80]);
    expect(unplayable).toHaveLength(25 - 2);
  });

  test("extra notes of the config are added to the playable pitches", () => {
    const inst = make({ playableExtraNotes: { 0: { Gb: [81] } } });
    expect(inst.getPlayableNotes({ pitchesOnly: true })).toContain(81);
  });

  test("setting the only tuning is a no-op, an unknown tuning is ignored", () => {
    const inst = make();
    inst.setTuningKey("gCG");
    expect(inst.tuningKeyIndex).toBe(0);
    inst.setTuningKey("nope");
    expect(inst.tuningKey).toBe("gCG");
  });
});
