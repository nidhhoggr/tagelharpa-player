import _ from "lodash";
import utils from "./utils";
import { bundledTunes } from "./abc-library";

const {
  debug,
  debugErr,
  getInfoField,
  isNumber,
} = utils({from: "songs"});

export const tempo = 80;
export const transposition = 0;
export const tuning = 0;

function ABCSongs({ioc}) {
  this.ABCSong = ioc.ABCSong;
  //copies: runtime songs are added to these, and instances must not share them
  this.abcFiles = [...bundledTunes.abcFiles];
  this.abcSongs = [...bundledTunes.abcSongs];
  //will store songs loaded (abc -> ABCSong) by thier index
  this.loaded = [];
  //stores an array of songs that were added at runtime
  this.runtimeSongs = [];
  //maps a filename to its index, for preventing duplicately added songs. No prototype, so a
  //filename like "constructor" is not found on it.
  this.filenameToIndexMap = Object.create(null);
  //must provide set and get methods
  this.storage = new ioc.Storage({namespace: "abcSongs"});
}

//Brings back the songs added in earlier sessions. They are only registered here: they are
//already in storage (so storage is not rewritten, which a failure part way through would
//truncate), and the song selector is built once afterwards by the player.
ABCSongs.prototype.load = function load({playerInstance}) {
  this.playerInstance = playerInstance;
  const stored = this.storage.get();
  if (!Array.isArray(stored)) return;
  stored.forEach((entry) => {
    const {filename, song} = entry || {};
    if (!_.isString(song)) return;
    debug(`Loading ${filename} from storage`);
    this.registerSong({filename, song});
  });
};

export default ABCSongs;

ABCSongs.prototype.loadSong = function({songIndex}) {
  let song;
  if (this.loaded[songIndex]) {
    song = this.loaded[songIndex];
  }
  else if (this.abcSongs[songIndex]) {
    song = new this.ABCSong({
      abc: this.abcSongs[songIndex],
      playerInstance: this.playerInstance,
      possibleTunings: this.playerInstance?.instrument?.possibleTunings,
    });
    if (song) {
      this.loaded[songIndex] = song;
      debug(`Loading new song at ${songIndex}`, this.loaded);
    }
  }
  if (song) {
    song.tempo ??= tempo;
    song.transposition ??= transposition;
    song.tuning ??= tuning;
    return song;
  }
};

//Adds a runtime song to the list and returns its index. A filename that was added before is the
//same song, and returns the index it already has (isNew: false).
ABCSongs.prototype.registerSong = function({filename, song}) {
  if (filename && filename in this.filenameToIndexMap) {
    return {index: this.filenameToIndexMap[filename], isNew: false};
  }
  const index = this.abcSongs.push(song) - 1;
  if (!filename) filename = `${_.snakeCase(getInfoField(song, "T"))}-${index}`;
  this.abcFiles[index] = filename;
  this.filenameToIndexMap[filename] = index;
  this.runtimeSongs.push({filename, song});
  return {index, isNew: true};
};

//Saving is best effort (a full or disabled localStorage throws): the songs still work for this session.
ABCSongs.prototype.persist = function persist() {
  try {
    this.storage.set(this.runtimeSongs);
  }
  catch (err) {
    debugErr("Could not store the added songs", err);
  }
};

ABCSongs.prototype.addSong = function({filename, song, changeSong}) {
  const {index, isNew} = this.registerSong({filename, song});
  const loaded = this.loadSong({songIndex: index});
  if (isNew) {
    this.persist();
    //rebuilds the selector from the song list, so it includes this song
    this.playerInstance.reloadSongSelector({playerInstance: this.playerInstance});
  }
  if (changeSong) {
    this.playerInstance.currentTuneIndex = index;
    this.playerInstance.changeSong({currentTuneIndex: index});
  }
  return {
    index,
    loaded
  };
};

//Replaces the text of a runtime song. Anything else (a bundled song) cannot be changed, so
//the edit is added as a new song.
ABCSongs.prototype.editSong = function({songIndex, song, changeSong}) {
  const runtime = this.getFromRuntime({songIndex});
  const runtimeIndex = runtime ? _.findIndex(this.runtimeSongs, (s) => s.filename === runtime.filename) : -1;
  debug(runtime, songIndex, runtimeIndex);
  if (runtimeIndex < 0) {
    return this.addSong({song, changeSong});
  }
  const title = getInfoField(song, "T");
  const filename = `${_.snakeCase(title)}-${songIndex}`;
  this.runtimeSongs[runtimeIndex] = {
    filename,
    song
  };
  //the song keeps its index but gets a new name; every place that knows it by name must follow
  //(otherwise it is no longer found as a runtime song, and the next edit adds a duplicate)
  delete this.filenameToIndexMap[runtime.filename];
  this.filenameToIndexMap[filename] = songIndex;
  this.abcFiles[songIndex] = filename;
  this.abcSongs[songIndex] = song;
  delete this.loaded[songIndex];
  this.persist();
  this.playerInstance.reloadSongSelector({playerInstance: this.playerInstance});
  if (changeSong) {
    this.playerInstance.currentTuneIndex = songIndex;
    this.playerInstance.changeSong({currentTuneIndex: songIndex});
  }
  return {
    index: songIndex,
    loaded: this.loadSong({songIndex})
  };
};

ABCSongs.prototype.getFromRuntime = function loadFromRuntime({songIndex}) {
  const filename = this.abcFiles[songIndex];
  if (filename) {
    const filtered = _.filter(this.runtimeSongs, (s) => s.filename === filename);
    if (filtered?.length === 1) {
      return filtered[0];
    }
  }
};

ABCSongs.prototype.isRuntimeSong = function({songIndex, filename}) {
  if (isNumber(songIndex)) {
    filename = this.abcFiles[songIndex];
  }
  const filtered = _.filter(this.runtimeSongs, (s) => s.filename === filename);
  return filtered?.length === 1;
};

ABCSongs.prototype.getCount = function() {
  return this.abcFiles.length;
};

ABCSongs.prototype.clearPlayerDropdown = function({playerInstance, onFinish}) {
  const selector = playerInstance.domBinding.currentSong;
  var {length} = selector.options;
  for (let i = length - 1; i >= 0; i--) {
      selector.options[i] = null;
  }
  onFinish?.({selector});
};

ABCSongs.prototype.loadPlayerDropdown = function({playerInstance, onFinish}) {
  this.clearPlayerDropdown({playerInstance,
onFinish: ({selector}) => {
    let title;
    for (var i in this.abcSongs) {
      title = getInfoField(this.abcSongs[i], "T");
      const opt = document.createElement("option");
      opt.value = i;
      opt.text = title || this.abcFiles[i];
      selector.add(opt);
    }
    onFinish?.();
  }});
};
