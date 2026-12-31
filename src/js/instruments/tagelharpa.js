import _ from "lodash";
import Instrument, { DRONE_STEP_SECONDS, DRONE_NOTE_SECONDS, noteNameToPitch } from "folktabs-core/src/js/instruments/base";

//The tunings, by name, with the notes the three strings are tuned to, lowest first. Their order is the order
//the tuning buttons go through them: Lower goes to the next one, Raise to the one before, both wrapping
//around, so they run from the default (gCG, the first, which songs and urls count from) down in pitch,
//and then on from the highest, which is where lowering the lowest lands.
//  gCG, DAD, CGC and BF#B are G, D, C and B tuned a fourth and a fifth: from G the strings go up a fourth
//  and then a fifth, from the others a fifth and then a fourth
//  G#C#G#, ADA, A#D#A# and BEB are gCG moved up by one to four semitones
export const TUNINGS = {
  gCG: ["G3", "C4", "G4"],
  DAD: ["D3", "A3", "D4"],
  CGC: ["C3", "G3", "C4"],
  "BF#B": ["B2", "F#3", "B3"],
  BEB: ["B3", "E4", "B4"],
  "A#D#A#": ["A#3", "D#4", "A#4"],
  ADA: ["A3", "D4", "A4"],
  "G#C#G#": ["G#3", "C#4", "G#4"],
};
export const possibleTunings = Object.keys(TUNINGS);

//The name of a tuning as a css class suffix ("BF#B" is "bfsb"): the note diagram and the scrolling notes
//have a style for each, in app.scss and scrollingnotes.scss
export const getTuningAbbr = (tuningKey) => (TUNINGS[tuningKey] ? tuningKey.toLowerCase().replace(/#/g, "s") : undefined);

//The song that plays the scale of each tuning (src/abc/Tuning_Scales): a chromatic scale from its lowest string up an
//octave above its highest and back, which the "?" next to the tuning opens
export const SCALE_TUNE_FILES = {
  gCG: "01-gCG-Scale.abc",
  DAD: "02-DAD-Scale.abc",
  CGC: "03-CGC-Scale.abc",
  "BF#B": "04-BFsB-Scale.abc",
  BEB: "05-BEB-Scale.abc",
  "A#D#A#": "06-AsDsAs-Scale.abc",
  ADA: "07-ADA-Scale.abc",
  "G#C#G#": "08-GsCsGs-Scale.abc",
};

//The names the notes of a tuning are given, with a flat for a black key
const NOTE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

//The open strings of each tuning, by tuning index, as the drones of an instrument are given
const openStringsByTuning = _.fromPairs(possibleTunings.map((key, index) => [index, TUNINGS[key]]));

//What the strings that are not being played do (see addDronesToSequence):
//  "others" the strings the melody is not on ring open, and stop while it is on them (the default)
//  "all"    all the strings ring open all the time, under the melody, like any other drone
//  "off"    no open strings
export const OPEN_STRING_MODES = ["others", "all", "off"];

//How long a note takes to fade out when its time is up (abcjs lets it ring for 0.3 seconds)
export const RELEASE_SECONDS = 0.08;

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

//The tagelharpa (talharpa, jouhikko): a bowed lyre, played here as the chromatic range from its
//lowest open string up an octave above its highest (G3 to G5 when it is tuned gCG), with no plug
//groups. All three strings are bowed at once, so the strings that are not playing the melody sound
//as open drones: these are the drones of this instrument, one for each string.
export default class Tagelharpa extends Instrument {
  constructor({
    dronesEnabled = openStringsByTuning,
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
    //a bowed string's notes run into each other: they fade out quickly, not as abcjs's (0.3 seconds) lets them ring
    this.releaseSeconds = RELEASE_SECONDS;
    this.openStringMode = OPEN_STRING_MODES.includes(openStringMode) ? openStringMode : "others";
    this.openNotesOnOwnString = !!openNotesOnOwnString;
    this.openStringsRingInRests = !!openStringsRingInRests;
    this.init();
  }

  getTuningKeyAbbr() {
    return getTuningAbbr(this.tuningKey) || "invalidTuningKey";
  }

  //The song that plays the scale of the tuning (default: the one the instrument is in)
  getScaleTuneFile({tuningKey = this.tuningKey} = {}) {
    return SCALE_TUNE_FILES[tuningKey];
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

  //The notes of a tuning: every semitone from its lowest string to an octave above its highest, named
  //with flats and with each pitch it has in that range ({"G": [55, 67, 79], "Ab": [56, 68], ...})
  getTuningNotes({tuningKey} = {}) {
    if (!tuningKey) tuningKey = this.tuningKey;
    const strings = TUNINGS[tuningKey];
    if (!strings) return {};
    const pitches = strings.map(noteNameToPitch);
    const notes = {};
    _.range(_.min(pitches), _.max(pitches) + 13).forEach((pitch) => {
      const name = NOTE_NAMES[pitch % 12];
      notes[name] = [...(notes[name] || []), pitch];
    });
    return notes;
  }
}
