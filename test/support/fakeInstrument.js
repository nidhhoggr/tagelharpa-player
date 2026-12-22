// A stand-in instrument that is not the sackpipa: a single tuning, nothing pluggable, its own
// sound, and playable pitches that are not one continuous range. It deliberately has no
// isPitchInRange, so a test fails if the player or a song asks the instrument that instead of
// the questions the instrument is meant to answer.
export const PLAYABLE = [60, 62, 64, 65, 67, 69, 71];

export default class FakeInstrument {
  constructor({ midiProgram = 71 } = {}) {
    this.possibleTunings = ["Solo"];
    this.tuningKey = "Solo";
    this.tuningKeyIndex = 0;
    this.midiProgram = midiProgram;
    this.capabilities = { pluggableGroups: false };
  }
  isPlayable({ pitchIndex }) { return PLAYABLE.includes(pitchIndex); }
  setTuningKey() {}
  getTuningKeyAbbr() { return "solo"; }
  getTuningKeyByIndex() { return "Solo"; }
  getPeno() {}
  getPlugSlots() { return []; }
  getPlugs() { return []; }
  getPlugOptions() { return {}; }
  getCompatiblePitches() { return { compatible: [], incompatible: [], unplayable: [], _incompatible: [] }; }
  getCompatibleNotes() { return { compatible: [], incompatible: [], unplayable: [], _incompatible: [] }; }
}
