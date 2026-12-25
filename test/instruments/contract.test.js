import Sackpipa from "folktabs-core/src/js/instruments/sackpipa";
import Tagelharpa from "../../src/js/instruments/tagelharpa";
import Instrument from "folktabs-core/src/js/instruments/base";
import FakeInstrument from "folktabs-core/test/support/fakeInstrument";
import instrumentConfig from "../support/sackpipaConfig";
import { instrument as tagelharpaConfig } from "../../src/js/config/base";

const pitchToNoteName = require("folktabs-core/src/js/abcjs/src/synth/pitch-to-note-name");

// What the player and songs rely on from any instrument. Every implementation has to pass this, so a
// new one (the tagelharpa, the Great Highland Bagpipe) can be checked against it.
class Whistle extends Instrument {
  constructor() { super({ possibleTunings: ["D", "C"], pitchToNoteName, midiProgram: 72 }); this.init(); }
  getTuningNotes({ tuningKey }) { return tuningKey === "D" ? { D: 62, E: 64 } : { C: 60, D: 62 }; }
}

const implementations = {
  "the sackpipa": () => new Sackpipa({ ...instrumentConfig, pitchToNoteName }),
  "the tagelharpa": () => new Tagelharpa({ ...tagelharpaConfig, pitchToNoteName }),
  "a minimal subclass of the base": () => new Whistle(),
  "the fake instrument used in the player tests": () => new FakeInstrument(),
};

describe.each(Object.entries(implementations))("%s is an instrument", (_name, make) => {
  test("lists its tunings, and is in one of them", () => {
    const inst = make();
    expect(Array.isArray(inst.possibleTunings)).toBe(true);
    expect(inst.possibleTunings.length).toBeGreaterThan(0);
    expect(inst.possibleTunings).toContain(inst.tuningKey);
  });

  test("has a MIDI program (a number) or none", () => {
    const { midiProgram } = make();
    expect(midiProgram === undefined || Number.isInteger(midiProgram)).toBe(true);
  });

  test("says what it can do", () => {
    const { capabilities } = make();
    expect(typeof capabilities).toBe("object");
    expect(typeof capabilities.pluggableGroups).toBe("boolean");
  });

  test("answers the questions the player asks", () => {
    const inst = make();
    ["isPlayable", "getPeno", "getTuningKeyAbbr", "getTuningKeyByIndex", "setTuningKey",
      "getCompatiblePitches", "getCompatibleNotes", "getPlugSlots", "getPlugs", "getPlugOptions"].forEach((method) => {
      expect(typeof inst[method]).toBe("function");
    });
    expect(typeof inst.isPlayable({ pitchIndex: 62 })).toBe("boolean");
    expect(typeof inst.getTuningKeyAbbr()).toBe("string");
    expect(inst.getTuningKeyByIndex(0)).toBe(inst.possibleTunings[0]);
  });

  test("gives a song's compatibility as lists of pitches", () => {
    const inst = make();
    const result = inst.getCompatiblePitches({ abcSong: { getDistinctPitches: () => [62, 63] } });
    ["compatible", "incompatible", "unplayable", "_incompatible"].forEach((key) => {
      expect(Array.isArray(result[key])).toBe(true);
    });
  });

  test("can be set to each of its tunings", () => {
    const inst = make();
    inst.possibleTunings.forEach((tuning) => {
      inst.setTuningKey(tuning);
      expect(inst.tuningKey).toBe(tuning);
    });
  });
});

describe("instruments that are built on the base", () => {
  test.each(["the sackpipa", "the tagelharpa", "a minimal subclass of the base"])("%s also has a pitch range and the extra-notes lookup", (name) => {
    const inst = implementations[name]();
    expect(inst.pitchRange.min).toBeLessThanOrEqual(inst.pitchRange.max);
    expect(inst.getPeno({ pitchIndex: 1 })).toBeUndefined();
  });
});
