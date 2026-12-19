import _ from "lodash";
import utils from "../utils";

const { isNumber } = utils({from: "instrument"});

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
//  capabilities           what the player should offer, e.g. { pluggableGroups: true }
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
    dronesEnabled = [], //an array of notes for the drones enabled, uses ABC for pitches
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
    this.tuningKeyIndex = tuningKeyIndex;
    this.tuningKey = this.possibleTunings[tuningKeyIndex];
    this.pitchToNoteName = pitchToNoteName;
    this.midiProgram = midiProgram;
    this.capabilities = {
      pluggableGroups: false,
      ...capabilities,
    };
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
