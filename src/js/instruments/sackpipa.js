import _ from 'lodash';
import Instrument from "./base";

export const possibleTunings = ["E/A", "D/G", "C/F"];

//The säckpipa: a chanter in one of three tunings, whose holes can be plugged in two groups.
export default class Sackpipa extends Instrument {
  constructor({
    canPlayUnpluggedGroupsIndividually = false, //an advanced technique that we disable by default
    isFirstGroupPlugged = true,
    isSecondGroupPlugged = true,
    capabilities = {},
    ...options
  } = {}) {
    super({
      ...options,
      possibleTunings,
      capabilities: {
        //the holes can be plugged in two groups (fgp / sgp, and their buttons)
        pluggableGroups: true,
        //the drones (dronesEnabled in the config) sound with the chanter
        drones: true,
        ...capabilities,
      },
    });
    this.canPlayUnpluggedGroupsIndividually = canPlayUnpluggedGroupsIndividually;
    this.isFirstGroupPlugged = isFirstGroupPlugged;
    this.isSecondGroupPlugged = isSecondGroupPlugged;
    this.init();
  }

  //The two plugs, as the fgp and sgp parameters. The E/A chanter has only the first.
  getPlugSlots() {
    return [
      { index: 0, param: "fgp", plugged: this.isFirstGroupPlugged },
      { index: 1, param: "sgp", plugged: this.isSecondGroupPlugged },
    ];
  }

  getPlugs() {
    return this.tuningKey === "E/A" ? this.getPlugSlots().slice(0, 1) : this.getPlugSlots();
  }

  // eslint-disable-next-line class-methods-use-this
  getPlugOptions(index, plugged) {
    switch (index) {
      case 0: return { isFirstGroupPlugged: !!plugged };
      case 1: return { isSecondGroupPlugged: !!plugged };
      default: return {};
    }
  }

  getTuningKeyAbbr() {
    switch (this.tuningKey) {
      case "E/A":
      case "D/G":
      case "C/F":
        return super.getTuningKeyAbbr();
      default:
        return "invalidTuningKey";
    }
  }

  //The notes of the D/G and C/F chanters, less those that the plugs rule out. Each plug chooses
  //between two notes: `whenPlugged` is the note that is not played when it is plugged, and
  //`whenUnplugged` (a note, or one pitch of a note) the one that is not played when it is not.
  applyPlugs(notes, { first, second }) {
    const omit = (all, rule, plugged) => {
      if (plugged) return _.omit(all, [rule.whenPlugged]);
      if (this.canPlayUnpluggedGroupsIndividually) return all;
      if (typeof rule.whenUnplugged === "string") return _.omit(all, [rule.whenUnplugged]);
      const { note, pitch } = rule.whenUnplugged;
      return { ...all, [note]: [].concat(all[note]).filter((p) => p !== pitch) };
    };
    return omit(omit(notes, first, this.isFirstGroupPlugged), second, this.isSecondGroupPlugged);
  }

  getTuningNotes({tuningKey} = {}) {
    if (!tuningKey) tuningKey = this.tuningKey;
    let notes = {};
    switch (tuningKey) {
      case "E/A": {
              // D    E    ^F    G    ^G    A    B    C'   ^C'
              // D'   E'
        notes = {
          "D": [62, 74],
          "E": [64, 76],
          "Gb": 66,
          "G": 67,
          "Ab": 68,
          "A": 69,
          "B": 71,
          "C": 72,
          "Db": 73,
          //"D": 74,//Cannot have duplicate elements so we use the array above
          //"E": 76
        };
        //E/A Chromaticism reached with the addition of Eb (63), F (65), Bb(70), and Eb (76)
        //D, [Eb], E, [F], Gb, G, Ab, A, [Bb], B, C, Db, D, [Eb], E
        //62 63    64 65   66  67 68  69  70   71 72 73  74 75    76
        //notes = ["D", "E", "Gb", "G", "Ab", "A", "B", "C", "Db"];
        if (this.isFirstGroupPlugged) {
          notes = _.omit(notes, ["Db"]);
        }
        else if (!this.canPlayUnpluggedGroupsIndividually) {
          notes = _.omit(notes, ["C"]);
        }
        break;
      }
      case "D/G": {
        //      C      D   E    F    ^F    G    A    _B    =B
        //      C' ^C' D'
        notes = {
          "C": [60, 72],
          "D": [62, 74],
          "E": 64,
          "F": 65,
          "Gb": 66,
          "G": 67,
          "A": 69,
          "Bb": 70,
          "B": 71,
          "Db": 73,
        };
        // D/G Chromaticism reached with the addition of Db (61), Eb (63), Ab (68)
        //C, [Db], D, [Eb], E, F, Gb, G, [Ab], A, Bb, B, C, Db, D
        //60 61    62 63    64 65 66  67 68    69 70  71 72 73  74
        //notes = ["C", "D", "E", "F", "Gb", "G", "A", "Bb", "B", "Db"];
        //each plug picks one of two notes: plugged is Bb and the high C, unplugged is B and Db
        notes = this.applyPlugs(notes, {
          first: { whenPlugged: "B", whenUnplugged: "Bb" },
          second: { whenPlugged: "Db", whenUnplugged: { note: "C", pitch: 72 } },
        });
        break;
      }
      case "C/F": {
        notes = {
          "Bb": [58, 70],
          "C": [60, 72],
          "D": 62,
          "Eb": 63,
          "E": 64,
          "F": 65,
          "G": 67,
          "Ab": 68,
          "A": 69,
          //"Bb": 70,
          "B": 71
          //C": 72
        };
        // C/F Chromaticism reached with the addition of B (59), Db (61), Gb (66)
        // Bb, [B], C, [Db], D, Eb, E, F, [Gb], G, Ab, A, Bb, B, C
        // 58  59   60 61    62 63  64 65 66    67 68  69 70  71 72
        //      _B    C    D    _E   =E    F    G    _A    =A
        //      _B =B C'
        //
        //notes = ["Bb", "C", "D", "Eb", "E", "F", "G", "Ab", "A", "B"];
        //each plug picks one of two notes: plugged is Ab and Bb, unplugged is A and B
        notes = this.applyPlugs(notes, {
          first: { whenPlugged: "A", whenUnplugged: "Ab" },
          second: { whenPlugged: "B", whenUnplugged: { note: "Bb", pitch: 70 } },
        });
        break;
      }
    }
    return notes;
  }
}
