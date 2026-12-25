import _ from "lodash";
import Instrument, { DRONE_STEP_SECONDS, DRONE_NOTE_SECONDS, noteNameToPitch } from "folktabs-core/src/js/instruments/base";

export const possibleTunings = ["gCG"];

//The open strings of the tagelharpa, lowest first: G3, C4 and G4
export const OPEN_STRINGS = ["G3", "C4", "G4"];

//What the strings that are not being played do (see addDronesToSequence):
//  "others" the strings the melody is not on ring open, and stop while it is on them (the default)
//  "all"    all the strings ring open all the time, under the melody, like any other drone
//  "off"    no open strings
export const OPEN_STRING_MODES = ["others", "all", "off"];

//An open string rings only for as long as it is open for, but a gap this short is not heard as one
const MIN_OPEN_SECONDS = 0.08;

//The spans of the tune (in whole notes) in which a string is open: all of it but the spans in which it is
//played. When the rests are not to ring, only the spans in which some other string is played are left.
function getOpenSpans({played, heard, total}) {
  const merge = (spans) => _.sortBy(spans, 0).reduce((all, [from, to]) => {
    const last = _.last(all);
    if (last && from <= last[1] + 1e-6) last[1] = Math.max(last[1], to);
    else all.push([from, to]);
    return all;
  }, []);
  const invert = (spans) => {
    const gaps = [];
    let at = 0;
    merge(spans).forEach(([from, to]) => {
      if (from > at) gaps.push([at, from]);
      at = Math.max(at, to);
    });
    if (at < total) gaps.push([at, total]);
    return gaps;
  };
  const open = invert(played);
  if (!heard.length) return open;
  //only where some string has a note
  const sounding = merge(heard);
  return _.flatMap(open, ([from, to]) => sounding
    .map(([a, b]) => [Math.max(from, a), Math.min(to, b)])
    .filter(([a, b]) => b > a));
}

//The tagelharpa (talharpa, jouhikko): a bowed lyre with a single tuning, played here as the
//chromatic range G (55) to G (79), with no plug groups. All three strings are bowed at once, so
//the strings that are not playing the melody sound as open drones: these are the drones of this
//instrument, one for each string.
export default class Tagelharpa extends Instrument {
  constructor({
    dronesEnabled = OPEN_STRINGS,
    capabilities = {},
    openStringMode = "others",
    //which string plays a note that is also the open note of the next string up (C4 and G4): by default
    //it is played open, on the string that is tuned to it; false plays it stopped on the lower string,
    //as the note diagram shows it
    openNotesOnOwnString = true,
    //whether the open strings keep sounding through the rests of the tune
    openStringsRingInRests = true,
    ...options
  } = {}) {
    super({
      ...options,
      dronesEnabled,
      possibleTunings,
      capabilities: {
        pluggableGroups: false,
        drones: true,
        ...capabilities,
      },
    });
    this.openStringMode = OPEN_STRING_MODES.includes(openStringMode) ? openStringMode : "others";
    this.openNotesOnOwnString = !!openNotesOnOwnString;
    this.openStringsRingInRests = !!openStringsRingInRests;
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

  //The index of the string (0 is the lowest) that plays a pitch: the highest string whose open note is
  //at or below it (so the C is played open, on the C string), or below it when openNotesOnOwnString is
  //off (so the C is played on the G string, as in the note diagram). A pitch below every string is on the lowest.
  getStringOfPitch(pitch, openPitches = this.getOpenStringPitches()) {
    const own = this.openNotesOnOwnString;
    const index = _.findLastIndex(openPitches, (open) => (own ? open <= pitch : open < pitch));
    return Math.max(0, index);
  }

  //The pitches of the open strings, lowest first, whether or not a string is switched off
  getOpenStringPitches() {
    return this.getDroneNotes().map(noteNameToPitch);
  }

  //Adds the open strings to a flattened sequence (what abcjs's setUpAudio returns): see OPEN_STRING_MODES.
  //In the "others" mode each string rings from the moment the melody leaves it to the moment the melody
  //is back on it, so the melody, which is the notes of the sequence as it comes in, decides what is open.
  addDronesToSequence({sequence, secondsPerWholeNote, program = this.midiProgram}) {
    if (this.openStringMode === "all") return super.addDronesToSequence({sequence, secondsPerWholeNote, program});
    if (this.openStringMode === "off") return sequence;
    const drones = this.getDrones(); //the strings that are switched on
    const total = sequence?.totalDuration;
    if (!drones.length || !total || !(secondsPerWholeNote > 0)) return sequence;
    const openPitches = this.getOpenStringPitches();
    //when the melody is on each string: [start, end] pairs, in whole notes
    const played = openPitches.map(() => []);
    (sequence.tracks || []).forEach((track) => track.forEach((event) => {
      if (event.cmd !== "note" || !(event.duration > 0)) return;
      played[this.getStringOfPitch(event.pitch, openPitches)].push([event.start, event.start + event.duration]);
    }));
    //a note that has stopped leaves the string open, unless the tune is still playing another (a rest
    //is a gap in all of the strings)
    const heard = this.openStringsRingInRests ? [] : _.sortBy(_.flatten(played), 0);
    const step = DRONE_STEP_SECONDS / secondsPerWholeNote;
    const length = DRONE_NOTE_SECONDS / secondsPerWholeNote;
    const minOpen = MIN_OPEN_SECONDS / secondsPerWholeNote;
    drones.forEach(({index, pitch, volume}) => {
      const track = [{cmd: "program", channel: 0, instrument: program}];
      getOpenSpans({played: played[index], heard, total}).forEach(([from, to]) => {
        if (to - from < minOpen) return;
        //each note of the chain stops when the string is played, not a little after it
        for (let start = from; start < to; start += step) {
          track.push({
            cmd: "note",
            pitch,
            volume,
            start,
            duration: Math.min(length, to - start + 0.0001),
            gap: 0,
            instrument: program,
          });
        }
      });
      if (track.length > 1) sequence.tracks.push(track);
    });
    return sequence;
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
