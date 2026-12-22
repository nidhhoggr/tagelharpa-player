// The sackpipa's instrument config, as the sackpipa player has it. The sackpipa tests use this one (not
// the app's config, which is the Great Highland Bagpipe's) because they test the sackpipa instrument.
const instrument = {
  tuningKey: "E/A",
  midiProgram: 109, //the bagpipe
  //the notes of the drones, by tuning index: the E/A, D/G and C/F chanters' two drones
  dronesEnabled: {
    0: ["E4", "A3"],
    1: ["D4", "G3"],
    2: ["C4", "F3"],
  },
  dronesOn: true, //the drones sound with the chanter
  isFirstGroupPlugged: true, //on all chnaters the high d note on the E/A tuning
  isSecondGroupPlugged: false, //only on D/G and C/F tunings
  dronesSynth: null, //should be an instance of the instrumentDroneSynth above,
  playableExtraNotes: {
    0: {//for the E/A tuning
      "F": [77], //[65, 77],
      //"Db": [63, 75],
      //"Bb": [70]
    },
  },
  playableExtraNotesOptions: {
    0: {
      "61": {
        "note_name": "Db",
        "description": "This is possible on chanter with two holes in the bottom pinky scallop, both of which need covered to play D.",
      },
      "63": {
        "note_name": "Eb",
        "description": "Half cover the first bottom scallop with your pinky (E).",
      },
      "65": {
        "note_name": "F",
        "description": "Half cover the second bottom scallop with your pinky (Gb).",
      },
      "70": {
        "note_name": "Bb",
        "description": "Half cover the top ring finger scallop when playing A.",
      },
      "75": {
        "note_name": "Eb",
        "description": "Half cover the top thump scallop with your thumb (E).",
      },
      "77": {
        "note_name": "F",
        "description": "Squeeze the bag on high E."
      }
    },
  }
};

export default instrument;
