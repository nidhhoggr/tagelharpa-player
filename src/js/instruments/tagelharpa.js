import Instrument from "./base";

export const possibleTunings = ["gCG"];

//The tagelharpa (talharpa, jouhikko): a bowed lyre with a single tuning, played here as the
//chromatic range G (55) to G (79), with no plug groups.
export default class Tagelharpa extends Instrument {
  constructor({ capabilities = {}, ...options } = {}) {
    super({
      ...options,
      possibleTunings,
      capabilities: {
        pluggableGroups: false,
        ...capabilities,
      },
    });
    this.init();
  }

  getTuningKeyAbbr() {
    switch (this.tuningKey) {
      case "gCG":
        return super.getTuningKeyAbbr();
      default:
        return "invalidTuningKey";
    }
  }

  getTuningNotes({tuningKey} = {}) {
    if (!tuningKey) tuningKey = this.tuningKey;
    let notes = {};
    switch (tuningKey) {
      case "gCG": {
        // 0 |  1  |  2  |  3  |  4  |  5  |  6  |  7  |  8  |  9  |  10 |  11 |  12 |
        // G    Ab    A     Bb    B     C
        // C    Db    D     Eb    E     F     Gb    G
        // G    Ab    A     Bb    B     C     Db    D     Eb    E     F     Gb    G
        //
        // 0 |  1  |  2  |  3  |  4  |  5  |  6  |  7  |  8  |  9  |  10 |  11 |  12 |
        // 55   56    57    58    59    60
        // 60   61    62    63    64    65    66    67
        // 67   68    69    70    71    72    73    74    75    76    77    78    79
        notes = {
          "G": [55, 67, 79],
          "Ab": [56, 68],
          "A": [57, 69],
          "Bb": [58, 70],
          "B": [59, 71],
          "C": [60, 72],
          "Db": [61, 73],
          "D": [62, 74],
          "Eb": [63, 75],
          "E": [64, 76],
          "F": [65, 77],
          "Gb": [66, 78]
        };
        break;
      }
      default:
        break;
    }
    return notes;
  }
}
