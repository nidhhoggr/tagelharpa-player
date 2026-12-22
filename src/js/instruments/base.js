import _ from "lodash";
import utils from "../utils";

const { isNumber } = utils({from: "instrument"});

//A drone is a chain of notes: the soundfont's samples last about 2.4 seconds, so each is started
//again every DRONE_STEP_SECONDS and lasts a little longer, so that they overlap
export const DRONE_STEP_SECONDS = 2;
export const DRONE_NOTE_SECONDS = 2.3;
export const DRONE_VOLUME = 60; //of 127
export const DRONE_TRANSPOSE_LIMIT = 12; //semitones up or down

//The drones disabled, as a number with a bit for each (drone 1 is 1, drone 2 is 2), for the url
export const disabledDronesToMask = (disabled = []) => _.uniq(disabled).reduce((mask, index) => mask + 2 ** index, 0);
export const maskToDisabledDrones = (mask) => _.range(0, 8).filter((index) => Math.floor(mask / 2 ** index) % 2 === 1);

const PITCH_CLASS_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const NOTE_SEMITONES = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};

//The pitch (MIDI number) of a note named as abcjs names them: "E4" is 64 and "A3" is 57 (C4 is 60).
//Accepts a sharp or flat after the letter ("F#4", "Bb3"). Returns undefined for anything else.
export function noteNameToPitch(name) {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(_.trim(name));
  if (!match) return undefined;
  const [, letter, accidental, octave] = match;
  return 12 * (Number(octave) + 1) + NOTE_SEMITONES[letter] + (accidental === "#" ? 1 : 0) - (accidental === "b" ? 1 : 0);
}

//The interface the player and songs use to talk to an instrument, and the behavior every
//instrument shares. An instrument is a subclass that supplies the tunings and the notes of each:
//
//  possibleTunings        the tuning names, passed to the constructor. A song's `tuning=N` is an index into them
//  getTuningNotes({tuningKey})
//                         the notes the instrument plays in a tuning, as { noteName: pitch | [pitches] }.
//                         The one method a subclass must write (it may depend on instrument state, like
//                         the sackpipa's plugged groups)
//  isPlayable({pitchIndex})   whether the instrument can play a pitch (override if the playable pitches
//                         are not one continuous range)
//  midiProgram            the General MIDI program the player plays it with
//  capabilities           what the player should offer, e.g. { pluggableGroups: true, drones: true }
//  dronesEnabled          the notes of the drones, by tuning index ({0: ["E4", "A3"], 1: [...]}), or one
//                         list for every tuning; getDrones() and addDronesToSequence() play them
//  getTuningKeyAbbr()     the tuning's name as a css class suffix
//
//and these, which this class provides: tuning switching (setTuningKey, getTuningKeyByIndex,
//getTuningKeyIndex), the pitch range, extra notes per tuning (getPeno), and song compatibility
//(getCompatiblePitches, getCompatibleNotes).
//
//A subclass sets its own fields first, and ends its constructor with this.init().
export default class Instrument {
  constructor({
    possibleTunings,
    tuningKeyIndex = 0, //the index of the tuning, E/A, D/G, ...
    dronesSynth, //an instance of CreateSynth that plays the drone
    playableExtraNotes = {}, //notes the instrument can play beyond its tuning, by tuning index
    playableExtraNotesOptions = {}, //descriptions of how to play them, by tuning index
    dronesEnabled = [], //the notes of the drones, by tuning index, or an array for every tuning; ABC pitches ("E4")
    dronesOn = true, //whether the drones sound
    droneTranspose = 0, //semitones the drones are moved up (or down, when negative)
    disabledDrones = [], //the indexes of the drones that do not sound (0 is the first of the tuning's drones)
    extraDroneOn = false, //whether the extra drone sounds: one more drone, off unless it is asked for
    extraDroneMuted = false, //the extra drone is on, but silent
    extraDroneTranspose = 0, //semitones the extra drone is moved up or down, on its own, apart from droneTranspose
    pitchToNoteName, //utility function to do what it says
    midiProgram, //the General MIDI program (sound) the player plays this instrument with
    capabilities = {}, //what the instrument can do, so the player offers only that
  } = {}) {
    if (!_.isArray(possibleTunings) || possibleTunings.length === 0) {
      throw new Error("An instrument needs at least one tuning");
    }
    this.dronesSynth = dronesSynth;
    this.possibleTunings = [...possibleTunings];
    //both are keyed by tuning index; the ones for the current tuning are in
    //playableExtraNotes / playableExtraNotesOptions (see loadExtraNotes)
    this.playableExtraNotesByTuning = playableExtraNotes;
    this.playableExtraNotesOptionsByTuning = playableExtraNotesOptions;
    this.dronesEnabled = dronesEnabled;
    this.dronesOn = dronesOn;
    this.droneTranspose = _.clamp(isNumber(droneTranspose) ? Math.round(droneTranspose) : 0, -DRONE_TRANSPOSE_LIMIT, DRONE_TRANSPOSE_LIMIT);
    this.disabledDrones = [...disabledDrones];
    this.extraDroneOn = !!extraDroneOn;
    this.extraDroneMuted = !!extraDroneMuted;
    this.extraDroneTranspose = _.clamp(isNumber(extraDroneTranspose) ? Math.round(extraDroneTranspose) : 0, -DRONE_TRANSPOSE_LIMIT, DRONE_TRANSPOSE_LIMIT);
    this.tuningKeyIndex = tuningKeyIndex;
    this.tuningKey = this.possibleTunings[tuningKeyIndex];
    this.pitchToNoteName = pitchToNoteName;
    this.midiProgram = midiProgram;
    this.capabilities = {
      pluggableGroups: false,
      ...capabilities,
    };
  }

  //The plugs of an instrument, for the player's Plugs controls. An instrument without any
  //has nothing to write. A slot is { index, param, plugged }: `param` is the name of the URL and
  //song parameter that carries whether it is plugged (so that links keep working).
  // eslint-disable-next-line class-methods-use-this
  getPlugSlots() {
    return [];
  }

  //The slots that can be toggled now; the tuning can decide which ones apply
  getPlugs() {
    return this.getPlugSlots();
  }

  //The instrument options that plug (or unplug) the slot at `index`
  // eslint-disable-next-line class-methods-use-this
  getPlugOptions(index, plugged) {
    return {};
  }

  //for the end of a subclass's constructor, once its fields are set
  init() {
    this.loadExtraNotes();
    this.setPitchRange();
  }

  //The notes of a tuning, to be written by the subclass: { noteName: pitch | [pitches] }
  getTuningNotes({tuningKey} = {}) {
    throw new Error(`${this.constructor.name} must implement getTuningNotes`);
  }

  //The extra notes an instrument can play depend on the tuning (the E/A chanter's squeezed high F
  //is not available on D/G or C/F), so switching tunings has to switch them too.
  loadExtraNotes() {
    this.playableExtraNotes = this.playableExtraNotesByTuning[this.tuningKeyIndex];
    this.playableExtraNotesOptions = this.playableExtraNotesOptionsByTuning[this.tuningKeyIndex];
  }

  //The note names of the drones of the current tuning
  getDroneNotes() {
    const notes = _.isArray(this.dronesEnabled) ? this.dronesEnabled : this.dronesEnabled?.[this.tuningKeyIndex];
    return _.isArray(notes) ? notes : [];
  }

  //The note the extra drone starts on: the lowest of the tuning's drones (the bass drone), before it is moved
  getExtraDroneBaseNote() {
    return _.minBy(this.getDroneNotes().filter((note) => isNumber(noteNameToPitch(note))), noteNameToPitch);
  }

  //The drones of the current tuning, as { index, name, note, pitch, volume }, moved by droneTranspose.
  //Empty when they are off; a disabled drone is left out. The extra drone, when it is on, comes last (with
  //extra: true), moved by extraDroneTranspose alone: it does not follow droneTranspose, or the other drones' switches.
  getDrones() {
    const drones = !this.dronesOn ? [] : this.getDroneNotes()
      .map((note, index) => ({index, name: note, note, pitch: noteNameToPitch(note), volume: DRONE_VOLUME}))
      .filter(({pitch}) => isNumber(pitch))
      .filter(({index}) => !this.disabledDrones.includes(index))
      .map((drone) => ({...drone, pitch: drone.pitch + this.droneTranspose}));
    const extraNote = this.getExtraDroneBaseNote();
    if (this.extraDroneOn && !this.extraDroneMuted && extraNote) {
      drones.push({
        index: this.getDroneCount(),
        name: extraNote,
        note: extraNote,
        pitch: noteNameToPitch(extraNote) + this.extraDroneTranspose,
        volume: DRONE_VOLUME,
        extra: true,
      });
    }
    return drones;
  }

  //The name of the note the extra drone sounds, moved by extraDroneTranspose, without its octave ("A")
  getExtraDroneNoteName() {
    const note = this.getExtraDroneBaseNote();
    if (!note) return undefined;
    return PITCH_CLASS_NAMES[(((noteNameToPitch(note) + this.extraDroneTranspose) % 12) + 12) % 12];
  }

  //The names of the notes the drones of the current tuning sound, moved by droneTranspose, without
  //their octave ("E", "A"), whether or not a drone is disabled
  getDroneNoteNames() {
    return this.getDroneNotes()
      .map(noteNameToPitch)
      .filter(isNumber)
      .map((pitch) => PITCH_CLASS_NAMES[(((pitch + this.droneTranspose) % 12) + 12) % 12]);
  }

  //How many drones the current tuning has, whether or not they are disabled
  getDroneCount() {
    return this.getDroneNotes().filter((note) => isNumber(noteNameToPitch(note))).length;
  }

  setDronesOn(on) {
    this.dronesOn = !!on;
  }

  //Adds the drones to a flattened sequence (what abcjs's setUpAudio returns) as notes held for the
  //whole tune. secondsPerWholeNote converts the sequence's durations (in whole notes) to seconds.
  //Returns the same sequence.
  addDronesToSequence({sequence, secondsPerWholeNote, program = this.midiProgram}) {
    const drones = this.getDrones();
    if (!drones.length || !sequence?.totalDuration || !(secondsPerWholeNote > 0)) return sequence;
    const step = DRONE_STEP_SECONDS / secondsPerWholeNote;
    const length = DRONE_NOTE_SECONDS / secondsPerWholeNote;
    drones.forEach(({pitch, volume}) => {
      const track = [{cmd: "program", channel: 0, instrument: program}];
      for (let start = 0; start < sequence.totalDuration; start += step) {
        track.push({
          cmd: "note",
          pitch,
          volume,
          start,
          //the last note stops with the tune
          duration: _.min([length, sequence.totalDuration - start + 0.0001]),
          gap: 0,
          instrument: program,
        });
      }
      sequence.tracks.push(track);
    });
    return sequence;
  }

  getTuningKeyAbbr() {
    return _.replace(_.lowerCase(this.tuningKey), " ", "");
  }

  getLowestPlayablePitch() {
    const notes = this.getPlayableNotes({pitchesOnly: true});
    return _.min(notes);
  }

  getHighestPlayablePitch() {
    const notes = this.getPlayableNotes({pitchesOnly: true});
    return _.max(notes);
  }

  getPlayableNotes({tuningKey, notesOnly, pitchesOnly} = {}) {
    if (!tuningKey) tuningKey = this.tuningKey;
    let notes = this.getTuningNotes({tuningKey});
    if (_.keys(this.playableExtraNotes)?.length > 0) {
      if (notesOnly) {
        notes = [
          ..._.keys(notes),
          ..._.keys(this.playableExtraNotes),
        ];
      }
      else if (pitchesOnly) {
        notes = _.uniq([
          ..._.flatten(_.values(notes)),
          ..._.flatten(_.values(this.playableExtraNotes))
        ]);
      }
    }
    else if (notesOnly) {
        notes = _.keys(notes);
      }
      else if (pitchesOnly) {
        notes = _.uniq(_.flatten(_.values(notes)));
      }

    return notes;
  }

  //@TODO this need  to use pitch comparison, note string comparison by note name
  getCompatibleNotes({abcSong}) {
    const mapToNoteNames = (arr) => arr.map((a) => this.pitchToNoteName[a]);
    const {compatible, _incompatible, incompatible, unplayable} = this.getCompatiblePitches({abcSong});
    return {
      compatible: mapToNoteNames(compatible), //notes in the song playable on the chnater
      _incompatible: mapToNoteNames(_incompatible), //notes only in the song OR the playlist
      incompatible: mapToNoteNames(incompatible),
      unplayable: mapToNoteNames(unplayable)
    };
  }

  //@TODO this need  to use pitch comparison, note string comparison by note name
  getCompatiblePitches({abcSong}) {
    const playableSong = abcSong.getDistinctPitches();
    const playableTuning = this.getPlayableNotes({"pitchesOnly": true});
    const compatible = _.intersection(playableSong, playableTuning);
    const _incompatible = _.xor(playableSong, playableTuning);
    return {
      compatible, //notes in the song playable on the chnater
      _incompatible, //notes only in the song OR the playlist
      incompatible: _.difference(playableSong, playableTuning),
      unplayable: _.difference(playableTuning, playableSong), //these are notes that exist in the tuning but not the song
    };
  }

  setTuningKey(tuningKey = null) {
    //no key means the default tuning; update the index and range with it
    if (!tuningKey) tuningKey = this.possibleTunings[0];
    if (this.possibleTunings.includes(tuningKey)) {
      this.tuningKey = tuningKey;
      this.tuningKeyIndex = _.indexOf(this.possibleTunings, tuningKey);
      this.loadExtraNotes();
      this.setPitchRange();
    }
  }

  getTuningKeyByIndex(tuningKeyIndex) {
    if (!isNumber(tuningKeyIndex)) throw new Error(`${tuningKeyIndex} is not numeric`);
    tuningKeyIndex %= this.possibleTunings.length;
    return this.possibleTunings[tuningKeyIndex];
  }

  getTuningKeyIndex({tuning}) {
    return _.indexOf(this.possibleTunings, tuning);
  }

  setPitchRange() {
    const playableNotes = this.getPlayableNotes({pitchesOnly: true});
    const minPlayableNote = _.min(playableNotes);
    const maxPlayableNote = _.max(playableNotes);
    this.pitchRange = {
      min: minPlayableNote,
      max: maxPlayableNote,
      total: maxPlayableNote - minPlayableNote
    };
  }

  //Whether the instrument can play this pitch. The player asks this, not isPitchInRange, so an
  //instrument whose playable pitches are not one continuous range can answer for itself.
  isPlayable({pitchIndex}) {
    return this.isPitchInRange({pitchIndex});
  }

  isPitchInRange({pitchIndex}) {
    return _.inRange(pitchIndex, this.pitchRange.min, this.pitchRange.max + 1);
  }

  getPeno({pitchIndex}) {
    return this.playableExtraNotesOptions?.[pitchIndex];
  }
}
