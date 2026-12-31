import _ from "lodash";
import fs from "fs";
import path from "path";
import Instrument, { possibleTunings, TUNINGS, getTuningAbbr, RELEASE_SECONDS, SCALE_TUNE_FILES } from "../../src/js/instruments/tagelharpa";
import { noteNameToPitch } from "folktabs-core/src/js/instruments/base";
import { instrument as instrumentConfig } from "../../src/js/config/base";

const pitchToNoteName = require("folktabs-core/src/js/abcjs/src/synth/pitch-to-note-name");

const make = (overrides = {}) => new Instrument({ ...instrumentConfig, pitchToNoteName, ...overrides });
const fakeSong = (pitches) => ({ getDistinctPitches: () => pitches });

describe("the tagelharpa", () => {
  test("starts in gCG, the first of its tunings", () => {
    expect(possibleTunings[0]).toBe("gCG");
    expect(make().tuningKey).toBe("gCG");
    expect(make().tuningKeyIndex).toBe(0);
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

  test("setting the tuning it is in is a no-op, an unknown tuning is ignored", () => {
    const inst = make();
    inst.setTuningKey("gCG");
    expect(inst.tuningKeyIndex).toBe(0);
    inst.setTuningKey("nope");
    expect(inst.tuningKey).toBe("gCG");
  });
});

describe("the tunings of the tagelharpa", () => {
  const scss = (file) => fs.readFileSync(path.join(__dirname, "../../src/scss", file), "utf8");
  const inTuning = (key) => make({ tuningKeyIndex: possibleTunings.indexOf(key) });

  test("are the ones of the list, with gCG first", () => {
    expect(possibleTunings).toEqual(["gCG", "DAD", "CGC", "BF#B", "BEB", "A#D#A#", "ADA", "G#C#G#"]);
  });

  test("tune the strings to the notes of their names", () => {
    expect(TUNINGS).toEqual({
      gCG: ["G3", "C4", "G4"],
      DAD: ["D3", "A3", "D4"],
      CGC: ["C3", "G3", "C4"],
      "BF#B": ["B2", "F#3", "B3"],
      BEB: ["B3", "E4", "B4"],
      "A#D#A#": ["A#3", "D#4", "A#4"],
      ADA: ["A3", "D4", "A4"],
      "G#C#G#": ["G#3", "C#4", "G#4"],
    });
  });

  test("the lowering and raising buttons go down and up in pitch, all the way round", () => {
    const lowest = possibleTunings.map((key) => make({ tuningKeyIndex: possibleTunings.indexOf(key) }))
      .map((inst) => _.min(inst.getPlayableNotes({ pitchesOnly: true })));
    //lowering goes to the next tuning (and from the last back to the first), so each is a lower one, but for the one wrap
    const steps = lowest.map((pitch, i) => lowest[(i + 1) % lowest.length] - pitch);
    expect(steps.filter((step) => step > 0)).toHaveLength(1);
    expect(steps.reduce((sum, step) => sum + step, 0)).toBe(0);
  });

  test.each(possibleTunings)("%s plays the chromatic range from its lowest string to an octave above its highest", (key) => {
    const inst = inTuning(key);
    const [low, , high] = TUNINGS[key].map(noteNameToPitch);
    const pitches = inst.getPlayableNotes({ pitchesOnly: true }).sort((a, b) => a - b);
    expect(inst.tuningKey).toBe(key);
    expect(pitches).toEqual(_.range(low, high + 13));
    expect(inst.pitchRange).toEqual({ min: low, max: high + 12, total: high + 12 - low });
    expect(inst.getPlayableNotes({ notesOnly: true })).toHaveLength(12);
  });

  test.each(possibleTunings)("%s has the open strings of its tuning as its drones", (key) => {
    const inst = inTuning(key);
    expect(inst.getDroneNotes()).toEqual(TUNINGS[key]);
    expect(inst.getDrones().map(({ name }) => name)).toEqual(TUNINGS[key]);
  });

  test("the tunings share no css class, and each has a style in the note diagram and the scrolling notes", () => {
    const abbrs = possibleTunings.map(getTuningAbbr);
    expect(_.uniq(abbrs)).toHaveLength(possibleTunings.length);
    possibleTunings.forEach((key) => {
      const abbr = getTuningAbbr(key);
      expect(inTuning(key).getTuningKeyAbbr()).toBe(abbr);
      expect(abbr).toMatch(/^[a-z]+$/);
      expect(scss("app.scss")).toMatch(new RegExp(`\\.playable_tuning-${abbr} \\{`));
      expect(scss("scrollingnotes.scss")).toMatch(new RegExp(`\\.scrolling_notes-playable_tuning-${abbr} \\{`));
    });
    expect(getTuningAbbr("BF#B")).toBe("bfsb");
    expect(getTuningAbbr("nope")).toBeUndefined();
    expect(inTuning("gCG").getTuningKeyAbbr()).toBe("gcg");
  });

  test("a tuning is a note moved from another: the shifted ones are gCG up by semitones", () => {
    const shifts = { "G#C#G#": 1, ADA: 2, "A#D#A#": 3, BEB: 4 };
    _.forEach(shifts, (shift, key) => {
      const pitches = _.flatten(_.values(inTuning(key).getTuningNotes())).sort((a, b) => a - b);
      expect(pitches).toEqual(_.range(55 + shift, 80 + shift));
    });
  });

  test("a tune that does not fit one tuning is incompatible there, and fits the next", () => {
    const song = fakeSong([52, 60, 76]);
    expect(inTuning("gCG").getCompatiblePitches({ abcSong: song }).incompatible).toEqual([52]);
    expect(inTuning("CGC").getCompatiblePitches({ abcSong: song }).incompatible).toEqual([76]);
    expect(inTuning("DAD").getCompatiblePitches({ abcSong: song }).incompatible).toEqual([76]);
    expect(inTuning("BF#B").getCompatiblePitches({ abcSong: song }).incompatible).toEqual([76]);
  });

  test("switching tuning moves the range and the drones", () => {
    const inst = make();
    inst.setTuningKey("DAD");
    expect(inst.tuningKeyIndex).toBe(1);
    expect(inst.pitchRange).toEqual({ min: 50, max: 74, total: 24 });
    expect(inst.getDroneNoteNames()).toEqual(["D", "A", "D"]);
    expect(inst.isPlayable({ pitchIndex: 50 })).toBe(true);
    expect(inst.isPlayable({ pitchIndex: 75 })).toBe(false);
    inst.setTuningKey("G#C#G#");
    expect(inst.pitchRange).toEqual({ min: 56, max: 80, total: 24 });
    expect(inst.getDroneNoteNames()).toEqual(["Ab", "Db", "Ab"]);
  });

  test("a note is on the string below it, wherever the strings are", () => {
    const inst = inTuning("DAD"); //D3 (50), A3 (57), D4 (62)
    const strings = [50, 56, 57, 58, 62, 63, 74].map((pitch) => inst.getStringOfPitch(pitch));
    //open notes on their own strings by default
    expect(strings).toEqual([0, 0, 1, 1, 2, 2, 2]);
    inst.openNotesOnOwnString = false;
    expect(inst.getStringOfPitch(57)).toBe(0);
    expect(inst.getStringOfPitch(62)).toBe(1);
  });
});

describe("the open strings of the tagelharpa", () => {
  //a sequence as abcjs makes it: notes in whole notes, here with 2 seconds to a whole note
  const note = (pitch, start, duration) => ({ cmd: "note", pitch, start, duration, volume: 100, instrument: 41 });
  const sequenceOf = (notes, totalDuration) => ({ totalDuration, tracks: [[{ cmd: "program", channel: 0, instrument: 41 }, ...notes]] });
  const openNotes = (sequence) => sequence.tracks.slice(1).map((track) => track.filter(({ cmd }) => cmd === "note"));
  const add = (inst, notes, totalDuration) => inst.addDronesToSequence({ sequence: sequenceOf(notes, totalDuration), secondsPerWholeNote: 2, program: 41 });
  const spans = (inst, notes, totalDuration) => {
    const sequence = add(inst, notes, totalDuration);
    //one track for each string that rings: the pitch tells which
    return Object.fromEntries(sequence.tracks.slice(1).map((track) => {
      const sounding = track.filter(({ cmd }) => cmd === "note");
      return [sounding[0].pitch, [sounding[0].start, _.last(sounding).start + _.last(sounding).duration]];
    }));
  };

  test("it has a drone for each string, switched on", () => {
    const inst = make();
    expect(inst.capabilities.drones).toBe(true);
    expect(inst.getDroneNotes()).toEqual(["G3", "C4", "G4"]);
    expect(inst.getDrones().map(({ pitch }) => pitch)).toEqual([55, 60, 67]);
    expect(inst.openStringMode).toBe("others");
  });

  test("its notes fade out quickly, as a bowed string's run into each other", () => {
    expect(make().releaseSeconds).toBe(RELEASE_SECONDS);
    expect(RELEASE_SECONDS).toBeLessThan(0.3);
  });

  test("the open notes are played open, on their own strings", () => {
    const inst = make();
    const strings = [55, 56, 60, 61, 67, 68, 79].map((pitch) => inst.getStringOfPitch(pitch));
    expect(strings).toEqual([0, 0, 1, 1, 2, 2, 2]);
  });

  test("without openNotesOnOwnString a note is on the string below the next open note, as in the note diagram", () => {
    const inst = make({ openNotesOnOwnString: false });
    const strings = [55, 56, 60, 61, 67, 68, 79].map((pitch) => inst.getStringOfPitch(pitch));
    expect(strings).toEqual([0, 0, 0, 1, 1, 2, 2]);
  });

  test("the strings the melody is not on ring, and the one it is on does not", () => {
    //a note on the lowest string for the first whole note: only the other two ring, all of the tune
    const rings = spans(make(), [note(57, 0, 1)], 1);
    expect(Object.keys(rings).map(Number)).toEqual([60, 67]);
    expect(rings[60][0]).toBe(0);
    expect(rings[60][1]).toBeCloseTo(1, 3);
  });

  test("a string rings again once the melody has left it", () => {
    //the second string (the D) for the first of two whole notes, then the third (an A)
    const inst = make();
    const sequence = add(inst, [note(62, 0, 1), note(69, 1, 1)], 2);
    const byString = Object.fromEntries(openNotes(sequence).map((notes) => [notes[0].pitch, notes]));
    expect(byString[55][0].start).toBe(0);
    //the C string is played in the first whole note, and rings in the second
    expect(byString[60][0].start).toBe(1);
    //the G string rings in the first whole note and stops when it is played
    expect(_.last(byString[67]).start + _.last(byString[67]).duration).toBeCloseTo(1, 3);
    expect(byString[67]).toHaveLength(1);
  });

  test("the notes of a chain stop when the string is played", () => {
    const inst = make();
    //4 seconds of open string until the melody comes in at 4 seconds (2 whole notes at 2 seconds each)
    const sequence = add(inst, [note(57, 0, 0.5), note(69, 2, 1)], 3);
    const high = openNotes(sequence).find((notes) => notes[0].pitch === 67);
    const end = _.last(high).start + _.last(high).duration;
    expect(end).toBeCloseTo(2, 3);
    expect(high.length).toBeGreaterThan(1);
  });

  test("a gap too short to hear is left out", () => {
    const inst = make();
    //the third string is left for 0.03 seconds, between two notes on it
    const sequence = add(inst, [note(69, 0, 1), note(69, 1.015, 1)], 2.015);
    expect(openNotes(sequence).find((notes) => notes[0].pitch === 67)).toBeUndefined();
  });

  test("the strings ring in the rests unless told not to", () => {
    const rests = [note(57, 0, 0.5), note(57, 1.5, 0.5)];
    const ringing = spans(make(), rests, 2);
    expect(ringing[67][0]).toBe(0);
    expect(ringing[67][1]).toBeCloseTo(2, 3);
    const quiet = spans(make({ openStringsRingInRests: false }), rests, 2);
    const high = openNotes(add(make({ openStringsRingInRests: false }), rests, 2)).find((notes) => notes[0].pitch === 67);
    //it rings for the two notes, and not between them
    expect(quiet[67][0]).toBe(0);
    expect(high.map(({ start, duration }) => [start, start + duration].map((t) => +t.toFixed(3)))).toEqual([[0, 0.5], [1.5, 2]]);
  });

  test("a string that is switched off does not ring", () => {
    const sequence = add(make({ disabledDrones: [1] }), [note(57, 0, 1)], 1);
    expect(openNotes(sequence).map((notes) => notes[0].pitch)).toEqual([67]);
  });

  test("with the drones off there is nothing added", () => {
    const sequence = add(make({ dronesOn: false }), [note(57, 0, 1)], 1);
    expect(sequence.tracks).toHaveLength(1);
  });

  test("the mode off adds nothing, and the mode all rings every string all of the tune", () => {
    expect(add(make({ openStringMode: "off" }), [note(57, 0, 1)], 1).tracks).toHaveLength(1);
    const all = add(make({ openStringMode: "all" }), [note(57, 0, 1)], 1);
    expect(all.tracks.slice(1).map((track) => track[1].pitch)).toEqual([55, 60, 67]);
  });

  test("an unknown mode is the default", () => {
    expect(make({ openStringMode: "nonsense" }).openStringMode).toBe("others");
  });
});

describe("the scale of each tuning", () => {
  const abcjs = require("folktabs-core/src/js/abcjs");

  const dir = path.join(__dirname, "../../src/abc/Tuning_Scales");
  const pitchesOf = (file) => {
    const abc = fs.readFileSync(path.join(dir, file), "utf8");
    const tune = abcjs.renderAbcHeadless("*", abc, {})[0];
    const sequence = tune.setUpAudio({ qpm: 100, defaultQpm: 100, voicesOff: true });
    return { abc, pitches: sequence.tracks.flat().filter((event) => event.cmd === "note").map((event) => event.pitch) };
  };

  test("every tuning has a scale tune, and each is its own", () => {
    expect(Object.keys(SCALE_TUNE_FILES)).toEqual(possibleTunings);
    expect(_.uniq(Object.values(SCALE_TUNE_FILES))).toHaveLength(possibleTunings.length);
  });

  test("the instrument names the scale of the tuning it is in, or of the one it is asked for", () => {
    const instrument = make();
    expect(instrument.getScaleTuneFile()).toBe(SCALE_TUNE_FILES.gCG);
    expect(instrument.getScaleTuneFile({ tuningKey: "DAD" })).toBe(SCALE_TUNE_FILES.DAD);
    expect(instrument.getScaleTuneFile({ tuningKey: "nonsense" })).toBeUndefined();
    instrument.setTuningKey("CGC");
    expect(instrument.getScaleTuneFile({ tuningKey: instrument.tuningKey })).toBe(SCALE_TUNE_FILES.CGC);
  });

  test("the scale tunes are in a folder of their own", () => {
    const files = fs.readdirSync(dir);
    Object.values(SCALE_TUNE_FILES).forEach((file) => expect(files).toContain(file));
  });

  test.each(possibleTunings.map((key, index) => [key, index]))("%s: its scale is for that tuning, from its lowest note to its highest and back", (key, index) => {
    const instrument = make({ tuningKeyIndex: index });
    const { abc, pitches } = pitchesOf(SCALE_TUNE_FILES[key]);
    expect(abc).toContain(`tuning=${index}`);
    const { min, max } = instrument.pitchRange;
    expect(_.min(pitches)).toBe(min);
    expect(_.max(pitches)).toBe(max);
    //every note of the range, up and then back down
    expect(pitches).toEqual([..._.range(min, max + 1), ..._.range(max - 1, min - 1, -1)]);
  });
});

